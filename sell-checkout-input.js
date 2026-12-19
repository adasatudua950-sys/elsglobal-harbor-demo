(function attachSellCheckoutInput(root) {
  "use strict";

  const MEC_DECIMALS = 8;
  const UINT256_MAX = (1n << 256n) - 1n;
  const BSC_ADDRESS = /^0x[a-fA-F0-9]{40}$/;
  const CHARSET = "qpzry9x8gf2tvdw0s3jn54khce6mua7l";
  const GENERATORS = [0x3b6a57b2, 0x26508e6d, 0x1ea119fa, 0x3d4233dd, 0x2a1462b3];

  function polymod(values) {
    let checksum = 1;
    for (const value of values) {
      const top = checksum >>> 25;
      checksum = ((checksum & 0x1ffffff) << 5) ^ value;
      for (let i = 0; i < 5; i++) {
        if ((top >>> i) & 1) checksum ^= GENERATORS[i];
      }
    }
    return checksum >>> 0;
  }

  function isValidMeAddress(value) {
    if (typeof value !== "string" || value.length < 8 || value.length > 90) return false;
    if (value !== value.toLowerCase()) return false;
    const separator = value.lastIndexOf("1");
    if (separator !== 2 || value.slice(0, separator) !== "me") return false;
    const encoded = value.slice(separator + 1);
    if (encoded.length < 6) return false;
    const data = [];
    for (const char of encoded) {
      const index = CHARSET.indexOf(char);
      if (index < 0) return false;
      data.push(index);
    }
    const hrp = [3, 3, 0, 13, 5];
    return polymod([...hrp, ...data]) === 1;
  }

  function parseMecAmountToBaseUnits(value) {
    if (typeof value !== "string") throw new TypeError("MEC amount must be provided as a decimal string");
    const input = value.trim();
    const match = /^(0|[1-9][0-9]*)(?:\.([0-9]{1,8}))?$/.exec(input);
    if (!match) throw new TypeError("MEC amount must be a positive decimal with at most 8 fractional digits");
    const whole = BigInt(match[1]);
    const fraction = BigInt((match[2] || "").padEnd(MEC_DECIMALS, "0") || "0");
    const amount = whole * (10n ** BigInt(MEC_DECIMALS)) + fraction;
    if (amount <= 0n) throw new RangeError("MEC amount must be greater than zero");
    if (amount < 10000000n) throw new RangeError("MEC amount must be at least 0.1 MEC");
    if (amount > UINT256_MAX) throw new RangeError("MEC amount exceeds the supported 256-bit range");
    return amount.toString();
  }

  function validateSellCheckoutFields(fields) {
    const requestedMecBaseUnits = parseMecAmountToBaseUnits(fields && fields.requestedMec);
    const payoutRecipientAddress = String(fields.payoutRecipientAddress ?? "").trim();
    if (!BSC_ADDRESS.test(payoutRecipientAddress)) {
      throw new TypeError("payoutRecipientAddress must be a valid BSC BEP-20 address");
    }
    const expectedMeSenderAddress = String(fields.expectedMeSenderAddress ?? "").trim();
    if (!isValidMeAddress(expectedMeSenderAddress)) {
      throw new TypeError("expectedMeSenderAddress must be a valid ME Network Bech32 address");
    }
    return Object.freeze({ requestedMecBaseUnits, payoutRecipientAddress, expectedMeSenderAddress });
  }

  function createIdempotencyKey(cryptoProvider) {
    if (!cryptoProvider || typeof cryptoProvider.getRandomValues !== "function") {
      throw new Error("Secure random generation is required");
    }
    const bytes = new Uint8Array(16);
    cryptoProvider.getRandomValues(bytes);
    return Array.from(bytes, byte => byte.toString(16).padStart(2, "0")).join("");
  }

  function buildPublicSellOrderPayload(fields, idempotencyKey, turnstileToken) {
    const validated = validateSellCheckoutFields(fields);
    const key = String(idempotencyKey ?? "").trim();
    if (!/^[A-Za-z0-9_-]{12,128}$/.test(key)) {
      throw new TypeError("idempotencyKey must contain 12 to 128 safe identifier characters");
    }
    const token = String(turnstileToken ?? "").trim();
    if (token.length < 10 || token.length > 2048) {
      throw new TypeError("turnstileToken must contain 10 to 2048 characters");
    }
    return Object.freeze({
      idempotencyKey: key,
      requestedMecBaseUnits: validated.requestedMecBaseUnits,
      payoutRecipientAddress: validated.payoutRecipientAddress,
      expectedMeSenderAddress: validated.expectedMeSenderAddress,
      turnstileToken: token
    });
  }

  function getDepositInstructionState(response) {
    const ready = Boolean(
      response &&
      response.verificationEnabled === true &&
      typeof response.depositAddress === "string" &&
      response.depositAddress.trim().length > 0
    );
    return Object.freeze({
      ready,
      depositAddress: ready ? response.depositAddress.trim() : null
    });
  }

  function classifyPublicSellOrderResponse(httpStatus, response, language) {
    const isEnglish = language === "en";
    const messages = {
      sell_order_creation_disabled: isEnglish
        ? "Online MEC checkout is not available yet. Do not send MEC."
        : "Checkout MEC online belum tersedia. Jangan kirim MEC.",
      public_gateway_not_configured: isEnglish
        ? "The checkout service is not configured yet. Do not send MEC."
        : "Layanan checkout belum dikonfigurasi. Jangan kirim MEC.",
      turnstile_verification_failed: isEnglish
        ? "Security verification failed. Please try again."
        : "Verifikasi keamanan gagal. Silakan coba kembali.",
      turnstile_verification_unavailable: isEnglish
        ? "Security verification is temporarily unavailable. Please try again later."
        : "Verifikasi keamanan sementara tidak tersedia. Silakan coba lagi nanti.",
      rate_limit_exceeded: isEnglish
        ? "Too many attempts. Please wait before trying again."
        : "Terlalu banyak percobaan. Tunggu sebelum mencoba lagi.",
      me_sender_has_active_order: isEnglish
        ? "This ME sender address already has an active order."
        : "Alamat pengirim ME ini masih memiliki pesanan aktif.",
      idempotency_key_reused_with_different_order: isEnglish
        ? "The retry key was already used for different order details. Review the details and start again."
        : "Kunci percobaan ulang sudah digunakan untuk detail pesanan berbeda. Periksa detail lalu mulai kembali."
    };
    const error = response && typeof response.error === "string" ? response.error : "";
    if (!Number.isInteger(httpStatus) || httpStatus < 200 || httpStatus >= 300 || error) {
      return Object.freeze({
        kind: "error",
        error: error || "checkout_request_failed",
        message: messages[error] || (isEnglish
          ? "The order could not be created. Do not send MEC."
          : "Pesanan belum dapat dibuat. Jangan kirim MEC.")
      });
    }

    const orderId = response?.order?.orderId;
    const validOrderId = typeof orderId === "string" &&
      /^MEC-[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(orderId);
    const validCreation = response?.created === true || response?.idempotentReplay === true;
    if (!validOrderId || !validCreation || response?.payoutEnabled !== false) {
      return Object.freeze({
        kind: "error",
        error: "invalid_checkout_response",
        message: isEnglish
          ? "The checkout response could not be confirmed. Do not send MEC."
          : "Respons checkout belum dapat dipastikan. Jangan kirim MEC."
      });
    }

    const deposit = getDepositInstructionState(response);
    if (!deposit.ready) {
      return Object.freeze({
        kind: "deposit_blocked",
        orderId,
        depositAddress: null,
        message: isEnglish
          ? "The order exists, but deposit verification is not ready. Do not send MEC."
          : "Pesanan tercatat, tetapi verifikasi deposit belum siap. Jangan kirim MEC."
      });
    }
    return Object.freeze({
      kind: "ready",
      orderId,
      depositAddress: deposit.depositAddress,
      message: isEnglish
        ? "The order and deposit verification are ready."
        : "Pesanan dan verifikasi deposit siap."
    });
  }

  root.ElsGlobalSellCheckoutInput = Object.freeze({
    parseMecAmountToBaseUnits,
    validateSellCheckoutFields,
    createIdempotencyKey,
    buildPublicSellOrderPayload,
    getDepositInstructionState,
    classifyPublicSellOrderResponse
  });
})(typeof window !== "undefined" ? window : globalThis);
