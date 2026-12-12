import { confirmPayout, recordPayoutSubmitted } from "./order-store.js";
import { verifyBep20PayoutReceipt } from "./bsc-receipt-verifier.js";

const TREASURY = "0x29A6463B7B5c2865568714Efa0aB394CcE49C3F4";
const TOKEN = "0x55d398326f99059fF775485246999027B3197955";
const MIN_CONFIRMATIONS = 12;

function json(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store"
    }
  });
}

function authorized(request, ...tokens) {
  const supplied = request.headers.get("authorization") || "";
  return tokens.some((token) => {
    if (typeof token !== "string" || token.length < 32) return false;
    const expected = `Bearer ${token}`;
    let diff = supplied.length ^ expected.length;
    const length = Math.max(supplied.length, expected.length);
    for (let i = 0; i < length; i += 1) {
      diff |= (supplied.charCodeAt(i) || 0) ^ (expected.charCodeAt(i) || 0);
    }
    return diff === 0;
  });
}

async function readJsonLimited(request, maxBytes = 2048) {
  const reader = request.body?.getReader();
  if (!reader) throw new SyntaxError("invalid_json");
  const chunks = [];
  let total = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) {
      await reader.cancel();
      throw new RangeError("request_too_large");
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return JSON.parse(new TextDecoder().decode(bytes));
}

/**
 * Manual MetaMask payout confirmation only.
 * This endpoint NEVER creates, signs, or broadcasts a blockchain transaction.
 * It accepts a TxHash only after the operator has sent the exact transfer
 * manually from the pinned treasury in MetaMask.
 */
export async function handleManualPayoutConfirmation(request, env, orderId) {
  if (!authorized(request, env.PAYOUT_ADMIN_TOKEN)) {
    return json({ error: "unauthorized" }, 401);
  }
  if (!env.DB || typeof env.DB.prepare !== "function") {
    return json({ error: "database_not_ready" }, 503);
  }
  if (typeof env.BSC_RPC_URL !== "string" || !env.BSC_RPC_URL.trim()) {
    return json({ error: "bsc_rpc_not_configured" }, 503);
  }

  let input;
  try {
    input = await readJsonLimited(request);
  } catch (error) {
    if (error instanceof RangeError) return json({ error: "request_too_large" }, 413);
    return json({ error: "invalid_json" }, 400);
  }
  if (!input || typeof input !== "object" || Array.isArray(input) ||
      Object.keys(input).length !== 1 || typeof input.txHash !== "string" ||
      !/^0x[a-fA-F0-9]{64}$/.test(input.txHash)) {
    return json({ error: "invalid_payout_tx_hash" }, 400);
  }

  try {
    const order = await env.DB.prepare(`
      SELECT order_id, status, locked_usdt_base_units, payout_recipient_address,
             payout_usdt_tx_hash
      FROM mec_usdt_orders
      WHERE order_id = ?
    `).bind(orderId).first();

    if (!order) return json({ error: "order_not_found" }, 404);
    const txHash = input.txHash.toLowerCase();
    const storedHash = String(order.payout_usdt_tx_hash || "").toLowerCase();

    if (order.status === "SELESAI") {
      if (storedHash !== txHash) return json({ error: "payout_tx_hash_conflict" }, 409);
      return json({ confirmed: true, idempotentReplay: true, orderId, status: "SELESAI", txHash });
    }

    if (order.status === "PAYOUT_DIPROSES") {
      if (storedHash !== txHash) return json({ error: "payout_tx_hash_conflict" }, 409);
      const result = await confirmPayout(env.DB, {
        orderId, txHash, confirmedAt: new Date().toISOString(),
        rpcUrl: env.BSC_RPC_URL, tokenAddress: TOKEN, treasuryAddress: TREASURY,
        minConfirmations: MIN_CONFIRMATIONS,
        fetchImpl: typeof env.BSC_FETCH === "function" ? env.BSC_FETCH : fetch
      });
      return json({ ...result, idempotentReplay: false, orderId, txHash });
    }

    if (order.status !== "TERVERIFIKASI" || storedHash) {
      return json({ error: "order_not_eligible_for_manual_payout" }, 409);
    }

    const amount = String(order.locked_usdt_base_units || "");
    const recipient = String(order.payout_recipient_address || "");
    if (!/^[1-9][0-9]*$/.test(amount) || !/^0x[a-fA-F0-9]{40}$/.test(recipient)) {
      return json({ error: "stored_payout_intent_invalid" }, 409);
    }

    // Verify the already-broadcast MetaMask transaction BEFORE making its hash
    // immutable in D1. Wrong recipient/amount/sender/token/chain never gets stored.
    const verification = await verifyBep20PayoutReceipt({
      rpcUrl: env.BSC_RPC_URL,
      txHash,
      tokenAddress: TOKEN,
      treasuryAddress: TREASURY,
      expectedRecipient: recipient,
      expectedAmountBaseUnits: amount,
      minConfirmations: MIN_CONFIRMATIONS,
      fetchImpl: typeof env.BSC_FETCH === "function" ? env.BSC_FETCH : fetch
    });
    if (!verification.verified) {
      const pending = verification.reason === "PAYOUT_CONFIRMATIONS_PENDING";
      const notFound = verification.reason === "PAYOUT_TRANSACTION_NOT_FOUND";
      return json({
        error: pending ? "payout_confirmations_pending" : notFound ? "payout_transaction_not_found" : "payout_transaction_mismatch",
        verification
      }, pending || notFound ? 409 : 422);
    }

    await recordPayoutSubmitted(env.DB, {
      orderId,
      txHash,
      amountBaseUnits: amount,
      submittedAt: new Date().toISOString()
    });

    // Re-query the chain from the stored hash and immutable order details before
    // transitioning the order to SELESAI. A retry can resume from PAYOUT_DIPROSES.
    const result = await confirmPayout(env.DB, {
      orderId, txHash, confirmedAt: new Date().toISOString(),
      rpcUrl: env.BSC_RPC_URL, tokenAddress: TOKEN, treasuryAddress: TREASURY,
      minConfirmations: MIN_CONFIRMATIONS,
      fetchImpl: typeof env.BSC_FETCH === "function" ? env.BSC_FETCH : fetch
    });
    return json({ ...result, idempotentReplay: false, orderId, txHash });
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (/UNIQUE constraint failed: mec_usdt_orders\\.payout_usdt_tx_hash/i.test(message)) {
      return json({ error: "payout_tx_hash_already_used" }, 409);
    }
    if (message === "PAYOUT_NOT_FOUND_OR_NOT_PENDING" ||
        message === "ORDER_NOT_ELIGIBLE_OR_PAYOUT_ALREADY_RECORDED" ||
        message === "VERIFIED_PAYOUT_TX_HASH_MISMATCH") {
      return json({ error: "payout_state_conflict" }, 409);
    }
    if (message.startsWith("BSC_PAYOUT_NOT_CONFIRMED:PAYOUT_CONFIRMATIONS_PENDING")) {
      return json({ error: "payout_confirmations_pending" }, 409);
    }
    return json({ error: "payout_confirmation_unavailable" }, 503);
  }
}
