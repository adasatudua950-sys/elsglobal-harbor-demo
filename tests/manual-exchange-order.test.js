import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const source = readFileSync(new URL("../stablecoin-swap-orders.js", import.meta.url), "utf8");
const start = source.indexOf("async function processManualExchangeOrder()");
assert.notEqual(start, -1, "manual exchange handler must exist");
const handler = source.slice(start);
assert.match(handler, /\n}\s*$/, "manual exchange handler must be closed");
const appSource = readFileSync(new URL("../app.js", import.meta.url), "utf8");

test("Swap saves and shows the customer report before forwarding to Sheets", () => {
  const saveIndex = handler.indexOf("saveOrderToHistory(orderRecord)");
  const receiptIndex = handler.indexOf("showReceipt(orderRecord)");
  const sendIndex = handler.indexOf("sendOrderToGoogleSheets(payload)");
  assert.notEqual(saveIndex, -1);
  assert.notEqual(receiptIndex, -1);
  assert.notEqual(sendIndex, -1);
  assert.ok(saveIndex < sendIndex, "local report must be saved before Sheets forwarding");
  assert.ok(receiptIndex < sendIndex, "customer receipt must be shown before Sheets forwarding");
  assert.doesNotMatch(handler, /await\s+sendOrderToGoogleSheets\(payload\)/);
  assert.match(handler, /updateOrderInHistory\(orderId, \{/);
  assert.doesNotMatch(handler, /verifyTransactionHashUnified\(txHash, true\)/);
  assert.doesNotMatch(handler, /PENDING_AUTO_VERIFICATION|actualSentMecStatus/);
  assert.match(handler, /txHash,/);
});

test("PPOB keeps an 8% buffer while MEC USDT/USDC keeps its 4% margin", () => {
  assert.match(appSource, /const FIXED_BUFFER_RATE = 0\.08/);
  assert.match(appSource, /const FIXED_STABLECOIN_MARGIN_RATE = 0\.04/);
  assert.match(handler, /feeRatePercent: "4%"/);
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
