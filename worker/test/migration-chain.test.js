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
  "0009_exact_cumulative_transfer_sum.sql",
  "0010_me_block_scanner_state.sql",
  "0011_one_active_order_per_me_sender.sql",
  "0012_mark_legacy_receipt_heights_unknown.sql",
  "0013_mec_buy_orders.sql",
  "0014_mec_bsc_buy_block_scanner.sql",
  "0015_mec_buy_block_hash_evidence.sql",
  "0016_public_gateway_rate_limits.sql",
  "0017_bind_buy_mec_payout_sender.sql"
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
    const legacyReceipt = db.prepare(`
      SELECT height, height_is_known
      FROM mec_usdt_incoming_transfers WHERE order_id = ?
    `).get("ORDER-LEGACY");
    assert.equal(legacyReceipt.height, "1");
    assert.equal(legacyReceipt.height_is_known, 0);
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
    const newReceipt = db.prepare(`
      SELECT height_is_known
      FROM mec_usdt_incoming_transfers WHERE tx_hash = ?
    `).get("D".repeat(64));
    assert.equal(newReceipt.height_is_known, 1);
  } finally {
    db.close();
  }
});


test("migration 0010 enforces sequential cursor advancement and immutable review evidence", () => {
  const db = makeFullyMigratedDb();
  try {
    db.prepare(`
      INSERT INTO mec_me_block_scan_cursor (singleton_id, chain_id, last_processed_height, updated_at)
      VALUES (1, 'me-chain', '100', '2026-12-10T11:00:00.000Z')
    `).run();

    db.prepare(`
      UPDATE mec_me_block_scan_cursor
      SET last_processed_height = '101', updated_at = '2026-12-10T11:01:00.000Z'
      WHERE singleton_id = 1
    `).run();

    assert.throws(() => db.prepare(`
      UPDATE mec_me_block_scan_cursor
      SET last_processed_height = '103', updated_at = '2026-12-10T11:02:00.000Z'
      WHERE singleton_id = 1
    `).run(), /ME_BLOCK_CURSOR_MUST_ADVANCE_EXACTLY_ONE_HEIGHT/);

    assert.throws(() => db.prepare(`
      INSERT INTO mec_me_block_scan_cursor (singleton_id, chain_id, last_processed_height, updated_at)
      VALUES (1, 'me-chain', '0101', '2026-12-10T11:03:00.000Z')
    `).run(), /CHECK constraint failed/);

    assert.throws(() => db.prepare(`
      INSERT INTO mec_me_block_scan_cursor (singleton_id, chain_id, last_processed_height, updated_at)
      VALUES (1, 'me-chain', '9223372036854775808', '2026-12-10T11:03:00.000Z')
    `).run(), /CHECK constraint failed/);

    assert.throws(() => db.prepare(
      "DELETE FROM mec_me_block_scan_cursor WHERE singleton_id = 1"
    ).run(), /ME_BLOCK_CURSOR_CANNOT_BE_DELETED/);

    const hash = "E".repeat(64);
    db.prepare(`
      INSERT INTO mec_me_block_review_queue (
        tx_hash, chain_id, block_height, tx_index, review_reason, first_seen_at
      ) VALUES (?, 'me-chain', '102', 0, 'BLOCK_DECODE_FAILED', '2026-12-10T11:04:00.000Z')
    `).run(hash);

    assert.throws(() => db.prepare(
      "DELETE FROM mec_me_block_review_queue WHERE tx_hash = ?"
    ).run(hash), /ME_BLOCK_REVIEW_EVIDENCE_CANNOT_BE_DELETED/);

    assert.throws(() => db.prepare(`
      UPDATE mec_me_block_review_queue
      SET status = 'RESOLVED'
      WHERE tx_hash = ?
    `).run(hash), /ME_BLOCK_REVIEW_RESOLUTION_MUST_BE_EXPLICIT_AND_IMMUTABLE/);

    db.prepare(`
      UPDATE mec_me_block_review_queue
      SET status = 'RESOLVED', resolution_note = 'Reviewed manually',
          resolved_at = '2026-12-10T11:05:00.000Z'
      WHERE tx_hash = ?
    `).run(hash);

    assert.equal(
      db.prepare("SELECT status FROM mec_me_block_review_queue WHERE tx_hash = ?").get(hash).status,
      "RESOLVED"
    );
    assert.throws(() => db.prepare(`
      UPDATE mec_me_block_review_queue
      SET status = 'PENDING'
      WHERE tx_hash = ?
    `).run(hash), /ME_BLOCK_REVIEW_RESOLUTION_MUST_BE_EXPLICIT_AND_IMMUTABLE/);
  } finally {
    db.close();
  }
});


test("migration 0011 prevents concurrent active orders from sharing one ME sender", () => {
  const db = makeFullyMigratedDb();
  try {
    const insertOrder = (orderId, key, sender) => db.prepare(`
      INSERT INTO mec_usdt_orders (
        order_id, idempotency_key, requested_mec_base_units, fee_mec_base_units,
        expected_total_mec_base_units, locked_usdt_base_units, locked_rate,
        quote_created_at, status, created_at, updated_at,
        payout_recipient_address, expected_me_sender_address
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      orderId, key, "150", "0", "150", "1000000000000000000",
      "10.00", "2026-12-10T12:00:00.000Z", "MENUNGGU_PEMBAYARAN",
      "2026-12-10T12:00:00.000Z", "2026-12-10T12:00:00.000Z",
      "0x29A6463B7B5c2865568714Efa0aB394CcE49C3F4",
      "me1penezqay9fp9fl2y2we02za79jvz97lynscn6y"
    );
    assert.throws(
      () => insertOrder("ORDER-SAME-SENDER", "idem-same-sender", "me1penezqay9fp9fl2y2we02za79jvz97lynscn6y"),
      /UNIQUE constraint failed/
    );

    // The failed duplicate insert must leave the original active order intact.
    assert.equal(
      db.prepare("SELECT COUNT(*) AS count FROM mec_usdt_orders WHERE lower(expected_me_sender_address) = lower(?)")
        .get("me1penezqay9fp9fl2y2we02za79jvz97lynscn6y").count,
      1
    );
  } finally {
    db.close();
  }
});


test("migration 0013 creates an isolated immutable Buy MEC payment and delivery ledger", () => {
  const db = makeFullyMigratedDb();
  try {
    const insertBuy = (orderId, key, symbol = "USDT", contract = "0x55d398326f99059ff775485246999027b3197955", sender = "0x1111111111111111111111111111111111111111") => db.prepare(`
      INSERT INTO mec_buy_orders (
        order_id, idempotency_key, stablecoin_symbol, stablecoin_contract_address,
        expected_stablecoin_base_units, requested_mec_base_units, locked_rate_cents,
        expected_bsc_sender_address, expected_bsc_recipient_address,
        expected_me_recipient_address, expected_me_payout_sender_address, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      orderId, key, symbol, contract, "10070000000000000000", "100000000",
      1007, sender,
      "0x29a6463b7b5c2865568714efa0ab394cce49c3f4",
      "me1pncwwke2r0lzavqknj7l85duv2kvxwj4e0dyjt",
      "me1penezqay9fp9fl2y2we02za79jvz97lynscn6y",
      "2026-12-17T14:00:00.000Z", "2026-12-17T14:00:00.000Z"
    );

    insertBuy("BUY-ORDER-001", "buy-idem-001");
    insertBuy("BUY-ORDER-002", "buy-idem-002", "USDC", "0x8ac76a51cc950d9822d68b83fe1ad97b32cd580d", "0x2222222222222222222222222222222222222222");
    assert.throws(() => insertBuy("BUY-ORDER-003", "buy-idem-003", "USDC", "0x55d398326f99059ff775485246999027b3197955", "0x3333333333333333333333333333333333333333"), /CHECK constraint failed/);

    assert.throws(() => db.prepare(`
      UPDATE mec_buy_orders SET requested_mec_base_units = '200000000'
      WHERE order_id = 'BUY-ORDER-001'
    `).run(), /BUY_ORDER_QUOTE_IS_IMMUTABLE/);
    assert.throws(() => db.prepare(`
      UPDATE mec_buy_orders SET expected_me_payout_sender_address = 'me1nrnq23purh95la5yfs9ghm5d9yxc0u5qzul4hc'
      WHERE order_id = 'BUY-ORDER-001'
    `).run(), /BUY_ORDER_QUOTE_IS_IMMUTABLE/);
    assert.equal(
      db.prepare("SELECT expected_me_payout_sender_address FROM mec_buy_orders WHERE order_id = 'BUY-ORDER-001'").get().expected_me_payout_sender_address,
      "me1penezqay9fp9fl2y2we02za79jvz97lynscn6y"
    );

    assert.throws(() => db.prepare(`
      UPDATE mec_buy_orders SET status = 'PEMBAYARAN_TERVERIFIKASI'
      WHERE order_id = 'BUY-ORDER-001'
    `).run(), /BSC_BUY_PAYMENT_EVIDENCE_REQUIRED/);

    assert.throws(() => db.prepare(`
      UPDATE mec_buy_orders SET incoming_bsc_tx_hash = ?, status = 'PEMBAYARAN_TERVERIFIKASI'
      WHERE order_id = 'BUY-ORDER-001'
    `).run("0x" + "a".repeat(64)), /BSC_BUY_PAYMENT_BLOCK_HASH_REQUIRED/);

    db.prepare(`
      UPDATE mec_buy_orders SET
        incoming_bsc_tx_hash = ?, incoming_bsc_sender = ?, incoming_bsc_recipient = ?,
        incoming_bsc_amount_base_units = ?, incoming_bsc_block_number = ?, incoming_bsc_block_hash = ?,
        incoming_bsc_confirmations = ?, incoming_bsc_verified_at = ?,
        status = 'PEMBAYARAN_TERVERIFIKASI'
      WHERE order_id = 'BUY-ORDER-001'
    `).run(
      "0x" + "a".repeat(64), "0x1111111111111111111111111111111111111111",
      "0x29a6463b7b5c2865568714efa0ab394cce49c3f4",
      "10070000000000000000", "500", "0x" + "b".repeat(64), "12", "2026-12-17T14:10:00.000Z"
    );

    assert.throws(() => db.prepare(`
      UPDATE mec_buy_orders SET incoming_bsc_amount_base_units = '1'
      WHERE order_id = 'BUY-ORDER-001'
    `).run(), /BSC_BUY_PAYMENT_EVIDENCE_IS_IMMUTABLE/);

    assert.throws(() => db.prepare(`
      UPDATE mec_buy_orders SET incoming_bsc_block_hash = '0x' || printf('%064d', 1)
      WHERE order_id = 'BUY-ORDER-001'
    `).run(), /BSC_BUY_PAYMENT_BLOCK_HASH_IS_IMMUTABLE/);

    assert.throws(() => db.prepare(`
      UPDATE mec_buy_orders SET
        payout_me_tx_hash = ?, payout_me_sender = ?, payout_me_recipient = ?,
        payout_me_amount_base_units = ?, payout_me_height = ?,
        status = 'PAYOUT_MEC_DIPROSES'
      WHERE order_id = 'BUY-ORDER-001'
    `).run(
      "F".repeat(64), "me1nrnq23purh95la5yfs9ghm5d9yxc0u5qzul4hc",
      "me1pncwwke2r0lzavqknj7l85duv2kvxwj4e0dyjt", "100000000", "501"
    ), /ME_MEC_PAYOUT_EVIDENCE_REQUIRED/);

    db.prepare(`
      UPDATE mec_buy_orders SET
        payout_me_tx_hash = ?, payout_me_sender = ?, payout_me_recipient = ?,
        payout_me_amount_base_units = ?, payout_me_height = ?,
        status = 'PAYOUT_MEC_DIPROSES'
      WHERE order_id = 'BUY-ORDER-001'
    `).run(
      "F".repeat(64), "me1penezqay9fp9fl2y2we02za79jvz97lynscn6y",
      "me1pncwwke2r0lzavqknj7l85duv2kvxwj4e0dyjt", "100000000", "501"
    );
    assert.equal(
      db.prepare("SELECT status FROM mec_buy_orders WHERE order_id = 'BUY-ORDER-001'").get().status,
      "PAYOUT_MEC_DIPROSES"
    );
    assert.throws(() => db.prepare(`
      UPDATE mec_buy_orders SET status = 'SELESAI'
      WHERE order_id = 'BUY-ORDER-001'
    `).run(), /ME_MEC_PAYOUT_CONFIRMATION_REQUIRED/);

    assert.throws(() => db.prepare(`
      DELETE FROM mec_buy_orders WHERE order_id = 'BUY-ORDER-001'
    `).run(), /BUY_ORDER_EVIDENCE_CANNOT_BE_DELETED/);

    assert.equal(
      db.prepare("SELECT COUNT(*) AS count FROM mec_buy_orders").get().count,
      2
    );
  } finally {
    db.close();
  }
});

test("migration 0014 creates an empty operator-initialized BSC Buy scanner cursor and review queue", () => {
  const db = makeFullyMigratedDb();
  try {
    const cursor = db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'mec_bsc_buy_scan_cursor'").get();
    const queue = db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'mec_bsc_buy_review_queue'").get();
    assert.ok(cursor);
    assert.ok(queue);
    assert.equal(db.prepare("SELECT COUNT(*) AS count FROM mec_bsc_buy_scan_cursor").get().count, 0);
    assert.equal(db.prepare("SELECT COUNT(*) AS count FROM mec_bsc_buy_review_queue").get().count, 0);
    assert.throws(() => db.prepare(
      "INSERT INTO mec_bsc_buy_scan_cursor (singleton_id, chain_id, last_processed_block, updated_at) VALUES (1, 'me-chain', '1', 'now')"
    ).run(), /CHECK constraint failed/);
  } finally {
    db.close();
  }
});


test("migration 0016 stores only hashed public client keys and enforces bounded rate counters", () => {
  const db = makeFullyMigratedDb();
  try {
    const key = "a".repeat(64);
    db.prepare(`
      INSERT INTO public_rate_limits (rate_key, window_start, request_count, expires_at)
      VALUES (?, 120, 1, 240)
    `).run(key);
    const row = db.prepare("SELECT rate_key, request_count FROM public_rate_limits WHERE rate_key = ?").get(key);
    assert.equal(row.rate_key, key);
    assert.equal(row.request_count, 1);
    assert.throws(() => db.prepare(`
      INSERT INTO public_rate_limits (rate_key, window_start, request_count, expires_at)
      VALUES ('raw-ip', 120, 1, 240)
    `).run(), /CHECK constraint failed/);
    assert.throws(() => db.prepare(`
      INSERT INTO public_rate_limits (rate_key, window_start, request_count, expires_at)
      VALUES (?, 120, 0, 240)
    `).run("b".repeat(64)), /CHECK constraint failed/);
  } finally {
    db.close();
  }
});


test("migration 0017 preserves proven historical Buy MEC senders and assigns treasury only to unpaid legacy orders", () => {
  const db = new DatabaseSync(":memory:");
  try {
    for (const name of migrationNames.slice(0, 16)) applyMigration(db, name);
    const insertBuy = (orderId, key, bscSender) => db.prepare(`
      INSERT INTO mec_buy_orders (
        order_id, idempotency_key, stablecoin_symbol, stablecoin_contract_address,
        expected_stablecoin_base_units, requested_mec_base_units, locked_rate_cents,
        expected_bsc_sender_address, expected_bsc_recipient_address,
        expected_me_recipient_address, created_at, updated_at
      ) VALUES (?, ?, 'USDT', '0x55d398326f99059ff775485246999027b3197955',
        '1000000000000000000', '100000000', 1000,
        ?,
        '0x29a6463b7b5c2865568714efa0ab394cce49c3f4',
        'me1pncwwke2r0lzavqknj7l85duv2kvxwj4e0dyjt',
        '2026-12-17T14:00:00.000Z', '2026-12-17T14:00:00.000Z')
    `).run(orderId, key, bscSender);
    insertBuy("BUY-HISTORICAL-PAYOUT", "buy-historical-payout", "0x1111111111111111111111111111111111111111");
    insertBuy("BUY-UNPAID-LEGACY", "buy-unpaid-legacy", "0x2222222222222222222222222222222222222222");

    db.prepare(`
      UPDATE mec_buy_orders SET
        incoming_bsc_tx_hash = ?, incoming_bsc_sender = ?,
        incoming_bsc_recipient = ?, incoming_bsc_amount_base_units = ?,
        incoming_bsc_block_number = ?, incoming_bsc_block_hash = ?,
        incoming_bsc_confirmations = ?, incoming_bsc_verified_at = ?,
        status = 'PEMBAYARAN_TERVERIFIKASI'
      WHERE order_id = ?
    `).run(
      "0x" + "1".repeat(64),
      "0x1111111111111111111111111111111111111111",
      "0x29a6463b7b5c2865568714efa0ab394cce49c3f4",
      "1000000000000000000", "500", "0x" + "2".repeat(64),
      "12", "2026-12-17T14:10:00.000Z", "BUY-HISTORICAL-PAYOUT"
    );
    db.prepare(`
      UPDATE mec_buy_orders SET
        payout_me_tx_hash = ?, payout_me_sender = ?,
        payout_me_recipient = ?, payout_me_amount_base_units = ?,
        payout_me_height = ?, status = 'PAYOUT_MEC_DIPROSES'
      WHERE order_id = ?
    `).run(
      "A".repeat(64),
      "me1nrnq23purh95la5yfs9ghm5d9yxc0u5qzul4hc",
      "me1pncwwke2r0lzavqknj7l85duv2kvxwj4e0dyjt",
      "100000000", "501", "BUY-HISTORICAL-PAYOUT"
    );

    applyMigration(db, migrationNames[16]);
    const historical = db.prepare(
      "SELECT expected_me_payout_sender_address FROM mec_buy_orders WHERE order_id = ?"
    ).get("BUY-HISTORICAL-PAYOUT");
    const unpaid = db.prepare(
      "SELECT expected_me_payout_sender_address FROM mec_buy_orders WHERE order_id = ?"
    ).get("BUY-UNPAID-LEGACY");
    assert.equal(
      historical.expected_me_payout_sender_address,
      "me1nrnq23purh95la5yfs9ghm5d9yxc0u5qzul4hc"
    );
    assert.equal(
      unpaid.expected_me_payout_sender_address,
      "me1penezqay9fp9fl2y2we02za79jvz97lynscn6y"
    );
  } finally {
    db.close();
  }
});
