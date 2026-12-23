import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const source = readFileSync(new URL("../stablecoin-swap-orders.js", import.meta.url), "utf8");
const start = source.indexOf("async function processManualExchangeOrder()");
assert.notEqual(start, -1, "manual exchange handler must exist");
const handler = source.slice(start);
assert.match(handler, /\n}\s*$/, "manual exchange handler must be closed");

test("manual exchange declares the payment hash before deriving sender details", () => {
  const txHashDeclaration = handler.indexOf("const txHash =");
  const senderAddressDeclaration = handler.indexOf("const senderAddress =");
  assert.notEqual(txHashDeclaration, -1);
  assert.notEqual(senderAddressDeclaration, -1);
  assert.ok(
    txHashDeclaration < senderAddressDeclaration,
    "txHash must be initialized before senderAddress reads it"
  );
});
