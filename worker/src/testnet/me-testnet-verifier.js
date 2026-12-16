// Read-only ME Hub Testnet bank-send verifier.
import { isValidMeBech32Address } from "../me-address.js";
// Shared read-only verifier used by the isolated ME Testnet order gateway
// and BSC Testnet intent inbox. It queries published ME Testnet RPC/REST
// endpoints; it never signs, broadcasts, submits, or persists transactions.

export const ME_TESTNET_CHAIN_ID = "mechain_400-1";
export const ME_TESTNET_DENOM = "umec";
export const ME_TESTNET_REST_URL = "https://beta-hub-1317.explorer-testnet.me";
// Secondary read-only LCD route when the public HTTPS hostname rejects Worker egress.
// The transaction is still checked against independent HTTPS RPC chain identity/height
// and exact hash, sender, recipient, denom, amount, success code and confirmations.
export const ME_TESTNET_REST_FALLBACK_URL = "http://118.175.0.249:1317";
export const ME_TESTNET_RPC_URL = "https://beta-hub-26657.explorer-testnet.me";
export const ME_TESTNET_MIN_CONFIRMATIONS = 3;

const HASH = /^[A-Fa-f0-9]{64}$/;
const UINT = /^(0|[1-9][0-9]*)$/;

async function readJson(fetchImpl, url, endpoint) {
  let response;
  try {
    response = await fetchImpl(url, { method: "GET", headers: { accept: "application/json" }, redirect: "manual", signal: AbortSignal.timeout(10_000) });
  } catch {
    const error = new Error("me_testnet_endpoint_unreachable");
    error.endpoint = endpoint;
    error.httpStatus = null;
    throw error;
  }
  if (!response || !response.ok) {
    const status = Number(response?.status || 0);
    let code = "me_testnet_endpoint_rejected_request";
    if (status === 404 && endpoint === "rest_tx") code = "me_testnet_transaction_not_found";
    else if (status === 429 || status >= 500 || status === 0) {
      code = "me_testnet_endpoint_temporarily_unavailable";
    }
    const responseHeaders = {};
    for (const name of ["server", "cf-ray", "cf-cache-status", "content-type", "location", "via", "x-request-id"]) {
      const value = response?.headers?.get(name);
      if (value) responseHeaders[name] = value.slice(0, 200);
    }
    let responseBody = "";
    try {
      responseBody = (await response.text()).replace(/[\r\n\t]+/g, " ").slice(0, 600);
    } catch {}
    const error = new Error(code);
    error.endpoint = endpoint;
    error.httpStatus = status || null;
    error.responseHeaders = responseHeaders;
    error.responseBody = responseBody;
    throw error;
  }
  try {
    return await response.json();
  } catch {
    const error = new Error("me_testnet_response_invalid_json");
    error.endpoint = endpoint;
    error.httpStatus = Number(response.status || 200);
    throw error;
  }
}

// Try the primary REST host first, then the known direct LCD route. This is read-only;
// all transaction fields remain subject to the same strict validation below.
async function readJsonWithRestFallback(fetchImpl, path, endpoint, fallbackBaseUrl = ME_TESTNET_REST_FALLBACK_URL) {
  try {
    return await readJson(fetchImpl, ME_TESTNET_REST_URL + path, endpoint);
  } catch (primaryError) {
    if (!fallbackBaseUrl) throw primaryError;
    try {
      return await readJson(fetchImpl, String(fallbackBaseUrl).replace(/\/$/, "") + path, endpoint);
    } catch {
      throw primaryError;
    }
  }
}

/**
 * Verify one ME Hub Testnet MsgSend using only read-only public queries.
 * The expected sender, recipient and amount must come from a trusted server-side
 * test order. Never pass browser-supplied verification claims.
 */
export async function verifyMeTestnetBankSend({
  txHash,
  expectedSender,
  expectedRecipient,
  expectedAmountBaseUnits,
  fetchImpl = globalThis.fetch,
  minConfirmations = ME_TESTNET_MIN_CONFIRMATIONS
}) {
  if (typeof fetchImpl !== "function") throw new TypeError("fetch_implementation_required");
  if (typeof txHash !== "string" || !HASH.test(txHash)) throw new TypeError("me_testnet_tx_hash_invalid");
  if (typeof expectedSender !== "string" || !isValidMeBech32Address(expectedSender) ||
      typeof expectedRecipient !== "string" || !isValidMeBech32Address(expectedRecipient)) {
    throw new TypeError("me_testnet_address_invalid");
  }
  if (!UINT.test(String(expectedAmountBaseUnits ?? "")) || BigInt(expectedAmountBaseUnits) <= 0n) {
    throw new TypeError("me_testnet_expected_amount_invalid");
  }
  if (!Number.isInteger(minConfirmations) || minConfirmations < 1 || minConfirmations > 100) {
    throw new TypeError("me_testnet_confirmation_policy_invalid");
  }

  const normalizedHash = txHash.toUpperCase();
  // Use the published Tendermint RPC /status endpoint for chain identity and
  // latest height. The REST /blocks/latest route is Cloudflare-blocked from
  // Workers in this environment, while RPC /status is independently exposed.
  const statusData = await readJson(
    fetchImpl,
    ME_TESTNET_RPC_URL + "/status",
    "rpc_status"
  );
  const txData = await readJsonWithRestFallback(
    fetchImpl,
    "/cosmos/tx/v1beta1/txs/" + encodeURIComponent(normalizedHash),
    "rest_tx"
  );

  const txResponse = txData?.tx_response;
  const messages = txData?.tx?.body?.messages;
  const network = statusData?.result?.node_info?.network;
  const latestHeightText = statusData?.result?.sync_info?.latest_block_height;

  if (network !== ME_TESTNET_CHAIN_ID) throw new Error("me_testnet_chain_id_mismatch");
  if (!txResponse || String(txResponse.txhash || "").toUpperCase() !== normalizedHash) {
    throw new Error("me_testnet_transaction_hash_mismatch");
  }
  // Fail closed: only the canonical success code is accepted. Number(null),
  // Number("") and Number(false) all coerce to zero and must not count as success.
  if (txResponse.code !== 0 && txResponse.code !== "0") {
    throw new Error("me_testnet_transaction_failed");
  }
  if (!Array.isArray(messages) || messages.length !== 1) {
    throw new Error("me_testnet_transaction_message_shape_invalid");
  }

  const message = messages[0];
  if (message?.["@type"] !== "/cosmos.bank.v1beta1.MsgSend") {
    throw new Error("me_testnet_transaction_not_bank_send");
  }
  if (message.from_address !== expectedSender) throw new Error("me_testnet_sender_mismatch");
  if (message.to_address !== expectedRecipient) throw new Error("me_testnet_recipient_mismatch");
  if (!Array.isArray(message.amount) || message.amount.length !== 1 ||
      message.amount[0]?.denom !== ME_TESTNET_DENOM ||
      String(message.amount[0]?.amount) !== String(expectedAmountBaseUnits)) {
    throw new Error("me_testnet_amount_or_denom_mismatch");
  }

  const heightText = String(txResponse.height ?? "");
  if (!UINT.test(heightText) || BigInt(heightText) <= 0n ||
      !UINT.test(String(latestHeightText ?? ""))) {
    throw new Error("me_testnet_block_height_invalid");
  }
  const txHeight = BigInt(heightText);
  const latestHeight = BigInt(latestHeightText);
  if (latestHeight < txHeight) throw new Error("me_testnet_node_height_behind_transaction");
  const confirmationsBig = latestHeight - txHeight + 1n;
  if (confirmationsBig < BigInt(minConfirmations)) {
    throw new Error("me_testnet_transaction_not_finalized");
  }

  return Object.freeze({
    verified: true,
    sourceNetwork: ME_TESTNET_CHAIN_ID,
    txHash: normalizedHash,
    height: heightText,
    latestHeight: latestHeight.toString(),
    confirmations: Number(confirmationsBig),
    sender: expectedSender,
    recipient: expectedRecipient,
    amountBaseUnits: String(expectedAmountBaseUnits),
    denom: ME_TESTNET_DENOM
  });
}


/** Read-only probe of the ME Testnet REST latest-block endpoint. */
export async function probeMeTestnetRestLatestBlock({ fetchImpl = globalThis.fetch } = {}) {
  const data = await readJson(
    fetchImpl,
    ME_TESTNET_REST_URL + "/cosmos/base/tendermint/v1beta1/blocks/latest",
    "rest_latest_block"
  );
  const header = data?.block?.header || data?.sdk_block?.header;
  const chainId = header?.chain_id;
  const height = String(header?.height ?? "");
  if (chainId !== ME_TESTNET_CHAIN_ID) {
    const error = new Error("me_testnet_rest_latest_chain_id_mismatch");
    error.endpoint = "rest_latest_block";
    throw error;
  }
  if (!UINT.test(height) || BigInt(height) <= 0n) {
    const error = new Error("me_testnet_rest_latest_height_invalid");
    error.endpoint = "rest_latest_block";
    throw error;
  }
  return Object.freeze({ endpoint: "rest_latest_block", chainId, latestHeight: height });
}
