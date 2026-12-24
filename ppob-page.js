(function () {
  "use strict";
  const LANG_KEY = "elsglobal_ui_lang_v1";
  let currentLang = "id";

  function applyLanguageUi() {
    document.documentElement.lang = currentLang;
    document.body.classList.toggle("lang-en", currentLang === "en");
    document.querySelectorAll("[data-id][data-en]").forEach((el) => {
      el.textContent = currentLang === "en" ? el.dataset.en : el.dataset.id;
    });
    const idButton = document.getElementById("btnLangId");
    const enButton = document.getElementById("btnLangEn");
    if (idButton) idButton.classList.toggle("active", currentLang === "id");
    if (enButton) enButton.classList.toggle("active", currentLang === "en");
  }

  function setLanguage(lang) {
    currentLang = lang === "en" ? "en" : "id";
    try { localStorage.setItem(LANG_KEY, currentLang); } catch (error) {}
    applyLanguageUi();
    updateTimeGreeting();
    updateMecPrice();
  }

  function updateTimeGreeting() {
    const hour = new Date().getHours();
    let idTitle = "Selamat Malam", enTitle = "Good Evening";
    let idSub = "Semoga aktivitas Anda berjalan lancar.", enSub = "Wishing you a smooth and pleasant day.";
    if (hour >= 4 && hour < 11) {
      idTitle = "Selamat Pagi"; enTitle = "Good Morning";
      idSub = "Semoga pagi Anda menyenangkan."; enSub = "Wishing you a pleasant morning.";
    } else if (hour >= 11 && hour < 15) {
      idTitle = "Selamat Siang"; enTitle = "Good Afternoon";
      idSub = "Selamat melanjutkan aktivitas Anda."; enSub = "Have a productive afternoon.";
    } else if (hour >= 15 && hour < 18) {
      idTitle = "Selamat Sore"; enTitle = "Good Afternoon";
      idSub = "Semoga sore Anda menyenangkan."; enSub = "Wishing you a pleasant afternoon.";
    }
    const title = document.getElementById("timeGreetingTitle");
    const sub = document.getElementById("timeGreetingSub");
    if (title) title.textContent = currentLang === "en" ? enTitle : idTitle;
    if (sub) sub.textContent = currentLang === "en" ? enSub : idSub;
  }

  const BASE_UTC_MIDNIGHT = Date.UTC(2026, 10, 30, 0, 0, 0, 0);
  const FIXED_MEC_BASE_USD = 9.98;
  const FIXED_MEC_DAILY_STEP = 0.01;
  const USD_IDR_API = "https://elsglobal-usd-idr-rate.ekaslhantue.workers.dev/v1/public/usd-idr";
  const FALLBACK_USD_IDR = 18292;
  let usdIdrRate = FALLBACK_USD_IDR;
  let lastRateFetch = 0;
  let lastRenderedUtcDay = Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth(), new Date().getUTCDate());

  function updateMecPrice() {
    const now = new Date();
    const utcToday = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
    const dayDiff = Math.max(0, Math.floor((utcToday - BASE_UTC_MIDNIGHT) / 86400000));
    const mecUsd = Number((FIXED_MEC_BASE_USD + dayDiff * FIXED_MEC_DAILY_STEP).toFixed(4));
    const mecIdr = mecUsd * usdIdrRate;
    const usdEl = document.getElementById("mobileMecPriceUsd");
    const idrEl = document.getElementById("mobileMecPriceIdr");
    const heading = document.getElementById("mobileMecPriceHeading");
    const note = document.getElementById("mobileMecPriceNote");
    if (usdEl) usdEl.textContent = "USDT " + mecUsd.toFixed(2) + " / MEC";
    if (idrEl) idrEl.textContent = "Rp" + Math.round(mecIdr).toLocaleString("id-ID") + " / MEC";
    if (heading) heading.textContent = currentLang === "en" ? "TODAY’S MEC PRICE" : "HARGA MEC HARI INI";
    if (note) note.textContent = currentLang === "en"
      ? "USDT shows the current ElsGlobal MEC price; IDR is calculated from the current USD–IDR rate."
      : "USDT mengikuti harga MEC ElsGlobal hari ini; nilai rupiah dihitung dari kurs USD–IDR terkini.";
  }

  async function refreshUsdIdrRate() {
    if (Date.now() - lastRateFetch < 300000) return;
    lastRateFetch = Date.now();
    try {
      const response = await fetch(USD_IDR_API, { cache: "no-store" });
      const data = await response.json();
      const rate = Number(data?.rate);
      const updatedAt = Number(data?.updatedAt);
      if (!data?.ok || !Number.isFinite(rate) || rate < 10000 || rate > 25000 ||
          !Number.isFinite(updatedAt) || updatedAt <= 0) {
        throw new Error("shared_usd_idr_rate_invalid");
      }
      usdIdrRate = rate;
    } catch (error) {
      // Keep the same fixed fallback used by the homepage.
    }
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
  updateTimeGreeting();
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
})();
