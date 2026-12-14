import test from "node:test";
import assert from "node:assert/strict";
import {
  buildPublicTestnetQuote,
  getTestnetMecPriceCents,
  parseRequestedMec
} from "../src/testnet/public-quote.js";

test("uses the same UTC daily price schedule as the ElsGlobal app", () => {
  assert.equal(getTestnetMecPriceCents(new Date("2026-11-30T00:00:00.000Z")), 998);
  assert.equal(getTestnetMecPriceCents(new Date("2026-12-14T23:59:59.000Z")), 1012);
  assert.equal(getTestnetMecPriceCents(new Date("2026-12-15T00:00:00.000Z")), 1013);
  assert.equal(getTestnetMecPriceCents(new Date("2026-11-29T12:00:00.000Z")), 998);
});

test("parses MEC decimal input to 6-decimal base units without floating point", () => {
  assert.equal(parseRequestedMec("1"), "1000000");
  assert.equal(parseRequestedMec("1.000001"), "1000001");
  assert.equal(parseRequestedMec("0.000001"), "1");
  assert.throws(() => parseRequestedMec("1.0000001"), /requested_mec_amount_invalid/);
  assert.throws(() => parseRequestedMec("0"), /requested_mec_amount_out_of_range/);
});

test("locks 1 MEC + 4% fee as 1.04 MEC sent and 10.12 USDT paid", () => {
  const quote = buildPublicTestnetQuote({
    requestedMec: "1",
    now: new Date("2026-12-14T13:40:44.000Z")
  });
  assert.equal(quote.requestedMec, "1");
  assert.equal(quote.feeMec, "0.04");
  assert.equal(quote.totalMecToSend, "1.04");
  assert.equal(quote.lockedRate, "10.12");
  assert.equal(quote.usdtPayout, "10.12");
  assert.equal(quote.feeRatePercent, "4%");
});

test("rejects quotes above the Testnet payout cap", () => {
  assert.throws(() => buildPublicTestnetQuote({
    requestedMec: "10",
    now: new Date("2026-12-14T13:40:44.000Z")
  }), /testnet_usdt_payout_exceeds_cap/);
});
