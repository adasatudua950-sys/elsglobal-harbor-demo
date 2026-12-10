import { isValidMeBech32Address } from "./me-address.js";

// Pure order rules. Amounts are integer base-unit strings; never use JS floats.
const UINT = /^(0|[1-9][0-9]*)$/;
const USDT_BASE_UNITS_PER_CENT_PER_MEC_BASE_UNIT = 10_000_000_000n;
const UINT256_MAX = (1n << 256n) - 1n;

function requireUint(value, field) {
  const s = String(value ?? "");
  if (!UINT.test(s)) throw new TypeError(`${field} must be a non-negative integer string`);
  return s;
}

function requireNonEmpty(value, field) {
  if (typeof value !== "string" || value.trim() === "") {
    throw new TypeError(`${field} is required`);
  }
  return value.trim();
}

/** Calculate the 4% service fee in MEC base units, rounding up any fraction. */
export function calculateMecFeeBaseUnits(requestedMecBaseUnits) {
  const requested = BigInt(requireUint(requestedMecBaseUnits, "requestedMecBaseUnits"));
  if (requested <= 0n) throw new RangeError("requestedMecBaseUnits must be greater than zero");
  const fee = (requested * 400n + 9_999n) / 10_000n;
  if (fee > UINT256_MAX) throw new RangeError("MEC fee exceeds the supported 256-bit range");
  return fee.toString();
}

/**
 * Build a deterministic quote using 6-decimal ME Network MEC and 18-decimal BEP-20 USDT.
 * Fee is explicit and required; this function does not invent or default a business fee.
 * USDT payout is calculated from the seller's requested MEC amount; fee is added to
 * the exact MEC amount the seller must transfer.
 */
export function calculateMecUsdtQuote({ requestedMecBaseUnits, feeMecBaseUnits, priceCents }) {
  const requested = BigInt(requireUint(requestedMecBaseUnits, "requestedMecBaseUnits"));
  const fee = BigInt(requireUint(feeMecBaseUnits, "feeMecBaseUnits"));
  if (requested <= 0n) throw new RangeError("requestedMecBaseUnits must be greater than zero");
  if (!Number.isSafeInteger(priceCents) || priceCents <= 0) {
    throw new TypeError("priceCents must be a positive safe integer");
  }
  if (requested > UINT256_MAX || fee > UINT256_MAX) {
    throw new RangeError("MEC base-unit amount exceeds the supported 256-bit range");
  }
  const expectedTotal = requested + fee;
  const usdtBaseUnits = requested * BigInt(priceCents) * USDT_BASE_UNITS_PER_CENT_PER_MEC_BASE_UNIT;
  if (expectedTotal > UINT256_MAX || usdtBaseUnits > UINT256_MAX) {
    throw new RangeError("Calculated token amount exceeds the supported 256-bit range");
  }
  return {
    requestedMecBaseUnits: requested.toString(),
    feeMecBaseUnits: fee.toString(),
    expectedTotalMecBaseUnits: expectedTotal.toString(),
    lockedUsdtBaseUnits: usdtBaseUnits.toString(),
    lockedRate: `${Math.floor(priceCents / 100)}.${String(priceCents % 100).padStart(2, "0")}`
  };
}

export function createLockedOrder(input) {
  const order = {
    orderId: requireNonEmpty(input.orderId, "orderId"),
    payoutRecipientAddress: requireNonEmpty(input.payoutRecipientAddress, "payoutRecipientAddress"),
    expectedMeSenderAddress: requireNonEmpty(input.expectedMeSenderAddress, "expectedMeSenderAddress").toLowerCase(),
    requestedMecBaseUnits: requireUint(input.requestedMecBaseUnits, "requestedMecBaseUnits"),
    feeMecBaseUnits: requireUint(input.feeMecBaseUnits, "feeMecBaseUnits"),
    expectedTotalMecBaseUnits: requireUint(input.expectedTotalMecBaseUnits, "expectedTotalMecBaseUnits"),
    lockedUsdtBaseUnits: requireUint(input.lockedUsdtBaseUnits, "lockedUsdtBaseUnits"),
    lockedRate: requireNonEmpty(input.lockedRate, "lockedRate"),
    quoteCreatedAt: requireNonEmpty(input.quoteCreatedAt, "quoteCreatedAt")
  };

  if (!/^0x[a-fA-F0-9]{40}$/.test(order.payoutRecipientAddress)) {
    throw new TypeError("payoutRecipientAddress must be a valid BEP-20 address");
  }
  if (!isValidMeBech32Address(order.expectedMeSenderAddress)) {
    throw new TypeError("expectedMeSenderAddress must be a valid ME Hub address");
  }
  const expected = BigInt(order.requestedMecBaseUnits) + BigInt(order.feeMecBaseUnits);
  if (BigInt(order.requestedMecBaseUnits) <= 0n) {
    throw new RangeError("requestedMecBaseUnits must be greater than zero");
  }
  if (expected !== BigInt(order.expectedTotalMecBaseUnits)) {
    throw new RangeError("expectedTotalMecBaseUnits must equal requested plus fee");
  }
  const rateMatch = /^(0|[1-9][0-9]*)\.([0-9]{2})$/.exec(order.lockedRate);
  if (!rateMatch) throw new TypeError("lockedRate must be a USD rate with exactly two decimal places");
  const priceCents = Number(rateMatch[1]) * 100 + Number(rateMatch[2]);
  if (!Number.isSafeInteger(priceCents) || priceCents <= 0) {
    throw new RangeError("lockedRate must be positive and within safe integer range");
  }
  const calculated = calculateMecUsdtQuote({
    requestedMecBaseUnits: order.requestedMecBaseUnits,
    feeMecBaseUnits: order.feeMecBaseUnits,
    priceCents
  });
  if (calculated.expectedTotalMecBaseUnits !== order.expectedTotalMecBaseUnits ||
      calculated.lockedUsdtBaseUnits !== order.lockedUsdtBaseUnits ||
      calculated.lockedRate !== order.lockedRate) {
    throw new RangeError("locked quote fields do not match the exact MEC/USDT calculation");
  }
  return Object.freeze(order);
}

export function assessIncomingTransfer(order, tx, expected) {
  const required = BigInt(requireUint(order.expectedTotalMecBaseUnits, "expectedTotalMecBaseUnits"));
  const actual = BigInt(requireUint(tx.amountBaseUnits, "tx.amountBaseUnits"));
  const valid =
    tx.success === true &&
    String(tx.chainId) === String(expected.chainId) &&
    String(tx.assetId).toLowerCase() === String(expected.assetId).toLowerCase() &&
    String(tx.recipient).toLowerCase() === String(expected.recipient).toLowerCase() &&
    typeof tx.sender === "string" && tx.sender.trim() !== "" &&
    tx.sender.toLowerCase() === String(expected.sender).toLowerCase();

  if (!valid) return { status: "PERLU_PENINJAUAN", eligibleForPayout: false, actualMecBaseUnits: actual.toString() };
  if (actual < required) {
    return { status: "JUMLAH_KURANG", eligibleForPayout: false, actualMecBaseUnits: actual.toString() };
  }
  if (actual > required) {
    return { status: "PERLU_PENINJAUAN", eligibleForPayout: false, actualMecBaseUnits: actual.toString() };
  }
  return { status: "TERVERIFIKASI", eligibleForPayout: true, actualMecBaseUnits: actual.toString() };
}

export function normalizeTxHash(hash) {
  return requireNonEmpty(hash, "txHash").toLowerCase();
}

export function isDuplicateTxHash(hash, previouslyUsedHashes) {
  const candidate = normalizeTxHash(hash);
  return previouslyUsedHashes.some((item) => normalizeTxHash(item) === candidate);
}
