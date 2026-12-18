import { Contract, Interface, JsonRpcProvider, Transaction, Wallet, formatUnits, getAddress, isAddress, keccak256, parseUnits } from "ethers";
import { parseAmountWithinLimit, validPayoutRequestId } from "./validation.js";
import { isValidMeBech32Address } from "../me-address.js";
import { verifyMeTestnetBankSend, ME_TESTNET_DENOM } from "./me-testnet-verifier.js";
import { verifyMecPayoutIntentSignature } from "./mec-payout-auth.js";

const CHAIN_ID = 97n;
const MIN_CONFIRMATIONS = 3;
const PREPARING_TIMEOUT_MS = 30 * 60 * 1000;
const TRANSFER_TOPIC = "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef";
const ABI = [
  "function symbol() view returns (string)",
  "function decimals() view returns (uint8)",
  "function balanceOf(address) view returns (uint256)",
  "function transfer(address to, uint256 value) returns (bool)",
  "event Transfer(address indexed from, address indexed to, uint256 value)"
];
const iface = new Interface(ABI);
const explorerTx = (hash) => "https://testnet.bscscan.com/tx/" + hash;
const json = (body, status = 200) => new Response(JSON.stringify(body), {
  status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" }
});

async function hmacSecretFingerprint(secret) {
  if (typeof secret !== "string") return json({ configured: false });
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(secret));
  const fingerprint = [...new Uint8Array(digest)].map((value) => value.toString(16).padStart(2, "0")).join("");
  return json({ configured: true, length: secret.length, fingerprint });
}
function equalSecret(a, b) {
  if (typeof a !== "string" || typeof b !== "string") return false;
  let diff = a.length ^ b.length;
  for (let i = 0; i < Math.max(a.length, b.length); i++) diff |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0);
  return diff === 0;
}
function authorized(request, env) {
  return typeof env.TESTNET_ADMIN_TOKEN === "string" && env.TESTNET_ADMIN_TOKEN.length >= 32 &&
    equalSecret(request.headers.get("authorization") || "", "Bearer " + env.TESTNET_ADMIN_TOKEN);
}
async function readJsonLimited(request, maxBytes = 4096) {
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
function validateEnv(env) {
  if (!env.DB || typeof env.DB.prepare !== "function") throw new Error("testnet_database_not_configured");
  if (typeof env.TESTNET_RPC_URL !== "string" || !env.TESTNET_RPC_URL.startsWith("https://")) throw new Error("testnet_rpc_not_configured");
  if (String(env.TESTNET_CHAIN_ID) !== "97") throw new Error("testnet_chain_id_must_be_97");
  if (!/^0x[a-fA-F0-9]{40}$/.test(env.TESTNET_TOKEN_ADDRESS || "")) throw new Error("testnet_token_address_not_configured");
  const configuredDecimals = env.TESTNET_TOKEN_DECIMALS;
  if (typeof configuredDecimals !== "string" || !/^(0|[1-9][0-9]*)$/.test(configuredDecimals) ||
      !Number.isInteger(Number(configuredDecimals)) || Number(configuredDecimals) < 0 ||
      Number(configuredDecimals) > 18) throw new Error("testnet_token_decimals_invalid");
  if (typeof env.TESTNET_MAX_PAYOUT_AMOUNT !== "string" ||
      !/^(0|[1-9][0-9]*)(\.[0-9]+)?$/.test(env.TESTNET_MAX_PAYOUT_AMOUNT) ||
      !Number.isFinite(Number(env.TESTNET_MAX_PAYOUT_AMOUNT)) ||
      Number(env.TESTNET_MAX_PAYOUT_AMOUNT) <= 0) throw new Error("testnet_max_payout_limit_not_configured");
  try {
    if (parseUnits(env.TESTNET_MAX_PAYOUT_AMOUNT, Number(configuredDecimals)) <= 0n) {
      throw new Error("testnet_max_payout_limit_invalid");
    }
  } catch {
    throw new Error("testnet_max_payout_limit_invalid");
  }
  if (typeof env.TESTNET_ADMIN_TOKEN !== "string" || env.TESTNET_ADMIN_TOKEN.length < 32) throw new Error("testnet_admin_token_not_configured");
}
function validateSignerEnv(env) {
  if (!/^0x[a-fA-F0-9]{64}$/.test(env.TESTNET_PAYOUT_PRIVATE_KEY || "")) {
    throw new Error("testnet_signer_secret_not_configured");
  }
  try {
    // Reject invalid private-key scalars before any payout operation.
    new Wallet(env.TESTNET_PAYOUT_PRIVATE_KEY);
  } catch {
    throw new Error("testnet_signer_secret_invalid");
  }
}
function providerFor(env) {
  // Optional injected provider is used only by isolated tests; production Worker
  // environments do not define this property and always use the configured RPC.
  return env.TESTNET_PROVIDER || new JsonRpcProvider(env.TESTNET_RPC_URL);
}
function rpcErrorText(error) {
  return [
    error?.shortMessage, error?.message, error?.error?.message,
    error?.info?.message, error?.info?.error?.message,
    error?.code, error?.error?.code, error?.info?.error?.code
  ].filter(value => typeof value === "string" || typeof value === "number")
    .map(String).join(" ");
}
function isNonceAlreadyUsed(error) {
  return error?.code === "NONCE_EXPIRED" ||
    /nonce too low|nonce has already been used|nonce expired/i.test(rpcErrorText(error));
}
function isKnownTransaction(error) {
  return /already known|known transaction/i.test(rpcErrorText(error));
}
async function tokenFor(provider, env) {
  const network = await provider.getNetwork();
  if (network.chainId !== CHAIN_ID) throw new Error("rpc_chain_id_mismatch");
  const address = getAddress(env.TESTNET_TOKEN_ADDRESS);
  const code = await provider.getCode(address);
  if (!code || code === "0x") throw new Error("testnet_token_contract_not_found");
  const token = new Contract(address, ABI, provider);
  const [symbol, decimals] = await Promise.all([token.symbol(), token.decimals()]);
  if (env.TESTNET_TOKEN_SYMBOL && symbol !== env.TESTNET_TOKEN_SYMBOL) throw new Error("testnet_token_symbol_mismatch");
  if (env.TESTNET_TOKEN_DECIMALS && Number(decimals) !== Number(env.TESTNET_TOKEN_DECIMALS)) throw new Error("testnet_token_decimals_mismatch");
  if (!Number.isInteger(Number(decimals)) || Number(decimals) < 0 || Number(decimals) > 18) throw new Error("testnet_token_decimals_invalid");
  return { address, symbol, decimals: Number(decimals), token };
}
async function getRequest(db, id) {
  return db.prepare("SELECT request_id, recipient, amount_base_units, status, tx_hash, raw_signed_tx, error_code, created_at FROM testnet_payout_requests WHERE request_id = ?").bind(id).first();
}
function storedSignedTransactionMatches(row, env) {
  try {
    const tx = Transaction.from(row.raw_signed_tx);
    const signer = new Wallet(env.TESTNET_PAYOUT_PRIVATE_KEY);
    const tokenAddress = getAddress(env.TESTNET_TOKEN_ADDRESS);
    const decoded = iface.parseTransaction({ data: tx.data, value: tx.value });
    return tx.isSigned() && keccak256(row.raw_signed_tx).toLowerCase() === row.tx_hash.toLowerCase() &&
      tx.type === 0 && tx.chainId === CHAIN_ID &&
      tx.from && getAddress(tx.from) === getAddress(signer.address) &&
      tx.to && getAddress(tx.to) === tokenAddress && tx.value === 0n &&
      decoded && decoded.name === "transfer" &&
      getAddress(decoded.args.to) === getAddress(row.recipient) &&
      BigInt(decoded.args.value) === BigInt(row.amount_base_units);
  } catch {
    return false;
  }
}

async function updateRequest(db, id, status, txHash = null, raw = null, error = null) {
  // Compare-and-set status transitions prevent concurrent status polls from
  // overwriting a terminal CONFIRMED / FAILED / REVIEW decision.
  const allowedFrom = {
    SIGNED: ["PREPARING"],
    SUBMITTED: ["SIGNED", "SUBMITTED"],
    CONFIRMED: ["SIGNED", "SUBMITTED"],
    FAILED: ["PREPARING", "SIGNED", "SUBMITTED"],
    REVIEW: ["PREPARING", "SIGNED", "SUBMITTED"]
  }[status];
  if (!allowedFrom) throw new Error("payout_status_transition_invalid");
  const slots = allowedFrom.map(() => "?").join(", ");
  const result = await db.prepare(`UPDATE testnet_payout_requests
    SET status = ?, tx_hash = COALESCE(?, tx_hash),
        raw_signed_tx = COALESCE(?, raw_signed_tx), error_code = ?, updated_at = ?
    WHERE request_id = ? AND status IN (${slots})`)
    .bind(status, txHash, raw, error, new Date().toISOString(), id, ...allowedFrom).run();
  return Number(result.meta?.changes ?? 0) === 1;
}
async function syncConfirmedPayoutToMeOrder(db, requestId) {
  const match = /^MECUSDT-TN-([a-fA-F0-9]{32})$/.exec(requestId);
  if (!match) return { synced: false, reason: "request_id_not_linked_to_me_testnet_order" };
  if (!db || typeof db.batch !== "function") {
    return { synced: false, reason: "atomic_d1_batch_unavailable" };
  }
  const orderId = "ME-TN-" + match[1].toLowerCase();
  const payout = await getRequest(db, requestId);
  if (!payout || payout.status !== "CONFIRMED" || !payout.tx_hash ||
      !/^0x[a-fA-F0-9]{64}$/.test(payout.tx_hash) ||
      !/^0x[a-fA-F0-9]{40}$/.test(payout.recipient || "") ||
      !/^[1-9][0-9]*$/.test(String(payout.amount_base_units || ""))) {
    return { synced: false, reason: "confirmed_bsc_payout_record_invalid" };
  }
  const [order, intent, cancellation] = await Promise.all([
    db.prepare("SELECT * FROM me_testnet_orders WHERE order_id = ?").bind(orderId).first(),
    db.prepare("SELECT * FROM me_testnet_payout_intents WHERE order_id = ?").bind(orderId).first(),
    db.prepare("SELECT order_id FROM me_testnet_order_cancellations WHERE order_id = ?").bind(orderId).first()
  ]);
  if (!order || !intent) return { synced: false, reason: "linked_me_order_or_intent_not_found", orderId };
  if (cancellation) return { synced: false, reason: "me_order_cancelled", orderId };
  let sameRecipient = false;
  try {
    sameRecipient = getAddress(order.payout_recipient) === getAddress(payout.recipient) &&
      getAddress(intent.recipient) === getAddress(payout.recipient);
  } catch {}
  const matches = order.status === "PAYOUT_QUEUED" &&
    order.source_network_id === "mechain_400-1" &&
    order.source_tx_hash?.toUpperCase() === intent.source_tx_hash?.toUpperCase() &&
    intent.source_network_id === "mechain_400-1" &&
    sameRecipient &&
    order.locked_usdt_base_units === payout.amount_base_units &&
    intent.amount_base_units === payout.amount_base_units &&
    ["QUEUED", "CONFIRMED"].includes(intent.status) &&
    (!intent.payout_request_id || intent.payout_request_id === requestId) &&
    (!intent.bsc_tx_hash || intent.bsc_tx_hash.toLowerCase() === payout.tx_hash.toLowerCase()) &&
    (!order.payout_request_id || order.payout_request_id === requestId) &&
    (!order.payout_tx_hash || order.payout_tx_hash.toLowerCase() === payout.tx_hash.toLowerCase());
  if (!matches) return { synced: false, reason: "confirmed_payout_does_not_match_immutable_me_order", orderId };

  const now = new Date().toISOString();
  await db.batch([
    db.prepare(`UPDATE me_testnet_payout_intents
      SET status = 'CONFIRMED', payout_request_id = ?, bsc_tx_hash = ?,
          confirmed_at = COALESCE(confirmed_at, ?), updated_at = ?
      WHERE order_id = ? AND source_tx_hash = ? AND source_network_id = 'mechain_400-1'
        AND recipient = ? AND amount_base_units = ? AND status IN ('QUEUED', 'CONFIRMED')
        AND (payout_request_id IS NULL OR payout_request_id = ?)
        AND (bsc_tx_hash IS NULL OR lower(bsc_tx_hash) = lower(?))`)
      .bind(requestId, payout.tx_hash, now, now, orderId, intent.source_tx_hash,
        getAddress(payout.recipient), payout.amount_base_units, requestId, payout.tx_hash),
    db.prepare(`UPDATE me_testnet_orders
      SET payout_intent_status = 'CONFIRMED', payout_request_id = ?, payout_tx_hash = ?,
          payout_confirmed_at = COALESCE(payout_confirmed_at, ?), updated_at = ?
      WHERE order_id = ? AND status = 'PAYOUT_QUEUED' AND source_tx_hash = ?
        AND source_network_id = 'mechain_400-1' AND payout_recipient = ?
        AND locked_usdt_base_units = ? AND payout_intent_status IN ('QUEUED', 'CONFIRMED')
        AND (payout_request_id IS NULL OR payout_request_id = ?)
        AND (payout_tx_hash IS NULL OR lower(payout_tx_hash) = lower(?))
        AND NOT EXISTS (SELECT 1 FROM me_testnet_order_cancellations c WHERE c.order_id = me_testnet_orders.order_id)
        AND EXISTS (SELECT 1 FROM me_testnet_payout_intents i WHERE i.order_id = me_testnet_orders.order_id
          AND i.status = 'CONFIRMED' AND i.payout_request_id = ? AND lower(i.bsc_tx_hash) = lower(?))`)
      .bind(requestId, payout.tx_hash, now, now, orderId, order.source_tx_hash,
        getAddress(payout.recipient), payout.amount_base_units, requestId, payout.tx_hash,
        requestId, payout.tx_hash)
  ]);
  const [latestOrder, latestIntent] = await Promise.all([
    db.prepare("SELECT status, payout_intent_status, payout_request_id, payout_tx_hash FROM me_testnet_orders WHERE order_id = ?").bind(orderId).first(),
    db.prepare("SELECT status, payout_request_id, bsc_tx_hash FROM me_testnet_payout_intents WHERE order_id = ?").bind(orderId).first()
  ]);
  const synced = latestOrder?.status === "PAYOUT_QUEUED" &&
    latestOrder?.payout_intent_status === "CONFIRMED" &&
    latestOrder?.payout_request_id === requestId &&
    latestOrder?.payout_tx_hash?.toLowerCase() === payout.tx_hash.toLowerCase() &&
    latestIntent?.status === "CONFIRMED" &&
    latestIntent?.payout_request_id === requestId &&
    latestIntent?.bsc_tx_hash?.toLowerCase() === payout.tx_hash.toLowerCase();
  return synced
    ? { synced: true, orderId, status: "SELESAI", payoutTxHash: payout.tx_hash }
    : { synced: false, reason: "atomic_me_order_sync_conflict", orderId };
}
async function terminalResponse(env, id, status, txHash, error, extra = {}) {
  const changed = await updateRequest(env.DB, id, status, null, "", error);
  if (changed) {
    const meOrderSync = status === "CONFIRMED"
      ? await syncConfirmedPayoutToMeOrder(env.DB, id)
      : undefined;
    return json({ requestId: id, status, txHash,
      explorerUrl: txHash ? explorerTx(txHash) : null,
      ...(error ? { error } : {}), ...(meOrderSync ? { meOrderSync } : {}), ...extra });
  }
  // Another concurrent poll reached a terminal state first. Return the
  // persisted winner rather than reporting a state that was not committed.
  const latest = await getRequest(env.DB, id);
  const meOrderSync = latest?.status === "CONFIRMED"
    ? await syncConfirmedPayoutToMeOrder(env.DB, id)
    : undefined;
  return json({ requestId: id, status: latest?.status || "REVIEW",
    txHash: latest?.tx_hash || txHash,
    explorerUrl: (latest?.tx_hash || txHash) ? explorerTx(latest?.tx_hash || txHash) : null,
    error: latest?.error_code || null, ...(meOrderSync ? { meOrderSync } : {}) });
}
export function classifyTransferLog(log, expected) {
  try {
    if (!log?.address || getAddress(log.address) !== getAddress(expected.tokenAddress) ||
        !log.topics?.[0] || log.topics[0].toLowerCase() !== TRANSFER_TOPIC) return "unrelated";
    const parsed = iface.parseLog(log);
    if (!parsed || getAddress(parsed.args.from) !== getAddress(expected.signerAddress) ||
        getAddress(parsed.args.to) !== getAddress(expected.recipient) ||
        BigInt(parsed.args.value) !== BigInt(expected.amountBaseUnits)) return "unrelated";
    // Receipt logs returned by eth_getTransactionReceipt do not need the
    // subscription-only "removed" flag. If a provider supplies it, true is
    // contradictory evidence; undefined is normal for receipt responses.
    if (typeof log.transactionHash !== "string" ||
        !/^0x[a-fA-F0-9]{64}$/.test(log.transactionHash) ||
        typeof log.blockHash !== "string" ||
        !/^0x[a-fA-F0-9]{64}$/.test(log.blockHash) ||
        !Number.isSafeInteger(log.blockNumber) || log.blockNumber < 0) {
      return "metadata_unavailable";
    }
    if (log.transactionHash.toLowerCase() !== expected.txHash.toLowerCase() ||
        log.blockHash.toLowerCase() !== expected.blockHash.toLowerCase() ||
        log.blockNumber !== expected.blockNumber || log.removed === true) return "metadata_mismatch";
    return "matched";
  } catch {
    // Ignore malformed/unrelated RPC log entries; they are not payout proof.
    return "unrelated";
  }
}

async function inspectRequest(provider, env, id, { persist = false } = {}) {
  const finish = async (status, txHash, error, extra = {}) => {
    if (persist) return terminalResponse(env, id, status, txHash, error, extra);
    return json({ requestId: id, status, txHash,
      explorerUrl: txHash ? explorerTx(txHash) : null,
      ...(error ? { error } : {}), ...extra });
  };
  const row = await getRequest(env.DB, id);
  if (!row) return json({ error: "payout_request_not_found" }, 404);
  // Recover a crashed request claim only when it is old and provably has no
  // signed transaction. The compare-and-set prevents racing a live signer.
  if (row.status === "PREPARING" && !row.tx_hash && !row.raw_signed_tx) {
    const createdAt = Date.parse(row.created_at);
    if (Number.isFinite(createdAt) && Date.now() - createdAt >= PREPARING_TIMEOUT_MS) {
      if (!persist) return json({ requestId: id, status: "PREPARING",
        note: "preparing_timeout_detected; POST /reconcile is required to persist the FAILED transition" }, 202);
      const changed = await updateRequest(env.DB, id, "FAILED", null, null, "preparing_timeout_no_signed_tx");
      if (changed) return json({ requestId: id, status: "FAILED",
        error: "preparing_timeout_no_signed_tx",
        note: "Tidak ada transaksi bertanda tangan yang tersimpan; gunakan request ID baru setelah pemeriksaan." });
      const latest = await getRequest(env.DB, id);
      if (latest && latest.status !== "PREPARING") {
        return json({ requestId: id, status: latest.status, txHash: latest.tx_hash || null,
          explorerUrl: latest.tx_hash ? explorerTx(latest.tx_hash) : null,
          error: latest.error_code || null });
      }
    }
  }
  if (row.status === "CONFIRMED" || row.status === "FAILED" || row.status === "REVIEW") {
    const meOrderSync = row.status === "CONFIRMED"
      ? await syncConfirmedPayoutToMeOrder(env.DB, id)
      : undefined;
    return json({ requestId: id, status: row.status, txHash: row.tx_hash || null,
      explorerUrl: row.tx_hash ? explorerTx(row.tx_hash) : null, error: row.error_code || null,
      ...(meOrderSync ? { meOrderSync } : {}) });
  }
  // A signed/submitted row must contain both the exact signed bytes and hash.
  // PREPARING may temporarily contain neither while the signer is working;
  // a partial pair in any active state is inconsistent and must be reconciled.
  if (Boolean(row.tx_hash) !== Boolean(row.raw_signed_tx) ||
      ((row.status === "SIGNED" || row.status === "SUBMITTED") && (!row.tx_hash || !row.raw_signed_tx)) ||
      (row.status === "PREPARING" && (row.tx_hash || row.raw_signed_tx))) {
    return finish("REVIEW", row.tx_hash || null, "inconsistent_persisted_transaction_state");
  }
  if (!row.tx_hash && !row.raw_signed_tx) return json({ requestId: id, status: row.status }, 202);
  // A read-only status request may report the persisted state without a
  // signer, but it must not validate, finalize, or rebroadcast signed bytes.
  // Signed transaction inspection requires the configured Testnet signer.
  try { validateSignerEnv(env); } catch (error) {
    return json({ requestId: id, status: row.status, txHash: row.tx_hash || null,
      explorerUrl: row.tx_hash ? explorerTx(row.tx_hash) : null,
      note: error.message + "; signed_transaction_inspection_unavailable" }, 202);
  }
  const network = await provider.getNetwork();
  if (network.chainId !== CHAIN_ID) return json({ error: "rpc_chain_id_mismatch" }, 503);
  // Validate the persisted signed bytes before any recovery rebroadcast. The
  // database row alone is not sufficient authority to send an arbitrary tx.
  if (!storedSignedTransactionMatches(row, env)) {
    return finish("REVIEW", row.tx_hash, "stored_signed_transaction_mismatch");
  }
  // Status inspection is read-only: it never broadcasts or resubmits a transaction.
  const receipt = await provider.getTransactionReceipt(row.tx_hash);
  if (!receipt) return json({ requestId: id, status: row.status, txHash: row.tx_hash,
    explorerUrl: explorerTx(row.tx_hash), note: "transaction_not_yet_indexed; use explicit recovery action if required" }, 202);
  // Treat the receipt as untrusted RPC data: bind it to the exact signed
  // transaction, expected token contract, and dedicated Testnet signer.
  const signer = new Wallet(env.TESTNET_PAYOUT_PRIVATE_KEY);
  const tokenAddress = getAddress(env.TESTNET_TOKEN_ADDRESS);
  if (typeof receipt.hash !== "string" || typeof receipt.to !== "string" ||
      typeof receipt.from !== "string" || !Number.isSafeInteger(receipt.blockNumber)) {
    return json({ requestId: id, status: "SUBMITTED", txHash: row.tx_hash,
      explorerUrl: explorerTx(row.tx_hash), note: "receipt_metadata_unavailable" }, 202);
  }
  if (receipt.hash.toLowerCase() !== row.tx_hash.toLowerCase() ||
      getAddress(receipt.to) !== tokenAddress ||
      getAddress(receipt.from) !== getAddress(signer.address) ||
      receipt.blockNumber < 0) {
    return finish("REVIEW", row.tx_hash, "receipt_transaction_mismatch");
  }
  // Verify the mined transaction's calldata too; a matching event alone is
  // insufficient evidence if a token contract ever emits misleading logs.
  const minedTx = await provider.getTransaction(row.tx_hash);
  if (!minedTx) {
    return json({ requestId: id, status: "SUBMITTED", txHash: row.tx_hash,
      explorerUrl: explorerTx(row.tx_hash), note: "transaction_details_not_yet_available" }, 202);
  }
  if (typeof minedTx.hash !== "string" || typeof minedTx.to !== "string" ||
      typeof minedTx.from !== "string" || typeof minedTx.data !== "string" ||
      typeof minedTx.value !== "bigint") {
    return json({ requestId: id, status: "SUBMITTED", txHash: row.tx_hash,
      explorerUrl: explorerTx(row.tx_hash), note: "transaction_details_incomplete" }, 202);
  }
  let decoded;
  try {
    decoded = iface.parseTransaction({ data: minedTx.data, value: minedTx.value });
  } catch {}
  const expectedAmount = BigInt(row.amount_base_units);
  if (minedTx.hash.toLowerCase() !== row.tx_hash.toLowerCase() ||
      getAddress(minedTx.to) !== tokenAddress ||
      getAddress(minedTx.from) !== getAddress(signer.address) ||
      minedTx.value !== 0n || !decoded || decoded.name !== "transfer" ||
      getAddress(decoded.args.to) !== getAddress(row.recipient) ||
      BigInt(decoded.args.value) !== expectedAmount) {
    return finish("REVIEW", row.tx_hash, "transaction_payload_mismatch");
  }
  // Confirm the receipt still belongs to the canonical block at its height.
  // A receipt returned from a stale/reorged RPC view must never be finalized.
  const canonicalBlock = await provider.getBlock(receipt.blockNumber);
  if (!canonicalBlock || typeof canonicalBlock.hash !== "string" ||
      !/^0x[a-fA-F0-9]{64}$/.test(canonicalBlock.hash) ||
      typeof receipt.blockHash !== "string" ||
      !/^0x[a-fA-F0-9]{64}$/.test(receipt.blockHash) ||
      canonicalBlock.hash.toLowerCase() !== receipt.blockHash.toLowerCase()) {
    return json({ requestId: id, status: "SUBMITTED", txHash: row.tx_hash,
      explorerUrl: explorerTx(row.tx_hash), note: "receipt_block_not_canonical" }, 202);
  }
  const latestBlock = await provider.getBlockNumber();
  const confirmations = Math.max(0, latestBlock - receipt.blockNumber + 1);
  if (confirmations < MIN_CONFIRMATIONS) {
    return json({ requestId: id, status: "SUBMITTED", txHash: row.tx_hash,
      explorerUrl: explorerTx(row.tx_hash), confirmations, requiredConfirmations: MIN_CONFIRMATIONS }, 202);
  }
  // Missing or malformed receipt status is not proof of an EVM revert.
  if (receipt.status !== 0 && receipt.status !== 1) {
    return json({ requestId: id, status: "SUBMITTED", txHash: row.tx_hash,
      explorerUrl: explorerTx(row.tx_hash), note: "receipt_status_unavailable" }, 202);
  }
  if (receipt.status === 0) {
    return finish("FAILED", row.tx_hash, "transaction_reverted");
  }
  if (!Array.isArray(receipt.logs)) {
    return json({ requestId: id, status: "SUBMITTED", txHash: row.tx_hash,
      explorerUrl: explorerTx(row.tx_hash), note: "receipt_logs_unavailable" }, 202);
  }
  const recipient = getAddress(row.recipient);
  let matched = false;
  let matchingLogMetadataUnavailable = false;
  let matchingLogMetadataMismatch = false;
  for (const log of receipt.logs) {
    const result = classifyTransferLog(log, {
      tokenAddress, signerAddress: signer.address, recipient,
      amountBaseUnits: row.amount_base_units, txHash: row.tx_hash,
      blockHash: receipt.blockHash, blockNumber: receipt.blockNumber
    });
    if (result === "matched") matched = true;
    else if (result === "metadata_unavailable") matchingLogMetadataUnavailable = true;
    else if (result === "metadata_mismatch") matchingLogMetadataMismatch = true;
  }
  if (matchingLogMetadataMismatch) {
    return finish("REVIEW", row.tx_hash, "transfer_event_metadata_mismatch");
  }
  if (!matched && matchingLogMetadataUnavailable) {
    return json({ requestId: id, status: "SUBMITTED", txHash: row.tx_hash,
      explorerUrl: explorerTx(row.tx_hash), note: "transfer_event_metadata_unavailable" }, 202);
  }
  if (!matched) {
    return finish("REVIEW", row.tx_hash, "transfer_event_mismatch");
  }
  return finish("CONFIRMED", row.tx_hash, null, {
    network: "BNB Smart Chain Testnet", chainId: 97,
    tokenContract: tokenAddress, recipient, amountBaseUnits: row.amount_base_units, blockNumber: receipt.blockNumber
  });
}
async function rebroadcastSavedPayout(env, provider, id) {
  if (env.TESTNET_PAYOUT_ENABLED !== "true") return json({ error: "testnet_payout_disabled" }, 403);
  try { validateSignerEnv(env); } catch (error) { return json({ error: error.message }, 503); }
  const row = await getRequest(env.DB, id);
  if (!row) return json({ error: "payout_request_not_found" }, 404);
  if (!["SIGNED", "SUBMITTED"].includes(row.status) || !row.tx_hash || !row.raw_signed_tx) {
    return json({ error: "payout_not_recoverable_in_current_state", status: row.status }, 409);
  }
  if (!storedSignedTransactionMatches(row, env)) {
    return json({ error: "stored_signed_transaction_mismatch", status: "REVIEW" }, 409);
  }
  const receipt = await provider.getTransactionReceipt(row.tx_hash);
  if (receipt) return json({ requestId: id, status: row.status, txHash: row.tx_hash,
    explorerUrl: explorerTx(row.tx_hash), note: "receipt_already_available; inspect status with GET" }, 200);
  try {
    const sent = await provider.broadcastTransaction(row.raw_signed_tx);
    if (sent.hash.toLowerCase() !== row.tx_hash.toLowerCase()) {
      return json({ error: "signed_transaction_hash_mismatch" }, 409);
    }
    await updateRequest(env.DB, id, "SUBMITTED", row.tx_hash, row.raw_signed_tx, null);
    return json({ requestId: id, status: "SUBMITTED", txHash: row.tx_hash,
      explorerUrl: explorerTx(row.tx_hash), note: "same persisted signed transaction submitted; no new transaction signed" }, 202);
  } catch (error) {
    if (isNonceAlreadyUsed(error) || isKnownTransaction(error)) {
      return json({ requestId: id, status: row.status, txHash: row.tx_hash,
        explorerUrl: explorerTx(row.tx_hash), note: "transaction may already be known or nonce consumed; manual reconciliation required" }, 202);
    }
    return json({ requestId: id, status: row.status, txHash: row.tx_hash,
      explorerUrl: explorerTx(row.tx_hash), error: "rebroadcast_unavailable" }, 503);
  }
}

async function createPayout(request, env, provider, { singleOrderOnly = false } = {}) {
  if (env.TESTNET_PAYOUT_ENABLED !== "true") return json({ error: "testnet_payout_disabled" }, 403);
  try { validateSignerEnv(env); } catch (error) { return json({ error: error.message }, 503); }
  let input;
  try { input = await readJsonLimited(request, 4096); }
  catch (error) {
    if (error instanceof RangeError && error.message === "request_too_large") {
      return json({ error: "request_too_large" }, 413);
    }
    return json({ error: "invalid_json" }, 400);
  }
  if (!input || typeof input !== "object" || Array.isArray(input) ||
      Object.keys(input).some(k => !["requestId", "recipient", "amount"].includes(k)) ||
      !validPayoutRequestId(input.requestId) || !isAddress(input.recipient) ||
      typeof input.amount !== "string" || !/^(0|[1-9][0-9]*)(\.[0-9]+)?$/.test(input.amount)) {
    return json({ error: "invalid_payout_request" }, 400);
  }
  let requestedAmount;
  try {
    requestedAmount = parseAmountWithinLimit(input.amount, Number(env.TESTNET_TOKEN_DECIMALS),
      env.TESTNET_MAX_PAYOUT_AMOUNT);
  } catch (error) {
    const code = String(error?.message || "invalid_payout_amount_precision_or_limit");
    return json({ error: code,
      ...(code === "payout_amount_exceeds_testnet_limit"
        ? { maximumAmount: env.TESTNET_MAX_PAYOUT_AMOUNT } : {}) }, 400);
  }
  const prior = await getRequest(env.DB, input.requestId);
  if (prior) {
    // An idempotency key is permanently bound to its original payout payload.
    // Reusing it with a different recipient or amount must be an explicit conflict.
    if (getAddress(prior.recipient) !== getAddress(input.recipient) ||
        BigInt(prior.amount_base_units) !== requestedAmount) {
      return json({ error: "request_id_payload_conflict",
        note: "Request ID ini sudah terikat ke penerima dan nominal sebelumnya." }, 409);
    }
    return json({ requestId: prior.request_id, status: prior.status, txHash: prior.tx_hash || null,
      explorerUrl: prior.tx_hash ? explorerTx(prior.tx_hash) : null,
      note: "Request ID sudah digunakan; payout kedua tidak dibuat." });
  }
  const active = await env.DB.prepare("SELECT request_id, status FROM testnet_payout_requests WHERE status IN ('PREPARING', 'SIGNED', 'SUBMITTED', 'REVIEW') LIMIT 1").first();
  if (active) return json({ error: active.status === "REVIEW"
    ? "previous_testnet_payout_requires_reconciliation"
    : "another_testnet_payout_is_in_progress", activeRequestId: active.request_id }, 409);
  const now = new Date().toISOString();
  const recipient = getAddress(input.recipient);
  // Atomically claim this request ID. Only the request that inserted the row
  // may sign; concurrent retries must never both proceed from PREPARING.
  let claim;
  try {
    claim = await env.DB.prepare("INSERT INTO testnet_payout_requests (request_id, recipient, amount_base_units, status, created_at, updated_at) VALUES (?, ?, ?, 'PREPARING', ?, ?) ON CONFLICT(request_id) DO NOTHING")
      .bind(input.requestId, recipient, requestedAmount.toString(), now, now).run();
  } catch (error) {
    const message = String(error && error.message || "");
    if (/constraint failed|unique constraint/i.test(message)) {
      return json({ error: "another_testnet_payout_is_in_progress" }, 409);
    }
    throw error;
  }
  if (!claim || !claim.meta || claim.meta.changes !== 1) {
    const existing = await getRequest(env.DB, input.requestId);
    return json({ requestId: input.requestId, status: existing ? existing.status : "UNKNOWN",
      txHash: existing && existing.tx_hash || null,
      note: "Request ID sudah diklaim; percobaan ulang tidak membuat payout baru." }, 409);
  }
  const row = await getRequest(env.DB, input.requestId);
  if (!row || row.status !== "PREPARING") return json({ error: "payout_claim_state_invalid" }, 409);
  try {
    const details = await tokenFor(provider, env);
    const amount = parseUnits(input.amount, details.decimals);
    if (amount <= 0n) throw new Error("payout_amount_must_be_positive");
    if (amount !== requestedAmount) throw new Error("payout_amount_configuration_mismatch");
    const wallet = new Wallet(env.TESTNET_PAYOUT_PRIVATE_KEY);
    const [tokenBalance, gasBalance, nonce, feeData] = await Promise.all([
      details.token.balanceOf(wallet.address), provider.getBalance(wallet.address),
      provider.getTransactionCount(wallet.address, "pending"), provider.getFeeData()
    ]);
    if (tokenBalance < amount) throw new Error("testnet_token_balance_insufficient");
    if (gasBalance === 0n) throw new Error("testnet_tbnb_gas_balance_missing");
    if (!feeData.gasPrice) throw new Error("testnet_gas_price_unavailable");
    const call = await details.token.transfer.populateTransaction(recipient, amount);
    const gas = await provider.estimateGas({ from: wallet.address, to: details.address, data: call.data, value: 0n });
    const gasLimit = gas * 120n / 100n;
    if (gasBalance < gasLimit * feeData.gasPrice) throw new Error("testnet_tbnb_gas_balance_insufficient");
    const raw = await wallet.signTransaction({ chainId: CHAIN_ID, type: 0, nonce, to: details.address,
      data: call.data, value: 0n, gasLimit, gasPrice: feeData.gasPrice });
    const hash = keccak256(raw);
    // Never broadcast until the exact signed bytes and their hash are durably
    // recorded. This is the recovery point if the Worker crashes after signing.
    const signedSaved = await updateRequest(env.DB, input.requestId, "SIGNED", hash, raw, null);
    if (!signedSaved) throw new Error("signed_transaction_persistence_failed");
    const sent = await provider.broadcastTransaction(raw);
    if (sent.hash.toLowerCase() !== hash.toLowerCase()) throw new Error("broadcast_hash_mismatch");
    const submittedSaved = await updateRequest(env.DB, input.requestId, "SUBMITTED", hash, raw, null);
    if (!submittedSaved) {
      const latest = await getRequest(env.DB, input.requestId);
      return json({ requestId: input.requestId, status: latest?.status || "SIGNED",
        txHash: hash, explorerUrl: explorerTx(hash),
        note: "broadcast_succeeded_status_update_pending" }, 202);
    }
    return json({ requestId: input.requestId, status: "SUBMITTED", txHash: hash,
      explorerUrl: explorerTx(hash), network: "BNB Smart Chain Testnet", chainId: 97,
      tokenContract: details.address, tokenSymbol: details.symbol, recipient,
      amount: input.amount, amountBaseUnits: amount.toString(), signerAddress: wallet.address }, 202);
  } catch (error) {
    const current = await getRequest(env.DB, input.requestId);
    if (!current || !current.tx_hash) {
      const code = String(error && error.message || "payout_failed").replace(/[^A-Za-z0-9_-]/g, "_").slice(0, 80);
      await updateRequest(env.DB, input.requestId, "FAILED", null, null, code);
      return json({ requestId: input.requestId, status: "FAILED", error: code }, 503);
    }
    return json({ requestId: input.requestId, status: current.status || "SIGNED", txHash: current.tx_hash,
      explorerUrl: explorerTx(current.tx_hash), error: "broadcast_or_confirmation_pending" }, 202);
  }
}
async function readTextLimited(request, maxBytes) {
  const reader = request.body?.getReader();
  if (!reader) throw new Error("invalid_request_body");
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
  return new TextDecoder().decode(bytes);
}

async function singleOrderPayoutPreflight(env, provider) {
  const orderId = env.TESTNET_SINGLE_ORDER_PAYOUT_ID;
  if (typeof orderId !== "string" || !/^ME-TN-[a-fA-F0-9]{32}$/.test(orderId)) return json({ error: "single_order_payout_not_configured" }, 503);
  if (env.TESTNET_AUTO_PAYOUT_ENABLED === "true") return json({ error: "automatic_payout_must_remain_disabled" }, 409);
  const [order, intent, cancellation] = await Promise.all([
    env.DB.prepare("SELECT * FROM me_testnet_orders WHERE order_id = ?").bind(orderId).first(),
    env.DB.prepare("SELECT * FROM me_testnet_payout_intents WHERE order_id = ?").bind(orderId).first(),
    env.DB.prepare("SELECT order_id FROM me_testnet_order_cancellations WHERE order_id = ?").bind(orderId).first()
  ]);
  if (!order || !intent) return json({ error: "single_order_or_intent_not_found" }, 404);
  if (cancellation) return json({ error: "me_order_cancelled" }, 409);
  let sameRecipient = false;
  try { sameRecipient = getAddress(order.payout_recipient) === getAddress(intent.recipient); } catch {}
  const requestId = "MECUSDT-TN-" + orderId.slice(6).toLowerCase();
  if (order.status !== "PAYOUT_QUEUED" || order.payout_intent_status !== "QUEUED" || intent.status !== "QUEUED" ||
      order.source_network_id !== "mechain_400-1" || intent.source_network_id !== "mechain_400-1" ||
      order.source_tx_hash?.toUpperCase() !== intent.source_tx_hash?.toUpperCase() || !sameRecipient ||
      order.locked_usdt_base_units !== intent.amount_base_units || (intent.payout_request_id && intent.payout_request_id !== requestId) || intent.bsc_tx_hash) {
    return json({ error: "single_order_payout_integrity_check_failed" }, 409);
  }
  try {
    validateSignerEnv(env);
    const network = await provider.getNetwork();
    if (network.chainId !== CHAIN_ID) return json({ error: "rpc_chain_id_mismatch" }, 503);
    const details = await tokenFor(provider, env);
    const decimals = details.decimals;
    const amount = BigInt(intent.amount_base_units);
    const cap = parseUnits(env.TESTNET_MAX_PAYOUT_AMOUNT, decimals);
    if (amount <= 0n || amount > cap) return json({ error: "single_order_amount_invalid_or_over_cap" }, 400);
    const wallet = new Wallet(env.TESTNET_PAYOUT_PRIVATE_KEY);
    const [tokenBalance, gasBalance, feeData] = await Promise.all([details.token.balanceOf(wallet.address), provider.getBalance(wallet.address), provider.getFeeData()]);
    if (!feeData.gasPrice) return json({ error: "testnet_gas_price_unavailable" }, 503);
    const call = await details.token.transfer.populateTransaction(getAddress(order.payout_recipient), amount);
    const gas = await provider.estimateGas({ from: wallet.address, to: details.address, data: call.data, value: 0n });
    const gasLimit = gas * 120n / 100n;
    const estimatedGasCost = gasLimit * feeData.gasPrice;
    return json({ ok: tokenBalance >= amount && gasBalance >= estimatedGasCost, readOnly: true, orderId, requestId,
      network: "bsc-testnet", chainId: Number(network.chainId), tokenSymbol: details.symbol, tokenContract: details.address,
      recipient: getAddress(order.payout_recipient), amount: formatUnits(amount, decimals), amountBaseUnits: amount.toString(),
      tokenBalance: formatUnits(tokenBalance, decimals), tokenBalanceSufficient: tokenBalance >= amount,
      signerAddress: wallet.address, nativeBalanceTbnb: formatUnits(gasBalance, 18),
      estimatedGasCostTbnb: formatUnits(estimatedGasCost, 18), gasBalanceSufficient: gasBalance >= estimatedGasCost,
      payoutEnabledGlobally: env.TESTNET_PAYOUT_ENABLED === "true", autoPayoutEnabled: env.TESTNET_AUTO_PAYOUT_ENABLED === "true",
      note: "Read-only exact-order balance and gas preflight; no signing, database writes, or broadcast." });
  } catch (error) { return json({ error: String(error?.message || "single_order_preflight_failed") }, 503); }
}
async function executeSingleOrderPayout(request, env, provider) {
  if (request.method !== "POST") return json({ error: "method_not_allowed" }, 405);
  if (env.TESTNET_PAYOUT_ENABLED !== "true") return json({ error: "testnet_payout_disabled" }, 403);
  const orderId = env.TESTNET_SINGLE_ORDER_PAYOUT_ID;
  if (typeof orderId !== "string" || !/^ME-TN-[a-fA-F0-9]{32}$/.test(orderId)) return json({ error: "single_order_payout_not_configured" }, 503);
  if (env.TESTNET_AUTO_PAYOUT_ENABLED === "true") return json({ error: "automatic_payout_must_remain_disabled" }, 409);
  const [order, intent, cancellation] = await Promise.all([
    env.DB.prepare("SELECT * FROM me_testnet_orders WHERE order_id = ?").bind(orderId).first(),
    env.DB.prepare("SELECT * FROM me_testnet_payout_intents WHERE order_id = ?").bind(orderId).first(),
    env.DB.prepare("SELECT order_id FROM me_testnet_order_cancellations WHERE order_id = ?").bind(orderId).first()
  ]);
  if (!order || !intent) return json({ error: "single_order_or_intent_not_found" }, 404);
  if (cancellation) return json({ error: "me_order_cancelled" }, 409);
  let sameRecipient = false;
  try { sameRecipient = getAddress(order.payout_recipient) === getAddress(intent.recipient); } catch {}
  const requestId = "MECUSDT-TN-" + orderId.slice(6).toLowerCase();
  if (order.status !== "PAYOUT_QUEUED" || order.payout_intent_status !== "QUEUED" || intent.status !== "QUEUED" ||
      order.source_network_id !== "mechain_400-1" || intent.source_network_id !== "mechain_400-1" ||
      order.source_tx_hash?.toUpperCase() !== intent.source_tx_hash?.toUpperCase() || !sameRecipient ||
      order.locked_usdt_base_units !== intent.amount_base_units || !/^[1-9][0-9]*$/.test(String(intent.amount_base_units || "")) ||
      (intent.payout_request_id && intent.payout_request_id !== requestId) || intent.bsc_tx_hash) {
    return json({ error: "single_order_payout_integrity_check_failed" }, 409);
  }
  const decimals = Number(env.TESTNET_TOKEN_DECIMALS);
  if (!Number.isInteger(decimals) || decimals < 0 || decimals > 18) return json({ error: "testnet_token_decimals_invalid" }, 503);
  let amount;
  try { amount = BigInt(intent.amount_base_units); if (amount <= 0n || amount > parseUnits(env.TESTNET_MAX_PAYOUT_AMOUNT, decimals)) throw new Error(); }
  catch { return json({ error: "single_order_amount_invalid_or_over_cap" }, 400); }
  const payoutRequest = new Request("https://internal/admin/testnet/payout", {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ requestId, recipient: getAddress(order.payout_recipient), amount: formatUnits(amount, decimals) })
  });
  const response = await createPayout(payoutRequest, env, provider, { singleOrderOnly: true });
  const result = await response.json();
  return json({ orderId, requestId, payoutStatus: result.status || null, payoutTxHash: result.txHash || null,
    ...(result.error ? { error: result.error } : {}), ...(result.note ? { note: result.note } : {}),
    singleOrderOnly: true, automaticPayout: false }, response.status);
}
async function readOnlyPayoutPreflight(env, provider) {
  try {
    validateSignerEnv(env);
    const network = await provider.getNetwork();
    if (network.chainId !== CHAIN_ID) return json({ error: "rpc_chain_id_mismatch" }, 503);
    const details = await tokenFor(provider, env);
    const wallet = new Wallet(env.TESTNET_PAYOUT_PRIVATE_KEY);
    const amount = parseUnits("10.13", details.decimals);
    const [tokenBalance, gasBalance, feeData] = await Promise.all([
      details.token.balanceOf(wallet.address),
      provider.getBalance(wallet.address),
      provider.getFeeData()
    ]);
    const call = await details.token.transfer.populateTransaction(
      "0x3F1F7BAc4a28b22178bcC818c9B40aDa8ddb1F01", amount
    );
    const gas = await provider.estimateGas({
      from: wallet.address, to: details.address, data: call.data, value: 0n
    });
    const gasLimit = gas * 120n / 100n;
    if (!feeData.gasPrice) return json({ error: "testnet_gas_price_unavailable" }, 503);
    const estimatedGasCost = gasLimit * feeData.gasPrice;
    return json({
      ok: true,
      readOnly: true,
      network: "bsc-testnet",
      chainId: Number(network.chainId),
      signerAddress: wallet.address,
      tokenContract: details.address,
      tokenSymbol: details.symbol,
      tokenDecimals: details.decimals,
      tokenBalance: (Number(tokenBalance) / (10 ** details.decimals)).toFixed(Math.min(details.decimals, 8)),
      requiredTokenAmount: "10.13",
      tokenBalanceSufficient: tokenBalance >= amount,
      nativeBalanceTbnb: (Number(gasBalance) / 1e18).toFixed(8),
      estimatedGasCostTbnb: (Number(estimatedGasCost) / 1e18).toFixed(8),
      gasBalanceSufficient: gasBalance >= estimatedGasCost,
      note: "Read-only balance and gas preflight. No signing, database writes, or transaction broadcast."
    });
  } catch (error) {
    return json({ error: String(error?.message || "testnet_preflight_failed") }, 503);
  }
}

async function receiveMecTestnetHmacProbe(request, env) {
  if (request.method !== "POST") return json({ error: "method_not_allowed" }, 405);
  if (!env.DB || typeof env.DB.prepare !== "function") {
    return json({ error: "testnet_database_not_configured" }, 503);
  }
  const secret = env.ME_TESTNET_PAYOUT_HMAC_SECRET;
  if (typeof secret !== "string" || secret.length < 32) {
    return json({ error: "service_auth_not_configured" }, 503);
  }

  let rawBody;
  try { rawBody = await readTextLimited(request, 1024); }
  catch (error) {
    return json({ error: error instanceof RangeError ? "request_too_large" : "invalid_request_body" },
      error instanceof RangeError ? 413 : 400);
  }
  const auth = await verifyMecPayoutIntentSignature({
    body: rawBody,
    secret,
    timestamp: request.headers.get("x-els-timestamp"),
    nonce: request.headers.get("x-els-nonce"),
    signature: request.headers.get("x-els-signature")
  });
  if (!auth.ok) {
    const status = auth.error === "service_auth_not_configured" ? 503 : 401;
    return json({ error: auth.error }, status);
  }

  let input;
  try { input = JSON.parse(rawBody); }
  catch { return json({ error: "invalid_json" }, 400); }
  if (!input || typeof input !== "object" || Array.isArray(input) ||
      Object.keys(input).length !== 1 || typeof input.probeId !== "string" ||
      !/^[a-f0-9]{32}$/.test(input.probeId)) {
    return json({ error: "invalid_hmac_probe_payload" }, 400);
  }

  const now = new Date().toISOString();
  const nonceClaim = await env.DB.prepare(
    "INSERT INTO me_testnet_service_nonces (nonce, issued_at, consumed_at) VALUES (?, ?, ?) ON CONFLICT(nonce) DO NOTHING"
  ).bind(auth.nonce, auth.timestamp, now).run();
  if (Number(nonceClaim.meta?.changes ?? 0) !== 1) {
    return json({ error: "service_request_replay_detected" }, 409);
  }
  try {
    const retentionCutoff = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
    await env.DB.prepare(
      "DELETE FROM me_testnet_service_nonces WHERE consumed_at < ?"
    ).bind(retentionCutoff).run();
  } catch {}

  return json({
    ok: true,
    probeId: input.probeId,
    network: "mechain_400-1",
    note: "Authenticated HMAC probe only; no order, deposit, payout intent, signing, or transfer."
  });
}

async function receiveMecTestnetPayoutIntent(request, env) {
  if (request.method !== "POST") return json({ error: "method_not_allowed" }, 405);
  if (!env.DB || typeof env.DB.prepare !== "function") {
    return json({ error: "testnet_database_not_configured" }, 503);
  }
  const secret = env.ME_TESTNET_PAYOUT_HMAC_SECRET;
  if (typeof secret !== "string" || secret.length < 32) {
    return json({ error: "service_auth_not_configured" }, 503);
  }

  let rawBody;
  try { rawBody = await readTextLimited(request, 8192); }
  catch (error) {
    return json({ error: error instanceof RangeError ? "request_too_large" : "invalid_request_body" },
      error instanceof RangeError ? 413 : 400);
  }
  const auth = await verifyMecPayoutIntentSignature({
    body: rawBody,
    secret,
    timestamp: request.headers.get("x-els-timestamp"),
    nonce: request.headers.get("x-els-nonce"),
    signature: request.headers.get("x-els-signature")
  });
  if (!auth.ok) {
    const status = auth.error === "service_auth_not_configured" ? 503 : 401;
    return json({ error: auth.error }, status);
  }

  let input;
  try { input = JSON.parse(rawBody); } catch { return json({ error: "invalid_json" }, 400); }
  const allowed = [
    "orderId", "sourceNetworkId", "sourceTxHash", "sourceSender",
    "sourceDepositAddress", "sourceAmountBaseUnits", "sourceHeight",
    "recipient", "amountBaseUnits"
  ];
  if (!input || typeof input !== "object" || Array.isArray(input) ||
      Object.keys(input).length !== allowed.length ||
      Object.keys(input).some((key) => !allowed.includes(key))) {
    return json({ error: "invalid_mec_payout_intent_fields" }, 400);
  }
  if (typeof input.orderId !== "string" || !/^([A-Za-z0-9_-]){1,80}$/.test(input.orderId) ||
      input.sourceNetworkId !== "mechain_400-1" ||
      typeof input.sourceTxHash !== "string" || !/^[A-Fa-f0-9]{64}$/.test(input.sourceTxHash) ||
      !isValidMeBech32Address(input.sourceSender) ||
      !isValidMeBech32Address(input.sourceDepositAddress) ||
      !isValidMeBech32Address(env.ME_TESTNET_DEPOSIT_ADDRESS) ||
      input.sourceDepositAddress !== env.ME_TESTNET_DEPOSIT_ADDRESS ||
      typeof input.sourceAmountBaseUnits !== "string" || !/^[1-9][0-9]*$/.test(input.sourceAmountBaseUnits) ||
      typeof input.sourceHeight !== "string" || !/^[1-9][0-9]*$/.test(input.sourceHeight) ||
      !isAddress(input.recipient) ||
      typeof input.amountBaseUnits !== "string" || !/^[1-9][0-9]*$/.test(input.amountBaseUnits)) {
    return json({ error: "invalid_mec_payout_intent" }, 400);
  }

  const sourceOrder = await env.DB.prepare(
    "SELECT * FROM me_testnet_orders WHERE order_id = ?"
  ).bind(input.orderId).first();
  if (!sourceOrder) return json({ error: "me_testnet_source_order_not_found" }, 404);
  if (!["MEC_VERIFIED", "PAYOUT_QUEUED"].includes(sourceOrder.status) ||
      sourceOrder.source_network_id !== input.sourceNetworkId ||
      sourceOrder.source_tx_hash?.toUpperCase() !== input.sourceTxHash.toUpperCase() ||
      sourceOrder.expected_sender !== input.sourceSender ||
      sourceOrder.deposit_address !== input.sourceDepositAddress ||
      sourceOrder.expected_mec_base_units !== String(input.sourceAmountBaseUnits) ||
      sourceOrder.source_height !== String(input.sourceHeight) ||
      getAddress(sourceOrder.payout_recipient) !== getAddress(input.recipient) ||
      sourceOrder.locked_usdt_base_units !== String(input.amountBaseUnits)) {
    return json({ error: "mec_payout_intent_does_not_match_immutable_order" }, 409);
  }

  let decimals;
  let maximum;
  let amount;
  try {
    decimals = Number(env.TESTNET_TOKEN_DECIMALS);
    if (!Number.isInteger(decimals) || decimals < 0 || decimals > 18) throw new Error();
    maximum = parseUnits(env.TESTNET_MAX_PAYOUT_AMOUNT, decimals);
    amount = BigInt(input.amountBaseUnits);
    if (amount <= 0n || amount > maximum) throw new Error();
  } catch {
    return json({ error: "mec_payout_intent_amount_invalid_or_over_cap" }, 400);
  }

  const now = new Date().toISOString();
  const nonceClaim = await env.DB.prepare(
    "INSERT INTO me_testnet_service_nonces (nonce, issued_at, consumed_at) VALUES (?, ?, ?) ON CONFLICT(nonce) DO NOTHING"
  ).bind(auth.nonce, auth.timestamp, now).run();
  if (Number(nonceClaim.meta?.changes ?? 0) !== 1) {
    return json({ error: "service_request_replay_detected" }, 409);
  }

  // Signatures expire after five minutes. Retain consumed nonces for 24 hours
  // to cover clock skew and operational retries, then prune old rows. Cleanup
  // is best-effort: a maintenance failure must not block a valid signed intent.
  try {
    const retentionCutoff = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
    await env.DB.prepare(
      "DELETE FROM me_testnet_service_nonces WHERE consumed_at < ?"
    ).bind(retentionCutoff).run();
  } catch {}

  // The unified Worker stores the gateway's verified block evidence on the
  // immutable ME order before it calls this in-process payout module. Prefer
  // that evidence so the customer flow does not make a second /tx RPC lookup.
  let evidence;
  if (typeof sourceOrder.source_evidence_json === "string") {
    let storedEvidence;
    try { storedEvidence = JSON.parse(sourceOrder.source_evidence_json); }
    catch { return json({ error: "me_testnet_source_evidence_invalid" }, 409); }
    const validStoredEvidence =
      storedEvidence?.verified === true &&
      storedEvidence?.sourceNetwork === input.sourceNetworkId &&
      storedEvidence?.txHash?.toUpperCase() === input.sourceTxHash.toUpperCase() &&
      storedEvidence?.sender === input.sourceSender &&
      storedEvidence?.recipient === input.sourceDepositAddress &&
      storedEvidence?.amountBaseUnits === String(input.sourceAmountBaseUnits) &&
      storedEvidence?.height === String(input.sourceHeight) &&
      storedEvidence?.denom === ME_TESTNET_DENOM &&
      /^[1-9][0-9]*$/.test(storedEvidence?.height || "") &&
      /^[1-9][0-9]*$/.test(storedEvidence?.latestHeight || "") &&
      Number.isSafeInteger(storedEvidence?.confirmations) &&
      storedEvidence.confirmations >= MIN_CONFIRMATIONS &&
      BigInt(storedEvidence.latestHeight) - BigInt(storedEvidence.height) + 1n === BigInt(storedEvidence.confirmations);
    if (!validStoredEvidence) {
      return json({ error: "me_testnet_source_evidence_mismatch" }, 409);
    }
    evidence = {
      txHash: storedEvidence.txHash.toUpperCase(),
      sender: storedEvidence.sender,
      recipient: storedEvidence.recipient,
      amountBaseUnits: storedEvidence.amountBaseUnits,
      height: storedEvidence.height,
      latestHeight: storedEvidence.latestHeight,
      confirmations: storedEvidence.confirmations,
      verified: true,
      verificationSource: storedEvidence.verificationSource || "persisted_gateway_block_evidence"
    };
  } else {
    // Compatibility for older orders created before the unified gateway
    // persisted order-bound block evidence. Prefer previously recorded
    // signed GitHub evidence, then fall back to the legacy read-only verifier.
    let githubEvidenceRow = null;
    try {
      githubEvidenceRow = await env.DB.prepare(
        "SELECT tx_hash, evidence_json FROM me_testnet_github_verification_evidence WHERE order_id = ?"
      ).bind(input.orderId).first();
    } catch {
      // Older test fixtures or an unavailable optional evidence table.
    }
    if (githubEvidenceRow && typeof githubEvidenceRow.evidence_json === "string") {
      let githubEvidence;
      try { githubEvidence = JSON.parse(githubEvidenceRow.evidence_json); }
      catch { return json({ error: "github_verification_evidence_invalid" }, 409); }
      const validGithubEvidence =
        githubEvidenceRow.tx_hash?.toUpperCase() === input.sourceTxHash.toUpperCase() &&
        githubEvidence?.chainId === "mechain_400-1" &&
        githubEvidence?.txHash?.toUpperCase() === input.sourceTxHash.toUpperCase() &&
        githubEvidence?.sender === input.sourceSender &&
        githubEvidence?.recipient === input.sourceDepositAddress &&
        githubEvidence?.amountBaseUnits === String(input.sourceAmountBaseUnits) &&
        githubEvidence?.height === String(input.sourceHeight) &&
        githubEvidence?.verified === true &&
        /^[1-9][0-9]*$/.test(githubEvidence?.height || "") &&
        /^[1-9][0-9]*$/.test(githubEvidence?.latestHeight || "") &&
        Number.isSafeInteger(githubEvidence?.confirmations) &&
        githubEvidence.confirmations >= MIN_CONFIRMATIONS &&
        BigInt(githubEvidence.latestHeight) - BigInt(githubEvidence.height) + 1n === BigInt(githubEvidence.confirmations);
      if (!validGithubEvidence) {
        return json({ error: "github_verification_evidence_mismatch" }, 409);
      }
      evidence = {
        txHash: githubEvidence.txHash.toUpperCase(),
        sender: githubEvidence.sender,
        recipient: githubEvidence.recipient,
        amountBaseUnits: githubEvidence.amountBaseUnits,
        height: githubEvidence.height,
        latestHeight: githubEvidence.latestHeight,
        confirmations: githubEvidence.confirmations,
        verified: true,
        verificationSource: "signed_github_actions_evidence"
      };
    } else {
      try {
        evidence = await verifyMeTestnetBankSend({
          txHash: input.sourceTxHash,
          expectedSender: input.sourceSender,
          expectedRecipient: input.sourceDepositAddress,
          expectedAmountBaseUnits: input.sourceAmountBaseUnits,
          fetchImpl: typeof env.ME_TESTNET_FETCH === "function" ? env.ME_TESTNET_FETCH : fetch
        });
      } catch (error) {
        return json({ error: String(error?.message || "me_testnet_source_verification_failed") }, 422);
      }
    }
  }
  if (evidence.height !== String(input.sourceHeight) ||
      evidence.amountBaseUnits !== String(input.sourceAmountBaseUnits) ||
      evidence.txHash !== input.sourceTxHash.toUpperCase()) {
    return json({ error: "mec_source_evidence_mismatch" }, 422);
  }

  try {
    await env.DB.prepare(
      "INSERT INTO me_testnet_payout_intents (order_id, source_tx_hash, source_network_id, source_sender, source_deposit_address, source_amount_base_units, recipient, amount_base_units, status, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'QUEUED', ?, ?) ON CONFLICT(order_id) DO NOTHING"
    ).bind(input.orderId, input.sourceTxHash.toUpperCase(), input.sourceNetworkId,
      input.sourceSender, input.sourceDepositAddress, String(input.sourceAmountBaseUnits),
      getAddress(input.recipient), String(input.amountBaseUnits), now, now).run();
  } catch {
    return json({ error: "mec_payout_intent_conflict" }, 409);
  }

  const existing = await env.DB.prepare(
    "SELECT * FROM me_testnet_payout_intents WHERE order_id = ?"
  ).bind(input.orderId).first();
  if (!existing ||
      existing.source_tx_hash !== input.sourceTxHash.toUpperCase() ||
      existing.source_network_id !== input.sourceNetworkId ||
      existing.source_sender !== input.sourceSender ||
      existing.source_deposit_address !== input.sourceDepositAddress ||
      existing.source_amount_base_units !== String(input.sourceAmountBaseUnits) ||
      getAddress(existing.recipient) !== getAddress(input.recipient) ||
      existing.amount_base_units !== String(input.amountBaseUnits)) {
    return json({ error: "mec_payout_intent_payload_conflict" }, 409);
  }
  return json({
    orderId: existing.order_id,
    status: existing.status,
    sourceNetwork: existing.source_network_id,
    sourceTxHash: existing.source_tx_hash,
    recipient: existing.recipient,
    amountBaseUnits: existing.amount_base_units,
    note: "Queued for separate review. This endpoint never signs or broadcasts a payout."
  }, 202);
}


async function executeAutoPayoutIntent(request, env) {
  if (request.method !== "POST") return json({ error: "method_not_allowed" }, 405);
  if (env.TESTNET_PAYOUT_ENABLED !== "true" || env.TESTNET_AUTO_PAYOUT_ENABLED !== "true") {
    return json({ error: "automatic_testnet_payout_disabled" }, 403);
  }
  if (!env.DB || typeof env.DB.prepare !== "function") {
    return json({ error: "testnet_database_not_configured" }, 503);
  }
  const secret = env.ME_TESTNET_PAYOUT_HMAC_SECRET;
  if (typeof secret !== "string" || secret.length < 32) {
    return json({ error: "service_auth_not_configured" }, 503);
  }
  let rawBody;
  try { rawBody = await readTextLimited(request, 2048); }
  catch (error) {
    return json({ error: error instanceof RangeError ? "request_too_large" : "invalid_request_body" },
      error instanceof RangeError ? 413 : 400);
  }
  const auth = await verifyMecPayoutIntentSignature({
    body: rawBody, secret,
    timestamp: request.headers.get("x-els-timestamp"),
    nonce: request.headers.get("x-els-nonce"),
    signature: request.headers.get("x-els-signature")
  });
  if (!auth.ok) return json({ error: auth.error }, auth.error === "service_auth_not_configured" ? 503 : 401);
  let input;
  try { input = JSON.parse(rawBody); } catch { return json({ error: "invalid_json" }, 400); }
  if (!input || typeof input !== "object" || Array.isArray(input) ||
      Object.keys(input).length !== 1 || typeof input.orderId !== "string" ||
      !/^ME-TN-[a-fA-F0-9]{32}$/.test(input.orderId)) {
    return json({ error: "invalid_auto_payout_trigger" }, 400);
  }

  const now = new Date().toISOString();
  const nonceClaim = await env.DB.prepare(
    "INSERT INTO me_testnet_service_nonces (nonce, issued_at, consumed_at) VALUES (?, ?, ?) ON CONFLICT(nonce) DO NOTHING"
  ).bind(auth.nonce, auth.timestamp, now).run();
  if (Number(nonceClaim.meta?.changes ?? 0) !== 1) {
    return json({ error: "service_request_replay_detected" }, 409);
  }

  const orderId = input.orderId;
  const [order, intent, cancellation] = await Promise.all([
    env.DB.prepare("SELECT * FROM me_testnet_orders WHERE order_id = ?").bind(orderId).first(),
    env.DB.prepare("SELECT * FROM me_testnet_payout_intents WHERE order_id = ?").bind(orderId).first(),
    env.DB.prepare("SELECT order_id FROM me_testnet_order_cancellations WHERE order_id = ?").bind(orderId).first()
  ]);
  if (!order || !intent) return json({ error: "verified_order_or_intent_not_found" }, 404);
  if (cancellation) return json({ error: "me_order_cancelled" }, 409);
  let sameRecipient = false;
  try {
    sameRecipient = getAddress(order.payout_recipient) === getAddress(intent.recipient);
  } catch {}
  if (order.status !== "PAYOUT_QUEUED" || order.payout_intent_status !== "QUEUED" ||
      intent.status !== "QUEUED" ||
      order.source_network_id !== "mechain_400-1" ||
      intent.source_network_id !== "mechain_400-1" ||
      order.source_tx_hash?.toUpperCase() !== intent.source_tx_hash?.toUpperCase() ||
      !sameRecipient ||
      order.locked_usdt_base_units !== intent.amount_base_units ||
      !/^[1-9][0-9]*$/.test(String(intent.amount_base_units || ""))) {
    return json({ error: "auto_payout_order_intent_mismatch" }, 409);
  }
  const suffix = /^ME-TN-([a-fA-F0-9]{32})$/.exec(orderId)?.[1]?.toLowerCase();
  if (!suffix) return json({ error: "auto_payout_order_id_invalid" }, 400);
  let decimals;
  let amount;
  try {
    decimals = Number(env.TESTNET_TOKEN_DECIMALS);
    if (!Number.isInteger(decimals) || decimals < 0 || decimals > 18) throw new Error();
    amount = BigInt(intent.amount_base_units);
    const cap = parseUnits(env.TESTNET_MAX_PAYOUT_AMOUNT, decimals);
    if (amount <= 0n || amount > cap) throw new Error();
  } catch {
    return json({ error: "auto_payout_amount_invalid_or_over_cap" }, 400);
  }
  const payoutRequestId = "MECUSDT-TN-" + suffix;
  const payoutRequest = new Request("https://internal/admin/testnet/payout", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      requestId: payoutRequestId,
      recipient: getAddress(order.payout_recipient),
      amount: formatUnits(amount, decimals)
    })
  });
  const payoutResponse = await createPayout(payoutRequest, env, providerFor(env));
  const payoutResult = await payoutResponse.json();
  return json({
    orderId,
    requestId: payoutRequestId,
    payoutStatus: payoutResult.status || null,
    payoutTxHash: payoutResult.txHash || null,
    ...(payoutResult.error ? { error: payoutResult.error } : {}),
    ...(payoutResult.note ? { note: payoutResult.note } : {}),
    automaticPayout: true
  }, payoutResponse.status);
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === "/health") {
      if (request.method !== "GET") return json({ error: "method_not_allowed" }, 405);
      return json({
        service: "BSC Testnet payout intent inbox",
        network: "bsc-testnet",
        chainId: 97,
        mode: env.TESTNET_PAYOUT_ENABLED === "true" ? "testnet-payout-enabled" : "queue-only",
        payoutEnabled: env.TESTNET_PAYOUT_ENABLED === "true",
        signingEnabled: env.TESTNET_PAYOUT_ENABLED === "true",
        broadcastEnabled: env.TESTNET_PAYOUT_ENABLED === "true"
      });
    }
    if (url.pathname === "/internal/testnet/hmac-fingerprint") {
      if (request.method !== "GET") return json({ error: "method_not_allowed" }, 405);
      return hmacSecretFingerprint(env.ME_TESTNET_PAYOUT_HMAC_SECRET);
    }
    if (url.pathname === "/internal/testnet/hmac-probe") {
      return receiveMecTestnetHmacProbe(request, env);
    }
    if (url.pathname === "/internal/testnet/mec-payout-intents") {
      return receiveMecTestnetPayoutIntent(request, env);
    }
    if (url.pathname === "/internal/testnet/execute-payout-intent") {
      return executeAutoPayoutIntent(request, env);
    }
    if (!url.pathname.startsWith("/admin/testnet/")) return json({ error: "not_found" }, 404);
    if (!authorized(request, env)) return json({ error: "unauthorized" }, 401);
    try { validateEnv(env); } catch (error) { return json({ error: error.message }, 503); }
    const provider = providerFor(env);
    try {
      if (request.method === "GET" && url.pathname === "/admin/testnet/single-order-payout-preflight") return await singleOrderPayoutPreflight(env, provider);
      if (request.method === "POST" && url.pathname === "/admin/testnet/single-order-payout") return await executeSingleOrderPayout(request, env, provider);
      if (request.method === "GET" && url.pathname === "/admin/testnet/payout-preflight") return await readOnlyPayoutPreflight(env, provider);
      if (request.method === "POST" && url.pathname === "/admin/testnet/payout") return await createPayout(request, env, provider);
      const syncMeMatch = /^\/admin\/testnet\/payout\/([A-Za-z0-9_-]{12,100})\/sync-me-order$/.exec(url.pathname);
      if (request.method === "POST" && syncMeMatch) {
        const payout = await getRequest(env.DB, syncMeMatch[1]);
        if (!payout) return json({ error: "payout_request_not_found" }, 404);
        if (payout.status !== "CONFIRMED") return json({ error: "payout_not_confirmed", status: payout.status }, 409);
        const meOrderSync = await syncConfirmedPayoutToMeOrder(env.DB, syncMeMatch[1]);
        return json({ requestId: syncMeMatch[1], status: payout.status, txHash: payout.tx_hash, meOrderSync },
          meOrderSync.synced ? 200 : 409);
      }
      const reconcileMatch = /^\/admin\/testnet\/payout\/([A-Za-z0-9_-]{12,100})\/reconcile$/.exec(url.pathname);
      if (request.method === "POST" && reconcileMatch) {
        return await inspectRequest(provider, env, reconcileMatch[1], { persist: true });
      }
      const recoveryMatch = /^\/admin\/testnet\/payout\/([A-Za-z0-9_-]{12,100})\/rebroadcast$/.exec(url.pathname);
      if (request.method === "POST" && recoveryMatch) {
        const network = await provider.getNetwork();
        if (network.chainId !== CHAIN_ID) return json({ error: "rpc_chain_id_mismatch" }, 503);
        return await rebroadcastSavedPayout(env, provider, recoveryMatch[1]);
      }
      const match = /^\/admin\/testnet\/payout\/([A-Za-z0-9_-]{12,100})$/.exec(url.pathname);
      if (request.method === "GET" && match) {
        return await inspectRequest(provider, env, match[1]);
      }
      return json({ error: "method_not_allowed" }, 405);
    } catch { return json({ error: "testnet_payout_service_unavailable" }, 503); }
  }
};
