import test from "node:test";
import assert from "node:assert/strict";
import { parseAmountWithinLimit, validPayoutRequestId } from "../src/testnet/validation.js";

test("request IDs require 12-100 safe ASCII characters", () => {
  assert.equal(validPayoutRequestId("test-payout-0001"), true);
  assert.equal(validPayoutRequestId("short"), false);
  assert.equal(validPayoutRequestId("invalid id with spaces"), false);
  assert.equal(validPayoutRequestId("x".repeat(101)), false);
  assert.equal(validPayoutRequestId("../request-0001"), false);
  assert.equal(validPayoutRequestId("unicode-ñ-request"), false);
  assert.equal(validPayoutRequestId("x".repeat(12)), true);
  assert.equal(validPayoutRequestId("x".repeat(100)), true);
  assert.equal(validPayoutRequestId(null), false);
  assert.equal(validPayoutRequestId(123456789012), false);
});

test("amount parser preserves exact 18-decimal token units", () => {
  assert.equal(parseAmountWithinLimit("1.250000000000000001", 18, "100"),
    1250000000000000001n);
});

test("amount parser preserves exact 6-decimal token units", () => {
  assert.equal(parseAmountWithinLimit("0.000001", 6, "100"), 1n);
});

test("amount parser accepts exact cap and rejects amounts above it", () => {
  assert.equal(parseAmountWithinLimit("100", 18, "100"), 100000000000000000000n);
  assert.throws(() => parseAmountWithinLimit("100.000000000000000001", 18, "100"),
    { message: "payout_amount_exceeds_testnet_limit" });
});

test("amount parser rejects zero and excess decimal precision", () => {
  assert.throws(() => parseAmountWithinLimit("0", 18, "100"),
    { message: "payout_amount_must_be_positive" });
  assert.throws(() => parseAmountWithinLimit("1.0000000000000000001", 18, "100"),
    { message: "invalid_payout_amount_precision_or_limit" });
});

test("amount parser rejects signs, exponent notation, leading zeroes and malformed values", () => {
  for (const value of ["-1", "+1", "1e2", "01", ".5", "1.", " 1", "NaN"]) {
    assert.throws(() => parseAmountWithinLimit(value, 18, "100"),
      { message: "invalid_payout_request" });
  }
});

test("amount parser rejects invalid token decimals and malformed payout caps", () => {
  for (const decimals of [-1, 1.5, 19, Number.NaN]) {
    assert.throws(() => parseAmountWithinLimit("1", decimals, "100"),
      { message: "invalid_payout_amount_precision_or_limit" });
  }
  for (const maximum of ["0", "-1", "+1", "1e2", "01", ".5", "1.", " 100", "not-a-number"]) {
    assert.throws(() => parseAmountWithinLimit("1", 18, maximum),
      { message: "invalid_payout_amount_precision_or_limit" });
  }
  assert.throws(() => parseAmountWithinLimit("1", 18, "0.0000000000000000001"),
    { message: "invalid_payout_amount_precision_or_limit" });
});
