/* ElsGlobal MEC -> USDT escrow checkout.
 * Staging quote creation only. Mainnet verification and payouts remain disabled
 * until the backend connectivity and explicit safety gates are approved.
 */
(function () {
  "use strict";

  const API_BASE = "https://elsglobal-mec-usdt-staging.ekaslhantue.workers.dev";
  const TURNSTILE_SITEKEY = "0x4AAAAAAGtkDxNF1HBFJaHc";
  const INTENT_STORAGE_KEY = "els_mec_escrow_intent_v1";
  const ORDER_STORAGE_KEY = "els_mec_escrow_order_v1";
  // In-memory fallbacks preserve idempotency during the current page session
  // when browser storage is unavailable or blocked.
  let volatileIntent = null;
  let volatileOrder = null;

  function byId(id) { return document.getElementById(id); }

  function ensureCheckoutFields() {
    const destinationField = byId("stablecoinDestAddress")?.closest(".field");
    if (!destinationField || byId("escrowExpectedSender")) return;

    const senderField = document.createElement("div");
    senderField.className = "field";
    senderField.style.marginTop = "10px";
    senderField.innerHTML = [
      '<label for="escrowExpectedSender">Alamat Pengirim MEC Mainnet (me1...)</label>',
      '<input id="escrowExpectedSender" type="text" inputmode="text" autocomplete="off" spellcheck="false" placeholder="Masukkan alamat ME Mainnet milik Anda (me1...)" />',
      '<div class="addr-live-hint">Alamat ini harus sama dengan alamat wallet yang akan mengirim MEC.</div>'
    ].join("");
    destinationField.insertAdjacentElement("afterend", senderField);

    const panel = document.createElement("section");
    panel.id = "mecEscrowOrderPanel";
    panel.className = "field";
    panel.style.cssText = "display:none;margin-top:12px;padding:14px;border:1px solid rgba(110,231,183,.35);border-radius:12px;background:rgba(16,185,129,.06)";
    panel.innerHTML = [
      '<strong style="display:block;margin-bottom:8px">Pesanan MEC → USDT (BEP-20)</strong>',
      '<div id="escrowTurnstileHost" style="margin:10px 0"></div>',
      '<div id="escrowOrderStatus" role="status" aria-live="polite" class="addr-live-hint">Menunggu pembuatan pesanan.</div>',
      '<div id="escrowOrderDetails" style="display:none;margin-top:10px">',
      '<div class="summary-row"><span>ID Pesanan</span><strong id="escrowOrderId"></strong></div>',
      '<div class="summary-row"><span>Jumlah MEC diminta</span><strong id="escrowRequestedMec"></strong></div>',
      '<div class="summary-row"><span>Biaya layanan (4%)</span><strong id="escrowFeeMec"></strong></div>',
      '<div class="summary-row"><span>Total MEC yang harus dikirim</span><strong id="escrowTotalMec" style="color:#6ee7b7"></strong></div>',
      '<div class="summary-row"><span>Kurs terkunci</span><strong id="escrowLockedRate"></strong></div>',
      '<div class="summary-row"><span>Kuotasi USDT</span><strong id="escrowLockedUsdt"></strong></div>',
      '<div id="escrowQuoteOnlyWarning" class="addr-live-hint" style="margin-top:10px;color:#fcd34d">PENTING: Ini hanya staging untuk menguji kuotasi pesanan. Jangan kirim MEC atau USDT. Alamat deposit dan verifikasi transfer belum tersedia.</div>',
      '<div id="escrowLiveTransferPanel" style="display:none;margin-top:12px">',
      '<div class="field"><label>Alamat deposit MEC Mainnet ElsGlobal</label><div class="addr-row"><code id="escrowDepositAddress" class="addr-code"></code><button type="button" id="escrowCopyDeposit" class="btn-copy">Salin</button></div></div>',
      '<div class="addr-live-hint" style="margin:8px 0;color:#fcd34d">Kirim hanya jumlah MEC yang tertera pada pesanan ini. Pastikan alamat pengirim sama dengan alamat ME yang didaftarkan.</div>',
      '<div class="field"><label for="escrowMeTxHash">TxHash transfer MEC Mainnet</label><input id="escrowMeTxHash" type="text" inputmode="text" autocomplete="off" spellcheck="false" maxlength="64" placeholder="64 karakter TxHash ME Mainnet"></div>',
      '<button type="button" id="escrowVerifyMeTx" class="btn-primary" style="margin-top:8px">Verifikasi Transfer MEC</button>',
      '<div id="escrowReceiptStatus" role="status" aria-live="polite" class="addr-live-hint" style="margin-top:8px"></div>',
      '</div>',
      '</div>'
    ].join("");
    senderField.insertAdjacentElement("afterend", panel);

    // Do not globally disable other stablecoin/network choices. The escrow
    // route validates its own supported asset/network at submission time.
  }

  let turnstileScriptPromise;
  function loadTurnstile() {
    if (window.turnstile) return Promise.resolve(window.turnstile);
    if (!turnstileScriptPromise) {
      turnstileScriptPromise = new Promise((resolve, reject) => {
        const existing = document.querySelector('script[data-els-turnstile="1"]');
        if (existing) {
          existing.addEventListener("load", () => resolve(window.turnstile), { once: true });
          existing.addEventListener("error", reject, { once: true });
          return;
        }
        const script = document.createElement("script");
        script.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
        script.async = true;
        script.defer = true;
        script.dataset.elsTurnstile = "1";
        script.onload = () => window.turnstile ? resolve(window.turnstile) : reject(new Error("turnstile_unavailable"));
        script.onerror = () => reject(new Error("turnstile_script_failed"));
        document.head.appendChild(script);
      });
    }
    return turnstileScriptPromise;
  }

  async function getTurnstileToken(action) {
    const turnstile = await loadTurnstile();
    const host = byId("escrowTurnstileHost");
    if (!host) throw new Error("turnstile_container_missing");
    host.style.display = "block";
    host.textContent = "Selesaikan pemeriksaan keamanan Cloudflare:";
    let widgetId;
    try {
      const token = await new Promise((resolve, reject) => {
        widgetId = turnstile.render(host, {
          sitekey: TURNSTILE_SITEKEY,
          action,
          callback: resolve,
          "error-callback": () => reject(new Error("turnstile_challenge_failed")),
          "expired-callback": () => reject(new Error("turnstile_token_expired")),
          "timeout-callback": () => reject(new Error("turnstile_timeout"))
        });
      });
      if (typeof token !== "string" || token.length < 10) throw new Error("turnstile_token_missing");
      return token;
    } finally {
      if (widgetId !== undefined) {
        try { turnstile.remove(widgetId); } catch (_) {}
      }
      host.textContent = "";
      host.style.display = "none";
    }
  }

  function mecToBaseUnits(value) {
    const raw = String(value ?? "").trim();
    if (!/^(?:0|[1-9][0-9]*)(?:\.[0-9]{1,6})?$/.test(raw)) {
      throw new Error("Jumlah MEC harus angka positif dengan maksimal 6 angka desimal.");
    }
    const [whole, fraction = ""] = raw.split(".");
    const units = BigInt(whole) * 1000000n + BigInt((fraction + "000000").slice(0, 6));
    if (units <= 0n) throw new Error("Jumlah MEC harus lebih besar dari nol.");
    return units.toString();
  }

  function formatBaseUnits(value, decimals, suffix) {
    const units = BigInt(String(value));
    const scale = 10n ** BigInt(decimals);
    const whole = units / scale;
    const fraction = (units % scale).toString().padStart(decimals, "0").replace(/0+$/, "");
    return whole.toString() + (fraction ? "." + fraction : "") + (suffix ? " " + suffix : "");
  }

  function getIdempotencyKey(intent) {
    try {
      const prior = JSON.parse(sessionStorage.getItem(INTENT_STORAGE_KEY) || "null");
      if (prior && prior.intent === intent && typeof prior.key === "string") {
        volatileIntent = { intent, key: prior.key };
        return prior.key;
      }
    } catch (_) {
      // Continue with the in-memory fallback when sessionStorage is unavailable.
    }
    if (volatileIntent && volatileIntent.intent === intent) return volatileIntent.key;
    const key = crypto.randomUUID();
    volatileIntent = { intent, key };
    try {
      sessionStorage.setItem(INTENT_STORAGE_KEY, JSON.stringify(volatileIntent));
    } catch (_) {
      // The key remains reusable until this page is closed or reloaded.
    }
    return key;
  }

  function setStatus(message, isError) {
    const status = byId("escrowOrderStatus");
    if (!status) return;
    status.textContent = message;
    status.style.color = isError ? "#fca5a5" : "";
  }

  async function createEscrowOrder() {
    const panel = byId("mecEscrowOrderPanel");
    const details = byId("escrowOrderDetails");
    const amountInput = byId("swapMecAmountInput");
    const recipientInput = byId("stablecoinDestAddress");
    const senderInput = byId("escrowExpectedSender");
    const button = byId("payBtn");
    if (!panel || !amountInput || !recipientInput || !senderInput) return;

    panel.style.display = "block";
    details.style.display = "none";
    const previousLabel = button?.textContent || "";
    if (button) { button.disabled = true; button.textContent = "Membuat pesanan..."; }

    try {
      if (typeof selectedStablecoinAsset !== "undefined" && selectedStablecoinAsset !== "USDT") {
        throw new Error("Saat ini jalur escrow hanya mendukung USDT BEP-20.");
      }
      const networkInput = byId("stablecoinNetwork");
      if (networkInput && networkInput.value !== "BEP-20 (BSC)") {
        throw new Error("Pilih jaringan USDT BEP-20 (BSC) untuk jalur escrow.");
      }
      const requestedMecBaseUnits = mecToBaseUnits(amountInput.value);
      const payoutRecipientAddress = recipientInput.value.trim();
      const expectedMeSenderAddress = senderInput.value.trim().toLowerCase();
      if (!/^0x[a-fA-F0-9]{40}$/.test(payoutRecipientAddress)) {
        throw new Error("Alamat penerima harus berupa alamat USDT BEP-20 yang valid (0x + 40 karakter).");
      }
      if (!/^me1[a-z0-9]{25,85}$/.test(expectedMeSenderAddress)) {
        throw new Error("Masukkan alamat pengirim ME Mainnet yang valid (me1...).");
      }

      const intent = JSON.stringify({ requestedMecBaseUnits, payoutRecipientAddress: payoutRecipientAddress.toLowerCase(), expectedMeSenderAddress });
      const idempotencyKey = getIdempotencyKey(intent);
      setStatus("Memverifikasi keamanan Cloudflare Turnstile...");
      const turnstileToken = await getTurnstileToken("create_order");
      setStatus("Mengirim permintaan ke Worker staging...");

      const response = await fetch(API_BASE + "/v1/public/orders", {
        method: "POST",
        headers: { "content-type": "application/json" },
        cache: "no-store",
        body: JSON.stringify({
          idempotencyKey,
          requestedMecBaseUnits,
          payoutRecipientAddress,
          expectedMeSenderAddress,
          turnstileToken
        })
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) {
        const messages = {
          origin_not_allowed: "Domain website belum diizinkan oleh Worker staging.",
          public_gateway_not_configured: "Gateway publik belum lengkap dikonfigurasi.",
          turnstile_verification_failed: "Pemeriksaan Turnstile gagal. Silakan coba lagi.",
          order_ledger_not_ready: "Database pesanan staging belum siap.",
          invalid_order_input: "Alamat atau data pesanan tidak valid."
        };
        throw new Error(messages[payload.error] || ("Worker menolak permintaan (" + (payload.error || response.status) + ")."));
      }
      const order = payload.order;
      if (!order || !order.orderId) throw new Error("Respons Worker tidak lengkap; pesanan tidak dapat ditampilkan.");
      const verificationEnabled = payload.verificationEnabled === true &&
        typeof payload.depositAddress === "string" && /^me1[a-z0-9]{25,85}$/.test(payload.depositAddress);
      // Persist only the order reference and non-secret verification state.
      // The deposit address stays in the live response/UI and is never written
      // to browser storage.
      volatileOrder = { order, verificationEnabled, payoutEnabled: false };
      try {
        sessionStorage.setItem(ORDER_STORAGE_KEY, JSON.stringify(volatileOrder));
      } catch (_) {
        // Keep the order available for this page session even if storage is blocked.
      }
      byId("escrowOrderId").textContent = order.orderId;
      byId("escrowRequestedMec").textContent = formatBaseUnits(order.requestedMecBaseUnits, 6, "MEC");
      byId("escrowFeeMec").textContent = formatBaseUnits(order.feeMecBaseUnits, 6, "MEC");
      byId("escrowTotalMec").textContent = formatBaseUnits(order.expectedTotalMecBaseUnits, 6, "MEC");
      byId("escrowLockedRate").textContent = "1 MEC = " + order.lockedRate + " USDT";
      byId("escrowLockedUsdt").textContent = formatBaseUnits(order.lockedUsdtBaseUnits, 18, "USDT");
      details.style.display = "block";
      const livePanel = byId("escrowLiveTransferPanel");
      const quoteWarning = byId("escrowQuoteOnlyWarning");
      if (verificationEnabled) {
        livePanel.style.display = "block";
        quoteWarning.style.display = "none";
        byId("escrowDepositAddress").textContent = payload.depositAddress;
        byId("escrowCopyDeposit").onclick = async function () {
          try {
            await navigator.clipboard.writeText(payload.depositAddress);
            this.textContent = "Tersalin";
          } catch (_) { this.textContent = "Gagal menyalin"; }
        };
      } else {
        livePanel.style.display = "none";
        quoteWarning.style.display = "block";
      }
      setStatus(verificationEnabled
        ? "Pesanan dibuat. Periksa kembali alamat dan jumlah sebelum mengirim MEC."
        : "Pesanan staging berhasil dibuat dan kuotasi terkunci. Verifikasi live belum aktif; jangan kirim MEC atau USDT.", false);
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "Gagal membuat pesanan.", true);
    } finally {
      if (button) { button.disabled = false; button.textContent = previousLabel || "Buat Pesanan"; }
    }
  }

  function restoreSavedOrder() {
    let saved;
    try { saved = JSON.parse(sessionStorage.getItem(ORDER_STORAGE_KEY) || "null"); }
    catch (_) { saved = volatileOrder; }
    if (!saved) saved = volatileOrder;
    const order = saved?.order;
    if (!order || typeof order.orderId !== "string" ||
        !/^MEC-[A-Za-z0-9-]{8,80}$/.test(order.orderId) ||
        !/^\d+$/.test(String(order.requestedMecBaseUnits || "")) ||
        !/^\d+$/.test(String(order.feeMecBaseUnits || "")) ||
        !/^\d+$/.test(String(order.expectedTotalMecBaseUnits || "")) ||
        !/^\d+$/.test(String(order.lockedUsdtBaseUnits || "")) ||
        typeof order.lockedRate !== "string") return;

    const panel = byId("mecEscrowOrderPanel");
    const details = byId("escrowOrderDetails");
    if (!panel || !details) return;
    panel.style.display = "block";
    details.style.display = "block";
    byId("escrowOrderId").textContent = order.orderId;
    byId("escrowRequestedMec").textContent = formatBaseUnits(order.requestedMecBaseUnits, 6, "MEC");
    byId("escrowFeeMec").textContent = formatBaseUnits(order.feeMecBaseUnits, 6, "MEC");
    byId("escrowTotalMec").textContent = formatBaseUnits(order.expectedTotalMecBaseUnits, 6, "MEC");
    byId("escrowLockedRate").textContent = "1 MEC = " + order.lockedRate + " USDT";
    byId("escrowLockedUsdt").textContent = formatBaseUnits(order.lockedUsdtBaseUnits, 18, "USDT");

    // Never trust a deposit address restored from browser storage. The address
    // is deliberately hidden after reload; the backend remains authoritative.
    const livePanel = byId("escrowLiveTransferPanel");
    const quoteWarning = byId("escrowQuoteOnlyWarning");
    if (saved.verificationEnabled === true) {
      livePanel.style.display = "block";
      const addressField = livePanel.querySelector(".field");
      const addressHint = livePanel.querySelector(".addr-live-hint");
      if (addressField) addressField.style.display = "none";
      if (addressHint) {
        addressHint.textContent = "Alamat deposit tidak dipulihkan dari penyimpanan browser. Jangan mengirim transfer baru dari halaman yang dimuat ulang.";
        addressHint.style.display = "block";
      }
      quoteWarning.style.display = "none";
      byId("escrowReceiptStatus").textContent = "Pesanan dipulihkan. Anda dapat mengirim TxHash transfer yang sudah dilakukan untuk diverifikasi; jangan mengirim transfer baru dari halaman ini.";
    } else {
      livePanel.style.display = "none";
      quoteWarning.style.display = "block";
    }
    setStatus("Pesanan sebelumnya dipulihkan dari sesi browser. Status pembayaran tetap harus dikonfirmasi oleh Worker.", false);
  }

  async function verifyEscrowMeTransfer() {
    const button = byId("escrowVerifyMeTx");
    const input = byId("escrowMeTxHash");
    const receiptStatus = byId("escrowReceiptStatus");
    if (!button || !input || !receiptStatus) return;
    let saved;
    try { saved = JSON.parse(sessionStorage.getItem(ORDER_STORAGE_KEY) || "null"); }
    catch (_) { saved = volatileOrder; }
    if (!saved) saved = volatileOrder;
    if (!saved?.order?.orderId || saved.verificationEnabled !== true) {
      receiptStatus.textContent = "Verifikasi transfer belum diaktifkan untuk pesanan ini. Jangan kirim MEC.";
      return;
    }
    const txHash = input.value.trim();
    if (!/^[A-Fa-f0-9]{64}$/.test(txHash)) {
      receiptStatus.textContent = "TxHash ME Mainnet harus terdiri dari 64 karakter heksadesimal.";
      return;
    }
    button.disabled = true;
    const priorLabel = button.textContent;
    button.textContent = "Memverifikasi...";
    receiptStatus.textContent = "Menjalankan pemeriksaan Turnstile dan verifikasi di Worker...";
    try {
      const turnstileToken = await getTurnstileToken("verify_mec");
      const response = await fetch(API_BASE + "/v1/public/orders/" +
        encodeURIComponent(saved.order.orderId) + "/verify-mec", {
        method: "POST",
        headers: { "content-type": "application/json" },
        cache: "no-store",
        body: JSON.stringify({ txHash, turnstileToken })
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) {
        const messages = {
          live_verification_disabled: "Verifikasi MEC Mainnet belum diaktifkan di Worker. Jangan kirim MEC.",
          public_gateway_not_configured: "Gateway verifikasi belum dikonfigurasi.",
          turnstile_verification_failed: "Pemeriksaan keamanan gagal. Muat ulang tantangan dan coba lagi.",
          me_chain_data_temporarily_unavailable: "Data ME Mainnet belum tersedia. Coba verifikasi kembali nanti.",
          mec_transfer_not_verified: "Transfer belum dapat diverifikasi. Periksa TxHash, jaringan, alamat pengirim, dan penerima.",
          order_not_found: "Pesanan tidak ditemukan.",
          transaction_already_used_or_order_changed: "TxHash sudah digunakan atau status pesanan berubah. Hubungi CS."
        };
        throw new Error(messages[payload.error] ||
          ("Verifikasi ditolak Worker (" + (payload.error || response.status) + ")."));
      }
      const statusLabels = {
        MENUNGGU_PEMBAYARAN: "Belum ada pembayaran yang tercatat.",
        MENUNGGU_VERIFIKASI: "Transfer tercatat dan menunggu pembayaran berikutnya atau pemeriksaan lanjutan.",
        JUMLAH_KURANG: "Jumlah MEC masih kurang. Sisa: " + formatBaseUnits(payload.remainingMecBaseUnits || "0", 6, "MEC"),
        TERVERIFIKASI: "Jumlah MEC telah diverifikasi oleh Worker. Payout USDT tetap manual.",
        PERLU_PENINJAUAN: "Transfer memerlukan pemeriksaan manual. Jangan kirim transfer tambahan sebelum mendapat arahan."
      };
      receiptStatus.textContent = (statusLabels[payload.status] || "Status dari Worker: " + String(payload.status || "tidak diketahui")) +
        " Total tercatat: " + formatBaseUnits(payload.cumulativeMecBaseUnits || "0", 6, "MEC") +
        ". Payout otomatis: nonaktif.";
    } catch (error) {
      receiptStatus.textContent = error instanceof Error ? error.message : "Verifikasi gagal.";
    } finally {
      button.disabled = false;
      button.textContent = priorLabel;
    }
  }

  function installProcessPaymentBridge() {
    const original = window.processPayment;
    if (typeof original !== "function" || original.__elsEscrowWrapped) return;
    const wrapped = async function () {
      if (typeof isStablecoinMode !== "undefined" && isStablecoinMode &&
          typeof activePaymentMethod !== "undefined" && activePaymentMethod === "mepass") {
        return createEscrowOrder();
      }
      return original.apply(this, arguments);
    };
    wrapped.__elsEscrowWrapped = true;
    window.processPayment = wrapped;
  }

  function init() {
    ensureCheckoutFields();
    restoreSavedOrder();
    installProcessPaymentBridge();
    const verifyButton = byId("escrowVerifyMeTx");
    if (verifyButton) verifyButton.addEventListener("click", verifyEscrowMeTransfer);
    const payButton = byId("payBtn");
    if (payButton) {
      payButton.addEventListener("click", function (event) {
        if (typeof isStablecoinMode !== "undefined" && isStablecoinMode &&
            typeof activePaymentMethod !== "undefined" && activePaymentMethod === "mepass") {
          event.preventDefault();
        }
      }, true);
    }
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init, { once: true });
  else init();
})();
