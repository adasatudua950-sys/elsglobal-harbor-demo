import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import vm from "node:vm";

const source = await readFile(new URL("../../sell-checkout-input.js", import.meta.url), "utf8");
const sandbox = { Uint8Array, BigInt };
sandbox.window = sandbox;
sandbox.crypto = {
  getRandomValues(bytes) {
    bytes.forEach((_, index) => { bytes[index] = index; });
    return bytes;
  }
};
vm.runInNewContext(source, sandbox);
const input = sandbox.ElsGlobalSellCheckoutInput;

const validFields = {
  requestedMec: "1.04",
  payoutRecipientAddress: "0x29A6463B7B5c2865568714Efa0aB394CcE49C3F4",
  expectedMeSenderAddress: "me1pncwwke2r0lzavqknj7l85duv2kvxwj4e0dyjt"
};

test("browser helper converts decimal strings exactly to 8-decimal base units", () => {
  assert.equal(input.parseMecAmountToBaseUnits("1"), "100000000");
  assert.equal(input.parseMecAmountToBaseUnits("1.04"), "104000000");
  assert.equal(input.parseMecAmountToBaseUnits("0.10000001"), "10000001");
  assert.equal(input.parseMecAmountToBaseUnits("12.34005678"), "1234005678");
});

test("browser helper rejects non-string, invalid, over-precision and below-minimum amounts", () => {
  for (const value of [1, 0.1, "0", "-1", "1e2", "1.000000001", "01", "1.", "0.09999999", ""]) {
    assert.throws(() => input.parseMecAmountToBaseUnits(value));
  }
});

test("browser helper rejects uint256 overflow", () => {
  assert.throws(() => input.parseMecAmountToBaseUnits("1" + "0".repeat(80)), /256-bit/);
});

test("browser helper validates checkout fields and returns a frozen API-ready payload", () => {
  const result = input.validateSellCheckoutFields(validFields);
  assert.equal(result.requestedMecBaseUnits, "104000000");
  assert.equal(result.payoutRecipientAddress, validFields.payoutRecipientAddress);
  assert.equal(result.expectedMeSenderAddress, validFields.expectedMeSenderAddress);
  assert.equal(Object.isFrozen(result), true);
});

test("browser helper rejects malformed payout and ME sender addresses", () => {
  assert.throws(() => input.validateSellCheckoutFields({ ...validFields, payoutRecipientAddress: "0x1234" }), /BSC BEP-20/);
  assert.throws(() => input.validateSellCheckoutFields({ ...validFields, expectedMeSenderAddress: "me1invalid" }), /Bech32/);
});

test("browser helper generates a 32-character cryptographically sourced idempotency key", () => {
  const key = input.createIdempotencyKey(sandbox.crypto);
  assert.equal(key, "000102030405060708090a0b0c0d0e0f");
  assert.match(key, /^[A-Fa-f0-9]{32}$/);
});

test("browser helper refuses to generate a key without secure randomness", () => {
  assert.throws(() => input.createIdempotencyKey({}), /Secure random/);
});

test("public sell payload contains only the five documented gateway fields", () => {
  const payload = input.buildPublicSellOrderPayload(validFields, "retry-key-1234", "T".repeat(20));
  assert.deepEqual(Object.keys(payload), [
    "idempotencyKey",
    "requestedMecBaseUnits",
    "payoutRecipientAddress",
    "expectedMeSenderAddress",
    "turnstileToken"
  ]);
  assert.equal(payload.requestedMecBaseUnits, "104000000");
  assert.equal(Object.isFrozen(payload), true);
});

test("public sell payload rejects invalid idempotency keys and Turnstile tokens", () => {
  assert.throws(() => input.buildPublicSellOrderPayload(validFields, "short", "T".repeat(20)), /idempotencyKey/);
  assert.throws(() => input.buildPublicSellOrderPayload(validFields, "retry-key-1234", "short"), /turnstileToken/);
});

test("deposit instructions remain blocked unless verification is true and address is present", () => {
  for (const response of [
    null,
    {},
    { verificationEnabled: false, depositAddress: "me1example" },
    { verificationEnabled: true, depositAddress: "" },
    { verificationEnabled: true, depositAddress: null }
  ]) {
    const state = input.getDepositInstructionState(response);
    assert.equal(state.ready, false);
    assert.equal(state.depositAddress, null);
  }
});

test("deposit instructions are eligible only for an explicitly verified response with an address", () => {
  const state = input.getDepositInstructionState({ verificationEnabled: true, depositAddress: "  me1validdeposit  " });
  assert.equal(state.ready, true);
  assert.equal(state.depositAddress, "me1validdeposit");
});
