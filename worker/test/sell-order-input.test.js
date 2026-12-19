import test from "node:test";
import assert from "node:assert/strict";
import {
  parseMecAmountToBaseUnits,
  validateSellMecOrderInput
} from "../src/sell-order-input.js";

const validInput = {
  requestedMec: "1.04",
  payoutRecipientAddress: "0x29A6463B7B5c2865568714Efa0aB394CcE49C3F4",
  expectedMeSenderAddress: "me1pncwwke2r0lzavqknj7l85duv2kvxwj4e0dyjt",
  idempotencyKey: "sell-mec-order-0001",
  turnstileToken: "test-token-not-for-production"
};

test("converts MEC decimal strings to exact 8-decimal base units", () => {
  assert.equal(parseMecAmountToBaseUnits("1"), "100000000");
  assert.equal(parseMecAmountToBaseUnits("1.04"), "104000000");
  assert.equal(parseMecAmountToBaseUnits("0.00000001"), "1");
  assert.equal(parseMecAmountToBaseUnits("12.34005678"), "1234005678");
});

test("requires the MEC amount to remain a decimal string (no prior floating-point conversion)", () => {
  for (const value of [1, 0.1, 1.04, 1.00000001]) {
    assert.throws(() => parseMecAmountToBaseUnits(value), /decimal string/);
  }
});

test("rejects zero, negative, exponent, excess precision and malformed MEC amounts", () => {
  for (const value of ["-1", "+1", "1e2", "1.000000001", "01", "1.", ""]) {
    assert.throws(() => parseMecAmountToBaseUnits(value), { name: "TypeError" }, value);
  }
  assert.throws(() => parseMecAmountToBaseUnits("0"), /greater than zero/);
  assert.throws(() => parseMecAmountToBaseUnits("0.00000000"), /greater than zero/);
});

test("rejects MEC amounts outside uint256", () => {
  assert.throws(
    () => parseMecAmountToBaseUnits("1" + "0".repeat(80)),
    /256-bit range/
  );
});

test("validates and normalizes all required sell-order fields without network access", () => {
  const result = validateSellMecOrderInput(validInput);
  assert.equal(result.requestedMecBaseUnits, "104000000");
  assert.equal(result.payoutRecipientAddress, validInput.payoutRecipientAddress);
  assert.equal(result.expectedMeSenderAddress, validInput.expectedMeSenderAddress);
  assert.equal(result.idempotencyKey, validInput.idempotencyKey);
  assert.equal(result.turnstileToken, validInput.turnstileToken);
  assert.equal(Object.isFrozen(result), true);
});

test("enforces the backend minimum of 0.1 MEC for sell orders", () => {
  assert.equal(validateSellMecOrderInput({ ...validInput, requestedMec: "0.1" }).requestedMecBaseUnits, "10000000");
  assert.throws(() => validateSellMecOrderInput({ ...validInput, requestedMec: "0.09999999" }), /at least 0.1 MEC/);
});

test("rejects malformed BSC payout addresses", () => {
  for (const payoutRecipientAddress of ["", "0x1234", "29A6463B7B5c2865568714Efa0aB394CcE49C3F4", "0x" + "g".repeat(40)]) {
    assert.throws(
      () => validateSellMecOrderInput({ ...validInput, payoutRecipientAddress }),
      /valid BSC BEP-20 address/
    );
  }
});

test("rejects invalid ME sender addresses including invalid checksum", () => {
  for (const expectedMeSenderAddress of ["", "me1invalid", validInput.expectedMeSenderAddress.slice(0, -1) + "q"]) {
    assert.throws(
      () => validateSellMecOrderInput({ ...validInput, expectedMeSenderAddress }),
      /valid ME Network Bech32 address/
    );
  }
});

test("matches the backend's 12 to 128 character idempotency-key bounds", () => {
  assert.equal(
    validateSellMecOrderInput({ ...validInput, idempotencyKey: "x".repeat(12) }).idempotencyKey,
    "x".repeat(12)
  );
  for (const idempotencyKey of ["", "x".repeat(11), "has spaces in it", "x".repeat(129)]) {
    assert.throws(
      () => validateSellMecOrderInput({ ...validInput, idempotencyKey }),
      /idempotencyKey/
    );
  }
});

test("requires a Turnstile token within the backend's 10 to 2048 character bounds", () => {
  for (const turnstileToken of ["", " ".repeat(3), "x".repeat(9), "x".repeat(2049)]) {
    assert.throws(
      () => validateSellMecOrderInput({ ...validInput, turnstileToken }),
      /turnstileToken/
    );
  }
  assert.equal(
    validateSellMecOrderInput({ ...validInput, turnstileToken: "x".repeat(10) }).turnstileToken.length,
    10
  );
});
