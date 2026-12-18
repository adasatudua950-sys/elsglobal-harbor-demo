import test from "node:test";
import assert from "node:assert/strict";
import worker from "../src/testnet/index.js";
import { signMecPayoutIntent } from "../src/testnet/mec-payout-auth.js";

const secret = "test-only-auto-payout-secret-with-more-than-32-bytes";
const orderId = "ME-TN-" + "a".repeat(32);
const recipient = "0x1111111111111111111111111111111111111111";
const sourceTxHash = "A".repeat(64);

function fakeDb({ order = null, intent = null, cancellation = null } = {}) {
  const nonces = new Set();
  let reads = 0;
  return {
    nonces,
    get reads() { return reads; },
    prepare(sql) {
      return { bind(...values) {
        return {
          async run() {
            if (sql.includes("INSERT INTO me_testnet_service_nonces")) {
              if (nonces.has(values[0])) return { meta: { changes: 0 } };
              nonces.add(values[0]);
              return { meta: { changes: 1 } };
            }
            throw new Error("unexpected run SQL: " + sql);
          },
          async first() {
            reads += 1;
            if (sql.includes("FROM me_testnet_orders")) return order;
            if (sql.includes("FROM me_testnet_payout_intents")) return intent;
            if (sql.includes("FROM me_testnet_order_cancellations")) return cancellation;
            throw new Error("unexpected first SQL: " + sql);
          }
        };
      } };
    }
  };
}

function seeded() {
  const order = {
    order_id: orderId, status: "PAYOUT_QUEUED", payout_intent_status: "QUEUED",
    source_network_id: "mechain_400-1", source_tx_hash: sourceTxHash,
    payout_recipient: recipient, locked_usdt_base_units: "1000000000000000000"
  };
  const intent = {
    order_id: orderId, status: "QUEUED", source_network_id: "mechain_400-1",
    source_tx_hash: sourceTxHash, recipient,
    amount_base_units: "1000000000000000000"
  };
  return { order, intent };
}

function baseEnv(DB, overrides = {}) {
  return {
    DB, TESTNET_PAYOUT_ENABLED: "false", TESTNET_AUTO_PAYOUT_ENABLED: "false",
    ME_TESTNET_PAYOUT_HMAC_SECRET: secret,
    TESTNET_TOKEN_DECIMALS: "18", TESTNET_MAX_PAYOUT_AMOUNT: "100",
    TESTNET_RPC_URL: "https://rpc.invalid", TESTNET_CHAIN_ID: "97",
    TESTNET_TOKEN_ADDRESS: "0x2222222222222222222222222222222222222222",
    TESTNET_PAYOUT_PRIVATE_KEY: "0x" + "1".repeat(64),
    ...overrides
  };
}

async function signedTrigger({ nonce = "b".repeat(32), order = orderId } = {}) {
  const raw = JSON.stringify({ orderId: order });
  const headers = await signMecPayoutIntent({ body: raw, secret, nonce });
  return new Request("https://worker.test/internal/testnet/execute-payout-intent", {
    method: "POST", headers, body: raw
  });
}

test("automatic payout endpoint keeps both flag combinations independently disabled before D1 access", async () => {
  for (const [payout, automatic] of [["false", "false"], ["true", "false"], ["false", "true"]]) {
    const db = fakeDb();
    const response = await worker.fetch(
      await signedTrigger({ nonce: (payout === "true" ? "c" : automatic === "true" ? "d" : "e").repeat(32) }),
      baseEnv(db, { TESTNET_PAYOUT_ENABLED: payout, TESTNET_AUTO_PAYOUT_ENABLED: automatic })
    );
    assert.equal(response.status, 403);
    assert.equal((await response.json()).error, "automatic_testnet_payout_disabled");
    assert.equal(db.reads, 0);
    assert.equal(db.nonces.size, 0);
  }
});

test("automatic payout endpoint rejects non-POST methods", async () => {
  const response = await worker.fetch(
    new Request("https://worker.test/internal/testnet/execute-payout-intent", { method: "GET" }),
    baseEnv(fakeDb(), { TESTNET_PAYOUT_ENABLED: "true", TESTNET_AUTO_PAYOUT_ENABLED: "true" })
  );
  assert.equal(response.status, 405);
});

test("automatic payout endpoint rejects invalid HMAC before consuming a nonce or reading orders", async () => {
  const db = fakeDb();
  const raw = JSON.stringify({ orderId });
  const response = await worker.fetch(new Request(
    "https://worker.test/internal/testnet/execute-payout-intent",
    { method: "POST", headers: {
      "content-type": "application/json",
      "x-els-timestamp": String(Date.now()),
      "x-els-nonce": "f".repeat(32),
      "x-els-signature": "0".repeat(64)
    }, body: raw }
  ), baseEnv(db, { TESTNET_PAYOUT_ENABLED: "true", TESTNET_AUTO_PAYOUT_ENABLED: "true" }));
  assert.equal(response.status, 401);
  assert.equal(db.nonces.size, 0);
  assert.equal(db.reads, 0);
});

test("automatic payout endpoint rejects cancelled orders after authenticated nonce consumption", async () => {
  const { order, intent } = seeded();
  const db = fakeDb({ order, intent, cancellation: { order_id: orderId } });
  const response = await worker.fetch(
    await signedTrigger({ nonce: "1".repeat(32) }),
    baseEnv(db, { TESTNET_PAYOUT_ENABLED: "true", TESTNET_AUTO_PAYOUT_ENABLED: "true" })
  );
  assert.equal(response.status, 409);
  assert.equal((await response.json()).error, "me_order_cancelled");
  assert.equal(db.nonces.size, 1);
});

test("automatic payout endpoint rejects recipient, amount, source transaction and status mismatches before provider use", async (t) => {
  const cases = [
    { name: "recipient", change: (order, intent) => { intent.recipient = "0x3333333333333333333333333333333333333333"; } },
    { name: "amount", change: (order, intent) => { intent.amount_base_units = "2000000000000000000"; } },
    { name: "source hash", change: (order, intent) => { intent.source_tx_hash = "B".repeat(64); } },
    { name: "order status", change: (order) => { order.status = "MEC_VERIFIED"; } },
    { name: "intent status", change: (_order, intent) => { intent.status = "REVIEW"; } }
  ];
  for (let i = 0; i < cases.length; i += 1) {
    await t.test(cases[i].name, async () => {
      const { order, intent } = seeded();
      cases[i].change(order, intent);
      const db = fakeDb({ order, intent });
      const response = await worker.fetch(
        await signedTrigger({ nonce: (i + 2).toString(16).padStart(32, "0") }),
        baseEnv(db, { TESTNET_PAYOUT_ENABLED: "true", TESTNET_AUTO_PAYOUT_ENABLED: "true" })
      );
      assert.equal(response.status, 409);
      assert.equal((await response.json()).error, "auto_payout_order_intent_mismatch");
      assert.equal(db.nonces.size, 1);
    });
  }
});


test("manual single-order payout remains blocked by the global kill switch before D1 access", async () => {
  const db = fakeDb();
  const adminToken = "test-admin-token-with-more-than-32-characters";
  const response = await worker.fetch(new Request(
    "https://worker.test/admin/testnet/single-order-payout",
    { method: "POST", headers: { authorization: "Bearer " + adminToken } }
  ), baseEnv(db, {
    TESTNET_ADMIN_TOKEN: adminToken,
    TESTNET_SINGLE_ORDER_PAYOUT_ID: orderId,
    TESTNET_PAYOUT_ENABLED: "false",
    TESTNET_AUTO_PAYOUT_ENABLED: "false"
  }));
  assert.equal(response.status, 403);
  assert.equal((await response.json()).error, "testnet_payout_disabled");
  assert.equal(db.reads, 0);
});
