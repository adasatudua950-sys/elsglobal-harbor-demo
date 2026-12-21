import test from "node:test";
import assert from "node:assert/strict";
import { BSC_STABLECOINS, createLockedBuyMecQuote } from "../src/buy-mec-quote.js";

const base = {
  requestedMecBaseUnits: "100000000",
  stablecoinSymbol: "USDT",
  priceCents: 1007,
  orderId: "BUY-MEC-0001",
  meRecipientAddress: "me1pncwwke2r0lzavqknj7l85duv2kvxwj4e0dyjt",
  quoteCreatedAt: "2026-12-17T14:00:00.000Z"
};

test("quotes 1 MEC at $10.07 as exactly 10.07 USDT with 8/18 decimals", () => {
  const quote = createLockedBuyMecQuote(base);
  assert.equal(quote.side, "BUY_MEC");
  assert.equal(quote.chainId, 56);
  assert.equal(quote.requestedMecBaseUnits, "100000000");
  assert.equal(quote.expectedStablecoinBaseUnits, "10070000000000000000");
  assert.equal(quote.stablecoinDecimals, 18);
  assert.equal(quote.mecDecimals, 8);
  assert.equal(quote.serviceFeeMecBaseUnits, "0");
  assert.equal(quote.stablecoinContractAddress, BSC_STABLECOINS.USDT.contractAddress.toLowerCase());
  assert.equal(Object.isFrozen(quote), true);
});

test("USDC uses its separately pinned BSC BEP-20 contract", () => {
  const quote = createLockedBuyMecQuote({ ...base, stablecoinSymbol: "USDC" });
  assert.equal(quote.stablecoinSymbol, "USDC");
  assert.equal(quote.stablecoinContractAddress, "0x8ac76a51cc950d9822d68b83fe1ad97b32cd580d");
  assert.equal(quote.expectedStablecoinBaseUnits, "10070000000000000000");
});

test("calculates fractional MEC with integer arithmetic only", () => {
  const quote = createLockedBuyMecQuote({ ...base, requestedMecBaseUnits: "150000000" });
  assert.equal(quote.expectedStablecoinBaseUnits, "15105000000000000000");
});

test("rejects unsupported stablecoins, malformed amounts, rates and recipients", () => {
  assert.throws(() => createLockedBuyMecQuote({ ...base, stablecoinSymbol: "BUSD" }), /USDT or USDC/);
  assert.throws(() => createLockedBuyMecQuote({ ...base, requestedMecBaseUnits: "1.5" }), /positive integer/);
  assert.throws(() => createLockedBuyMecQuote({ ...base, priceCents: 0 }), /priceCents/);
  assert.throws(() => createLockedBuyMecQuote({ ...base, meRecipientAddress: "me1invalid" }), /valid-format ME Network address/);
});

test("rejects Buy MEC amounts below the 0.1 MEC minimum", () => {
  assert.throws(
    () => createLockedBuyMecQuote({ ...base, requestedMecBaseUnits: "9999999" }),
    /minimum_mec_amount_not_met/
  );
});

test("rejects quote amounts outside uint256", () => {
  assert.throws(() => createLockedBuyMecQuote({
    ...base, requestedMecBaseUnits: ((1n << 256n) - 1n).toString()
  }), /256-bit range/);
});
