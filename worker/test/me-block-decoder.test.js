import test from "node:test";
import assert from "node:assert/strict";
import { decodeMeBlockTransaction, hashMeBlockTransaction, extractIncomingMeBlockCandidates } from "../src/me-block-decoder.js";
import { fetchLatestMeHubBlock, fetchMeHubBlock } from "../src/me-block-client.js";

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
function varintField(number, value) { return [...varint(number << 3), ...varint(value)]; }
function concat(...parts) { return Uint8Array.from(parts.flat()); }
function fixtureTx({ from = "me1pncwwke2r0lzavqknj7l85duv2kvxwj4e0dyjt", to = "me1nrnq23purh95la5yfs9ghm5d9yxc0u5qzul4hc", denom = "umec", amount = "1040000", duplicateSend = false } = {}) {
  const coin = concat(stringField(1, denom), stringField(2, amount));
  const msg = concat(stringField(1, from), stringField(2, to), bytesField(3, coin));
  const any = concat(stringField(1, "/cosmos.bank.v1beta1.MsgSend"), bytesField(2, msg));
  const otherAny = concat(stringField(1, "/cosmos.bank.v1beta1.MsgBurn"), bytesField(2, new Uint8Array([1, 2, 3])));
  // timeout_height is an unknown-to-this-decoder uint64 field; it may exceed JS safe integers.
  const body = concat(bytesField(1, otherAny), bytesField(1, any), varintField(3, 9007199254740993n), ...(duplicateSend ? [bytesField(1, any)] : []));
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

test("extracts incoming transfer candidates only from the expected ME block", async () => {
  const { base64 } = fixtureTx();
  const extracted = await extractIncomingMeBlockCandidates({
    block: { header: { chain_id: "me-chain", height: "12345" }, data: { txs: [base64] } }
  }, {
    expectedHeight: "12345",
    expectedRecipient: "me1nrnq23purh95la5yfs9ghm5d9yxc0u5qzul4hc"
  });
  assert.equal(extracted.candidates.length, 1);
  assert.equal(extracted.reviewItems.length, 0);
  assert.equal(extracted.candidates[0].height, "12345");
  assert.equal(extracted.candidates[0].amountBaseUnits, "1040000");
  assert.equal(extracted.candidates[0].denom, "umec");
  assert.match(extracted.candidates[0].txHash, /^[A-F0-9]{64}$/);
});

test("rejects wrong chain or block height before scanning transactions", async () => {
  const payload = { block: { header: { chain_id: "other-chain", height: "12345" }, data: { txs: [] } } };
  await assert.rejects(() => extractIncomingMeBlockCandidates(payload, {
    expectedHeight: "12345", expectedRecipient: "me1nrnq23purh95la5yfs9ghm5d9yxc0u5qzul4hc"
  }), /ME_BLOCK_CHAIN_ID_MISMATCH/);
  payload.block.header.chain_id = "me-chain";
  await assert.rejects(() => extractIncomingMeBlockCandidates(payload, {
    expectedHeight: "12346", expectedRecipient: "me1nrnq23purh95la5yfs9ghm5d9yxc0u5qzul4hc"
  }), /ME_BLOCK_HEIGHT_MISMATCH/);
});

test("routes multiple incoming sends in one block transaction to durable review", async () => {
  const { base64 } = fixtureTx({ duplicateSend: true });
  const extracted = await extractIncomingMeBlockCandidates({
    block: { header: { chain_id: "me-chain", height: "12345" }, data: { txs: [base64] } }
  }, {
    expectedHeight: "12345",
    expectedRecipient: "me1nrnq23purh95la5yfs9ghm5d9yxc0u5qzul4hc"
  });
  assert.equal(extracted.candidates.length, 0);
  assert.equal(extracted.reviewItems.length, 1);
  assert.equal(extracted.reviewItems[0].reviewReason, "AMBIGUOUS_INCOMING_SENDS");
  assert.match(extracted.reviewItems[0].txHash, /^[A-F0-9]{64}$/);
});


test("skips unknown protobuf uint64 values larger than JavaScript safe integers", () => {
  const { base64 } = fixtureTx();
  const decoded = decodeMeBlockTransaction(base64);
  assert.equal(decoded.messages.length, 1);
});

test("rejects a block response with missing block data instead of treating it as empty", async () => {
  await assert.rejects(() => extractIncomingMeBlockCandidates({
    block: { header: { chain_id: "me-chain", height: "12345" } }
  }, {
    expectedHeight: "12345",
    expectedRecipient: "me1nrnq23purh95la5yfs9ghm5d9yxc0u5qzul4hc"
  }), /ME_BLOCK_DATA_MISSING/);
});


function mockJsonResponse(payload, status = 200) {
  return { ok: status >= 200 && status < 300, status, json: async () => payload };
}
function blockPayload(height = "12345") {
  return { block: { header: { chain_id: "me-chain", height }, data: { txs: [] } } };
}

test("fetches the latest ME Hub block from the approved HTTPS REST host", async () => {
  let requestedUrl = "";
  const payload = blockPayload("98765");
  const result = await fetchLatestMeHubBlock({
    restUrl: "https://mainnet-rest.example.org",
    allowedRestHost: "mainnet-rest.example.org",
    fetchImpl: async url => { requestedUrl = url; return mockJsonResponse(payload); }
  });
  assert.equal(requestedUrl, "https://mainnet-rest.example.org/cosmos/base/tendermint/v1beta1/blocks/latest");
  assert.equal(result.block.header.height, "98765");
});

test("fetches an exact block height and rejects a mismatched response height", async () => {
  const result = await fetchMeHubBlock({
    restUrl: "https://mainnet-rest.example.org/",
    allowedRestHost: "mainnet-rest.example.org",
    height: "12345",
    fetchImpl: async url => {
      assert.equal(url, "https://mainnet-rest.example.org/cosmos/base/tendermint/v1beta1/blocks/12345");
      return mockJsonResponse(blockPayload("12345"));
    }
  });
  assert.equal(result.block.header.height, "12345");
  await assert.rejects(() => fetchMeHubBlock({
    restUrl: "https://mainnet-rest.example.org",
    allowedRestHost: "mainnet-rest.example.org",
    height: "12345",
    fetchImpl: async () => mockJsonResponse(blockPayload("12346"))
  }), /ME_BLOCK_HEIGHT_MISMATCH/);
});

test("rejects unapproved ME REST hosts and wrong-chain block responses", async () => {
  await assert.rejects(() => fetchLatestMeHubBlock({
    restUrl: "https://example.com",
    fetchImpl: async () => mockJsonResponse(blockPayload())
  }), /ME_MAINNET_REST_URL_NOT_APPROVED/);
  await assert.rejects(() => fetchLatestMeHubBlock({
    restUrl: "https://mainnet-rest.example.org",
    allowedRestHost: "mainnet-rest.example.org",
    fetchImpl: async () => mockJsonResponse({
      block: { header: { chain_id: "me-testnet", height: "12345" }, data: { txs: [] } }
    })
  }), /ME_BLOCK_CHAIN_ID_MISMATCH/);
});
