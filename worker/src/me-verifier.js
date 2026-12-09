const TX_HASH = /^[A-Fa-f0-9]{64}$/;
const UINT = /^(0|[1-9][0-9]*)$/;

function fail(message) {
  throw new Error(message);
}

function normalizeAddress(value) {
  return typeof value === "string" ? value.trim().toLowerCase() : "";
}

/**
 * Read-only ME Hub transaction verifier.
 * ME_MAINNET_REST_URL must be configured to the official ME Hub mainnet
 * Cosmos REST endpoint after the operator confirms the endpoint with Meta Earth.
 * No payout/signing occurs in this module.
 */
export async function verifyMeHubTransfer({
  restUrl,
  txHash,
  expectedRecipient,
  expectedAmountBaseUnits,
  expectedDenom = "umec",
  fetchImpl = fetch
}) {
  if (!restUrl) fail("ME_MAINNET_REST_URL is not configured");
  let parsedRestUrl;
  try {
    parsedRestUrl = new URL(restUrl);
  } catch {
    fail("ME_MAINNET_REST_URL must be a valid HTTPS URL");
  }
  if (parsedRestUrl.protocol !== "https:") {
    fail("ME_MAINNET_REST_URL must use HTTPS; unencrypted RPC responses cannot authorize payouts");
  }
  if (!TX_HASH.test(String(txHash || ""))) fail("Invalid ME transaction hash");
  if (!expectedRecipient) fail("Expected MEC recipient is required");
  if (!UINT.test(String(expectedAmountBaseUnits))) fail("Expected MEC amount must be integer base units");

  const base = restUrl.replace(/\/+$/, "");
  const headers = { accept: "application/json" };
  const networkResponse = await fetchImpl(
    `${base}/cosmos/base/tendermint/v1beta1/node_info`,
    { headers }
  );
  if (!networkResponse.ok) fail(`ME REST network check failed: HTTP ${networkResponse.status}`);
  const networkPayload = await networkResponse.json();
  const networkId = networkPayload.default_node_info?.network;
  if (networkId !== "me-chain") {
    return { verified: false, reason: "WRONG_ME_NETWORK", observedNetwork: networkId || null };
  }

  const response = await fetchImpl(
    `${base}/cosmos/tx/v1beta1/txs/${txHash.toUpperCase()}`,
    { headers }
  );
  if (!response.ok) {
    if (response.status === 404) return { verified: false, reason: "TRANSACTION_NOT_FOUND" };
    fail(`ME REST transaction query failed: HTTP ${response.status}`);
  }

  const payload = await response.json();
  const txResponse = payload.tx_response;
  const tx = payload.tx;
  if (!txResponse || !tx) return { verified: false, reason: "MALFORMED_TRANSACTION_RESPONSE" };
  if (Number(txResponse.code) !== 0) return { verified: false, reason: "TRANSACTION_FAILED" };

  const returnedHash = String(txResponse.txhash || "").toUpperCase();
  if (returnedHash !== String(txHash).toUpperCase()) {
    return { verified: false, reason: "TRANSACTION_HASH_MISMATCH" };
  }
  const height = String(txResponse.height || "");
  if (!/^[1-9][0-9]*$/.test(height)) {
    return { verified: false, reason: "TRANSACTION_HEIGHT_INVALID" };
  }

  const messages = tx.body?.messages;
  if (!Array.isArray(messages)) return { verified: false, reason: "TRANSACTION_MESSAGES_UNAVAILABLE" };

  const recipient = normalizeAddress(expectedRecipient);
  const transfers = [];
  for (const message of messages) {
    if (message["@type"] !== "/cosmos.bank.v1beta1.MsgSend") continue;
    if (normalizeAddress(message.to_address) !== recipient) continue;
    for (const coin of message.amount || []) {
      if (coin.denom !== expectedDenom) continue;
      const amount = String(coin.amount ?? "");
      if (!UINT.test(amount)) continue;
      transfers.push({
        sender: message.from_address,
        recipient: message.to_address,
        amountBaseUnits: amount,
        denom: coin.denom
      });
    }
  }

  if (transfers.length !== 1) {
    return {
      verified: false,
      reason: transfers.length === 0 ? "EXPECTED_MEC_TRANSFER_NOT_FOUND" : "AMBIGUOUS_MEC_TRANSFERS"
    };
  }

  const transfer = transfers[0];
  const actual = BigInt(transfer.amountBaseUnits);
  const expected = BigInt(expectedAmountBaseUnits);
  return {
    verified: actual >= expected,
    reason: actual < expected ? "JUMLAH_KURANG" : "VERIFIED",
    txHash: String(txResponse.txhash || txHash).toUpperCase(),
    height,
    sender: transfer.sender,
    recipient: transfer.recipient,
    amountBaseUnits: transfer.amountBaseUnits,
    denom: transfer.denom,
    actualAtLeastExpected: actual >= expected
  };
}
