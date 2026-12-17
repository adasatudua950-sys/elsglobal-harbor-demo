import test from "node:test";
import assert from "node:assert/strict";
import {
  calculateDailyPriceRollForward,
  calculateManualPriceChange,
  formatUsdCents,
  parseUsdCents
} from "../src/price-schedule.js";

test("keeps $10.07 until the UTC boundary", () => {
  const result = calculateDailyPriceRollForward({
    price_cents: 1007,
    next_change_at: "2026-12-10T00:00:00.000Z"
  }, "2026-12-09T23:59:59.999Z");
  assert.equal(result.changed, false);
  assert.equal(result.priceCents, 1007);
  assert.equal(result.nextChangeAt, "2026-12-10T00:00:00.000Z");
});

test("raises price by exactly one cent at 00:00 UTC", () => {
  const result = calculateDailyPriceRollForward({
    price_cents: 1007,
    next_change_at: "2026-12-10T00:00:00.000Z"
  }, "2026-12-10T00:00:00.000Z");
  assert.equal(result.priceCents, 1008);
  assert.equal(result.nextChangeAt, "2026-12-11T00:00:00.000Z");
  assert.deepEqual(result.increments, [{
    priceCents: 1008,
    changeType: "DAILY_INCREMENT",
    effectiveAt: "2026-12-10T00:00:00.000Z"
  }]);
});

test("catches up every missed UTC daily increment without skipping", () => {
  const result = calculateDailyPriceRollForward({
    price_cents: 1007,
    next_change_at: "2026-12-10T00:00:00.000Z"
  }, "2026-12-12T08:00:00.000Z");
  assert.equal(result.priceCents, 1010);
  assert.equal(result.increments.length, 3);
  assert.equal(result.nextChangeAt, "2026-12-13T00:00:00.000Z");
});

test("bounds each daily catch-up plan to 50 history inserts and leaves remaining days due", () => {
  const result = calculateDailyPriceRollForward({
    price_cents: 1000,
    next_change_at: "2025-01-01T00:00:00.000Z"
  }, "2026-12-13T00:00:00.000Z");
  assert.equal(result.increments.length, 50);
  assert.equal(result.priceCents, 1050);
  assert.equal(result.nextChangeAt, "2025-02-20T00:00:00.000Z");
  assert.ok(new Date(result.nextChangeAt).getTime() <= Date.parse("2026-12-13T00:00:00.000Z"));
});

test("manual price correction takes effect now and resumes at next UTC midnight", () => {
  const result = calculateManualPriceChange(1205, "2026-12-10T15:30:00.000Z");
  assert.equal(result.priceCents, 1205);
  assert.equal(result.nextChangeAt, "2026-12-11T00:00:00.000Z");
  assert.equal(result.history.changeType, "MANUAL");
});

test("formats cents without floating point", () => {
  assert.equal(formatUsdCents(1007), "$10.07");
  assert.equal(formatUsdCents(1008), "$10.08");
});

test("rejects invalid price values", () => {
  assert.throws(() => formatUsdCents(0), /positive safe integer/);
});

test("parses exact two-decimal USD prices into integer cents", () => {
  assert.equal(parseUsdCents("10.07"), 1007);
  assert.equal(parseUsdCents("10.08"), 1008);
  assert.equal(parseUsdCents("0.01"), 1);
});

test("rejects malformed or non-string admin price values", () => {
  for (const value of ["10", "10.7", "10.070", "010.07", "-1.00", "1e1", 10.07, null]) {
    assert.throws(() => parseUsdCents(value));
  }
});

test("getCurrentPrice commits bounded catch-up chunks and resumes without serving stale price", async () => {
  const { getCurrentPrice } = await import("../src/price-schedule.js");
  const state = {
    id: 1,
    price_cents: 1000,
    next_change_at: "2026-01-01T00:00:00.000Z",
    version: 0
  };
  const batches = [];
  const db = {
    prepare(sql) {
      return {
        sql,
        args: [],
        bind(...args) { this.args = args; return this; },
        async first() { return { ...state }; }
      };
    },
    async batch(statements) {
      batches.push(statements.length);
      const update = statements[0];
      const [price, nextChange, version, updatedAt, expectedVersion] = update.args;
      if (state.version !== expectedVersion) {
        return [{ meta: { changes: 0 } }, ...statements.slice(1).map(() => ({ meta: { changes: 0 } }))];
      }
      state.price_cents = price;
      state.next_change_at = nextChange;
      state.version = version;
      state.updated_at = updatedAt;
      return statements.map((_, index) => ({ meta: { changes: index === 0 ? 1 : 1 } }));
    }
  };

  const now = "2026-10-27T00:00:00.000Z";
  await assert.rejects(
    getCurrentPrice(db, now),
    { message: "MEC_USDT_PRICE_CATCH_UP_INCOMPLETE" }
  );
  assert.equal(batches.length, 5);
  assert.deepEqual(batches, [51, 51, 51, 51, 51]);
  assert.equal(state.version, 250);
  assert.equal(state.price_cents, 1250);
  assert.equal(state.next_change_at, "2026-09-08T00:00:00.000Z");

  const quote = await getCurrentPrice(db, now);
  assert.equal(batches.length, 6);
  assert.equal(batches[5], 51);
  assert.equal(state.version, 300);
  assert.equal(quote.priceCents, 1300);
  assert.equal(quote.priceUsd, "$13.00");
  assert.equal(quote.nextChangeAt, "2026-10-28T00:00:00.000Z");
});
