import { isValidMeBech32Address } from "./me-address.js";

const MEC_DECIMALS = 8;
const UINT256_MAX = (1n << 256n) - 1n;
const BSC_ADDRESS = /^0x[a-fA-F0-9]{40}$/;
const IDEMPOTENCY_KEY = /^[A-Za-z0-9_-]{16,128}$/;

/**
 * Convert a customer-entered MEC decimal amount to exact 8-decimal base units.
 * No floating-point arithmetic is used.
 */
export function parseMecAmountToBaseUnits(value) {
  const input = String(value ?? "").trim();
  const match = /^(0|[1-9][0-9]*)(?:\.([0-9]{1,8}))?$/.exec(input);
  if (!match) throw new TypeError("MEC amount must be a positive decimal with at most 8 fractional digits");

  const whole = BigInt(match[1]);
  const fraction = BigInt((match[2] || "").padEnd(MEC_DECIMALS, "0") || "0");
  const amount = whole * (10n ** BigInt(MEC_DECIMALS)) + fraction;
  if (amount <= 0n) throw new RangeError("MEC amount must be greater than zero");
  if (amount > UINT256_MAX) throw new RangeError("MEC amount exceeds the supported 256-bit range");
  return amount.toString();
}

/**
 * Validate and normalize the input contract for the isolated MEC sell-order
 * gateway. This function does not submit requests or authorize transactions.
 */
export function validateSellMecOrderInput({
  requestedMec,
  payoutRecipientAddress,
  expectedMeSenderAddress,
  idempotencyKey,
  turnstileToken
}) {
  const requestedMecBaseUnits = parseMecAmountToBaseUnits(requestedMec);
  if (BigInt(requestedMecBaseUnits) < 10_000_000n) {\n    throw new RangeError("MEC order amount must be at least 0.1 MEC");\n  }\n\n  const payout = String(payoutRecipientAddress ?? "").trim();
  if (!BSC_ADDRESS.test(payout)) {
    throw new TypeError("payoutRecipientAddress must be a valid BSC BEP-20 address");
  }

  const sender = String(expectedMeSenderAddress ?? "").trim();
  if (!isValidMeBech32Address(sender)) {
    throw new TypeError("expectedMeSenderAddress must be a valid ME Network Bech32 address");
  }

  const key = String(idempotencyKey ?? "").trim();
  if (!IDEMPOTENCY_KEY.test(key)) {
    throw new TypeError("idempotencyKey must contain 16 to 128 safe identifier characters");
  }

  const captcha = String(turnstileToken ?? "").trim();
  if (!captcha || captcha.length > 2048) {
    throw new TypeError("turnstileToken is required and must not exceed 2048 characters");
  }

  return Object.freeze({
    requestedMecBaseUnits,
    payoutRecipientAddress: payout,
    expectedMeSenderAddress: sender,
    idempotencyKey: key,
    turnstileToken: captcha
  });
}
