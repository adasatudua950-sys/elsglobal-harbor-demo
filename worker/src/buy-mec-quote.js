import { isValidMeBech32Address } from "./me-address.js";

const UINT = /^(0|[1-9][0-9]*)$/;
const UINT256_MAX = (1n << 256n) - 1n;

// BNB Smart Chain mainnet BEP-20 assets. Both pinned contracts use 18 decimals.
export const BSC_STABLECOINS = Object.freeze({
  USDT: Object.freeze({
    symbol: "USDT",
    chainId: 56,
    contractAddress: "0x55d398326f99059fF775485246999027B3197955",
    decimals: 18,
    issuerType: "Binance-Peg"
  }),
  USDC: Object.freeze({
    symbol: "USDC",
    chainId: 56,
    contractAddress: "0x8AC76a51cc950d9822D68b83fE1Ad97B32Cd580d",
    decimals: 18,
    issuerType: "Binance-Peg"
  })
});

const MEC_DECIMALS = 8;
const STABLECOIN_DECIMALS = 18;
const STABLECOIN_BASE_UNITS_PER_CENT_PER_MEC_BASE_UNIT =
  10n ** BigInt(STABLECOIN_DECIMALS - MEC_DECIMALS - 2);

/**
 * Create an immutable BUY MEC quote. Customer pays an exact stablecoin amount
 * on BSC BEP-20 and receives the quoted MEC amount on ME Network.
 *
 * The current 4% service fee is not applied here: it belongs only to the
 * sell-MEC flow. All values are integer base units and price is integer cents.
 */
export function createLockedBuyMecQuote({
  requestedMecBaseUnits,
  stablecoinSymbol,
  priceCents,
  orderId,
  meRecipientAddress,
  quoteCreatedAt
}) {
  const amount = String(requestedMecBaseUnits ?? "");
  if (!UINT.test(amount) || BigInt(amount) <= 0n) {
    throw new TypeError("requestedMecBaseUnits must be a positive integer string");
  }
  if (BigInt(amount) < 10_000_000n) {
    throw new RangeError("minimum_mec_amount_not_met");
  }
  if (BigInt(amount) > UINT256_MAX) {
    throw new RangeError("MEC amount exceeds the supported 256-bit range");
  }
  if (!Number.isSafeInteger(priceCents) || priceCents <= 0) {
    throw new TypeError("priceCents must be a positive safe integer");
  }
  const symbol = String(stablecoinSymbol || "").toUpperCase();
  const asset = BSC_STABLECOINS[symbol];
  if (!asset) throw new TypeError("stablecoinSymbol must be USDT or USDC");
  if (typeof orderId !== "string" || !/^[A-Za-z0-9_-]{8,80}$/.test(orderId)) {
    throw new TypeError("orderId must contain 8 to 80 safe identifier characters");
  }
  if (typeof meRecipientAddress !== "string" || !isValidMeBech32Address(meRecipientAddress.trim())) {
    throw new TypeError("meRecipientAddress must be a valid-format ME Network address");
  }
  if (typeof quoteCreatedAt !== "string" || !Number.isFinite(Date.parse(quoteCreatedAt))) {
    throw new TypeError("quoteCreatedAt must be a valid ISO date string");
  }

  const stablecoinBaseUnits =
    BigInt(amount) * BigInt(priceCents) * STABLECOIN_BASE_UNITS_PER_CENT_PER_MEC_BASE_UNIT;
  if (stablecoinBaseUnits <= 0n || stablecoinBaseUnits > UINT256_MAX) {
    throw new RangeError("Calculated stablecoin amount exceeds the supported 256-bit range");
  }

  return Object.freeze({
    orderId,
    side: "BUY_MEC",
    network: "BSC",
    chainId: asset.chainId,
    stablecoinSymbol: asset.symbol,
    stablecoinContractAddress: asset.contractAddress.toLowerCase(),
    stablecoinDecimals: asset.decimals,
    expectedStablecoinBaseUnits: stablecoinBaseUnits.toString(),
    requestedMecBaseUnits: BigInt(amount).toString(),
    mecDecimals: MEC_DECIMALS,
    meRecipientAddress: meRecipientAddress.trim().toLowerCase(),
    lockedRateCents: priceCents,
    lockedRate: `${Math.floor(priceCents / 100)}.${String(priceCents % 100).padStart(2, "0")}`,
    serviceFeeMecBaseUnits: "0",
    quoteCreatedAt
  });
}
