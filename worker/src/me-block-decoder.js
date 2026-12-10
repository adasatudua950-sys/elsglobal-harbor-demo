const MAX_TX_BYTES = 1_048_576;

function readVarint(bytes, state) {
  let value = 0n;
  let shift = 0n;
  for (let i = 0; i < 10; i++) {
    if (state.offset >= bytes.length) throw new Error("PROTOBUF_TRUNCATED_VARINT");
    const byte = bytes[state.offset++];
    value |= BigInt(byte & 0x7f) << shift;
    if ((byte & 0x80) === 0) return value;
    shift += 7n;
  }
  throw new Error("PROTOBUF_VARINT_TOO_LONG");
}

function readSafeLength(bytes, state) {
  const value = readVarint(bytes, state);
  if (value > BigInt(Number.MAX_SAFE_INTEGER)) throw new Error("PROTOBUF_LENGTH_TOO_LARGE");
  return Number(value);
}

function readField(bytes, state) {
  if (state.offset >= bytes.length) return null;
  const tagValue = readVarint(bytes, state);
  if (tagValue > BigInt(Number.MAX_SAFE_INTEGER)) throw new Error("PROTOBUF_TAG_TOO_LARGE");
  const tag = Number(tagValue);
  const field = Math.floor(tag / 8);
  const wire = tag % 8;
  if (field === 0) throw new Error("PROTOBUF_INVALID_FIELD");
  if (wire === 0) return { field, wire, value: readVarint(bytes, state) };
  if (wire === 1) {
    if (state.offset + 8 > bytes.length) throw new Error("PROTOBUF_TRUNCATED_FIXED64");
    const value = bytes.subarray(state.offset, state.offset + 8);
    state.offset += 8;
    return { field, wire, value };
  }
  if (wire === 2) {
    const length = readSafeLength(bytes, state);
    if (length < 0 || state.offset + length > bytes.length) throw new Error("PROTOBUF_TRUNCATED_BYTES");
    const value = bytes.subarray(state.offset, state.offset + length);
    state.offset += length;
    return { field, wire, value };
  }
  if (wire === 5) {
    if (state.offset + 4 > bytes.length) throw new Error("PROTOBUF_TRUNCATED_FIXED32");
    const value = bytes.subarray(state.offset, state.offset + 4);
    state.offset += 4;
    return { field, wire, value };
  }
  throw new Error("PROTOBUF_UNSUPPORTED_WIRE_TYPE");
}

function fields(bytes) {
  const state = { offset: 0 };
  const result = [];
  while (state.offset < bytes.length) result.push(readField(bytes, state));
  return result;
}

function textField(field) {
  if (!field || field.wire !== 2) throw new Error("PROTOBUF_EXPECTED_STRING");
  return new TextDecoder("utf-8", { fatal: true }).decode(field.value);
}

function decodeCoin(bytes) {
  let denom = "";
  let amount = "";
  for (const field of fields(bytes)) {
    if (field.field === 1) denom = textField(field);
    if (field.field === 2) amount = textField(field);
  }
  return { denom, amount };
}

function decodeMsgSend(bytes) {
  let fromAddress = "";
  let toAddress = "";
  const amount = [];
  for (const field of fields(bytes)) {
    if (field.field === 1) fromAddress = textField(field);
    else if (field.field === 2) toAddress = textField(field);
    else if (field.field === 3 && field.wire === 2) amount.push(decodeCoin(field.value));
  }
  return { fromAddress, toAddress, amount };
}

function decodeAny(bytes) {
  let typeUrl = "";
  let value = null;
  for (const field of fields(bytes)) {
    if (field.field === 1) typeUrl = textField(field);
    else if (field.field === 2 && field.wire === 2) value = field.value;
  }
  return { typeUrl, value };
}

/**
 * Decode a Cosmos TxRaw from a Tendermint block's base64 data.txs entry.
 * Only MsgSend messages are decoded; all other protobuf message types are ignored.
 * Malformed transaction bytes fail closed rather than being partially accepted.
 */
export function decodeMeBlockTransaction(txBase64) {
  if (typeof txBase64 !== "string" || !txBase64 || txBase64.length > Math.ceil(MAX_TX_BYTES * 4 / 3) + 8 ||
      !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(txBase64)) {
    throw new TypeError("INVALID_BLOCK_TRANSACTION_BASE64");
  }
  let binary;
  try { binary = atob(txBase64); } catch { throw new TypeError("INVALID_BLOCK_TRANSACTION_BASE64"); }
  if (!binary.length || binary.length > MAX_TX_BYTES) throw new RangeError("BLOCK_TRANSACTION_SIZE_INVALID");
  const txBytes = Uint8Array.from(binary, char => char.charCodeAt(0));

  let bodyBytes = null;
  for (const field of fields(txBytes)) {
    if (field.field === 1 && field.wire === 2) {
      if (bodyBytes) throw new Error("TX_RAW_MULTIPLE_BODY_BYTES");
      bodyBytes = field.value;
    }
  }
  if (!bodyBytes) throw new Error("TX_RAW_BODY_MISSING");

  const messages = [];
  for (const field of fields(bodyBytes)) {
    if (field.field !== 1 || field.wire !== 2) continue;
    const any = decodeAny(field.value);
    if (any.typeUrl === "/cosmos.bank.v1beta1.MsgSend") {
      if (!any.value) throw new Error("MSG_SEND_VALUE_MISSING");
      messages.push(decodeMsgSend(any.value));
    }
  }
  return { txBytes, messages };
}

export async function hashMeBlockTransaction(txBytes) {
  if (!(txBytes instanceof Uint8Array) || txBytes.length === 0 || txBytes.length > MAX_TX_BYTES) {
    throw new TypeError("INVALID_TRANSACTION_BYTES");
  }
  const digest = await crypto.subtle.digest("SHA-256", txBytes);
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, "0")).join("").toUpperCase();
}

/**
 * Extract possible incoming bank sends from a standard Cosmos REST block response.
 * Block inclusion alone is not proof of successful execution; callers MUST query
 * each candidate by hash and require tx_response.code === 0 before recording it.
 */
export async function extractIncomingMeBlockCandidates(blockPayload, {
  expectedHeight,
  expectedChainId = "me-chain",
  expectedRecipient,
  expectedDenom = "umec"
}) {
  const block = blockPayload?.block;
  const header = block?.header;
  const height = String(header?.height ?? "");
  if (String(header?.chain_id ?? "") !== expectedChainId) {
    throw new Error("ME_BLOCK_CHAIN_ID_MISMATCH");
  }
  if (!/^[1-9][0-9]*$/.test(height) || height !== String(expectedHeight)) {
    throw new Error("ME_BLOCK_HEIGHT_MISMATCH");
  }
  if (typeof expectedRecipient !== "string" || !expectedRecipient.startsWith("me1")) {
    throw new TypeError("INVALID_EXPECTED_ME_RECIPIENT");
  }
  if (!block?.data || typeof block.data !== "object") {
    throw new Error("ME_BLOCK_DATA_MISSING");
  }
  const txs = block.data.txs ?? [];
  if (!Array.isArray(txs)) throw new Error("ME_BLOCK_TRANSACTIONS_MALFORMED");

  const candidates = [];
  for (let txIndex = 0; txIndex < txs.length; txIndex++) {
    const decoded = decodeMeBlockTransaction(txs[txIndex]);
    const matches = [];
    for (const message of decoded.messages) {
      if (String(message.toAddress).toLowerCase() !== expectedRecipient.toLowerCase()) continue;
      if (!message.fromAddress || !Array.isArray(message.amount)) continue;
      for (const coin of message.amount) {
        if (coin.denom !== expectedDenom || !/^[1-9][0-9]*$/.test(String(coin.amount))) continue;
        matches.push({
          sender: message.fromAddress,
          recipient: message.toAddress,
          amountBaseUnits: String(coin.amount),
          denom: coin.denom
        });
      }
    }
    // Do not silently skip an ambiguous transfer: the caller must leave its
    // block cursor unchanged and route this block for manual review.
    if (matches.length > 1) throw new Error("ME_BLOCK_TRANSACTION_HAS_AMBIGUOUS_INCOMING_SENDS");
    if (matches.length === 0) continue;
    candidates.push({
      txHash: await hashMeBlockTransaction(decoded.txBytes),
      height,
      txIndex,
      ...matches[0]
    });
  }
  return candidates;
}
