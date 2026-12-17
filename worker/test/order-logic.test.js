import test from "node:test";
import assert from "node:assert/strict";
import {
  createLockedOrder,
  calculateMecUsdtQuote,
  calculateMecFeeBaseUnits,
  assessIncomingTransfer,
  isDuplicateTxHash
} from "../src/order-logic.js";

const orderInput = {
  orderId: "ORD-TEST-001",
  payoutRecipientAddress: "0x" + "1".repeat(40),
  expectedMeSenderAddress: "me1pncwwke2r0lzavqknj7l85duv2kvxwj4e0dyjt",
  requestedMecBaseUnits: "100000000",
  feeMecBaseUnits: "4000000",
  expectedTotalMecBaseUnits: "104000000",
  lockedUsdtBaseUnits: "10070000000000000000",
  lockedRate: "10.07",
  quoteCreatedAt: "2026-12-10T00:00:00.000Z"
};
const expected = { chainId: "me-mainnet", assetId: "umec", recipient: "me1nrnq23purh95la5yfs9ghm5d9yxc0u5qzul4hc", sender: "me1pncwwke2r0lzavqknj7l85duv2kvxwj4e0dyjt" };
const tx = {
  chainId: "me-mainnet",
  assetId: "uMEC",
  recipient: "me1nrnq23purh95la5yfs9ghm5d9yxc0u5qzul4hc",
  sender: "me1pncwwke2r0lzavqknj7l85duv2kvxwj4e0dyjt",
  amountBaseUnits: "104000000",
  success: true
};

test("locked quote is immutable and retained separately from actual transfer", () => {
  const order = createLockedOrder(orderInput);
  assert.equal(Object.isFrozen(order), true);
  assert.equal(order.lockedUsdtBaseUnits, "10070000000000000000");
  assert.equal(order.expectedTotalMecBaseUnits, "104000000");
  assert.throws(() => { order.lockedUsdtBaseUnits = "1"; }, TypeError);
});

test("underpayment is recorded but never eligible for USDT payout", () => {
  const order = createLockedOrder(orderInput);
  const result = assessIncomingTransfer(order, { ...tx, amountBaseUnits: "100000000" }, expected);
  assert.equal(result.status, "JUMLAH_KURANG");
  assert.equal(result.actualMecBaseUnits, "100000000");
  assert.equal(result.eligibleForPayout, false);
});

test("only a successful matching full transfer is eligible for payout", () => {
  const order = createLockedOrder(orderInput);
  const result = assessIncomingTransfer(order, tx, expected);
  assert.equal(result.status, "TERVERIFIKASI");
  assert.equal(result.eligibleForPayout, true);
});

test("overpayment is held for manual review and cannot trigger payout", () => {
  const order = createLockedOrder(orderInput);
  const result = assessIncomingTransfer(order, { ...tx, amountBaseUnits: "104000001" }, expected);
  assert.equal(result.status, "PERLU_PENINJAUAN");
  assert.equal(result.eligibleForPayout, false);
});

test("wrong chain, recipient, asset, or failed tx cannot trigger payout", () => {
  const order = createLockedOrder(orderInput);
  for (const patch of [
    { chainId: "wrong-chain" },
    { recipient: "me1tj4ycvkunqw4wvg2898nx8n6c6eem6fc036vn0" },
    { assetId: "other-token" },
    { success: false }
  ]) {
    const result = assessIncomingTransfer(order, { ...tx, ...patch }, expected);
    assert.equal(result.eligibleForPayout, false);
    assert.equal(result.status, "PERLU_PENINJAUAN");
  }
});

test("transaction hash duplicate check is case-insensitive", () => {
  assert.equal(isDuplicateTxHash("0xAbC123", ["0xabc123"]), true);
  assert.equal(isDuplicateTxHash("0xdef456", ["0xabc123"]), false);
});

test("order rejects inconsistent requested amount plus fee", () => {
  assert.throws(
    () => createLockedOrder({ ...orderInput, expectedTotalMecBaseUnits: "100000000" }),
    /requested plus fee/
  );
});

test("order rejects an invalid BEP-20 payout recipient address", () => {
  assert.throws(
    () => createLockedOrder({ ...orderInput, payoutRecipientAddress: "me1not-bep20" }),
    /valid BEP-20 address/
  );
});

test("calculates exact USDT base units from locked MEC rate without floating point", () => {
  const quote = calculateMecUsdtQuote({
    requestedMecBaseUnits: "100000000",
    feeMecBaseUnits: "0",
    priceCents: 1007
  });
  assert.deepEqual(quote, {
    requestedMecBaseUnits: "100000000",
    feeMecBaseUnits: "0",
    expectedTotalMecBaseUnits: "100000000",
    lockedUsdtBaseUnits: "10070000000000000000",
    lockedRate: "10.07"
  });
});

test("adds an explicit MEC fee to the deposit requirement but not to seller payout", () => {
  const quote = calculateMecUsdtQuote({
    requestedMecBaseUnits: "100000000",
    feeMecBaseUnits: "4000000",
    priceCents: 1008
  });
  assert.equal(quote.expectedTotalMecBaseUnits, "104000000");
  assert.equal(quote.lockedUsdtBaseUnits, "10080000000000000000");
  assert.equal(quote.lockedRate, "10.08");
});

test("quote calculation rejects missing, negative, zero or malformed inputs", () => {
  assert.throws(() => calculateMecUsdtQuote({ requestedMecBaseUnits: "0", feeMecBaseUnits: "0", priceCents: 1007 }));
  assert.throws(() => calculateMecUsdtQuote({ requestedMecBaseUnits: "100000000", priceCents: 1007 }));
  assert.throws(() => calculateMecUsdtQuote({ requestedMecBaseUnits: "1.0", feeMecBaseUnits: "0", priceCents: 1007 }));
  assert.throws(() => calculateMecUsdtQuote({ requestedMecBaseUnits: "100000000", feeMecBaseUnits: "0", priceCents: 0 }));
});

test("rejects quote amounts that exceed the supported 256-bit token range", () => {
  assert.throws(() => calculateMecUsdtQuote({
    requestedMecBaseUnits: ((1n << 256n)).toString(),
    feeMecBaseUnits: "0",
    priceCents: 1007
  }), /256-bit range/);
  assert.throws(() => calculateMecUsdtQuote({
    requestedMecBaseUnits: ((1n << 256n) - 1n).toString(),
    feeMecBaseUnits: "0",
    priceCents: 1007
  }), /Calculated token amount exceeds/);
});

test("rejects a valid MEC transfer submitted by a different ME wallet", () => {
  const order = createLockedOrder(orderInput);
  const result = assessIncomingTransfer(order, { ...tx, sender: "me1tj4ycvkunqw4wvg2898nx8n6c6eem6fc036vn0" }, expected);
  assert.equal(result.status, "PERLU_PENINJAUAN");
  assert.equal(result.eligibleForPayout, false);
});

test("order requires a valid ME Hub sender address", () => {
  assert.throws(
    () => createLockedOrder({ ...orderInput, expectedMeSenderAddress: "0x1234" }),
    /valid ME Hub address/
  );
});

test("locked order rejects a payout amount that does not match requested MEC and rate", () => {
  assert.throws(
    () => createLockedOrder({ ...orderInput, lockedUsdtBaseUnits: "10000000000000000000" }),
    /do not match the exact MEC\/USDT calculation/
  );
});

test("locked order rejects zero requested MEC and malformed locked rate", () => {
  assert.throws(
    () => createLockedOrder({ ...orderInput, requestedMecBaseUnits: "0", expectedTotalMecBaseUnits: "40000", lockedUsdtBaseUnits: "0" }),
    /greater than zero/
  );
  assert.throws(
    () => createLockedOrder({ ...orderInput, lockedRate: "10.070" }),
    /exactly two decimal places/
  );
});

test("rejects a ME address with an invalid Bech32 checksum", () => {
  assert.throws(() => createLockedOrder({ ...orderInput, expectedMeSenderAddress: "me1pncwwke2r0lzavqknj7l85duv2kvxwj4e0dyjv" }), /valid ME Hub address/);
});


test("calculates a server-side 4 percent MEC fee using integer base units", () => {
  assert.equal(calculateMecFeeBaseUnits("100000000"), "4000000");
  assert.equal(calculateMecFeeBaseUnits("999000000"), "39960000");
  assert.equal(calculateMecFeeBaseUnits("1"), "1");
  assert.throws(() => calculateMecFeeBaseUnits("0"));
  assert.throws(() => calculateMecFeeBaseUnits("01"));
});
