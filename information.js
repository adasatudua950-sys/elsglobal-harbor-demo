(function () {
  "use strict";
  const LANG_KEY = "elsglobal_ui_lang_v1";
  const BASE_UTC_MIDNIGHT = Date.UTC(2026, 10, 30, 0, 0, 0, 0);
  const FIXED_MEC_BASE_USD = 9.98;
  const FIXED_MEC_DAILY_STEP = 0.01;
  const TEXT = {
    id: {
      back: "Kembali ke Beranda",
      brandSubtitle: "Layanan Digital, PPOB & Penukaran MEC",
      netParamsHeading: "Parameter Jaringan & Kurs",
      netParamsDesc: "Menampilkan parameter resmi <strong>Meta Earth Mainnet (me-chain)</strong> untuk informasi jaringan dan alur layanan <strong>MEC</strong>. Kurs <strong>USD–IDR</strong> dan nilai <strong>MEC</strong> diperbarui otomatis setiap 00:00 UTC.",
      mecDailyIdrPrefix: "Harga MEC hari ini",
      usdIdrLabel: "Kurs USD–IDR Live API ElsGlobal",
      rateSyncChecking: "Sinkronisasi kurs otomatis: memeriksa...",
      mainnetGroupTitle: "Meta Earth Mainnet",
      mainnetChainIdLabel: "Chain ID Mainnet",
      mainnetExplorerLabel: "Block Explorer Mainnet",
      mainnetExplorerTitle: "Buka Block Explorer Mainnet Meta Earth",
      linkMainnetPortal: "Portal Meta Earth",
      linkMainnetBridge: "Bridge MEC",
      mainnetCommunityLink: "Komunitas Meta Earth",
      symbolLabel: "Simbol Koin",
      securityHeading: "Keamanan & Verifikasi Transaksi",
      securityItems: [
        "Pastikan alamat merchant, nominal MEC &amp; nomor tujuan sudah benar sebelum mengirim.",
        "Simpan <strong>Order ID</strong> dan <strong>Tx Hash</strong> untuk memantau status atau memulihkan struk.",
        "<strong>Peringatan:</strong> ElsGlobal tidak pernah meminta <em>Seed Phrase</em> atau <em>Private Key</em> Anda dengan alasan apapun."
      ],
      communityHeading: "Komitmen Ekosistem Jangka Panjang",
      communityBody: "Dikembangkan oleh <strong>ElsGlobal</strong> dari operasional nyata layanan &amp; PPOB ElsGlobal serta komunitas pengguna <strong>ME Pass</strong> / pemegang <strong>MEC</strong> untuk <strong>utilitas harian</strong> di jaringan <strong>Meta Earth</strong> agar kebutuhan transaksi digital terasa lebih mudah, cepat, dan berkelanjutan bagi seluruh anggota komunitas, sekaligus mendukung adopsi penggunaan nyata secara bertahap dengan alur layanan yang terus disempurnakan setiap hari.",
      guideCardText: "Pelajari langkah lengkap penukaran <strong>MEC → USDT / USDC</strong> di jaringan <strong>BEP-20</strong> melalui halaman panduan.",
      guideCardBadge: "Buka Panduan",
      guideCardTitle: "Buka halaman panduan alur tukar MEC ke USDT / USDC",
      playstoreNote: "Bagian dari layanan digital &amp; PPOB <strong>ELSGLOBAL</strong> yang berjalan di Android (Play Store) dan jalur referral.",
      playstoreBadge: "ELSGLOBAL di Play Store",
      playstoreTitle: "Buka aplikasi ELSGLOBAL di Google Play Store",
      mepassRegTitle: "Daftar Meta Earth ME Pass",
      mepassRegSub: "Belum punya akun ME Pass? Daftar lewat tautan referral resmi",
      mepassRegCta: "Daftar",
      socialHeadingTitle: "Terhubung dengan ElsGlobal",
      socialHeadingSubtitle: "Ikuti kanal resmi kami",
      timeGreetingTitle: "Selamat Datang",
      timeGreetingSub: "Tetap produktif—tukar MEC jadi pulsa, data, PLN, atau e-wallet tanpa ribet."
    },
    en: {
      back: "Back to Home",
      brandSubtitle: "Digital Services, PPOB & MEC Exchange",
      netParamsHeading: "Network Parameters & Rates",
      netParamsDesc: "Displays official <strong>Meta Earth Mainnet (me-chain)</strong> network information for the <strong>MEC</strong> service. <strong>USD–IDR</strong> rates and the <strong>MEC</strong> value are automatically updated every day at 00:00 UTC.",
      mecDailyIdrPrefix: "Today's MEC price",
      usdIdrLabel: "USD–IDR Live API by ElsGlobal",
      rateSyncChecking: "Automatic rate sync: checking...",
      mainnetGroupTitle: "Meta Earth Mainnet",
      mainnetChainIdLabel: "Mainnet Chain ID",
      mainnetExplorerLabel: "Mainnet Block Explorer",
      mainnetExplorerTitle: "Open Meta Earth Mainnet Block Explorer",
      linkMainnetPortal: "Meta Earth Portal",
      linkMainnetBridge: "MEC Bridge",
      mainnetCommunityLink: "Meta Earth Community",
      symbolLabel: "Coin Symbol",
      securityHeading: "Security & Transaction Verification",
      securityItems: [
        "Verify the merchant address, MEC amount &amp; destination number before sending.",
        "Save <strong>Order ID</strong> and <strong>Tx Hash</strong> to track status or restore receipts.",
        "<strong>Warning:</strong> ElsGlobal will never ask for your <em>Seed Phrase</em> or <em>Private Key</em> under any circumstances."
      ],
      communityHeading: "Long-Term Ecosystem Commitment",
      communityBody: "Built on ElsGlobal’s real-world digital and PPOB services, this community initiative brings together <strong>ME Pass</strong> users and <strong>MEC</strong> holders to support everyday use on <strong>Meta Earth</strong>. We aim to make digital transactions easier and more accessible while steadily improving service flows and supporting practical adoption.",
      guideCardText: "Read the complete step-by-step guide for swapping <strong>MEC → USDT / USDC</strong> on <strong>BEP-20</strong>.",
      guideCardBadge: "Open Guide",
      guideCardTitle: "Open MEC to USDT / USDC swap flow guide page",
      playstoreNote: "Part of <strong>ELSGLOBAL</strong> digital and PPOB services, available on Android through Google Play and via official referral links.",
      playstoreBadge: "ELSGLOBAL on Play Store",
      playstoreTitle: "Open ELSGLOBAL app on Google Play Store",
      mepassRegTitle: "Register Meta Earth ME Pass",
      mepassRegSub: "Don't have an ME Pass account yet? Sign up via official referral link",
      mepassRegCta: "Sign Up",
      socialHeadingTitle: "Connect with ElsGlobal",
      socialHeadingSubtitle: "Follow our official channels",
      timeGreetingTitle: "Welcome",
      timeGreetingSub: "Stay productive—turn MEC into mobile credit, data, PLN electricity tokens, or e-wallet balance with ease."
    }
  };
  let currentLang = (function () {
    const query = new URLSearchParams(location.search).get("lang");
    if (query === "id" || query === "en") return query;
    try { return localStorage.getItem(LANG_KEY) === "id" ? "id" : "en"; }
    catch (_) { return "en"; }
  })();
  function byId(id) { return document.getElementById(id); }
  function setText(id, value) { const el = byId(id); if (el) el.textContent = value; }
  function setHtml(id, value) { const el = byId(id); if (el) el.innerHTML = value; }
  function formatIdr(value) { return "Rp" + Math.round(value).toLocaleString("id-ID"); }
  function getMecUsdPrice() {
    const now = new Date();
    const todayUtc = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
    const days = Math.max(0, Math.floor((todayUtc - BASE_UTC_MIDNIGHT) / 86400000));
    return Number((FIXED_MEC_BASE_USD + days * FIXED_MEC_DAILY_STEP).toFixed(4));
  }
  function renderPrice(rate, source, updatedAt) {
    const mecUsd = getMecUsdPrice();
    const mecIdr = Math.round(mecUsd * rate);
    const locale = currentLang === "en" ? "en-US" : "id-ID";
    const dateText = new Date().toLocaleDateString(locale, { day: "2-digit", month: "short", year: "numeric" });
    const dateEl = byId("mecDailyDateLabel");
    if (dateEl) dateEl.textContent = dateText;
    const mecEl = byId("mecDailyIdrValue");
    if (mecEl) mecEl.value = formatIdr(mecIdr);
    const mecUsdEl = byId("mecDailyUsdValue");
    if (mecUsdEl) mecUsdEl.value = "USDT " + mecUsd.toFixed(2) + " / MEC";
    const rateEl = byId("usdIdrOverride");
    if (rateEl) rateEl.value = formatIdr(rate);
    const sourceText = source === "BI_CURRENT" || source === "BI_STALE"
      ? (currentLang === "en" ? "Bank Indonesia Central Rate" : "Kurs pusat Bank Indonesia")
      : (currentLang === "en" ? "ElsGlobal reference rate" : "Kurs acuan ElsGlobal");
    setText("rateLastSyncText", formatIdr(rate) + " • " + sourceText);
    setText("rateSourceBadge", currentLang === "en" ? "USD–IDR Live API by ElsGlobal" : "Kurs USD–IDR Live API ElsGlobal");
    document.documentElement.lang = currentLang;
  }
  async function refreshRate(force) {
    const sync = byId("rateLastSyncText");
    if (sync && !window.ElsUsdIdr) sync.textContent = TEXT[currentLang].rateSyncChecking;
    try {
      const result = await window.ElsUsdIdr.getRate({ force: Boolean(force) });
      renderPrice(result.rate, result.source, result.updatedAt);
    } catch (_) {
      const result = window.ElsUsdIdr.getCachedRate();
      renderPrice(result.rate, result.source, result.updatedAt);
    }
  }
  function updateTimeGreeting() {
    const headerEl = document.querySelector(".top-status-header");
    const titleEl = byId("timeGreetingTitle");
    const subEl = byId("timeGreetingSub");
    if (!titleEl || !subEl) return;

    const hour = new Date().getHours();
    let period = "morning";
    let iconHtml = '<i class="fa-solid fa-sun" style="color:#fbbf24;" aria-hidden="true"></i>';
    let greetingId = "Selamat Pagi";
    let greetingEn = "Good Morning";
    let quoteId = "Awali pagi dengan langkah ringan—utilitas MEC siap menemani kebutuhan harian Anda.";
    let quoteEn = "Start your day with ease—MEC services are here to support your everyday digital needs.";
    let isMalam = false;

    if (hour >= 11 && hour < 15) {
      period = "noon";
      greetingId = "Selamat Siang";
      greetingEn = "Good Afternoon";
      iconHtml = '<i class="fa-solid fa-cloud-sun" style="color:#38bdf8;" aria-hidden="true"></i>';
      quoteId = "Tetap produktif di tengah hari—tukar MEC jadi pulsa, data, PLN, atau e-wallet tanpa ribet.";
      quoteEn = "Stay productive midday—redeem MEC for mobile credit, data, PLN tokens, or e-wallets with ease.";
    } else if (hour >= 15 && hour < 18) {
      period = "afternoon";
      greetingId = "Selamat Sore";
      greetingEn = "Good Afternoon";
      iconHtml = '<i class="fa-solid fa-cloud-sun" style="color:#fb923c;" aria-hidden="true"></i>';
      quoteId = "Jelang senja, pastikan kuota, pulsa, dan token listrik aman sebelum aktivitas berlanjut.";
      quoteEn = "Before evening begins, make sure your data, mobile credit, and electricity tokens are ready for the hours ahead.";
    } else if (hour >= 18 || hour < 4) {
      period = "evening";
      greetingId = "Selamat Malam";
      greetingEn = "Good Night";
      isMalam = true;
      iconHtml = '<i class="fa-solid fa-moon" style="color:#1dd3f8;" aria-hidden="true"></i>';
      quoteId = "Saat yang lain beristirahat, utilitas MEC terus bekerja nyata—selesaikan kebutuhan digital Anda malam ini dengan tenang.";
      quoteEn = "While others rest, MEC services remain available—take care of your digital needs with ease tonight.";
    }

    if (headerEl) headerEl.classList.toggle("is-malam", isMalam);
    const greeting = currentLang === "en" ? greetingEn : greetingId;
    titleEl.innerHTML = iconHtml + "<span>" + greeting + "</span>";
    subEl.textContent = currentLang === "en" ? quoteEn : quoteId;
  }

  function applyLanguage() {
    const pack = TEXT[currentLang];
    document.documentElement.lang = currentLang;
    document.body.classList.toggle("lang-en", currentLang === "en");
    document.querySelectorAll("[data-id][data-en]").forEach(el => {
      el.textContent = currentLang === "en" ? el.dataset.en : el.dataset.id;
    });
    setText("brandSubtitle", pack.brandSubtitle);
    setText("netParamsHeading", pack.netParamsHeading);
    setHtml("netParamsDesc", pack.netParamsDesc);
    setText("mecDailyIdrPrefix", pack.mecDailyIdrPrefix);
    setText("usdIdrLabel", pack.usdIdrLabel);
    setText("mainnetGroupTitle", pack.mainnetGroupTitle);
    setText("mainnetChainIdLabel", pack.mainnetChainIdLabel);
    setText("mainnetExplorerLabel", pack.mainnetExplorerLabel);
    const explorer = byId("mainnetExplorerUrl");
    if (explorer) explorer.title = pack.mainnetExplorerTitle;
    setText("linkMainnetPortal", pack.linkMainnetPortal);
    setText("linkMainnetBridge", pack.linkMainnetBridge);
    setText("mainnetCommunityLink", pack.mainnetCommunityLink);
    setText("symbolLabel", pack.symbolLabel);
    setText("securityHeading", pack.securityHeading);
    setHtml("securityList", pack.securityItems.map(item => "<li>" + item + "</li>").join(""));
    setText("communityHeading", pack.communityHeading);
    setHtml("communityBodyText", pack.communityBody);
    setHtml("guideCardText", pack.guideCardText);
    setText("guideCardBadgeLabel", pack.guideCardBadge);
    const guide = byId("guideLinkCard");
    if (guide) guide.title = pack.guideCardTitle;
    setHtml("playstoreNoteText", pack.playstoreNote);
    setText("playstoreBadgeLabel", pack.playstoreBadge);
    const playstore = document.querySelector("a.playstore-note");
    if (playstore) playstore.title = pack.playstoreTitle;
    setText("mepassRegTitle", pack.mepassRegTitle);
    setText("mepassRegSub", pack.mepassRegSub);
    setText("mepassRegCta", pack.mepassRegCta);
    setText("socialHeadingTitle", pack.socialHeadingTitle);
    setText("socialHeadingSubtitle", pack.socialHeadingSubtitle);
    updateTimeGreeting();
    const idBtn = byId("btnLangId"), enBtn = byId("btnLangEn");
    if (idBtn) idBtn.classList.toggle("active", currentLang === "id");
    if (enBtn) enBtn.classList.toggle("active", currentLang === "en");
    refreshRate(false);
  }
  // Shared navigation calls this after rendering its menu so the
  // standalone page keeps the same active language as the rest of the site.
  window.applyLanguageUi = function () {
    document.documentElement.lang = currentLang;
    document.body.classList.toggle("lang-en", currentLang === "en");
    document.querySelectorAll("[data-id][data-en]").forEach(el => {
      el.textContent = currentLang === "en" ? el.dataset.en : el.dataset.id;
    });
    const idBtn = byId("btnLangId"), enBtn = byId("btnLangEn");
    if (idBtn) idBtn.classList.toggle("active", currentLang === "id");
    if (enBtn) enBtn.classList.toggle("active", currentLang === "en");
  };
  window.setLanguage = function (lang) {
    currentLang = lang === "id" ? "id" : "en";
    try { localStorage.setItem(LANG_KEY, currentLang); } catch (_) {}
    applyLanguage();
  };
  applyLanguage();
  window.setInterval(() => {
    if (document.visibilityState === "visible") updateTimeGreeting();
  }, 60 * 1000);
  window.setInterval(() => {
    if (document.visibilityState === "visible") refreshRate(true);
  }, 5 * 60 * 1000);
  window.setInterval(() => {
    if (document.visibilityState === "visible") {
      const mecUsd = getMecUsdPrice();
      const dateEl = byId("mecDailyDateLabel");
      if (dateEl) dateEl.textContent = new Date().toLocaleDateString(currentLang === "en" ? "en-US" : "id-ID", { day: "2-digit", month: "short", year: "numeric" });
      refreshRate(false);
    }
  }, 60 * 1000);
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") refreshRate(false);
  });
})();
