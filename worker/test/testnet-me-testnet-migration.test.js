import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";

const payout = readFileSync(new URL("../testnet-migrations/0001_testnet_payout_requests.sql", import.meta.url), "utf8");
const review = readFileSync(new URL("../testnet-migrations/0002_block_payouts_during_review.sql", import.meta.url), "utf8");
const meTestnet = readFileSync(new URL("../testnet-migrations/0003_me_testnet_order_intents.sql", import.meta.url), "utf8");
const meTestnetQueuedLock = readFileSync(new URL("../testnet-migrations/0004_keep_queued_me_orders_active.sql", import.meta.url), "utf8");
const reviewQuarantine = readFileSync(new URL("../testnet-migrations/0005_quarantine_reviewed_me_intents.sql", import.meta.url), "utf8");
const publicQuote = readFileSync(new URL("../testnet-migrations/0006_public_quote_fields.sql", import.meta.url), "utf8");
const githubCallback = readFileSync(new URL("../testnet-migrations/0007_github_verification_callback.sql", import.meta.url), "utf8");
const orderCancellations = readFileSync(new URL("../testnet-migrations/0008_me_testnet_order_cancellations.sql", import.meta.url), "utf8");
const payoutConfirmation = readFileSync(new URL("../testnet-migrations/0009_bsc_payout_confirmation_sync.sql", import.meta.url), "utf8");
const blockScanState = readFileSync(new URL("../testnet-migrations/0010_me_testnet_block_scan_state.sql", import.meta.url), "utf8");

function databaseBeforePayoutConfirmation() {
  const db = new DatabaseSync(":memory:");
  db.exec(payout);
  db.exec(review);
  db.exec(meTestnet);
  db.exec(meTestnetQueuedLock);
  db.exec(reviewQuarantine);
  db.exec(publicQuote);
  db.exec(githubCallback);
  db.exec(orderCancellations);
  return db;
}

function database() {
  const db = new DatabaseSync(":memory:");
  db.exec(payout);
  db.exec(review);
  db.exec(meTestnet);
  db.exec(meTestnetQueuedLock);
  db.exec(reviewQuarantine);
  db.exec(publicQuote);
  db.exec(githubCallback);
  db.exec(orderCancellations);
  db.exec(payoutConfirmation);
  db.exec(blockScanState);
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
  const value = { ...order, requestedMec: "1000000", feeMec: "40000",
    lockedRate: "10.12", quoteCreatedAt: "2026-12-14T13:40:44.000Z", ...patch };
  return db.prepare(`
    INSERT INTO me_testnet_orders (
      order_id, idempotency_key, source_network_id, expected_sender,
      deposit_address, expected_mec_base_units, payout_recipient,
      locked_usdt_base_units, status, requested_mec_base_units,
      fee_mec_base_units, locked_rate, quote_created_at, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'AWAITING_MEC', ?, ?, ?, ?,
      '2026-12-13T00:00:00.000Z', '2026-12-13T00:00:00.000Z')
  `).run(value.orderId, value.idempotencyKey, value.network || "mechain_400-1",
    value.sender, value.deposit, value.mec, value.recipient, value.usdt,
    value.requestedMec, value.feeMec, value.lockedRate, value.quoteCreatedAt);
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
    assert.throws(() => insertOrder(db, { orderId: "ME-TEST-ORDER-0002" }), /sender_has_active_me_testnet_order|UNIQUE constraint failed/);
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

function insertIntent(db, sourceTxHash = "A".repeat(64)) {
  db.prepare(`
    INSERT INTO me_testnet_payout_intents (
      order_id, source_tx_hash, source_network_id, source_sender,
      source_deposit_address, source_amount_base_units, recipient,
      amount_base_units, status, created_at, updated_at
    ) VALUES (?, ?, 'mechain_400-1', ?, ?, '1040000', ?, '1000000000000000000',
      'QUEUED', '2026-12-13T00:00:00.000Z', '2026-12-13T00:00:00.000Z')
  `).run(order.orderId, sourceTxHash, order.sender, order.deposit, order.recipient);
}

test("reviewing an ME order atomically quarantines its already-queued BSC intent", () => {
  const db = database();
  try {
    insertOrder(db);
    insertIntent(db);
    db.prepare("UPDATE me_testnet_orders SET status = 'REVIEW', source_tx_hash = ?, updated_at = ? WHERE order_id = ?")
      .run("A".repeat(64), "2026-12-14T00:00:00.000Z", order.orderId);
    const intent = db.prepare("SELECT status, source_tx_hash, updated_at FROM me_testnet_payout_intents WHERE order_id = ?")
      .get(order.orderId);
    assert.equal(intent.status, "REVIEW");
    assert.equal(intent.source_tx_hash, "A".repeat(64));
    assert.equal(intent.updated_at, "2026-12-14T00:00:00.000Z");
  } finally { db.close(); }
});

test("a late intent insert cannot remain QUEUED after its ME order has entered REVIEW", () => {
  const db = database();
  try {
    insertOrder(db);
    db.prepare("UPDATE me_testnet_orders SET status = 'REVIEW', source_tx_hash = ? WHERE order_id = ?")
      .run("A".repeat(64), order.orderId);
    insertIntent(db);
    const intent = db.prepare("SELECT status FROM me_testnet_payout_intents WHERE order_id = ?")
      .get(order.orderId);
    assert.equal(intent.status, "REVIEW");
  } finally { db.close(); }
});

test("ME Testnet schema keeps a sender locked after an intent is queued", () => {
  const db = database();
  try {
    insertOrder(db);
    assert.throws(() => insertOrder(db, {
      orderId: "ME-TEST-ORDER-0002",
      idempotencyKey: "me-test-idempotency-0002"
    }), /sender_has_active_me_testnet_order|UNIQUE constraint failed/);
    db.prepare("UPDATE me_testnet_orders SET status = 'PAYOUT_QUEUED' WHERE order_id = ?")
      .run(order.orderId);
    assert.throws(() => insertOrder(db, {
      orderId: "ME-TEST-ORDER-0002",
      idempotencyKey: "me-test-idempotency-0002"
    }), /sender_has_active_me_testnet_order|UNIQUE constraint failed/);
    assert.equal(db.prepare("SELECT COUNT(*) AS n FROM me_testnet_orders").get().n, 1);
  } finally { db.close(); }
});

test("public quote migration stores immutable pricing fields and rate-limit counters", () => {
  const db = database();
  try {
    insertOrder(db);
    const row = db.prepare("SELECT requested_mec_base_units, fee_mec_base_units, locked_rate FROM me_testnet_orders WHERE order_id = ?")
      .get(order.orderId);
    assert.equal(row.requested_mec_base_units, "1000000");
    assert.equal(row.fee_mec_base_units, "40000");
    assert.equal(row.locked_rate, "10.12");
    assert.throws(() => db.prepare("UPDATE me_testnet_orders SET locked_rate = '99.99' WHERE order_id = ?")
      .run(order.orderId), /me_testnet_locked_quote_is_immutable/);
    db.prepare("INSERT INTO me_testnet_public_rate_limits (scope_key, window_started_at, request_count) VALUES ('test-ip', 1797250000, 1)")
      .run();
    assert.equal(db.prepare("SELECT request_count FROM me_testnet_public_rate_limits WHERE scope_key = 'test-ip'").get().request_count, 1);
  } finally { db.close(); }
});

test("GitHub callback migration stores replay nonces and evidence without changing order state", () => {
  const db = database();
  try {
    insertOrder(db);
    const nonce = "f".repeat(48);
    db.prepare(
      "INSERT INTO me_testnet_github_callback_nonces (nonce, issued_at, expires_at, consumed_at) VALUES (?, ?, ?, ?)"
    ).run(nonce, "2026-12-14T00:00:00.000Z", "2026-12-14T00:10:00.000Z", "2026-12-14T00:00:00.000Z");
    assert.throws(() => db.prepare(
      "INSERT INTO me_testnet_github_callback_nonces (nonce, issued_at, expires_at, consumed_at) VALUES (?, ?, ?, ?)"
    ).run(nonce, "2026-12-14T00:00:00.000Z", "2026-12-14T00:10:00.000Z", "2026-12-14T00:00:00.000Z"),
    /UNIQUE constraint failed/);
    db.prepare(
      "INSERT INTO me_testnet_github_verification_evidence (order_id, tx_hash, evidence_json, received_at) VALUES (?, ?, ?, ?)"
    ).run(order.orderId, "C".repeat(64), JSON.stringify({ verified: true }), "2026-12-14T00:00:00.000Z");
    assert.equal(db.prepare("SELECT COUNT(*) AS n FROM me_testnet_github_verification_evidence").get().n, 1);
    assert.equal(db.prepare("SELECT status FROM me_testnet_orders WHERE order_id = ?").get(order.orderId).status, "AWAITING_MEC");
    assert.equal(db.prepare("SELECT COUNT(*) AS n FROM me_testnet_payout_intents").get().n, 0);
    assert.equal(db.prepare("SELECT COUNT(*) AS n FROM testnet_payout_requests").get().n, 0);
  } finally { db.close(); }
});


test("ME Testnet cancellation preserves order history and releases only a safe unpaid sender lock", () => {
  const db = database();
  try {
    insertOrder(db);
    const cancelledAt = "2026-12-15T06:00:00.000Z";
    const cancel = db.prepare(`
      INSERT INTO me_testnet_order_cancellations (order_id, cancelled_at, reason)
      SELECT order_id, ?, 'ADMIN_CANCELLED_AWAITING_MEC'
      FROM me_testnet_orders
      WHERE order_id = ? AND status = 'AWAITING_MEC' AND source_tx_hash IS NULL
        AND NOT EXISTS (SELECT 1 FROM me_testnet_payout_intents i WHERE i.order_id = me_testnet_orders.order_id)
        AND NOT EXISTS (SELECT 1 FROM me_testnet_github_verification_evidence e WHERE e.order_id = me_testnet_orders.order_id)
      ON CONFLICT(order_id) DO NOTHING
    `);
    assert.equal(cancel.run(cancelledAt, order.orderId).changes, 1);
    assert.equal(db.prepare("SELECT status FROM me_testnet_orders WHERE order_id = ?").get(order.orderId).status, "AWAITING_MEC");
    assert.equal(db.prepare("SELECT cancelled_at FROM me_testnet_order_cancellations WHERE order_id = ?").get(order.orderId).cancelled_at, cancelledAt);

    // The cancellation record is retained, but a new active order can reuse the sender.
    insertOrder(db, { orderId: "ME-TEST-ORDER-0002", idempotencyKey: "me-test-idempotency-0002" });
    assert.equal(db.prepare("SELECT COUNT(*) AS n FROM me_testnet_orders").get().n, 2);

    // A cancelled order cannot be reactivated while the replacement is active.
    assert.throws(() => db.prepare("UPDATE me_testnet_orders SET status = 'AWAITING_MEC' WHERE order_id = ?")
      .run(order.orderId), /sender_has_active_me_testnet_order/);
  } finally { db.close(); }
});

test("ME Testnet cancellation cannot release a sender after source evidence or payout intent exists", () => {
  const db = database();
  try {
    insertOrder(db);
    insertIntent(db);
    const result = db.prepare(`
      INSERT INTO me_testnet_order_cancellations (order_id, cancelled_at, reason)
      SELECT order_id, ?, 'ADMIN_CANCELLED_AWAITING_MEC'
      FROM me_testnet_orders
      WHERE order_id = ? AND status = 'AWAITING_MEC' AND source_tx_hash IS NULL
        AND NOT EXISTS (SELECT 1 FROM me_testnet_payout_intents i WHERE i.order_id = me_testnet_orders.order_id)
        AND NOT EXISTS (SELECT 1 FROM me_testnet_github_verification_evidence e WHERE e.order_id = me_testnet_orders.order_id)
      ON CONFLICT(order_id) DO NOTHING
    `).run("2026-12-15T06:00:00.000Z", order.orderId);
    assert.equal(result.changes, 0);
    assert.equal(db.prepare("SELECT COUNT(*) AS n FROM me_testnet_order_cancellations").get().n, 0);
    assert.throws(() => insertOrder(db, {
      orderId: "ME-TEST-ORDER-0002", idempotencyKey: "me-test-idempotency-0002"
    }), /sender_has_active_me_testnet_order/);
  } finally { db.close(); }
});


test("migration 0009 preserves pre-existing queued ME orders and payout intents during table rebuild", () => {
  const db = databaseBeforePayoutConfirmation();
  try {
    insertOrder(db);
    const sourceHash = "D".repeat(64);
    db.prepare(`
      UPDATE me_testnet_orders
      SET status = 'PAYOUT_QUEUED', source_tx_hash = ?, verified_mec_base_units = ?,
          source_height = ?, payout_intent_status = 'QUEUED'
      WHERE order_id = ?
    `).run(sourceHash, order.mec, "5857461", order.orderId);
    insertIntent(db, sourceHash);

    const beforeOrder = db.prepare(
      "SELECT order_id, status, source_tx_hash, source_height, payout_recipient, locked_usdt_base_units FROM me_testnet_orders WHERE order_id = ?"
    ).get(order.orderId);
    const beforeIntent = db.prepare(
      "SELECT order_id, source_tx_hash, source_network_id, source_sender, source_deposit_address, source_amount_base_units, recipient, amount_base_units, status, created_at, updated_at FROM me_testnet_payout_intents WHERE order_id = ?"
    ).get(order.orderId);

    db.exec(payoutConfirmation);

    const afterOrder = db.prepare(
      "SELECT order_id, status, source_tx_hash, source_height, payout_recipient, locked_usdt_base_units FROM me_testnet_orders WHERE order_id = ?"
    ).get(order.orderId);
    const afterIntent = db.prepare(
      "SELECT order_id, source_tx_hash, source_network_id, source_sender, source_deposit_address, source_amount_base_units, recipient, amount_base_units, status, created_at, updated_at FROM me_testnet_payout_intents WHERE order_id = ?"
    ).get(order.orderId);

    assert.deepEqual(afterOrder, beforeOrder);
    assert.deepEqual(afterIntent, beforeIntent);
    assert.equal(db.prepare("SELECT payout_request_id FROM me_testnet_orders WHERE order_id = ?").get(order.orderId).payout_request_id, null);
    assert.equal(db.prepare("SELECT payout_request_id, bsc_tx_hash, confirmed_at FROM me_testnet_payout_intents WHERE order_id = ?").get(order.orderId).payout_request_id, null);
  } finally { db.close(); }
});

test("BSC payout confirmation migration preserves ME order history and permits confirmed intent evidence", () => {
  const db = database();
  try {
    insertOrder(db, { orderId: "ME-TN-c14ae36c391e6b516ba3af9ca14ff40a" });
    db.prepare(`
      INSERT INTO me_testnet_payout_intents (
        order_id, source_tx_hash, source_network_id, source_sender,
        source_deposit_address, source_amount_base_units, recipient,
        amount_base_units, status, created_at, updated_at
      ) VALUES (?, ?, 'mechain_400-1', ?, ?, ?, ?, ?, 'QUEUED', ?, ?)
    `).run("ME-TN-c14ae36c391e6b516ba3af9ca14ff40a", "D".repeat(64),
      order.sender, order.deposit, order.mec, order.recipient, order.usdt,
      "2026-12-15T17:50:13.194Z", "2026-12-15T17:50:13.194Z");
    const before = db.prepare("SELECT status, source_tx_hash FROM me_testnet_payout_intents WHERE order_id = ?")
      .get("ME-TN-c14ae36c391e6b516ba3af9ca14ff40a");
    assert.equal(before.status, "QUEUED");
    assert.equal(before.source_tx_hash, "D".repeat(64));

    db.prepare(`
      UPDATE me_testnet_payout_intents
      SET status = 'CONFIRMED', payout_request_id = ?, bsc_tx_hash = ?, confirmed_at = ?
      WHERE order_id = ?
    `).run("MECUSDT-TN-c14ae36c391e6b516ba3af9ca14ff40a", "0x" + "a".repeat(64),
      "2026-12-15T17:50:13.264Z", "ME-TN-c14ae36c391e6b516ba3af9ca14ff40a");

    const intent = db.prepare("SELECT status, payout_request_id, bsc_tx_hash FROM me_testnet_payout_intents WHERE order_id = ?")
      .get("ME-TN-c14ae36c391e6b516ba3af9ca14ff40a");
    assert.equal(intent.status, "CONFIRMED");
    assert.equal(intent.payout_request_id, "MECUSDT-TN-c14ae36c391e6b516ba3af9ca14ff40a");
    assert.equal(intent.bsc_tx_hash, "0x" + "a".repeat(64));

    db.prepare(`
      UPDATE me_testnet_orders
      SET status = 'PAYOUT_QUEUED', payout_intent_status = 'CONFIRMED',
          payout_request_id = ?, payout_tx_hash = ?, payout_confirmed_at = ?
      WHERE order_id = ?
    `).run("MECUSDT-TN-c14ae36c391e6b516ba3af9ca14ff40a", "0x" + "a".repeat(64),
      "2026-12-15T17:50:13.264Z", "ME-TN-c14ae36c391e6b516ba3af9ca14ff40a");

    const orderRow = db.prepare("SELECT status, payout_intent_status, payout_request_id, payout_tx_hash FROM me_testnet_orders WHERE order_id = ?")
      .get("ME-TN-c14ae36c391e6b516ba3af9ca14ff40a");
    assert.equal(orderRow.status, "PAYOUT_QUEUED", "legacy constrained state is preserved in storage");
    assert.equal(orderRow.payout_intent_status, "CONFIRMED");
    assert.equal(orderRow.payout_request_id, "MECUSDT-TN-c14ae36c391e6b516ba3af9ca14ff40a");
    assert.equal(orderRow.payout_tx_hash, "0x" + "a".repeat(64));

    // A completed payout releases the sender lock without deleting the original order.
    insertOrder(db, {
      orderId: "ME-TN-c14ae36c391e6b516ba3af9ca14ff40b",
      idempotencyKey: "me-test-idempotency-0002"
    });
    assert.equal(db.prepare("SELECT COUNT(*) AS n FROM me_testnet_orders").get().n, 2);
  } finally { db.close(); }
});

test("ME Testnet block scanner cursor advances exactly one height and cannot be deleted", () => {
  const db = database();
  try {
    db.prepare(
      "INSERT INTO me_testnet_block_scan_state (singleton_id, chain_id, last_processed_height, updated_at) VALUES (1, 'mechain_400-1', '100', 't0')"
    ).run();
    db.prepare(
      "UPDATE me_testnet_block_scan_state SET last_processed_height = '101', updated_at = 't1' WHERE singleton_id = 1"
    ).run();
    assert.equal(db.prepare("SELECT last_processed_height FROM me_testnet_block_scan_state WHERE singleton_id = 1").get().last_processed_height, "101");
    assert.throws(() => db.prepare(
      "UPDATE me_testnet_block_scan_state SET last_processed_height = '103', updated_at = 't2' WHERE singleton_id = 1"
    ).run(), /ME_TESTNET_BLOCK_CURSOR_MUST_ADVANCE_ONE_HEIGHT/);
    assert.throws(() => db.prepare(
      "DELETE FROM me_testnet_block_scan_state WHERE singleton_id = 1"
    ).run(), /ME_TESTNET_BLOCK_CURSOR_CANNOT_BE_DELETED/);
  } finally { db.close(); }
});
