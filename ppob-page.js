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
  window.setInterval(updateTimeGreeting, 60000);
})();
