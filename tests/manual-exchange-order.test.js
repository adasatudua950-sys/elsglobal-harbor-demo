import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const source = readFileSync(new URL("../app.js", import.meta.url), "utf8");
const normalizedSource = source.replace(/\r\n/g, "\n");
const start = normalizedSource.indexOf("async function processManualExchangeOrder()");
const end = normalizedSource.indexOf("\n}\n", start);
assert.notEqual(start, -1, "manual exchange handler must exist");
assert.notEqual(end, -1, "manual exchange handler must be closed");
const handler = normalizedSource.slice(start, end);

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
