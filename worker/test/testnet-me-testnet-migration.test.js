import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";

const payout = readFileSync(new URL("../testnet-migrations/0001_testnet_payout_requests.sql", import.meta.url), "utf8");
const review = readFileSync(new URL("../testnet-migrations/0002_block_payouts_during_review.sql", import.meta.url), "utf8");
const meTestnet = readFileSync(new URL("../testnet-migrations/0003_me_testnet_order_intents.sql", import.meta.url), "utf8");
const meTestnetQueuedLock = readFileSync(new URL("../testnet-migrations/0004_keep_queued_me_orders_active.sql", import.meta.url), "utf8");

function database() {
  const db = new DatabaseSync(":memory:");
  db.exec(payout);
  db.exec(review);
  db.exec(meTestnet);
  db.exec(meTestnetQueuedLock);
  return db;
}

const order = {
  orderId: "ME-TEST-ORDER-0001",
  idempotencyKey: "me-test-idempotency-0001",
  sender: "me1pncwwke2r0lzavqknj7l85duv2kvxwj4e0dyjt",
  deposit: "me1tj4ycvkunqw4wvg2898nx8n6c6eem6fc036vn0",
  mec: "1040000",
  recipient: "0x1111111111111111111111111111111111111111",
  usdt: "1000000000000000000"
};

function insertOrder(db, patch = {}) {
  const value = { ...order, ...patch };
  return db.prepare(`
    INSERT INTO me_testnet_orders (
      order_id, idempotency_key, source_network_id, expected_sender,
      deposit_address, expected_mec_base_units, payout_recipient,
      locked_usdt_base_units, status, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'AWAITING_MEC', '2026-12-13T00:00:00.000Z', '2026-12-13T00:00:00.000Z')
  `).run(value.orderId, value.idempotencyKey, value.network || "mechain_400-1",
    value.sender, value.deposit, value.mec, value.recipient, value.usdt);
}

test("ME Testnet migration creates isolated order, intent, and replay-nonce tables", () => {
  const db = database();
  try {
    insertOrder(db);
    assert.equal(db.prepare("SELECT COUNT(*) AS n FROM me_testnet_orders").get().n, 1);
    assert.equal(db.prepare("SELECT COUNT(*) AS n FROM me_testnet_payout_intents").get().n, 0);
    assert.equal(db.prepare("SELECT COUNT(*) AS n FROM testnet_payout_requests").get().n, 0);
  } finally { db.close(); }
});

test("ME Testnet orders reject Mainnet network identifiers and duplicate idempotency keys", () => {
  const db = database();
  try {
    assert.throws(() => insertOrder(db, { network: "me-chain" }), /CHECK constraint failed/);
    insertOrder(db);
    assert.throws(() => insertOrder(db, { orderId: "ME-TEST-ORDER-0002" }), /UNIQUE constraint failed/);
  } finally { db.close(); }
});

test("one source transaction hash cannot fund two ME Testnet payout intents", () => {
  const db = database();
  try {
    const insert = db.prepare(`
      INSERT INTO me_testnet_payout_intents (
        order_id, source_tx_hash, source_network_id, source_sender,
        source_deposit_address, source_amount_base_units, recipient,
        amount_base_units, status, created_at, updated_at
      ) VALUES (?, ?, 'mechain_400-1', ?, ?, '1040000', ?, '1000000000000000000',
        'QUEUED', '2026-12-13T00:00:00.000Z', '2026-12-13T00:00:00.000Z')
    `);
    insert.run(order.orderId, "A".repeat(64), order.sender, order.deposit, order.recipient);
    assert.throws(() => insert.run("ME-TEST-ORDER-0002", "A".repeat(64),
      order.sender, order.deposit, order.recipient), /UNIQUE constraint failed/);
    assert.equal(db.prepare("SELECT COUNT(*) AS n FROM me_testnet_payout_intents").get().n, 1);
  } finally { db.close(); }
});

test("service nonces are unique and payout intents remain QUEUED, not executable payout requests", () => {
  const db = database();
  try {
    const nonce = "a".repeat(32);
    const addNonce = db.prepare(
      "INSERT INTO me_testnet_service_nonces (nonce, issued_at, consumed_at) VALUES (?, ?, ?)"
    );
    addNonce.run(nonce, "1797200000000", "2026-12-13T00:00:00.000Z");
    assert.throws(() => addNonce.run(nonce, "1797200000000", "2026-12-13T00:00:01.000Z"),
      /UNIQUE constraint failed/);
    const statusConstraint = db.prepare(`
      INSERT INTO me_testnet_payout_intents (
        order_id, source_tx_hash, source_network_id, source_sender,
        source_deposit_address, source_amount_base_units, recipient,
        amount_base_units, status, created_at, updated_at
      ) VALUES ('ME-TEST-ORDER-0001', ?, 'mechain_400-1', ?, ?, '1040000', ?, '1000000000000000000',
        'SUBMITTED', '2026-12-13T00:00:00.000Z', '2026-12-13T00:00:00.000Z')
    `);
    assert.throws(() => statusConstraint.run("B".repeat(64), order.sender, order.deposit, order.recipient),
      /CHECK constraint failed/);
    assert.equal(db.prepare("SELECT COUNT(*) AS n FROM testnet_payout_requests").get().n, 0);
  } finally { db.close(); }
});

test("ME Testnet schema keeps a sender locked after an intent is queued", () => {
  const db = database();
  try {
    insertOrder(db);
    assert.throws(() => insertOrder(db, {
      orderId: "ME-TEST-ORDER-0002",
      idempotencyKey: "me-test-idempotency-0002"
    }), /UNIQUE constraint failed/);
    db.prepare("UPDATE me_testnet_orders SET status = 'PAYOUT_QUEUED' WHERE order_id = ?")
      .run(order.orderId);
    assert.throws(() => insertOrder(db, {
      orderId: "ME-TEST-ORDER-0002",
      idempotencyKey: "me-test-idempotency-0002"
    }), /UNIQUE constraint failed/);
    assert.equal(db.prepare("SELECT COUNT(*) AS n FROM me_testnet_orders").get().n, 1);
  } finally { db.close(); }
});
