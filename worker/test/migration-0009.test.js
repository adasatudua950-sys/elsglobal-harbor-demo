import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";

const migration = readFileSync(
  new URL("../migrations/0009_exact_cumulative_transfer_sum.sql", import.meta.url),
  "utf8"
);

function makeDb() {
  const db = new DatabaseSync(":memory:");
  db.exec(`
    CREATE TABLE mec_usdt_orders (
      order_id TEXT PRIMARY KEY,
      status TEXT NOT NULL,
      expected_me_sender_address TEXT NOT NULL
    );
    CREATE TABLE mec_usdt_receipt_totals (
      order_id TEXT PRIMARY KEY,
      total_mec_base_units TEXT NOT NULL,
      version INTEGER NOT NULL
    );
    CREATE TABLE mec_usdt_incoming_transfers (
      tx_hash TEXT PRIMARY KEY,
      order_id TEXT NOT NULL,
      sender TEXT NOT NULL,
      recipient TEXT NOT NULL,
      amount_mec_base_units TEXT NOT NULL,
      denom TEXT NOT NULL,
      network_id TEXT NOT NULL,
      height TEXT NOT NULL,
      verified_at TEXT NOT NULL,
      expected_version INTEGER NOT NULL,
      total_after_base_units TEXT NOT NULL
    );
  `);
  db.exec(migration);
  db.prepare("INSERT INTO mec_usdt_orders VALUES (?, ?, ?)").run(
    "ORDER-1", "MENUNGGU_PEMBAYARAN", "me1sender"
  );
  db.prepare("INSERT INTO mec_usdt_receipt_totals VALUES (?, ?, ?)").run(
    "ORDER-1", "100", 0
  );
  return db;
}

function insertTransfer(db, { amount, totalAfter }) {
  return db.prepare(`
    INSERT INTO mec_usdt_incoming_transfers (
      tx_hash, order_id, sender, recipient, amount_mec_base_units,
      denom, network_id, height, verified_at, expected_version,
      total_after_base_units
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    "A".repeat(64), "ORDER-1", "me1sender",
    "me1nrnq23purh95la5yfs9ghm5d9yxc0u5qzul4hc",
    amount, "umec", "me-chain", "123", "2026-12-10T09:00:00.000Z",
    0, totalAfter
  );
}

test("migration rejects a cumulative total that does not equal previous total plus transfer", () => {
  const db = makeDb();
  assert.throws(
    () => insertTransfer(db, { amount: "25", totalAfter: "126" }),
    /RECEIPT_TOTAL_VERSION_CONFLICT_OR_ORDER_NOT_ELIGIBLE/
  );
  db.close();
});

test("migration accepts the exact cumulative transfer sum", () => {
  const db = makeDb();
  assert.equal(insertTransfer(db, { amount: "25", totalAfter: "125" }).changes, 1);
  db.close();
});

test("migration rejects values outside SQLite's exact signed 64-bit arithmetic range", () => {
  const db = makeDb();
  assert.throws(
    () => insertTransfer(db, {
      amount: "9223372036854775808",
      totalAfter: "9223372036854775908"
    }),
    /RECEIPT_TOTAL_VERSION_CONFLICT_OR_ORDER_NOT_ELIGIBLE/
  );
  db.close();
});

test("migration accepts the largest exact signed 64-bit cumulative total", () => {
  const db = makeDb();
  assert.equal(
    insertTransfer(db, {
      amount: "9223372036854775707",
      totalAfter: "9223372036854775807"
    }).changes,
    1
  );
  db.close();
});

test("migration rejects an addition that would overflow signed 64-bit arithmetic", () => {
  const db = makeDb();
  assert.throws(
    () => insertTransfer(db, {
      amount: "9223372036854775808",
      totalAfter: "9223372036854775807"
    }),
    /RECEIPT_TOTAL_VERSION_CONFLICT_OR_ORDER_NOT_ELIGIBLE/
  );
  db.close();
});
