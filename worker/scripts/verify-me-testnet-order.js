import { randomBytes, createHmac } from "node:crypto";
import { verifyMeTestnetBankSend, ME_TESTNET_CHAIN_ID } from "../src/testnet/me-testnet-verifier.js";

const orderId = process.env.ME_TESTNET_ORDER_ID || "";
const txHash = process.env.ME_TESTNET_TX_HASH || "";
const gatewayValue = process.env.ME_TESTNET_GATEWAY_URL || "";
const adminToken = process.env.ME_TESTNET_ADMIN_TOKEN || "";
const callbackSecret = process.env.ME_TESTNET_GITHUB_CALLBACK_SECRET || "";

function required(value, name) {
  if (!value) throw new Error(name + "_not_configured");
  return value;
}

async function main() {
  required(orderId, "ME_TESTNET_ORDER_ID");
  if (!/^[A-Za-z0-9_-]{1,80}$/.test(orderId)) throw new Error("order_id_invalid");
  if (!/^[A-Fa-f0-9]{64}$/.test(txHash)) throw new Error("tx_hash_invalid");
  required(adminToken, "ME_TESTNET_ADMIN_TOKEN");
  if (callbackSecret.length < 32) throw new Error("ME_TESTNET_GITHUB_CALLBACK_SECRET_invalid");

  const gateway = new URL(required(gatewayValue, "ME_TESTNET_GATEWAY_URL"));
  if (gateway.protocol !== "https:" || gateway.username || gateway.password ||
      gateway.search || gateway.hash || !gateway.hostname.endsWith(".workers.dev")) {
    throw new Error("gateway_url_invalid");
  }

  const orderResponse = await fetch(
    new URL("/admin/me-testnet/orders/" + encodeURIComponent(orderId) + "/github-input", gateway),
    { method: "GET", headers: { authorization: "Bearer " + adminToken, accept: "application/json" }, redirect: "error", signal: AbortSignal.timeout(10000) }
  );
  if (!orderResponse.ok) throw new Error("trusted_order_lookup_http_" + orderResponse.status);
  const order = await orderResponse.json();
  if (order.orderId !== orderId || order.chainId !== ME_TESTNET_CHAIN_ID ||
      order.status !== "AWAITING_MEC" || !order.expectedSender ||
      !order.depositAddress || !order.expectedAmountBaseUnits) {
    throw new Error("trusted_order_record_invalid_or_not_awaiting_mec");
  }

  const verified = await verifyMeTestnetBankSend({
    txHash,
    expectedSender: order.expectedSender,
    expectedRecipient: order.depositAddress,
    expectedAmountBaseUnits: order.expectedAmountBaseUnits
  });
  const evidence = {
    orderId,
    txHash: verified.txHash,
    chainId: verified.sourceNetwork,
    sender: verified.sender,
    recipient: verified.recipient,
    amountBaseUnits: verified.amountBaseUnits,
    height: verified.height,
    latestHeight: verified.latestHeight,
    confirmations: verified.confirmations,
    verified: true
  };
  const body = JSON.stringify(evidence);
  const timestamp = String(Math.floor(Date.now() / 1000));
  const nonce = randomBytes(24).toString("hex");
  const signature = createHmac("sha256", callbackSecret)
    .update(timestamp + "." + nonce + "." + body, "utf8").digest("hex");
  const callback = await fetch(new URL("/internal/testnet/github-verification-callback", gateway), {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-els-timestamp": timestamp,
      "x-els-nonce": nonce,
      "x-els-signature": signature
    },
    body,
    redirect: "error",
    signal: AbortSignal.timeout(10000)
  });
  const result = await callback.json().catch(() => ({}));
  if (!callback.ok || result.ok !== true || result.payoutTriggered !== false) {
    throw new Error("github_callback_rejected_http_" + callback.status + ":" + (result.error || "invalid_response"));
  }

  // The HMAC callback stores independently verified evidence only. This
  // authenticated second step asks the gateway to re-check that stored
  // evidence and advance the exact order into the queue-only payout state.
  const queueResponse = await fetch(
    new URL("/admin/me-testnet/orders/" + encodeURIComponent(orderId) + "/queue-from-github-evidence", gateway),
    {
      method: "POST",
      headers: {
        authorization: "Bearer " + adminToken,
        "content-type": "application/json",
        accept: "application/json"
      },
      body: JSON.stringify({ txHash: verified.txHash }),
      redirect: "error",
      signal: AbortSignal.timeout(10000)
    }
  );
  const queued = await queueResponse.json().catch(() => ({}));
  if (!queueResponse.ok || !["PAYOUT_QUEUED", "MEC_VERIFIED"].includes(queued.status)) {
    throw new Error("github_evidence_queue_rejected_http_" + queueResponse.status + ":" + (queued.error || "invalid_response"));
  }
  console.log(JSON.stringify({
    ok: true, mode: "verified-evidence-queue-only", chainId: ME_TESTNET_CHAIN_ID,
    orderId, txHash: verified.txHash, confirmations: verified.confirmations,
    evidenceStatus: result.evidenceStatus, orderStatus: queued.status,
    payoutIntentStatus: queued.payoutIntentStatus || "PENDING_DELIVERY",
    autoPayout: queued.autoPayout || { triggered: false },
    transactionsBroadcast: 0
  }, null, 2));
}

main().catch(error => {
  console.error("ME Testnet order verification failed:", error?.message || String(error));
  process.exitCode = 1;
});
