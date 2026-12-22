import { isValidMeBech32Address } from "./me-address.js";

const TX_HASH = /^[A-Fa-f0-9]{64}$/;
const UINT = /^(0|[1-9][0-9]*)$/;
const ME_REST_TIMEOUT_MS = 10_000;

function fail(message) {
  throw new Error(message);
}

function normalizeAddress(value) {
  return typeof value === "string" ? value.trim().toLowerCase() : "";
}

/**
 * Read-only ME Hub transaction verifier.
 * Uses the HTTPS ME Hub Mainnet REST endpoint published in Meta Earth's
 * official JavaScript SDK network configuration. Live reachability and chain
 * compatibility must still be verified before activation. No payout/signing
 * occurs in this module.
 */
export async function verifyMeHubTransfer({
  restUrl,
  allowedRestHost,
  txHash,
  expectedRecipient,
  expectedSender,
  expectedAmountBaseUnits,
  expectedDenom = "umec",
  allowAnyPositiveAmount = false,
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
  if (typeof allowedRestHost !== "string" || !/^[a-z0-9.-]+$/i.test(allowedRestHost) ||
      parsedRestUrl.hostname.toLowerCase() !== allowedRestHost.toLowerCase() ||
      parsedRestUrl.username || parsedRestUrl.password || parsedRestUrl.port) {
    fail("ME_MAINNET_REST_URL must match the explicitly configured ME_MAINNET_REST_ALLOWED_HOST");
  }
  if (!TX_HASH.test(String(txHash || ""))) fail("Invalid ME transaction hash");
  if (typeof expectedRecipient !== "string" || !isValidMeBech32Address(expectedRecipient.trim())) {
    fail("Expected MEC recipient must be a valid ME Hub bech32 address");
  }
  if (typeof expectedSender !== "string" || !isValidMeBech32Address(expectedSender.trim())) {
    fail("Expected MEC sender must be a valid ME Hub bech32 address");
  }
  if (!UINT.test(String(expectedAmountBaseUnits))) fail("Expected MEC amount must be integer base units");

  const base = restUrl.replace(/\/+$/, "");
  const headers = { accept: "application/json" };
  const requestOptions = { headers, redirect: "manual", signal: AbortSignal.timeout(ME_REST_TIMEOUT_MS) };
  const networkResponse = await fetchImpl(
    `${base}/cosmos/base/tendermint/v1beta1/node_info`,
    requestOptions
  );
  if (!networkResponse.ok) fail(`ME REST network check failed: HTTP ${networkResponse.status}`);
  const networkPayload = await networkResponse.json();
  const networkId = networkPayload.default_node_info?.network;
  if (networkId !== "me-chain") {
    return { verified: false, reason: "WRONG_ME_NETWORK", observedNetwork: networkId || null };
  }

  const response = await fetchImpl(
    `${base}/cosmos/tx/v1beta1/txs/${txHash.toUpperCase()}`,
    requestOptions
  );
  if (!response.ok) {
    if (response.status === 404) return { verified: false, reason: "TRANSACTION_NOT_FOUND" };
    fail(`ME REST transaction query failed: HTTP ${response.status}`);
  }

  const payload = await response.json();
  const txResponse = payload?.tx_response;
  const tx = payload?.tx;
  if (!txResponse || typeof txResponse !== "object" || !tx || typeof tx !== "object") {
    return { verified: false, reason: "MALFORMED_TRANSACTION_RESPONSE" };
  }
  if (txResponse.code !== 0 && txResponse.code !== "0") {
    if (txResponse.code === undefined || txResponse.code === null) {
      return { verified: false, reason: "MALFORMED_TRANSACTION_RESPONSE" };
    }
    return { verified: false, reason: "TRANSACTION_FAILED" };
  }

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
    if (typeof message.from_address !== "string" || !isValidMeBech32Address(message.from_address)) continue;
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
  if (normalizeAddress(transfer.sender) !== normalizeAddress(expectedSender)) {
    return { verified: false, reason: "EXPECTED_MEC_SENDER_MISMATCH", sender: transfer.sender };
  }
  const actual = BigInt(transfer.amountBaseUnits);
  if (actual <= 0n) return { verified: false, reason: "INVALID_MEC_AMOUNT" };
  const expected = BigInt(expectedAmountBaseUnits);
  const amountMatchesExactly = actual === expected;
  return {
    verified: allowAnyPositiveAmount || amountMatchesExactly,
    reason: allowAnyPositiveAmount ? "TRANSFER_VERIFIED" : amountMatchesExactly ? "VERIFIED" : actual < expected ? "JUMLAH_KURANG" : "JUMLAH_LEBIH",
    txHash: String(txResponse.txhash || txHash).toUpperCase(),
    height,
    sender: transfer.sender,
    recipient: transfer.recipient,
    amountBaseUnits: transfer.amountBaseUnits,
    denom: transfer.denom,
    actualMatchesExpectedExactly: amountMatchesExactly
  };
}
