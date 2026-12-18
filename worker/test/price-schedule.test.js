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

test("bounds missed daily increments to 50 rows per D1 batch without skipping", () => {
  const result = calculateDailyPriceRollForward({
    price_cents: 1007,
    next_change_at: "2026-01-01T00:00:00.000Z"
  }, "2026-03-01T00:00:00.000Z");
  assert.equal(result.increments.length, 50);
  assert.equal(result.priceCents, 1057);
  assert.equal(result.nextChangeAt, "2026-02-20T00:00:00.000Z");
  assert.equal(result.catchUpPending, true);
  assert.equal(result.remainingSteps, 10);
});

test("bounded catch-up can be repeated until every missed UTC increment is applied", () => {
  let state = { price_cents: 1000, next_change_at: "2026-01-01T00:00:00.000Z" };
  let totalIncrements = 0;
  for (let batch = 0; batch < 5; batch++) {
    const result = calculateDailyPriceRollForward(state, "2026-03-01T00:00:00.000Z");
    totalIncrements += result.increments.length;
    state = { price_cents: result.priceCents, next_change_at: result.nextChangeAt };
    if (!result.catchUpPending) break;
  }
  assert.equal(totalIncrements, 60);
  assert.equal(state.price_cents, 1060);
  assert.equal(state.next_change_at, "2026-03-02T00:00:00.000Z");
});
