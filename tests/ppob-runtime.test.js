const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");

const source = fs.readFileSync("ppob-runtime.js", "utf8");
const appSource = fs.readFileSync("shared-app-runtime.js", "utf8");
const greetingFunction = appSource.match(/function updateTimeGreeting\(\) \{[\s\S]*?^\}/m)?.[0];
const sandbox = {};
vm.runInNewContext(source, sandbox);
if (greetingFunction) vm.runInNewContext(greetingFunction, sandbox);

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

test("Shared greeting safely does nothing when its homepage elements are absent", () => {
  sandbox.document = {
    querySelector: () => null,
    getElementById: () => null
  };
  assert.doesNotThrow(() => sandbox.updateTimeGreeting());
});

test("catalog URL cleanup removes only catalog parameters and preserves unrelated parameters", () => {
  let replacedUrl = "";
  sandbox.URLSearchParams = URLSearchParams;
  sandbox.document = { title: "ElsGlobal" };
  sandbox.window = {
    location: {
      search: "?id_produk=wallet-1&produk=GoPay&harga=50000&tujuan=08123456789&view=services&webhook=https%3A%2F%2Fexample.com%2Fhook",
      protocol: "https:",
      host: "elsglobal.my.id",
      pathname: "/index.html"
    },
    history: {
      replaceState: (_state, _title, url) => { replacedUrl = url; }
    }
  };

  sandbox.cleanUrlQueryParams();

  assert.equal(
    replacedUrl,
    "https://elsglobal.my.id/index.html?view=services&webhook=https%3A%2F%2Fexample.com%2Fhook"
  );
});

test("catalog URL cleanup leaves the URL untouched when there is no query string", () => {
  let replaceCalled = false;
  sandbox.window = {
    location: { search: "", protocol: "https:", host: "elsglobal.my.id", pathname: "/index.html" },
    history: { replaceState: () => { replaceCalled = true; } }
  };

  sandbox.cleanUrlQueryParams();

  assert.equal(replaceCalled, false);
});
