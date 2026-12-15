import test from "node:test";
import assert from "node:assert/strict";
import worker from "../src/testnet/index.js";

const adminToken = "test-admin-token-for-payout-sync-1234567890";
const suffix = "c14ae36c391e6b516ba3af9ca14ff40a";
const orderId = "ME-TN-" + suffix;
const requestId = "MECUSDT-TN-" + suffix;
const sourceTxHash = "62026660DAC6D7769966A36B13D5D11EA3183EF84DA0030F0967F0C273435044";
const payoutTxHash = "0xa3708bb31aef88f07a4b9241d0382e6cfb18d078777e8c4a4ffddf360dc22f14";
const recipient = "0x3F1F7BAc4a28b22178bcC818c9B40aDa8ddb1F01";
const amount = "10130000000000000000";

class SyncDb {
  constructor(patches = {}) {
    this.payout = { request_id: requestId, recipient, amount_base_units: amount,
      status: "CONFIRMED", tx_hash: payoutTxHash, ...patches.payout };
    this.order = { order_id: orderId, status: "PAYOUT_QUEUED",
      source_network_id: "mechain_400-1", source_tx_hash: sourceTxHash,
      payout_recipient: recipient, locked_usdt_base_units: amount,
      payout_intent_status: "QUEUED", payout_request_id: null, payout_tx_hash: null,
      ...patches.order };
    this.intent = { order_id: orderId, source_tx_hash: sourceTxHash,
      source_network_id: "mechain_400-1", recipient, amount_base_units: amount,
      status: "QUEUED", payout_request_id: null, bsc_tx_hash: null,
      ...patches.intent };
    this.cancelled = Boolean(patches.cancelled);
  }
  prepare(sql) {
    const db = this;
    return { bind(...values) {
      return {
        async first() {
          if (sql.includes("FROM testnet_payout_requests")) return db.payout;
          if (sql.includes("FROM me_testnet_order_cancellations")) return db.cancelled ? { order_id: orderId } : null;
          if (sql.includes("FROM me_testnet_orders")) return db.order;
          if (sql.includes("FROM me_testnet_payout_intents")) return db.intent;
          throw new Error("unexpected first query: " + sql);
        },
        sql, values
      };
    }};
  }
  async batch(statements) {
    const [intentStatement, orderStatement] = statements;
    const iv = intentStatement.values;
    const intentMatches = this.intent.status === "QUEUED" ||
      (this.intent.status === "CONFIRMED" && this.intent.payout_request_id === iv[0] &&
        this.intent.bsc_tx_hash?.toLowerCase() === iv[1].toLowerCase());
    if (intentMatches && this.intent.source_tx_hash === iv[5] &&
        this.intent.recipient.toLowerCase() === iv[6].toLowerCase() &&
        this.intent.amount_base_units === iv[7]) {
      Object.assign(this.intent, { status: "CONFIRMED", payout_request_id: iv[0],
        bsc_tx_hash: iv[1], confirmed_at: this.intent.confirmed_at || iv[2], updated_at: iv[3] });
    }
    const ov = orderStatement.values;
    const orderMatches = this.order.status === "PAYOUT_QUEUED" &&
      this.order.source_tx_hash === ov[5] &&
      this.order.payout_recipient.toLowerCase() === ov[6].toLowerCase() &&
      this.order.locked_usdt_base_units === ov[7] &&
      ["QUEUED", "CONFIRMED"].includes(this.order.payout_intent_status) &&
      !this.cancelled && this.intent.status === "CONFIRMED" &&
      this.intent.payout_request_id === ov[10] &&
      this.intent.bsc_tx_hash?.toLowerCase() === ov[11].toLowerCase();
    if (orderMatches) Object.assign(this.order, { payout_intent_status: "CONFIRMED",
      payout_request_id: ov[0], payout_tx_hash: ov[1],
      payout_confirmed_at: this.order.payout_confirmed_at || ov[2], updated_at: ov[3] });
    return [{ meta: { changes: intentMatches ? 1 : 0 } }, { meta: { changes: orderMatches ? 1 : 0 } }];
  }
}

function runtime(db) {
  return {
    DB: db,
    TESTNET_ADMIN_TOKEN: adminToken,
    TESTNET_RPC_URL: "https://testnet-rpc.example",
    TESTNET_CHAIN_ID: "97",
    TESTNET_TOKEN_ADDRESS: "0x337610d27c682E347C9cD60BD4b3b107C9d34DdD",
    TESTNET_TOKEN_DECIMALS: "18",
    TESTNET_MAX_PAYOUT_AMOUNT: "100"
  };
}

async function sync(db, id = requestId) {
  return worker.fetch(new Request(
    "https://worker.example/admin/testnet/payout/" + id + "/sync-me-order",
    { method: "POST", headers: { authorization: "Bearer " + adminToken } }
  ), runtime(db));
}

test("confirmed BSC Testnet payout synchronizes matching ME intent and order idempotently", async () => {
  const db = new SyncDb();
  const first = await sync(db);
  assert.equal(first.status, 200);
  const result = await first.json();
  assert.equal(result.meOrderSync.synced, true);
  assert.equal(result.meOrderSync.status, "SELESAI");
  assert.equal(db.intent.status, "CONFIRMED");
  assert.equal(db.order.payout_intent_status, "CONFIRMED");
  assert.equal(db.order.payout_tx_hash, payoutTxHash);

  const retry = await sync(db);
  assert.equal(retry.status, 200);
  assert.equal((await retry.json()).meOrderSync.synced, true);
});

test("payout sync refuses amount or recipient mismatches without changing ME records", async () => {
  const wrongAmount = new SyncDb({ payout: { amount_base_units: "10120000000000000000" } });
  const amountResponse = await sync(wrongAmount);
  assert.equal(amountResponse.status, 409);
  assert.equal(wrongAmount.intent.status, "QUEUED");
  assert.equal(wrongAmount.order.payout_intent_status, "QUEUED");

  const wrongRecipient = new SyncDb({ intent: { recipient: "0x1111111111111111111111111111111111111111" } });
  const recipientResponse = await sync(wrongRecipient);
  assert.equal(recipientResponse.status, 409);
  assert.equal(wrongRecipient.intent.status, "QUEUED");
  assert.equal(wrongRecipient.order.payout_intent_status, "QUEUED");
});

test("payout sync rejects cancellation and unknown request-ID mappings", async () => {
  const cancelled = new SyncDb({ cancelled: true });
  assert.equal((await sync(cancelled)).status, 409);
  assert.equal(cancelled.intent.status, "QUEUED");

  const unknown = await sync(new SyncDb(), "unmapped-request-id-0001");
  assert.equal(unknown.status, 409);
  assert.equal((await unknown.json()).meOrderSync.reason,
    "request_id_not_linked_to_me_testnet_order");
});

test("payout sync requires an already-confirmed BSC request and admin authentication", async () => {
  const pending = new SyncDb({ payout: { status: "SUBMITTED" } });
  assert.equal((await sync(pending)).status, 409);
  assert.equal(pending.intent.status, "QUEUED");

  const unauthorized = await worker.fetch(new Request(
    "https://worker.example/admin/testnet/payout/" + requestId + "/sync-me-order",
    { method: "POST" }
  ), runtime(new SyncDb()));
  assert.equal(unauthorized.status, 401);
});
