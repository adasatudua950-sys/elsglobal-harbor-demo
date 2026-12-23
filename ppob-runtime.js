function updateTimeGreeting() {
  const headerEl = document.querySelector(".top-status-header");
  const titleEl = document.getElementById("timeGreetingTitle");
  const subEl = document.getElementById("timeGreetingSub");
  if (!titleEl || !subEl) return;

  const now = new Date();
  const hour = now.getHours();

  let greeting = t("morningTitle");
  let iconHtml = '<i class="fa-solid fa-sun" style="color:#fbbf24;"></i>';
  let quote = t("morningSub");
  let isMalam = false;

  if (hour >= 11 && hour < 15) {
    greeting = t("afternoonTitle");
    iconHtml = '<i class="fa-solid fa-cloud-sun" style="color:#38bdf8;"></i>';
    quote = t("afternoonSub");
  } else if (hour >= 15 && hour < 18) {
    greeting = t("eveningTitle");
    iconHtml = '<i class="fa-solid fa-cloud-sun" style="color:#fb923c;"></i>';
    quote = t("eveningSub");
  } else if (hour >= 18 || hour < 4) {
    greeting = t("nightTitle");
    isMalam = true;
    iconHtml = '<i class="fa-solid fa-moon" style="color:#1dd3f8;"></i>';
    quote = t("nightSub");
  }

  if (headerEl) {
    headerEl.classList.toggle("is-malam", isMalam);
  }
  titleEl.innerHTML = `${iconHtml}<span>${escapeHtml(greeting)}</span>`;
  subEl.textContent = quote;

}

function isEwalletProduct(productObj, productNameStr = "") {
  const idVal = String(productObj?.id || "").toLowerCase();
  const nameVal = String(productNameStr || productObj?.name || "").toLowerCase();
  if (/\b(pulsa|paket\s*data|kuota|data|pln|token\s*listrik|listrik|ppob)\b/.test(idVal + " " + nameVal)) {
    return false;
  }
  return /\b(e-?wallet|dompet\s*digital|dana|gopay|ovo|linkaja|shopeepay|topup\s*dana|topup\s*gopay|topup\s*ovo|topup\s*shopeepay)\b/.test(idVal + " " + nameVal);
}

function cleanUrlQueryParams() {
  if (window.location.search) {
    try {
      const params = new URLSearchParams(window.location.search);
      params.delete("id_produk");
      params.delete("produk");
      params.delete("harga");
      params.delete("tujuan");
      const qs = params.toString();
      const cleanUrl = window.location.protocol + "//" + window.location.host + window.location.pathname + (qs ? "?" + qs : "");
      window.history.replaceState({}, document.title, cleanUrl);
    } catch (e) {}
  }
}
