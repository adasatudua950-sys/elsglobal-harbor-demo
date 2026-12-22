import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const BUY_MEC_PAYMENT_ADDRESS = "0xa5fc9ea5cc40d5c1f728a622a61166701b143aae";
const SELL_MEC_PAYOUT_ADDRESS = "0x29A6463B7B5c2865568714Efa0aB394CcE49C3F4";

test("Buy MEC storefront and Worker use the operator-designated BSC payment address", async () => {
  const [storefront, workerIndex, buyStore, scanner] = await Promise.all([
    readFile(new URL("../../app.js", import.meta.url), "utf8"),
    readFile(new URL("../src/index.js", import.meta.url), "utf8"),
    readFile(new URL("../src/buy-order-store.js", import.meta.url), "utf8"),
    readFile(new URL("../src/bsc-buy-block-scanner.js", import.meta.url), "utf8")
  ]);

  assert.ok(storefront.includes(BUY_MEC_PAYMENT_ADDRESS));
  assert.ok(workerIndex.includes(`const BUY_MEC_PAYMENT_TREASURY_ADDRESS = "${BUY_MEC_PAYMENT_ADDRESS}"`));
  assert.ok(buyStore.includes(`const BSC_TREASURY = "${BUY_MEC_PAYMENT_ADDRESS}"`));
  assert.ok(scanner.includes(`const TREASURY = "${BUY_MEC_PAYMENT_ADDRESS}".toLowerCase()`));
});

test("Buy MEC incoming payment address remains separate from Sell MEC outgoing payout treasury", async () => {
  const payoutSource = await readFile(new URL("../src/manual-payout.js", import.meta.url), "utf8");

  assert.ok(payoutSource.includes(`const TREASURY = "${SELL_MEC_PAYOUT_ADDRESS}"`));
  assert.notEqual(BUY_MEC_PAYMENT_ADDRESS.toLowerCase(), SELL_MEC_PAYOUT_ADDRESS.toLowerCase());
});
