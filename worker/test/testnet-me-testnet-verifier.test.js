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

function payloads(overrides = {}) {
  return {
    tx: {
      tx: {
        body: {
          messages: [{
            "@type": "/cosmos.bank.v1beta1.MsgSend",
            from_address: sender,
            to_address: recipient,
            amount: [{ denom: ME_TESTNET_DENOM, amount }]
          }]
        }
      },
      tx_response: {
        txhash: txHash,
        height: "100",
        code: 0,
        ...overrides.txResponse
      }
    },
    latestBlock: {
      block: {
        header: { chain_id: ME_TESTNET_CHAIN_ID, height: "102" }
      }
    }
  };
}

function mockFetch({ tx, latestBlock, status } = {}) {
  const data = payloads();
  const txBody = tx ?? data.tx;
  const blockBody = latestBlock ?? data.latestBlock;
  const statusBody = status ?? {
    result: {
      node_info: { network: ME_TESTNET_CHAIN_ID },
      sync_info: { latest_block_height: blockBody.block.header.height }
    }
  };
  const calls = [];
  const fetchImpl = async (url, options) => {
    calls.push({ url, options });
    const body = url.endsWith("/cosmos/tx/v1beta1/txs/" + txHash)
      ? txBody
      : url.endsWith("/status") ? statusBody : blockBody;
    return { ok: true, status: 200, json: async () => body };
  };
  return { fetchImpl, calls };
}

function args(fetchImpl, overrides = {}) {
  return {
    txHash,
    expectedSender: sender,
    expectedRecipient: recipient,
    expectedAmountBaseUnits: amount,
    fetchImpl,
    ...overrides
  };
}

test("verifies a finalized ME Testnet MsgSend using read-only RPC status and REST transaction calls", async () => {
  const { fetchImpl, calls } = mockFetch();
  const result = await verifyMeTestnetBankSend(args(fetchImpl));
  assert.equal(result.verified, true);
  assert.equal(result.sourceNetwork, ME_TESTNET_CHAIN_ID);
  assert.equal(result.amountBaseUnits, amount);
  assert.equal(result.confirmations, 3);
  assert.equal(calls.length, 2);
  assert.ok(calls.some((x) => x.url === ME_TESTNET_REST_URL + "/cosmos/tx/v1beta1/txs/" + txHash));
  assert.ok(calls.some((x) => x.url === ME_TESTNET_RPC_URL + "/status"));
  assert.ok(calls.every((x) => x.url === ME_TESTNET_RPC_URL + "/status" ||
    x.url.startsWith(ME_TESTNET_REST_URL + "/cosmos/tx/")));
  assert.ok(calls.every((x) => x.options.method === "GET"));
});

test("rejects a transaction reported from ME Mainnet or another network", async () => {
  const data = payloads();
  const { fetchImpl } = mockFetch({ status: { result: {
    node_info: { network: "me-chain" },
    sync_info: { latest_block_height: "102" }
  } } });
  await assert.rejects(verifyMeTestnetBankSend(args(fetchImpl)), /me_testnet_chain_id_mismatch/);
});

test("rejects a mismatched transaction hash or failed transaction code", async () => {
  const data = payloads();
  data.tx.tx_response.txhash = "B".repeat(64);
  const { fetchImpl } = mockFetch({ tx: data.tx });
  await assert.rejects(verifyMeTestnetBankSend(args(fetchImpl)), /me_testnet_transaction_hash_mismatch/);

  const failed = payloads();
  failed.tx.tx_response.code = 5;
  const failedFetch = mockFetch({ tx: failed.tx }).fetchImpl;
  await assert.rejects(verifyMeTestnetBankSend(args(failedFetch)), /me_testnet_transaction_failed/);
});

test("fails closed when the transaction success code is missing or malformed", async () => {
  for (const code of [null, "", false, true, 1, "1"]) {
    const data = payloads();
    data.tx.tx_response.code = code;
    const fetchImpl = mockFetch({ tx: data.tx }).fetchImpl;
    await assert.rejects(
      verifyMeTestnetBankSend(args(fetchImpl)),
      /me_testnet_transaction_failed/
    );
  }

  const stringZero = payloads();
  stringZero.tx.tx_response.code = "0";
  const accepted = await verifyMeTestnetBankSend(
    args(mockFetch({ tx: stringZero.tx }).fetchImpl)
  );
  assert.equal(accepted.verified, true);
});

test("rejects wrong message type, multiple messages, sender, and recipient", async () => {
  const wrongType = payloads();
  wrongType.tx.tx.body.messages[0]["@type"] = "/cosmos.bank.v1beta1.MsgMultiSend";
  await assert.rejects(verifyMeTestnetBankSend(args(mockFetch({ tx: wrongType.tx }).fetchImpl)), /not_bank_send/);

  const multiple = payloads();
  multiple.tx.tx.body.messages.push({ ...multiple.tx.tx.body.messages[0] });
  await assert.rejects(verifyMeTestnetBankSend(args(mockFetch({ tx: multiple.tx }).fetchImpl)), /message_shape_invalid/);

  const wrongSender = args(mockFetch().fetchImpl, { expectedSender: recipient });
  await assert.rejects(verifyMeTestnetBankSend(wrongSender), /sender_mismatch/);

  const wrongRecipient = args(mockFetch().fetchImpl, { expectedRecipient: sender });
  await assert.rejects(verifyMeTestnetBankSend(wrongRecipient), /recipient_mismatch/);
});

test("rejects wrong denom, amount, and insufficient confirmations", async () => {
  const wrongCoin = payloads();
  wrongCoin.tx.tx.body.messages[0].amount[0].denom = "other";
  await assert.rejects(verifyMeTestnetBankSend(args(mockFetch({ tx: wrongCoin.tx }).fetchImpl)), /amount_or_denom_mismatch/);

  const wrongAmount = payloads();
  wrongAmount.tx.tx.body.messages[0].amount[0].amount = "1040001";
  await assert.rejects(verifyMeTestnetBankSend(args(mockFetch({ tx: wrongAmount.tx }).fetchImpl)), /amount_or_denom_mismatch/);

  const shallow = payloads();
  shallow.latestBlock.block.header.height = "101";
  await assert.rejects(verifyMeTestnetBankSend(args(mockFetch({ latestBlock: shallow.latestBlock }).fetchImpl)), /not_finalized/);
});

test("rejects ME addresses with an invalid Bech32 checksum", async () => {
  const { fetchImpl, calls } = mockFetch();
  const invalidSender = sender.slice(0, -1) + (sender.endsWith("q") ? "p" : "q");
  await assert.rejects(
    verifyMeTestnetBankSend(args(fetchImpl, { expectedSender: invalidSender })),
    /me_testnet_address_invalid/
  );
  assert.equal(calls.length, 0);
});

test("rejects malformed request arguments before making any network call", async () => {
  const { fetchImpl, calls } = mockFetch();
  await assert.rejects(verifyMeTestnetBankSend(args(fetchImpl, { txHash: "bad" })), /tx_hash_invalid/);
  await assert.rejects(verifyMeTestnetBankSend(args(fetchImpl, { expectedAmountBaseUnits: "0" })), /expected_amount_invalid/);
  assert.equal(calls.length, 0);
});

test("attaches safe RPC endpoint and HTTP status diagnostics without changing error codes", async () => {
  const rpcRejected = async (url) => ({
    ok: !url.endsWith("/status"),
    status: url.endsWith("/status") ? 403 : 200,
    json: async () => payloads().tx
  });
  await assert.rejects(
    verifyMeTestnetBankSend(args(rpcRejected)),
    (error) => error.message === "me_testnet_endpoint_rejected_request" &&
      error.endpoint === "rpc_status" && error.httpStatus === 403
  );
});

test("maps missing, unavailable, and malformed endpoint responses to explicit errors", async () => {
  const notFound = async (url) => url.endsWith("/status")
    ? { ok: true, status: 200, json: async () => ({
        result: { node_info: { network: ME_TESTNET_CHAIN_ID }, sync_info: { latest_block_height: "102" } }
      }) }
    : { ok: false, status: 404 };
  await assert.rejects(verifyMeTestnetBankSend(args(notFound)), /transaction_not_found/);

  const unavailable = async (url) => url.endsWith("/status")
    ? { ok: false, status: 503 }
    : { ok: true, status: 200, json: async () => payloads().tx };
  await assert.rejects(verifyMeTestnetBankSend(args(unavailable)), /temporarily_unavailable/);

  const invalidJson = async () => ({ ok: true, status: 200, json: async () => { throw new Error("bad json"); } });
  await assert.rejects(verifyMeTestnetBankSend(args(invalidJson)), /invalid_json/);
});


test("probes the REST latest-block endpoint independently using GET only", async () => {
  const calls = [];
  const fetchImpl = async (url, options) => {
    calls.push({ url, options });
    return {
      ok: true,
      status: 200,
      json: async () => ({ block: { header: { chain_id: ME_TESTNET_CHAIN_ID, height: "5863844" } } })
    };
  };
  const result = await probeMeTestnetRestLatestBlock({ fetchImpl });
  assert.deepEqual(result, {
    endpoint: "rest_latest_block",
    chainId: ME_TESTNET_CHAIN_ID,
    latestHeight: "5863844"
  });
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, ME_TESTNET_REST_URL + "/cosmos/base/tendermint/v1beta1/blocks/latest");
  assert.equal(calls[0].options.method, "GET");
});

test("rejects an unexpected chain ID or invalid latest height from REST", async () => {
  const wrongChain = async () => ({
    ok: true, status: 200,
    json: async () => ({ block: { header: { chain_id: "mainnet", height: "5863844" } } })
  });
  await assert.rejects(probeMeTestnetRestLatestBlock({ fetchImpl: wrongChain }), /chain_id_mismatch/);
  const badHeight = async () => ({
    ok: true, status: 200,
    json: async () => ({ block: { header: { chain_id: ME_TESTNET_CHAIN_ID, height: "0" } } })
  });
  await assert.rejects(probeMeTestnetRestLatestBlock({ fetchImpl: badHeight }), /height_invalid/);
});
