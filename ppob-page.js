(function () {
  "use strict";
  const LANG_KEY = "elsglobal_ui_lang_v1";
  let currentLang = "id";

  function applyLanguageUi() {
    document.documentElement.lang = currentLang;
    document.title = currentLang === "en" ? "PPOB & Digital Services — ElsGlobal" : "PPOB & Layanan Rupiah — ElsGlobal";
    document.body.classList.toggle("lang-en", currentLang === "en");
    document.querySelectorAll("[data-id][data-en]").forEach((el) => {
      el.textContent = currentLang === "en" ? el.dataset.en : el.dataset.id;
    });
    const idButton = document.getElementById("btnLangId");
    const enButton = document.getElementById("btnLangEn");
    if (idButton) idButton.classList.toggle("active", currentLang === "id");
    if (enButton) enButton.classList.toggle("active", currentLang === "en");
    applyPPOBHeaderAndMenuLanguage();
  }

  function setLanguage(lang) {
    currentLang = lang === "en" ? "en" : "id";
    try { localStorage.setItem(LANG_KEY, currentLang); } catch (error) {}
    applyLanguageUi();
    applyNetworkParamsLanguage();
    updateTimeGreeting();
    updateMecPrice();
  }

  function applyPPOBHeaderAndMenuLanguage() {
    const en = currentLang === "en";
    const setText = (id, value) => {
      const el = document.getElementById(id);
      if (el) el.textContent = value;
    };
    const values = {
      brandSubtitle: en ? "Digital Services, PPOB & MEC Redemption" : "Layanan Digital, PPOB & Penukaran MEC",
      kasirHeadingText: en ? "ElsGlobal Digital Cashier" : "Kasir Digital ElsGlobal",
      serviceMenuLabel: en ? "Digital Services, PPOB & MEC Redemption" : "Layanan Digital, PPOB & Penukaran MEC",
      badgeEwallet: en ? "Sell MEC" : "Jual MEC",
      titleEwallet: en ? "SELL MEC (IDR)" : "Jual MEC (Rupiah)",
      subEwallet: en ? "Sell MEC and receive Indonesian Rupiah via e-wallet" : "Jual MEC dan terima Rupiah melalui e-wallet",
      badgePulsa: en ? "Mobile Credit" : "Pulsa",
      titlePulsa: en ? "Mobile Credit" : "Pulsa Reguler",
      subPulsa: en ? "Redeem MEC for mobile credit" : "Tukar MEC menjadi pulsa",
      badgeData: en ? "Data" : "Data",
      titleData: en ? "Data Packages" : "Paket Data",
      subData: en ? "Redeem MEC for mobile data packages" : "Tukar MEC menjadi paket data",
      badgePln: en ? "Electricity" : "PLN",
      titlePln: en ? "Electricity Tokens" : "Token Listrik",
      subPln: en ? "Redeem MEC for electricity tokens" : "Tukar MEC menjadi token listrik",
      badgeComingSoon: en ? "Coming Soon" : "Segera Hadir",
      titleComingSoon: en ? "Upcoming Service" : "Layanan Berikutnya",
      subComingSoon: en ? "Coming soon to the MEC ecosystem" : "Segera hadir di ekosistem MEC",
      readyComingSoon: en ? "◐ Coming Soon" : "◐ Segera Hadir",
      socialHeadingTitle: en ? "Connect with ElsGlobal" : "Terhubung dengan ElsGlobal",
      socialHeadingSubtitle: en ? "Follow our official channels" : "Ikuti kanal resmi kami"
    };
    Object.keys(values).forEach(id => setText(id, values[id]));
    setText("rateSourceBadge", en ? "USD–IDR Live API by ElsGlobal" : "Kurs USD–IDR Live API ElsGlobal");
    setText("earlyBadgeText", "✦ Built by Early ME Pass & MEC Community");
    const backLabel = document.querySelector("#workspaceBackButton span");
    if (backLabel) backLabel.textContent = en ? "Back to Home" : "Kembali ke Beranda";
    document.querySelectorAll(".menu-ready").forEach(el => {
      if (el.id !== "readyComingSoon") el.textContent = en ? "● Available" : "● Ready";
    });
    document.querySelectorAll(".menu-go .go-label").forEach(el => {
      el.textContent = en ? "Select" : "Pilih";
    });
  }

  function updateTimeGreeting() {
    const headerEl = document.querySelector(".top-status-header");
    const titleEl = document.getElementById("timeGreetingTitle");
    const subEl = document.getElementById("timeGreetingSub");
    if (!titleEl || !subEl) return;

    const hour = new Date().getHours();
    let idTitle = "Selamat Pagi";
    let enTitle = "Good Morning";
    let idSub = "Awali pagi dengan langkah ringan—utilitas MEC siap menemani kebutuhan harian Anda.";
    let enSub = "Start your day with ease—MEC services are here to support your everyday digital needs.";
    let iconHtml = '<i class="fa-solid fa-sun" style="color:#fbbf24;"></i>';
    let isMalam = false;

    if (hour >= 11 && hour < 15) {
      idTitle = "Selamat Siang";
      enTitle = "Good Afternoon";
      idSub = "Tetap produktif di tengah hari—tukar MEC jadi pulsa, data, PLN, atau e-wallet tanpa ribet.";
      enSub = "Stay productive midday—redeem MEC for mobile credit, data, PLN tokens, or e-wallets with ease.";
      iconHtml = '<i class="fa-solid fa-cloud-sun" style="color:#38bdf8;"></i>';
    } else if (hour >= 15 && hour < 18) {
      idTitle = "Selamat Sore";
      enTitle = "Good Evening";
      idSub = "Jelang senja, pastikan kuota, pulsa, dan token listrik aman sebelum aktivitas berlanjut.";
      enSub = "Before evening begins, make sure your data, mobile credit, and electricity tokens are ready for the hours ahead.";
      iconHtml = '<i class="fa-solid fa-cloud-sun" style="color:#fb923c;"></i>';
    } else if (hour >= 18 || hour < 4) {
      idTitle = "Selamat Malam";
      enTitle = "Good Night";
      idSub = "Saat yang lain beristirahat, utilitas MEC terus bekerja nyata—selesaikan kebutuhan digital Anda malam ini dengan tenang.";
      enSub = "While others rest, MEC services remain available—take care of your digital needs with ease tonight.";
      iconHtml = '<i class="fa-solid fa-moon" style="color:#1dd3f8;"></i>';
      isMalam = true;
    }

    if (headerEl) headerEl.classList.toggle("is-malam", isMalam);
    titleEl.innerHTML = iconHtml + "<span>" + (currentLang === "en" ? enTitle : idTitle) + "</span>";
    subEl.textContent = currentLang === "en" ? enSub : idSub;
  }

  const BASE_UTC_MIDNIGHT = Date.UTC(2026, 10, 30, 0, 0, 0, 0);
  const FIXED_MEC_BASE_USD = 9.98;
  const FIXED_MEC_DAILY_STEP = 0.01;
  let usdIdrRate = window.ElsUsdIdr.fallbackRate;
  let usdIdrSource = "BI_FALLBACK";
  let isFetchingUsdIdr = false;
  let lastRenderedUtcDay = Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth(), new Date().getUTCDate());

  function formatIdr(value) {
    return "Rp" + Math.round(Number(value)).toLocaleString("id-ID");
  }

  function getMecUsdPrice() {
    const now = new Date();
    const utcMidnight = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), 0, 0, 0, 0);
    const dayDiff = Math.max(0, Math.floor((utcMidnight - BASE_UTC_MIDNIGHT) / 86400000));
    return Number((FIXED_MEC_BASE_USD + dayDiff * FIXED_MEC_DAILY_STEP).toFixed(4));
  }

  function formatRateSyncStatus() {
    const en = currentLang === "en";
    const sourceText = usdIdrSource === "BI_CURRENT"
      ? (en ? "Bank Indonesia Central Rate" : "Kurs pusat Bank Indonesia")
      : usdIdrSource === "BI_STALE"
        ? (en ? "Bank Indonesia Central Rate" : "Kurs pusat Bank Indonesia")
        : (en ? "ElsGlobal reference rate" : "Kurs acuan ElsGlobal");
    return formatIdr(usdIdrRate) + " • " + sourceText;
  }

  function updateMecPrice() {
    const now = new Date();
    const mecUsd = getMecUsdPrice();
    const mecIdr = mecUsd * usdIdrRate;
    const locale = currentLang === "en" ? "en-US" : "id-ID";
    const today = now.toLocaleDateString(locale, { day: "2-digit", month: "short", year: "numeric" });
    const dailyDate = document.getElementById("mecDailyDateLabel");
    const dailyPrice = document.getElementById("mecDailyIdrValue");
    const rateInput = document.getElementById("usdIdrOverride");
    const syncText = document.getElementById("rateLastSyncText");
    if (dailyDate) dailyDate.textContent = today;
    if (dailyPrice) dailyPrice.value = formatIdr(mecIdr);
    if (rateInput) rateInput.value = formatIdr(usdIdrRate);
    if (syncText) syncText.textContent = formatRateSyncStatus();

    const usdEl = document.getElementById("mobileMecPriceUsd");
    const idrEl = document.getElementById("mobileMecPriceIdr");
    const heading = document.getElementById("mobileMecPriceHeading");
    const note = document.getElementById("mobileMecPriceNote");
    if (usdEl) usdEl.textContent = "USDT " + mecUsd.toFixed(2) + " / MEC";
    if (idrEl) idrEl.textContent = formatIdr(mecIdr) + " / MEC";
    if (heading) heading.textContent = currentLang === "en" ? "TODAY’S MEC PRICE" : "HARGA MEC HARI INI";
    if (note) note.textContent = currentLang === "en"
      ? "USDT shows the current ElsGlobal MEC price; IDR is calculated from the current USD–IDR rate."
      : "USDT mengikuti harga MEC ElsGlobal hari ini; nilai rupiah dihitung dari kurs USD–IDR terkini.";
  }

  function getLocalDateKey(dateObj) {
    const date = dateObj || new Date();
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, "0");
    const day = String(date.getDate()).padStart(2, "0");
    return year + "-" + month + "-" + day;
  }

  function setUsdIdrState(rate, source, updatedAt, persistCache) {
    const numericRate = Number(rate);
    if (!Number.isFinite(numericRate) || numericRate < 10000 || numericRate > 25000) return false;
    usdIdrRate = Math.round(numericRate);
    usdIdrSource = source;
    updateMecPrice();
    return true;
  }


  async function refreshUsdIdrRate() {
    if (isFetchingUsdIdr) return;
    isFetchingUsdIdr = true;
    const syncText = document.getElementById("rateLastSyncText");
    if (syncText && usdIdrSource === "BI_FALLBACK") {
      syncText.textContent = currentLang === "en" ? "Automatic rate sync: checking..." : "Sinkronisasi kurs otomatis: memeriksa...";
    }
    try {
      const result = await window.ElsUsdIdr.getRate({ force: true });
      setUsdIdrState(result.rate, result.source, result.updatedAt, false);
    } catch (_) {
      const result = window.ElsUsdIdr.getCachedRate();
      setUsdIdrState(result.rate, result.source, result.updatedAt, false);
    } finally {
      isFetchingUsdIdr = false;
    }
  }

  function applyNetworkParamsLanguage() {
    const en = currentLang === "en";
    const values = {
      netParamsHeading: en ? "Network Parameters & Rates" : "Parameter Jaringan & Kurs",
      mecDailyIdrPrefix: en ? "Today's MEC price" : "Harga MEC hari ini",
      usdIdrLabel: en ? "USD–IDR Live API by ElsGlobal" : "Kurs USD–IDR Live API ElsGlobal",
      mainnetGroupTitle: "Meta Earth Mainnet",
      mainnetChainIdLabel: en ? "Mainnet Chain ID" : "Chain ID Mainnet",
      mainnetExplorerLabel: en ? "Mainnet Block Explorer" : "Block Explorer Mainnet",
      linkMainnetPortal: en ? "Meta Earth Portal" : "Portal Meta Earth",
      linkMainnetBridge: en ? "MEC Bridge" : "Bridge MEC",
      mainnetCommunityLink: en ? "Meta Earth Community" : "Komunitas Meta Earth",
      symbolLabel: en ? "Token Symbol" : "Simbol Koin",
      securityHeading: en ? "Security & Transaction Verification" : "Keamanan & Verifikasi Transaksi",
      communityHeading: en ? "Long-Term Ecosystem Commitment" : "Komitmen Ekosistem Jangka Panjang",
      guideCardBadgeLabel: en ? "Open Guide" : "Buka Panduan",
      mepassRegTitle: en ? "Register Meta Earth ME Pass" : "Daftar Meta Earth ME Pass",
      mepassRegSub: en ? "Don't have an ME Pass account yet? Sign up via official referral link" : "Belum punya akun ME Pass? Daftar lewat tautan referral resmi",
      mepassRegCta: en ? "Register" : "Daftar"
    };
    Object.keys(values).forEach((id) => {
      const el = document.getElementById(id);
      if (el) el.textContent = values[id];
    });
    const fieldLabels = {
      merchantAddress: en ? "Merchant Wallet Address" : "Alamat Wallet Merchant",
      mecBaseUsd: en ? "MEC Base Price (USD per MEC)" : "Harga Dasar MEC (USD per 1 MEC)",
      mecDailyStep: en ? "Daily MEC Price Increase (USD per day)" : "Kenaikan Harian MEC (USD / hari)",
      usdIdrOverride: en ? "USD–IDR Live API by ElsGlobal" : "Kurs USD–IDR Live API ElsGlobal",
      bufferPercent: en ? "Price Buffer (Fixed at 8%)" : "Buffer Pengaman Harga (Tetap 8%)",
      modeSelect: en ? "Execution Mode" : "Mode Eksekusi"
    };
    Object.keys(fieldLabels).forEach(forId => {
      const label = document.querySelector('label[for="' + forId + '"]');
      if (label) label.textContent = fieldLabels[forId];
    });
    const autoMode = document.querySelector('#modeSelect option[value="auto"]');
    if (autoMode) autoMode.textContent = en ? "Automatic" : "Otomatis";
    const syncText = document.getElementById("rateLastSyncText");
    if (syncText && en) syncText.textContent = "Automatic rate sync: checking...";

    const desc = document.getElementById("netParamsDesc");
    if (desc) desc.innerHTML = en
      ? "Shows official <strong>Meta Earth Mainnet (me-chain)</strong> network details for <strong>MEC</strong> services. The <strong>USD–IDR</strong> exchange rate and <strong>MEC</strong> reference price update automatically every day at 00:00 UTC."
      : "Menampilkan parameter resmi <strong>Meta Earth Mainnet (me-chain)</strong> untuk informasi jaringan dan alur layanan <strong>MEC</strong>. Kurs <strong>USD–IDR</strong> dan nilai <strong>MEC</strong> diperbarui otomatis setiap 00:00 UTC.";
    const explorer = document.getElementById("mainnetExplorerUrl");
    if (explorer) explorer.title = en ? "Open Meta Earth Mainnet Block Explorer" : "Buka Block Explorer Mainnet Meta Earth";
    const guideLink = document.getElementById("guideLinkCard");
    if (guideLink) guideLink.title = en ? "Open the MEC to USDT / USDC swap guide" : "Buka halaman panduan alur tukar MEC ke USDT / USDC";
    const security = document.getElementById("securityList");
    if (security) security.innerHTML = en
      ? "<li>Verify the merchant address, MEC amount &amp; destination number before sending.</li><li>Save your <strong>Order ID</strong> and <strong>Tx Hash</strong> to track status or restore receipts.</li><li><strong>Warning:</strong> ElsGlobal will never ask for your <em>Seed Phrase</em> or <em>Private Key</em> under any circumstances.</li>"
      : "<li>Pastikan alamat merchant, nominal MEC &amp; nomor tujuan sudah benar sebelum mengirim.</li><li>Simpan <strong>Order ID</strong> dan <strong>Tx Hash</strong> untuk memantau status atau memulihkan struk.</li><li><strong>Peringatan:</strong> ElsGlobal tidak pernah meminta <em>Seed Phrase</em> atau <em>Private Key</em> Anda dengan alasan apapun.</li>";
    const community = document.getElementById("communityBodyText");
    if (community) community.innerHTML = en
      ? "Built on ElsGlobal’s real-world digital and PPOB services, this community initiative brings together <strong>ME Pass</strong> users and <strong>MEC</strong> holders to support everyday use on <strong>Meta Earth</strong>. We aim to make digital transactions easier and more accessible while steadily improving service flows and supporting practical adoption."
      : "Dikembangkan oleh <strong>ElsGlobal</strong> dari operasional nyata layanan &amp; PPOB ElsGlobal serta komunitas pengguna <strong>ME Pass</strong> / pemegang <strong>MEC</strong> untuk <strong>utilitas harian</strong> di jaringan <strong>Meta Earth</strong> agar kebutuhan transaksi digital terasa lebih mudah, cepat, dan berkelanjutan bagi seluruh anggota komunitas, sekaligus mendukung adopsi penggunaan nyata secara bertahap dengan alur layanan yang terus disempurnakan setiap hari.";
    const guide = document.getElementById("guideCardText");
    if (guide) guide.innerHTML = en
      ? "Read the complete step-by-step guide for swapping <strong>MEC → USDT / USDC</strong> on <strong>BEP-20</strong>."
      : "Pelajari langkah lengkap penukaran <strong>MEC → USDT / USDC</strong> di jaringan <strong>BEP-20</strong> melalui halaman panduan.";
    const playstore = document.getElementById("playstoreNoteText");
    if (playstore) playstore.innerHTML = en
      ? "Part of <strong>ELSGLOBAL</strong> digital and PPOB services, available on Android through Google Play and via official referral links."
      : "Bagian dari layanan digital &amp; PPOB <strong>ELSGLOBAL</strong> yang berjalan di Android (Play Store) dan jalur referral.";
    const playstoreBadge = document.getElementById("playstoreBadgeLabel");
    if (playstoreBadge) playstoreBadge.textContent = en ? "ELSGLOBAL on Google Play" : "ELSGLOBAL di Play Store";
    const dailyLabel = document.getElementById("mecDailyIdrLabel");
    if (dailyLabel) dailyLabel.firstChild.textContent = en ? "Today’s MEC price " : "Harga MEC hari ini ";
    updateMecPrice();
  }

  try {
    const saved = localStorage.getItem(LANG_KEY);
    if (saved === "en" || saved === "id") currentLang = saved;
  } catch (error) {}
  window.applyLanguageUi = applyLanguageUi;
  window.setLanguage = setLanguage;
  document.getElementById("btnLangId")?.addEventListener("click", () => setLanguage("id"));
  document.getElementById("btnLangEn")?.addEventListener("click", () => setLanguage("en"));
  applyLanguageUi();
  applyNetworkParamsLanguage();
  updateTimeGreeting();
  const merchantAddress = document.getElementById("merchantAddress");
  const mecBaseUsd = document.getElementById("mecBaseUsd");
  const mecDailyStep = document.getElementById("mecDailyStep");
  const mainnetChainId = document.getElementById("mainnetChainId");
  const symbol = document.getElementById("symbol");
  const bufferPercent = document.getElementById("bufferPercent");
  if (merchantAddress) merchantAddress.value = "me1nrnq23purh95la5yfs9ghm5d9yxc0u5qzul4hc";
  if (mecBaseUsd) mecBaseUsd.value = "USD " + FIXED_MEC_BASE_USD.toFixed(2);
  if (mecDailyStep) mecDailyStep.value = "USD " + FIXED_MEC_DAILY_STEP.toFixed(2);
  if (mainnetChainId) mainnetChainId.value = "me-chain";
  if (symbol) symbol.value = "MEC";
  if (bufferPercent) bufferPercent.value = "8%";
  const initialUsdIdr = window.ElsUsdIdr.getCachedRate();
  setUsdIdrState(initialUsdIdr.rate, initialUsdIdr.source, initialUsdIdr.updatedAt, false);
  updateMecPrice();
  refreshUsdIdrRate();
  window.setInterval(updateTimeGreeting, 60000);
  window.setInterval(() => {
    const now = new Date();
    const utcDay = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
    if (utcDay !== lastRenderedUtcDay) {
      lastRenderedUtcDay = utcDay;
      updateMecPrice();
    }
  }, 60000);
  window.setInterval(refreshUsdIdrRate, 300000);
  window.addEventListener("online", refreshUsdIdrRate);
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") refreshUsdIdrRate();
  });

  // PI Network live-price popup (CoinGecko via the ElsGlobal public Worker).
  const PI_PRICE_API = "https://elsglobal-pi-price.adasatudua950.workers.dev/v1/pi-price";
  let piPriceDialog = null;

  function ensurePiPriceDialog() {
    if (piPriceDialog) return piPriceDialog;
    piPriceDialog = document.createElement("div");
    piPriceDialog.className = "pi-price-modal";
    piPriceDialog.hidden = true;
    piPriceDialog.setAttribute("role", "presentation");
    piPriceDialog.innerHTML = `
      <section class="pi-price-dialog" role="dialog" aria-modal="true" aria-labelledby="piPriceTitle">
        <button type="button" class="pi-price-close" aria-label="Close">&times;</button>
        <div class="pi-price-brand">
          <img src="https://cdn.simpleicons.org/pinetwork/FBB44A" alt="" width="42" height="42">
          <div><h3 id="piPriceTitle">Pi Network (PI)</h3><span class="pi-price-source-label">Live market data</span></div>
        </div>
        <div class="pi-price-loading" aria-live="polite">Loading PI price...</div>
        <div class="pi-price-data" hidden>
          <div class="pi-price-main"><span class="pi-price-usd"></span><small>USD</small></div>
          <div class="pi-price-idr"></div>
          <div class="pi-price-change-grid">
            <div><span class="pi-price-change-label">24h change (USD)</span><strong class="pi-price-change-usd"></strong></div>
            <div><span class="pi-price-change-label">24h change (IDR)</span><strong class="pi-price-change-idr"></strong></div>
          </div>
          <div class="pi-price-updated"></div>
        </div>
        <div class="pi-price-error" hidden></div>
        <a class="pi-price-coingecko" href="https://www.coingecko.com/en/coins/pi-network" target="_blank" rel="noopener noreferrer">Source: CoinGecko ↗</a>
        <a class="pi-price-whatsapp" href="https://wa.me/6282195041517?text=Halo%20ElsGlobal%2C%20saya%20ingin%20konsultasi%20penjualan%20Pi%20Network%20(PI)." target="_blank" rel="noopener noreferrer"><i class="fa-brands fa-whatsapp" aria-hidden="true"></i><span>Sell PI / Contact Admin</span></a>
      </section>`;
    document.body.appendChild(piPriceDialog);

    const close = () => {
      piPriceDialog.hidden = true;
      document.body.classList.remove("pi-price-modal-open");
    };
    piPriceDialog.querySelector(".pi-price-close").addEventListener("click", close);
    piPriceDialog.addEventListener("click", event => {
      if (event.target === piPriceDialog) close();
    });
    document.addEventListener("keydown", event => {
      if (event.key === "Escape" && !piPriceDialog.hidden) close();
    });
    return piPriceDialog;
  }

  function formatPiCurrency(value, currency) {
    const locale = currency === "IDR" ? "id-ID" : "en-US";
    return new Intl.NumberFormat(locale, {
      style: "currency",
      currency,
      minimumFractionDigits: currency === "IDR" ? 0 : 6,
      maximumFractionDigits: currency === "IDR" ? 0 : 6
    }).format(value);
  }

  function formatPiChange(value) {
    if (typeof value !== "number" || !Number.isFinite(value)) return "—";
    const sign = value > 0 ? "+" : "";
    return sign + value.toFixed(2) + "%";
  }

  async function openPiPriceDialog() {
    const dialog = ensurePiPriceDialog();
    const loading = dialog.querySelector(".pi-price-loading");
    const dataBox = dialog.querySelector(".pi-price-data");
    const errorBox = dialog.querySelector(".pi-price-error");
    const en = currentLang === "en";
    dialog.querySelector(".pi-price-source-label").textContent = en ? "Live market data" : "Data pasar terkini";
    dialog.querySelector(".pi-price-close").setAttribute("aria-label", en ? "Close" : "Tutup");
    loading.textContent = en ? "Loading PI price..." : "Memuat harga PI...";
    errorBox.hidden = true;
    dataBox.hidden = true;
    loading.hidden = false;
    dialog.querySelector(".pi-price-change-label:nth-child(1)")?.replaceChildren(document.createTextNode(en ? "24h change (USD)" : "Perubahan 24 jam (USD)"));
    const labels = dialog.querySelectorAll(".pi-price-change-label");
    if (labels[0]) labels[0].textContent = en ? "24h change (USD)" : "Perubahan 24 jam (USD)";
    if (labels[1]) labels[1].textContent = en ? "24h change (IDR)" : "Perubahan 24 jam (IDR)";
    dialog.querySelector(".pi-price-whatsapp span").textContent = en ? "Sell PI / Contact Admin" : "Jual PI / Hubungi Admin";
    dialog.querySelector(".pi-price-coingecko").textContent = en ? "Source: CoinGecko ↗" : "Sumber: CoinGecko ↗";
    dialog.hidden = false;
    document.body.classList.add("pi-price-modal-open");

    try {
      const response = await fetch(PI_PRICE_API, { method: "GET", headers: { "Accept": "application/json" } });
      if (!response.ok) throw new Error("HTTP " + response.status);
      const result = await response.json();
      if (result.id !== "pi-network" || typeof result.usd !== "number" || typeof result.idr !== "number") {
        throw new Error("Invalid PI price response");
      }
      dialog.querySelector(".pi-price-usd").textContent = formatPiCurrency(result.usd, "USD");
      dialog.querySelector(".pi-price-idr").textContent = formatPiCurrency(result.idr, "IDR") + " / PI";
      const usdChange = dialog.querySelector(".pi-price-change-usd");
      const idrChange = dialog.querySelector(".pi-price-change-idr");
      usdChange.textContent = formatPiChange(result.change24hUsd);
      idrChange.textContent = formatPiChange(result.change24hIdr);
      [usdChange, idrChange].forEach(el => {
        const value = Number.parseFloat(el.textContent);
        el.classList.toggle("is-positive", value > 0);
        el.classList.toggle("is-negative", value < 0);
      });
      const updated = result.lastUpdatedAt ? new Date(result.lastUpdatedAt * 1000) : null;
      dialog.querySelector(".pi-price-updated").textContent = updated && !Number.isNaN(updated.getTime())
        ? (en ? "Last updated: " : "Diperbarui: ") + updated.toLocaleString(en ? "en-US" : "id-ID")
        : (en ? "Update time unavailable" : "Waktu pembaruan tidak tersedia");
      loading.hidden = true;
      dataBox.hidden = false;
    } catch (error) {
      loading.hidden = true;
      errorBox.hidden = false;
      errorBox.textContent = en
        ? "PI price is temporarily unavailable. Please try again later."
        : "Harga PI sementara tidak dapat dimuat. Silakan coba kembali.";
    }
  }

  document.querySelectorAll("[data-pi-price-trigger]").forEach(trigger => {
    trigger.addEventListener("click", openPiPriceDialog);
    trigger.addEventListener("keydown", event => {
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        openPiPriceDialog();
      }
    });
  });



  // Atoshi live-price popup (CoinGecko via the same ElsGlobal public Worker).
  const ATOS_PRICE_API = "https://elsglobal-pi-price.adasatudua950.workers.dev/v1/atos-price";
  let atosPriceDialog = null;

  function ensureAtosPriceDialog() {
    if (atosPriceDialog) return atosPriceDialog;
    atosPriceDialog = document.createElement("div");
    atosPriceDialog.className = "pi-price-modal";
    atosPriceDialog.hidden = true;
    atosPriceDialog.setAttribute("role", "presentation");
    atosPriceDialog.innerHTML = `
      <section class="pi-price-dialog" role="dialog" aria-modal="true" aria-labelledby="atosPriceTitle">
        <button type="button" class="pi-price-close" aria-label="Close">&times;</button>
        <div class="pi-price-brand">
          <img src="https://pbs.twimg.com/profile_images/1925540915466141696/A-Vlqpej_400x400.jpg" alt="" width="42" height="42">
          <div><h3 id="atosPriceTitle">Atoshi (ATOS)</h3><span class="pi-price-source-label">Live market data</span></div>
        </div>
        <div class="pi-price-loading" aria-live="polite">Loading ATOS price...</div>
        <div class="pi-price-data" hidden>
          <div class="pi-price-main"><span class="pi-price-usd"></span><small>USD</small></div>
          <div class="pi-price-idr"></div>
          <div class="pi-price-change-grid">
            <div><span class="pi-price-change-label">24h change (USD)</span><strong class="pi-price-change-usd"></strong></div>
            <div><span class="pi-price-change-label">24h change (IDR)</span><strong class="pi-price-change-idr"></strong></div>
          </div>
          <div class="pi-price-updated"></div>
        </div>
        <div class="pi-price-error" hidden></div>
        <a class="pi-price-coingecko" href="https://www.coingecko.com/en/coins/atoshi" target="_blank" rel="noopener noreferrer">Source: CoinGecko ↗</a>
        <a class="pi-price-whatsapp" href="https://wa.me/6282195041517?text=Halo%20ElsGlobal%2C%20saya%20ingin%20konsultasi%20penjualan%20Atoshi%20(ATOS)." target="_blank" rel="noopener noreferrer"><i class="fa-brands fa-whatsapp" aria-hidden="true"></i><span>Sell ATOS / Contact Admin</span></a>
      </section>`;
    document.body.appendChild(atosPriceDialog);

    const close = () => {
      atosPriceDialog.hidden = true;
      document.body.classList.remove("pi-price-modal-open");
    };
    atosPriceDialog.querySelector(".pi-price-close").addEventListener("click", close);
    atosPriceDialog.addEventListener("click", event => {
      if (event.target === atosPriceDialog) close();
    });
    document.addEventListener("keydown", event => {
      if (event.key === "Escape" && !atosPriceDialog.hidden) close();
    });
    return atosPriceDialog;
  }

  async function openAtosPriceDialog() {
    const dialog = ensureAtosPriceDialog();
    const loading = dialog.querySelector(".pi-price-loading");
    const dataBox = dialog.querySelector(".pi-price-data");
    const errorBox = dialog.querySelector(".pi-price-error");
    const en = currentLang === "en";
    dialog.querySelector(".pi-price-source-label").textContent = en ? "Live market data" : "Data pasar terkini";
    dialog.querySelector(".pi-price-close").setAttribute("aria-label", en ? "Close" : "Tutup");
    loading.textContent = en ? "Loading ATOS price..." : "Memuat harga ATOS...";
    errorBox.hidden = true;
    dataBox.hidden = true;
    loading.hidden = false;
    const labels = dialog.querySelectorAll(".pi-price-change-label");
    if (labels[0]) labels[0].textContent = en ? "24h change (USD)" : "Perubahan 24 jam (USD)";
    if (labels[1]) labels[1].textContent = en ? "24h change (IDR)" : "Perubahan 24 jam (IDR)";
    dialog.querySelector(".pi-price-whatsapp span").textContent = en ? "Sell ATOS / Contact Admin" : "Jual ATOS / Hubungi Admin";
    dialog.querySelector(".pi-price-coingecko").textContent = en ? "Source: CoinGecko ↗" : "Sumber: CoinGecko ↗";
    dialog.hidden = false;
    document.body.classList.add("pi-price-modal-open");

    try {
      const response = await fetch(ATOS_PRICE_API, { method: "GET", headers: { "Accept": "application/json" } });
      if (!response.ok) throw new Error("HTTP " + response.status);
      const result = await response.json();
      if (result.id !== "atoshi" || typeof result.usd !== "number" || typeof result.idr !== "number") {
        throw new Error("Invalid ATOS price response");
      }
      dialog.querySelector(".pi-price-usd").textContent = formatPiCurrency(result.usd, "USD");
      dialog.querySelector(".pi-price-idr").textContent = formatPiCurrency(result.idr, "IDR") + " / ATOS";
      const usdChange = dialog.querySelector(".pi-price-change-usd");
      const idrChange = dialog.querySelector(".pi-price-change-idr");
      usdChange.textContent = formatPiChange(result.change24hUsd);
      idrChange.textContent = formatPiChange(result.change24hIdr);
      [usdChange, idrChange].forEach(el => {
        const value = Number.parseFloat(el.textContent);
        el.classList.toggle("is-positive", value > 0);
        el.classList.toggle("is-negative", value < 0);
      });
      const updated = result.lastUpdatedAt ? new Date(result.lastUpdatedAt * 1000) : null;
      dialog.querySelector(".pi-price-updated").textContent = updated && !Number.isNaN(updated.getTime())
        ? (en ? "Last updated: " : "Diperbarui: ") + updated.toLocaleString(en ? "en-US" : "id-ID")
        : (en ? "Update time unavailable" : "Waktu pembaruan tidak tersedia");
      loading.hidden = true;
      dataBox.hidden = false;
    } catch (error) {
      loading.hidden = true;
      errorBox.hidden = false;
      errorBox.textContent = en
        ? "ATOS price is temporarily unavailable. Please try again later."
        : "Harga ATOS sementara tidak dapat dimuat. Silakan coba kembali.";
    }
  }

  document.querySelectorAll("[data-atos-price-trigger]").forEach(trigger => {
    trigger.addEventListener("click", openAtosPriceDialog);
    trigger.addEventListener("keydown", event => {
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        openAtosPriceDialog();
      }
    });
  });

})();
