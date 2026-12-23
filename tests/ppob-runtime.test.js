const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");

const source = fs.readFileSync("ppob-runtime.js", "utf8");
const sandbox = {};
vm.runInNewContext(source, sandbox);

test("recognizes supported e-wallet products", () => {
  for (const name of ["DANA", "GoPay", "OVO", "LinkAja", "ShopeePay", "E-Wallet"]) {
    assert.equal(sandbox.isEwalletProduct({ name }), true, name + " should be classified as e-wallet");
  }
});

test("does not classify mobile credit, data, or electricity products as e-wallet", () => {
  for (const name of ["Pulsa DANA", "Paket Data", "Kuota", "Token Listrik", "PLN", "PPOB"]) {
    assert.equal(sandbox.isEwalletProduct({ name }), false, name + " should not be classified as e-wallet");
  }
});

test("uses an explicit product name before the catalog name", () => {
  assert.equal(sandbox.isEwalletProduct({ id: "wallet-001", name: "Produk Digital" }, "GoPay"), true);
  assert.equal(sandbox.isEwalletProduct({ id: "data-001", name: "GoPay" }, "GoPay"), false);
});

test("PPOB greeting safely does nothing when its homepage elements are absent", () => {
  sandbox.document = {
    querySelector: () => null,
    getElementById: () => null
  };
  assert.doesNotThrow(() => sandbox.updateTimeGreeting());
});
