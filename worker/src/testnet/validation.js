import { parseUnits } from "ethers";

export function validPayoutRequestId(value) {
  return typeof value === "string" && /^[A-Za-z0-9_-]{12,100}$/.test(value);
}

export function parseAmountWithinLimit(amount, decimals, maximum) {
  if (typeof amount !== "string" || !/^(0|[1-9][0-9]*)(\\.[0-9]+)?$/.test(amount)) {
    throw new Error("invalid_payout_request");
  }
  if (!Number.isInteger(decimals) || decimals < 0 || decimals > 18 ||
      typeof maximum !== "string" || !/^(0|[1-9][0-9]*)(\\.[0-9]+)?$/.test(maximum)) {
    throw new Error("invalid_payout_amount_precision_or_limit");
  }
  let requested;
  let cap;
  try {
    requested = parseUnits(amount, decimals);
    cap = parseUnits(maximum, decimals);
  } catch {
    throw new Error("invalid_payout_amount_precision_or_limit");
  }
  if (cap <= 0n) throw new Error("invalid_payout_amount_precision_or_limit");
  if (requested <= 0n) throw new Error("payout_amount_must_be_positive");
  if (requested > cap) throw new Error("payout_amount_exceeds_testnet_limit");
  return requested;
}
