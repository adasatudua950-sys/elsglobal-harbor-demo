import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const BEP20_USDT_TREASURY_ADDRESS = "0x29A6463B7B5c2865568714Efa0aB394CcE49c3F4";

test("Buy MEC storefront and Worker use the unified operator-designated BSC payment address", async () => {
  const [storefront, workerIndex, buyStore] = await Promise.all([
    readFile(new URL("../../app.js", import.meta.url), "utf8"),
    readFile(new URL("../src/index.js", import.meta.url), "utf8"),
    readFile(new URL("../src/buy-order-store.js", import.meta.url), "utf8")
  ]);

  assert.ok(storefront.includes(BEP20_USDT_TREASURY_ADDRESS));
  assert.ok(workerIndex.includes(`const BUY_MEC_PAYMENT_TREASURY_ADDRESS = "${BEP20_USDT_TREASURY_ADDRESS}"`));
  assert.ok(buyStore.includes(`const BSC_TREASURY = "${BEP20_USDT_TREASURY_ADDRESS}"`));
});

test("Buy MEC incoming USDT and Sell MEC outgoing USDT use the same MetaMask treasury", async () => {
  const payoutSource = await readFile(new URL("../src/manual-payout.js", import.meta.url), "utf8");

  assert.ok(payoutSource.includes(`const TREASURY = "${BEP20_USDT_TREASURY_ADDRESS}"`));
});
