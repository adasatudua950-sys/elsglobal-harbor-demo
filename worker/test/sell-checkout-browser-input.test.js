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

test("checkout response rejects disabled gateway and gives a safe bilingual message", () => {
  const result = input.classifyPublicSellOrderResponse(503, { error: "sell_order_creation_disabled" }, "id");
  assert.equal(result.kind, "error");
  assert.match(result.message, /Jangan kirim MEC/);
  const english = input.classifyPublicSellOrderResponse(503, { error: "sell_order_creation_disabled" }, "en");
  assert.match(english.message, /Do not send MEC/);
});

test("checkout response fails closed for malformed success payloads", () => {
  for (const response of [
    {},
    { created: true, order: { orderId: "ORD-123" }, payoutEnabled: false },
    { created: true, order: { orderId: "MEC-12345678-1234-4234-a234-123456789abc" }, payoutEnabled: true },
    { created: true, order: { orderId: "MEC-12345678-1234-4234-a234-123456789abc" } }
  ]) {
    const result = input.classifyPublicSellOrderResponse(201, response, "id");
    assert.equal(result.kind, "error");
    assert.equal(result.depositAddress, undefined);
  }
});

test("valid order without explicit deposit readiness never exposes a deposit address", () => {
  const result = input.classifyPublicSellOrderResponse(201, {
    created: true,
    order: { orderId: "MEC-12345678-1234-4234-a234-123456789abc" },
    verificationEnabled: false,
    depositAddress: "me1mustnotshow",
    payoutEnabled: false
  }, "id");
  assert.equal(result.kind, "deposit_blocked");
  assert.equal(result.orderId, "MEC-12345678-1234-4234-a234-123456789abc");
  assert.equal(result.depositAddress, null);
  assert.match(result.message, /Jangan kirim MEC/);
});

test("idempotent replay is accepted only with a valid order ID and payout disabled", () => {
  const result = input.classifyPublicSellOrderResponse(200, {
    created: false,
    idempotentReplay: true,
    order: { orderId: "MEC-12345678-1234-4234-a234-123456789abc" },
    verificationEnabled: true,
    depositAddress: "me1verifiedaddress",
    payoutEnabled: false
  }, "en");
  assert.equal(result.kind, "ready");
  assert.equal(result.depositAddress, "me1verifiedaddress");
});

test("checkout response rejects UUIDs that the read-only status endpoint would reject", () => {
  for (const orderId of [
    "MEC-12345678-1234-0234-a234-123456789abc",
    "MEC-12345678-1234-4234-1234-123456789abc",
    "MEC-12345678-1234-9234-b234-123456789abc"
  ]) {
    const result = input.classifyPublicSellOrderResponse(201, {
      created: true,
      order: { orderId },
      payoutEnabled: false
    }, "id");
    assert.equal(result.kind, "error");
    assert.equal(result.error, "invalid_checkout_response");
  }
});

test("unknown gateway errors use a safe no-deposit fallback", () => {
  const result = input.classifyPublicSellOrderResponse(503, { error: "internal_details_must_not_be_shown" }, "en");
  assert.equal(result.error, "internal_details_must_not_be_shown");
  assert.match(result.message, /Do not send MEC/);
  assert.doesNotMatch(result.message, /internal_details/);
});


const html = await readFile(new URL("../../index.html", import.meta.url), "utf8");
const checkoutStart = html.indexOf('<section id="mecOrderFirstCheckout"');
const checkoutEnd = html.indexOf("</section>", checkoutStart);
const checkoutMarkup = checkoutStart >= 0 && checkoutEnd >= 0
  ? html.slice(checkoutStart, checkoutEnd + "</section>".length)
  : "";

test("new order-first checkout preview stays disabled and cannot submit transactions", () => {
  assert.notEqual(checkoutMarkup, "");
  assert.match(checkoutMarkup, /<fieldset id="mecOrderFirstCheckoutFields" disabled/);
  assert.match(checkoutMarkup, /<button id="mecOrderFirstCreateButton"[^>]*disabled/);
  assert.match(checkoutMarkup, /id="mecOrderFirstAmount"/);
  assert.match(checkoutMarkup, /id="mecOrderFirstRecipient"/);
  assert.match(checkoutMarkup, /id="mecOrderFirstSender"/);
  assert.doesNotMatch(checkoutMarkup, /<form\\b|onsubmit\\s*=|fetch\\s*\\(/i);
});

test("new order-first checkout preview keeps bilingual safety instructions", () => {
  assert.match(checkoutMarkup, /data-id="Jangan kirim MEC[^"]*"/);
  assert.match(checkoutMarkup, /data-en="Do not send MEC[^"]*"/);
  assert.match(checkoutMarkup, /data-id="Belum tersedia"/);
  assert.match(checkoutMarkup, /data-en="Not available yet"/);
});
