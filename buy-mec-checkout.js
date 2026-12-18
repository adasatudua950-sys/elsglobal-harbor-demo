/* ElsGlobal Buy MEC checkout.
 * Customer pays USDT/USDC on BSC BEP-20 and receives MEC on ME Network.
 * The browser never signs or broadcasts a transaction. Backend flags remain
 * authoritative; if Buy MEC is disabled, no payment address is displayed.
 */
(function () {
  "use strict";

  // Supply these only after the staging Worker URL and Turnstile public sitekey are verified.
  // Missing configuration fails closed and never exposes a payment destination.
  const BUY_CONFIG = window.ELSGLOBAL_BUY_MEC_CONFIG || {};
  const API_BASE = typeof BUY_CONFIG.apiBase === "string" ? BUY_CONFIG.apiBase.replace(/\/$/, "") : "";
  const TURNSTILE_SITEKEY = typeof BUY_CONFIG.turnstileSitekey === "string" ? BUY_CONFIG.turnstileSitekey : "";
  const EXPECTED_TOKEN_CONTRACTS = {
    USDT: "0x55d398326f99059ff775485246999027b3197955",
    USDC: "0x8ac76a51cc950d9822d68b83fe1ad97b32cd580d"
  };
  const STORAGE_KEY = "els_buy_mec_order_v1";
  const INTENT_KEY = "els_buy_mec_intent_v1";
  const byId = (id) => document.getElementById(id);

  function toMecBaseUnits(value) {
    const raw = String(value || "").trim();
    if (!/^(?:0|[1-9][0-9]*)(?:\.[0-9]{1,8})?$/.test(raw)) {
      throw new Error("Jumlah MEC harus positif dan maksimal 8 angka desimal.");
    }
    const [whole, fraction = ""] = raw.split(".");
    const units = BigInt(whole) * 100000000n + BigInt((fraction + "00000000").slice(0, 8));
    if (units <= 0n) throw new Error("Jumlah MEC harus lebih besar dari nol.");
    return units.toString();
  }

  function formatUnits(value, decimals, symbol) {
    const units = BigInt(String(value));
    const scale = 10n ** BigInt(decimals);
    const whole = units / scale;
    const fraction = (units % scale).toString().padStart(decimals, "0").replace(/0+$/, "");
    return whole.toString() + (fraction ? "." + fraction : "") + (symbol ? " " + symbol : "");
  }

  function setStatus(message, error) {
    const el = byId("buyMecStatus");
    if (!el) return;
    el.textContent = message;
    el.style.color = error ? "#fca5a5" : "";
  }

  let turnstilePromise;
  async function getTurnstileToken(action) {
    if (!TURNSTILE_SITEKEY) throw new Error("Konfigurasi Turnstile staging belum diverifikasi. Jangan mengirim pembayaran.");
    if (!window.turnstile) {
      if (!turnstilePromise) {
        turnstilePromise = new Promise((resolve, reject) => {
          const script = document.createElement("script");
          script.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
          script.async = true;
          script.defer = true;
          script.onload = () => window.turnstile ? resolve(window.turnstile) : reject(new Error("Turnstile tidak tersedia."));
          script.onerror = () => reject(new Error("Gagal memuat pemeriksaan keamanan."));
          document.head.appendChild(script);
        });
      }
      await turnstilePromise;
    }
    const host = byId("buyMecTurnstile");
    if (!host) throw new Error("Area pemeriksaan keamanan tidak tersedia.");
    host.hidden = false;
    let widgetId;
    try {
      return await new Promise((resolve, reject) => {
        widgetId = window.turnstile.render(host, {
          sitekey: TURNSTILE_SITEKEY,
          action,
          callback: resolve,
          "error-callback": () => reject(new Error("Pemeriksaan keamanan gagal. Coba lagi.")),
          "expired-callback": () => reject(new Error("Token keamanan kedaluwarsa. Coba lagi."))
        });
      });
    } finally {
      if (widgetId !== undefined) {
        try { window.turnstile.remove(widgetId); } catch (_) {}
      }
      host.replaceChildren();
      host.hidden = true;
    }
  }

  function getIdempotencyKey(intent) {
    try {
      const old = JSON.parse(sessionStorage.getItem(INTENT_KEY) || "null");
      if (old && old.intent === intent && typeof old.key === "string") return old.key;
      const key = crypto.randomUUID();
      sessionStorage.setItem(INTENT_KEY, JSON.stringify({ intent, key }));
      return key;
    } catch (_) {
      return crypto.randomUUID();
    }
  }

  function renderOrder(order) {
    if (!order || typeof order.orderId !== "string" ||
        !/^BUY-MEC-[A-Za-z0-9-]{8,80}$/.test(order.orderId) ||
        !["USDT", "USDC"].includes(order.paymentToken) ||
        order.paymentNetwork !== "BSC BEP-20" || Number(order.paymentChainId) !== 56 ||
        String(order.paymentTokenContract || "").toLowerCase() !== EXPECTED_TOKEN_CONTRACTS[order.paymentToken] ||
        order.receiveNetwork !== "ME Network Mainnet" ||
        !/^\d+$/.test(String(order.expectedStablecoinBaseUnits || "")) ||
        !/^\d+$/.test(String(order.requestedMecBaseUnits || "")) ||
        !/^0x[a-fA-F0-9]{40}$/.test(String(order.paymentAddress || "")) ||
        !/^me1[a-z0-9]{25,85}$/.test(String(order.receiveAddress || "")) ||
        typeof order.lockedRate !== "string") return false;

    byId("buyMecOrderId").textContent = order.orderId;
    byId("buyMecPayAsset").textContent = order.paymentToken + " — " + order.paymentNetwork + " (Chain ID " + order.paymentChainId + ")";
    byId("buyMecTokenContract").textContent = order.paymentTokenContract;
    byId("buyMecPayAmount").textContent = formatUnits(order.expectedStablecoinBaseUnits, 18, order.paymentToken);
    byId("buyMecPayAddress").textContent = order.paymentAddress;
    byId("buyMecReceiveAmount").textContent = formatUnits(order.requestedMecBaseUnits, 8, "MEC");
    byId("buyMecReceiveAddress").textContent = order.receiveAddress;
    byId("buyMecRate").textContent = "1 MEC = " + order.lockedRate + " " + order.paymentToken;
    byId("buyMecOrderDetails").hidden = false;
    byId("buyMecVerifyPanel").hidden = false;
    byId("buyMecDisabledNotice").hidden = true;
    return true;
  }

  let statusPollTimer = null;

  async function refreshOrderStatus() {
    if (!API_BASE) return;
    let saved;
    try { saved = JSON.parse(sessionStorage.getItem(STORAGE_KEY) || "null"); } catch (_) { return; }
    if (!saved || typeof saved.orderId !== "string") return;
    try {
      const response = await fetch(API_BASE + "/v1/public/buy-orders/" + encodeURIComponent(saved.orderId) + "/status", {
        method: "GET", cache: "no-store", headers: { accept: "application/json" }
      });
      if (!response.ok) return;
      const status = await response.json();
      if (status.txHash && byId("buyMecTxHash") && !byId("buyMecTxHash").value) byId("buyMecTxHash").value = status.txHash;
      if (status.status === "PEMBAYARAN_TERVERIFIKASI") {
        setStatus("Pembayaran terdeteksi otomatis dan terverifikasi di BSC (" + String(status.confirmations || "12") + " konfirmasi). MEC masih menunggu pengiriman manual admin.");
        if (statusPollTimer) clearInterval(statusPollTimer);
        statusPollTimer = null;
      } else if (status.status === "PERLU_PENINJAUAN") {
        setStatus("Pembayaran terdeteksi tetapi memerlukan pemeriksaan admin. Jangan mengirim pembayaran ulang.", true);
        if (statusPollTimer) clearInterval(statusPollTimer);
        statusPollTimer = null;
      } else if (status.status === "MENUNGGU_PEMBAYARAN") {
        setStatus("Menunggu pembayaran. Sistem akan memeriksa transfer BSC secara otomatis; Tx Hash manual tetap tersedia sebagai cadangan.");
      }
    } catch (_) { /* A temporary status endpoint outage must not erase the saved order. */ }
  }

  function startStatusPolling() {
    if (statusPollTimer) clearInterval(statusPollTimer);
    statusPollTimer = null;
    if (!API_BASE) return;
    refreshOrderStatus();
    statusPollTimer = setInterval(refreshOrderStatus, 15000);
  }
  function restoreOrder() {
    try {
      const saved = JSON.parse(sessionStorage.getItem(STORAGE_KEY) || "null");
      if (saved && renderOrder(saved)) {
        setStatus("Pesanan sebelumnya dipulihkan. Sistem akan memantau status pembayaran; Tx Hash manual tetap tersedia sebagai cadangan.");
        startStatusPolling();
      }
    } catch (_) {}
  }

  async function createOrder() {
    const button = byId("buyMecCreate");
    const prior = button.textContent;
    button.disabled = true;
    button.textContent = "Membuat kuotasi...";
    setStatus("Menyiapkan kuotasi dan pemeriksaan keamanan...");
    try {
      if (!API_BASE || !TURNSTILE_SITEKEY) throw new Error("Koneksi Worker staging dan kunci Turnstile belum diverifikasi. Kuotasi belum tersedia; jangan mengirim USDT/USDC.");
      const requestedMecBaseUnits = toMecBaseUnits(byId("buyMecAmount").value);
      const stablecoinSymbol = byId("buyMecAsset").value;
      const expectedBscSenderAddress = byId("buyMecBscSender").value.trim();
      const expectedMeRecipientAddress = byId("buyMecMeRecipient").value.trim();
      if (!/^0x[a-fA-F0-9]{40}$/.test(expectedBscSenderAddress)) {
        throw new Error("Alamat pengirim USDT/USDC BSC harus berformat 0x + 40 karakter heksadesimal.");
      }
      if (!/^me1[a-z0-9]{25,85}$/.test(expectedMeRecipientAddress)) {
        throw new Error("Alamat penerima MEC harus menggunakan format ME Network (me1...).");
      }
      const intent = JSON.stringify({
        requestedMecBaseUnits, stablecoinSymbol,
        expectedBscSenderAddress: expectedBscSenderAddress.toLowerCase(),
        expectedMeRecipientAddress
      });
      const idempotencyKey = getIdempotencyKey(intent);
      const turnstileToken = await getTurnstileToken("create_buy_order");
      const response = await fetch(API_BASE + "/v1/public/buy-orders", {
        method: "POST",
        headers: { "content-type": "application/json" },
        cache: "no-store",
        body: JSON.stringify({
          idempotencyKey, requestedMecBaseUnits, stablecoinSymbol,
          expectedBscSenderAddress, expectedMeRecipientAddress, turnstileToken
        })
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) {
        if (payload.error === "buy_mec_disabled") byId("buyMecDisabledNotice").hidden = false;
        const errors = {
          buy_mec_disabled: "Fitur Beli MEC masih dinonaktifkan untuk pengujian. Jangan mengirim USDT/USDC.",
          public_gateway_not_configured: "Gateway publik belum siap. Jangan mengirim pembayaran.",
          turnstile_verification_failed: "Pemeriksaan keamanan gagal. Silakan ulangi.",
          order_ledger_not_ready: "Database pesanan belum siap. Jangan mengirim pembayaran.",
          buy_order_conflict: "Alamat pengirim BSC masih memiliki pesanan aktif atau permintaan ganda."
        };
        throw new Error(errors[payload.error] || ("Worker menolak kuotasi (" + (payload.error || response.status) + ")."));
      }
      if (!renderOrder(payload)) throw new Error("Respons kuotasi tidak lengkap. Jangan mengirim pembayaran.");
      sessionStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
      setStatus("Kuotasi berhasil dibuat. Periksa token, jumlah, alamat tujuan, dan alamat treasury sebelum melakukan pembayaran.");
      startStatusPolling();
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "Gagal membuat kuotasi.", true);
    } finally {
      button.disabled = false;
      button.textContent = prior;
    }
  }

  async function verifyPayment() {
    const saved = (() => {
      try { return JSON.parse(sessionStorage.getItem(STORAGE_KEY) || "null"); }
      catch (_) { return null; }
    })();
    if (!saved || !saved.orderId) {
      setStatus("Buat kuotasi terlebih dahulu. Jangan mengirim pembayaran tanpa ID pesanan.", true);
      return;
    }
    const txHash = byId("buyMecTxHash").value.trim();
    if (!/^0x[a-fA-F0-9]{64}$/.test(txHash)) {
      setStatus("TxHash BSC harus diawali 0x dan berisi 64 karakter heksadesimal.", true);
      return;
    }
    const button = byId("buyMecVerify");
    const prior = button.textContent;
    button.disabled = true;
    button.textContent = "Memeriksa...";
    setStatus("Memeriksa pembayaran di BNB Smart Chain...");
    try {
      const turnstileToken = await getTurnstileToken("verify_buy_bsc");
      const response = await fetch(API_BASE + "/v1/public/buy-orders/" +
        encodeURIComponent(saved.orderId) + "/verify-bsc", {
        method: "POST",
        headers: { "content-type": "application/json" },
        cache: "no-store",
        body: JSON.stringify({ txHash, turnstileToken })
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) {
        const errors = {
          buy_mec_disabled: "Verifikasi Beli MEC masih dinonaktifkan. Jangan mengirim pembayaran.",
          bsc_payment_pending: "Pembayaran ditemukan atau sedang diproses, tetapi belum mencapai 12 konfirmasi. Periksa kembali nanti dengan TxHash yang sama.",
          bsc_payment_not_verified: "Pembayaran tidak cocok dengan pesanan. Jangan mengirim pembayaran tambahan; hubungi admin.",
          buy_payment_conflict: "TxHash sudah digunakan atau status pesanan berubah. Hubungi admin."
        };
        throw new Error(errors[payload.error] || ("Verifikasi ditolak (" + (payload.error || response.status) + ")."));
      }
      if (payload.verified === true && payload.status === "PEMBAYARAN_TERVERIFIKASI") {
        setStatus("Pembayaran " + saved.paymentToken + " berhasil diverifikasi. MEC belum dikirim otomatis; pesanan menunggu pengiriman MEC manual oleh admin.");
      } else {
        setStatus("Status pembayaran: " + String(payload.status || "belum diketahui") + ". Payout otomatis tetap nonaktif.");
      }
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "Verifikasi pembayaran gagal.", true);
    } finally {
      button.disabled = false;
      button.textContent = prior;
    }
  }

  function install() {
    const box = byId("stablecoinSwapBox");
    const header = box?.querySelector(".stablecoin-head");
    if (!box || !header || byId("buyMecPanel")) return;

    const closeButton = byId("btnCloseSwap");
    const tabGroup = document.createElement("div");
    tabGroup.className = "coin-toggle-row";
    tabGroup.style.cssText = "margin:10px 0 0;flex:1;justify-content:flex-start";
    tabGroup.innerHTML =
      '<button type="button" id="buyMecTabSell" class="coin-toggle-btn active">Jual MEC</button>' +
      '<button type="button" id="buyMecTabBuy" class="coin-toggle-btn">Beli MEC</button>';
    header.insertBefore(tabGroup, closeButton || null);

    const panel = document.createElement("section");
    panel.id = "buyMecPanel";
    panel.className = "field";
    panel.style.cssText = "display:none;margin-top:12px;padding:14px;border:1px solid rgba(110,231,183,.35);border-radius:12px;background:rgba(16,185,129,.06)";
    panel.innerHTML = [
      '<strong style="display:block;margin-bottom:8px">Beli MEC — bayar USDT / USDC (BEP-20)</strong>',
      '<p class="addr-live-hint">Pembayaran menggunakan BNB Smart Chain (BEP-20). MEC dikirim ke alamat ME Network Anda setelah pembayaran terverifikasi dan pengiriman manual admin.</p>',
      '<div class="field"><label for="buyMecAsset">Aset pembayaran</label><select id="buyMecAsset" class="form-control"><option value="USDT">USDT — BEP-20</option><option value="USDC">USDC — Binance-Peg BEP-20</option></select></div>',
      '<div class="field"><label for="buyMecAmount">Jumlah MEC yang ingin dibeli</label><input id="buyMecAmount" type="number" min="0.00000001" step="0.00000001" value="1" inputmode="decimal"></div>',
      '<div class="field"><label for="buyMecBscSender">Alamat wallet pengirim USDT/USDC (BSC)</label><input id="buyMecBscSender" type="text" autocomplete="off" spellcheck="false" placeholder="0x..."></div>',
      '<div class="field"><label for="buyMecMeRecipient">Alamat penerima MEC (ME Network)</label><input id="buyMecMeRecipient" type="text" autocomplete="off" spellcheck="false" placeholder="me1..."></div>',
      '<div id="buyMecTurnstile" hidden style="margin:10px 0"></div>',
      '<button type="button" id="buyMecCreate" class="btn-primary" style="margin-top:8px">Buat Kuotasi Beli MEC</button>',
      '<div id="buyMecOrderDetails" hidden style="margin-top:12px">',
      '<div class="summary-row"><span>ID Pesanan</span><strong id="buyMecOrderId"></strong></div>',
      '<div class="summary-row"><span>Jaringan dan token</span><strong id="buyMecPayAsset"></strong></div>',
      '<div class="summary-row"><span>Kontrak token resmi</span><strong id="buyMecTokenContract" style="word-break:break-all"></strong></div>',
      '<div class="summary-row"><span>Jumlah pembayaran</span><strong id="buyMecPayAmount"></strong></div>',
      '<div class="summary-row"><span>Alamat treasury BSC</span><strong id="buyMecPayAddress" style="word-break:break-all"></strong></div>',
      '<div class="summary-row"><span>MEC diterima</span><strong id="buyMecReceiveAmount"></strong></div>',
      '<div class="summary-row"><span>Alamat penerima MEC</span><strong id="buyMecReceiveAddress" style="word-break:break-all"></strong></div>',
      '<div class="summary-row"><span>Kurs terkunci</span><strong id="buyMecRate"></strong></div>',
      '<div class="addr-live-hint" style="margin:10px 0;color:#fcd34d">Pastikan alamat treasury, jaringan BEP-20, token, dan jumlah sama persis. Jangan membayar jika detail pesanan tidak tampil atau berbeda.</div>',
      '</div>',
      '<div id="buyMecVerifyPanel" hidden style="margin-top:12px">',
      '<div class="field"><label for="buyMecTxHash">TxHash pembayaran BSC</label><input id="buyMecTxHash" type="text" autocomplete="off" spellcheck="false" placeholder="0x + 64 karakter TxHash"></div>',
      '<button type="button" id="buyMecVerify" class="btn-primary" style="margin-top:8px">Verifikasi Pembayaran</button>',
      '</div>',
      '<div id="buyMecDisabledNotice" class="addr-live-hint" hidden style="margin-top:10px;color:#fcd34d">Fitur Beli MEC belum diaktifkan. Jangan mengirim USDT/USDC sebelum kuotasi resmi muncul.</div>',
      '<div id="buyMecStatus" class="addr-live-hint" role="status" aria-live="polite" style="margin-top:10px">Buat kuotasi untuk memulai pesanan. Tidak ada transaksi yang ditandatangani atau dikirim oleh halaman ini.</div>'
    ].join("");

    const sellNodes = Array.from(box.children).filter((node) => node !== header);
    box.insertBefore(panel, sellNodes[0] || null);
    sellNodes.forEach((node) => { node.dataset.buyMecSellNode = "1"; });

    function setMode(mode) {
      const buying = mode === "buy";
      sellNodes.forEach((node) => { node.hidden = buying; });
      panel.style.display = buying ? "block" : "none";
      byId("buyMecTabBuy").classList.toggle("active", buying);
      byId("buyMecTabSell").classList.toggle("active", !buying);
      byId("swapBoxTitle").textContent = buying ? "Beli MEC — bayar USDT / USDC BEP-20" : "Jual MEC — terima USDT BEP-20";
      if (buying) setStatus("Masukkan jumlah MEC dan alamat wallet Anda. Fitur tetap terkunci sampai backend staging siap.");
    }
    byId("buyMecTabBuy").addEventListener("click", () => setMode("buy"));
    byId("buyMecTabSell").addEventListener("click", () => setMode("sell"));
    byId("buyMecCreate").addEventListener("click", createOrder);
    byId("buyMecVerify").addEventListener("click", verifyPayment);
    byId("buyMecPayAddress").addEventListener("click", async () => {
      try {
        await navigator.clipboard.writeText(byId("buyMecPayAddress").textContent);
        setStatus("Alamat treasury disalin.");
      } catch (_) { setStatus("Tidak dapat menyalin alamat. Silakan salin manual.", true); }
    });
    restoreOrder();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", install, { once: true });
  } else {
    install();
  }
})();
