import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";

const initial = readFileSync(new URL("../testnet-migrations/0001_testnet_payout_requests.sql", import.meta.url), "utf8");
const reviewGuard = readFileSync(new URL("../testnet-migrations/0002_block_payouts_during_review.sql", import.meta.url), "utf8");

function makeDb() {
  const db = new DatabaseSync(":memory:");
  db.exec(initial);
  const insert = db.prepare(`
    INSERT INTO testnet_payout_requests
      (request_id, recipient, amount_base_units, status, created_at, updated_at)
    VALUES (?, ?, '1000000000000000000', ?, '2026-12-12T00:00:00.000Z', '2026-12-12T00:00:00.000Z')
  `);
  return { db, insert };
}

test("migration 0002 makes REVIEW block all additional unresolved payouts", () => {
  const { db, insert } = makeDb();
  try {
    db.exec(reviewGuard);
    insert.run("REVIEW-REQUEST-0001", "0x1111111111111111111111111111111111111111", "REVIEW");
    assert.throws(
      () => insert.run("NEW-REQUEST-0000001", "0x2222222222222222222222222222222222222222", "PREPARING"),
      /UNIQUE constraint failed/
    );
    assert.throws(
      () => insert.run("OTHER-REQUEST-000001", "0x3333333333333333333333333333333333333333", "REVIEW"),
      /UNIQUE constraint failed/
    );
    assert.equal(
      db.prepare("SELECT COUNT(*) AS count FROM testnet_payout_requests").get().count,
      1
    );
  } finally {
    db.close();
  }
});

test("migration 0002 fails safely when multiple historical REVIEW rows need reconciliation", () => {
  const { db, insert } = makeDb();
  try {
    insert.run("REVIEW-REQUEST-0001", "0x1111111111111111111111111111111111111111", "REVIEW");
    insert.run("REVIEW-REQUEST-0002", "0x2222222222222222222222222222222222222222", "REVIEW");
    assert.throws(() => db.exec(reviewGuard), /UNIQUE constraint failed/);
    const indexes = db.prepare("SELECT name FROM sqlite_master WHERE type = 'index'").all().map(row => row.name);
    assert.ok(indexes.includes("idx_one_active_testnet_payout"),
      "existing active-payout guard remains intact when the new index cannot be created");
    assert.ok(!indexes.includes("idx_one_unresolved_testnet_payout"));
  } finally {
    db.close();
  }
});


test("migration 0002 fails safely when REVIEW coexists with a legacy active payout", () => {
  const { db, insert } = makeDb();
  try {
    insert.run("ACTIVE-REQUEST-00001", "0x1111111111111111111111111111111111111111", "PREPARING");
    insert.run("REVIEW-REQUEST-0001", "0x2222222222222222222222222222222222222222", "REVIEW");
    assert.throws(() => db.exec(reviewGuard), /UNIQUE constraint failed/);
    const indexes = db.prepare("SELECT name FROM sqlite_master WHERE type = 'index'").all().map(row => row.name);
    assert.ok(indexes.includes("idx_one_active_testnet_payout"),
      "legacy lock remains intact if REVIEW conflicts with an active payout");
    assert.ok(!indexes.includes("idx_one_unresolved_testnet_payout"));
  } finally {
    db.close();
  }
});

test("migration 0002 releases the lock only after REVIEW is reconciled to a terminal state", () => {
  const { db, insert } = makeDb();
  try {
    db.exec(reviewGuard);
    insert.run("REVIEW-REQUEST-0001", "0x1111111111111111111111111111111111111111", "REVIEW");
    db.prepare("UPDATE testnet_payout_requests SET status = 'CONFIRMED' WHERE request_id = ? AND status = 'REVIEW'")
      .run("REVIEW-REQUEST-0001");
    insert.run("NEW-REQUEST-0000001", "0x2222222222222222222222222222222222222222", "PREPARING");
    const indexes = db.prepare("SELECT name FROM sqlite_master WHERE type = 'index'").all().map(row => row.name);
    assert.ok(indexes.includes("idx_one_unresolved_testnet_payout"));
    assert.ok(!indexes.includes("idx_one_active_testnet_payout"));
    assert.equal(db.prepare("SELECT COUNT(*) AS count FROM testnet_payout_requests WHERE status IN ('PREPARING','SIGNED','SUBMITTED','REVIEW')").get().count, 1);
  } finally {
    db.close();
  }
});


test("migration 0002 refuses to trust a pre-existing index with the target name", () => {
  const { db } = makeDb();
  try {
    db.exec("CREATE INDEX idx_one_unresolved_testnet_payout ON testnet_payout_requests(status) WHERE status = 'CONFIRMED'");
    assert.throws(() => db.exec(reviewGuard), /already exists/);
    const indexes = db.prepare("SELECT name, sql FROM sqlite_master WHERE type = 'index'").all();
    const oldIndex = indexes.find(row => row.name === "idx_one_active_testnet_payout");
    const collision = indexes.find(row => row.name === "idx_one_unresolved_testnet_payout");
    assert.ok(oldIndex, "legacy payout lock remains intact");
    assert.match(collision.sql, /WHERE status = 'CONFIRMED'/,
      "the migration must not silently accept an index with the wrong predicate");
  } finally {
    db.close();
  }
});
