import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const source = readFileSync(new URL("../stablecoin-swap-orders.js", import.meta.url), "utf8");
const start = source.indexOf("async function processManualExchangeOrder()");
assert.notEqual(start, -1, "manual exchange handler must exist");
const handler = source.slice(start);
assert.match(handler, /\n}\s*$/, "manual exchange handler must be closed");
const appSource = readFileSync(new URL("../shared-app-runtime.js", import.meta.url), "utf8");

test("SELL MEC verifies the Mainnet hash before submitting the order to Sheets", () => {
  const verifyIndex = handler.indexOf("verifiedMecTx = await verifyTransactionHashUnified(txHash, true)");
  const sendIndex = handler.indexOf("await sendOrderToGoogleSheets(payload)");
  assert.notEqual(verifyIndex, -1);
  assert.notEqual(sendIndex, -1);
  assert.ok(sendIndex > verifyIndex);
  assert.ok(handler.includes("if (!verifiedMecTx || !verifiedMecTx.ok || !verifiedMecTx.amountMec)"));
  assert.ok(handler.includes('String(verifiedMecTx?.amountMec || "")'));
  assert.match(handler, /txHash,/);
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

test("SELL MEC receipt always shows actual amount or a pending Mainnet verification state", () => {
  const coreSource = readFileSync(new URL("../stablecoin-swap-standalone-core.js", import.meta.url), "utf8");
  assert.match(coreSource, /const isManualMecSellOrder = data\.flowMode === "manual_exchange"/);
  assert.match(coreSource, /const actualSentRowHtml = isManualMecSellOrder/);
  assert.match(coreSource, /Awaiting Mainnet transaction verification/);
  assert.match(coreSource, /Menunggu verifikasi transaksi Mainnet/);
  assert.doesNotMatch(coreSource, /actualSentRowHtml = data\.actualSentMec \?[^;]*data\.tokenAmount/);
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

test("MEC umec amounts are normalized using the six-decimal ME Hub denomination", () => {
  const coreSource = readFileSync(new URL("../stablecoin-swap-standalone-core.js", import.meta.url), "utf8");
  assert.ok(appSource.includes("num = num / 1e6"));
  assert.ok(coreSource.includes("num = num / 1e6"));
  assert.ok(!appSource.includes("num = num / 1e8"));
  assert.ok(!coreSource.includes("num = num / 1e8"));
});

test("Mainnet MEC transaction lookup uses the verified ME Hub REST endpoint", () => {
  assert.ok(appSource.includes('const LOCKED_MAINNET_REST_URL = "https://hub-api.me-network.me";'));
  assert.ok(appSource.includes('rpcUrls: ["https://hub-rpc.me-network.me"]'));
  assert.ok(appSource.includes("async function querySingleTxUnified(rawHash, isMainnetCtx)"));
  assert.ok(appSource.includes("method: \"tx\""));
  assert.ok(appSource.includes("/tx?hash="));
  assert.ok(appSource.includes('method: "GET"'));
  assert.ok(appSource.includes("async function resolveActualSentMecForHash(rawHash, isMainnetCtx)"));
  assert.ok(appSource.includes("parseTransferFromTxPayload(txData.tx, txData.txResponse, ctx.targetAddresses)"));
});

test("SELL MEC order records only the actual amount returned by successful Mainnet verification", () => {
  assert.ok(handler.includes("verifiedMecTx = await verifyTransactionHashUnified(txHash, true)"));
  assert.ok(handler.includes('String(verifiedMecTx?.amountMec || "")'));
  assert.ok(handler.includes("actualMecAmount: actualSentMec"));
  assert.ok(handler.includes("sentMec: actualSentMec"));
  assert.ok(handler.includes('"MEC Dikirim (Aktual On-chain)": actualSentMec'));
  assert.ok(!handler.includes("await resolveActualSentMecForHash(txHash, true)"));
});
test("manual exchange status polling reads from the order endpoint and falls back to the shared endpoint", () => {
  assert.ok(appSource.includes('const MEC_SWAP_SHEETS_WEBHOOK_URL = "https://script.google.com/macros/s/'));
  assert.ok(appSource.includes('async function fetchOrderStatusFromSheets(orderId, flowMode = "")'));
  assert.ok(appSource.includes('resolvedMode === "manual_exchange"'));
  assert.ok(appSource.includes("[MEC_SWAP_SHEETS_WEBHOOK_URL, GOOGLE_SHEETS_WEBHOOK_URL]"));
  assert.ok(appSource.includes('fetchOrderStatusFromSheets(orderId, currentOrderContext?.orderId === orderId ? currentOrderContext.flowMode : "")'));
});

test("refresh resolves the existing SELL MEC order hash and never substitutes another transfer", () => {
  assert.ok(appSource.includes("if (isManualMecSellOrder && currentOrderContext.txHash)"));
  assert.ok(appSource.includes('syncActualSentMecFromInput(orderHash, "manual_exchange")'));
  assert.ok(appSource.includes("const isNewSwapSell = keepStablecoin"));
  assert.ok(appSource.includes("else if (!keepStablecoin || isNewSwapSell)"));
  assert.ok(appSource.includes("actualPatch = { actualSentMec: actualAmount }"));
});

test("incoming MEC for an existing SELL MEC order is posted to that order's endpoint", () => {
  assert.ok(appSource.includes('currentOrderContext.flowMode === "manual_exchange"'));
  assert.ok(appSource.includes("const webhookUrl = isMatchingSwapSellOrder"));
  assert.ok(appSource.includes("orderId: isMatchingSwapSellOrder ? currentOrderContext.orderId : \"\""));
});

test("status polling does not erase a locally verified actual MEC amount", () => {
  assert.ok(appSource.includes("remoteDetails.actualSentMec = localOrder?.actualSentMec ||"));
  assert.ok(appSource.includes('(currentOrderContext?.orderId === orderId ? currentOrderContext.actualSentMec : "")'));
});

test("SELL MEC actual amount lookup falls back to the dedicated exchange sheet endpoint", () => {
  assert.ok(appSource.includes("async function lookupIncomingMecFromSheetByHash(rawHash, isMainnetCtx, flowMode = \"\")"));
  assert.ok(appSource.includes('flowMode === "manual_exchange"'));
  assert.ok(appSource.includes("[MEC_SWAP_SHEETS_WEBHOOK_URL, GOOGLE_SHEETS_WEBHOOK_URL]"));
  assert.ok(appSource.includes('syncActualSentMecFromInput(orderHash, "manual_exchange")'));
  assert.ok(appSource.includes('mode=\u0024{encodeURIComponent(mode)}'));
});
