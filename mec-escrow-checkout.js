/* ElsGlobal MEC -> USDT escrow checkout.
 * Staging quote creation only. Mainnet verification and payouts remain disabled
 * until the backend connectivity and explicit safety gates are approved.
 */
(function () {
  "use strict";

  const API_BASE = "https://elsglobal-mec-usdt-staging.ekaslhantue.workers.dev";
  const TURNSTILE_SITEKEY = "0x4AAAAAAGpTZ6E6l8iyPIq7";
  const MAINNET_DEPOSIT_ADDRESS = "me1nrnq23purh95la5yfs9ghm5d9yxc0u5qzul4hc";
  const INTENT_STORAGE_KEY = "els_mec_escrow_intent_v1";
  const ORDER_STORAGE_KEY = "els_mec_escrow_order_v1";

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
      '<div class="field" style="margin-top:10px">',
      '<label>Alamat deposit MEC Mainnet ElsGlobal</label>',
      '<div class="addr-row"><code id="escrowDepositAddress" class="addr-code"></code><button type="button" id="escrowCopyDeposit" class="btn-copy">Salin</button></div>',
      '</div>',
      '<div class="addr-live-hint" style="margin-top:10px;color:#fcd34d">PENTING: Tahap staging ini hanya menguji pembuatan pesanan. Verifikasi Mainnet dan pembayaran USDT masih NONAKTIF. Jangan kirim MEC asli.</div>',
      '</div>'
    ].join("");
    senderField.insertAdjacentElement("afterend", panel);

    byId("escrowCopyDeposit").addEventListener("click", async function () {
      try {
        await navigator.clipboard.writeText(MAINNET_DEPOSIT_ADDRESS);
        this.textContent = "Tersalin";
      } catch (_) {
        this.textContent = "Gagal menyalin";
      }
    });

    const usdcButton = byId("btnCoinUsdc");
    if (usdcButton) {
      usdcButton.disabled = true;
      usdcButton.title = "Backend escrow saat ini hanya mendukung USDT BEP-20.";
      usdcButton.setAttribute("aria-disabled", "true");
    }
    const meNetworkOption = document.querySelector('.els-dd-option[data-net-value="ME Network (MEC)"]');
    if (meNetworkOption) {
      meNetworkOption.disabled = true;
      meNetworkOption.classList.add("is-disabled");
      meNetworkOption.setAttribute("aria-disabled", "true");
      meNetworkOption.title = "Jalur escrow hanya menerima pembayaran USDT BEP-20.";
    }
    const networkInput = byId("stablecoinNetwork");
    if (networkInput) networkInput.value = "BEP-20 (BSC)";
    if (typeof selectedStablecoinAsset !== "undefined") selectedStablecoinAsset = "USDT";
    if (typeof syncCustomWalletNetUi === "function") syncCustomWalletNetUi();
    if (byId("lblDestCoinTag")) byId("lblDestCoinTag").textContent = "USDT";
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
      if (prior && prior.intent === intent && typeof prior.key === "string") return prior.key;
      const key = crypto.randomUUID();
      sessionStorage.setItem(INTENT_STORAGE_KEY, JSON.stringify({ intent, key }));
      return key;
    } catch (_) {
      return crypto.randomUUID();
    }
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
      if (!order || !order.orderId || !payload.depositAddress) throw new Error("Respons Worker tidak lengkap; pesanan tidak dapat ditampilkan.");
      sessionStorage.setItem(ORDER_STORAGE_KEY, JSON.stringify({ order, depositAddress: payload.depositAddress, payoutEnabled: payload.payoutEnabled === true }));
      byId("escrowOrderId").textContent = order.orderId;
      byId("escrowRequestedMec").textContent = formatBaseUnits(order.requestedMecBaseUnits, 6, "MEC");
      byId("escrowFeeMec").textContent = formatBaseUnits(order.feeMecBaseUnits, 6, "MEC");
      byId("escrowTotalMec").textContent = formatBaseUnits(order.expectedTotalMecBaseUnits, 6, "MEC");
      byId("escrowLockedRate").textContent = "1 MEC = " + order.lockedRate + " USDT";
      byId("escrowLockedUsdt").textContent = formatBaseUnits(order.lockedUsdtBaseUnits, 18, "USDT");
      byId("escrowDepositAddress").textContent = payload.depositAddress;
      details.style.display = "block";
      setStatus("Pesanan staging berhasil dibuat dan kuotasi terkunci. Status pembayaran belum diverifikasi.", false);
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "Gagal membuat pesanan.", true);
    } finally {
      if (button) { button.disabled = false; button.textContent = previousLabel || "Buat Pesanan"; }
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
    installProcessPaymentBridge();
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
