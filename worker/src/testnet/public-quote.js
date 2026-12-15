import { calculateMecFeeBaseUnits, calculateMecUsdtQuote } from "../order-logic.js";

const BASE_UTC_MIDNIGHT = Date.UTC(2026, 10, 30, 0, 0, 0, 0);
const BASE_PRICE_CENTS = 998;
const MAX_USDT_BASE_UNITS = 100n * 10n ** 18n;
const MEC_BASE_UNITS = 10n ** 8n;
const UINT256_MAX = (1n << 256n) - 1n;

export function getTestnetMecPriceCents(now = new Date()) {
  const todayUtcMidnight = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), 0, 0, 0, 0);
  const dayDiff = Math.max(0, Math.floor((todayUtcMidnight - BASE_UTC_MIDNIGHT) / 86_400_000));
  const priceCents = BASE_PRICE_CENTS + dayDiff;
  if (!Number.isSafeInteger(priceCents) || priceCents <= 0) throw new RangeError("testnet_mec_price_out_of_range");
  return priceCents;
}

export function parseRequestedMec(value) {
  if (typeof value !== "string" || !/^(?:0|[1-9][0-9]*)(?:\.[0-9]{1,8})?$/.test(value)) {
    throw new TypeError("requested_mec_amount_invalid");
  }
  const [whole, fraction = ""] = value.split(".");
  const baseUnits = BigInt(whole) * MEC_BASE_UNITS + BigInt((fraction + "00000000").slice(0, 8));
  if (baseUnits <= 0n || baseUnits > UINT256_MAX) throw new RangeError("requested_mec_amount_out_of_range");
  return baseUnits.toString();
}

export function formatMecBaseUnits(value) {
  const amount = BigInt(value);
  const whole = amount / MEC_BASE_UNITS;
  const fraction = String(amount % MEC_BASE_UNITS).padStart(8, "0").replace(/0+$/, "");
  return fraction ? `${whole}.${fraction}` : String(whole);
}

export function formatUsdtBaseUnits(value) {
  const amount = BigInt(value);
  const whole = amount / 10n ** 18n;
  const fraction = String(amount % (10n ** 18n)).padStart(18, "0").replace(/0+$/, "");
  return fraction ? `${whole}.${fraction}` : String(whole);
}

export function buildPublicTestnetQuote({ requestedMec, now = new Date() }) {
  const requestedMecBaseUnits = parseRequestedMec(requestedMec);
  const feeMecBaseUnits = calculateMecFeeBaseUnits(requestedMecBaseUnits);
  const priceCents = getTestnetMecPriceCents(now);
  const quote = calculateMecUsdtQuote({ requestedMecBaseUnits, feeMecBaseUnits, priceCents });
  if (BigInt(quote.lockedUsdtBaseUnits) > MAX_USDT_BASE_UNITS) {
    throw new RangeError("testnet_usdt_payout_exceeds_cap");
  }
  return Object.freeze({
    ...quote,
    requestedMec: formatMecBaseUnits(quote.requestedMecBaseUnits),
    feeMec: formatMecBaseUnits(quote.feeMecBaseUnits),
    totalMecToSend: formatMecBaseUnits(quote.expectedTotalMecBaseUnits),
    usdtPayout: formatUsdtBaseUnits(quote.lockedUsdtBaseUnits),
    feeRatePercent: "4%",
    usdtSymbol: "USDT",
    sourceNetwork: "mechain_400-1",
    payoutNetwork: "bsc-testnet"
  });
}
