const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const path = require("node:path");

const source = fs.readFileSync(path.join(__dirname, "..", "stablecoin-swap-domain.js"), "utf8");
const sandbox = { window: {} };
vm.runInNewContext(source, sandbox);
const domain = sandbox.window.StablecoinSwapDomain;

test("validates ME Network recipient addresses", () => {
  assert.equal(domain.isValidDestinationAddress("me1" + "a".repeat(30), "ME Network (MEC)"), true);
  assert.equal(domain.isValidDestinationAddress("mx1" + "a".repeat(30), "ME Network (MEC)"), false);
});

test("validates BEP-20 recipient addresses", () => {
  assert.equal(domain.isValidDestinationAddress("0x" + "a".repeat(40), "BEP-20 (BSC)"), true);
  assert.equal(domain.isValidDestinationAddress("0x" + "a".repeat(39), "BEP-20 (BSC)"), false);
});

test("validates Binance UID recipient values", () => {
  assert.equal(domain.isValidDestinationAddress("123456", "Binance UID (Internal Transfer)"), true);
  assert.equal(domain.isValidDestinationAddress("12345", "Binance UID (Internal Transfer)"), false);
  assert.equal(domain.isValidDestinationAddress("1234567890123", "Binance UID (Internal Transfer)"), false);
});

test("rejects empty values and unsupported networks", () => {
  assert.equal(domain.isValidDestinationAddress("", "ME Network (MEC)"), false);
  assert.equal(domain.isValidDestinationAddress("123456", "unknown"), false);
});

test("preserves the existing 4% payout calculation", () => {
  const result = domain.calculatePayout(1, 10.12, 0.04);
  assert.deepEqual(JSON.parse(JSON.stringify(result)), {
    swapMecQty: "1",
    networkFeeMec: "0.04",
    mecQty: "1.04",
    grossUsd: "10.1200",
    feeUsd: "0.4048",
    netStablecoin: "10.1200"
  });
});

test("normalizes invalid or negative MEC input to zero", () => {
  assert.equal(domain.calculatePayout(-2, 10, 0.04).swapMecQty, "0");
  assert.equal(domain.calculatePayout("not-a-number", 10, 0.04).mecQty, "0");
});
