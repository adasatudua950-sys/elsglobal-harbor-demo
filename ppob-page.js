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

  const MEC_BASE_UTC = Date.UTC(2026, 10, 30, 0, 0, 0, 0);
  const MEC_BASE_USD = 9.98;
  const MEC_DAILY_STEP_USD = 0.01;
  const USD_IDR_API = "https://elsglobal-usd-idr-rate.ekaslhantue.workers.dev/v1/public/usd-idr";
  const FALLBACK_USD_IDR = 18292;
  let usdIdrRate = FALLBACK_USD_IDR;
  let lastRateFetch = 0;

  function updateMecPrice() {
    const now = new Date();
    const utcToday = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
    const dayDiff = Math.max(0, Math.floor((utcToday - MEC_BASE_UTC) / 86400000));
    const mecUsd = Number((MEC_BASE_USD + dayDiff * MEC_DAILY_STEP_USD).toFixed(2));
    const mecIdr = Math.round(mecUsd * usdIdrRate);
    const usdEl = document.getElementById("ppobMecPriceUsd");
    const idrEl = document.getElementById("ppobMecPriceIdr");
    const heading = document.getElementById("ppobMecPriceHeading");
    const note = document.getElementById("ppobMecPriceNote");
    if (usdEl) usdEl.textContent = "USDT " + mecUsd.toFixed(2) + " / MEC";
    if (idrEl) idrEl.textContent = "Rp" + mecIdr.toLocaleString("id-ID") + " / MEC";
    if (heading) heading.textContent = currentLang === "en" ? "TODAY’S MEC PRICE" : "HARGA MEC HARI INI";
    if (note) note.textContent = currentLang === "en"
      ? "USDT follows ElsGlobal’s daily MEC reference price; IDR uses the latest USD–IDR rate."
      : "USDT mengikuti harga acuan MEC harian ElsGlobal; nilai Rupiah memakai kurs USD–IDR terbaru.";
  }

  async function refreshUsdIdrRate() {
    if (Date.now() - lastRateFetch < 300000) return;
    lastRateFetch = Date.now();
    try {
      const response = await fetch(USD_IDR_API, { cache: "no-store" });
      const data = await response.json();
      const rate = Number(data?.rate);
      const updatedAt = Number(data?.updatedAt);
      if (data?.ok && Number.isFinite(rate) && rate >= 10000 && rate <= 25000 &&
          Number.isFinite(updatedAt) && updatedAt > 0) usdIdrRate = rate;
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
  window.setInterval(refreshUsdIdrRate, 300000);
})();
