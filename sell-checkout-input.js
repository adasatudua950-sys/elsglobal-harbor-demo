(function attachSellCheckoutInput(root) {
  "use strict";

  const DECIMALS = 8;
  const MINIMUM_BASE_UNITS = 10_000_000n;
  const UINT256_MAX = (1n << 256n) - 1n;
  const BSC_ADDRESS = /^0x[a-fA-F0-9]{40}$/;

  function parseMecAmountToBaseUnits(value) {
    if (typeof value !== "string") {
      throw new TypeError("MEC amount must be provided as a decimal string");
    }
    const input = value.trim();
    const match = /^(0|[1-9][0-9]*)(?:\.([0-9]{1,8}))?$/.exec(input);
    if (!match) {
      throw new TypeError("MEC amount must be a positive decimal with at most 8 fractional digits");
    }

    const whole = BigInt(match[1]);
    const fraction = BigInt((match[2] || "").padEnd(DECIMALS, "0") || "0");
    const amount = whole * (10n ** BigInt(DECIMALS)) + fraction;
    if (amount <= 0n) throw new RangeError("MEC amount must be greater than zero");
    if (amount > UINT256_MAX) throw new RangeError("MEC amount exceeds the supported 256-bit range");
    if (amount < MINIMUM_BASE_UNITS) throw new RangeError("MEC order amount must be at least 0.1 MEC");
    return amount.toString();
  }

  // Browser checks are for early feedback only; Worker validation is authoritative.
  function validateSellCheckoutFields(fields) {
    const requestedMecBaseUnits = parseMecAmountToBaseUnits(fields && fields.requestedMec);
    const payoutRecipientAddress = String(fields && fields.payoutRecipientAddress || "").trim();
    if (!BSC_ADDRESS.test(payoutRecipientAddress)) {
      throw new TypeError("payoutRecipientAddress must be a valid BSC BEP-20 address");
    }

    const expectedMeSenderAddress = String(fields && fields.expectedMeSenderAddress || "").trim();
    if (!/^me1[ac-hj-np-z02-9]{20,}$/.test(expectedMeSenderAddress)) {
      throw new TypeError("expectedMeSenderAddress must be a ME Network Bech32 address");
    }

    return Object.freeze({
      requestedMecBaseUnits,
      payoutRecipientAddress,
      expectedMeSenderAddress
    });
  }

  function createIdempotencyKey(cryptoProvider) {
    const provider = cryptoProvider || root.crypto;
    if (!provider || typeof provider.getRandomValues !== "function") {
      throw new Error("Secure random generation is unavailable");
    }
    const bytes = new Uint8Array(16);
    provider.getRandomValues(bytes);
    return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
  }

  root.ElsGlobalSellCheckoutInput = Object.freeze({
    parseMecAmountToBaseUnits,
    validateSellCheckoutFields,
    createIdempotencyKey
  });
})(typeof window !== "undefined" ? window : globalThis);
