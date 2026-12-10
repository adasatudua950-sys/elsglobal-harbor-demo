import test from "node:test";
import assert from "node:assert/strict";
import { decodeMeBlockTransaction, hashMeBlockTransaction } from "../src/me-block-decoder.js";

function varint(value) {
  const out = [];
  let n = BigInt(value);
  while (n > 127n) { out.push(Number(n & 127n) | 128); n >>= 7n; }
  out.push(Number(n));
  return out;
}
function bytesField(number, value) {
  const bytes = Array.from(value);
  return [...varint((number << 3) | 2), ...varint(bytes.length), ...bytes];
}
function stringField(number, value) { return bytesField(number, new TextEncoder().encode(value)); }
function concat(...parts) { return Uint8Array.from(parts.flat()); }
function fixtureTx({ from = "me1pncwwke2r0lzavqknj7l85duv2kvxwj4e0dyjt", to = "me1nrnq23purh95la5yfs9ghm5d9yxc0u5qzul4hc", denom = "umec", amount = "1040000" } = {}) {
  const coin = concat(stringField(1, denom), stringField(2, amount));
  const msg = concat(stringField(1, from), stringField(2, to), bytesField(3, coin));
  const any = concat(stringField(1, "/cosmos.bank.v1beta1.MsgSend"), bytesField(2, msg));
  const otherAny = concat(stringField(1, "/cosmos.bank.v1beta1.MsgBurn"), bytesField(2, new Uint8Array([1, 2, 3])));\n  const body = concat(bytesField(1, otherAny), bytesField(1, any));
  const raw = concat(bytesField(1, body), bytesField(2, new Uint8Array()));
  let binary = "";
  for (const byte of raw) binary += String.fromCharCode(byte);
  return { raw, base64: btoa(binary) };
}

test("decodes a Cosmos MsgSend from TxRaw base64 block data", () => {
  const { base64 } = fixtureTx();
  const decoded = decodeMeBlockTransaction(base64);
  assert.equal(decoded.messages.length, 1);
  assert.deepEqual(decoded.messages[0], {
    fromAddress: "me1pncwwke2r0lzavqknj7l85duv2kvxwj4e0dyjt",
    toAddress: "me1nrnq23purh95la5yfs9ghm5d9yxc0u5qzul4hc",
    amount: [{ denom: "umec", amount: "1040000" }]
  });
});

test("ignores non-bank messages while retaining a valid MsgSend", () => {
  const { base64 } = fixtureTx();
  const decoded = decodeMeBlockTransaction(base64);
  assert.equal(decoded.messages.length, 1);
});

test("rejects malformed base64 and truncated protobuf", () => {
  assert.throws(() => decodeMeBlockTransaction("%%%"), /INVALID_BLOCK_TRANSACTION_BASE64/);
  assert.throws(() => decodeMeBlockTransaction("Cg=="), /TX_RAW_BODY_MISSING|PROTOBUF/);
});

test("rejects an oversized transaction before decoding", () => {
  assert.throws(() => decodeMeBlockTransaction("A".repeat(1_400_000)), /INVALID_BLOCK_TRANSACTION_BASE64|BLOCK_TRANSACTION_SIZE_INVALID/);
});

test("computes the standard uppercase SHA-256 transaction hash", async () => {
  const { raw } = fixtureTx();
  assert.match(await hashMeBlockTransaction(raw), /^[A-F0-9]{64}$/);
});
