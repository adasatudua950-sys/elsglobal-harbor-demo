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

test("homepage incoming baseline seeds Mainnet only", () => {
  const seedStart = normalizedSource.indexOf("async function seedExistingIncomingHashes()");
  const seedEnd = normalizedSource.indexOf("\n}\n", seedStart);
  assert.notEqual(seedStart, -1, "incoming baseline function must exist");
  assert.notEqual(seedEnd, -1, "incoming baseline function must be closed");
  const seedHandler = normalizedSource.slice(seedStart, seedEnd);

  assert.ok(seedHandler.includes("fetchRecentTransfersUnified(true, 20)"));
  assert.ok(!seedHandler.includes("fetchRecentTransfersUnified(false, 20)"));
  assert.ok(seedHandler.includes("isBaselineSeededByNet.mainnet = true"));
  assert.ok(seedHandler.includes("isMainnetBaselineSeeded = true"));
  assert.ok(!seedHandler.includes("isBaselineSeededByNet.testnet = true"));
  assert.ok(
    normalizedSource.includes("\nseedExistingIncomingHashes();\n"),
    "homepage startup must initialize the Mainnet watcher baseline"
  );
});
