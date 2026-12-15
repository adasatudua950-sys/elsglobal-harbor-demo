// Diagnostic-only ME Hub Testnet verifier using the SDK's published direct-IP endpoints.
// IMPORTANT: plain HTTP; never use this module to authorize order status changes or payouts.
import { isValidMeBech32Address } from "../me-address.js";

const CHAIN_ID = "mechain_400-1";
const DENOM = "umec";
const RPC = "http://118.175.0.249:26657";
const REST = "http://118.175.0.249:1317";
const HASH = /^[A-Fa-f0-9]{64}$/;
const UINT = /^(0|[1-9][0-9]*)$/;

async function getJson(fetchImpl, url, endpoint) {
  let response;
  try {
    response = await fetchImpl(url, {
      method: "GET",
      headers: { accept: "application/json" },
      redirect: "error",
      signal: AbortSignal.timeout(10000)
    });
  } catch (cause) {
    const error = new Error("me_testnet_diagnostic_endpoint_unreachable");
    error.endpoint = endpoint;
    const allowedCodes = new Set([
      "ECONNRESET", "ECONNREFUSED", "ETIMEDOUT", "EHOSTUNREACH",
      "ENETUNREACH", "EAI_AGAIN", "ENOTFOUND", "UND_ERR_CONNECT_TIMEOUT",
      "UND_ERR_SOCKET", "ABORT_ERR"
    ]);
    const causeName = typeof cause?.name === "string" &&
      /^[A-Za-z][A-Za-z0-9]{0,39}$/.test(cause.name) ? cause.name : null;
    const rawCode = typeof cause?.cause?.code === "string" ? cause.cause.code :
      (typeof cause?.code === "string" ? cause.code : null);
    error.causeName = causeName;
    error.causeCode = rawCode && allowedCodes.has(rawCode) ? rawCode : null;
    throw error;
  }
  if (!response.ok) {
    const error = new Error("me_testnet_diagnostic_endpoint_http_error");
    error.endpoint = endpoint;
    error.httpStatus = response.status;
    throw error;
  }
  try { return await response.json(); }
  catch {
    const error = new Error("me_testnet_diagnostic_invalid_json");
    error.endpoint = endpoint;
    throw error;
  }
}

/**
 * Read-only diagnostic. It does not update D1, mark an order verified,
 * create/deliver a payout intent, sign, or broadcast anything.
 * HTTP response is untrusted diagnostic data only.
 */
export async function diagnoseMeTestnetHttp({ txHash, expectedSender, expectedRecipient, expectedAmountBaseUnits, fetchImpl = globalThis.fetch }) {
  if (typeof txHash !== "string" || !HASH.test(txHash)) throw new TypeError("me_testnet_tx_hash_invalid");
  if (!isValidMeBech32Address(expectedSender) || !isValidMeBech32Address(expectedRecipient)) {
    throw new TypeError("me_testnet_address_invalid");
  }
  if (!UINT.test(String(expectedAmountBaseUnits ?? "")) || BigInt(expectedAmountBaseUnits) <= 0n) {
    throw new TypeError("me_testnet_expected_amount_invalid");
  }

  const hash = txHash.toUpperCase();
  if (typeof fetchImpl !== "function") throw new TypeError("fetch_implementation_required");
  const status = await getJson(fetchImpl, RPC + "/status", "rpc_status");
  const tx = await getJson(fetchImpl, REST + "/cosmos/tx/v1beta1/txs/" + encodeURIComponent(hash), "rest_tx");
  const network = status?.result?.node_info?.network;
  const latestText = String(status?.result?.sync_info?.latest_block_height ?? "");
  const txResponse = tx?.tx_response;
  const messages = tx?.tx?.body?.messages;

  const checks = {
    chainId: network === CHAIN_ID,
    txHash: String(txResponse?.txhash ?? "").toUpperCase() === hash,
    successCode: txResponse?.code === 0 || txResponse?.code === "0",
    oneMessage: Array.isArray(messages) && messages.length === 1,
    messageType: messages?.[0]?.["@type"] === "/cosmos.bank.v1beta1.MsgSend",
    sender: messages?.[0]?.from_address === expectedSender,
    recipient: messages?.[0]?.to_address === expectedRecipient,
    denom: Array.isArray(messages?.[0]?.amount) && messages[0].amount.length === 1 && messages[0].amount[0]?.denom === DENOM,
    amount: Array.isArray(messages?.[0]?.amount) && messages[0].amount.length === 1 && String(messages[0].amount[0]?.amount) === String(expectedAmountBaseUnits),
    heightValid: UINT.test(String(txResponse?.height ?? "")) && BigInt(txResponse?.height || 0) > 0n && UINT.test(latestText)
  };
  const txHeight = checks.heightValid ? BigInt(txResponse.height) : 0n;
  const latestHeight = UINT.test(latestText) ? BigInt(latestText) : 0n;
  const confirmations = latestHeight >= txHeight && txHeight > 0n ? Number(latestHeight - txHeight + 1n) : 0;
  checks.confirmations = confirmations >= 3;

  return Object.freeze({
    diagnosticOnly: true,
    transport: "HTTP (unencrypted; response is not trusted for payout authorization)",
    chainId: network ?? null,
    txHash: hash,
    height: txResponse?.height ?? null,
    latestHeight: latestText || null,
    confirmations,
    sender: messages?.[0]?.from_address ?? null,
    recipient: messages?.[0]?.to_address ?? null,
    amountBaseUnits: messages?.[0]?.amount?.[0]?.amount ?? null,
    denom: messages?.[0]?.amount?.[0]?.denom ?? null,
    checks,
    allChecksPassed: Object.values(checks).every(Boolean),
    orderStatusChanged: false,
    payoutIntentCreated: false,
    payoutBroadcast: false
  });
}
