// Pure order rules. Amounts are integer base-unit strings; never use JS floats.
const UINT = /^(0|[1-9][0-9]*)$/;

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

export function createLockedOrder(input) {
  const order = {
    orderId: requireNonEmpty(input.orderId, "orderId"),
    payoutRecipientAddress: requireNonEmpty(input.payoutRecipientAddress, "payoutRecipientAddress"),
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
  const expected = BigInt(order.requestedMecBaseUnits) + BigInt(order.feeMecBaseUnits);
  if (expected !== BigInt(order.expectedTotalMecBaseUnits)) {
    throw new RangeError("expectedTotalMecBaseUnits must equal requested plus fee");
  }
  return Object.freeze(order);
}

export function assessIncomingTransfer(order, tx, expected) {
  const required = BigInt(order.expectedTotalMecBaseUnits);
  const actual = BigInt(requireUint(tx.amountBaseUnits, "tx.amountBaseUnits"));
  const valid =
    tx.success === true &&
    String(tx.chainId) === String(expected.chainId) &&
    String(tx.assetId).toLowerCase() === String(expected.assetId).toLowerCase() &&
    String(tx.recipient).toLowerCase() === String(expected.recipient).toLowerCase() &&
    typeof tx.sender === "string" && tx.sender.trim() !== "";

  if (!valid) return { status: "PERLU_PENINJAUAN", eligibleForPayout: false, actualMecBaseUnits: actual.toString() };
  if (actual < required) {
    return { status: "JUMLAH_KURANG", eligibleForPayout: false, actualMecBaseUnits: actual.toString() };
  }
  if (actual > required) {
    return { status: "JUMLAH_LEBIH", eligibleForPayout: false, actualMecBaseUnits: actual.toString() };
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
