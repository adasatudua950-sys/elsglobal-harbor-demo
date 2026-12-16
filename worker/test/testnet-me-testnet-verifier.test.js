import test from "node:test";
import assert from "node:assert/strict";
import {
  verifyMeTestnetBankSend,
  probeMeTestnetRestLatestBlock,
  ME_TESTNET_CHAIN_ID,
  ME_TESTNET_DENOM,
  ME_TESTNET_REST_URL,
  ME_TESTNET_RPC_URL
} from "../src/testnet/me-testnet-verifier.js";

const sender = "me1pncwwke2r0lzavqknj7l85duv2kvxwj4e0dyjt";
const recipient = "me1tj4ycvkunqw4wvg2898nx8n6c6eem6fc036vn0";
const txHash = "A".repeat(64);
const amount = "104000000";

function varint(value) {
  let n = BigInt(value);
  const out = [];
  while (n > 127n) { out.push(Number(n & 127n) | 128); n >>= 7n; }
  out.push(Number(n));
  return out;
}
function bytesField(number, value) {
  const data = Buffer.from(value);
  return Buffer.from([...varint((number << 3) | 2), ...varint(data.length), ...data]);
}
function stringField(number, value) { return bytesField(number, Buffer.from(value, "utf8")); }
function makeRpcTx({ from = sender, to = recipient, denom = ME_TESTNET_DENOM, coinAmount = amount, type = "/cosmos.bank.v1beta1.MsgSend" } = {}) {
  const coin = Buffer.concat([stringField(1, denom), stringField(2, coinAmount)]);
  const send = Buffer.concat([stringField(1, from), stringField(2, to), bytesField(3, coin)]);
  const any = Buffer.concat([stringField(1, type), bytesField(2, send)]);
  const body = bytesField(1, any);
  return Buffer.concat([bytesField(1, body)]).toString("base64");
}
function payloads(overrides = {}) {
  return {
    rpcTx: {
      result: {
        hash: txHash,
        height: "100",
        tx_result: { code: 0 },
        tx: makeRpcTx(overrides.message)
      }
    },
    status: {
      result: {
        node_info: { network: ME_TESTNET_CHAIN_ID },
        sync_info: { latest_block_height: "102" }
      }
    }
  };
}
function mockFetch({ rpcTx, status } = {}) {
  const data = payloads();
  const txBody = rpcTx ?? data.rpcTx;
  const statusBody = status ?? data.status;
  const calls = [];
  const fetchImpl = async (url, options) => {
    calls.push({ url, options });
    if (url.includes("/tx?hash=")) return { ok: true, status: 200, json: async () => txBody };
    if (url.endsWith("/status")) return { ok: true, status: 200, json: async () => statusBody };
    return { ok: false, status: 404, json: async () => ({}) };
  };
  return { fetchImpl, calls };
}
function args(fetchImpl, overrides = {}) {
  return { txHash, expectedSender: sender, expectedRecipient: recipient, expectedAmountBaseUnits: amount, fetchImpl, ...overrides };
}

test("verifies finalized ME Testnet MsgSend using HTTPS RPC status and transaction", async () => {
  const { fetchImpl, calls } = mockFetch();
  const result = await verifyMeTestnetBankSend(args(fetchImpl));
  assert.equal(result.verified, true);
  assert.equal(result.sourceNetwork, ME_TESTNET_CHAIN_ID);
  assert.equal(result.amountBaseUnits, amount);
  assert.equal(result.confirmations, 3);
  assert.equal(calls.length, 2);
  assert.ok(calls.some((x) => x.url === ME_TESTNET_RPC_URL + "/status"));
  assert.ok(calls.some((x) => x.url === ME_TESTNET_RPC_URL + "/tx?hash=0x" + txHash + "&prove=false"));
  assert.ok(calls.every((x) => x.options.method === "GET"));
  assert.ok(calls.every((x) => !x.url.startsWith(ME_TESTNET_REST_URL + "/cosmos/tx/")));
});

test("rejects wrong chain, transaction hash, and failed transaction code", async () => {
  const wrongChain = mockFetch({ status: { result: {
    node_info: { network: "me-mainnet" }, sync_info: { latest_block_height: "102" }
  } } }).fetchImpl;
  await assert.rejects(verifyMeTestnetBankSend(args(wrongChain)), /chain_id_mismatch/);

  const wrongHash = payloads().rpcTx;
  wrongHash.result.hash = "B".repeat(64);
  await assert.rejects(verifyMeTestnetBankSend(args(mockFetch({ rpcTx: wrongHash }).fetchImpl)), /transaction_hash_mismatch/);

  const failed = payloads().rpcTx;
  failed.result.tx_result.code = 5;
  await assert.rejects(verifyMeTestnetBankSend(args(mockFetch({ rpcTx: failed }).fetchImpl)), /transaction_failed/);
});

test("fails closed for missing or malformed success codes", async () => {
  for (const code of [null, "", false, true, 1, "1"]) {
    const rpcTx = payloads().rpcTx;
    rpcTx.result.tx_result.code = code;
    await assert.rejects(verifyMeTestnetBankSend(args(mockFetch({ rpcTx }).fetchImpl)), /transaction_failed/);
  }
  const rpcTx = payloads().rpcTx;
  rpcTx.result.tx_result.code = "0";
  assert.equal((await verifyMeTestnetBankSend(args(mockFetch({ rpcTx }).fetchImpl))).verified, true);
});

test("rejects non-bank-send, sender, recipient, denom, and amount mismatches", async () => {
  await assert.rejects(verifyMeTestnetBankSend(args(mockFetch({ rpcTx: payloads({ message: { type: "/cosmos.bank.v1beta1.MsgMultiSend" } }).rpcTx }).fetchImpl)), /not_bank_send/);
  await assert.rejects(verifyMeTestnetBankSend(args(mockFetch({ rpcTx: payloads({ message: { from: recipient } }).rpcTx }).fetchImpl)), /sender_mismatch/);
  await assert.rejects(verifyMeTestnetBankSend(args(mockFetch({ rpcTx: payloads({ message: { to: sender } }).rpcTx }).fetchImpl)), /recipient_mismatch/);
  await assert.rejects(verifyMeTestnetBankSend(args(mockFetch({ rpcTx: payloads({ message: { denom: "other" } }).rpcTx }).fetchImpl)), /amount_or_denom_mismatch/);
  await assert.rejects(verifyMeTestnetBankSend(args(mockFetch({ rpcTx: payloads({ message: { coinAmount: "10400000" } }).rpcTx }).fetchImpl)), /amount_or_denom_mismatch/);
});

test("rejects insufficient confirmations and invalid addresses", async () => {
  const status = { result: { node_info: { network: ME_TESTNET_CHAIN_ID }, sync_info: { latest_block_height: "101" } } };
  await assert.rejects(verifyMeTestnetBankSend(args(mockFetch({ status }).fetchImpl)), /not_finalized/);
  const invalidSender = sender.slice(0, -1) + (sender.endsWith("q") ? "p" : "q");
  const { fetchImpl, calls } = mockFetch();
  await assert.rejects(verifyMeTestnetBankSend(args(fetchImpl, { expectedSender: invalidSender })), /address_invalid/);
  assert.equal(calls.length, 0);
});

test("maps rejected and missing RPC endpoints to explicit errors", async () => {
  const rejected = async (url) => url.endsWith("/status")
    ? { ok: true, status: 200, json: async () => payloads().status }
    : { ok: false, status: 403, headers: { get: () => null }, text: async () => "forbidden" };
  await assert.rejects(verifyMeTestnetBankSend(args(rejected)), (error) =>
    error.message === "me_testnet_endpoint_rejected_request" && error.endpoint === "rpc_tx" && error.httpStatus === 403
  );
  const missing = async (url) => url.endsWith("/status")
    ? { ok: true, status: 200, json: async () => payloads().status }
    : { ok: false, status: 404, headers: { get: () => null }, text: async () => "not found" };
  await assert.rejects(verifyMeTestnetBankSend(args(missing)), /transaction_not_found/);
});

test("probes the REST latest-block endpoint independently using GET only", async () => {
  const calls = [];
  const fetchImpl = async (url, options) => {
    calls.push({ url, options });
    return { ok: true, status: 200, json: async () => ({ block: { header: { chain_id: ME_TESTNET_CHAIN_ID, height: "5863844" } } }) };
  };
  const result = await probeMeTestnetRestLatestBlock({ fetchImpl });
  assert.deepEqual(result, { endpoint: "rest_latest_block", chainId: ME_TESTNET_CHAIN_ID, latestHeight: "5863844" });
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, ME_TESTNET_REST_URL + "/cosmos/base/tendermint/v1beta1/blocks/latest");
  assert.equal(calls[0].options.method, "GET");
});
