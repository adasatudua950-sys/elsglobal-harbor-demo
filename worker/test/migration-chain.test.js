import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";

const migrationNames = [
  "0001_create_mec_usdt_orders.sql",
  "0002_enforce_order_invariants.sql",
  "0003_mec_usdt_manual_price.sql",
  "0004_mec_usdt_payout_recipient.sql",
  "0005_mec_usdt_expected_sender.sql",
  "0006_enforce_order_state_machine.sql",
  "0007_canonical_order_amounts.sql",
  "0008_cumulative_incoming_transfers.sql",
  "0009_exact_cumulative_transfer_sum.sql"
];

function applyMigration(db, name) {
  const sql = readFileSync(new URL(`../migrations/${name}`, import.meta.url), "utf8");
  db.exec(sql);
}

function makeFullyMigratedDb() {
  const db = new DatabaseSync(":memory:");
  for (const name of migrationNames.slice(0, 7)) applyMigration(db, name);

  db.prepare(`
    INSERT INTO mec_usdt_orders (
      order_id, idempotency_key, requested_mec_base_units, fee_mec_base_units,
      expected_total_mec_base_units, locked_usdt_base_units, locked_rate,
      quote_created_at, status, created_at, updated_at,
      payout_recipient_address, expected_me_sender_address
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    "ORDER-FULL-CHAIN", "idem-full-chain", "150", "0", "150", "1000000000000000000",
    "10.00", "2026-12-10T09:00:00.000Z", "MENUNGGU_PEMBAYARAN",
    "2026-12-10T09:00:00.000Z", "2026-12-10T09:00:00.000Z",
    "0x29A6463B7B5c2865568714Efa0aB394CcE49C3F4",
    "me1penezqay9fp9fl2y2we02za79jvz97lynscn6y"
  );

  for (const name of migrationNames.slice(7)) applyMigration(db, name);
  return db;
}

function insertTransfer(db, { hash, amount, totalAfter, version, height }) {
  return db.prepare(`
    INSERT INTO mec_usdt_incoming_transfers (
      tx_hash, order_id, sender, recipient, amount_mec_base_units,
      denom, network_id, height, verified_at, expected_version,
      total_after_base_units
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    hash, "ORDER-FULL-CHAIN", "me1penezqay9fp9fl2y2we02za79jvz97lynscn6y",
    "me1nrnq23purh95la5yfs9ghm5d9yxc0u5qzul4hc",
    amount, "umec", "me-chain", String(height),
    `2026-12-10T09:0${height}:00.000Z`, version, totalAfter
  );
}

test("all migrations apply in order and cumulative transfers drive the order state", () => {
  const db = makeFullyMigratedDb();
  try {
    const first = insertTransfer(db, {
      hash: "A".repeat(64), amount: "60", totalAfter: "60", version: 0, height: 1
    });
    assert.equal(first.changes, 1);
    assert.equal(
      db.prepare("SELECT status FROM mec_usdt_orders WHERE order_id = ?")
        .get("ORDER-FULL-CHAIN").status,
      "JUMLAH_KURANG"
    );
    const firstTotal = db.prepare(
      "SELECT total_mec_base_units, version FROM mec_usdt_receipt_totals WHERE order_id = ?"
    ).get("ORDER-FULL-CHAIN");
    assert.equal(firstTotal.total_mec_base_units, "60");
    assert.equal(firstTotal.version, 1);

    const second = insertTransfer(db, {
      hash: "B".repeat(64), amount: "90", totalAfter: "150", version: 1, height: 2
    });
    assert.equal(second.changes, 1);
    const finalOrder = db.prepare(
      "SELECT status, actual_mec_base_units FROM mec_usdt_orders WHERE order_id = ?"
    ).get("ORDER-FULL-CHAIN");
    assert.equal(finalOrder.status, "TERVERIFIKASI");
    assert.equal(finalOrder.actual_mec_base_units, "60");
    const finalTotal = db.prepare(
      "SELECT total_mec_base_units, version FROM mec_usdt_receipt_totals WHERE order_id = ?"
    ).get("ORDER-FULL-CHAIN");
    assert.equal(finalTotal.total_mec_base_units, "150");
    assert.equal(finalTotal.version, 2);
    assert.equal(
      db.prepare("SELECT COUNT(*) AS count FROM mec_usdt_incoming_transfers WHERE order_id = ?")
        .get("ORDER-FULL-CHAIN").count,
      2
    );
  } finally {
    db.close();
  }
});


test("migration 0008 backfills a legacy first transfer before accepting the next partial payment", () => {
  const db = new DatabaseSync(":memory:");
  try {
    for (const name of migrationNames.slice(0, 7)) applyMigration(db, name);
    db.prepare(`
      INSERT INTO mec_usdt_orders (
        order_id, idempotency_key, requested_mec_base_units, fee_mec_base_units,
        expected_total_mec_base_units, locked_usdt_base_units, locked_rate,
        quote_created_at, status, created_at, updated_at,
        payout_recipient_address, expected_me_sender_address
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      "ORDER-LEGACY", "idem-legacy", "150", "0", "150", "1000000000000000000",
      "10.00", "2026-12-10T08:00:00.000Z", "MENUNGGU_PEMBAYARAN",
      "2026-12-10T08:00:00.000Z", "2026-12-10T08:00:00.000Z",
      "0x29A6463B7B5c2865568714Efa0aB394CcE49C3F4",
      "me1penezqay9fp9fl2y2we02za79jvz97lynscn6y"
    );
    db.prepare(`
      UPDATE mec_usdt_orders
      SET incoming_mec_tx_hash = ?, incoming_sender = ?,
          actual_mec_base_units = ?, incoming_verified_at = ?,
          status = 'JUMLAH_KURANG'
      WHERE order_id = ?
    `).run(
      "C".repeat(64), "me1penezqay9fp9fl2y2we02za79jvz97lynscn6y",
      "60", "2026-12-10T08:10:00.000Z", "ORDER-LEGACY"
    );

    for (const name of migrationNames.slice(7)) applyMigration(db, name);

    const seeded = db.prepare(`
      SELECT total_mec_base_units, version
      FROM mec_usdt_receipt_totals WHERE order_id = ?
    `).get("ORDER-LEGACY");
    assert.equal(seeded.total_mec_base_units, "60");
    assert.equal(seeded.version, 1);
    assert.equal(
      db.prepare("SELECT COUNT(*) AS count FROM mec_usdt_incoming_transfers WHERE order_id = ?")
        .get("ORDER-LEGACY").count,
      1
    );

    db.prepare(`
      INSERT INTO mec_usdt_incoming_transfers (
        tx_hash, order_id, sender, recipient, amount_mec_base_units,
        denom, network_id, height, verified_at, expected_version,
        total_after_base_units
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      "D".repeat(64), "ORDER-LEGACY",
      "me1penezqay9fp9fl2y2we02za79jvz97lynscn6y",
      "me1nrnq23purh95la5yfs9ghm5d9yxc0u5qzul4hc",
      "90", "umec", "me-chain", "2",
      "2026-12-10T08:20:00.000Z", 1, "150"
    );

    assert.equal(
      db.prepare("SELECT status FROM mec_usdt_orders WHERE order_id = ?")
        .get("ORDER-LEGACY").status,
      "TERVERIFIKASI"
    );
    const finalTotal = db.prepare(
      "SELECT total_mec_base_units, version FROM mec_usdt_receipt_totals WHERE order_id = ?"
    ).get("ORDER-LEGACY");
    assert.equal(finalTotal.total_mec_base_units, "150");
    assert.equal(finalTotal.version, 2);
  } finally {
    db.close();
  }
});
