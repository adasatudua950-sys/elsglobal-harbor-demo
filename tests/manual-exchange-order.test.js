import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const source = readFileSync(new URL("../stablecoin-swap-orders.js", import.meta.url), "utf8");
const start = source.indexOf("async function processManualExchangeOrder()");
assert.notEqual(start, -1, "manual exchange handler must exist");
const handler = source.slice(start);
assert.match(handler, /\n}\s*$/, "manual exchange handler must be closed");
const appSource = readFileSync(new URL("../app.js", import.meta.url), "utf8");

test("Swap submits the order to Sheets without waiting for chain verification", () => {
  const sendIndex = handler.indexOf("await sendOrderToGoogleSheets(payload)");
  assert.notEqual(sendIndex, -1);
  assert.doesNotMatch(handler, /verifyTransactionHashUnified\(txHash, true\)/);
  assert.doesNotMatch(handler, /PENDING_AUTO_VERIFICATION|actualSentMecStatus/);
  assert.match(handler, /txHash,/);
  assert.ok(sendIndex > handler.indexOf("const payload ="));
});

test("Swap retains existing stablecoin margin calculations and payout fields", () => {
  assert.match(handler, /rawMec \* \(1 \+ FIXED_STABLECOIN_MARGIN_RATE\)/);
  assert.match(handler, /rawBuyMec \* mecUsd \/ \(1 - FIXED_STABLECOIN_MARGIN_RATE\)/);
  assert.match(handler, /payoutMode:/);
  assert.match(handler, /swapDirection:/);
  assert.match(handler, /feeRatePercent: "4%"/);
  assert.match(handler, /feeAsset: isBuy \? selectedStablecoinAsset : "MEC"/);
  assert.match(handler, /feeAmount: isBuy \?/);
});

test("receipt uses the earlier concise on-screen presentation", () => {
  assert.doesNotMatch(appSource, /Actual MEC received \(on-chain\)/);
  assert.doesNotMatch(appSource, /Waiting for automatic Tx Hash verification/);
  assert.match(appSource, /const actualSentRowHtml = data\.actualSentMec/);
});


test("Swap payload includes PPOB-compatible production Sheet aliases for both directions", () => {
  assert.match(handler, /produk: productName/);
  assert.match(handler, /nominalMec: isBuy \? rawBuyMec\.toFixed\(4\) : payAmountText/);
  assert.match(handler, /metodePembayaran: methodLabel/);
  assert.match(handler, /paymentMethod: methodLabel/);
  assert.match(handler, /payAsset,/);
  assert.match(handler, /swapDirection: directionLabel/);
  assert.match(handler, /swapMecQty: isBuy \? rawBuyMec\.toFixed\(4\) : rawMec\.toFixed\(4\)/);
  assert.match(handler, /feeRatePercent: "4%"/);
});
