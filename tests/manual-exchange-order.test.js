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


const appSource = readFileSync(new URL("../app.js", import.meta.url), "utf8");

test("MEC sell resolves actual received amount from the submitted Tx Hash", () => {
  assert.match(handler, /verifyTransactionHashUnified\(txHash, true\)/);
  assert.match(handler, /actualSentMec = String\(chainVerification\.amountMec\)/);
  assert.match(handler, /actualSentMecStatus = "AUTO_VERIFIED_ON_CHAIN"/);
  assert.match(handler, /actualSentMec,\s*actualSentMecStatus,/);
  assert.match(handler, /PENDING_AUTO_VERIFICATION/);
  assert.doesNotMatch(handler, /actualSentMec:\s*rawMec|actualSentMec:\s*receiveAmount/);
});

test("manual MEC sell receipt does not duplicate the fee breakdown", () => {
  assert.doesNotMatch(handler, /requestedMec:|mecFeeAmount:|expectedMecPayment:|feeRatePercent:|feeAmount:/);
  assert.doesNotMatch(appSource, /actualSentMecStatus\s*\|\|\s*""\)\.trim\(\)\.toUpperCase\(\) === "MANUALLY_VERIFIED"/);
  assert.match(appSource, /row\.mecDikirim, row\.mec_dikirim/);
  assert.match(appSource, /Waiting for automatic Tx Hash verification/);
  assert.doesNotMatch(appSource, /Awaiting manual verification|Menunggu pemeriksaan manual/);
  assert.match(appSource, /Actual MEC received \(on-chain\)/);
});
