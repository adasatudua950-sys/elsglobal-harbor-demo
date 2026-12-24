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
      titleEwallet: en ? "Sell MEC for IDR" : "Jual MEC (Rupiah)",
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
    setText("rateSourceBadge", en ? "USD–IDR: Bank Indonesia Central Rate" : "USD-IDR: Kurs Pusat Bank Indonesia");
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
  const USD_IDR_API = "./data/usd-idr.json";
  const FALLBACK_USD_IDR = 18440;
  const USD_IDR_CACHE_KEY = "elsglobal_usd_idr_cache_v5";
  const USD_IDR_CACHE_TTL_MS = 5 * 60 * 1000;
  let usdIdrRate = FALLBACK_USD_IDR;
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
    const fromBi = usdIdrSource === "BI_CURRENT" || usdIdrSource === "BI_STALE";
    const status = fromBi
      ? (en ? "Currently applicable rate" : "Kurs berlaku saat ini")
      : (en ? "Temporary common fallback" : "Kurs cadangan sementara");
    const source = fromBi
      ? (en ? "Bank Indonesia central rate" : "Kurs Pusat Bank Indonesia")
      : (en ? "ElsGlobal reference rate" : "Kurs acuan ElsGlobal");
    return formatIdr(usdIdrRate) + " • " + status + " • " + source;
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
    if (persistCache) {
      try {
        const dateKey = getLocalDateKey(new Date(updatedAt));
        localStorage.setItem(USD_IDR_CACHE_KEY, JSON.stringify({
          rate: usdIdrRate, source: usdIdrSource, updatedAt: updatedAt, dateKey: dateKey
        }));
      } catch (error) {}
    }
    updateMecPrice();
    return true;
  }

  function loadCachedUsdIdr() {
    try {
      const raw = localStorage.getItem(USD_IDR_CACHE_KEY);
      if (!raw) return false;
      const cached = JSON.parse(raw);
      const age = Date.now() - Number(cached.updatedAt);
      const today = getLocalDateKey(new Date());
      if (cached && cached.dateKey === today && age >= 0 && age < USD_IDR_CACHE_TTL_MS) {
        return setUsdIdrState(cached.rate, cached.source || "BI_CURRENT", cached.updatedAt, false);
      }
    } catch (error) {}
    return false;
  }

  async function refreshUsdIdrRate() {
    if (isFetchingUsdIdr) return;
    isFetchingUsdIdr = true;
    const syncText = document.getElementById("rateLastSyncText");
    if (syncText && usdIdrSource === "BI_FALLBACK") {
      syncText.textContent = currentLang === "en" ? "Automatic rate sync: checking..." : "Sinkronisasi kurs otomatis: memeriksa...";
    }
    try {
      const controller = new AbortController();
      const timeout = window.setTimeout(() => controller.abort(), 8000);
      let data;
      try {
        const response = await fetch(USD_IDR_API, { signal: controller.signal, cache: "no-store" });
        if (!response.ok) throw new Error("usd_idr_http_" + response.status);
        data = await response.json();
      } finally {
        window.clearTimeout(timeout);
      }
      const rate = Number(data && data.rate);
      const updatedAt = Number(data && data.updatedAt);
      if (!data || !data.ok || !Number.isFinite(rate) || rate < 10000 || rate > 25000 ||
          !Number.isFinite(updatedAt) || updatedAt <= 0) {
        throw new Error("shared_usd_idr_rate_invalid");
      }
      const source = String(data.source || "").toLowerCase().includes("elsglobal") ? "ELSGLOBAL_REFERENCE" : (data.stale ? "BI_STALE" : "BI_CURRENT");\n      setUsdIdrState(rate, source, updatedAt, true);
    } catch (error) {
      setUsdIdrState(FALLBACK_USD_IDR, "BI_FALLBACK", Date.now(), false);
    } finally {
      isFetchingUsdIdr = false;
    }
  }

  function applyNetworkParamsLanguage() {
    const en = currentLang === "en";
    const values = {
      netParamsHeading: en ? "Network Parameters & Rates" : "Parameter Jaringan & Kurs",
      mecDailyIdrPrefix: en ? "Today's MEC price" : "Harga MEC hari ini",
      usdIdrLabel: en ? "USD–IDR Rate (Bank Indonesia Central Rate)" : "Kurs USD–IDR (Kurs Pusat Bank Indonesia)",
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
      usdIdrOverride: en ? "USD–IDR Rate (Automatic Multi-API)" : "Kurs USD–IDR (Auto Multi-API)",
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
  loadCachedUsdIdr();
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
})();
