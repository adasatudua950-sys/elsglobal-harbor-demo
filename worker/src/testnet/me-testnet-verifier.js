// Read-only ME Hub Testnet bank-send verifier.
import { isValidMeBech32Address } from "../me-address.js";
// Shared read-only verifier used by the isolated ME Testnet order gateway
// and BSC Testnet intent inbox. It queries published ME Testnet RPC/REST
// endpoints; it never signs, broadcasts, submits, or persists transactions.

export const ME_TESTNET_CHAIN_ID = "mechain_400-1";
export const ME_TESTNET_DENOM = "umec";
export const ME_TESTNET_REST_URL = "https://beta-hub-1317.explorer-testnet.me";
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
    if (status === 404 && (endpoint === "rest_tx" || endpoint === "rpc_tx")) code = "me_testnet_transaction_not_found";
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

function readVarint(bytes, state) {
  let value = 0n;
  let shift = 0n;
  for (let i = 0; i < 10; i++) {
    if (state.offset >= bytes.length) throw new Error("me_testnet_rpc_tx_malformed");
    const byte = bytes[state.offset++];
    value |= BigInt(byte & 0x7f) << shift;
    if ((byte & 0x80) === 0) return value;
    shift += 7n;
  }
  throw new Error("me_testnet_rpc_tx_malformed");
}

function readProtoFields(bytes) {
  const fields = [];
  const state = { offset: 0 };
  while (state.offset < bytes.length) {
    const key = readVarint(bytes, state);
    const fieldNumber = Number(key >> 3n);
    const wireType = Number(key & 7n);
    if (!fieldNumber) throw new Error("me_testnet_rpc_tx_malformed");
    if (wireType === 0) {
      fields.push({ fieldNumber, wireType, value: readVarint(bytes, state) });
    } else if (wireType === 2) {
      const lengthBig = readVarint(bytes, state);
      if (lengthBig > BigInt(bytes.length - state.offset)) throw new Error("me_testnet_rpc_tx_malformed");
      const length = Number(lengthBig);
      fields.push({ fieldNumber, wireType, value: bytes.subarray(state.offset, state.offset + length) });
      state.offset += length;
    } else if (wireType === 1 || wireType === 5) {
      const length = wireType === 1 ? 8 : 4;
      if (state.offset + length > bytes.length) throw new Error("me_testnet_rpc_tx_malformed");
      state.offset += length;
    } else {
      throw new Error("me_testnet_rpc_tx_malformed");
    }
  }
  return fields;
}

function oneBytes(fields, fieldNumber, required = true) {
  const matches = fields.filter((field) => field.fieldNumber === fieldNumber && field.wireType === 2);
  if (matches.length > 1 || (required && matches.length !== 1)) throw new Error("me_testnet_rpc_tx_malformed");
  return matches[0]?.value;
}

function decodeProtoString(bytes) {
  if (!bytes) return "";
  try { return new TextDecoder("utf-8", { fatal: true }).decode(bytes); }
  catch { throw new Error("me_testnet_rpc_tx_malformed"); }
}

function decodeBase64Bytes(value) {
  if (typeof value !== "string" || !value || value.length > 100000) {
    throw new Error("me_testnet_rpc_tx_malformed");
  }
  let binary;
  try { binary = atob(value); }
  catch { throw new Error("me_testnet_rpc_tx_malformed"); }
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

function decodeRpcBankSend(base64Tx) {
  const txFields = readProtoFields(decodeBase64Bytes(base64Tx));
  const bodyBytes = oneBytes(txFields, 1);
  const bodyFields = readProtoFields(bodyBytes);
  const messageBytes = bodyFields
    .filter((field) => field.fieldNumber === 1 && field.wireType === 2)
    .map((field) => field.value);
  if (messageBytes.length !== 1) throw new Error("me_testnet_transaction_message_shape_invalid");

  const anyFields = readProtoFields(messageBytes[0]);
  const typeUrl = decodeProtoString(oneBytes(anyFields, 1));
  if (!typeUrl.endsWith("/cosmos.bank.v1beta1.MsgSend")) {
    throw new Error("me_testnet_transaction_not_bank_send");
  }
  const valueBytes = oneBytes(anyFields, 2);
  const sendFields = readProtoFields(valueBytes);
  const sender = decodeProtoString(oneBytes(sendFields, 1));
  const recipient = decodeProtoString(oneBytes(sendFields, 2));
  const coinBytes = sendFields
    .filter((field) => field.fieldNumber === 3 && field.wireType === 2)
    .map((field) => field.value);
  if (coinBytes.length !== 1) throw new Error("me_testnet_amount_or_denom_mismatch");
  const coinFields = readProtoFields(coinBytes[0]);
  const denom = decodeProtoString(oneBytes(coinFields, 1));
  const amount = decodeProtoString(oneBytes(coinFields, 2));
  return { "@type": "/cosmos.bank.v1beta1.MsgSend", from_address: sender, to_address: recipient, amount: [{ denom, amount }] };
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
  // Use HTTPS Tendermint RPC for both chain status and transaction bytes.
  // The REST LCD endpoint is currently rejecting Worker requests; RPC /tx is
  // independently readable and its protobuf payload is decoded and validated locally.
  const statusData = await readJson(
    fetchImpl,
    ME_TESTNET_RPC_URL + "/status",
    "rpc_status"
  );
  const rpcTxData = await readJson(
    fetchImpl,
    ME_TESTNET_RPC_URL + "/tx?hash=0x" + encodeURIComponent(normalizedHash) + "&prove=false",
    "rpc_tx"
  );
  const rpcResult = rpcTxData?.result;
  let txResponse;
  let messages;
  if (rpcResult && typeof rpcResult.tx === "string") {
    txResponse = {
      txhash: rpcResult.hash,
      height: rpcResult.height,
      code: rpcResult.tx_result?.code
    };
    messages = [decodeRpcBankSend(rpcResult.tx)];
  } else {
    // Compatibility path for older Cosmos LCD-shaped gateways and test doubles.
    // It remains read-only and applies the same strict transaction-field checks below.
    const restData = await readJson(
      fetchImpl,
      ME_TESTNET_REST_URL + "/cosmos/tx/v1beta1/txs/" + encodeURIComponent(normalizedHash),
      "rest_tx"
    );
    txResponse = restData?.tx_response;
    messages = restData?.tx?.body?.messages;
  }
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
