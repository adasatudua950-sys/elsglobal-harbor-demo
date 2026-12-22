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

test("Mainnet incoming metadata stays on the Mainnet network", () => {
  const explorerStart = normalizedSource.indexOf("function getMainnetExplorerTxUrl(rawHash)");
  const explorerEnd = normalizedSource.indexOf("\n}\n", explorerStart);
  const explorerHelper = normalizedSource.slice(explorerStart, explorerEnd);
  assert.ok(explorerHelper.includes("LOCKED_MAINNET_TX_EXPLORER_BASE"));
  assert.ok(!explorerHelper.includes("LOCKED_EXPLORER_URL"));

  const contextStart = normalizedSource.indexOf("function getActiveTxNetworkContextFor_(isMainnetCtx)");
  const contextEnd = normalizedSource.indexOf("\n}\n", contextStart);
  const contextHelper = normalizedSource.slice(contextStart, contextEnd);
  assert.ok(contextHelper.includes("? [getMerchantAddress()]"));
  assert.ok(!contextHelper.includes("? [getMerchantAddress(), TESTNET_FAUCET_ADDRESS]"));

  const incomingStart = normalizedSource.indexOf("async function sendIncomingTxToGoogleSheets(txInfo)");
  const incomingEnd = normalizedSource.indexOf("\n}\n", incomingStart);
  const incomingHelper = normalizedSource.slice(incomingStart, incomingEnd);
  assert.ok(incomingHelper.includes("chainId: isMainnet ? LOCKED_MAINNET_CHAIN_ID : LOCKED_CHAIN_ID"));
  assert.ok(incomingHelper.includes('flowMode: isMainnet ? "mainnet_flow" : "testnet_flow"'));
  assert.ok(incomingHelper.includes("isFaucet: !isMainnet && Boolean(txInfo.isFaucet)"));
});

test("Sell MEC orders identify the incoming hash as Mainnet", () => {
  assert.equal(
    (handler.match(/network: isBuy \? paymentNetwork : "MAINNET"/g) || []).length,
    2,
    "both the Sheets payload and local history must identify Sell MEC as Mainnet"
  );
  assert.ok(handler.includes('if (!isBuy) markTxHashAsUsed(txHash, "mainnet")'));
  assert.ok(handler.includes("isMainnetContext: !isBuy"));
  assert.ok(handler.includes('explorerUrl: !isBuy ? getMainnetExplorerTxUrl(txHash) : ""'));
});


test("manual exchange starts Google Sheets status polling after saving the order", () => {
  const saveIndex = handler.indexOf("saveOrderToHistory(orderRecord)");
  const receiptIndex = handler.indexOf("showReceipt(orderRecord)", saveIndex);
  const pollingIndex = handler.indexOf("startOrderStatusPolling(orderId)", receiptIndex);
  assert.notEqual(saveIndex, -1);
  assert.notEqual(receiptIndex, -1);
  assert.notEqual(pollingIndex, -1);
  assert.ok(
    saveIndex < receiptIndex && receiptIndex < pollingIndex,
    "status polling must start after the local order is saved and its receipt is shown"
  );
});

test("Binance UID Buy stores a payment reference, not an on-chain Tx Hash", () => {
  assert.ok(handler.includes("const isBinanceUidBuy = isBuy && selectedBuyPaymentRoute === \"BINANCE_UID\""));
  assert.ok(handler.includes("const txHash = isBinanceUidBuy ? \"\" : extractHex64Hash(getResolvedTxHash())"));
  assert.ok(handler.includes('paymentMethod: isBinanceUidBuy ? "BINANCE_UID_INTERNAL_TRANSFER" : methodLabel'));
  assert.ok(handler.includes('paymentMode: isBinanceUidBuy ? "MANUAL_BINANCE_INTERNAL_TRANSFER" : ""'));
  assert.ok(handler.includes('paymentReferenceType: isBinanceUidBuy ? "BINANCE_TRANSACTION_ID" : ""'));
  assert.ok(handler.includes("binanceTransactionId: isBinanceUidBuy ? paymentReference : \"\""));
  assert.ok(handler.includes("paymentReference: isBinanceUidBuy ? paymentReference : \"\""));

  const receiptStart = normalizedSource.indexOf("function showReceipt(data)");
  const receiptEnd = normalizedSource.indexOf("\n}\n", receiptStart);
  const receipt = normalizedSource.slice(receiptStart, receiptEnd);
  assert.ok(receipt.includes("data.txHash || data.paymentReference || data.binanceTransactionId"));

  const summaryStart = normalizedSource.indexOf("async function copyReceiptSummary(orderId)");
  const summaryEnd = normalizedSource.indexOf("\n}\n", summaryStart);
  const summary = normalizedSource.slice(summaryStart, summaryEnd);
  assert.ok(summary.includes("item.txHash || item.paymentReference || item.binanceTransactionId"));
});

test("customer receipt receives the actual on-chain MEC amount from Google Sheets", () => {
  const statusStart = normalizedSource.indexOf("async function fetchOrderStatusFromSheets(orderId)");
  const statusEnd = normalizedSource.indexOf("\\nfunction startOrderStatusPolling", statusStart);
  assert.notEqual(statusStart, -1);
  assert.notEqual(statusEnd, -1);
  const statusReader = normalizedSource.slice(statusStart, statusEnd);
  assert.ok(statusReader.includes("row.actualSentMec"));
  assert.ok(statusReader.includes("actualSentMec"));

  const pollStart = normalizedSource.indexOf("function startOrderStatusPolling(orderId)");
  const pollEnd = normalizedSource.indexOf("\\nasync function lookupOrderById", pollStart);
  const poller = normalizedSource.slice(pollStart, pollEnd);
  assert.ok(poller.includes("actualSentMec: result.actualSentMec"));
  assert.ok(poller.includes("actualSentMecVerified: true"));

  const receiptStart = normalizedSource.indexOf("function showReceipt(data)");
  const receiptEnd = normalizedSource.indexOf("\\n}\\n", receiptStart);
  const receipt = normalizedSource.slice(receiptStart, receiptEnd);
  assert.ok(receipt.includes("MEC Benar-Benar Diterima (On-Chain):"));
  assert.ok(receipt.includes("Waiting for on-chain verification"));
});
