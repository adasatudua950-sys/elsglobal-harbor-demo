(() => {
  "use strict";
  const HISTORY_KEY = "elsglobal_checkout_history_v1";
  const LANG_KEY = "elsglobal_ui_lang_v1";
  const SHEETS_WEBHOOK_URL = "https://script.google.com/macros/s/AKfycbyeqIMz93BtoAn-QTML3UBdt--sD3HPP9YL7cOCmBm6UpVBXr7uLKJ9m8fthhvQU66m/exec";
  let currentLang = "en";
  let activeOrderId = "";
  let pollingTimer = null;
  let requestBusy = false;

  const copy = {
    id: {
      pageTitle:"Riwayat Aktivitas", intro:"Periksa kembali informasi pesanan dan status aktivitas yang tersimpan di perangkat ini.",
      heading:"Riwayat Pesanan Terbaru", empty:"Belum ada transaksi tercatat di perangkat ini.",
      lookup:"Cek / Pulihkan Order", lookupPlaceholder:"Masukkan Order ID (contoh: ORD-65894260)",
      count:"aktivitas", greeting:["Selamat Pagi","Awali pagi dengan langkah ringan—utilitas MEC siap menemani kebutuhan harian Anda.","Selamat Siang","Tetap produktif di tengah hari—tukar MEC jadi pulsa, data, PLN, atau e-wallet tanpa ribet.","Selamat Sore","Jelang senja, pastikan kuota, pulsa, dan token listrik aman sebelum aktivitas berlanjut.","Selamat Malam","Saat yang lain beristirahat, utilitas MEC terus bekerja nyata—selesaikan kebutuhan digital Anda malam ini dengan tenang."],
      status:"Status", target:"Tujuan:", method:"Metode:", product:"Produk:", price:"Harga Produk:", amount:"Nominal:", sender:"Pengirim On-Chain:", merchant:"Merchant Tujuan:", tx:"Ref Tx:", token:"Kode Token / SN:", actual:"MEC dikirim aktual:", actualReceived:"MEC aktual diterima on-chain:",
      view:"Lihat Struk", checking:"Memeriksa status pesanan", found:"Status pesanan berhasil diperbarui.", notFound:"Order ID belum ditemukan atau belum berstatus SELESAI.", stillPending:"Pesanan ditemukan dan masih dalam proses.", noWebhook:"Layanan pemeriksaan pesanan tidak dapat dihubungi saat ini.", needId:"Masukkan Order ID terlebih dahulu.", error:"Gagal mengambil data pesanan. Coba beberapa saat lagi.",
      done:"SELESAI", pending:"MENUNGGU_VERIFIKASI", waiting:"Belum dikirim", awaiting:"Menunggu data admin", notReadable:"Belum terbaca", completedTitle:"✓ ORDER SELESAI & PRODUK DIGITAL TERKIRIM", pendingTitle:"⏳ Memverifikasi Transaksi & Memproses Pesanan",
      steps:["Pesanan Tercatat","Verifikasi & Proses","Item diterima"], copyOrder:"Salin Order ID", copied:"Order ID disalin."
    },
    en: {
      pageTitle:"Activity History", intro:"Review your saved order information and activity status on this device.",
      heading:"Recent Orders", empty:"No transactions have been recorded on this device.",
      lookup:"Check / Recover Order", lookupPlaceholder:"Enter Order ID (example: ORD-65894260)",
      count:"activities", greeting:["Good Morning","Start the day smoothly—MEC utilities are ready for your everyday needs.","Good Afternoon","Stay productive—turn MEC into mobile credit, data, PLN, or e-wallet balance with ease.","Good Evening","As evening approaches, make sure your data, mobile credit, and electricity tokens are ready.","Good Night","While others rest, MEC utilities keep working—take care of your digital needs tonight."],
      status:"Status", target:"Target:", method:"Method:", product:"Product:", price:"Product Price:", amount:"Amount:", sender:"On-Chain Sender:", merchant:"Destination Merchant:", tx:"Ref Tx:", token:"Token / Serial Number:", actual:"Actual MEC sent:", actualReceived:"Actual MEC received on-chain:",
      view:"View Receipt", checking:"Checking order status", found:"Order status updated successfully.", notFound:"Order ID was not found or is not marked as completed.", stillPending:"Order found and is still being processed.", noWebhook:"The order lookup service is currently unavailable.", needId:"Enter an Order ID first.", error:"Unable to retrieve order data. Please try again.",
      done:"COMPLETED", pending:"AWAITING_VERIFICATION", waiting:"Not sent yet", awaiting:"Awaiting admin data", notReadable:"Not readable yet", completedTitle:"✓ ORDER COMPLETED & DIGITAL PRODUCT DELIVERED", pendingTitle:"⏳ Verifying Transaction & Processing Order",
      steps:["Order Recorded","Verification & Processing","Item Received"], copyOrder:"Copy Order ID", copied:"Order ID copied."
    }
  };

  const el = id => document.getElementById(id);
  const tr = key => copy[currentLang][key] || key;
  function esc(value) {
    return String(value == null ? "" : value).replace(/[&<>"']/g, ch => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[ch]));
  }
  function readHistory() {
    try {
      const raw = localStorage.getItem(HISTORY_KEY);
      const rows = raw ? JSON.parse(raw) : [];
      return Array.isArray(rows) ? rows : [];
    } catch (_) { return []; }
  }
  function saveHistory(rows) {
    try { localStorage.setItem(HISTORY_KEY, JSON.stringify(rows.slice(0, 15))); } catch (_) {}
  }
  function isDone(row) {
    const status = String(row.orderStatus || row.status || "").toUpperCase();
    const token = String(row.voucherToken || row.token || "").trim();
    return ["SELESAI","COMPLETED","SUCCESS","BERHASIL","DONE"].includes(status) ||
      (token && token !== "-" && !["MENUNGGU","PENDING"].includes(token.toUpperCase()));
  }
  function statusText(status) {
    const raw = String(status || "").trim().toUpperCase();
    if (currentLang === "en") {
      const labels = {MENUNGGU_PEMBAYARAN:"AWAITING_PAYMENT",MENUNGGU_VERIFIKASI:"AWAITING_VERIFICATION",JUMLAH_KURANG:"INSUFFICIENT_AMOUNT",KURANG_BAYAR:"UNDERPAID",PERLU_PENINJAUAN:"REQUIRES_REVIEW",TERVERIFIKASI:"VERIFIED",PAYOUT_DIPROSES:"PAYOUT_PROCESSING",SELESAI:"COMPLETED",PAYOUT_GAGAL:"PAYOUT_FAILED"};
      return labels[raw] || raw || "PENDING";
    }
    return raw || "MENUNGGU_VERIFIKASI";
  }
  function updateGreeting() {
    const hour = new Date().getHours();
    let index = 0;
    if (hour >= 11 && hour < 15) index = 1;
    else if (hour >= 15 && hour < 18) index = 2;
    else if (hour >= 18 || hour < 4) index = 3;
    const titles = [copy[currentLang].greeting[0],copy[currentLang].greeting[2],copy[currentLang].greeting[4],copy[currentLang].greeting[6]];
    const quotes = [copy[currentLang].greeting[1],copy[currentLang].greeting[3],copy[currentLang].greeting[5],copy[currentLang].greeting[7]];
    const icons = ['<i class="fa-solid fa-sun" style="color:#fbbf24"></i>','<i class="fa-solid fa-cloud-sun" style="color:#38bdf8"></i>','<i class="fa-solid fa-cloud-sun" style="color:#fb923c"></i>','<i class="fa-solid fa-moon" style="color:#1dd3f8"></i>'];
    const title = el("timeGreetingTitle");
    if (title) title.innerHTML = icons[index] + "<span>" + esc(titles[index]) + "</span>";
    if (el("timeGreetingSub")) el("timeGreetingSub").textContent = quotes[index];
    document.querySelector(".top-status-header")?.classList.toggle("is-malam", index === 3);
  }
  function applyLanguage() {
    document.documentElement.lang = currentLang;
    document.body.classList.toggle("lang-en", currentLang === "en");
    if (el("btnLangId")) el("btnLangId").classList.toggle("active", currentLang === "id");
    if (el("btnLangEn")) el("btnLangEn").classList.toggle("active", currentLang === "en");
    document.querySelectorAll("[data-id][data-en]").forEach(node => { node.textContent = currentLang === "en" ? node.dataset.en : node.dataset.id; });
    if (el("brandSubtitle")) el("brandSubtitle").textContent = currentLang === "en" ? "Digital Services, PPOB & MEC Exchange" : "Layanan Digital, PPOB & Penukaran MEC";
    if (el("historyPageTitle")) el("historyPageTitle").textContent = tr("pageTitle");
    if (el("historyPageIntro")) el("historyPageIntro").textContent = tr("intro");
    if (el("historyHeadingText")) el("historyHeadingText").textContent = tr("heading");
    if (el("lookupOrderBtnText")) el("lookupOrderBtnText").textContent = tr("lookup");
    if (el("lookupOrderInput")) el("lookupOrderInput").placeholder = tr("lookupPlaceholder");
    document.title = tr("pageTitle") + " — ElsGlobal";
    updateGreeting();
    renderHistory();
    if (activeOrderId) {
      const selected = readHistory().find(row => String(row.orderId) === activeOrderId);
      if (selected) renderReceipt(selected);
    }
    syncNavigationLanguage();
  }
  function syncNavigationLanguage() {
    document.querySelectorAll(".mobile-nav-item span[data-id][data-en]").forEach(node => {
      node.textContent = currentLang === "en" ? node.dataset.en : node.dataset.id;
    });
  }
  function renderHistory() {
    const listEl = el("historyList");
    if (!listEl) return;
    const rows = readHistory();
    const cutoff = Date.now() - 90 * 24 * 60 * 60 * 1000;
    const visible = rows.filter(row => {
      const stamp = row.timestamp || row.createdAt || row.created_at || row.date || "";
      const parsed = stamp ? Date.parse(stamp) : NaN;
      return !Number.isFinite(parsed) || parsed >= cutoff;
    });
    if (el("historyCountBadge")) el("historyCountBadge").textContent = visible.length + " " + tr("count");
    if (!visible.length) {
      listEl.innerHTML = '<div class="note" id="historyEmptyText">' + esc(tr("empty")) + '</div>';
      return;
    }
    listEl.innerHTML = visible.map(row => {
      const done = isDone(row);
      const flow = row.flowMode || "";
      const isBuy = flow === "manual_fiat_purchase";
      const isMecSell = flow === "manual_exchange" && row.payAsset === "MEC";
      let extra = "";
      if (isBuy) {
        extra = '<div class="history-token-preview">' + (currentLang === "en" ? "Estimated:" : "Estimasi:") + ' <strong>' + esc(row.tokenAmount || "-") + ' MEC</strong> · ' + esc(tr("actual")) + ' <strong>' + esc(row.actualSentMec || (done ? tr("awaiting") : tr("waiting"))) + '</strong></div>';
      } else if (isMecSell) {
        extra = '<div class="history-token-preview">' + esc(tr("actualReceived")) + ' <strong>' + esc(row.actualSentMec || tr("notReadable")) + ' MEC</strong></div>';
      } else if (row.voucherToken) {
        extra = '<div class="history-token-preview">' + esc(tr("token")) + ' <strong>' + esc(row.voucherToken) + '</strong></div>';
      } else {
        extra = '<div class="history-token-preview" style="color:#fcd34d;">' + esc(tr("token")) + ' ' + esc(currentLang === "en" ? "Processing" : "Sedang diproses") + '</div>';
      }
      const orderId = String(row.orderId || "");
      return '<article class="history-item" data-history-order="' + esc(orderId) + '" tabindex="0" role="button" aria-label="' + esc(tr("view")) + ': ' + esc(orderId) + '">' +
        '<div><strong>' + esc(orderId) + '</strong> • ' + esc(row.productName || (currentLang === "en" ? "Digital service" : "Layanan digital")) + ' (' + esc(row.tokenAmount || "-") + ' ' + esc(row.symbol || "MEC") + ')</div>' +
        '<div>' + esc(tr("target")) + ' ' + esc(row.customerId || "-") + ' • ' + esc(tr("status")) + ': <strong style="color:' + (done ? "#6ee7b7" : "#fcd34d") + ';">' + esc(done ? tr("done") : statusText(row.orderStatus)) + '</strong></div>' +
        extra +
        '<div class="history-foot"><span style="color:var(--muted);font-size:10.5px;">' + esc(row.timeLabel || "") + '</span><button type="button" class="btn-history-view" data-open-order="' + esc(orderId) + '">' + esc(tr("view")) + '</button></div></article>';
    }).join("");
  }
  function renderReceipt(row) {
    const box = el("historyReceiptBox");
    if (!box) return;
    const done = isDone(row);
    const status = done ? tr("done") : statusText(row.orderStatus);
    const fields = [
      [tr("target"), row.customerId],
      [tr("method"), row.methodLabel],
      [tr("product"), row.productName],
      [tr("price"), row.displayPriceIdr],
      [tr("amount"), (row.tokenAmount || "-") + " " + (row.symbol || "MEC")],
      [tr("sender"), row.senderAddress],
      [tr("merchant"), row.merchantAddress],
      [tr("tx"), row.txHash]
    ].filter(pair => pair[1] !== undefined && pair[1] !== null && String(pair[1]).trim() !== "");
    const buy = row.flowMode === "manual_fiat_purchase";
    const actual = row.actualSentMec ? String(row.actualSentMec) + " MEC" : (done ? tr("awaiting") : tr("waiting"));
    const tokenHtml = buy
      ? '<div class="token-highlight"><strong>' + esc(tr("actual")) + '</strong><br><span style="color:#6ee7b7;font-weight:800;">' + esc(actual) + '</span><br><small>' + esc(currentLang === "en" ? "Order estimate: " : "Estimasi pesanan: ") + esc(row.tokenAmount || "-") + ' MEC</small></div>'
      : (row.voucherToken ? '<div class="token-highlight"><strong>' + esc(tr("token")) + '</strong><br><span style="font-weight:800;word-break:break-all;">' + esc(row.voucherToken) + '</span></div>' : '<div class="token-highlight"><strong>' + esc(tr("token")) + '</strong> ' + esc(currentLang === "en" ? "Still being processed" : "Masih diproses") + '</div>');
    box.className = "receipt show";
    box.innerHTML = '<div style="font-weight:800;margin-bottom:8px;color:' + (done ? "#6ee7b7" : "#fcd34d") + ';">' + esc(done ? copy[currentLang].completedTitle : copy[currentLang].pendingTitle) + '</div>' +
      '<div class="receipt-timeline"><div class="receipt-stage is-done"><i class="fa-solid fa-circle-check"></i>' + esc(copy[currentLang].steps[0]) + '</div><div class="receipt-stage ' + (done ? "is-done" : "is-active") + '"><i class="fa-solid ' + (done ? "fa-circle-check" : "fa-spinner fa-spin") + '"></i>' + esc(copy[currentLang].steps[1]) + '</div><div class="receipt-stage ' + (done ? "is-done" : "") + '"><i class="fa-solid ' + (done ? "fa-circle-check" : "fa-clock") + '"></i>' + esc(copy[currentLang].steps[2]) + '</div></div>' +
      '<div><strong>Order ID:</strong> ' + esc(row.orderId || "-") + '</div><div><strong>' + esc(tr("status")) + ':</strong> <span style="color:' + (done ? "#6ee7b7" : "#fcd34d") + ';">' + esc(status) + '</span></div>' +
      fields.map(pair => '<div><strong>' + esc(pair[0]) + '</strong> ' + esc(pair[1]) + '</div>').join("") + tokenHtml +
      '<div class="receipt-actions-row"><button type="button" class="btn-copy" id="copyHistoryOrderBtn"><i class="fa-regular fa-copy"></i> ' + esc(tr("copyOrder")) + '</button></div>';
    const copyBtn = el("copyHistoryOrderBtn");
    if (copyBtn) copyBtn.addEventListener("click", async () => {
      try { await navigator.clipboard.writeText(String(row.orderId || "")); if (el("lookupStatusMsg")) el("lookupStatusMsg").textContent = tr("copied"); }
      catch (_) { if (el("lookupStatusMsg")) el("lookupStatusMsg").textContent = String(row.orderId || ""); }
    });
  }
  function openOrder(orderId) {
    const rows = readHistory();
    const selectedIndex = rows.findIndex(item => String(item.orderId || "") === String(orderId));
    if (selectedIndex < 0) return;
    if (selectedIndex > 0) {
      const [selected] = rows.splice(selectedIndex, 1);
      rows.unshift(selected);
      saveHistory(rows);
      renderHistory();
    }
    const row = rows[0];
    activeOrderId = String(orderId);
    renderReceipt(row);
    if (!isDone(row)) startPolling();
    el("historyReceiptBox")?.scrollIntoView({behavior:"smooth",block:"nearest"});
  }
  function mergeRemoteRow(base, row, orderId) {
    const first = (...values) => {
      for (const value of values) if (value !== undefined && value !== null && String(value).trim() !== "") return value;
      return "";
    };
    return Object.assign({}, base || {}, {
      orderId: String(first(row.orderId,row.Order_ID,row.order_id,orderId)),
      orderStatus: String(first(row.orderStatus,row.status,row.Status,row.statusLabel,base && base.orderStatus)),
      voucherToken: String(first(row.voucherToken,row.token,row.sn,row.Token,row.SN,row.Kode_Token,row.kodeToken,base && base.voucherToken)),
      customerId:first(row.customerId,row.target,row.destination,row.nomorTujuan,row.nomor_tujuan,base && base.customerId),
      productName:first(row.productName,row.product,row.product_name,row.Produk,row.produk,base && base.productName),
      displayPriceIdr:first(row.displayPriceIdr,row.priceIdr,row.hargaTagihanIdr,row.harga_tagihan_idr,row.productPriceIdr,row.productPrice,row.hargaProduk,row.harga_produk,base && base.displayPriceIdr),
      tokenAmount:first(row.tokenAmount,row.nominalMec,row.redemptionAmount,row.nominal_mec,row.amount,base && base.tokenAmount),
      actualSentMec:first(row.actualSentMec,row.actual_sent_mec,row.actualMecAmount,row.actual_mec_amount,row.sentMec,row.sent_mec,row.mecDikirimAktualOnchain,row.mec_dikirim_aktual_onchain,row["MEC Dikirim (Aktual On-chain)"],base && base.actualSentMec),
      symbol:first(row.symbol,row.tokenSymbol,row.token_symbol,base && base.symbol,"MEC"),
      methodLabel:first(row.methodLabel,row.paymentMethod,row.method,row.metodePembayaran,row.metode_pembayaran,base && base.methodLabel),
      merchantAddress:first(row.merchantAddress,row.merchant_address,row.merchant,row.alamatMerchant,row.alamat_merchant,base && base.merchantAddress),
      senderAddress:first(row.senderAddress,row.sender_address,row.payerAddress,row.payer_address,base && base.senderAddress),
      txHash:first(row.txHash,row.paymentReference,row.tx_hash,row.txRef,row.reference,row.refTx,base && base.txHash),
      timeLabel:first(row.timeLabel,row.timestamp,row.createdAt,row.created_at,row.waktu,row.Waktu,base && base.timeLabel),
      flowMode:first(row.flowMode,row.flow_mode,row.flowType,base && base.flowMode)
    });
  }
  async function fetchRemote(orderId, flowMode) {
    const url = SHEETS_WEBHOOK_URL + "?orderId=" + encodeURIComponent(orderId) + "&_t=" + Date.now();
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    try {
      const response = await fetch(url,{signal:controller.signal,cache:"no-store"});
      if (!response.ok) return null;
      const data = await response.json();
      if (!data || data.ok === false || data.found === false) return null;
      const row = Array.isArray(data.orders)
        ? data.orders.find(item => String(item.orderId || item.Order_ID || item.order_id || "").trim().toUpperCase() === String(orderId).toUpperCase())
        : (data.order || data.record || data);
      if (!row || typeof row !== "object") return null;
      return mergeRemoteRow(null,row,orderId);
    } catch (_) { return null; }
    finally { clearTimeout(timer); }
  }
  async function checkOrder(orderId, silent) {
    if (!orderId || requestBusy) return null;
    requestBusy = true;
    try {
      const existing = readHistory();
      const local = existing.find(item => String(item.orderId || "").toUpperCase() === String(orderId).toUpperCase()) || null;
      const remote = await fetchRemote(orderId, local && local.flowMode);
      if (!remote) return null;
      const merged = mergeRemoteRow(local,remote,orderId);
      const rows = existing.filter(item => String(item.orderId || "").toUpperCase() !== String(orderId).toUpperCase());
      rows.unshift(merged);
      saveHistory(rows);
      renderHistory();
      if (activeOrderId === String(orderId)) renderReceipt(merged);
      if (!silent && el("lookupStatusMsg")) el("lookupStatusMsg").textContent = tr("found");
      return merged;
    } finally { requestBusy = false; }
  }
  async function lookupOrder() {
    const orderId = String(el("lookupOrderInput")?.value || "").trim().toUpperCase();
    if (!orderId) { el("lookupStatusMsg").textContent = tr("needId"); return; }
    const local = readHistory().find(item => String(item.orderId || "").toUpperCase() === orderId);
    if (local) {
      activeOrderId = String(local.orderId);
      renderReceipt(local);
    }
    el("lookupStatusMsg").textContent = tr("checking") + " " + orderId + "...";
    const remote = await checkOrder(orderId,true);
    if (!remote && !local) el("lookupStatusMsg").textContent = tr("notFound");
    else if (!remote && local) el("lookupStatusMsg").textContent = tr("noWebhook");
    else if (remote && isDone(remote)) el("lookupStatusMsg").textContent = tr("found");
    else if (remote && !isDone(remote)) el("lookupStatusMsg").textContent = tr("stillPending");
    if (remote && !isDone(remote) && activeOrderId) startPolling();
  }
  function startPolling() {
    if (pollingTimer) clearInterval(pollingTimer);
    if (!activeOrderId) return;
    pollingTimer = setInterval(() => {
      if (document.visibilityState === "visible" && activeOrderId) checkOrder(activeOrderId,true);
    },5000);
  }
  function setLanguage(lang) {
    currentLang = lang === "id" ? "id" : "en";
    try { localStorage.setItem(LANG_KEY,currentLang); } catch (_) {}
    applyLanguage();
  }
  window.setLanguage = setLanguage;
  el("lookupOrderBtn")?.addEventListener("click",lookupOrder);
  el("lookupOrderInput")?.addEventListener("keydown",event => { if(event.key === "Enter") lookupOrder(); });
  el("historyList")?.addEventListener("click",event => {
    const card = event.target.closest("[data-history-order]");
    if (card) openOrder(card.getAttribute("data-history-order"));
  });
  el("historyList")?.addEventListener("keydown",event => {
    const card = event.target.closest("[data-history-order]");
    if (card && (event.key === "Enter" || event.key === " ")) { event.preventDefault(); openOrder(card.getAttribute("data-history-order")); }
  });
  try { currentLang = localStorage.getItem(LANG_KEY) === "id" ? "id" : "en"; } catch (_) {}
  applyLanguage();
  window.setInterval(updateGreeting,60000);
  window.addEventListener("storage",event => { if(event.key === HISTORY_KEY) renderHistory(); });
})();