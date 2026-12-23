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
