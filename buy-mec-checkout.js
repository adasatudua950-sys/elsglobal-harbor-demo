/* ElsGlobal Buy MEC public checkout (staging integration).
 * This module is deliberately disabled until staging secrets and backend gates
 * have been reviewed. It never signs or broadcasts a transaction.
 */
(function () {
  "use strict";

  const BUY_MEC_CHECKOUT_ENABLED = false;
  const BUY_MEC_API_BASE = "https://elsglobal-mec-usdt-mainnet-staging.ekaslhantue.workers.dev";
  const BUY_MEC_TURNSTILE_SITE_KEY = "0x4AAAAAAGtkDxNF1HBFJaHc";
  const BUY_MEC_SESSION_KEY = "elsglobal_buy_mec_staging_order_v1";
  const BUY_MEC_PENDING_INTENT_KEY = "elsglobal_buy_mec_pending_intent_v1";
  const BUY_MEC_MIN_BASE_UNITS = 10000000n;
  const BUY_MEC_DECIMALS = 8;
  const STABLECOIN_DECIMALS = 18;

  let activeBuyOrder = null;
  let turnstileWidgetId = null;
  let isBuyRequestRunning = false;
  let lastStatusRefreshOrderId = "";
  let buyStatusPollTimer = null;

  function byId(id) {
    return document.getElementById(id);
  }

  function text(id, value) {
    const element = byId(id);
    if (element) element.textContent = value == null ? "" : String(value);
  }

  function isBuyDirection() {
    return typeof selectedStablecoinDirection !== "undefined" &&
      selectedStablecoinDirection === "buy";
  }

  function getPanel() {
    let panel = byId("buyMecCheckoutPanel");
    if (panel) return panel;

    const qrPanel = byId("mepassQrPanel");
    const qrFlex = qrPanel?.querySelector(".qr-flex");
    if (!qrPanel || !qrFlex) return null;

    panel = document.createElement("section");
    panel.id = "buyMecCheckoutPanel";
    panel.className = "hidden-ui";
    panel.setAttribute("aria-live", "polite");
    panel.style.cssText = "margin-top:12px;padding:12px;border:1px solid rgba(148,163,184,.35);border-radius:12px;background:rgba(15,23,42,.35);";
    panel.innerHTML = [
      '<strong id="buyMecCheckoutHeading" style="display:block;margin-bottom:8px;">Pesanan Beli MEC</strong>',
      '<p id="buyMecCheckoutStatus" class="note" style="margin:0 0 10px;">Checkout staging belum diaktifkan.</p>',
      '<div id="buyMecQuoteDetails" class="hidden-ui" style="display:grid;gap:7px;">',
      '  <div><span>Order ID: </span><code id="buyMecOrderId">-</code></div>',
      '  <div><span>Jumlah pembayaran: </span><strong id="buyMecPayAmount">-</strong></div>',
      '  <div><span>Alamat pembayaran BSC: </span><code id="buyMecPayAddress" style="overflow-wrap:anywhere;">-</code></div>',
      '  <div><span>Alamat penerima MEC: </span><code id="buyMecReceiveAddress" style="overflow-wrap:anywhere;">-</code></div>',
      '  <div><span>Harga terkunci: </span><strong id="buyMecLockedRate">-</strong></div>',
      '</div>',
      '<div id="buyMecTurnstileMount" style="margin-top:10px;"></div>',
      '<p id="buyMecManualPayoutNote" class="note hidden-ui" style="margin:10px 0 0;">Pembayaran BSC diverifikasi secara baca-saja. Pengiriman MEC dilakukan manual oleh admin; tidak ada payout otomatis.</p>'
    ].join("");
    qrFlex.insertAdjacentElement("afterend", panel);
    return panel;
  }

  function parseDecimalToBaseUnits(value, decimals) {
    const raw = String(value == null ? "" : value).trim();
    if (!/^[0-9]+(?:\.[0-9]+)?$/.test(raw)) throw new Error("invalid_amount");
    const parts = raw.split(".");
    const fraction = parts[1] || "";
    if (fraction.length > decimals) throw new Error("too_many_decimals");
    const whole = parts[0].replace(/^0+(?=\d)/, "");
    const units = BigInt(whole) * (10n ** BigInt(decimals)) +
      BigInt((fraction + "0".repeat(decimals)).slice(0, decimals) || "0");
    return units.toString();
  }

  function formatBaseUnits(value, decimals) {
    const units = BigInt(String(value));
    const scale = 10n ** BigInt(decimals);
    const whole = units / scale;
    const fraction = String(units % scale).padStart(decimals, "0").replace(/0+$/, "");
    return fraction ? whole.toString() + "." + fraction : whole.toString();
  }

  function createIdempotencyKey() {
    if (window.crypto?.randomUUID) return "buy-mec-" + window.crypto.randomUUID();
    const bytes = new Uint8Array(24);
    window.crypto.getRandomValues(bytes);
    return "buy-mec-" + Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
  }

  function getPendingCreateIntent(fields) {
    try {
      const saved = sessionStorage.getItem(BUY_MEC_PENDING_INTENT_KEY);
      if (saved) {
        const previous = JSON.parse(saved);
        if (previous && previous.requestedMecBaseUnits === fields.requestedMecBaseUnits &&
            previous.stablecoinSymbol === fields.stablecoinSymbol &&
            previous.expectedBscSenderAddress === fields.expectedBscSenderAddress &&
            previous.expectedMeRecipientAddress === fields.expectedMeRecipientAddress &&
            typeof previous.idempotencyKey === "string") return previous;
      }
    } catch (_) {}
    const intent = { ...fields, idempotencyKey: createIdempotencyKey() };
    try { sessionStorage.setItem(BUY_MEC_PENDING_INTENT_KEY, JSON.stringify(intent)); } catch (_) {}
    return intent;
  }

  function clearPendingCreateIntent() {
    try { sessionStorage.removeItem(BUY_MEC_PENDING_INTENT_KEY); } catch (_) {}
  }

  function saveActiveOrder() {
    try {
      if (activeBuyOrder) sessionStorage.setItem(BUY_MEC_SESSION_KEY, JSON.stringify(activeBuyOrder));
      else sessionStorage.removeItem(BUY_MEC_SESSION_KEY);
    } catch (_) {}
  }

  function restoreActiveOrder() {
    try {
      const saved = sessionStorage.getItem(BUY_MEC_SESSION_KEY);
      if (!saved) return;
      const parsed = JSON.parse(saved);
      if (parsed && typeof parsed.orderId === "string" && /^BUY-MEC-[A-Za-z0-9-]{36}$/.test(parsed.orderId)) {
        activeBuyOrder = parsed;
      }
    } catch (_) {
      activeBuyOrder = null;
    }
  }

  function setHashRowVisible(visible) {
    const hashRow = byId("manualTxHash")?.closest(".hash-row");
    if (hashRow) hashRow.classList.toggle("hidden-ui", !visible);
    const hashInput = byId("manualTxHash");
    if (hashInput) hashInput.required = Boolean(visible);
  }

  function populateOrderDetails(order) {
    if (!order) return;
    text("buyMecOrderId", order.orderId);
    if (typeof order.expectedStablecoinBaseUnits === "string" && order.paymentToken) {
      text("buyMecPayAmount", formatBaseUnits(order.expectedStablecoinBaseUnits, STABLECOIN_DECIMALS) + " " + order.paymentToken);
    }
    text("buyMecPayAddress", order.paymentAddress);
    text("buyMecReceiveAddress", order.receiveAddress);
    text("buyMecLockedRate", order.lockedRate + " USD/MEC");
  }

  function updateBuyUi() {
    const panel = getPanel();
    if (!panel) return;
    const isBuy = isBuyDirection();
    const qrFlex = byId("mepassQrPanel")?.querySelector(".qr-flex");
    panel.classList.toggle("hidden-ui", !isBuy);

    if (!isBuy) {
      if (qrFlex) qrFlex.classList.remove("hidden-ui");
      setHashRowVisible(true);
      return;
    }

    const hasOrder = Boolean(activeBuyOrder);
    if (qrFlex) qrFlex.classList.toggle("hidden-ui", !hasOrder);
    if (hasOrder) {
      populateOrderDetails(activeBuyOrder);
      if (BUY_MEC_CHECKOUT_ENABLED && lastStatusRefreshOrderId !== activeBuyOrder.orderId) {
        lastStatusRefreshOrderId = activeBuyOrder.orderId;
        refreshActiveBuyOrderStatus();
      }
      if (BUY_MEC_CHECKOUT_ENABLED) startBuyStatusPolling();
    }
    setHashRowVisible(hasOrder && activeBuyOrder.status !== "PEMBAYARAN_TERVERIFIKASI" &&
      activeBuyOrder.status !== "SELESAI");
    const details = byId("buyMecQuoteDetails");
    if (details) details.classList.toggle("hidden-ui", !hasOrder);
    const payoutNote = byId("buyMecManualPayoutNote");
    if (payoutNote) payoutNote.classList.toggle("hidden-ui", !hasOrder);

    if (!BUY_MEC_CHECKOUT_ENABLED) {
      text("buyMecCheckoutStatus", "Checkout Beli MEC staging masih dikunci. Tidak ada pesanan atau transaksi yang akan dibuat.");
      const payBtn = byId("payBtn");
      if (payBtn) payBtn.textContent = currentLang === "en" ? "Buy MEC (staging locked)" : "Beli MEC (staging terkunci)";
      return;
    }

    if (hasOrder) {
      text("buyMecCheckoutStatus", activeBuyOrder.status === "PEMBAYARAN_TERVERIFIKASI"
        ? "Pembayaran BSC terverifikasi. Menunggu pengiriman MEC manual oleh admin."
        : activeBuyOrder.status === "SELESAI"
          ? "Pesanan selesai."
          : "Pesanan dibuat. Kirim nominal tepat ke alamat BSC di atas, lalu masukkan Tx Hash untuk verifikasi.");
      const payBtn = byId("payBtn");
      if (payBtn) payBtn.textContent = activeBuyOrder.status === "PEMBAYARAN_TERVERIFIKASI" || activeBuyOrder.status === "SELESAI"
        ? (currentLang === "en" ? "Payment verified" : "Pembayaran terverifikasi")
        : (currentLang === "en" ? "Verify BSC payment" : "Verifikasi pembayaran BSC");
    } else {
      text("buyMecCheckoutStatus", "Buat pesanan terlebih dahulu. Worker akan mengunci nominal pembayaran dan alamat tujuan.");
      const payBtn = byId("payBtn");
      if (payBtn) payBtn.textContent = currentLang === "en" ? "Create Buy MEC order" : "Buat pesanan Beli MEC";
    }
  }

  async function waitForTurnstile() {
    for (let attempt = 0; attempt < 60; attempt += 1) {
      if (window.turnstile && typeof window.turnstile.render === "function") return window.turnstile;
      await new Promise((resolve) => setTimeout(resolve, 200));
    }
    throw new Error("turnstile_script_unavailable");
  }

  async function getTurnstileToken(action) {
    const api = await waitForTurnstile();
    const mount = byId("buyMecTurnstileMount");
    if (!mount) throw new Error("turnstile_mount_missing");
    mount.replaceChildren();

    return await new Promise((resolve, reject) => {
      let settled = false;
      const finish = (error, token) => {
        if (settled) return;
        settled = true;
        clearTimeout(timeoutId);
        try {
          if (turnstileWidgetId !== null) api.remove(turnstileWidgetId);
        } catch (_) {}
        turnstileWidgetId = null;
        mount.replaceChildren();
        if (error) reject(error);
        else resolve(token);
      };
      const timeoutId = setTimeout(() => finish(new Error("turnstile_timeout")), 120000);
      try {
        turnstileWidgetId = api.render(mount, {
          sitekey: BUY_MEC_TURNSTILE_SITE_KEY,
          action,
          execution: "execute",
          appearance: "interaction-only",
          callback: (token) => finish(null, token),
          "error-callback": () => finish(new Error("turnstile_challenge_failed")),
          "expired-callback": () => finish(new Error("turnstile_token_expired"))
        });
        api.execute(turnstileWidgetId);
      } catch (error) {
        finish(error instanceof Error ? error : new Error("turnstile_render_failed"));
      }
    });
  }

  async function publicRequest(path, method, body) {
    const response = await fetch(BUY_MEC_API_BASE + path, {
      method,
      headers: body ? { "content-type": "application/json" } : {},
      cache: "no-store",
      body: body ? JSON.stringify(body) : undefined
    });
    let data = {};
    try { data = await response.json(); } catch (_) {}
    if (!response.ok) {
      const error = new Error(typeof data.error === "string" ? data.error : "request_failed");
      error.status = response.status;
      error.payload = data;
      throw error;
    }
    return data;
  }

  function showBuyError(error) {
    const code = error && typeof error.message === "string" ? error.message : "request_failed";
    const messages = {
      buy_mec_disabled: "Checkout Beli MEC belum diaktifkan pada Worker staging. Tidak ada transaksi yang dibuat.",
      public_gateway_not_configured: "Konfigurasi gateway publik staging belum lengkap. Hubungi admin; jangan kirim pembayaran.",
      turnstile_verification_failed: "Pemeriksaan keamanan gagal. Muat ulang tantangan lalu coba kembali.",
      turnstile_verification_unavailable: "Layanan pemeriksaan keamanan sedang tidak tersedia. Jangan kirim pembayaran.",
      invalid_buy_order_input: "Alamat pengirim BSC, alamat penerima ME, atau nominal tidak valid.",
      buy_order_conflict: "Alamat pengirim BSC masih memiliki pesanan Beli MEC aktif.",
      rate_limit_exceeded: "Terlalu banyak percobaan. Tunggu sebentar sebelum mencoba lagi.",
      bsc_payment_pending: "Transaksi ditemukan, tetapi konfirmasi BSC belum mencukupi. Coba verifikasi kembali nanti.",
      bsc_payment_not_verified: "Pembayaran belum cocok dengan nominal, token, alamat, atau jaringan pesanan.",
      buy_payment_conflict: "Tx Hash sudah dipakai atau pesanan tidak lagi memenuhi syarat verifikasi."
    };
    const message = messages[code] || (currentLang === "en"
      ? "Buy MEC request failed (" + code + "). No automatic payout was performed."
      : "Permintaan Beli MEC gagal (" + code + "). Tidak ada payout otomatis.");
    showElsAlert(
      currentLang === "en" ? "Buy MEC staging" : "Beli MEC staging",
      message,
      { type: "warning", okLabel: t("modalOkLabel") }
    );
  }

  function renderCreatedOrder(order) {
    activeBuyOrder = order;
    saveActiveOrder();
    populateOrderDetails(order);
    text("merchantAddrDisplay", order.paymentAddress);
    text("qrTitleText", order.paymentToken + " BEP-20 payment address (ElsGlobal)");
    text("qrSendPrefix", currentLang === "en" ? "Send exactly" : "Kirim tepat");
    text("qrSendSuffix", currentLang === "en"
      ? "via BSC BEP-20. Only pay after checking the locked amount and order ID."
      : "melalui BSC BEP-20. Bayar hanya setelah memeriksa nominal terkunci dan Order ID.");
    const amountLabel = byId("qrAmountLabel");
    if (amountLabel) amountLabel.textContent = formatBaseUnits(order.expectedStablecoinBaseUnits, STABLECOIN_DECIMALS) + " " + order.paymentToken;
    if (typeof updateMerchantQrImage === "function") updateMerchantQrImage(order.paymentAddress);
    const hashInput = byId("manualTxHash");
    if (hashInput) {
      hashInput.value = "";
      hashInput.placeholder = currentLang === "en" ? "Paste BSC payment transaction hash (0x...)" : "Tempel Tx Hash pembayaran BSC (0x...)";
    }
    const details = byId("buyMecQuoteDetails");
    if (details) details.classList.remove("hidden-ui");
    const payoutNote = byId("buyMecManualPayoutNote");
    if (payoutNote) payoutNote.classList.remove("hidden-ui");
    text("buyMecCheckoutStatus", "Pesanan terkunci. Pastikan jaringan BSC, token, nominal, dan alamat pembayaran benar sebelum mengirim.");
    updateBuyUi();
  }

  async function createBuyOrder() {
    const amountInput = byId("buyUsdtAmountInput");
    const senderInput = byId("stablecoinSenderAddress");
    const recipientInput = byId("stablecoinDestAddress");
    const requestedMecBaseUnits = parseDecimalToBaseUnits(amountInput?.value, BUY_MEC_DECIMALS);
    if (BigInt(requestedMecBaseUnits) < BUY_MEC_MIN_BASE_UNITS) throw new Error("minimum_mec_amount_not_met");

    const expectedBscSenderAddress = String(senderInput?.value || "").trim();
    const expectedMeRecipientAddress = String(recipientInput?.value || "").trim();
    if (!/^0x[a-fA-F0-9]{40}$/.test(expectedBscSenderAddress)) throw new Error("invalid_bsc_sender_address");
    if (typeof isValidSwapDestinationAddress !== "function" ||
        !isValidSwapDestinationAddress(expectedMeRecipientAddress, "ME Network (MEC)")) {
      throw new Error("invalid_me_recipient_address");
    }

    const intent = getPendingCreateIntent({
      requestedMecBaseUnits,
      stablecoinSymbol: selectedStablecoinAsset,
      expectedBscSenderAddress,
      expectedMeRecipientAddress
    });
    const turnstileToken = await getTurnstileToken("create_buy_order");
    const result = await publicRequest("/v1/public/buy-orders", "POST", {
      idempotencyKey: intent.idempotencyKey,
      requestedMecBaseUnits: intent.requestedMecBaseUnits,
      stablecoinSymbol: intent.stablecoinSymbol,
      expectedBscSenderAddress: intent.expectedBscSenderAddress,
      expectedMeRecipientAddress: intent.expectedMeRecipientAddress,
      turnstileToken
    });

    if (!result || typeof result.orderId !== "string" ||
        typeof result.expectedStablecoinBaseUnits !== "string" ||
        typeof result.paymentAddress !== "string" || typeof result.receiveAddress !== "string") {
      throw new Error("invalid_order_response");
    }
    clearPendingCreateIntent();
    renderCreatedOrder(result);
  }

  function startBuyStatusPolling() {
    if (!activeBuyOrder?.orderId || !BUY_MEC_CHECKOUT_ENABLED || buyStatusPollTimer !== null) return;
    buyStatusPollTimer = setInterval(async () => {
      if (!activeBuyOrder?.orderId) return;
      await refreshActiveBuyOrderStatus();
      if (activeBuyOrder && ["SELESAI", "CANCELLED", "EXPIRED"].includes(activeBuyOrder.status)) {
        clearInterval(buyStatusPollTimer);
        buyStatusPollTimer = null;
      }
    }, 30000);
  }

  async function refreshActiveBuyOrderStatus() {
    if (!activeBuyOrder?.orderId) return;
    try {
      const result = await publicRequest("/v1/public/buy-orders/" + encodeURIComponent(activeBuyOrder.orderId) + "/status", "GET", null);
      if (result && typeof result.status === "string") {
        activeBuyOrder.status = result.status;
        saveActiveOrder();
        updateBuyUi();
      }
    } catch (_) {
      // Status lookup is read-only and may be temporarily unavailable; keep the last saved state.
    }
  }

  async function verifyBuyPayment() {
    const hash = String(byId("manualTxHash")?.value || "").trim();
    if (!/^0x[a-fA-F0-9]{64}$/.test(hash)) throw new Error("invalid_bsc_tx_hash");
    const turnstileToken = await getTurnstileToken("verify_buy_bsc");
    const result = await publicRequest(
      "/v1/public/buy-orders/" + encodeURIComponent(activeBuyOrder.orderId) + "/verify-bsc",
      "POST",
      { txHash: hash, turnstileToken }
    );
    if (result?.verified === true) {
      activeBuyOrder.status = result.status || "PEMBAYARAN_TERVERIFIKASI";
      saveActiveOrder();
      text("buyMecCheckoutStatus", "Pembayaran BSC terverifikasi. Pengiriman MEC tetap dilakukan manual oleh admin.");
      const hashInput = byId("manualTxHash");
      if (hashInput) hashInput.value = "";
      updateBuyUi();
      return;
    }
    throw new Error("bsc_payment_not_verified");
  }

  async function processBuyMecCheckout() {
    if (!BUY_MEC_CHECKOUT_ENABLED) {
      showElsAlert(
        currentLang === "en" ? "Buy MEC staging is locked" : "Beli MEC staging masih terkunci",
        currentLang === "en"
          ? "The staging checkout is intentionally disabled while backend security configuration is being completed. Do not send USDT or USDC."
          : "Checkout staging sengaja dinonaktifkan selama konfigurasi keamanan backend diselesaikan. Jangan kirim USDT atau USDC.",
        { type: "warning", okLabel: t("modalOkLabel") }
      );
      return;
    }
    if (isBuyRequestRunning) return;
    if (activeBuyOrder && ["PEMBAYARAN_TERVERIFIKASI", "SELESAI"].includes(activeBuyOrder.status)) {
      showElsAlert(
        currentLang === "en" ? "Payment status" : "Status pembayaran",
        currentLang === "en" ? "Payment is already verified. MEC delivery is handled manually by admin." : "Pembayaran sudah terverifikasi. Pengiriman MEC ditangani manual oleh admin.",
        { type: "info", okLabel: t("modalOkLabel") }
      );
      return;
    }

    const payBtn = byId("payBtn");
    isBuyRequestRunning = true;
    if (payBtn) {
      payBtn.disabled = true;
      payBtn.textContent = currentLang === "en" ? "Please wait..." : "Mohon tunggu...";
    }
    try {
      if (activeBuyOrder) await verifyBuyPayment();
      else await createBuyOrder();
    } catch (error) {
      showBuyError(error);
    } finally {
      isBuyRequestRunning = false;
      if (payBtn) payBtn.disabled = false;
      updateBuyUi();
    }
  }

  function installOverrides() {
    const originalProcessPayment = window.processPayment;
    if (typeof originalProcessPayment === "function") {
      window.processPayment = async function (...args) {
        if (isBuyDirection()) return processBuyMecCheckout();
        return originalProcessPayment.apply(this, args);
      };
    }

    const originalCopyMerchantAddress = window.copyMerchantAddress;
    if (typeof originalCopyMerchantAddress === "function") {
      window.copyMerchantAddress = async function (...args) {
        if (!isBuyDirection()) return originalCopyMerchantAddress.apply(this, args);
        if (!activeBuyOrder?.paymentAddress) {
          showElsAlert(
            currentLang === "en" ? "Create an order first" : "Buat pesanan terlebih dahulu",
            currentLang === "en" ? "The payment address and exact amount appear only after the Worker creates a locked quote. Do not send funds before that." : "Alamat pembayaran dan nominal tepat baru ditampilkan setelah Worker membuat pesanan dengan nominal terkunci. Jangan kirim dana sebelumnya.",
            { type: "warning", okLabel: t("modalOkLabel") }
          );
          return;
        }
        const ok = await copyTextSafe(activeBuyOrder.paymentAddress);
        const button = byId("copyAddrBtn");
        if (button) {
          const previous = t("copyBtn");
          button.textContent = ok ? t("copiedBtn") : t("copyFailedBtn");
          setTimeout(() => { button.textContent = previous; }, 1800);
        }
      };
    }

    const originalUpdateManualExchangeUi = window.updateManualExchangeUi;
    if (typeof originalUpdateManualExchangeUi === "function") {
      window.updateManualExchangeUi = function (...args) {
        const result = originalUpdateManualExchangeUi.apply(this, args);
        updateBuyUi();
        return result;
      };
    }
    updateBuyUi();
  }

  restoreActiveOrder();
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", installOverrides, { once: true });
  } else {
    installOverrides();
  }
})();
