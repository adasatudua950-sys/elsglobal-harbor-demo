import test from "node:test";
import assert from "node:assert/strict";
import { Interface, keccak256 } from "ethers";
import worker from "../src/testnet/index.js";
import { signMecPayoutIntent } from "../src/testnet/mec-payout-auth.js";

const secret = "test-only-success-path-hmac-secret-over-32-bytes";
const orderId = "ME-TN-" + "b".repeat(32);
const requestId = "MECUSDT-TN-" + "b".repeat(32);
const recipient = "0x1111111111111111111111111111111111111111";
const signerKey = "0x" + "1".repeat(64);
const signerAddress = "0x7E5F4552091A69125d5DfCb7b8C2659029395Bdf";
const tokenAddress = "0x2222222222222222222222222222222222222222";
const amountBaseUnits = "1250000000000000000";
const sourceTxHash = "C".repeat(64);
const tokenInterface = new Interface([
  "function symbol() view returns (string)",
  "function decimals() view returns (uint8)",
  "function balanceOf(address) view returns (uint256)",
  "function transfer(address to, uint256 value) returns (bool)"
]);

function fakeDb() {
  const nonces = new Set();
  const payoutRows = new Map();
  const order = {
    order_id: orderId, status: "PAYOUT_QUEUED", payout_intent_status: "QUEUED",
    source_network_id: "mechain_400-1", source_tx_hash: sourceTxHash,
    payout_recipient: recipient, locked_usdt_base_units: amountBaseUnits
  };
  const intent = {
    order_id: orderId, status: "QUEUED", source_network_id: "mechain_400-1",
    source_tx_hash: sourceTxHash, recipient, amount_base_units: amountBaseUnits
  };
  return {
    nonces, payoutRows,
    prepare(sql) {
      return {
        async first() {
          if (sql.includes("SELECT request_id, status FROM testnet_payout_requests")) return null;
          throw new Error("unexpected unbound first SQL: " + sql);
        },
        bind(...values) {
        return {
          async first() {
            if (sql.includes("SELECT request_id, recipient, amount_base_units")) return payoutRows.get(values[0]) || null;
            if (sql.includes("SELECT request_id, status FROM testnet_payout_requests")) return null;
            if (sql.includes("FROM me_testnet_orders")) return order;
            if (sql.includes("FROM me_testnet_payout_intents")) return intent;
            if (sql.includes("FROM me_testnet_order_cancellations")) return null;
            throw new Error("unexpected first SQL: " + sql);
          },
          async run() {
            if (sql.includes("INSERT INTO me_testnet_service_nonces")) {
              if (nonces.has(values[0])) return { meta: { changes: 0 } };
              nonces.add(values[0]);
              return { meta: { changes: 1 } };
            }
            if (sql.includes("INSERT INTO testnet_payout_requests")) {
              const [id, to, amount, createdAt, updatedAt] = values;
              if (payoutRows.has(id)) return { meta: { changes: 0 } };
              payoutRows.set(id, {
                request_id: id, recipient: to, amount_base_units: amount,
                status: "PREPARING", tx_hash: null, raw_signed_tx: null,
                error_code: null, created_at: createdAt, updated_at: updatedAt
              });
              return { meta: { changes: 1 } };
            }
            if (sql.includes("UPDATE testnet_payout_requests")) {
              const [status, txHash, raw, error, updatedAt, id] = values;
              const row = payoutRows.get(id);
              if (!row || !["PREPARING", "SIGNED", "SUBMITTED"].includes(row.status)) {
                return { meta: { changes: 0 } };
              }
              row.status = status;
              if (txHash) row.tx_hash = txHash;
              if (raw) row.raw_signed_tx = raw;
              row.error_code = error;
              row.updated_at = updatedAt;
              return { meta: { changes: 1 } };
            }
            throw new Error("unexpected run SQL: " + sql);
          }
        };
      } };
    }
  };
}

function fakeProvider(db) {
  let broadcasts = 0;
  return {
    get broadcasts() { return broadcasts; },
    async getNetwork() { return { chainId: 97n }; },
    async getCode(address) { assert.equal(address.toLowerCase(), tokenAddress.toLowerCase()); return "0x60006000"; },
    async call(tx) {
      const parsed = tokenInterface.parseTransaction({ data: tx.data });
      if (parsed.name === "symbol") return tokenInterface.encodeFunctionResult("symbol", ["USDT"]);
      if (parsed.name === "decimals") return tokenInterface.encodeFunctionResult("decimals", [18]);
      if (parsed.name === "balanceOf") return tokenInterface.encodeFunctionResult("balanceOf", ["100000000000000000000"]);
      throw new Error("unexpected contract call: " + parsed.name);
    },
    async getBalance() { return 1000000000000000000n; },
    async getTransactionCount() { return 7; },
    async getFeeData() { return { gasPrice: 1n }; },
    async estimateGas() { return 50000n; },
    async broadcastTransaction(raw) {
      broadcasts += 1;
      const row = db.payoutRows.get(requestId);
      assert.equal(row.status, "SIGNED", "signed transaction must be persisted before broadcast");
      assert.equal(row.raw_signed_tx, raw);
      assert.equal(row.tx_hash, keccak256(raw));
      return { hash: keccak256(raw) };
    }
  };
}

async function trigger(nonce) {
  const raw = JSON.stringify({ orderId });
  const headers = await signMecPayoutIntent({ body: raw, secret, nonce });
  return new Request("https://worker.test/internal/testnet/execute-payout-intent", {
    method: "POST", headers, body: raw
  });
}

test("Worker automatic endpoint signs and persists once before mocked broadcast; identical retry is idempotent", async () => {
  const DB = fakeDb();
  const provider = fakeProvider(DB);
  const env = {
    DB, TESTNET_PROVIDER: provider,
    TESTNET_PAYOUT_ENABLED: "true", TESTNET_AUTO_PAYOUT_ENABLED: "true",
    ME_TESTNET_PAYOUT_HMAC_SECRET: secret,
    TESTNET_PAYOUT_PRIVATE_KEY: signerKey,
    TESTNET_RPC_URL: "https://rpc.invalid",
    TESTNET_CHAIN_ID: "97", TESTNET_TOKEN_ADDRESS: tokenAddress,
    TESTNET_TOKEN_SYMBOL: "USDT", TESTNET_TOKEN_DECIMALS: "18",
    TESTNET_MAX_PAYOUT_AMOUNT: "100"
  };

  const first = await worker.fetch(await trigger("1".repeat(32)), env);
  const firstResult = await first.json();
  assert.equal(first.status, 202);
  assert.equal(firstResult.automaticPayout, true);
  assert.equal(firstResult.orderId, orderId);
  assert.equal(firstResult.requestId, requestId);
  assert.equal(firstResult.payoutStatus, "SUBMITTED");
  assert.match(firstResult.payoutTxHash, /^0x[0-9a-f]{64}$/i);
  assert.equal(provider.broadcasts, 1);

  const row = DB.payoutRows.get(requestId);
  assert.equal(row.status, "SUBMITTED");
  assert.equal(row.recipient.toLowerCase(), recipient.toLowerCase());
  assert.equal(row.amount_base_units, amountBaseUnits);
  assert.ok(row.raw_signed_tx);
  assert.equal(keccak256(row.raw_signed_tx), row.tx_hash);

  const retry = await worker.fetch(await trigger("2".repeat(32)), env);
  const retryResult = await retry.json();
  assert.equal(retry.status, 200);
  assert.equal(retryResult.payoutStatus, "SUBMITTED");
  assert.equal(retryResult.payoutTxHash, firstResult.payoutTxHash);
  assert.equal(provider.broadcasts, 1, "idempotent retry must not broadcast a second transaction");
  assert.equal(DB.payoutRows.size, 1);
});
