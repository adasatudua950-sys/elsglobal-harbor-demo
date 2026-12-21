import test from "node:test";
import assert from "node:assert/strict";
import worker from "../src/index.js";

const token = "P".repeat(40);
const orderId = "MEC-ORDER-123";
const txHash = "0x" + "a".repeat(64);
const treasury = "0x29A6463B7B5c2865568714Efa0aB394CcE49C3F4";
const recipient = "0x2222222222222222222222222222222222222222";
const contract = "0x55d398326f99059fF775485246999027B3197955";
const amount = "1000000000000000000";
const transferTopic = "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef";
const topicAddress = (address) => "0x" + address.slice(2).toLowerCase().padStart(64, "0");

function rpcFetch() {
  const receipt = {
    transactionHash: txHash,
    status: "0x1",
    blockNumber: "0x64",
    blockHash: "0x" + "b".repeat(64),
    logs: [{
      address: contract,
      topics: [transferTopic, topicAddress(treasury), topicAddress(recipient)],
      data: "0x" + BigInt(amount).toString(16).padStart(64, "0")
    }]
  };
  const transaction = {
    hash: txHash, from: treasury, to: contract,
    blockNumber: "0x64", blockHash: "0x" + "b".repeat(64)
  };
  return async (_url, options) => {
    const { method } = JSON.parse(options.body);
    const result = method === "eth_chainId" ? "0x38" :
      method === "eth_getTransactionReceipt" ? receipt :
      method === "eth_getTransactionByHash" ? transaction :
      method === "eth_blockNumber" ? "0x70" :
      method === "eth_getBlockByNumber" ? { number: "0x64", hash: "0x" + "b".repeat(64) } : undefined;
    assert.notEqual(result, undefined, "unexpected BSC RPC method " + method);
    return { ok: true, json: async () => ({ jsonrpc: "2.0", id: 1, result }) };
  };
}

function makeDb(initialState = {}) {
  const state = {
    status: "TERVERIFIKASI",
    txHash: null,
    amount: null,
    confirmedAt: null,
    ...initialState
  };
  const DB = {
    prepare(sql) {
      let values = [];
      return {
        bind(...args) { values = args; return this; },
        async first() {
          if (sql.includes("SELECT order_id, status, locked_usdt_base_units")) {
            return {
              order_id: orderId, status: state.status,
              locked_usdt_base_units: amount, payout_recipient_address: recipient,
              payout_usdt_tx_hash: state.txHash
            };
          }
          if (sql.includes("SELECT payout_usdt_tx_hash, payout_usdt_base_units")) {
            return state.status === "PAYOUT_DIPROSES" || state.status === "SELESAI"
              ? {
                  payout_usdt_tx_hash: state.txHash,
                  payout_usdt_base_units: state.amount,
                  payout_recipient_address: recipient,
                  status: state.status
                } : null;
          }
          throw new Error("Unexpected D1 first query: " + sql);
        },
        async run() {
          if (sql.includes("UPDATE mec_usdt_orders") && sql.includes("SET payout_usdt_tx_hash = ?")) {
            if (state.forceDuplicateTxHash) {
              throw new Error("UNIQUE constraint failed: mec_usdt_orders.payout_usdt_tx_hash");
            }
            if (state.status !== "TERVERIFIKASI" || state.txHash !== null || values[4] !== orderId || values[5] !== amount) {
              return { meta: { changes: 0 } };
            }
            state.txHash = values[0];
            state.amount = values[1];
            state.status = "PAYOUT_DIPROSES";
            return { meta: { changes: 1 } };
          }
          if (sql.includes("UPDATE mec_usdt_orders") && sql.includes("SET payout_confirmed_at = ?")) {
            if (state.status !== "PAYOUT_DIPROSES" || values[2] !== orderId || state.txHash !== values[3]) {
              return { meta: { changes: 0 } };
            }
            state.confirmedAt = values[0];
            state.status = "SELESAI";
            return { meta: { changes: 1 } };
          }
          throw new Error("Unexpected D1 run query: " + sql);
        }
      };
    }
  };
  return { DB, state };
}

function payoutRequest(body, auth = "Bearer " + token) {
  return new Request(`https://worker.example/v1/admin/orders/${orderId}/confirm-payout`, {
    method: "POST",
    headers: { "content-type": "application/json", authorization: auth },
    body: JSON.stringify(body)
  });
}

test("manual payout endpoint rejects unauthenticated calls before touching D1", async () => {
  let touched = false;
  const response = await worker.fetch(payoutRequest({ txHash }, "Bearer wrong"), {
    DB: { prepare() { touched = true; throw new Error("must not be called"); } },
    LIVE_VERIFICATION_ENABLED: "true", MANUAL_PAYOUT_CONFIRMATION_ENABLED: "true",
    PAYOUT_ADMIN_TOKEN: token,
    BSC_RPC_URL: "https://bsc-rpc.example"
  });
  assert.equal(response.status, 401);
  assert.deepEqual(await response.json(), { error: "unauthorized" });
  assert.equal(touched, false);
});

test("manual payout endpoint rejects the read-only Sheets token before touching D1", async () => {
  let touched = false;
  const sheetsToken = "S".repeat(40);
  const response = await worker.fetch(payoutRequest({ txHash }, "Bearer " + sheetsToken), {
    DB: { prepare() { touched = true; throw new Error("must not be called"); } },
    LIVE_VERIFICATION_ENABLED: "true", MANUAL_PAYOUT_CONFIRMATION_ENABLED: "true",
    PAYOUT_ADMIN_TOKEN: token,
    SHEETS_PAYOUT_ADMIN_TOKEN: sheetsToken,
    BSC_RPC_URL: "https://bsc-rpc.example"
  });
  assert.equal(response.status, 401);
  assert.deepEqual(await response.json(), { error: "unauthorized" });
  assert.equal(touched, false);
});

test("manual payout endpoint accepts only a TxHash and rejects extra fields", async () => {
  let touched = false;
  const response = await worker.fetch(payoutRequest({ txHash, amount }), {
    DB: { prepare() { touched = true; throw new Error("must not be called"); } },
    LIVE_VERIFICATION_ENABLED: "true", MANUAL_PAYOUT_CONFIRMATION_ENABLED: "true",
    PAYOUT_ADMIN_TOKEN: token,
    BSC_RPC_URL: "https://bsc-rpc.example"
  });
  assert.equal(response.status, 400);
  assert.deepEqual(await response.json(), { error: "invalid_payout_tx_hash" });
  assert.equal(touched, false);
});

test("manual payout endpoint confirms a matching MetaMask transfer and is idempotent", async () => {
  const { DB, state } = makeDb();
  const env = {
    DB, LIVE_VERIFICATION_ENABLED: "true", MANUAL_PAYOUT_CONFIRMATION_ENABLED: "true",
    PAYOUT_ADMIN_TOKEN: token, BSC_RPC_URL: "https://bsc-rpc.example",
    BSC_FETCH: rpcFetch()
  };
  const response = await worker.fetch(payoutRequest({ txHash }), env);
  const body = await response.json();
  assert.equal(response.status, 200);
  assert.equal(body.confirmed, true);
  assert.equal(body.status, "SELESAI");
  assert.equal(body.verification.reason, "PAYOUT_CONFIRMED");
  assert.equal(state.status, "SELESAI");
  assert.equal(state.txHash, txHash);

  const replay = await worker.fetch(payoutRequest({ txHash }), env);
  const replayBody = await replay.json();
  assert.equal(replay.status, 200);
  assert.equal(replayBody.confirmed, true);
  assert.equal(replayBody.idempotentReplay, true);
});


test("manual payout endpoint reports a conflict when a TxHash is already assigned to another order", async () => {
  const { DB, state } = makeDb({ forceDuplicateTxHash: true });
  const response = await worker.fetch(payoutRequest({ txHash }), {
    DB, LIVE_VERIFICATION_ENABLED: "true", MANUAL_PAYOUT_CONFIRMATION_ENABLED: "true",
    PAYOUT_ADMIN_TOKEN: token, BSC_RPC_URL: "https://bsc-rpc.example",
    BSC_FETCH: rpcFetch()
  });
  assert.equal(response.status, 409);
  assert.deepEqual(await response.json(), { error: "payout_tx_hash_already_used" });
  assert.equal(state.status, "TERVERIFIKASI");
  assert.equal(state.txHash, null);
});

test("manual payout endpoint can re-verify the same stored TxHash while payout is in progress", async () => {
  const { DB, state } = makeDb({
    status: "PAYOUT_DIPROSES",
    txHash,
    amount
  });
  const response = await worker.fetch(payoutRequest({ txHash }), {
    DB, LIVE_VERIFICATION_ENABLED: "true", MANUAL_PAYOUT_CONFIRMATION_ENABLED: "true",
    PAYOUT_ADMIN_TOKEN: token, BSC_RPC_URL: "https://bsc-rpc.example",
    BSC_FETCH: rpcFetch()
  });
  const body = await response.json();
  assert.equal(response.status, 200);
  assert.equal(body.confirmed, true);
  assert.equal(body.status, "SELESAI");
  assert.equal(body.txHash, txHash);
  assert.equal(state.status, "SELESAI");
  assert.equal(state.txHash, txHash);
});

test("manual payout endpoint rejects a different TxHash for an in-progress payout", async () => {
  const { DB, state } = makeDb({
    status: "PAYOUT_DIPROSES",
    txHash,
    amount
  });
  const differentHash = "0x" + "c".repeat(64);
  const response = await worker.fetch(payoutRequest({ txHash: differentHash }), {
    DB, LIVE_VERIFICATION_ENABLED: "true", MANUAL_PAYOUT_CONFIRMATION_ENABLED: "true",
    PAYOUT_ADMIN_TOKEN: token, BSC_RPC_URL: "https://bsc-rpc.example",
    BSC_FETCH: async () => { throw new Error("RPC must not be called for a conflicting hash"); }
  });
  assert.equal(response.status, 409);
  assert.equal((await response.json()).error, "payout_tx_hash_conflict");
  assert.equal(state.status, "PAYOUT_DIPROSES");
  assert.equal(state.txHash, txHash);
});

test("manual payout endpoint rejects a different TxHash after an order is complete", async () => {
  const { DB, state } = makeDb({
    status: "SELESAI",
    txHash,
    amount
  });
  const differentHash = "0x" + "c".repeat(64);
  const response = await worker.fetch(payoutRequest({ txHash: differentHash }), {
    DB, LIVE_VERIFICATION_ENABLED: "true", MANUAL_PAYOUT_CONFIRMATION_ENABLED: "true",
    PAYOUT_ADMIN_TOKEN: token, BSC_RPC_URL: "https://bsc-rpc.example",
    BSC_FETCH: async () => { throw new Error("RPC must not be called for a conflicting hash"); }
  });
  assert.equal(response.status, 409);
  assert.equal((await response.json()).error, "payout_tx_hash_conflict");
  assert.equal(state.status, "SELESAI");
  assert.equal(state.txHash, txHash);
});

test("manual payout endpoint never records a transaction with an incorrect transfer event", async () => {
  const { DB, state } = makeDb();
  const badFetch = async (_url, options) => {
    const { method } = JSON.parse(options.body);
    if (method === "eth_chainId") return { ok: true, json: async () => ({ result: "0x38" }) };
    if (method === "eth_getTransactionReceipt") return { ok: true, json: async () => ({
      result: {
        transactionHash: txHash, status: "0x1", blockNumber: "0x64",
        blockHash: "0x" + "b".repeat(64), logs: []
      }
    }) };
    if (method === "eth_getTransactionByHash") return { ok: true, json: async () => ({
      result: { hash: txHash, from: treasury, to: contract, blockNumber: "0x64", blockHash: "0x" + "b".repeat(64) }
    }) };
    if (method === "eth_blockNumber") return { ok: true, json: async () => ({ result: "0x70" }) };
    throw new Error("Unexpected RPC method");
  };
  const response = await worker.fetch(payoutRequest({ txHash }), {
    DB, LIVE_VERIFICATION_ENABLED: "true", MANUAL_PAYOUT_CONFIRMATION_ENABLED: "true",
    PAYOUT_ADMIN_TOKEN: token, BSC_RPC_URL: "https://bsc-rpc.example",
    BSC_FETCH: badFetch
  });
  assert.equal(response.status, 422);
  assert.equal((await response.json()).error, "payout_transaction_mismatch");
  assert.equal(state.status, "TERVERIFIKASI");
  assert.equal(state.txHash, null);
});
