// Configuration constants and network endpoints
const DEFAULT_SHEETS_WEBHOOK_URL = "https://script.google.com/macros/s/AKfycbyeqIMz93BtoAn-QTML3UBdt--sD3HPP9YL7cOCmBm6UpVBXr7uLKJ9m8fthhvQU66m/exec";
const ALLOWED_WEBHOOK_PREFIXES = [
  "https://script.google.com/macros/s/AKfycbyeqIMz93BtoAn-QTML3UBdt--sD3HPP9YL7cOCmBm6UpVBXr7uLKJ9m8fthhvQU66m/"
];
const GOOGLE_SHEETS_WEBHOOK_URL = (function() {
  try {
    const params = new URLSearchParams(window.location.search);
    const qUrl = (params.get("webhook") || "").trim();
    if (qUrl && ALLOWED_WEBHOOK_PREFIXES.some(prefix => qUrl.startsWith(prefix))) {
      return qUrl;
    }
  } catch (e) {}
  return DEFAULT_SHEETS_WEBHOOK_URL;
})();

const JALUR2_NET_KEY = "elsglobal_jalur2_net_v1";

function generateUniqueOrderId() {
  const timePart = Date.now().toString().slice(-6);
  const randPart = Math.floor(100 + Math.random() * 900);
  return `ORD-${timePart}${randPart}`;
}

const LOCKED_MERCHANT_ADDRESS = "me1nrnq23purh95la5yfs9ghm5d9yxc0u5qzul4hc";
const ELSGLOBAL_USDT_BEP20_ADDRESS = "0x29A6463B7B5c2865568714Efa0aB394CcE49c3F4";
const ELSGLOBAL_BINANCE_UID = "1129610623";
const BUY_MEC_PUBLIC_API_BASE = "https://elsglobal-mec-usdt-mainnet-staging.ekaslhantue.workers.dev";
const BUY_MEC_TURNSTILE_SITE_KEY = "0x4AAAAAAGtkDxNF1HBFJaHc";
let buyMecTurnstileWidgetId = null;
let buyMecTurnstileAction = "";
let buyMecTurnstileToken = "";
let buyMecTurnstileReady = false;
let activeBackendBuyMecOrder = null;
let pendingBackendBuyMecCreate = null;

function onloadElsGlobalTurnstile() {
  buyMecTurnstileReady = Boolean(window.turnstile && typeof window.turnstile.render === "function");
  try {
    const saved = JSON.parse(localStorage.getItem("elsglobal_buy_mec_backend_order") || "null");
    if (saved && typeof saved.orderId === "string" && /^BUY-MEC-[A-Za-z0-9-]{36}$/.test(saved.orderId)) {
      activeBackendBuyMecOrder = saved;
      const quote = document.getElementById("buyMecLockedQuote");
      if (quote) {
        quote.classList.remove("hidden-ui");
        document.getElementById("buyMecLockedOrderId").textContent = saved.orderId;
        document.getElementById("buyMecLockedAmount").textContent = formatTokenBaseUnits(saved.expectedStablecoinBaseUnits) + " " + saved.paymentToken;
        document.getElementById("buyMecLockedAddress").textContent = saved.paymentAddress || "-";
        document.getElementById("buyMecLockedRate").textContent = saved.lockedRate || "-";
        document.getElementById("buyMecLockedRecipient").textContent = saved.receiveAddress || "-";
      }
      document.getElementById("buyMecBscTxHashField")?.classList.remove("hidden-ui");
      document.getElementById("buyMecVerifyBtn")?.classList.remove("hidden-ui");
      document.getElementById("payBtn")?.classList.add("hidden-ui");
      setBuyMecBackendStatus(currentLang === "en" ? "Previous order restored. Continue with BSC payment verification." : "Pesanan sebelumnya dipulihkan. Lanjutkan dengan verifikasi pembayaran BSC.");
    }
  } catch (_) {}
  syncBuyMecTurnstileVisibility();
}

function syncBuyMecTurnstileVisibility() {
  const panel = document.getElementById("buyMecBackendPanel");
  const widget = document.getElementById("buyMecTurnstileWidget");
  const shouldShow = Boolean(isStablecoinMode && selectedStablecoinDirection === "buy" && selectedBuyPaymentRoute !== "BINANCE_UID");
  if (panel) panel.classList.toggle("hidden-ui", !shouldShow);
  const payButton = document.getElementById("payBtn");
  if (payButton) payButton.classList.toggle("hidden-ui", Boolean(shouldShow && activeBackendBuyMecOrder));
  if (!shouldShow || !widget || !buyMecTurnstileReady) return;
  const wantedAction = activeBackendBuyMecOrder ? "verify_buy_bsc" : "create_buy_order";
  if (buyMecTurnstileWidgetId !== null && buyMecTurnstileAction === wantedAction) return;
  if (buyMecTurnstileWidgetId !== null) {
    try { window.turnstile.remove(buyMecTurnstileWidgetId); } catch (_) {}
    buyMecTurnstileWidgetId = null;
  }
  buyMecTurnstileToken = "";
  buyMecTurnstileAction = wantedAction;
  widget.innerHTML = "";
  try {
    buyMecTurnstileWidgetId = window.turnstile.render(widget, {
      sitekey: BUY_MEC_TURNSTILE_SITE_KEY,
      action: wantedAction,
      theme: "dark",
      callback: (token) => { buyMecTurnstileToken = String(token || ""); },
      "expired-callback": () => { buyMecTurnstileToken = ""; },
      "error-callback": () => { buyMecTurnstileToken = ""; }
    });
  } catch (_) {
    buyMecTurnstileWidgetId = null;
    const status = document.getElementById("buyMecBackendStatus");
    if (status) status.textContent = currentLang === "en"
      ? "Security verification could not be loaded. Please refresh and try again."
      : "Verifikasi keamanan belum dapat dimuat. Silakan refresh lalu coba kembali.";
  }
}

function mecAmountToBaseUnits(value) {
  const raw = String(value ?? "").trim();
  if (!/^\d+(?:\.\d{1,8})?$/.test(raw)) throw new Error("invalid_mec_amount");
  const [whole, fraction = ""] = raw.split(".");
  const units = BigInt(whole) * 100000000n + BigInt((fraction + "00000000").slice(0, 8));
  if (units < 10000000n) throw new Error("minimum_mec_amount_not_met");
  return units.toString();
}

function formatTokenBaseUnits(value, decimals = 18) {
  const units = BigInt(String(value || "0"));
  const divisor = 10n ** BigInt(decimals);
  const whole = units / divisor;
  const fraction = String(units % divisor).padStart(decimals, "0").slice(0, 4);
  return whole.toString() + "." + fraction;
}

function resetBuyMecTurnstile() {
  buyMecTurnstileToken = "";
  if (buyMecTurnstileWidgetId !== null && window.turnstile && typeof window.turnstile.reset === "function") {
    try { window.turnstile.reset(buyMecTurnstileWidgetId); } catch (_) {}
  }
}

function setBuyMecBackendStatus(message, isError = false) {
  const node = document.getElementById("buyMecBackendStatus");
  if (node) {
    node.textContent = message;
    node.dataset.state = isError ? "error" : "info";
  }
}

async function callBuyMecPublicApi(path, payload, method = "POST") {
  const response = await fetch(BUY_MEC_PUBLIC_API_BASE + path, {
    method,
    headers: { "content-type": "application/json", accept: "application/json" },
    ...(method === "POST" ? { body: JSON.stringify(payload) } : {}),
    cache: "no-store",
    credentials: "omit"
  });
  let result = {};
  try { result = await response.json(); } catch (_) {}
  if (!response.ok) {
    const error = new Error(String(result.error || "buy_mec_request_failed"));
    error.status = response.status;
    throw error;
  }
  return result;
}

async function processBackendBuyMecOrder() {
  const status = document.getElementById("buyMecBackendStatus");
  const verifyButton = document.getElementById("buyMecVerifyBtn");
  const amountInput = document.getElementById("buyUsdtAmountInput");
  const senderInput = document.getElementById("buyPaymentSenderAddress");
  const recipientInput = document.getElementById("stablecoinDestAddress");
  if (!buyMecTurnstileToken) {
    setBuyMecBackendStatus(currentLang === "en"
      ? "Complete the Cloudflare security check first."
      : "Selesaikan pemeriksaan keamanan Cloudflare terlebih dahulu.", true);
    return;
  }
  if (activeBackendBuyMecOrder) {
    setBuyMecBackendStatus(currentLang === "en" ? "Enter the BSC transaction hash, then select Verify payment." : "Masukkan Tx Hash BSC, lalu pilih Verifikasi pembayaran.");
    return;
  }
  let requestedMecBaseUnits;
  try { requestedMecBaseUnits = mecAmountToBaseUnits(amountInput?.value || ""); }
  catch (_) {
    setBuyMecBackendStatus(currentLang === "en" ? "Enter at least 0.1 MEC with up to 8 decimal places." : "Masukkan minimal 0,1 MEC dengan maksimal 8 angka desimal.", true);
    return;
  }
  const sender = String(senderInput?.value || "").trim();
  const recipient = String(recipientInput?.value || "").trim();
  if (!/^0x[a-fA-F0-9]{40}$/.test(sender)) {
    setBuyMecBackendStatus(currentLang === "en" ? "Enter a valid public BSC sender address." : "Masukkan alamat publik pengirim BSC yang valid.", true);
    return;
  }
  if (!/^me1[a-z0-9]{20,}$/i.test(recipient)) {
    setBuyMecBackendStatus(currentLang === "en" ? "Enter a valid ME Network recipient address." : "Masukkan alamat penerima ME Network yang valid.", true);
    return;
  }
  const button = document.getElementById("payBtn");
  if (button) button.disabled = true;
  setBuyMecBackendStatus(currentLang === "en" ? "Creating a locked payment order..." : "Membuat pesanan dengan nominal pembayaran terkunci...");
  try {
    if (!pendingBackendBuyMecCreate) {
      pendingBackendBuyMecCreate = {
        idempotencyKey: "els-buy-mec-" + (window.crypto?.randomUUID ? crypto.randomUUID() : Date.now() + "-" + Math.random().toString(16).slice(2)),
        requestedMecBaseUnits,
        stablecoinSymbol: String(selectedStablecoinAsset || "USDT").toUpperCase(),
        expectedBscSenderAddress: sender,
        expectedMeRecipientAddress: recipient
      };
    }
    const result = await callBuyMecPublicApi("/v1/public/buy-orders", {
      ...pendingBackendBuyMecCreate,
      turnstileToken: buyMecTurnstileToken
    });
    buyMecTurnstileToken = "";
    activeBackendBuyMecOrder = {
      orderId: result.orderId,
      expectedStablecoinBaseUnits: String(result.expectedStablecoinBaseUnits),
      paymentAddress: result.paymentAddress,
      paymentToken: result.paymentToken,
      receiveAddress: result.receiveAddress,
      lockedRate: result.lockedRate,
      status: result.status
    };
    pendingBackendBuyMecCreate = null;
    try { localStorage.setItem("elsglobal_buy_mec_backend_order", JSON.stringify(activeBackendBuyMecOrder)); } catch (_) {}
    const quote = document.getElementById("buyMecLockedQuote");
    if (quote) {
      quote.classList.remove("hidden-ui");
      document.getElementById("buyMecLockedOrderId").textContent = result.orderId || "-";
      document.getElementById("buyMecLockedAmount").textContent = formatTokenBaseUnits(result.expectedStablecoinBaseUnits) + " " + result.paymentToken;
      document.getElementById("buyMecLockedAddress").textContent = result.paymentAddress || "-";
      document.getElementById("buyMecLockedRate").textContent = result.lockedRate || "-";
      document.getElementById("buyMecLockedRecipient").textContent = result.receiveAddress || "-";
    }
    const hashField = document.getElementById("buyMecBscTxHashField");
    if (hashField) hashField.classList.remove("hidden-ui");
    if (verifyButton) verifyButton.classList.remove("hidden-ui");
    setBuyMecBackendStatus(currentLang === "en"
      ? "Order created. Send the exact amount to the address shown, then submit the BSC transaction hash."
      : "Pesanan berhasil dibuat. Kirim nominal persis ke alamat di atas, lalu masukkan Tx Hash BSC.");
    syncBuyMecTurnstileVisibility();
    if (button) button.classList.add("hidden-ui");
  } catch (error) {
    resetBuyMecTurnstile();
    const message = error.message === "buy_mec_disabled"
      ? (currentLang === "en" ? "Staging checkout is still disabled by the Worker safety gates." : "Checkout staging masih dinonaktifkan oleh pengaman Worker.")
      : (currentLang === "en" ? "Order could not be created (" + error.message + ")." : "Pesanan belum dapat dibuat (" + error.message + ").");
    setBuyMecBackendStatus(message, true);
    syncBuyMecTurnstileVisibility();
  } finally {
    if (button) button.disabled = false;
  }
}

async function verifyBackendBuyMecPayment() {
  const hash = String(document.getElementById("buyMecBscTxHash")?.value || "").trim();
  if (!activeBackendBuyMecOrder?.orderId) {
    setBuyMecBackendStatus(currentLang === "en" ? "Create an order first." : "Buat pesanan terlebih dahulu.", true);
    return;
  }
  if (!/^0x[a-fA-F0-9]{64}$/.test(hash)) {
    setBuyMecBackendStatus(currentLang === "en" ? "Enter a valid BSC transaction hash (0x + 64 hex characters)." : "Masukkan Tx Hash BSC yang valid (0x + 64 karakter heksadesimal).", true);
    return;
  }
  if (!buyMecTurnstileToken || buyMecTurnstileAction !== "verify_buy_bsc") {
    setBuyMecBackendStatus(currentLang === "en" ? "Complete the new security check for payment verification." : "Selesaikan pemeriksaan keamanan baru untuk verifikasi pembayaran.", true);
    return;
  }
  const button = document.getElementById("buyMecVerifyBtn");
  if (button) button.disabled = true;
  setBuyMecBackendStatus(currentLang === "en" ? "Verifying the BSC payment..." : "Memverifikasi pembayaran BSC...");
  try {
    const result = await callBuyMecPublicApi("/v1/public/buy-orders/" + encodeURIComponent(activeBackendBuyMecOrder.orderId) + "/verify-bsc", {
      txHash,
      turnstileToken: buyMecTurnstileToken
    });
    buyMecTurnstileToken = "";
    let currentStatus = result.order?.status || result.status || result.verification?.reason || "PAYMENT_VERIFIED";
    try {
      const statusResult = await callBuyMecPublicApi("/v1/public/buy-orders/" + encodeURIComponent(activeBackendBuyMecOrder.orderId) + "/status", null, "GET");
      currentStatus = statusResult.status || currentStatus;
    } catch (_) {}
    const statusText = String(currentStatus);
    resetBuyMecTurnstile();
    setBuyMecBackendStatus(currentLang === "en"
      ? "Payment verification response: " + statusText + ". MEC payout remains a separate admin-controlled step."
      : "Hasil verifikasi pembayaran: " + statusText + ". Payout MEC tetap merupakan tahap terpisah yang dikendalikan admin.");
  } catch (error) {
    resetBuyMecTurnstile();
    const message = error.message === "bsc_payment_pending"
      ? (currentLang === "en" ? "Payment found but 12 confirmations are not complete yet. Retry later." : "Pembayaran ditemukan tetapi 12 konfirmasi belum terpenuhi. Coba lagi nanti.")
      : error.message === "buy_mec_disabled"
        ? (currentLang === "en" ? "Staging verification is disabled by the Worker safety gates." : "Verifikasi staging dinonaktifkan oleh pengaman Worker.")
        : (currentLang === "en" ? "Payment verification failed (" + error.message + ")." : "Verifikasi pembayaran gagal (" + error.message + ").");
    setBuyMecBackendStatus(message, true);
  } finally {
    if (button) button.disabled = false;
    syncBuyMecTurnstileVisibility();
  }
}

let selectedBuyPaymentRoute = "BEP20";
let wasBuyPaymentRouteChoiceAvailable = false;
let wasSellPayoutRouteChoiceAvailable = false;
const TESTNET_FAUCET_ADDRESS = "me1tj4ycvkunqw4wvg2898nx8n6c6eem6fc036vn0";
const LOCKED_RPC_URL = "https://beta-hub-26657.explorer-testnet.me";
const LOCKED_CHAIN_ID = "mechain_400-1";
const LOCKED_EXPLORER_URL = "https://www.explorer-testnet.me/";

const LOCKED_MAINNET_CHAIN_ID = "me-chain";
const LOCKED_MAINNET_EXPLORER_URL = "https://explorer.mec.me/";
const LOCKED_MAINNET_TX_EXPLORER_BASE = "https://explorer.mec.me/en-US/transactions/";
const LOCKED_MAINNET_REST_URL = "https://api.mec.me";
const LOCKED_MAINNET_PORTAL_URL = "https://www.mec.me/";
const LOCKED_MAINNET_BRIDGE_URL = "https://bridge.mec.me/";
const LOCKED_MAINNET_COMMUNITY_URL = "https://www.mec.me/en-US/community";

const LOCKED_SYMBOL = "MEC";

const BASE_UTC_MIDNIGHT = Date.UTC(2026, 10, 30, 0, 0, 0, 0);
const FALLBACK_USD_IDR = 18292;
const FIXED_BUFFER_RATE = 0.08;
const FIXED_STABLECOIN_MARGIN_RATE = 0.04;
const FIXED_MEC_BASE_USD = 9.98;
const FIXED_MEC_DAILY_STEP = 0.01;
const CACHE_KEY = "elsglobal_usd_idr_cache_v4";
const CACHE_TTL_MS = 5 * 60 * 1000; // 5 menit
const HISTORY_KEY = "elsglobal_checkout_history_v1";
const ACTIVE_SELECTION_KEY = "elsglobal_active_selection_v1";
const LANG_KEY = "elsglobal_ui_lang_v1";

// Bilingual translation dictionaries (ID / EN)
const I18N = {
  id: {
    htmlLang: "id",
    splashSub: "Kasir Digital & Penukaran MEC",
    greetingFallbackTitle: "Selamat Datang",
    greetingFallbackSub: "Menyiapkan sapaan sesuai waktu perangkat Anda...",
    morningTitle: "Selamat Pagi",
    morningSub: "Awali pagi dengan langkah ringan—utilitas MEC siap menemani kebutuhan harian Anda.",
    afternoonTitle: "Selamat Siang",
    afternoonSub: "Tetap produktif di tengah hari—tukar MEC jadi pulsa, data, PLN, atau e-wallet tanpa ribet.",
    eveningTitle: "Selamat Sore",
    eveningSub: "Jelang senja, pastikan kuota, pulsa, dan token listrik aman sebelum aktivitas berlanjut.",
    nightTitle: "Selamat Malam",
    nightSub: "Saat yang lain beristirahat, utilitas MEC terus bekerja nyata—selesaikan kebutuhan digital Anda malam ini dengan tenang.",
    brandSubtitle: "Layanan Digital, PPOB & Penukaran MEC",
    communityDisclaimer: "ElsGlobal merupakan layanan komunitas yang bertujuan membantu anggota menambah pasokan MEC serta melakukan penukaran atau pencairan aset digital melalui layanan yang tersedia. ElsGlobal bukan bursa kripto, broker, lembaga keuangan, perusahaan investasi, maupun penasihat keuangan. ElsGlobal tidak menjanjikan keuntungan atau imbal hasil investasi dan tidak mengelola dana untuk tujuan investasi. Transaksi aset digital memiliki risiko, termasuk perubahan nilai, gangguan jaringan, keterlambatan, serta kesalahan alamat tujuan. Pengguna bertanggung jawab memastikan detail transaksi dan alamat wallet sebelum melakukan konfirmasi. Seluruh layanan tunduk pada ketentuan yang berlaku.",
    earlyBadge: "✦ Built by Early ME Pass & MEC Community",
    refreshPageBtn: "Refresh",
    kasirHeading: "Kasir Digital ElsGlobal",
    rateBadgePrefix: "USD-IDR",
    rateLoading: "Memuat...",
    sourceFallback: "Kurs Pusat",
    sourceFallbackShort: "Kurs Pusat",
    sourceLive: "Live API",
    sourceYesterdayCache: "Cache Kemarin",
    customerIdLabel: "Nomor HP / ID Pelanggan PLN / Nomor E-Wallet Tujuan",
    customerIdPlaceholder: "Terisi otomatis dari kategori produk",
    savedTargetLastTx: "Nomor transaksi terakhir",
    savedTargetSavedHistory: "Riwayat Tersimpan",
    serviceMenuLabel: "Layanan Digital & PPOB ElsGlobal X Meta Earth",
    badgePulsa: "Pulsa",
    titlePulsa: "Pulsa Reguler",
    subPulsa: "Tukar MEC menjadi pulsa",
    badgeData: "Data",
    titleData: "Paket Data",
    subData: "Tukar MEC menjadi paket data",
    badgePln: "PLN",
    titlePln: "Token Listrik",
    subPln: "Tukar MEC menjadi token listrik",
    badgeEwallet: "E-Wallet",
    titleEwallet: "Dompet Digital",
    subEwallet: "Tukar MEC menjadi saldo e-wallet",
    badgeStablecoin: "USDT / USDC",
    titleStablecoin: "BELI / JUAL MEC",
    subStablecoin: "Beli MEC dengan USDT • Jual MEC untuk USDT / USDC",
    readyStablecoin: "● Ready",
    readyEwallet: "● Ready",
    readyPulsa: "● Ready",
    readyData: "● Ready",
    readyPln: "● Ready",
    badgeComingSoon: "Coming Soon",
    titleComingSoon: "Layanan Berikutnya",
    subComingSoon: "Segera hadir di ekosistem MEC",
    readyComingSoon: "◐ Coming Soon",
    comingSoonModalTitle: "Segera Hadir (Coming Soon)",
    comingSoonModalBody: "Kartu produk ke-6 ini sedang dalam tahap persiapan integrasi layanan berikutnya di <strong>ElsGlobal × Meta Earth</strong>. Pantau pembaruan resminya.",
    swapBoxTitle: "BELI / JUAL MEC — USDT / USDC",
    btnCloseSwap: "Tutup",
    lblSelectStablecoin: "Pilih Aset Penerima (USDT / USDC)",
    lblSwapNetwork: "Pilih Jaringan (Alamat Wallet)",
    walletNetActiveBadge: "AKTIF",
    walletNetOffBadge: "NONAKTIF",
    lblSwapMecInput: "Jumlah MEC yang ingin dijual (minimal 0.1 MEC)",
    lblDestAddrPrefix: "Alamat Wallet Penerima",
    lblDestAddrSuffix: "Anda",
    swapFeeCaption: "Konversi otomatis berbasis harga MEC harian",
    swapBep20OnlyNotice: "MEC dikirim melalui <strong>ME Network</strong>; alamat penerima USDT/USDC hanya <strong>BEP-20 (BSC)</strong>.",
    swapOptBep20: "BEP-20 (BSC)",
    swapDestPlaceholderBep20: "Tempel alamat wallet BEP-20 USDT/USDC tujuan Anda (0x...)",
    swapLockedNetTitle: "Jaringan Belum Aktif",
    swapLockedNetBody: "Alamat penerima USDT/USDC untuk Jual MEC hanya menggunakan <strong>BEP-20 (BSC)</strong>. ME Network digunakan untuk pengiriman MEC.",
    swapInvalidBep20AddrTitle: "Alamat Tujuan Tidak Valid",
    swapInvalidBep20AddrBody: "Masukkan alamat penerima USDT/USDC BEP-20 yang valid, diawali <strong>0x</strong> dan terdiri dari 42 karakter.",
    swapDestHintIdle: "Tempel alamat penerima USDT/USDC BEP-20 (0x...)",
    swapDestHintValid: "✓ Alamat wallet tujuan valid",
    swapDestHintInvalid: "⚠ Masukkan alamat BEP-20 yang diawali 0x dan terdiri dari 42 karakter",
    swapReceivePrefix: "Terima Bersih",
    lblSumNetEwallet: "E-wallet diterima:",
    lblSumNetStablecoin: "Terima bersih tanpa potongan:",
    lblSumProductReceived: "Item diterima:",
    lblSelectedAsset: "Aset dipilih:",
    lblSelectedEwallet: "E-wallet dipilih:",
    lblSelectedItem: "Item dipilih:",
    lblReceivedEwallet: "E-wallet diterima:",
    lblReceivedItem: "Item diterima:",
    swapOrderPrefix: "Jual",
    swapMissingMecTitle: "Minimal Penukaran 0.1 MEC",
    swapMissingMecBody: "Minimal penukaran MEC ke USDT / USDC adalah <strong>0.1 MEC</strong>. Silakan sesuaikan jumlah MEC yang dikirim.",
    swapMissingAddrTitle: "Alamat Wallet Penerima Wajib Diisi",
    swapMissingAddrBody: "Silakan masukkan alamat wallet <strong>USDT / USDC</strong> tujuan Anda pada jaringan yang dipilih. Alamat penerima harus diisi secara manual.",
    goLabel: "Pilih",
    mepassRegTitle: "Daftar Meta Earth ME Pass",
    mepassRegSub: "Belum punya akun ME Pass? Daftar lewat tautan referral resmi",
    mepassRegCta: "Daftar",
    activeProductPrefix: "Produk aktif",
    activeTargetPrefix: "Tujuan",
    lblSumProduct: "Item dipilih:",
    lblSumSwapNetwork: "Jaringan Dipilih:",
    lblSumPriceIdr: "Harga Produk (IDR):",
    lblSumMecPrice: "Harga Pasar MEC",
    lblSumUsdIdr: "Kurs USD–IDR:",
    lblSumMecIdr: "Harga 1 MEC (IDR):",
    lblSumToken: "Jumlah Penukaran MEC:",
    lblSumNetworkFee: "Biaya Layanan Jaringan:",
    lblSumTotalMec: "Total MEC Dikirim:",
    utilityNote: "✓ Harga mengikuti pembaruan harian 00:00 UTC & real-time pasar serta pergerakan kurs yang berlaku.",
    paymentMethodLabel: "Metode Penukaran MEC (Internal & Web3 On-Chain)",
    tabMepass: "Meta Earth Mainnet",
    tabWeb3: "Web3 / Testnet",
    qrTitle: "MEC payment address (ME Pass)",
    qrSendPrefix: "Kirim tepat",
    qrSendSuffix: "ke alamat merchant ElsGlobal — scan QR atau salin alamat.",
    copyBtn: "Salin",
    copiedBtn: "Tersalin!",
    copyFailedBtn: "Gagal Salin",
    pasteBtn: "Tempel",
    manualTxPlaceholder: "Tempel Tx Hash / ID Transfer ME Pass (atau terdeteksi otomatis)",
    watcherTitleScanning: "Auto-Deteksi Transfer Masuk On-Chain",
    watcherTitleMatched: "Transfer MEC Masuk Terdeteksi On-Chain (Terkunci)",
    watcherScanningDetail: "Memantau transaksi masuk ke alamat merchant & jaringan aktif...",
    watcherMatchedDetail: "Tx Hash terbaru/terakhir dikunci otomatis agar tidak berganti.",
    watcherSenderLabel: "Alamat Pengirim:",
    watcherHashLabel: "Tx Hash Terdeteksi:",
    watcherCheckNowBtn: "Refresh",
    jalur2TestnetTitle: "Mode Pengujian ME Hub Testnet",
    btnJalur2Testnet: "Testnet (mechain_400-1)",
    btnJalur2Mainnet: "Mainnet (me-chain)",
    jalur2TestnetDesc: "Mode <strong>Testnet</strong> aktif untuk simulasi pengiriman &amp; penukaran <strong>MEC Testnet</strong> tanpa risiko dana asli. Klaim token uji coba lewat Faucet lalu tempel atau generate Tx Hash untuk uji alur tutorial.",
    jalur2MetaChainId: "Chain ID",
    jalur2MetaRpc: "RPC Endpoint",
    jalur2MetaRest: "REST API",
    btnTestnetSim: "Buat Tx Hash Simulasi Testnet",
    faucetLink: "Faucet Testnet",
    explorerTestnetLink: "Explorer Testnet",
    jalur2FaucetLabel: "Alamat MEC Faucet Uji Coba",
    jalur2FaucetHint: "Salin alamat faucet ini bila ingin mencoba kirim MEC faucet (Testnet).",
    jalur2TestnetHashPlaceholder: "Ketik atau tempel Tx Hash Testnet (64 hex atau simulasi)",
    jalur2MainnetTitle: "Jaringan Utama Meta Earth Mainnet",
    jalur2MainnetDescPrefix: "Mode <strong>Mainnet (",
    jalur2MainnetDescSuffix: ")</strong> aktif. Kirim <strong>MEC Mainnet</strong> ke alamat merchant di bawah lalu klik refresh <strong>Tx Hash asli (64 hex)</strong> akan terdeteksi otomatis.",
    jalur2MerchantLabel: "Alamat Merchant Mainnet",
    jalur2MainnetChainId: "Mainnet Chain ID",
    jalur2MainnetExplorer: "Block Explorer",
    jalur2MainnetBridge: "Bridge Resmi",
    jalur2MainnetHashPlaceholder: "Tempel Tx Hash Mainnet asli (64 karakter hex)",
    payBtnDefault: "Konfirmasi & Proses Transaksi",
    payBtnMainnet: "Konfirmasi & Proses Transaksi",
    payBtnTestnet: "Konfirmasi & Proses Transaksi",
    historyHeading: "Riwayat Pesanan Terbaru",
    historyClear: "Bersihkan",
    historyEmpty: "Belum ada transaksi tercatat di sesi ini.",
    lookupPlaceholder: "Cek / Pulihkan Order ID (contoh: ORD-65894260)",
    lookupBtn: "Cek / Pulihkan",
    lookupNeedId: "Masukkan Order ID terlebih dahulu (contoh: ORD-65894260).",
    lookupNoWebhook: "Webhook verifikasi pesanan belum dikonfigurasi.",
    lookupChecking: "Mengambil status & kode token untuk",
    lookupFoundPrefix: "Status",
    lookupFoundToken: "Kode Token/SN ditemukan",
    lookupNotFoundPrefix: "Order ID",
    lookupNotFoundSuffix: "belum ditemukan atau belum berstatus SELESAI.",
    lookupError: "Gagal mengambil data pesanan. Coba beberapa saat lagi.",
    historyStatusLabel: "Status",
    historyViewReceipt: "Lihat Struk",
    historyViewToken: "& Token",
    defaultProductName: "Contoh produk",
    defaultProductCategory: "Produk Digital",
    receiptCompletedTitle: "✓ ORDER SELESAI & PRODUK DIGITAL TERKIRIM",
    receiptPendingTitle: "⏳ Memverifikasi Transaksi & Memproses Pesanan",
    receiptProductLabel: "Harga Produk:",
    receiptTokenLabel: "Kode Token / SN Pengisian:",
    receiptTokenFallback: "BERHASIL DIPROSES",
    copyTokenBtn: "Salin Token",
    receiptPendingNote: "Pesanan tercatat ke sistem dan status dicek berkala setiap 5 detik.",
    receiptOrderId: "Order ID:",
    receiptSender: "Pengirim On-Chain:",
    receiptMethod: "Metode:",
    receiptTarget: "Tujuan:",
    receiptProduct: "Produk:",
    receiptAmount: "Nominal Penukaran:",
    receiptMerchant: "Merchant Tujuan:",
    receiptRefTx: "Ref Tx:",
    flowStep1: "Pilih & Cek",
    flowStep2: "Kirim MEC",
    flowStep3: "Item diterima",
    heroTargetLabel: "Tujuan / Penerima",
    heroReceivedLabel: "Item diterima",
    heroSendLabel: "Jumlah Kirim",
    stageRecorded: "Pesanan Tercatat",
    stageVerifying: "Verifikasi & Proses",
    stageCompleted: "Item diterima",
    copySummaryBtn: "Salin Ringkasan",
    receiptCheckExplorer: "Cek Explorer",
    btnResetOrder: "Buat Pesanan Baru",
    syncQueue: "Terkirim ke Antrean Proses",
    syncLocal: "Mode Lokal",
    syncVerified: "Terverifikasi",
    syncVerifiedSent: "Terverifikasi & Terkirim",
    syncSavedHistory: "Riwayat Tersimpan",
    statusDone: "SELESAI",
    statusPending: "MENUNGGU_VERIFIKASI",
    statusInsufficientAmount: "JUMLAH_KURANG",
    statusProcessingShort: "Diproses",
    statusLocalShort: "Lokal",
    netParamsHeading: "Parameter Jaringan & Kurs",
    netParamsDesc: "Menampilkan parameter resmi <strong>Meta Earth Mainnet (me-chain)</strong> untuk informasi jaringan dan alur layanan <strong>MEC</strong>. Kurs <strong>USD–IDR</strong> dan nilai <strong>MEC</strong> diperbarui otomatis setiap 00:00 UTC.",
    mecDailyIdrPrefix: "Harga MEC hari ini",
    usdIdrLabel: "Kurs USD–IDR (Auto Multi-API)",
    rateSyncChecking: "Sinkronisasi kurs otomatis: memeriksa...",
    rateSyncAutoPrefix: "Otomatis",
    mainnetGroupTitle: "Meta Earth Mainnet",
    mainnetChainIdLabel: "Chain ID Mainnet",
    mainnetExplorerLabel: "Block Explorer Mainnet",
    mainnetExplorerTitle: "Buka Block Explorer Mainnet Meta Earth",
    linkMainnetPortal: "Portal Meta Earth",
    linkMainnetBridge: "Bridge MEC",
    mainnetCommunityLink: "Komunitas Meta Earth",
    testnetGroupTitle: "Meta Earth Testnet (Simulasi)",
    testnetRpcLabel: "RPC URL Testnet",
    testnetChainIdLabel: "Chain ID Testnet",
    testnetExplorerLabel: "Block Explorer Testnet",
    testnetExplorerTitle: "Buka Block Explorer Testnet Meta Earth",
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
    guideCardTitle: "Open MEC to USDT / USDC swap flow guide page",
    playstoreNote: "Bagian dari layanan digital &amp; PPOB <strong>ELSGLOBAL</strong> yang berjalan di Android (Play Store) dan jalur referral.",
    playstoreBadge: "ELSGLOBAL on Play Store",
    playstoreTitle: "Open ELSGLOBAL app on Google Play Store",
    modalBrandSub: "Notifikasi Kasir Digital",
    modalCloseLabel: "Tutup",
    modalDefaultTitle: "Perhatian",
    modalOkLabel: "Mengerti",
    modalCloseBtn: "Tutup",
    modalFixBtn: "Perbaiki",
    modalReadyBtn: "Siap",
    modalContinueBtn: "Lanjutkan",
    modalFillHashBtn: "Isi Tx Hash",
    pasteHashTitle: "Siap Tempel Tx Hash / ID Transfer",
    pasteHashBody: "Setelah menutup pop-up ini, tekan dan tahan pada kolom <strong>Tx Hash / ID Transfer ME Pass</strong> lalu pilih <strong>Tempel</strong> (atau <strong>Paste</strong> di keyboard) agar pesanan Anda segera diproses.",
    pasteJalur2Title: "Siap Tempel Tx Hash",
    pasteJalur2Body: "Setelah menutup pop-up ini, tekan dan tahan pada kolom <strong>Tx Hash</strong> di Jalur 2 lalu pilih <strong>Tempel</strong> (atau <strong>Paste</strong> di keyboard) agar pesanan Anda segera diproses.",
    simHashTitle: "Tx Hash Simulasi Testnet Dibuat",
    simHashBodyPrefix: "Hash uji coba",
    simHashBodyMiddle: "telah diisikan ke kolom Tx Hash untuk kebutuhan perekaman tutorial di jaringan",
    simHashBodySuffix: ". Klik tombol konfirmasi di bawah untuk memproses.",
    missingTargetTitle: "Nomor Tujuan Belum Dipilih",
    missingTargetBody: "Silakan pilih salah satu kategori produk pada menu di beranda terlebih dahulu untuk menentukan <strong>Nomor HP / ID Pelanggan PLN / Nomor E-Wallet</strong> tujuan.",
    missingHashTitle: "Tx Hash / ID Transfer Wajib Diisi",
    missingHashMainnet: "Silakan kirim MEC Mainnet ke alamat merchant lalu refresh atau tempel <strong>Tx Hash Mainnet (64 hex)</strong> sebelum konfirmasi.",
    missingHashTestnet: "Silakan kirim MEC ke alamat merchant atau klik <strong>Buat Tx Hash Simulasi Testnet</strong> di tab Jalur 2, lalu pastikan Tx Hash terisi sebelum konfirmasi.",
    invalidHashTitle: "Tx Hash Tidak Valid",
    invalidHashMainnet: "Pada mode <strong>Mainnet (me-chain)</strong>, masukkan <strong>Tx Hash asli (64 karakter hex)</strong> dari Block Explorer Mainnet. Hash simulasi Testnet tidak dapat dipakai di Mainnet.",
    invalidHashTestnet: "Masukkan <strong>Tx Hash asli (64 karakter hex)</strong> dari transaksi blockchain atau klik <strong>Buat Tx Hash Simulasi Testnet</strong> di tab Jalur 2. Teks asal-asalan ditolak otomatis.",
    verifyingHashBtn: "Memverifikasi Tx Hash...",
    sendingOrderBtn: "Mengirim Data Pesanan...",
    verifyFailedTitle: "Verifikasi Tx Hash Testnet Gagal",
    verifyErrFormat: "Tx Hash format harus berupa 64 karakter heksadesimal (atau Tx Hash simulasi resmi).",
    verifyErrChainError: "Transaksi ditemukan di Testnet namun berstatus gagal/error di blockchain.",
    verifyErrNotFound: "Tx Hash tidak ditemukan di jaringan ME Hub Testnet (mechain_400-1). Pastikan hash transaksi sudah terkirim & terkonfirmasi.",
    verifyErrGeneric: "Tx Hash tidak valid pada jaringan Testnet."
  },
  en: {
    htmlLang: "en",
    splashSub: "Digital Cashier & MEC Redemption",
    greetingFallbackTitle: "Welcome",
    greetingFallbackSub: "Preparing greeting based on your device time...",
    morningTitle: "Good Morning",
    morningSub: "Start your morning light—MEC utility is ready to support your everyday digital needs.",
    afternoonTitle: "Good Afternoon",
    afternoonSub: "Stay productive midday—redeem MEC for mobile credit, data, PLN tokens, or e-wallets with ease.",
    eveningTitle: "Good Evening",
    eveningSub: "Before dusk, make sure your data quota, credit, and power token are set for the hours ahead.",
    nightTitle: "Good Night",
    nightSub: "While others rest, MEC utility keeps working in practice—complete your digital top-ups calmly tonight.",
    brandSubtitle: "Digital Services, PPOB & MEC Redemption",
    communityDisclaimer: "ElsGlobal is a community service designed to help members increase their MEC supply and exchange or redeem digital assets through available services. ElsGlobal is not a cryptocurrency exchange, broker, financial institution, investment company, or financial adviser. ElsGlobal does not promise investment profits or returns and does not manage funds for investment purposes. Digital asset transactions involve risks, including price fluctuations, network disruptions, delays, and incorrect destination addresses. Users are responsible for checking transaction details and wallet addresses before confirmation. All services are subject to applicable terms.",
    earlyBadge: "✦ Built by Early ME Pass & MEC Community",
    refreshPageBtn: "Refresh",
    kasirHeading: "ElsGlobal Digital Cashier",
    rateBadgePrefix: "USD-IDR",
    rateLoading: "Loading...",
    sourceFallback: "Central Rate",
    sourceFallbackShort: "Central Rate",
    sourceLive: "Live API",
    sourceYesterdayCache: "Yesterday Cache",
    customerIdLabel: "Phone Number / PLN Customer ID / Destination E-Wallet Number",
    customerIdPlaceholder: "Auto-filled from selected product category",
    savedTargetLastTx: "Last transaction target",
    savedTargetSavedHistory: "Saved History",
    serviceMenuLabel: "ElsGlobal X Meta Earth Digital & PPOB Services",
    badgePulsa: "Credit",
    titlePulsa: "Regular Mobile Credit",
    subPulsa: "Redeem MEC for mobile credit",
    badgeData: "Data",
    titleData: "Data Packages",
    subData: "Redeem MEC for mobile data",
    badgePln: "PLN",
    titlePln: "Electricity Token",
    subPln: "Redeem MEC for PLN power token",
    badgeEwallet: "E-Wallet",
    titleEwallet: "Digital Wallet",
    subEwallet: "Redeem MEC for e-wallet balance",
    badgeStablecoin: "USDT / USDC",
    titleStablecoin: "BUY / SELL MEC",
    subStablecoin: "Buy MEC with USDT • Sell MEC for USDT / USDC",
    readyStablecoin: "● Ready",
    readyEwallet: "● Ready",
    readyPulsa: "● Ready",
    readyData: "● Ready",
    readyPln: "● Ready",
    badgeComingSoon: "Coming Soon",
    titleComingSoon: "Upcoming Service",
    subComingSoon: "Coming soon to MEC ecosystem",
    readyComingSoon: "◐ Coming Soon",
    comingSoonModalTitle: "Coming Soon",
    comingSoonModalBody: "This 6th product card is currently being prepared for the next service integration on <strong>ElsGlobal × Meta Earth</strong>. Stay tuned for official updates.",
    swapBoxTitle: "BUY / SELL MEC — USDT / USDC",
    btnCloseSwap: "Close",
    lblSelectStablecoin: "Select Receiving Asset (USDT / USDC)",
    lblSwapNetwork: "Select Network (Wallet Address)",
    walletNetActiveBadge: "ACTIVE",
    walletNetOffBadge: "DISABLED",
    lblSwapMecInput: "Amount of MEC you want to sell (minimum 0.1 MEC)",
    lblDestAddrPrefix: "Recipient",
    lblDestAddrSuffix: "Wallet Address",
    swapFeeCaption: "Automatic conversion based on daily MEC price",
    swapBep20OnlyNotice: "MEC is sent on <strong>ME Network</strong>; USDT/USDC recipient addresses must use <strong>BEP-20 (BSC)</strong> only.",
    swapOptBep20: "BEP-20 (BSC)",
    swapDestPlaceholderBep20: "Paste your BEP-20 USDT/USDC recipient wallet address (0x...)",
    swapLockedNetTitle: "Network Not Yet Active",
    swapLockedNetBody: "USDT/USDC recipient addresses for Sell MEC must use <strong>BEP-20 (BSC)</strong>. ME Network is used to send MEC.",
    swapInvalidBep20AddrTitle: "Invalid Destination Address",
    swapInvalidBep20AddrBody: "Enter a valid BEP-20 USDT/USDC recipient address beginning with <strong>0x</strong> and containing 42 characters.",
    swapDestHintIdle: "Paste your USDT/USDC recipient wallet address (BEP-20, 0x...)",
    swapDestHintValid: "✓ Valid destination wallet address",
    swapDestHintInvalid: "⚠ Enter a BEP-20 address beginning with 0x and containing 42 characters",
    swapReceivePrefix: "Net Receive",
    lblSumNetEwallet: "Received e-wallet:",
    lblSumNetStablecoin: "Net received without deductions:",
    lblSumProductReceived: "Received item:",
    lblSelectedAsset: "Selected asset:",
    lblSelectedEwallet: "Selected e-wallet:",
    lblSelectedItem: "Selected item:",
    lblReceivedEwallet: "Received e-wallet:",
    lblReceivedItem: "Received item:",
    swapOrderPrefix: "Sell",
    swapMissingMecTitle: "Minimum Swap 0.1 MEC",
    swapMissingMecBody: "The minimum MEC swap to USDT / USDC is <strong>0.1 MEC</strong>. Please adjust the MEC amount sent.",
    swapMissingAddrTitle: "Recipient Wallet Address Required",
    swapMissingAddrBody: "Please enter your destination <strong>USDT / USDC</strong> wallet address on the selected network. Enter the recipient address manually.",
    goLabel: "Select",
    mepassRegTitle: "Register Meta Earth ME Pass",
    mepassRegSub: "Don't have an ME Pass account yet? Sign up via official referral link",
    mepassRegCta: "Sign Up",
    activeProductPrefix: "Active product",
    activeTargetPrefix: "Target",
    lblSumProduct: "Selected item:",
    lblSumSwapNetwork: "Selected Network:",
    lblSumPriceIdr: "Product Price (IDR):",
    lblSumMecPrice: "MEC Market Price",
    lblSumUsdIdr: "USD–IDR:",
    lblSumMecIdr: "MEC Price (IDR):",
    lblSumToken: "MEC Redemption Amount:",
    lblSumNetworkFee: "Network Service Fee:",
    lblSumTotalMec: "Total MEC Sent:",
    utilityNote: "✓ Pricing follows daily 00:00 UTC updates, live market rates, and prevailing exchange rate movements.",
    paymentMethodLabel: "MEC Redemption Method (Internal & Web3 On-Chain)",
    tabMepass: "Meta Earth Mainnet",
    tabWeb3: "Web3 / Testnet",
    qrTitle: "MEC payment address (ME Pass)",
    qrSendPrefix: "Send exact",
    qrSendSuffix: "to the ElsGlobal merchant address — scan the QR code or copy the address.",
    copyBtn: "Copy",
    copiedBtn: "Copied!",
    copyFailedBtn: "Copy Failed",
    pasteBtn: "Paste",
    manualTxPlaceholder: "Paste ME Pass Tx Hash / Transfer ID (or auto-detected)",
    watcherTitleScanning: "Auto-Detect Incoming On-Chain Transfer",
    watcherTitleMatched: "Incoming MEC Transfer Detected On-Chain (Locked)",
    watcherScanningDetail: "Watching incoming transfers to merchant & active network addresses...",
    watcherMatchedDetail: "Latest/last Tx Hash auto-locked so it does not keep changing.",
    watcherSenderLabel: "Sender Address:",
    watcherHashLabel: "Detected Tx Hash:",
    watcherCheckNowBtn: "Refresh",
    jalur2TestnetTitle: "ME Hub Testnet Testing Mode",
    btnJalur2Testnet: "Testnet (mechain_400-1)",
    btnJalur2Mainnet: "Mainnet (me-chain)",
    jalur2TestnetDesc: "<strong>Testnet</strong> mode is active to simulate sending &amp; redeeming <strong>Testnet MEC</strong> with zero real-fund risk. Claim test tokens via Faucet then paste or generate a Tx Hash for walkthrough testing.",
    jalur2MetaChainId: "Chain ID",
    jalur2MetaRpc: "RPC Endpoint",
    jalur2MetaRest: "REST API",
    btnTestnetSim: "Generate Testnet Simulated Tx Hash",
    faucetLink: "Testnet Faucet",
    explorerTestnetLink: "Testnet Explorer",
    jalur2FaucetLabel: "MEC Faucet Test Address",
    jalur2FaucetHint: "Copy this faucet address if you want to try sending MEC faucet (Testnet).",
    jalur2TestnetHashPlaceholder: "Type or paste Testnet Tx Hash (64 hex or simulated)",
    jalur2MainnetTitle: "Meta Earth Mainnet",
    jalur2MainnetDescPrefix: "<strong>Mainnet (",
    jalur2MainnetDescSuffix: ")</strong> mode is active. Send <strong>Mainnet MEC</strong> to the merchant address below and click refresh. The valid <strong>Tx Hash (64 hex)</strong> will be detected automatically.",
    jalur2MerchantLabel: "Mainnet Merchant Address",
    jalur2MainnetChainId: "Mainnet Chain ID",
    jalur2MainnetExplorer: "Block Explorer",
    jalur2MainnetBridge: "Official Bridge",
    jalur2MainnetHashPlaceholder: "Paste real Mainnet Tx Hash (64 hex characters)",
    payBtnDefault: "Confirm & Process Transaction",
    payBtnMainnet: "Confirm & Process Transaction",
    payBtnTestnet: "Confirm & Process Transaction",
    historyHeading: "Recent Order History",
    historyClear: "Clear",
    historyEmpty: "No transactions recorded in this session yet.",
    lookupPlaceholder: "Check / Restore Order ID (e.g., ORD-65894260)",
    lookupBtn: "Check / Restore",
    lookupNeedId: "Please enter an Order ID first (e.g., ORD-65894260).",
    lookupNoWebhook: "Order verification webhook is not configured.",
    lookupChecking: "Fetching status & token code for",
    lookupFoundPrefix: "Status",
    lookupFoundToken: "Token/SN code found",
    lookupNotFoundPrefix: "Order ID",
    lookupNotFoundSuffix: "was not found or is not yet COMPLETED.",
    lookupError: "Failed to fetch order data. Please try again later.",
    historyStatusLabel: "Status",
    historyViewReceipt: "View Receipt",
    historyViewToken: "& Token",
    defaultProductName: "Sample product",
    defaultProductCategory: "Digital Product",
    receiptCompletedTitle: "✓ ORDER COMPLETED & DIGITAL PRODUCT DELIVERED",
    receiptPendingTitle: "⏳ Verifying Transaction & Processing Order",
    receiptProductLabel: "Product Price:",
    receiptTokenLabel: "Top-Up Token / SN Code:",
    receiptTokenFallback: "PROCESSED SUCCESSFULLY",
    copyTokenBtn: "Copy Token",
    receiptPendingNote: "Order logged to queue and status is polled every 5 seconds.",
    receiptOrderId: "Order ID:",
    receiptSender: "On-Chain Sender:",
    receiptMethod: "Method:",
    receiptTarget: "Target:",
    receiptProduct: "Product:",
    receiptAmount: "Redemption Amount:",
    receiptMerchant: "Merchant Address:",
    receiptRefTx: "Tx Ref:",
    flowStep1: "Select & Check",
    flowStep2: "Send MEC",
    flowStep3: "Received item",
    heroTargetLabel: "Target / Recipient",
    heroReceivedLabel: "Received item",
    heroSendLabel: "Amount to Send",
    stageRecorded: "Order Logged",
    stageVerifying: "Verifying & Processing",
    stageCompleted: "Received item",
    copySummaryBtn: "Copy Summary",
    receiptCheckExplorer: "Check Explorer",
    btnResetOrder: "Create New Order",
    syncQueue: "Queued for Processing",
    syncLocal: "Local Mode",
    syncVerified: "Verified",
    syncVerifiedSent: "Verified & Delivered",
    syncSavedHistory: "Saved History",
    statusDone: "COMPLETED",
    statusPending: "PENDING_VERIFICATION",
    statusInsufficientAmount: "INSUFFICIENT_AMOUNT",
    statusProcessingShort: "Processing",
    statusLocalShort: "Local",
    netParamsHeading: "Network Parameters & Rates",
    netParamsDesc: "Displays official <strong>Meta Earth Mainnet (me-chain)</strong> network information for the <strong>MEC</strong> service. <strong>USD–IDR</strong> rates and the <strong>MEC</strong> value are automatically updated every day at 00:00 UTC.",
    mecDailyIdrPrefix: "Today's MEC price",
    usdIdrLabel: "USD–IDR Rate (Auto Multi-API)",
    rateSyncChecking: "Automatic rate sync: checking...",
    rateSyncAutoPrefix: "Auto",
    mainnetGroupTitle: "Meta Earth Mainnet",
    mainnetChainIdLabel: "Mainnet Chain ID",
    mainnetExplorerLabel: "Mainnet Block Explorer",
    mainnetExplorerTitle: "Open Meta Earth Mainnet Block Explorer",
    linkMainnetPortal: "Meta Earth Portal",
    linkMainnetBridge: "MEC Bridge",
    mainnetCommunityLink: "Meta Earth Community",
    testnetGroupTitle: "Meta Earth Testnet (Simulation)",
    testnetRpcLabel: "Testnet RPC URL",
    testnetChainIdLabel: "Testnet Chain ID",
    testnetExplorerLabel: "Testnet Block Explorer",
    testnetExplorerTitle: "Open Meta Earth Testnet Block Explorer",
    symbolLabel: "Coin Symbol",
    securityHeading: "Security & Transaction Verification",
    securityItems: [
      "Verify the merchant address, MEC amount &amp; destination number before sending.",
      "Save your <strong>Order ID</strong> and <strong>Tx Hash</strong> to track status or restore receipts.",
      "<strong>Warning:</strong> ElsGlobal will never ask for your <em>Seed Phrase</em> or <em>Private Key</em> under any circumstances."
    ],
    communityHeading: "Long-Term Ecosystem Commitment",
    communityBody: "Developed by <strong>ElsGlobal</strong> from real-world ElsGlobal digital &amp; PPOB operations together with the <strong>ME Pass</strong> user and <strong>MEC</strong> holder community for <strong>everyday utility</strong> on <strong>Meta Earth</strong>, making digital transactions easier, faster, and more sustainable for all community members while supporting gradual real-world adoption with continuously refined service flows.",
    guideCardText: "Read the complete step-by-step guide for swapping <strong>MEC → USDT / USDC</strong> on <strong>BEP-20</strong>.",
    guideCardBadge: "Open Guide",
    guideCardTitle: "Open MEC to USDT / USDC swap flow guide page",
    playstoreNote: "Part of <strong>ELSGLOBAL</strong> digital &amp; PPOB services running on Android (Play Store) and referral tracks.",
    playstoreBadge: "ELSGLOBAL on Play Store",
    playstoreTitle: "Open ELSGLOBAL app on Google Play Store",
    modalBrandSub: "Digital Cashier Notice",
    modalCloseLabel: "Close",
    modalDefaultTitle: "Notice",
    modalOkLabel: "Got It",
    modalCloseBtn: "Close",
    modalFixBtn: "Fix Input",
    modalReadyBtn: "Ready",
    modalContinueBtn: "Continue",
    modalFillHashBtn: "Enter Tx Hash",
    pasteHashTitle: "Ready to Paste Tx Hash / Transfer ID",
    pasteHashBody: "After closing this pop-up, press and hold the <strong>ME Pass Tx Hash / Transfer ID</strong> field and choose <strong>Paste</strong> on your keyboard so your order can be processed.",
    pasteJalur2Title: "Ready to Paste Tx Hash",
    pasteJalur2Body: "After closing this pop-up, press and hold the Track 2 <strong>Tx Hash</strong> field and choose <strong>Paste</strong> on your keyboard so your order can be processed.",
    simHashTitle: "Testnet Simulated Tx Hash Generated",
    simHashBodyPrefix: "Test hash",
    simHashBodyMiddle: "has been filled into the Tx Hash field for walkthrough recording on network",
    simHashBodySuffix: ". Click the confirm button below to process.",
    missingTargetTitle: "Destination Number Not Selected",
    missingTargetBody: "Please select one of the product categories on the home menu first to set the destination <strong>Phone Number / PLN Customer ID / E-Wallet Number</strong>.",
    missingHashTitle: "Tx Hash / Transfer ID Required",
    missingHashMainnet: "Please send Mainnet MEC to the merchant address, then refresh or paste a <strong>Mainnet Tx Hash (64 hex)</strong> before confirming.",
    missingHashTestnet: "Please send MEC to the merchant address or click <strong>Generate Testnet Simulated Tx Hash</strong> in the Track 2 tab, and ensure the Tx Hash is filled before confirming.",
    invalidHashTitle: "Invalid Tx Hash",
    invalidHashMainnet: "In <strong>Mainnet (me-chain)</strong> mode, enter a <strong>real Tx Hash (64 hex characters)</strong> from the Mainnet Block Explorer. Simulated Testnet hashes cannot be used on Mainnet.",
    invalidHashTestnet: "Enter a <strong>real Tx Hash (64 hex characters)</strong> from a blockchain transaction or click <strong>Generate Testnet Simulated Tx Hash</strong> in the Track 2 tab. Random placeholder text is rejected automatically.",
    verifyingHashBtn: "Verifying Tx Hash...",
    sendingOrderBtn: "Submitting Order Data...",
    verifyFailedTitle: "Testnet Tx Hash Verification Failed",
    verifyErrFormat: "Tx Hash format must be 64 hexadecimal characters (or an official simulated Tx Hash).",
    verifyErrChainError: "Transaction was found on Testnet but failed/errored on-chain.",
    verifyErrNotFound: "Tx Hash was not found on ME Hub Testnet (mechain_400-1). Make sure the transaction has been broadcast & confirmed.",
    verifyErrGeneric: "Tx Hash is not valid on the Testnet network."
  }
};

// Application state variables
let currentLang = (function() {
  try {
    const params = new URLSearchParams(window.location.search);
    const qLang = (params.get("lang") || "").trim().toLowerCase();
    if (qLang === "en" || qLang === "id") return qLang;
  } catch (e) {}
  const saved = safeStorageGet(window.localStorage, LANG_KEY);
  return saved === "en" ? "en" : "id";
})();

let liveUsdIdr = null;
let usdIdrSourceLabel = "Cadangan";
let usdIdrLastUpdatedAt = null;
let usdIdrDateKey = "";
let isFetchingUsdIdr = false;
let activePaymentMethod = "mepass";
let activeJalur2Network = "testnet";
let statusPollTimer = null;
let statusPollCheck = null;
let incomingWatcherTimer = null;
let currentOrderContext = null;
let lastRenderedMecUsd = null;
let isStablecoinMode = false;
let selectedStablecoinAsset = "USDT";
let selectedStablecoinDirection = "sell";
let currentExpectedMecAmount = 0;
let watcherSessionStartedAt = Date.now() - 120000;
let isIncomingTxLocked = false;
let detectedSenderAddress = "";
let detectedIncomingTxHash = "";
let detectedRecipientAddress = "";
const reportedIncomingTxSet = new Set();

let selectedProduct = {
  id: "",
  name: "",
  baseIdr: 0
};

// Helper functions for translations, storage, and UI greetings
function t(key) {
  const pack = I18N[currentLang] || I18N.id;
  if (Object.prototype.hasOwnProperty.call(pack, key)) return pack[key];
  return I18N.id[key] !== undefined ? I18N.id[key] : key;
}

function getDateLocale() {
  return currentLang === "en" ? "en-US" : "id-ID";
}

function hideElsSplashScreen() {
  const splash = document.getElementById("elsSplashScreen");
  if (!splash) return;
  splash.classList.add("is-hidden");
  setTimeout(() => {
    if (splash && splash.parentNode) {
      splash.parentNode.removeChild(splash);
    }
  }, 420);
}

function safeStorageGet(store, key) {
  try {
    return store ? store.getItem(key) : null;
  } catch (e) {
    return null;
  }
}

function safeStorageSet(store, key, value) {
  try {
    if (store) store.setItem(key, value);
  } catch (e) {}
}

function safeStorageRemove(store, key) {
  try {
    if (store) store.removeItem(key);
  } catch (e) {}
}

function getLocalDateKey(dateObj = new Date()) {
  const y = dateObj.getFullYear();
  const m = String(dateObj.getMonth() + 1).padStart(2, "0");
  const d = String(dateObj.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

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

function showElsAlert(title, message, options = {}) {
  const overlay = document.getElementById("elsModalOverlay");
  const titleEl = document.getElementById("elsModalTitleText");
  const iconEl = document.getElementById("elsModalIcon");
  const bodyEl = document.getElementById("elsModalBody");
  const actionsEl = document.getElementById("elsModalActions");

  const type = options.type || "warning";
  const iconMap = {
    warning: { cls: "fa-solid fa-triangle-exclamation", color: "#f59e0b" },
    info: { cls: "fa-solid fa-circle-info", color: "#1dd3f8" },
    success: { cls: "fa-solid fa-circle-check", color: "#10b981" }
  };
  const chosenIcon = iconMap[type] || iconMap.warning;

  titleEl.textContent = title || t("modalDefaultTitle");
  iconEl.className = chosenIcon.cls;
  iconEl.style.color = chosenIcon.color;
  bodyEl.innerHTML = message || "";

  let modalInputEl = null;
  if (options.input) {
    const inputWrap = document.createElement("div");
    inputWrap.className = "els-modal-input-wrap";
    if (options.input.label) {
      const inputLabel = document.createElement("label");
      inputLabel.className = "els-modal-input-label";
      inputLabel.textContent = options.input.label;
      inputLabel.htmlFor = options.input.id || "elsModalTextInput";
      inputWrap.appendChild(inputLabel);
    }
    modalInputEl = document.createElement("input");
    modalInputEl.type = options.input.type || "text";
    modalInputEl.id = options.input.id || "elsModalTextInput";
    modalInputEl.className = "els-modal-text-input";
    modalInputEl.placeholder = options.input.placeholder || "";
    modalInputEl.value = options.input.value || "";
    modalInputEl.autocomplete = "off";
    modalInputEl.spellcheck = false;
    inputWrap.appendChild(modalInputEl);
    bodyEl.appendChild(inputWrap);
  }

  actionsEl.innerHTML = "";
  if (options.secondaryHref && options.secondaryLabel) {
    const linkBtn = document.createElement("a");
    linkBtn.href = options.secondaryHref;
    linkBtn.className = "els-modal-btn-ghost";
    linkBtn.textContent = options.secondaryLabel;
    actionsEl.appendChild(linkBtn);
  }

  const okBtn = document.createElement("button");
  okBtn.type = "button";
  okBtn.className = "els-modal-btn-primary";
  okBtn.textContent = options.okLabel || t("modalOkLabel");
  okBtn.onclick = () => {
    closeElsModal();
    if (typeof options.onOk === "function") {
      options.onOk(modalInputEl ? modalInputEl.value : undefined);
    }
  };
  actionsEl.appendChild(okBtn);

  overlay.classList.add("show");
}

function closeElsModal() {
  const overlay = document.getElementById("elsModalOverlay");
  if (overlay) {
    overlay.classList.remove("show");
  }
}

const elsModalOverlayEl = document.getElementById("elsModalOverlay");
if (elsModalOverlayEl) {
  elsModalOverlayEl.addEventListener("click", closeElsModal);
}
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") {
    closeWalletNetDropdown();
    closeElsModal();
  }
});
document.addEventListener("click", (e) => {
  const ddWrap = document.getElementById("walletNetworkDropdown");
  if (ddWrap && ddWrap.classList.contains("is-open") && !ddWrap.contains(e.target)) {
    closeWalletNetDropdown();
  }
});

function isSheetsConfigured() {
  return Boolean(
    GOOGLE_SHEETS_WEBHOOK_URL &&
    GOOGLE_SHEETS_WEBHOOK_URL.startsWith("https://script.google.com/")
  );
}

function getActiveUsdIdr() {
  if (typeof liveUsdIdr === "number" && liveUsdIdr > 0) {
    return { rate: liveUsdIdr, source: usdIdrSourceLabel };
  }
  return { rate: FALLBACK_USD_IDR, source: t("sourceFallbackShort") };
}

function getOrderHistoryList() {
  try {
    const raw = safeStorageGet(window.localStorage, HISTORY_KEY);
    const list = raw ? JSON.parse(raw) : [];
    return Array.isArray(list) ? list : [];
  } catch (e) {
    return [];
  }
}

function getLatestSavedTargetInfo() {
  const list = getOrderHistoryList();
  if (Array.isArray(list) && list.length > 0) {
    const latest = list[0];
    const target = String(latest.customerId || "").trim();
    if (target) {
      return {
        target,
        isDefault: false,
        orderId: latest.orderId || ""
      };
    }
  }
  return {
    target: "",
    isDefault: true,
    orderId: ""
  };
}

function updateSavedTargetCaption() {
  const captionEl = document.getElementById("savedTargetCaption");
  if (!captionEl) return;

  const latest = getLatestSavedTargetInfo();
  if (!latest.isDefault && latest.target) {
    captionEl.innerHTML = `${escapeHtml(t("savedTargetLastTx"))}: <strong>${escapeHtml(latest.target)}</strong>${latest.orderId ? ` (${escapeHtml(latest.orderId)})` : ""}`;
  } else {
    captionEl.innerHTML = `${escapeHtml(t("savedTargetLastTx"))}: <strong>${escapeHtml(t("savedTargetSavedHistory"))}</strong>`;
  }
}

function syncCustomerFieldVisibility() {
  const fieldEl = document.getElementById("customerIdField");
  const inputEl = document.getElementById("customerId");
  if (inputEl) {
    inputEl.readOnly = true;
  }
  if (fieldEl) {
    fieldEl.classList.remove("show");
  }
}

function setCheckoutPlacement(isCatalogSelected) {
  const serviceSection = document.getElementById("serviceMenuSection");
  const activeArea = document.getElementById("checkoutActiveArea");
  if (!serviceSection || !activeArea) return;

  const shouldShowAbove = Boolean(isCatalogSelected || isStablecoinMode);
  if (shouldShowAbove) {
    if (activeArea.nextElementSibling !== serviceSection) {
      serviceSection.insertAdjacentElement("beforebegin", activeArea);
    }
  } else {
    if (serviceSection.nextElementSibling !== activeArea) {
      serviceSection.insertAdjacentElement("afterend", activeArea);
    }
  }
}

function enforceLockedInputs() {
  syncCustomerFieldVisibility();

  const lockedMap = {
    merchantAddress: LOCKED_MERCHANT_ADDRESS,
    rpcUrl: LOCKED_RPC_URL,
    chainId: LOCKED_CHAIN_ID,
    mainnetChainId: LOCKED_MAINNET_CHAIN_ID,
    symbol: LOCKED_SYMBOL,
    bufferPercent: "8%",
    mecBaseUsd: `USD ${FIXED_MEC_BASE_USD.toFixed(2)}`,
    mecDailyStep: `USD ${FIXED_MEC_DAILY_STEP.toFixed(2)}`
  };

  Object.entries(lockedMap).forEach(([id, val]) => {
    const el = document.getElementById(id);
    if (el) {
      el.type = "text";
      el.value = val;
      el.readOnly = true;
    }
  });

  const explorerEl = document.getElementById("explorerUrl");
  const explorerTextEl = document.getElementById("explorerUrlText");
  if (explorerEl) {
    explorerEl.href = LOCKED_EXPLORER_URL;
  }
  if (explorerTextEl) {
    explorerTextEl.textContent = LOCKED_EXPLORER_URL.replace(/\/+$/, "");
  }

  const mainnetExplorerEl = document.getElementById("mainnetExplorerUrl");
  const mainnetExplorerTextEl = document.getElementById("mainnetExplorerUrlText");
  if (mainnetExplorerEl) {
    mainnetExplorerEl.href = LOCKED_MAINNET_EXPLORER_URL;
  }
  if (mainnetExplorerTextEl) {
    mainnetExplorerTextEl.textContent = LOCKED_MAINNET_EXPLORER_URL.replace(/\/+$/, "");
  }
  const mainnetCommunityEl = document.getElementById("mainnetCommunityLink");
  if (mainnetCommunityEl) {
    mainnetCommunityEl.href = LOCKED_MAINNET_COMMUNITY_URL;
  }

  const rateInput = document.getElementById("usdIdrOverride");
  if (rateInput) {
    const { rate } = getActiveUsdIdr();
    rateInput.type = "text";
    rateInput.value = formatIdr(rate);
    rateInput.readOnly = true;
  }

  const mecDailyInput = document.getElementById("mecDailyIdrValue");
  if (mecDailyInput) {
    const { rate: usdIdr } = getActiveUsdIdr();
    const mecIdrRate = getMecUsdPrice() * usdIdr;
    mecDailyInput.type = "text";
    mecDailyInput.value = formatIdr(mecIdrRate);
    mecDailyInput.readOnly = true;
  }
}

function getTokenSymbol() {
  return LOCKED_SYMBOL || "MEC";
}

function getMerchantAddress() {
  return LOCKED_MERCHANT_ADDRESS;
}

// Pertahankan alamat wallet mainnet & QR mainnet, namun alur pemrosesan dibuat seperti testnet
function getMerchantAddressForContext(isMainnetContext) {
  return isMainnetContext ? LOCKED_MERCHANT_ADDRESS : TESTNET_FAUCET_ADDRESS;
}

function isMainnetModeGlobal() {
  return activePaymentMethod === "web3" && activeJalur2Network === "mainnet";
}

function getBufferRate() {
  return FIXED_BUFFER_RATE;
}

function getMecUsdPrice() {
  const now = new Date();
  const todayUtcMidnight = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), 0, 0, 0, 0);
  const dayDiff = Math.max(0, Math.floor((todayUtcMidnight - BASE_UTC_MIDNIGHT) / (1000 * 60 * 60 * 24)));
  return Number((FIXED_MEC_BASE_USD + dayDiff * FIXED_MEC_DAILY_STEP).toFixed(4));
}

// Buy MEC on BSC BEP-20 uses the backend integer-cent quote; the 4% fee is Sell MEC only.
function calculateBuyMecBep20Quote(mecAmount, mecUsdPrice) {
  const raw = String(mecAmount ?? "").trim();
  if (!/^\d+(?:\.\d{1,8})?$/.test(raw)) return 0;
  const [whole, fraction = ""] = raw.split(".");
  const mecBaseUnits = BigInt(whole) * 100000000n + BigInt((fraction + "00000000").slice(0, 8));
  const priceCents = BigInt(Math.round(Number(mecUsdPrice) * 100));
  if (mecBaseUnits <= 0n || priceCents <= 0n) return 0;
  const stablecoinBaseUnits = mecBaseUnits * priceCents * 100000000n;
  const fourDecimalUnits = (stablecoinBaseUnits + 50000000000000n) / 100000000000000n;
  return Number(fourDecimalUnits) / 10000;
}

function syncMecPriceByUtc() {
  const currentMecUsd = getMecUsdPrice();
  if (lastRenderedMecUsd !== null && currentMecUsd !== lastRenderedMecUsd) {
    updateSummary();
  }
  lastRenderedMecUsd = currentMecUsd;
}

function formatIdr(num) {
  return "Rp" + Math.round(Number(num)).toLocaleString("id-ID");
}

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function calculateMecFromIdr(baseIdr, mecIdrRate, bufferRate) {
  const displayPriceIdr = Math.round(Number(baseIdr));
  const effectiveIdr = Math.round(displayPriceIdr * (1 + bufferRate));
  const mecAmount = effectiveIdr / mecIdrRate;
  return {
    displayPriceIdr,
    effectiveIdr,
    bufferIdr: Math.max(0, effectiveIdr - displayPriceIdr),
    mecAmount: Number(mecAmount.toFixed(4)).toString()
  };
}

function resetCustomerInputState() {
  const customerInput = document.getElementById("customerId");
  if (customerInput) {
    customerInput.removeAttribute("value");
    customerInput.value = "";
    customerInput.defaultValue = "";
    customerInput.readOnly = true;
  }
  syncCustomerFieldVisibility();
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

function readSavedSelection() {
  try {
    const raw = safeStorageGet(window.sessionStorage, ACTIVE_SELECTION_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch (e) {
    return null;
  }
}

function writeSavedSelection(data) {
  try {
    safeStorageSet(window.sessionStorage, ACTIVE_SELECTION_KEY, JSON.stringify(data));
  } catch (e) {}
}

function clearSavedSelection() {
  safeStorageRemove(window.sessionStorage, ACTIVE_SELECTION_KEY);
}

function refreshActiveSelectionBanner() {
  const banner = document.getElementById("selectedFromCatalogBanner");
  if (!banner) return;
  if (isStablecoinMode) {
    banner.classList.remove("show");
    banner.innerHTML = "";
    return;
  }
  const activeSelection = readSavedSelection();
  if (activeSelection && activeSelection.name && Number(activeSelection.baseIdr) > 0) {
    banner.innerHTML = `${escapeHtml(t("activeProductPrefix"))}: <strong>${escapeHtml(selectedProduct.name)}</strong>${activeSelection.tujuan ? ` • ${escapeHtml(t("activeTargetPrefix"))}: <strong>` + escapeHtml(activeSelection.tujuan) + "</strong>" : ""}`;
    banner.classList.add("show");
  } else {
    banner.classList.remove("show");
    banner.innerHTML = "";
  }
}

function applyUrlCatalogParams() {
  resetCustomerInputState();

  const params = new URLSearchParams(window.location.search);
  const idProduk = (params.get("id_produk") || "").trim();
  const produkNama = (params.get("produk") || "").trim();
  const rawHarga = (params.get("harga") || "").trim();
  const tujuan = (params.get("tujuan") || "").trim();
  const parsedHarga = Number(rawHarga.replace(/[^\d.]/g, ""));
  const hasUrlProduct = Boolean(produkNama && Number.isFinite(parsedHarga) && parsedHarga > 0);

  let activeSelection = null;
  if (hasUrlProduct || tujuan) {
    activeSelection = {
      id: idProduk || "catalog-item",
      name: hasUrlProduct ? produkNama : selectedProduct.name,
      baseIdr: hasUrlProduct ? Math.round(parsedHarga) : selectedProduct.baseIdr,
      tujuan
    };
    writeSavedSelection(activeSelection);
  } else {
    activeSelection = readSavedSelection();
  }

  const banner = document.getElementById("selectedFromCatalogBanner");
  const customerInput = document.getElementById("customerId");

  if (activeSelection && activeSelection.name && Number(activeSelection.baseIdr) > 0) {
    selectedProduct = {
      id: activeSelection.id || "catalog-item",
      name: activeSelection.name,
      baseIdr: Math.round(Number(activeSelection.baseIdr))
    };
    if (customerInput && activeSelection.tujuan) {
      customerInput.value = activeSelection.tujuan;
    }
    banner.innerHTML = `${escapeHtml(t("activeProductPrefix"))}: <strong>${escapeHtml(selectedProduct.name)}</strong>${activeSelection.tujuan ? ` • ${escapeHtml(t("activeTargetPrefix"))}: <strong>` + escapeHtml(activeSelection.tujuan) + "</strong>" : ""}`;
    banner.classList.add("show");
  } else {
    banner.classList.remove("show");
    banner.innerHTML = "";
  }

  const isCatalogSelected = Boolean(activeSelection && ((activeSelection.name && Number(activeSelection.baseIdr) > 0) || activeSelection.tujuan));
  syncCustomerFieldVisibility();
  setCheckoutPlacement(isCatalogSelected);
  cleanUrlQueryParams();
  return isCatalogSelected;
}

function isDefaultDemoProductName(nameStr) {
  const clean = String(nameStr || "").trim();
  return (
    !clean ||
    clean === "Simulasi Harga (Live)" ||
    clean === "Live Rate Sim" ||
    clean === I18N.id.defaultProductName ||
    clean === I18N.en.defaultProductName
  );
}

function syncDefaultProductLanguage() {
  if (!selectedProduct || !String(selectedProduct.id || "").trim() || Number(selectedProduct.baseIdr) <= 0) {
    selectedProduct = {
      id: "",
      name: "",
      baseIdr: 0
    };
    return;
  }

  const isDefaultDemoProduct =
    selectedProduct.id === "paket-demo" ||
    selectedProduct.id === "sampel-produk" ||
    isDefaultDemoProductName(selectedProduct.name);

  if (isDefaultDemoProduct) {
    selectedProduct = {
      ...selectedProduct,
      name: t("defaultProductName"),
      baseIdr: Number(selectedProduct.baseIdr) > 0 ? selectedProduct.baseIdr : 0
    };
  }
}

function handleComingSoonClick(e) {
  if (e) e.preventDefault();
  showElsAlert(
    t("comingSoonModalTitle"),
    t("comingSoonModalBody"),
    { type: "info", okLabel: t("modalOkLabel") }
  );
}

function clearCatalogSelectionState() {
  clearSavedSelection();
  syncDefaultProductLanguage();
  resetCustomerInputState();
  const banner = document.getElementById("selectedFromCatalogBanner");
  if (banner) {
    banner.classList.remove("show");
    banner.innerHTML = "";
  }
}

const MEC_SENDER_STORAGE_KEYS = {
  sell: "elsglobal_mec_sender_me_v1",
  buy: "elsglobal_mec_sender_bep20_v1",
  buyBinanceUid: "elsglobal_mec_sender_binance_uid_v1"
};

function getMecSenderNetwork() {
  if (selectedStablecoinDirection !== "buy") return "ME Network (MEC)";
  return selectedBuyPaymentRoute === "BINANCE_UID"
    ? "Binance UID (Internal Transfer)"
    : "BEP-20 (BSC)";
}

function getMecSenderStorageKey() {
  if (selectedStablecoinDirection !== "buy") return MEC_SENDER_STORAGE_KEYS.sell;
  return selectedBuyPaymentRoute === "BINANCE_UID"
    ? MEC_SENDER_STORAGE_KEYS.buyBinanceUid
    : MEC_SENDER_STORAGE_KEYS.buy;
}

function refreshMecSenderSaveButtonLabel() {
  const input = document.getElementById("stablecoinSenderAddress");
  const button = document.getElementById("btnSaveMecSenderAddress");
  if (!input || !button) return;
  const saved = Boolean(input.readOnly);
  button.textContent = saved
    ? (currentLang === "en" ? "Change saved sender" : "Ubah alamat pengirim")
    : (currentLang === "en" ? "Save sender address" : "Simpan alamat pengirim");
  button.setAttribute("aria-pressed", saved ? "true" : "false");
}

function syncSavedMecSenderAddress() {
  const input = document.getElementById("stablecoinSenderAddress");
  if (!input) return;
  const saved = safeStorageGet(window.localStorage, getMecSenderStorageKey()) || "";
  const network = getMecSenderNetwork();
  const validSaved = saved && isValidSwapDestinationAddress(saved, network);
  input.value = validSaved ? saved : "";
  input.readOnly = Boolean(validSaved);
  input.dataset.autofilled = validSaved ? "1" : "0";
  refreshMecSenderSaveButtonLabel();
}

function toggleSaveMecSenderAddress() {
  const input = document.getElementById("stablecoinSenderAddress");
  if (!input) return;
  if (input.readOnly) {
    input.readOnly = false;
    input.dataset.autofilled = "0";
    refreshMecSenderSaveButtonLabel();
    input.focus();
    return;
  }
  const value = input.value.trim();
  const network = getMecSenderNetwork();
  if (!isValidSwapDestinationAddress(value, network)) {
    showElsAlert(
      currentLang === "en" ? "Invalid sender address" : "Alamat pengirim tidak valid",
      currentLang === "en"
        ? "Enter a valid public address for the selected network before saving."
        : "Masukkan alamat publik yang valid sesuai jaringan sebelum menyimpannya.",
      { type: "warning", okLabel: t("modalOkLabel") }
    );
    return;
  }
  safeStorageSet(window.localStorage, getMecSenderStorageKey(), value);
  input.readOnly = true;
  input.dataset.autofilled = "1";
  refreshMecSenderSaveButtonLabel();
}

function getMecRecipientNetwork() {
  if (selectedStablecoinDirection === "buy") return "ME Network (MEC)";
  return getSellPayoutMethod() === "BINANCE_UID"
    ? "Binance UID (Internal Transfer)"
    : "BEP-20 (BSC)";
}

function refreshMecRecipientSaveButtonLabel() {
  const input = document.getElementById("stablecoinDestAddress");
  const button = document.getElementById("btnSaveMecRecipientAddress");
  if (!input || !button) return;
  const saved = Boolean(input.readOnly);
  const isUid = getMecRecipientNetwork() === "Binance UID (Internal Transfer)";
  button.textContent = saved
    ? (isUid
        ? (currentLang === "en" ? "Change saved UID" : "Ubah UID tersimpan")
        : (currentLang === "en" ? "Change saved address" : "Ubah alamat tersimpan"))
    : (isUid
        ? (currentLang === "en" ? "Save Binance UID" : "Simpan UID Binance")
        : (currentLang === "en" ? "Save this address" : "Simpan alamat ini"));
  button.setAttribute("aria-pressed", saved ? "true" : "false");
}

const MEC_RECIPIENT_STORAGE_KEYS = {
  sell: "elsglobal_mec_recipient_bep20_v1",
  sellBinanceUid: "elsglobal_mec_recipient_binance_uid_v1",
  buy: "elsglobal_mec_recipient_me_v1"
};

function getMecRecipientStorageKey() {
  if (selectedStablecoinDirection === "buy") return MEC_RECIPIENT_STORAGE_KEYS.buy;
  return getSellPayoutMethod() === "BINANCE_UID"
    ? MEC_RECIPIENT_STORAGE_KEYS.sellBinanceUid
    : MEC_RECIPIENT_STORAGE_KEYS.sell;
}

function syncSavedMecRecipientAddress() {
  const input = document.getElementById("stablecoinDestAddress");
  const button = document.getElementById("btnSaveMecRecipientAddress");
  if (!input) return;
  const saved = safeStorageGet(window.localStorage, getMecRecipientStorageKey()) || "";
  const network = getMecRecipientNetwork();
  const validSaved = saved && isValidSwapDestinationAddress(saved, network);
  input.value = validSaved ? saved : "";
  input.readOnly = Boolean(validSaved);
  input.dataset.autofilled = validSaved ? "1" : "0";
  refreshMecRecipientSaveButtonLabel();
  updateStablecoinDestHint();
}

function toggleSaveMecRecipientAddress() {
  const input = document.getElementById("stablecoinDestAddress");
  const button = document.getElementById("btnSaveMecRecipientAddress");
  if (!input) return;

  if (input.readOnly) {
    input.readOnly = false;
    input.dataset.autofilled = "0";
    refreshMecRecipientSaveButtonLabel();
    input.focus();
    return;
  }

  const value = input.value.trim();
  const network = getMecRecipientNetwork();
  if (!isValidSwapDestinationAddress(value, network)) {
    showElsAlert(
      currentLang === "en" ? "Invalid recipient address" : "Alamat penerima tidak valid",
      currentLang === "en"
        ? "Please enter a valid address for the selected network before saving."
        : "Masukkan alamat yang valid sesuai jaringan yang dipilih sebelum menyimpannya.",
      { type: "warning", okLabel: t("modalOkLabel") }
    );
    return;
  }

  safeStorageSet(window.localStorage, getMecRecipientStorageKey(), value);
  input.readOnly = true;
  input.dataset.autofilled = "1";
  refreshMecRecipientSaveButtonLabel();
  updateStablecoinDestHint();
}

function setExchangeDirection(direction) {
  selectedStablecoinDirection = direction === "buy" ? "buy" : "sell";
  if (selectedStablecoinDirection === "buy") {
    selectedStablecoinAsset = "USDT";
    const netInput = document.getElementById("stablecoinNetwork");
    if (netInput) netInput.value = "ME Network (MEC)";
  } else {
    const netInput = document.getElementById("stablecoinNetwork");
    if (netInput) netInput.value = "BEP-20 (BSC)";
  }
  syncCustomWalletNetUi();
  syncSavedMecRecipientAddress();
  syncSavedMecSenderAddress();
  updateManualExchangeUi();
  updateSummary();
}

function handleBuyPaymentRouteChange(value) {
  const nextRoute = value === "BINANCE_UID" ? "BINANCE_UID" : "BEP20";
  if (nextRoute !== selectedBuyPaymentRoute) {
    const senderInput = document.getElementById("buyPaymentSenderAddress");
    if (senderInput) senderInput.value = "";
  }
  selectedBuyPaymentRoute = nextRoute;
  syncSavedMecSenderAddress();
  updateManualExchangeUi();
}

// Custom ElsGlobal payment-route dropdowns (Beli/Jual MEC).
function closeRouteDropdowns(exceptId) {
  document.querySelectorAll("#stablecoinSwapBox .route-method-dropdown.is-open").forEach((dropdown) => {
    if (exceptId && dropdown.id === exceptId) return;
    dropdown.classList.remove("is-open");
    const trigger = dropdown.querySelector(".els-dd-trigger");
    if (trigger) trigger.setAttribute("aria-expanded", "false");
  });
}

function toggleRouteDropdown(dropdownId, event) {
  if (event) {
    event.preventDefault();
    event.stopPropagation();
  }
  const dropdown = document.getElementById(dropdownId);
  if (!dropdown) return;
  const shouldOpen = !dropdown.classList.contains("is-open");
  closeRouteDropdowns(dropdownId);
  dropdown.classList.toggle("is-open", shouldOpen);
  const trigger = dropdown.querySelector(".els-dd-trigger");
  if (trigger) trigger.setAttribute("aria-expanded", shouldOpen ? "true" : "false");
}

function syncRouteDropdownUi(dropdownId, value, label) {
  const dropdown = document.getElementById(dropdownId);
  if (!dropdown) return;
  const labelNode = dropdown.querySelector(".els-dd-trigger-label");
  if (labelNode && label) labelNode.textContent = label;
  dropdown.querySelectorAll(".els-dd-option[data-route-value]").forEach((option) => {
    const selected = option.dataset.routeValue === value;
    option.classList.toggle("is-selected", selected);
    option.setAttribute("aria-selected", selected ? "true" : "false");
  });
}

function chooseBuyPaymentRoute(value, event) {
  if (event) {
    event.preventDefault();
    event.stopPropagation();
  }
  const next = value === "BINANCE_UID" ? "BINANCE_UID" : "BEP20";
  const select = document.getElementById("buyPaymentRoute");
  if (select) select.value = next;
  selectedBuyPaymentRoute = next;
  syncRouteDropdownUi("buyPaymentDropdown", next,
    next === "BINANCE_UID" ? "Binance UID (Transfer Internal)" : "Wallet BEP-20 (USDT)");
  closeRouteDropdowns();
  handleBuyPaymentRouteChange(next);
}

function chooseSellPayoutRoute(value, event) {
  if (event) {
    event.preventDefault();
    event.stopPropagation();
  }
  const next = value === "BINANCE_UID" ? "BINANCE_UID" : "BEP-20";
  const select = document.getElementById("sellPayoutMethod");
  if (select) select.value = next;
  syncRouteDropdownUi("sellPayoutDropdown", next,
    next === "BINANCE_UID" ? "Binance UID (Transfer internal)" : "Wallet BEP-20 (On-chain)");
  closeRouteDropdowns();
  handleSellPayoutMethodChange();
}

function handleSellPayoutMethodChange() {
  const select = document.getElementById("sellPayoutMethod");
  if (select) select.value = select.value === "BINANCE_UID" ? "BINANCE_UID" : "BEP-20";
  const value = select ? select.value : "BEP-20";
  syncRouteDropdownUi("sellPayoutDropdown", value,
    value === "BINANCE_UID" ? "Binance UID (Transfer internal)" : "Wallet BEP-20 (On-chain)");
  syncSavedMecRecipientAddress();
  updateManualExchangeUi();
  updateSummary();
}

document.addEventListener("click", (event) => {
  if (!event.target.closest("#stablecoinSwapBox .route-method-dropdown")) {
    closeRouteDropdowns();
  }
});

document.addEventListener("keydown", (event) => {
  if (event.key === "Escape") closeRouteDropdowns();
});

function updateManualExchangeUi() {
  const isBuy = selectedStablecoinDirection === "buy";
  document.body?.classList.toggle("stablecoin-exchange-active", Boolean(isStablecoinMode));
  document.body?.classList.toggle("stablecoin-buy-active", Boolean(isStablecoinMode && isBuy));
  document.body?.classList.toggle("stablecoin-buy-bep20-active", Boolean(isStablecoinMode && isBuy && selectedBuyPaymentRoute !== "BINANCE_UID"));
  document.body?.classList.toggle("stablecoin-buy-uid-active", Boolean(isStablecoinMode && isBuy && selectedBuyPaymentRoute === "BINANCE_UID"));
  const sellBtn = document.getElementById("btnExchangeSell");
  const buyBtn = document.getElementById("btnExchangeBuy");
  const networkField = document.getElementById("walletNetworkField");
  const mecField = document.getElementById("swapMecAmountField");
  const buyField = document.getElementById("buyUsdtAmountField");
  const usdcBtn = document.getElementById("btnCoinUsdc");
  const usdtBtn = document.getElementById("btnCoinUsdt");
  const networkNotice = document.getElementById("stablecoinNetNotice");
  const amountLabel = document.getElementById("lblSwapMecInput");
  const destTag = document.getElementById("lblDestCoinTag");
  const destInput = document.getElementById("stablecoinDestAddress");
  const payoutMethodField = document.getElementById("sellPayoutMethodField");
  const payoutMethod = document.getElementById("sellPayoutMethod");
  const saveRecipientButton = document.getElementById("btnSaveMecRecipientAddress");
  const paymentTitle = document.getElementById("qrTitleText");
  const paymentPrefix = document.getElementById("qrSendPrefix");
  const paymentSuffix = document.getElementById("qrSendSuffix");
  const merchantDisplay = document.getElementById("merchantAddrDisplay");
  const watcher = document.getElementById("onchainWatcherBox");
  const hashInput = document.getElementById("manualTxHash");
  const payBtn = document.getElementById("payBtn");
  const boxTitle = document.getElementById("swapBoxTitle");
  const directionSellText = currentLang === "en" ? "Sell MEC" : "Jual MEC";
  const directionBuyText = currentLang === "en" ? "Buy MEC" : "Beli MEC";
  const assetLabel = document.getElementById("lblSelectStablecoin");
  const paymentLabel = document.getElementById("paymentMethodLabel");
  const buyAmountLabel = document.getElementById("lblBuyUsdtAmount");
  const buyPaymentRouteField = document.getElementById("buyPaymentRouteField");
  const buyPaymentRoute = document.getElementById("buyPaymentRoute");
  const buyPaymentRouteHint = document.getElementById("buyPaymentRouteHint");
  const buyUsdtDestinationLabel = document.getElementById("buyUsdtDestinationLabel");

  if (sellBtn) sellBtn.textContent = directionSellText;
  if (buyBtn) buyBtn.textContent = directionBuyText;
  if (boxTitle) boxTitle.textContent = currentLang === "en" ? "MEC / Stablecoin Exchange" : "Exchange MEC / Stablecoin";
  if (assetLabel) assetLabel.textContent = isBuy
    ? (currentLang === "en" ? "Choose payment asset" : "Pilih aset pembayaran")
    : (currentLang === "en" ? "Choose the asset you receive" : "Pilih aset yang Anda terima");
  if (paymentLabel) paymentLabel.textContent = currentLang === "en" ? "Payment proof" : "Bukti pembayaran";
  if (buyAmountLabel) buyAmountLabel.textContent = isBuy
    ? (currentLang === "en" ? "Amount of MEC you want to buy (minimum 0.1 MEC)" : "Jumlah MEC yang ingin dibeli (minimal 0.1 MEC)")
    : (currentLang === "en" ? "USDT amount to receive" : "Jumlah USDT yang diterima");

  if (sellBtn) sellBtn.classList.toggle("active", !isBuy);
  if (buyBtn) buyBtn.classList.toggle("active", isBuy);
  if (networkField) networkField.classList.remove("hidden-ui");
  if (mecField) mecField.classList.toggle("hidden-ui", isBuy);
  if (buyField) buyField.classList.toggle("hidden-ui", !isBuy);
  if (usdcBtn) usdcBtn.classList.remove("hidden-ui");
  if (usdtBtn) usdtBtn.classList.toggle("active", selectedStablecoinAsset === "USDT");
  if (usdcBtn) usdcBtn.classList.toggle("active", selectedStablecoinAsset === "USDC");
  if (amountLabel) amountLabel.textContent = currentLang === "en" ? "Amount of MEC you want to sell (minimum 0.1 MEC)" : "Jumlah MEC yang ingin dijual (minimal 0.1 MEC)";
  const senderField = document.getElementById("stablecoinSenderField");
  const senderLabel = document.getElementById("lblSenderAddress");
  const senderInput = document.getElementById("stablecoinSenderAddress");
  const buyPaymentSenderField = document.getElementById("buyPaymentSenderField");
  const buyPaymentSenderLabel = document.getElementById("lblBuyPaymentSenderAddress");
  const buyPaymentSenderInput = document.getElementById("buyPaymentSenderAddress");
  const buyPaymentSenderHint = document.getElementById("buyPaymentSenderHint");
  const isBuyBinanceUid = isBuy && selectedBuyPaymentRoute === "BINANCE_UID";
  if (senderField) senderField.classList.toggle("hidden-ui", isBuy);
  if (buyPaymentSenderField) buyPaymentSenderField.classList.toggle("hidden-ui", !isBuy);
  if (buyPaymentSenderLabel) buyPaymentSenderLabel.textContent = isBuyBinanceUid
    ? (currentLang === "en" ? "Your Binance sender UID" : "Binance UID pengirim Anda")
    : (currentLang === "en" ? "Your USDT/USDC BEP-20 sender address" : "Alamat pengirim USDT/USDC BEP-20 Anda");
  if (buyPaymentSenderInput) {
    buyPaymentSenderInput.placeholder = isBuyBinanceUid ? "6–12 digit UID" : "0x...";
    buyPaymentSenderInput.inputMode = isBuyBinanceUid ? "numeric" : "text";
    buyPaymentSenderInput.maxLength = isBuyBinanceUid ? 12 : 42;
  }
  if (buyPaymentSenderHint) buyPaymentSenderHint.textContent = isBuyBinanceUid
    ? (currentLang === "en" ? "Enter the numeric Binance UID used to send the internal transfer. This route is handled manually." : "Masukkan Binance UID pengirim transfer internal. Jalur ini diproses manual oleh admin.")
    : (currentLang === "en" ? "Enter the public BSC wallet address that will send the payment. Never enter a private key or seed phrase." : "Masukkan alamat publik wallet BSC yang akan mengirim pembayaran. Jangan masukkan private key atau seed phrase.");
  if (senderLabel) senderLabel.textContent = isBuyBinanceUid
    ? (currentLang === "en" ? "Your Binance sender UID" : "Binance UID pengirim Anda")
    : isBuy
      ? (currentLang === "en" ? "Your USDT sender address" : "Alamat pengirim USDT Anda")
      : (currentLang === "en" ? "Your MEC sender address" : "Alamat pengirim MEC Anda");
  if (senderInput) {
    senderInput.placeholder = isBuyBinanceUid
      ? (currentLang === "en" ? "Enter your Binance UID (6–12 digits)" : "Masukkan Binance UID Anda (6–12 angka)")
      : isBuy
        ? (currentLang === "en" ? "BEP-20 sender address (0x...)" : "Alamat pengirim BEP-20 (0x...)")
        : (currentLang === "en" ? "ME Network sender address (me1...)" : "Alamat pengirim ME Network (me1...)");
    senderInput.inputMode = isBuyBinanceUid ? "numeric" : "text";
    senderInput.maxLength = isBuyBinanceUid ? 12 : 128;
  }
  refreshMecSenderSaveButtonLabel();
  const buyGrossForRoute = isBuy
    ? calculateBuyMecBep20Quote(
        document.getElementById("buyUsdtAmountInput")?.value || 0,
        getMecUsdPrice()
      )
    : 0;
  const sellNetForRoute = !isBuy
    ? calculateStablecoinPayout(
        Number(document.getElementById("swapMecAmountInput")?.value) || 0,
        getMecUsdPrice(),
        FIXED_STABLECOIN_MARGIN_RATE
      ).netStablecoin
    : 0;
  if (buyPaymentRouteField) buyPaymentRouteField.classList.toggle("hidden-ui", !isBuy || buyGrossForRoute < 5);
  if (buyPaymentRoute) buyPaymentRoute.value = selectedBuyPaymentRoute;
  syncRouteDropdownUi("buyPaymentDropdown", selectedBuyPaymentRoute,
    selectedBuyPaymentRoute === "BINANCE_UID" ? "Binance UID (Transfer Internal)" : "Wallet BEP-20 (USDT)");
  if (buyPaymentRouteHint) buyPaymentRouteHint.textContent = selectedBuyPaymentRoute === "BINANCE_UID"
    ? (currentLang === "en" ? "Send USDT by Binance internal transfer to ElsGlobal UID 1129610623." : "Kirim USDT melalui transfer internal Binance ke UID ElsGlobal 1129610623.")
    : (currentLang === "en" ? "Send USDT via BEP-20 (BSC) to ElsGlobal." : "Kirim USDT melalui BEP-20 (BSC) ke ElsGlobal.");
  if (buyUsdtDestinationLabel) {
    buyUsdtDestinationLabel.classList.toggle("hidden-ui", !(isStablecoinMode && isBuy));
    buyUsdtDestinationLabel.textContent = currentLang === "en" ? "ElsGlobal USDT receiving destination" : "Tujuan penerimaan USDT ElsGlobal";
  }
  if (payoutMethodField) payoutMethodField.classList.toggle("hidden-ui", isBuy || sellNetForRoute < 5);
  if (payoutMethod) payoutMethod.value = isBuy ? "BEP-20" : (payoutMethod.value === "BINANCE_UID" ? "BINANCE_UID" : "BEP-20");
  syncRouteDropdownUi("sellPayoutDropdown", payoutMethod?.value || "BEP-20",
    payoutMethod?.value === "BINANCE_UID" ? "Binance UID (Transfer internal)" : "Wallet BEP-20 (On-chain)");
  const uidPayout = !isBuy && payoutMethod?.value === "BINANCE_UID";
  if (saveRecipientButton) saveRecipientButton.classList.remove("hidden-ui");
  const destLabel = document.getElementById("lblDestAddrPrefix");
  if (destLabel) destLabel.textContent = uidPayout
    ? (currentLang === "en" ? "Binance UID recipient" : "UID Binance penerima")
    : t("lblDestAddrPrefix");
  if (destTag) destTag.textContent = isBuy ? "MEC" : selectedStablecoinAsset;
  if (destInput) {
    destInput.placeholder = uidPayout
      ? (currentLang === "en" ? "Enter the customer's Binance UID (numbers only)" : "Masukkan Binance UID pelanggan (angka saja)")
      : isBuy
      ? (currentLang === "en" ? "Enter your ME Network MEC wallet (me1...)" : "Masukkan alamat wallet MEC ME Network (me1...)")
      : (currentLang === "en" ? "Enter your BEP-20 USDT/USDC recipient wallet (0x...)" : "Masukkan alamat penerima USDT/USDC BEP-20 (0x...)");
  }
  if (networkNotice) {
    networkNotice.innerHTML = isBuy
      ? (selectedBuyPaymentRoute === "BINANCE_UID"
          ? (currentLang === "en" ? `You receive MEC on <strong>ME Network</strong>. Pay ${selectedStablecoinAsset} by Binance internal transfer to ElsGlobal UID.` : `Anda menerima MEC di <strong>ME Network</strong>. Kirim ${selectedStablecoinAsset} melalui transfer internal Binance ke UID ElsGlobal.`)
          : (currentLang === "en" ? `You receive MEC on <strong>ME Network</strong>. Pay with ${selectedStablecoinAsset} on <strong>BEP-20 (BSC)</strong> to the ElsGlobal address.` : `Anda menerima MEC di <strong>ME Network</strong>. Bayar dengan ${selectedStablecoinAsset} melalui <strong>BEP-20 (BSC)</strong> ke alamat ElsGlobal.`))
      : t("swapBep20OnlyNotice");
  }
  const payAddress = isStablecoinMode
    ? (isBuy ? (selectedBuyPaymentRoute === "BINANCE_UID" ? ELSGLOBAL_BINANCE_UID : ELSGLOBAL_USDT_BEP20_ADDRESS) : LOCKED_MERCHANT_ADDRESS)
    : getMerchantAddress();
  if (paymentTitle) paymentTitle.textContent = isStablecoinMode
    ? (isBuy ? (selectedBuyPaymentRoute === "BINANCE_UID" ? "ElsGlobal Binance UID (USDT)" : `${selectedStablecoinAsset} BEP-20 payment address (ElsGlobal)`) : "Alamat pembayaran MEC (ME Network)")
    : t("qrTitle");
  const paymentQrBox = document.querySelector("#merchantQrImg")?.closest(".qr-box");
  if (paymentQrBox) paymentQrBox.classList.toggle("hidden-ui", isBuy && selectedBuyPaymentRoute === "BINANCE_UID");
  if (paymentLabel) paymentLabel.textContent = isStablecoinMode
    ? (currentLang === "en" ? "Payment proof" : "Bukti pembayaran")
    : t("paymentMethodLabel");
  if (paymentPrefix) paymentPrefix.textContent = isBuy ? (currentLang === "en" ? "Send exactly" : "Kirim tepat") : (currentLang === "en" ? "Send exactly" : "Kirim tepat");
  if (paymentSuffix) paymentSuffix.textContent = !isStablecoinMode
    ? t("qrSendSuffix")
    : (isBuy
        ? (selectedBuyPaymentRoute === "BINANCE_UID"
            ? (currentLang === "en" ? "Send USDT internally to ElsGlobal UID above, then enter the Binance transfer reference." : "Kirim USDT melalui transfer internal ke UID ElsGlobal di atas, lalu isi nomor referensi transfer Binance.")
            : (currentLang === "en" ? "via BEP-20 (BSC) to ElsGlobal, then paste the transaction hash." : "melalui BEP-20 (BSC) ke ElsGlobal, lalu tempel Tx Hash."))
        : (currentLang === "en" ? "to ElsGlobal on ME Network, then paste the transaction hash." : "ke ElsGlobal melalui ME Network, lalu tempel Tx Hash."));
  if (merchantDisplay) merchantDisplay.textContent = payAddress;
  if (hashInput) hashInput.placeholder = !isStablecoinMode
    ? t("manualTxPlaceholder")
    : (isBuy
        ? (selectedBuyPaymentRoute === "BINANCE_UID"
            ? (currentLang === "en" ? "Enter Binance transfer reference / transaction ID" : "Masukkan nomor referensi / ID transfer Binance")
            : (currentLang === "en" ? `Paste ${selectedStablecoinAsset} BEP-20 transaction hash` : `Tempel Tx Hash pembayaran ${selectedStablecoinAsset} BEP-20`))
        : (currentLang === "en" ? "Paste MEC ME Network transaction hash" : "Tempel Tx Hash pembayaran MEC ME Network"));
  if (watcher) watcher.style.display = isStablecoinMode ? "none" : "";
  if (payBtn && isStablecoinMode) payBtn.textContent = currentLang === "en" ? "Submit Exchange Order" : "Kirim Pesanan Exchange";
  if (payBtn && !isStablecoinMode) payBtn.textContent = t("payBtnDefault");
  if (typeof updateMerchantQrImage === "function") updateMerchantQrImage(payAddress);
  syncBuyMecTurnstileVisibility();
}

function activateStablecoinMode(e) {
  if (e) e.preventDefault();
  clearCatalogSelectionState();
  isStablecoinMode = true;
  const swapBox = document.getElementById("stablecoinSwapBox");
  if (swapBox) swapBox.classList.add("show");
  setCheckoutPlacement(true);
  resetIncomingWatcherBaseline();
  stopIncomingMecWatcher();
  updateManualExchangeUi();
  updateSummary();
  syncConnectedBep20AddressToDestInput();
  if (swapBox) {
    swapBox.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }
}

function exitStablecoinMode() {
  isStablecoinMode = false;
  closeWalletNetDropdown();
  const swapBox = document.getElementById("stablecoinSwapBox");
  if (swapBox) swapBox.classList.remove("show");
  setCheckoutPlacement(false);
  resetIncomingWatcherBaseline();
  updateSummary();
  updateManualExchangeUi();
  startIncomingMecWatcher();
}

const DEFAULT_STABLECOIN_NETWORK = "BEP-20 (BSC)";
function getActiveStablecoinNetworks() {
  return selectedStablecoinDirection === "buy"
    ? ["ME Network (MEC)"]
    : ["BEP-20 (BSC)"];
}

function getSellPayoutMethod() {
  return document.getElementById("sellPayoutMethod")?.value === "BINANCE_UID" ? "BINANCE_UID" : "BEP-20";
}

function getAutomaticStablecoinRoute(amount) {
  return Number(amount) < 5 ? "BINANCE_UID" : "BEP20";
}

function syncAutomaticStablecoinRoutes(buyUsdtAmount, sellUsdtAmount) {
  const previousBuyRoute = selectedBuyPaymentRoute;
  const previousSellRoute = document.getElementById("sellPayoutMethod")?.value || "BEP-20";
  const buyChoiceAvailable = Number(buyUsdtAmount) >= 5;
  const sellChoiceAvailable = Number(sellUsdtAmount) >= 5;

  // Below 5 USDT, force Binance UID. When crossing back to 5+, restore
  // BEP-20 as the default once, then preserve the customer's manual choice.
  if (!buyChoiceAvailable) {
    selectedBuyPaymentRoute = "BINANCE_UID";
  } else if (!wasBuyPaymentRouteChoiceAvailable) {
    selectedBuyPaymentRoute = "BEP20";
  }
  wasBuyPaymentRouteChoiceAvailable = buyChoiceAvailable;

  const buyRoute = document.getElementById("buyPaymentRoute");
  if (buyRoute) buyRoute.value = selectedBuyPaymentRoute;
  const sellRoute = document.getElementById("sellPayoutMethod");
  const nextSellRoute = !sellChoiceAvailable
    ? "BINANCE_UID"
    : (!wasSellPayoutRouteChoiceAvailable ? "BEP-20" : previousSellRoute);
  wasSellPayoutRouteChoiceAvailable = sellChoiceAvailable;
  if (sellRoute) sellRoute.value = nextSellRoute;

  if (previousBuyRoute !== selectedBuyPaymentRoute) {
    syncSavedMecSenderAddress();
    const senderInput = document.getElementById("buyPaymentSenderAddress");
    if (senderInput) senderInput.value = "";
    const proofInput = document.getElementById("manualTxHash");
    if (proofInput) proofInput.value = "";
    resetUnifiedTxState(false);
  }
  if (previousSellRoute !== nextSellRoute) {
    syncSavedMecRecipientAddress();
  }
}

function handleSellPayoutMethodChange() {
  const uidMode = selectedStablecoinDirection === "sell" && getSellPayoutMethod() === "BINANCE_UID";
  const input = document.getElementById("stablecoinDestAddress");
  const saveButton = document.getElementById("btnSaveMecRecipientAddress");
  const label = document.getElementById("lblDestAddrPrefix");
  if (input) {
    input.placeholder = uidMode
      ? (currentLang === "en" ? "Enter your Binance UID (6–12 digits)" : "Masukkan UID Binance Anda (6–12 angka)")
      : t("swapDestPlaceholderBep20");
  }
  if (saveButton) saveButton.classList.remove("hidden-ui");
  syncSavedMecRecipientAddress();
  if (label) label.textContent = uidMode
    ? (currentLang === "en" ? "Binance UID penerima" : "UID Binance penerima")
    : t("lblDestAddrPrefix");
  updateStablecoinDestHint();
  updateSummary();
}

function isValidSwapDestinationAddress(addr, netName) {
  const raw = String(addr || "").trim();
  if (!raw) return false;
  if (netName === "Binance UID (Internal Transfer)") return /^\d{6,12}$/.test(raw);
  if (netName === "ME Network (MEC)") {
    return /^me1[a-z0-9]{25,85}$/.test(raw);
  }
  if (netName === "BEP-20 (BSC)") {
    return /^0x[a-fA-F0-9]{40}$/.test(raw);
  }
  return false;
}

function toggleWalletNetDropdown(e) {
  if (e) e.stopPropagation();
  const ddWrap = document.getElementById("walletNetworkDropdown");
  const btn = document.getElementById("walletNetDropdownBtn");
  if (!ddWrap || !btn) return;
  const nextOpen = !ddWrap.classList.contains("is-open");
  ddWrap.classList.toggle("is-open", nextOpen);
  btn.setAttribute("aria-expanded", nextOpen ? "true" : "false");
}

function closeWalletNetDropdown() {
  const ddWrap = document.getElementById("walletNetworkDropdown");
  const btn = document.getElementById("walletNetDropdownBtn");
  if (ddWrap) ddWrap.classList.remove("is-open");
  if (btn) btn.setAttribute("aria-expanded", "false");
}

function syncCustomWalletNetUi() {
  const hiddenNet = document.getElementById("stablecoinNetwork");
  const activeNetworks = getActiveStablecoinNetworks();
  const requiredNet = selectedStablecoinDirection === "buy" ? "ME Network (MEC)" : DEFAULT_STABLECOIN_NETWORK;
  let currentNet = hiddenNet?.value || requiredNet;
  if (!activeNetworks.includes(currentNet)) {
    currentNet = requiredNet;
    if (hiddenNet) hiddenNet.value = currentNet;
  }

  const networkFieldLabel = document.getElementById("lblSwapNetwork");
  if (networkFieldLabel) {
    networkFieldLabel.textContent = selectedStablecoinDirection === "buy"
      ? (currentLang === "en" ? "MEC Recipient Network" : "Jaringan Penerima MEC")
      : (currentLang === "en" ? "USDT / USDC Recipient Network" : "Jaringan Penerima USDT / USDC");
  }

  const labelEl = document.getElementById("walletNetSelectedLabel");
  if (labelEl) {
    labelEl.textContent = currentNet === "BEP-20 (BSC)" ? t("swapOptBep20") : currentNet;
  }

  const badgeEl = document.getElementById("walletNetSelectedBadge");
  if (badgeEl) badgeEl.textContent = t("walletNetActiveBadge");

  document.querySelectorAll("#walletNetworkDropdown .els-dd-option").forEach((optBtn) => {
    const optVal = optBtn.getAttribute("data-net-value");
    const isAllowed = activeNetworks.includes(optVal);
    optBtn.setAttribute("aria-disabled", isAllowed ? "false" : "true");
    optBtn.classList.toggle("is-active", isAllowed);
    optBtn.classList.toggle("is-selected", optVal === currentNet);
    optBtn.classList.toggle("is-disabled", !isAllowed);

    const pill = optBtn.querySelector(".els-dd-pill-on, .els-dd-pill-off");
    if (pill) {
      pill.textContent = isAllowed ? t("walletNetActiveBadge") : t("walletNetOffBadge");
    }
  });

  const destInput = document.getElementById("stablecoinDestAddress");
  if (destInput) {
    if (currentNet === "ME Network (MEC)") {
      destInput.placeholder = currentLang === "en"
        ? "Paste your MEC recipient wallet address (ME Network, me1...)"
        : "Tempel alamat wallet tujuan ME Network (me1...)";
    } else {
      destInput.placeholder = t("swapDestPlaceholderBep20");
    }
  }
}

function selectCustomWalletNet(netValue, isActive, e) {
  if (e) e.stopPropagation();
  closeWalletNetDropdown();
  if (!isActive || !getActiveStablecoinNetworks().includes(netValue)) {
    syncCustomWalletNetUi();
    updateSummary();
    showElsAlert(
      t("swapLockedNetTitle"),
      selectedStablecoinDirection === "buy"
        ? (currentLang === "en"
            ? "For Buy MEC, your receiving MEC wallet must use <strong>ME Network</strong>. BEP-20 (BSC) is used only to pay USDT/USDC to ElsGlobal."
            : "Untuk Beli MEC, alamat wallet penerima MEC harus menggunakan <strong>ME Network</strong>. BEP-20 (BSC) hanya digunakan untuk pembayaran USDT/USDC ke ElsGlobal.")
        : (currentLang === "en"
            ? "For Sell MEC, your USDT/USDC receiving wallet must use <strong>BEP-20 (BSC)</strong>. ME Network is used to send MEC to ElsGlobal."
            : "Untuk Jual MEC, alamat wallet penerima USDT/USDC harus menggunakan <strong>BEP-20 (BSC)</strong>. ME Network digunakan untuk mengirim MEC ke ElsGlobal."),
      { type: "info", okLabel: t("modalOkLabel") }
    );
    return;
  }
  const hiddenNet = document.getElementById("stablecoinNetwork");
  if (hiddenNet) hiddenNet.value = netValue;
  syncCustomWalletNetUi();
  updateStablecoinDestHint();
  updateSummary();
  syncConnectedBep20AddressToDestInput();
}

function enforceActiveSwapNetwork() {
  if (selectedStablecoinDirection === "buy") return "ME Network (MEC)";
  const netInput = document.getElementById("stablecoinNetwork");
  const currentNet = DEFAULT_STABLECOIN_NETWORK;
  if (netInput) netInput.value = currentNet;
  syncCustomWalletNetUi();
  return currentNet;
}

function setSwapMecPreset(amount) {
  const mecInputEl = document.getElementById("swapMecAmountInput");
  if (!mecInputEl) return;
  const numeric = Math.max(0.1, Number(amount) || 0.1);
  mecInputEl.value = String(numeric);
  syncMecPresetButtons(numeric);
  updateSummary();
}

function syncMecPresetButtons(currentVal) {
  const val = Number(currentVal);
  document.querySelectorAll(".btn-quick-mec[data-mec-preset]").forEach((btn) => {
    const preset = Number(btn.getAttribute("data-mec-preset"));
    btn.classList.toggle("is-active", Math.abs(val - preset) < 1e-6);
  });
}

function setBuyMecPreset(amount) {
  const input = document.getElementById("buyUsdtAmountInput");
  if (!input) return;
  const numeric = Math.max(0.1, Number(amount) || 0.1);
  input.value = String(numeric);
  syncBuyMecPresetButtons(numeric);
  updateSummary();
}

function syncBuyMecPresetButtons(currentVal) {
  const val = Number(currentVal);
  document.querySelectorAll(".btn-quick-mec[data-buy-mec-preset]").forEach((btn) => {
    const preset = Number(btn.getAttribute("data-buy-mec-preset"));
    btn.classList.toggle("is-active", Math.abs(val - preset) < 1e-6);
  });
}

function updateStablecoinDestHint() {
  const hintEl = document.getElementById("stablecoinDestHint");
  const destInput = document.getElementById("stablecoinDestAddress");
  if (!hintEl || !destInput) return;
  const payoutMethod = selectedStablecoinDirection === "sell" ? getSellPayoutMethod() : "ONCHAIN";
  const netName = selectedStablecoinDirection === "sell" && payoutMethod === "BINANCE_UID"
    ? "Binance UID (Internal Transfer)"
    : enforceActiveSwapNetwork();
  const raw = destInput.value.trim();
  hintEl.classList.remove("is-valid", "is-invalid");

  if (!raw) {
    hintEl.textContent = netName === "Binance UID (Internal Transfer)"
      ? (currentLang === "en" ? "Enter the numeric Binance UID for an internal transfer." : "Masukkan Binance UID berupa angka untuk transfer internal.")
      : selectedStablecoinDirection === "buy"
        ? (currentLang === "en" ? "Paste your MEC recipient wallet address (ME Network, me1...)" : "Tempel alamat penerima MEC ME Network (me1...)")
        : t("swapDestHintIdle");
    return;
  }
  if (isValidSwapDestinationAddress(raw, netName)) {
    hintEl.classList.add("is-valid");
    hintEl.textContent = t("swapDestHintValid");
  } else {
    hintEl.classList.add("is-invalid");
    hintEl.textContent = netName === "Binance UID (Internal Transfer)"
      ? (currentLang === "en" ? "Binance UID must contain 6–12 digits." : "Binance UID harus terdiri dari 6–12 angka.")
      : selectedStablecoinDirection === "buy"
        ? (currentLang === "en" ? "Enter a valid ME Network address beginning with me1." : "Masukkan alamat ME Network yang valid dan diawali me1.")
        : t("swapDestHintInvalid");
  }
}

function handleStablecoinDestInput() {
  const destInput = document.getElementById("stablecoinDestAddress");
  if (destInput) {
    destInput.dataset.autofilled = "0";
  }
  updateStablecoinDestHint();
  updateSummary();
}

function syncConnectedBep20AddressToDestInput() {
  // Wallet connection is removed; recipient addresses are entered manually.
}

function clearAutofilledBep20Address() {
  const destInput = document.getElementById("stablecoinDestAddress");
  if (!destInput) return;
  if (destInput.dataset.autofilled === "1") {
    destInput.value = "";
    destInput.dataset.autofilled = "0";
    updateStablecoinDestHint();
    updateSummary();
  }
}

async function copyDetectedHash() {
  const hashToCopy = detectedIncomingTxHash || getResolvedTxHash();
  if (!hashToCopy || hashToCopy === "-") return;
  await copyTextSafe(hashToCopy);
}

function setStablecoinAsset(asset) {
  selectedStablecoinAsset = asset === "USDC" ? "USDC" : "USDT";
  const btnUsdt = document.getElementById("btnCoinUsdt");
  const btnUsdc = document.getElementById("btnCoinUsdc");
  if (btnUsdt) btnUsdt.classList.toggle("active", selectedStablecoinAsset === "USDT");
  if (btnUsdc) btnUsdc.classList.toggle("active", selectedStablecoinAsset === "USDC");
  const tagEl = document.getElementById("lblDestCoinTag");
  if (tagEl) tagEl.textContent = selectedStablecoinAsset;
  enforceActiveSwapNetwork();
  updateSummary();
}

function calculateStablecoinPayout(mecAmountInput, mecUsdPrice, bufferRate) {
  const swapMecQty = Math.max(0, Number(mecAmountInput) || 0);
  const networkFeeMec = swapMecQty * bufferRate;
  const totalMecToSend = swapMecQty + networkFeeMec;
  const netStablecoinVal = swapMecQty * mecUsdPrice;
  const feeUsdVal = networkFeeMec * mecUsdPrice;

  return {
    swapMecQty: Number(swapMecQty.toFixed(4)).toString(),
    networkFeeMec: Number(networkFeeMec.toFixed(4)).toString(),
    mecQty: Number(totalMecToSend.toFixed(4)).toString(),
    grossUsd: netStablecoinVal.toFixed(4),
    feeUsd: feeUsdVal.toFixed(4),
    netStablecoin: netStablecoinVal.toFixed(4)
  };
}

// ============================================================================
// UNIFIED TESTNET-LIKE FLOW FOR ALL WALLET / MAINNET / TESTNET PATHS
// (Maintains Mainnet address & Mainnet QR while running Testnet flow)
// ============================================================================

const USED_TX_HASHES_MAINNET_KEY = "elsglobal_used_tx_hashes_mainnet_v1";
const USED_TX_HASHES_TESTNET_KEY = "elsglobal_used_tx_hashes_testnet_v1";

const seenTxSetByNet = {
  mainnet: new Set(),
  testnet: new Set()
};

const isBaselineSeededByNet = {
  mainnet: false,
  testnet: false
};

const txHashState = {
  network: "testnet",
  raw: "",
  hex64: "",
  isSimulated: false,
  source: "empty", // "empty" | "manual" | "auto" | "sim"
  sender: "",
  recipient: "",
  actualMecAmount: ""
};

let detectedActualMecAmount = "";
let seenMainnetTxSet = seenTxSetByNet.mainnet;
let seenTestnetTxSet = seenTxSetByNet.testnet;
let isMainnetBaselineSeeded = false;
let isTestnetBaselineSeeded = false;

// Mainnet menggunakan endpoint REST dan Explorer Mainnet; Testnet tetap menggunakan jalur Testnet.
function usesTestnetFlowForContext_(isMainnetCtx) {
  return !Boolean(isMainnetCtx);
}

function getMainnetExplorerTxUrl(rawHash) {
  const hex64 = extractHex64Hash(rawHash);
  if (!hex64) return LOCKED_EXPLORER_URL;
  return `${LOCKED_EXPLORER_URL.replace(/\/+$/, "")}/tx/${hex64}`;
}

function getActiveTxNetworkContextFor_(isMainnetCtx) {
  const isMainnet = Boolean(isMainnetCtx);
  const useTestnetFlow = usesTestnetFlowForContext_(isMainnet);
  return {
    isMainnet,
    useTestnetFlow,
    scope: isMainnet ? "mainnet" : "testnet",
    chainId: useTestnetFlow ? LOCKED_CHAIN_ID : (isMainnet ? LOCKED_MAINNET_CHAIN_ID : LOCKED_CHAIN_ID),
    restBase: useTestnetFlow ? "https://beta-hub-1317.explorer-testnet.me" : LOCKED_MAINNET_REST_URL,
    explorerTxBase: useTestnetFlow ? LOCKED_EXPLORER_URL : LOCKED_MAINNET_TX_EXPLORER_BASE,
    rpcUrls: useTestnetFlow
      ? Array.from(new Set([LOCKED_RPC_URL, "https://beta-hub-26657.explorer-testnet.me"].filter(Boolean)))
      : [],
    targetAddresses: isMainnet
      ? [getMerchantAddress(), TESTNET_FAUCET_ADDRESS]
      : [TESTNET_FAUCET_ADDRESS, getMerchantAddress()]
  };
}

function getActiveTxNetworkContext() {
  const isMainnet = activePaymentMethod === "mepass" ? true : isMainnetModeGlobal();
  return getActiveTxNetworkContextFor_(isMainnet);
}

// Jalur 2 Testnet / Mainnet switcher and helpers
function setJalur2Network(netMode) {
  const requested = netMode || activeJalur2Network || safeStorageGet(window.sessionStorage, JALUR2_NET_KEY) || "testnet";
  activeJalur2Network = requested === "mainnet" ? "mainnet" : "testnet";
  safeStorageSet(window.sessionStorage, JALUR2_NET_KEY, activeJalur2Network);
  const isMainnet = activeJalur2Network === "mainnet";

  const btnTest = document.getElementById("btnJalur2Testnet");
  const btnMain = document.getElementById("btnJalur2Mainnet");
  if (btnTest) btnTest.classList.toggle("active", !isMainnet);
  if (btnMain) {
    btnMain.classList.toggle("active", isMainnet);
    btnMain.classList.toggle("is-mainnet", isMainnet);
  }
  const titleEl = document.getElementById("jalur2Title");
  const descEl = document.getElementById("jalur2Desc");
  const metaGridEl = document.getElementById("jalur2MetaGrid");
  const simBtnEl = document.getElementById("btnTestnetSim");
  const linksEl = document.getElementById("jalur2Links");
  const hashInputEl = document.getElementById("jalur2TxHash");

  if (isMainnet) {
    if (titleEl) titleEl.textContent = t("jalur2MainnetTitle");
    if (descEl) {
      descEl.innerHTML = `${t("jalur2MainnetDescPrefix")}${escapeHtml(LOCKED_CHAIN_ID)}${t("jalur2MainnetDescSuffix")}<div class="jalur2-merchant-box"><span class="jalur2-merchant-label">${escapeHtml(t("jalur2MerchantLabel"))}</span><div class="jalur2-merchant-row"><code class="jalur2-merchant-code">${escapeHtml(getMerchantAddressForContext(true))}</code><button type="button" class="btn-copy" onclick="copyTextValue('${escapeHtml(getMerchantAddressForContext(true))}', this)">${escapeHtml(t("copyBtn"))}</button></div></div>`;
    }
    const faucetSlotEl = document.getElementById("jalur2FaucetSlot");
    if (faucetSlotEl) {
      faucetSlotEl.innerHTML = "";
    }
    if (metaGridEl) {
      metaGridEl.innerHTML = `
        <div class="testnet-meta-item">
          <span>${escapeHtml(t("jalur2MetaChainId"))}</span>
          <code>${escapeHtml(LOCKED_CHAIN_ID)}</code>
        </div>
        <div class="testnet-meta-item">
          <span>${escapeHtml(t("jalur2MetaRpc"))}</span>
          <code>${escapeHtml(LOCKED_RPC_URL)}</code>
        </div>
        <div class="testnet-meta-item">
          <span>${escapeHtml(t("jalur2MetaRest"))}</span>
          <code>https://beta-hub-1317.explorer-testnet.me</code>
        </div>
      `;
    }
    if (simBtnEl) simBtnEl.style.display = "inline-flex";
    if (linksEl) {
      linksEl.style.marginLeft = "auto";
      linksEl.innerHTML = `
        <a href="https://www.mec.me/en-US/faucet" target="_blank" rel="noopener noreferrer">${escapeHtml(t("faucetLink"))}</a>
        <a href="${LOCKED_EXPLORER_URL}" target="_blank" rel="noopener noreferrer">${escapeHtml(t("explorerTestnetLink"))}</a>
      `;
    }
    if (hashInputEl) {
      hashInputEl.placeholder = t("jalur2TestnetHashPlaceholder");
    }
  } else {
    if (titleEl) titleEl.textContent = t("jalur2TestnetTitle");
    if (descEl) {
      descEl.innerHTML = t("jalur2TestnetDesc");
    }
    const faucetSlotEl = document.getElementById("jalur2FaucetSlot");
    if (faucetSlotEl) {
      faucetSlotEl.innerHTML = `<div id="jalur2FaucetBox" class="jalur2-merchant-box"><span id="jalur2FaucetLabel" class="jalur2-merchant-label">${escapeHtml(t("jalur2FaucetLabel"))}</span><div class="jalur2-merchant-row"><code id="jalur2FaucetCode" class="jalur2-merchant-code">${escapeHtml(TESTNET_FAUCET_ADDRESS)}</code><button type="button" id="copyFaucetAddrBtn" class="btn-copy" onclick="copyTextValue('${escapeHtml(TESTNET_FAUCET_ADDRESS)}', this)">${escapeHtml(t("copyBtn"))}</button></div><div id="jalur2FaucetHint" class="addr-live-hint" style="margin-top: 5px;">${escapeHtml(t("jalur2FaucetHint"))}</div></div>`;
    }
    if (metaGridEl) {
      metaGridEl.innerHTML = `
        <div class="testnet-meta-item">
          <span>${escapeHtml(t("jalur2MetaChainId"))}</span>
          <code>${escapeHtml(LOCKED_CHAIN_ID)}</code>
        </div>
        <div class="testnet-meta-item">
          <span>${escapeHtml(t("jalur2MetaRpc"))}</span>
          <code>${escapeHtml(LOCKED_RPC_URL)}</code>
        </div>
        <div class="testnet-meta-item">
          <span>${escapeHtml(t("jalur2MetaRest"))}</span>
          <code>https://beta-hub-1317.explorer-testnet.me</code>
        </div>
      `;
    }
    if (simBtnEl) simBtnEl.style.display = "inline-flex";
    if (linksEl) {
      linksEl.style.marginLeft = "auto";
      linksEl.innerHTML = `
        <a href="https://www.mec.me/en-US/faucet" target="_blank" rel="noopener noreferrer">${escapeHtml(t("faucetLink"))}</a>
        <a href="${LOCKED_EXPLORER_URL}" target="_blank" rel="noopener noreferrer">${escapeHtml(t("explorerTestnetLink"))}</a>
      `;
    }
    if (hashInputEl) {
      hashInputEl.placeholder = t("jalur2TestnetHashPlaceholder");
    }
  }

  if (activePaymentMethod === "web3") {
    document.getElementById("payBtn").textContent = isMainnet
      ? t("payBtnMainnet")
      : t("payBtnTestnet");
  }
  if (typeof updateSummary === "function") {
    updateSummary();
  }
  renderWatcherState(Boolean(detectedIncomingTxHash || detectedSenderAddress || isIncomingTxLocked));
}

function setPaymentMethod() {
  // Halaman hanya menyediakan pembayaran ME Pass / Mainnet.
  activePaymentMethod = "mepass";
  const tabMepass = document.getElementById("tabMepass");
  const mepassPanel = document.getElementById("mepassQrPanel");
  const payButton = document.getElementById("payBtn");
  if (tabMepass) tabMepass.classList.add("active");
  if (mepassPanel) mepassPanel.style.display = "block";
  if (payButton) payButton.textContent = t("payBtnDefault");
  if (isStablecoinMode) {
    const watcher = document.getElementById("onchainWatcherBox");
    if (watcher) watcher.style.display = "none";
  } else {
    startIncomingMecWatcher();
  }
}

function normalizeTxHashInput(rawHash) {
  const str = String(rawHash || "").trim();
  if (!str) return "";
  const noQuery = str.split("?")[0];
  const parts = noQuery.split("/");
  const lastSeg = parts[parts.length - 1] || "";
  return lastSeg.trim().replace(/\s+/g, "");
}

function extractHex64Hash(rawHash) {
  const clean = normalizeTxHashInput(rawHash).replace(/^0x/i, "").toUpperCase();
  return /^[0-9A-F]{64}$/.test(clean) ? clean : "";
}

function isValidSimulatedTestnetHash(hashStr) {
  return /^TESTNET_TX_[0-9A-F]{64}$/i.test(normalizeTxHashInput(hashStr));
}

function isValidRealBlockchainTxHash(hashStr) {
  return Boolean(extractHex64Hash(hashStr));
}

// Alur validasi hash disamakan dengan alur testnet (menerima 64-hex atau TESTNET_TX_...)
function isValidHashForNetwork(rawHash, isMainnetCtx) {
  const clean = normalizeTxHashInput(rawHash);
  if (!clean) return false;
  return isValidRealBlockchainTxHash(clean) || isValidSimulatedTestnetHash(clean);
}

function canonicalHashForStorage(rawHash) {
  const clean = normalizeTxHashInput(rawHash);
  if (!clean) return "";
  if (isValidSimulatedTestnetHash(clean)) return clean.toUpperCase();
  const hex = extractHex64Hash(clean);
  return hex || clean.toUpperCase();
}

function encodeHexToBase64TxHash(hex64) {
  try {
    const cleanHex = extractHex64Hash(hex64);
    if (!cleanHex) return "";
    const bytes = new Uint8Array(32);
    for (let i = 0; i < 32; i++) {
      bytes[i] = parseInt(cleanHex.slice(i * 2, i * 2 + 2), 16);
    }
    let bin = "";
    for (let i = 0; i < bytes.length; i++) {
      bin += String.fromCharCode(bytes[i]);
    }
    return btoa(bin);
  } catch (e) {
    return "";
  }
}

function syncTxStateToInputs(value, isAuto = false) {
  const cleanVal = normalizeTxHashInput(value);
  const ids = ["manualTxHash", "jalur2TxHash"];
  ids.forEach((id) => {
    const el = document.getElementById(id);
    if (!el) return;
    if (el.value.trim() !== cleanVal) {
      el.value = cleanVal;
    }
    el.dataset.autoDetected = isAuto ? "1" : "0";
  });
}

function setUnifiedTxState(patch = {}) {
  if (patch.network === "mainnet" || patch.network === "testnet") {
    txHashState.network = patch.network;
  }
  if (patch.raw !== undefined) {
    txHashState.raw = normalizeTxHashInput(patch.raw);
  }
  if (patch.hex64 !== undefined) {
    txHashState.hex64 = extractHex64Hash(patch.hex64);
  } else if (patch.raw !== undefined) {
    txHashState.hex64 = extractHex64Hash(patch.raw);
  }
  if (patch.isSimulated !== undefined) {
    txHashState.isSimulated = Boolean(patch.isSimulated);
  } else if (patch.raw !== undefined) {
    txHashState.isSimulated = isValidSimulatedTestnetHash(patch.raw);
  }
  if (patch.source !== undefined) {
    txHashState.source = patch.source;
  }
  if (patch.sender !== undefined) {
    txHashState.sender = String(patch.sender || "").trim();
  }
  if (patch.recipient !== undefined) {
    txHashState.recipient = String(patch.recipient || "").trim();
  }
  if (patch.actualMecAmount !== undefined) {
    txHashState.actualMecAmount = String(patch.actualMecAmount || "").trim();
    detectedActualMecAmount = txHashState.actualMecAmount;
  }

  detectedIncomingTxHash = txHashState.raw;
  detectedSenderAddress = txHashState.sender;
  detectedRecipientAddress = txHashState.recipient;
  isIncomingTxLocked = Boolean(txHashState.raw);
}

function resetUnifiedTxState(clearInputs = false) {
  txHashState.raw = "";
  txHashState.hex64 = "";
  txHashState.isSimulated = false;
  txHashState.source = "empty";
  txHashState.sender = "";
  txHashState.recipient = "";
  txHashState.actualMecAmount = "";
  detectedActualMecAmount = "";
  detectedIncomingTxHash = "";
  detectedSenderAddress = "";
  detectedRecipientAddress = "";
  isIncomingTxLocked = false;

  if (clearInputs) {
    syncTxStateToInputs("", false);
  }
}

function getResolvedTxHash() {
  const mainInput = document.getElementById("manualTxHash");
  const jalur2Input = document.getElementById("jalur2TxHash");
  const mainVal = normalizeTxHashInput(mainInput?.value || "");
  const jalur2Val = normalizeTxHashInput(jalur2Input?.value || "");

  // The visible input fields are the source of truth for payment confirmation.
  // Do not revive a previously detected hash from memory after the user clears
  // the field; watcher-driven hashes are synchronized into these inputs.
  if (activePaymentMethod === "web3") {
    return jalur2Val || mainVal;
  }
  return mainVal || jalur2Val;
}

function getLatestUserSubmittedHash() {
  if (currentOrderContext && currentOrderContext.txHash) {
    return normalizeTxHashInput(currentOrderContext.txHash);
  }
  const hist = getOrderHistoryList();
  if (Array.isArray(hist) && hist.length > 0 && hist[0].txHash) {
    return normalizeTxHashInput(hist[0].txHash);
  }
  return "";
}

function getUsedTxHashKey(networkScope) {
  return networkScope === "testnet" ? USED_TX_HASHES_TESTNET_KEY : USED_TX_HASHES_MAINNET_KEY;
}

function getUsedTxHashSet(networkScope) {
  const targetNet = networkScope === "testnet" ? "testnet" : "mainnet";
  const usedSet = new Set();

  try {
    const raw = safeStorageGet(window.localStorage, getUsedTxHashKey(targetNet));
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        parsed.forEach((item) => {
          const norm = canonicalHashForStorage(item);
          if (norm) usedSet.add(norm);
        });
      }
    }
  } catch (e) {}

  try {
    const hist = getOrderHistoryList();
    if (Array.isArray(hist)) {
      hist.forEach((ord) => {
        if (!ord || !ord.txHash) return;
        const ordNet = ord.network || (ord.isMainnetContext || ord.isMainnet ? "mainnet" : "testnet");
        if (ordNet === targetNet) {
          const norm = canonicalHashForStorage(ord.txHash);
          if (norm) usedSet.add(norm);
        }
      });
    }
  } catch (e) {}

  return usedSet;
}

function markTxHashAsUsed(hash, networkScope) {
  const targetNet = networkScope === "testnet" ? "testnet" : "mainnet";
  const norm = canonicalHashForStorage(hash);
  if (!norm) return;
  const usedSet = getUsedTxHashSet(targetNet);
  usedSet.add(norm);
  safeStorageSet(window.localStorage, getUsedTxHashKey(targetNet), JSON.stringify(Array.from(usedSet)));
}

async function isTxHashAlreadyUsedRemoteOrLocal(rawHash, networkScope) {
  const targetNet = networkScope === "testnet" ? "testnet" : "mainnet";
  const norm = canonicalHashForStorage(rawHash);
  if (!norm) return false;
  if (getUsedTxHashSet(targetNet).has(norm)) return true;

  if (isSheetsConfigured()) {
    try {
      const checkUrl = `${GOOGLE_SHEETS_WEBHOOK_URL}?txHash=${encodeURIComponent(norm)}&network=${encodeURIComponent(targetNet)}&_t=${Date.now()}`;
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 3500);
      try {
        const res = await fetch(checkUrl, { signal: controller.signal, cache: "no-store" });
        if (res.ok) {
          const data = await res.json();
          if (data && (data.used === true || data.exists === true || data.duplicate === true)) {
            const respNet = String(data.network || "").toLowerCase();
            if (!respNet || respNet === targetNet) {
              markTxHashAsUsed(norm, targetNet);
              return true;
            }
          }
        }
      } finally {
        clearTimeout(timer);
      }
    } catch (e) {}
  }
  return false;
}

function parseNormalizedMecUnit(rawAmountStr) {
  if (rawAmountStr === undefined || rawAmountStr === null) return "";
  const rawStr = String(rawAmountStr).trim();
  if (!rawStr || rawStr === "-") return "";

  const parts = rawStr.split(",");
  const targetPart = parts.find((p) => /mec/i.test(p)) || parts[0];

  const tokenMatch = targetPart.match(/([+-]?\d[\d.,]*(?:e[+-]?\d+)?)\s*(amec|umec|mmec|mec)?/i);
  if (!tokenMatch) return "";

  let rawNumToken = tokenMatch[1];
  const unitToken = (tokenMatch[2] || "").toLowerCase();

  if (!/e[+-]?\d+$/i.test(rawNumToken)) {
    const lastComma = rawNumToken.lastIndexOf(",");
    const lastDot = rawNumToken.lastIndexOf(".");
    if (lastComma !== -1 && lastDot !== -1) {
      rawNumToken = lastDot > lastComma
        ? rawNumToken.replace(/,/g, "")
        : rawNumToken.replace(/\./g, "").replace(",", ".");
    } else if (lastComma !== -1) {
      rawNumToken = rawNumToken.replace(",", ".");
    }
  }

  let num = Number(rawNumToken);
  if (!Number.isFinite(num) || num <= 0) return "";

  if (unitToken === "amec") {
    num = num / 1e18;
  } else if (unitToken === "umec") {
    num = num / 1e6;
  } else if (unitToken === "mmec") {
    num = num / 1e3;
  } else {
    if (num >= 1e10) {
      num = num / 1e18;
    } else if (num >= 1e4) {
      num = num / 1e6;
    }
  }

  num = num / 100;

  return Number(num.toFixed(6)).toString();
}

function isMecDenomStr_(val) {
  const s = String(val || "").trim().toLowerCase();
  if (!s) return false;
  if (/^\d+(?:\.\d+)?$/.test(s)) return true;
  return /(?:^|\d|\s)(?:a|u|m)?mec\b/.test(s);
}

function parseTransferFromTxPayload(txItem, respObj, targetAddresses) {
  if (!respObj && !txItem) return null;
  const targetSet = new Set(
    (Array.isArray(targetAddresses) ? targetAddresses : [targetAddresses])
      .map((a) => String(a || "").trim().toLowerCase())
      .filter(Boolean)
  );
  if (!targetSet.size) return null;

  let sender = "";
  let recipient = "";
  let amountMec = "";

  const msgs = txItem?.body?.messages || [];
  if (Array.isArray(msgs)) {
    for (const msg of msgs) {
      const toAddr = String(msg?.to_address || msg?.recipient || msg?.to || "").trim().toLowerCase();
      const fromAddr = String(msg?.from_address || msg?.sender || msg?.from || "").trim();
      if (!toAddr || !targetSet.has(toAddr)) continue;

      sender = fromAddr;
      recipient = toAddr;

      if (Array.isArray(msg?.amount)) {
        const mecCoin = msg.amount.find((c) => isMecDenomStr_(c?.denom));
        if (mecCoin && mecCoin.amount !== undefined) {
          amountMec = parseNormalizedMecUnit(
            mecCoin.denom ? `${mecCoin.amount}${mecCoin.denom}` : mecCoin.amount
          );
        }
      } else if (msg?.amount !== undefined && typeof msg.amount !== "object" && isMecDenomStr_(msg.amount)) {
        amountMec = parseNormalizedMecUnit(msg.amount);
      }

      if (amountMec) break;
    }
  }

  const events = respObj?.events || [];
  if (Array.isArray(events) && !amountMec) {
    const candidates = [];
    for (const ev of events) {
      if ((ev?.type !== "transfer" && ev?.type !== "coin_received") || !Array.isArray(ev?.attributes)) continue;
      let evSender = "";
      let evRecipient = "";
      let evAmount = "";

      for (const attr of ev.attributes) {
        const k = String(attr?.key || "").trim();
        const v = String(attr?.value || "").trim();
        if (k === "sender" || k === "spender") evSender = v;
        if (k === "recipient" || k === "receiver") evRecipient = v.toLowerCase();
        if (k === "amount" && isMecDenomStr_(v)) evAmount = v;
      }

      if (evRecipient && targetSet.has(evRecipient) && evAmount) {
        if (evSender && evSender.toLowerCase() === evRecipient) continue;
        const parsed = parseNormalizedMecUnit(evAmount);
        if (parsed) {
          candidates.push({ type: ev.type, sender: evSender, recipient: evRecipient, amountMec: parsed });
        }
      }
    }

    const best =
      candidates.find((c) => c.type === "transfer" && (!sender || c.sender.toLowerCase() === sender.toLowerCase())) ||
      candidates.find((c) => c.type === "transfer") ||
      candidates[0];

    if (best) {
      if (!sender && best.sender) sender = best.sender;
      if (!recipient) recipient = best.recipient;
      amountMec = best.amountMec;
    }
  }

  if (!sender && !recipient && !amountMec) return null;
  return { sender, recipient, amountMec };
}

async function querySingleTxUnified(rawHash, isMainnetCtx) {
  const hex64 = extractHex64Hash(rawHash);
  if (!hex64) return null;

  const ctx = getActiveTxNetworkContextFor_(isMainnetCtx);

  // 1. Prioritas utama: Testnet Cosmos REST API (alur seperti testnet)
  const restUrls = [
    `${ctx.restBase}/cosmos/tx/v1beta1/txs/${hex64}`,
    `${ctx.restBase}/cosmos/tx/v1beta1/txs/${hex64.toLowerCase()}`
  ];

  for (const url of restUrls) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    try {
      const res = await fetch(url, { signal: controller.signal, cache: "no-store" });
      if (!res.ok) continue;
      const data = await res.json();
      const resp = data?.tx_response || null;
      const txItem = data?.tx || null;
      if (!resp) continue;

      const code = Number(resp?.code ?? 0);
      return {
        found: true,
        success: code === 0,
        code,
        source: "rest_api",
        txResponse: resp,
        tx: txItem
      };
    } catch (e) {
    } finally {
      clearTimeout(timer);
    }
  }

  // 2. Fallback: Testnet RPC (alur seperti testnet)
  if (ctx.rpcUrls.length > 0) {
    const b64 = encodeHexToBase64TxHash(hex64);
    const hashParams = Array.from(new Set([`0x${hex64}`, hex64, b64].filter(Boolean)));

    for (const rpcUrl of ctx.rpcUrls) {
      for (const hParam of hashParams) {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 4500);
        try {
          const res = await fetch(rpcUrl, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              jsonrpc: "2.0",
              id: 1,
              method: "tx",
              params: { hash: hParam, prove: false }
            }),
            signal: controller.signal
          });
          if (!res.ok) continue;
          const json = await res.json();
          const result = json?.result;
          if (!result || (!result.hash && !result.tx_result)) continue;

          const code = Number(result?.tx_result?.code ?? 0);
          return {
            found: true,
            success: code === 0,
            code,
            source: "rpc",
            txResponse: {
              txhash: hex64,
              code,
              events: result?.tx_result?.events || []
            },
            tx: null
          };
        } catch (e) {
        } finally {
          clearTimeout(timer);
        }
      }
    }
  }

  return null;
}

async function fetchRecentTransfersUnified(isMainnetCtx, limit = 15) {
  const ctx = getActiveTxNetworkContextFor_(isMainnetCtx);
  const endpoints = [
    ...ctx.targetAddresses.map(
      (addr) => `${ctx.restBase}/cosmos/tx/v1beta1/txs?order_by=ORDER_BY_DESC&pagination.limit=${limit}&events=transfer.recipient='${encodeURIComponent(addr)}'`
    ),
    `${ctx.restBase}/cosmos/tx/v1beta1/txs?order_by=ORDER_BY_DESC&pagination.limit=${limit}`
  ];

  const items = [];
  const seenInBatch = new Set();

  for (const ep of endpoints) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 4500);
    try {
      const res = await fetch(ep, { signal: controller.signal, cache: "no-store" });
      if (!res.ok) continue;
      const data = await res.json();
      const respList = Array.isArray(data?.tx_responses) ? data.tx_responses : [];
      const txList = Array.isArray(data?.txs) ? data.txs : [];

      for (let i = 0; i < respList.length; i++) {
        const resp = respList[i];
        const txItem = txList[i] || null;
        const hex64 = extractHex64Hash(resp?.txhash);
        if (!hex64 || Number(resp?.code ?? 0) !== 0 || seenInBatch.has(hex64)) continue;

        const parsed = parseTransferFromTxPayload(txItem, resp, ctx.targetAddresses);
        if (!parsed || (!parsed.recipient && !parsed.amountMec)) continue;

        seenInBatch.add(hex64);
        items.push({
          txHash: hex64,
          sender: parsed.sender || "",
          recipient: parsed.recipient || getMerchantAddressForContext(ctx.isMainnet).toLowerCase(),
          amountMec: parsed.amountMec || "",
          explorerUrl: getMainnetExplorerTxUrl(hex64),
          isFaucet: parsed.recipient === TESTNET_FAUCET_ADDRESS.toLowerCase(),
          network: ctx.scope
        });
      }

      if (items.length > 0) break;
    } catch (e) {
    } finally {
      clearTimeout(timer);
    }
  }

  return items;
}

async function resolveActualSentMecForHash(rawHash, isMainnetCtx) {
  const hex64 = extractHex64Hash(rawHash);
  if (!hex64) return "";
  const ctx = getActiveTxNetworkContextFor_(isMainnetCtx);
  const txData = await querySingleTxUnified(hex64, ctx.isMainnet);
  if (!txData || !txData.found || !txData.success) return "";
  const parsed = parseTransferFromTxPayload(txData.tx, txData.txResponse, ctx.targetAddresses);
  return parsed?.amountMec || "";
}

async function lookupIncomingMecFromSheetByHash(rawHash, isMainnetCtx) {
  const clean = canonicalHashForStorage(rawHash);
  if (!clean || !isSheetsConfigured()) return "";
  const netScope = isMainnetCtx ? "MAINNET" : "TESTNET";
  try {
    const url = `${GOOGLE_SHEETS_WEBHOOK_URL}?mode=recent_incoming&network=${encodeURIComponent(netScope)}&_t=${Date.now()}`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 4000);
    try {
      const res = await fetch(url, { signal: controller.signal, cache: "no-store" });
      if (!res.ok) return "";
      const data = await res.json();
      const items = Array.isArray(data?.items) ? data.items : [];
      const found = items.find((it) => canonicalHashForStorage(it?.txHash) === clean);
      if (found && found.amountMec) {
        return parseNormalizedMecUnit(found.amountMec);
      }
    } finally {
      clearTimeout(timer);
    }
  } catch (e) {}
  return "";
}

async function syncActualSentMecFromInput(rawHash) {
  const clean = normalizeTxHashInput(rawHash);
  if (!clean || isValidSimulatedTestnetHash(clean) || !isValidRealBlockchainTxHash(clean)) {
    setUnifiedTxState({ actualMecAmount: "" });
    return "";
  }
  const { isMainnet } = getActiveTxNetworkContext();
  let actualVal = await resolveActualSentMecForHash(clean, isMainnet);
  if (!actualVal) {
    actualVal = await lookupIncomingMecFromSheetByHash(clean, isMainnet);
  }
  setUnifiedTxState({ actualMecAmount: actualVal || "" });
  return actualVal || "";
}

// Verifikasi transaksi mengikuti alur testnet secara konsisten untuk mainnet & testnet
async function verifyTransactionHashUnified(rawHash, isMainnetCtx) {
  const clean = normalizeTxHashInput(rawHash);
  const netScope = isMainnetCtx ? "mainnet" : "testnet";

  if (!clean) {
    return { ok: false, reason: isMainnetCtx ? t("missingHashMainnet") : t("missingHashTestnet") };
  }

  if (isValidSimulatedTestnetHash(clean)) {
    if (isMainnetCtx) return { ok: false, reason: t("verifyErrFormat") };
    return { ok: true, simulated: true, txHash: clean.toUpperCase(), sender: "", recipient: "", amountMec: "" };
  }

  const hex64 = extractHex64Hash(clean);
  if (!hex64) return { ok: false, reason: t("verifyErrFormat") };

  const ctx = getActiveTxNetworkContextFor_(isMainnetCtx);
  const chainRes = await querySingleTxUnified(hex64, isMainnetCtx);

  if (chainRes && chainRes.found) {
    if (!chainRes.success) return { ok: false, reason: t("verifyErrChainError") };
    const parsed = parseTransferFromTxPayload(chainRes.tx, chainRes.txResponse, ctx.targetAddresses);

    // PPOB harus benar-benar masuk ke alamat penerima pada jaringan yang dipilih.
    // Ini mencegah hash dari jaringan lain atau transfer ke alamat lain dianggap sebagai pembayaran.
    const expectedRecipient = getMerchantAddressForContext(isMainnetCtx);
    if (
      !parsed ||
      String(parsed.recipient || "").toLowerCase() !== String(expectedRecipient || "").toLowerCase() ||
      !parsed.amountMec
    ) {
      return {
        ok: false,
        reason: isMainnetCtx ? "MAINNET_TRANSFER_MISMATCH" : "TESTNET_TRANSFER_MISMATCH"
      };
    }

    return {
      ok: true,
      simulated: false,
      txHash: hex64,
      explorerUrl: isMainnetCtx
        ? getMainnetExplorerTxUrl(hex64)
        : `${LOCKED_EXPLORER_URL.replace(/\/+$/, "")}/tx/${hex64}`,
      sender: parsed?.sender || "",
      recipient: parsed?.recipient || "",
      amountMec: parsed?.amountMec || ""
    };
  }

  return {
    ok: false,
    reason: isMainnetCtx
      ? (currentLang === "en" ? "Tx Hash has not yet been confirmed by the Mainnet data endpoint." : "Tx Hash belum dapat dikonfirmasi oleh endpoint data Mainnet.")
      : `${t("verifyErrNotFound")} (${netScope})`
  };
}

async function verifyTestnetTxHashOnChain(rawHash) {
  return verifyTransactionHashUnified(rawHash, false);
}

async function verifyMainnetTxHashOnChain(rawHash) {
  return verifyTransactionHashUnified(rawHash, true);
}

async function seedExistingIncomingHashes() {
  const [mainItems, testItems] = await Promise.all([
    fetchRecentTransfersUnified(true, 20),
    fetchRecentTransfersUnified(false, 20)
  ]);

  mainItems.forEach((it) => seenTxSetByNet.mainnet.add(it.txHash));
  testItems.forEach((it) => seenTxSetByNet.testnet.add(it.txHash));

  isBaselineSeededByNet.mainnet = true;
  isBaselineSeededByNet.testnet = true;
  isMainnetBaselineSeeded = true;
  isTestnetBaselineSeeded = true;
}

async function sendIncomingTxToGoogleSheets(txInfo) {
  if (!isSheetsConfigured() || !txInfo || !txInfo.txHash) return false;
  const normHash = canonicalHashForStorage(txInfo.txHash);
  const netScope = txInfo.network === "testnet" ? "testnet" : "mainnet";
  const dedupKey = `${netScope}:${normHash}`;
  if (!normHash || reportedIncomingTxSet.has(dedupKey)) return false;

  reportedIncomingTxSet.add(dedupKey);
  const isMainnet = netScope === "mainnet";

  let resolvedAmount = String(txInfo.amountMec || "").trim();
  if (!resolvedAmount && extractHex64Hash(normHash)) {
    resolvedAmount = await resolveActualSentMecForHash(normHash, isMainnet);
  }

  const payload = {
    eventType: "incoming_tx",
    sheet: "TX_MEC_INCOMING",
    timestamp: new Date().toISOString(),
    txHash: normHash,
    explorerUrl: getMainnetExplorerTxUrl(normHash),
    senderAddress: txInfo.sender || "",
    recipientAddress: txInfo.recipient || getMerchantAddressForContext(isMainnet),
    merchantAddress: getMerchantAddressForContext(isMainnet),
    amountMec: resolvedAmount,
    actualSentMec: resolvedAmount,
    sentMec: resolvedAmount,
    network: netScope,
    chainId: LOCKED_CHAIN_ID,
    flowMode: "testnet_flow",
    isFaucet: Boolean(txInfo.isFaucet)
  };

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    try {
      await fetch(GOOGLE_SHEETS_WEBHOOK_URL, {
        method: "POST",
        mode: "no-cors",
        headers: { "Content-Type": "text/plain;charset=utf-8" },
        body: JSON.stringify(payload),
        signal: controller.signal
      });
      return true;
    } finally {
      clearTimeout(timer);
    }
  } catch (err) {
    reportedIncomingTxSet.delete(dedupKey);
    return false;
  }
}

function applyDetectedTransferToUnifiedState(transferItem, isMainnetCtx, isAuto = true) {
  if (!transferItem || !transferItem.txHash) return;
  const netScope = isMainnetCtx ? "mainnet" : "testnet";
  const hashVal = canonicalHashForStorage(transferItem.txHash);

  setUnifiedTxState({
    network: netScope,
    raw: hashVal,
    hex64: extractHex64Hash(hashVal),
    isSimulated: isValidSimulatedTestnetHash(hashVal),
    source: isAuto ? "auto" : "manual",
    sender: transferItem.sender || txHashState.sender || "",
    recipient: transferItem.recipient || "",
    actualMecAmount: transferItem.amountMec || ""
  });

  syncTxStateToInputs(hashVal, isAuto);
  sendIncomingTxToGoogleSheets({
    txHash: hashVal,
    sender: transferItem.sender || "",
    recipient: transferItem.recipient || "",
    amountMec: transferItem.amountMec || "",
    isFaucet: Boolean(transferItem.isFaucet),
    network: netScope
  });
}

async function pollIncomingTxInBackground() {
  if (document.hidden) return;
  const { isMainnet, scope } = getActiveTxNetworkContext();
  if (!isBaselineSeededByNet[scope]) return;
  if (isIncomingTxLocked && txHashState.raw) {
    stopIncomingMecWatcher();
    return;
  }

  const mainInput = document.getElementById("manualTxHash");
  const jalur2Input = document.getElementById("jalur2TxHash");
  const userTypedManual =
    (mainInput && mainInput.value.trim() && mainInput.dataset.autoDetected !== "1") ||
    (jalur2Input && jalur2Input.value.trim() && jalur2Input.dataset.autoDetected !== "1");
  if (userTypedManual) return;

  const usedSet = getUsedTxHashSet(scope);
  const seenSet = seenTxSetByNet[scope];
  const transfers = await fetchRecentTransfersUnified(isMainnet, 15);

  const freshItem = transfers.find(
    (it) => it.txHash && !seenSet.has(it.txHash) && !usedSet.has(it.txHash)
  );
  if (!freshItem) return;

  seenSet.add(freshItem.txHash);
  applyDetectedTransferToUnifiedState(freshItem, isMainnet, true);
  renderWatcherState(true);
  stopIncomingMecWatcher();
}

async function scanIncomingMecNow(forceUnlock = false) {
  const { isMainnet, scope } = getActiveTxNetworkContext();
  const currentInputVal = normalizeTxHashInput(getResolvedTxHash());

  if (forceUnlock) {
    isIncomingTxLocked = false;
    seenTxSetByNet[scope].clear();
  }

  const usedSet = getUsedTxHashSet(scope);
  const transfers = await fetchRecentTransfersUnified(isMainnet, 15);
  const candidate = transfers.find((it) => {
    if (!it.txHash) return false;
    seenTxSetByNet[scope].add(it.txHash);
    return !usedSet.has(it.txHash) || forceUnlock;
  });

  if (candidate) {
    applyDetectedTransferToUnifiedState(candidate, isMainnet, true);
    stopIncomingMecWatcher();
    renderWatcherState(true);
    return;
  }

  if (currentInputVal) {
    setUnifiedTxState({
      network: scope,
      raw: currentInputVal,
      source: "manual"
    });
    syncTxStateToInputs(currentInputVal, false);
    await syncActualSentMecFromInput(currentInputVal);
    renderWatcherState(true);
  } else {
    renderWatcherState(false);
  }
}

function startIncomingMecWatcher() {
  stopIncomingMecWatcher();
  if (isStablecoinMode) {
    const watcher = document.getElementById("onchainWatcherBox");
    if (watcher) watcher.style.display = "none";
    return;
  }
  if (isIncomingTxLocked && txHashState.raw) {
    renderWatcherState(true);
    return;
  }
  renderWatcherState(false);
  incomingWatcherTimer = setInterval(() => {
    pollIncomingTxInBackground();
  }, 4000);
}

function stopIncomingMecWatcher() {
  if (incomingWatcherTimer) {
    clearInterval(incomingWatcherTimer);
    incomingWatcherTimer = null;
  }
}

function resetIncomingWatcherBaseline() {
  watcherSessionStartedAt = Date.now() - 120000;
  resetUnifiedTxState(true);
  renderWatcherState(false);
}

function renderWatcherState(isMatched) {
  const boxEl = document.getElementById("onchainWatcherBox");
  const titleEl = document.getElementById("watcherStatusTitle");
  const detailEl = document.getElementById("watcherStatusDetail");
  const senderRow = document.getElementById("watcherSenderRow");
  const hashRow = document.getElementById("watcherHashRow");
  const hashCode = document.getElementById("watcherDetectedHash");
  const checkBtn = document.getElementById("btnScanNow");

  if (!boxEl || !titleEl || !detailEl) return;
  if (checkBtn) checkBtn.textContent = t("watcherCheckNowBtn");

  const hLbl = document.getElementById("watcherHashLabel");
  if (hLbl) hLbl.textContent = currentLang === "en" ? "Last Tx Hash:" : "Hash Transaksi Terakhir:";

  const latestHashToShow = getResolvedTxHash() || getLatestUserSubmittedHash() || txHashState.raw;
  const hasLatestHash = Boolean(latestHashToShow);

  boxEl.classList.toggle("is-matched", Boolean(isMatched || hasLatestHash));

  const { isMainnet } = getActiveTxNetworkContext();
const netLabel = isMainnet
  ? "Mainnet Wallet"
  : "Testnet";

  if (hasLatestHash) {
    titleEl.textContent = currentLang === "en"
      ? `Last Transaction Hash • ${netLabel}`
      : `Hash Transaksi Terakhir • ${netLabel}`;
    detailEl.textContent = currentLang === "en"
      ? `Displaying your latest transaction hash (${netLabel}).`
      : `Menampilkan hash transaksi terakhir Anda (${netLabel}).`;
    if (senderRow) senderRow.classList.add("hidden-ui");
    if (hashRow && hashCode) {
      hashRow.classList.remove("hidden-ui");
      const actualInfo = txHashState.actualMecAmount
        ? ` • ${currentLang === "en" ? "Actual Sent" : "Terkirim Aktual"}: ${txHashState.actualMecAmount} ${getTokenSymbol()}`
        : "";
      hashCode.textContent = `${latestHashToShow}${actualInfo}`;
    }
  } else {
    titleEl.textContent = currentLang === "en"
      ? `Last Transaction Hash • ${netLabel}`
      : `Hash Transaksi Terakhir • ${netLabel}`;
    const activeWatchAddr = getMerchantAddressForContext(isMainnet);
    detailEl.textContent = currentLang === "en"
      ? `Monitoring ${netLabel} (${activeWatchAddr}). Paste or refresh to record Tx Hash.`
      : `Memantau ${netLabel} (${activeWatchAddr}). Tempel atau refresh untuk mencatat Tx Hash.`;
    if (senderRow) senderRow.classList.add("hidden-ui");
    if (hashRow) hashRow.classList.add("hidden-ui");
  }
}

function handleUnifiedTxHashInput(rawVal, sourceElId) {
  const clean = normalizeTxHashInput(rawVal);
  const { scope } = getActiveTxNetworkContext();

  ["manualTxHash", "jalur2TxHash"].forEach((id) => {
    if (id === sourceElId) return;
    const peer = document.getElementById(id);
    if (peer && peer.value.trim() !== clean) {
      peer.value = clean;
      peer.dataset.autoDetected = "0";
    }
  });

  if (sourceElId) {
    const srcEl = document.getElementById(sourceElId);
    if (srcEl) srcEl.dataset.autoDetected = "0";
  }

  if (!clean) {
    resetUnifiedTxState(false);
    renderWatcherState(false);
    return;
  }

  const isSim = isValidSimulatedTestnetHash(clean);
  setUnifiedTxState({
    network: scope,
    raw: clean,
    hex64: extractHex64Hash(clean),
    isSimulated: isSim,
    source: isSim ? "sim" : "manual"
  });

  renderWatcherState(true);
  syncActualSentMecFromInput(clean);
}

function handleManualTxHashInput(inputEl) {
  if (!inputEl) return;
  if (isStablecoinMode && selectedStablecoinDirection === "buy" && selectedBuyPaymentRoute === "BINANCE_UID") {
    inputEl.dataset.autoDetected = "0";
    return;
  }
  handleUnifiedTxHashInput(inputEl.value, "manualTxHash");
}

function syncTxHashFromMepass(val) {
  handleUnifiedTxHashInput(val, "manualTxHash");
}

function syncTxHashFromJalur2(val) {
  handleUnifiedTxHashInput(val, "jalur2TxHash");
}

function pasteJalur2TxHash() {
  const inputEl = document.getElementById("jalur2TxHash");
  if (!inputEl) return;

  if (document.activeElement && typeof document.activeElement.blur === "function") {
    document.activeElement.blur();
  }
  if (typeof inputEl.blur === "function") {
    inputEl.blur();
  }

  showElsAlert(
    t("pasteJalur2Title"),
    t("pasteJalur2Body"),
    {
      type: "info",
      okLabel: t("modalContinueBtn"),
      onOk: () => {
        if (inputEl) {
          inputEl.focus({ preventScroll: true });
        }
      }
    }
  );
}

function generateTestnetDemoHash() {
  const hexChars = "0123456789ABCDEF";
  let hashBody = "";
  for (let i = 0; i < 64; i++) {
    hashBody += hexChars[Math.floor(Math.random() * hexChars.length)];
  }
  const demoHash = "TESTNET_TX_" + hashBody;
  const { scope } = getActiveTxNetworkContext();

  setUnifiedTxState({
    network: scope,
    raw: demoHash,
    hex64: "",
    isSimulated: true,
    source: "sim",
    actualMecAmount: ""
  });
  syncTxStateToInputs(demoHash, false);
  renderWatcherState(true);

  showElsAlert(
    t("simHashTitle"),
    `${escapeHtml(t("simHashBodyPrefix"))} <code>${escapeHtml(demoHash)}</code> ${escapeHtml(t("simHashBodyMiddle"))} <strong>${escapeHtml(LOCKED_CHAIN_ID)}</strong>${escapeHtml(t("simHashBodySuffix"))}`,
    { type: "info", okLabel: t("modalReadyBtn") }
  );
}

// Clipboard copy helpers
function fallbackCopyText(text) {
  try {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.setAttribute("readonly", "");
    ta.style.position = "fixed";
    ta.style.top = "-9999px";
    ta.style.left = "-9999px";
    document.body.appendChild(ta);
    ta.focus();
    ta.select();
    const ok = document.execCommand("copy");
    document.body.removeChild(ta);
    return ok;
  } catch (e) {
    return false;
  }
}

async function copyTextSafe(text) {
  const cleanText = String(text || "");
  if (!cleanText) return false;
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(cleanText);
      return true;
    }
  } catch (e) {}
  return fallbackCopyText(cleanText);
}

async function copyMerchantAddress() {
  const addr = String(document.getElementById("merchantAddrDisplay")?.textContent || getMerchantAddress()).trim();
  const btn = document.getElementById("copyAddrBtn");
  const ok = await copyTextSafe(addr);
  if (btn) {
    const prevText = t("copyBtn");
    btn.textContent = ok ? t("copiedBtn") : t("copyFailedBtn");
    setTimeout(() => { btn.textContent = prevText; }, 1800);
  }
}

async function copyDetectedSender() {
  if (!detectedSenderAddress) return;
  await copyTextSafe(detectedSenderAddress);
}

function pasteTxHash() {
  const inputEl = document.getElementById("manualTxHash");
  if (!inputEl) return;

  if (document.activeElement && typeof document.activeElement.blur === "function") {
    document.activeElement.blur();
  }
  if (typeof inputEl.blur === "function") {
    inputEl.blur();
  }

  showElsAlert(
    t("pasteHashTitle"),
    t("pasteHashBody"),
    {
      type: "info",
      okLabel: t("modalContinueBtn"),
      onOk: () => {
        if (inputEl) {
          inputEl.focus({ preventScroll: true });
        }
      }
    }
  );
}

async function copyTextValue(rawText, btnEl) {
  const cleanText = String(rawText || "").trim();
  if (!cleanText) return;
  const ok = await copyTextSafe(cleanText);
  if (btnEl) {
    const prevText = t("copyBtn");
    btnEl.textContent = ok ? t("copiedBtn") : t("copyFailedBtn");
    setTimeout(() => { btnEl.textContent = prevText; }, 1800);
  }
}

async function copyTokenValue(tokenText, btnEl) {
  if (!tokenText || tokenText === "-") return;
  const ok = await copyTextSafe(tokenText);
  if (btnEl) {
    const prevText = t("copyTokenBtn");
    btnEl.textContent = ok ? t("copiedBtn") : t("copyFailedBtn");
    setTimeout(() => { btnEl.textContent = prevText; }, 1800);
  }
}

/* Wallet provider discovery has been removed. */

async function refreshFullPage(btnEl) {
  const savedScrollY = window.scrollY;
  const keepMethod = activePaymentMethod;
  const keepJalur2Net = activeJalur2Network;
  const keepStablecoin = isStablecoinMode;

  if (btnEl) btnEl.disabled = true;

  try {
    syncMecPriceByUtc();
    await fetchLiveUsdToIdr(true);

    if (keepMethod === "mepass") {
      await scanIncomingMecNow(true);
    } else if (keepMethod === "web3") {
      setJalur2Network(keepJalur2Net);
      await scanIncomingMecNow(true);
    }

    if (currentOrderContext && currentOrderContext.orderId) {
      const remote = await fetchOrderStatusFromSheets(currentOrderContext.orderId);
      if (remote && remote.found) {
        const isDone = isCompletedOrderStatus(remote.status, remote.token);
        const tokenText = String(remote.token || "").trim();
        const patched = updateOrderInHistory(currentOrderContext.orderId, {
          orderStatus: isDone ? "SELESAI" : (remote.status || currentOrderContext.orderStatus),
          voucherToken: tokenText || currentOrderContext.voucherToken || "",
          syncText: isDone ? t("syncVerifiedSent") : (remote.status || t("syncVerified"))
        });
        if (patched) {
          currentOrderContext = { ...currentOrderContext, ...patched };
          showReceipt(currentOrderContext);
        }
      }
    }

    isStablecoinMode = keepStablecoin;
    updateSummary();
    renderOrderHistory();
  } finally {
    if (btnEl) btnEl.disabled = false;
    requestAnimationFrame(() => {
      try { window.scrollTo({ top: savedScrollY, behavior: "instant" }); } catch (e) { window.scrollTo(0, savedScrollY); }
    });
  }
}

// Product classification and summary calculation
function isEwalletProduct(productObj, productNameStr = "") {
  const idVal = String(productObj?.id || "").toLowerCase();
  const nameVal = String(productNameStr || productObj?.name || "").toLowerCase();
  if (/\b(pulsa|paket\s*data|kuota|data|pln|token\s*listrik|listrik|ppob)\b/.test(idVal + " " + nameVal)) {
    return false;
  }
  return /\b(e-?wallet|dompet\s*digital|dana|gopay|ovo|linkaja|shopeepay|topup\s*dana|topup\s*gopay|topup\s*ovo|topup\s*shopeepay)\b/.test(idVal + " " + nameVal);
}

function getDynamicCategoryLabels(productObj = null, productNameStr = "") {
  if (isStablecoinMode) {
    return {
      selectedLabel: t("lblSelectedAsset"),
      receivedLabel: t("lblSumNetStablecoin"),
      receivedHero: currentLang === "en" ? "Net received without deductions" : "Terima bersih tanpa potongan"
    };
  }
  if (isEwalletProduct(productObj, productNameStr)) {
    return {
      selectedLabel: t("lblSelectedEwallet"),
      receivedLabel: t("lblReceivedEwallet"),
      receivedHero: currentLang === "en" ? "Received e-wallet" : "E-wallet diterima"
    };
  }
  return {
    selectedLabel: t("lblSelectedItem"),
    receivedLabel: t("lblReceivedItem"),
    receivedHero: currentLang === "en" ? "Received item" : "Item diterima"
  };
}

function updateSummary() {
  syncDefaultProductLanguage();
  enforceLockedInputs();

  const sym = getTokenSymbol();
  const bufferRate = getBufferRate();
  const mecUsd = getMecUsdPrice();
  lastRenderedMecUsd = mecUsd;
  const { rate: usdIdr, source } = getActiveUsdIdr();
  const mecIdrRate = mecUsd * usdIdr;
  const locale = getDateLocale();
  const formattedToday = new Date().toLocaleDateString(locale, {
    day: "2-digit",
    month: "short",
    year: "numeric"
  });

  const safeSetText = (id, text) => {
    const el = document.getElementById(id);
    if (el) el.textContent = text;
  };
  const safeSetVal = (id, val) => {
    const el = document.getElementById(id);
    if (el) el.value = val;
  };

  safeSetText("rateSourceBadge", `${t("rateBadgePrefix")}: ${source}`);
  safeSetText("sumMecDate", formattedToday);
  safeSetText("mecDailyDateLabel", formattedToday);
  safeSetVal("mecDailyIdrValue", formatIdr(mecIdrRate));
  safeSetText("sumMecUsd", `USD ${mecUsd.toFixed(2)}`);
  const desktopRateEl = document.getElementById("sumUsdIdrDesktop");
  const mobileRateEl = document.getElementById("sumUsdIdrMobile");
  const rateDisplayText = `${formatIdr(usdIdr)} · Auto Multi-API`;
  if (desktopRateEl) desktopRateEl.textContent = rateDisplayText;
  if (mobileRateEl) mobileRateEl.textContent = rateDisplayText;
  safeSetText("sumMecIdr", `≈ ${formatIdr(mecIdrRate)} / ${sym}`);
  const mobilePriceHeading = document.getElementById("mobileMecPriceHeading");
  const mobilePriceUsd = document.getElementById("mobileMecPriceUsd");
  const mobilePriceIdr = document.getElementById("mobileMecPriceIdr");
  const mobilePriceNote = document.getElementById("mobileMecPriceNote");
  if (mobilePriceHeading) {
    mobilePriceHeading.textContent = currentLang === "en" ? "MEC Reference Price" : "Harga Acuan MEC";
  }
  if (mobilePriceUsd) mobilePriceUsd.textContent = `USD ${mecUsd.toFixed(2)} / MEC`;
  if (mobilePriceIdr) mobilePriceIdr.textContent = `${formatIdr(mecIdrRate)} / MEC`;
  if (mobilePriceNote) {
    mobilePriceNote.textContent = currentLang === "en"
      ? "USD uses the current ElsGlobal MEC reference price; IDR is calculated from the current USD–IDR rate."
      : "USD mengikuti harga acuan MEC ElsGlobal; nilai rupiah dihitung dari kurs USD–IDR terkini.";
  }

  const toggleRow = (id, show) => {
    const el = document.getElementById(id);
    if (el) el.classList.toggle("hidden-ui", !show);
  };

  const dynCat = getDynamicCategoryLabels(isStablecoinMode ? null : selectedProduct);
  const isDefaultSampleItem = !isStablecoinMode && isDefaultDemoProductName(selectedProduct?.name);
  const summaryBoxEl = document.getElementById("checkoutSummary");
  if (summaryBoxEl) summaryBoxEl.classList.toggle("hidden-ui", isDefaultSampleItem);
  const heroCardEl = document.getElementById("summaryHeroCard");
  if (heroCardEl) heroCardEl.classList.toggle("hidden-ui", isDefaultSampleItem);
  const itemSelectedLabel = isDefaultSampleItem
    ? t("lblSelectedItem")
    : dynCat.selectedLabel;
  const itemReceivedLabel = isDefaultSampleItem
    ? t("lblReceivedItem")
    : dynCat.receivedLabel;
  const itemReceivedHero = isDefaultSampleItem
    ? (currentLang === "en" ? "Received item" : "Item diterima")
    : dynCat.receivedHero;
  safeSetText("flowStep3Text", itemReceivedHero);
  safeSetText("heroReceivedLabel", itemReceivedHero);
  safeSetText("lblSumProduct", itemSelectedLabel);

  let finalMecToSend = "0";

  if (isStablecoinMode) {
    const isBuy = selectedStablecoinDirection === "buy";
    const netName = enforceActiveSwapNetwork();
    const mecInputEl = document.getElementById("swapMecAmountInput");
    const rawMecVal = mecInputEl ? Number(mecInputEl.value) : 0.1;
    const buyInputEl = document.getElementById("buyUsdtAmountInput");
    // Saat Beli MEC, input ini berisi target MEC yang ingin diterima pengguna (bukan nominal USDT).
    const rawBuyMecVal = buyInputEl ? Number(buyInputEl.value) : 1;
    if (!isBuy) syncMecPresetButtons(rawMecVal);
    updateStablecoinDestHint();

    const sellCalc = calculateStablecoinPayout(rawMecVal, mecUsd, FIXED_STABLECOIN_MARGIN_RATE);
    const buyMecTarget = Math.max(0, Number(rawBuyMecVal) || 0);
    const buyBep20Quote = calculateBuyMecBep20Quote(rawBuyMecVal, mecUsd);
    syncAutomaticStablecoinRoutes(buyBep20Quote, sellCalc.netStablecoin);
    const buyGross = selectedBuyPaymentRoute === "BINANCE_UID"
      ? (mecUsd > 0 ? buyMecTarget * mecUsd / (1 - FIXED_STABLECOIN_MARGIN_RATE) : 0)
      : buyBep20Quote;
    const receiveAmount = isBuy ? buyMecTarget.toFixed(4) : sellCalc.netStablecoin;
    const payAmount = isBuy ? buyGross.toFixed(4) : sellCalc.mecQty;
    const receiveAsset = isBuy ? "MEC" : selectedStablecoinAsset;
    updateStablecoinDestHint();
    if (isStablecoinMode) updateManualExchangeUi();

    toggleRow("rowSumPriceIdr", false);
    toggleRow("rowSumUsdIdr", false);
    toggleRow("rowSumMecIdr", false);
    toggleRow("rowSumSwapNetwork", true);
    toggleRow("rowSumToken", true);
    toggleRow("rowSumNetworkFee", false);
    toggleRow("rowSumTotalMec", false);
    toggleRow("rowSumNetStablecoin", true);

    safeSetText("lblSumProduct", currentLang === "en" ? "Transaction:" : "Transaksi:");
    safeSetText("lblSumSwapNetwork", currentLang === "en" ? "Sender network:\nRecipient network:" : "Jaringan pengirim:\nJaringan penerima:");
    safeSetText("sumProduct", isBuy
      ? (currentLang === "en" ? `Buy ${buyMecTarget.toFixed(4)} MEC` : `Beli ${buyMecTarget.toFixed(4)} MEC`)
      : (currentLang === "en" ? `Sell ${sellCalc.swapMecQty} MEC` : `Jual ${sellCalc.swapMecQty} MEC`));
    safeSetText("flowStep2Text", isBuy ? (currentLang === "en" ? `Send ${selectedStablecoinAsset}` : `Kirim ${selectedStablecoinAsset}`) : (currentLang === "en" ? "Send MEC" : "Kirim MEC"));
    safeSetText("flowStep3Text", isBuy ? (currentLang === "en" ? "Receive MEC" : "Terima MEC") : (currentLang === "en" ? `Receive ${selectedStablecoinAsset}` : `Terima ${selectedStablecoinAsset}`));
    safeSetText("heroReceivedLabel", isBuy ? (currentLang === "en" ? "MEC received" : "MEC diterima") : (currentLang === "en" ? `${selectedStablecoinAsset} received` : `${selectedStablecoinAsset} diterima`));
    safeSetText("sumSwapNetwork", isBuy
      ? `BEP-20 (BSC)\nME Network`
      : `ME Network\nBEP-20 (BSC)`);
    const networkLabelEl = document.getElementById("lblSumSwapNetwork");
    if (networkLabelEl) networkLabelEl.style.whiteSpace = "pre-line";
    const networkSummaryEl = document.getElementById("sumSwapNetwork");
    if (networkSummaryEl) {
      networkSummaryEl.style.whiteSpace = "pre-line";
      networkSummaryEl.style.display = "block";
    }
    safeSetText("lblSumToken", isBuy
      ? (currentLang === "en" ? `${selectedStablecoinAsset} to send:` : `${selectedStablecoinAsset} yang dikirim:`)
      : (currentLang === "en" ? "MEC to send:" : "MEC yang dikirim:"));
    safeSetText("sumToken", isBuy ? `${buyGross.toFixed(4)} ${selectedStablecoinAsset}` : `${sellCalc.mecQty} ${sym}`);
    safeSetText("sumNetworkFee", `${sellCalc.networkFeeMec} ${sym}`);
    safeSetText("sumTotalMec", `${sellCalc.mecQty} ${sym}`);
    safeSetText("lblSumNetStablecoin", isBuy
      ? (currentLang === "en" ? "MEC received:" : "MEC diterima:")
      : (currentLang === "en" ? "Asset received:" : "Aset diterima:"));
    safeSetText("sumNetStablecoin", `${receiveAmount} ${receiveAsset}`);

    const destAddrVal = (document.getElementById("stablecoinDestAddress")?.value || "").trim();
    safeSetText("heroTargetValue", destAddrVal ? shortenMiddle(destAddrVal, 10, 6) : "-");
    safeSetText("heroReceivedValue", `${receiveAmount} ${receiveAsset}`);
    safeSetText("heroSendValue", isBuy ? `${payAmount} ${selectedStablecoinAsset}` : `${payAmount} ${sym}`);

    const previewEl = document.getElementById("swapNetReceivePreview");
    if (previewEl) previewEl.textContent = `${t("swapReceivePrefix")}: ${receiveAmount} ${receiveAsset}`;
    finalMecToSend = isBuy ? "0" : sellCalc.mecQty;
  }else {
    toggleRow("rowSumSwapNetwork", false);
    toggleRow("rowSumPriceIdr", true);
    toggleRow("rowSumUsdIdr", true);
    toggleRow("rowSumMecIdr", true);
    toggleRow("rowSumToken", true);
    toggleRow("rowSumNetworkFee", false);
    toggleRow("rowSumTotalMec", false);
    toggleRow("rowSumNetStablecoin", false);

    const calc = calculateMecFromIdr(selectedProduct.baseIdr, mecIdrRate, bufferRate);
    safeSetText("sumProduct", selectedProduct.name);
    safeSetText("sumDisplayPriceIdr", formatIdr(calc.displayPriceIdr));
    safeSetText("sumToken", `${calc.mecAmount} ${sym}`);

    const rawTarget = (document.getElementById("customerId")?.value || "").trim();
    safeSetText("heroTargetValue", rawTarget ? shortenMiddle(rawTarget, 12, 6) : "-");
    safeSetText("heroReceivedValue", selectedProduct.name);
    safeSetText("heroSendValue", `${calc.mecAmount} ${sym}`);

    finalMecToSend = calc.mecAmount;
  }

  currentExpectedMecAmount = Number(finalMecToSend) || 0;
  safeSetText(
    "qrAmountLabel",
    isDefaultSampleItem
      ? (currentLang === "en" ? "the exact amount" : "sesuai nominal")
      : (isStablecoinMode && selectedStablecoinDirection === "buy"
          ? `${(selectedBuyPaymentRoute === "BINANCE_UID"
              ? (mecUsd > 0 ? (Number(document.getElementById("buyUsdtAmountInput")?.value) || 0) * mecUsd / (1 - FIXED_STABLECOIN_MARGIN_RATE) : 0)
              : calculateBuyMecBep20Quote(document.getElementById("buyUsdtAmountInput")?.value || 0, mecUsd)).toFixed(4)} ${selectedStablecoinAsset}`
          : `${finalMecToSend} ${sym}`)
  );

  // Exchange manual menampilkan alamat pembayaran sesuai arah transaksi.
  const isBuyStablecoin = isStablecoinMode && selectedStablecoinDirection === "buy";
  const buyUsesBinanceUid = isBuyStablecoin && selectedBuyPaymentRoute === "BINANCE_UID";
  const addr = isStablecoinMode
    ? (isBuyStablecoin ? (buyUsesBinanceUid ? ELSGLOBAL_BINANCE_UID : ELSGLOBAL_USDT_BEP20_ADDRESS) : LOCKED_MERCHANT_ADDRESS)
    : getMerchantAddress();
  safeSetText("merchantAddrDisplay", addr);
  const qrBox = document.querySelector("#merchantQrImg")?.closest(".qr-box");
  if (qrBox) qrBox.classList.toggle("hidden-ui", buyUsesBinanceUid);
  updateMerchantQrImage(buyUsesBinanceUid ? "" : addr);
  renderWatcherState(Boolean(detectedIncomingTxHash || detectedSenderAddress || isIncomingTxLocked || txHashState.raw));
}

function updateMerchantQrImage(address) {
  const qrImg = document.getElementById("merchantQrImg");
  if (!qrImg) return;
  const cleanAddr = encodeURIComponent(String(address || "").trim());
  const targetSrc = `https://api.qrserver.com/v1/create-qr-code/?size=220x220&margin=1&ecc=M&data=${cleanAddr}`;
  if (qrImg.dataset.currentSrc !== targetSrc) {
    qrImg.dataset.currentSrc = targetSrc;
    qrImg.src = targetSrc;
  }
  qrImg.onerror = function() {
    this.onerror = null;
    this.src = `https://quickchart.io/qr?text=${cleanAddr}&size=220&margin=1`;
  };
}

// Exchange rate multi-API fetcher with daily cache and fallback
function formatSyncStatusText(rate, source, updatedAtMs) {
  const timeStr = updatedAtMs
    ? new Date(updatedAtMs).toLocaleTimeString(getDateLocale(), {
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit"
      })
    : "--:--:--";
  return `${t("rateSyncAutoPrefix")} • ${source}: ${formatIdr(rate)} • ${timeStr}`;
}

function setUsdIdrState(rate, sourceLabel, updatedAtMs = Date.now(), persistCache = false) {
  const numericRate = Number(rate);
  if (!Number.isFinite(numericRate) || numericRate < 10000 || numericRate > 25000) {
    return false;
  }
  liveUsdIdr = Math.round(numericRate);
  usdIdrSourceLabel = sourceLabel;
  usdIdrLastUpdatedAt = updatedAtMs;
  usdIdrDateKey = getLocalDateKey(new Date(updatedAtMs));

  const syncEl = document.getElementById("rateLastSyncText");
  if (syncEl) {
    syncEl.textContent = formatSyncStatusText(liveUsdIdr, sourceLabel, updatedAtMs);
  }

  if (persistCache) {
    safeStorageSet(window.localStorage, CACHE_KEY, JSON.stringify({
      rate: liveUsdIdr,
      source: sourceLabel,
      updatedAt: updatedAtMs,
      dateKey: usdIdrDateKey
    }));
  }

  updateSummary();
  return true;
}

function loadCachedUsdIdr() {
  try {
    const raw = safeStorageGet(window.localStorage, CACHE_KEY);
    if (!raw) return false;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed.rate !== "number" || !parsed.updatedAt) return false;
    const age = Date.now() - Number(parsed.updatedAt);
    const todayKey = getLocalDateKey();
    const isSameDay = parsed.dateKey === todayKey;

    if (isSameDay && age >= 0 && age < CACHE_TTL_MS) {
      return setUsdIdrState(parsed.rate, parsed.source || t("sourceLive"), Number(parsed.updatedAt), false);
    }
  } catch (e) {}
  return false;
}

async function fetchWithTimeout(url, timeoutMs = 4500) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { signal: controller.signal, cache: "no-store" });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

const USD_IDR_SHARED_API_URL = "https://elsglobal-usd-idr-rate.ekaslhantue.workers.dev/v1/public/usd-idr";

async function fetchLiveUsdToIdr(forceRefresh = false) {
  if (isFetchingUsdIdr) return;
  isFetchingUsdIdr = true;
  const syncEl = document.getElementById("rateLastSyncText");
  if (syncEl && !liveUsdIdr) syncEl.textContent = t("rateSyncChecking");

  try {
    const response = await fetchWithTimeout(USD_IDR_SHARED_API_URL, 8000);
    const rate = Number(response?.rate);
    const updatedAt = Number(response?.updatedAt);
    if (!response?.ok || !Number.isFinite(rate) || rate < 10000 || rate > 25000 ||
        !Number.isFinite(updatedAt) || updatedAt <= 0) {
      throw new Error("shared_usd_idr_rate_invalid");
    }
    const source = response.stale
      ? `${response.source || "Kurs pusat"} (${currentLang === "en" ? "shared stale cache" : "cache pusat lama"})`
      : `${response.source || "Kurs pusat"} (${currentLang === "en" ? "shared live rate" : "kurs pusat"})`;
    setUsdIdrState(rate, source, updatedAt, true);
  } catch (error) {
    // A fixed fallback is identical on every device; never fall back to a device-specific quote.
    setUsdIdrState(FALLBACK_USD_IDR,
      currentLang === "en" ? "Shared rate unavailable — common fallback" : "Kurs pusat belum tersedia — nilai cadangan seragam",
      Date.now(), false);
  } finally {
    isFetchingUsdIdr = false;
  }
}

function shortenMiddle(str, startChars = 12, endChars = 8) {
  const clean = String(str || "").trim();
  if (!clean || clean.length <= startChars + endChars + 3) return clean;
  return `${clean.slice(0, startChars)}...${clean.slice(-endChars)}`;
}

// Order history and receipt rendering
function isCompletedOrderStatus(statusVal, tokenVal) {
  const s = String(statusVal || "").trim().toUpperCase();
  const tok = String(tokenVal || "").trim();
  if (tok && tok !== "-" && tok.toUpperCase() !== "MENUNGGU" && tok.toUpperCase() !== "PENDING") {
    return true;
  }
  return ["SELESAI", "COMPLETED", "SUCCESS", "BERHASIL", "DONE"].includes(s);
}

function saveOrderToHistory(orderObj) {
  try {
    const existing = getOrderHistoryList();
    const filtered = existing.filter(item => item.orderId !== orderObj.orderId);
    const updated = [orderObj, ...filtered].slice(0, 15);
    safeStorageSet(window.localStorage, HISTORY_KEY, JSON.stringify(updated));
    renderOrderHistory();
    updateSavedTargetCaption();
  } catch (e) {}
}

function updateOrderInHistory(orderId, patchObj) {
  try {
    const existing = getOrderHistoryList();
    let updatedItem = null;
    const updatedList = existing.map(item => {
      if (item.orderId === orderId) {
        updatedItem = { ...item, ...patchObj };
        return updatedItem;
      }
      return item;
    });
    safeStorageSet(window.localStorage, HISTORY_KEY, JSON.stringify(updatedList));
    renderOrderHistory();
    updateSavedTargetCaption();
    return updatedItem;
  } catch (e) {
    return null;
  }
}

function clearOrderHistory() {
  safeStorageRemove(window.localStorage, HISTORY_KEY);
  renderOrderHistory();
  updateSavedTargetCaption();
}

function renderOrderHistory() {
  const listEl = document.getElementById("historyList");
  if (!listEl) return;
  const list = getOrderHistoryList();
  if (!list.length) {
    listEl.innerHTML = `<div id="historyEmptyText" class="note" style="margin-top: 0;">${escapeHtml(t("historyEmpty"))}</div>`;
    return;
  }

  listEl.innerHTML = list.map((item) => {
    const isDone = isCompletedOrderStatus(item.orderStatus, item.voucherToken);
    const badgeText = isDone ? t("statusDone") : (item.orderStatus || t("statusPending"));
    const badgeColor = isDone ? "#6ee7b7" : "#fcd34d";
    const tokenLine = item.voucherToken
      ? `<div class="history-token-preview">${escapeHtml(t("receiptTokenLabel"))} <strong>${escapeHtml(item.voucherToken)}</strong></div>`
      : `<div class="history-token-preview" style="color:#fcd34d;">${escapeHtml(t("receiptTokenLabel"))} ${escapeHtml(t("statusProcessingShort"))}</div>`;
    const syncShort = item.syncText || (item.sentToSheets ? t("syncQueue") : t("syncLocal"));

    return `
      <div class="history-item">
        <div><strong>${escapeHtml(item.orderId)}</strong> • ${escapeHtml(item.productName)} (${escapeHtml(item.tokenAmount)} ${escapeHtml(item.symbol)})</div>
        <div>${escapeHtml(t("receiptTarget"))} ${escapeHtml(item.customerId)} • ${escapeHtml(t("historyStatusLabel"))}: <strong style="color:${badgeColor};">${escapeHtml(badgeText)}</strong> • ${escapeHtml(syncShort)}</div>
        ${tokenLine}
        <div class="history-foot">
          <span style="color:var(--muted);font-size:10.5px;">${escapeHtml(item.timeLabel || "")}</span>
          <button type="button" class="btn-history-view" onclick="openHistoryOrder('${escapeHtml(item.orderId)}')">${escapeHtml(t("historyViewReceipt"))} ${escapeHtml(t("historyViewToken"))}</button>
        </div>
      </div>
    `;
  }).join("");
}

function openHistoryOrder(orderId) {
  const list = getOrderHistoryList();
  const found = list.find(item => item.orderId === orderId);
  if (!found) return;
  currentOrderContext = found;
  showReceipt(found);
  if (!isCompletedOrderStatus(found.orderStatus, found.voucherToken)) {
    startOrderStatusPolling(found.orderId);
  }
  const box = document.getElementById("receiptBox");
  if (box) box.scrollIntoView({ behavior: "smooth", block: "nearest" });
}

function stopOrderStatusPolling() {
  if (statusPollTimer) {
    clearInterval(statusPollTimer);
    statusPollTimer = null;
  }
  statusPollCheck = null;
}

async function fetchOrderStatusFromSheets(orderId) {
  if (!isSheetsConfigured() || !orderId) return null;
  const endpoint = `${GOOGLE_SHEETS_WEBHOOK_URL}?orderId=${encodeURIComponent(orderId)}&_t=${Date.now()}`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);
  try {
    const res = await fetch(endpoint, { signal: controller.signal, cache: "no-store" });
    if (!res.ok) return null;
    const data = await res.json();
    if (!data) return null;

    const row = Array.isArray(data.orders)
      ? data.orders.find(r => String(r.orderId || r.Order_ID || "").trim() === orderId)
      : (data.order || data);

    if (!row) return null;
    const statusVal = String(row.orderStatus || row.status || row.Status || "").trim();
    const tokenVal = String(
      row.voucherToken || row.token || row.sn || row.Token || row.SN || row.Kode_Token || ""
    ).trim();

    return {
      found: Boolean(statusVal || tokenVal || row.orderId),
      status: statusVal,
      token: tokenVal
    };
  } catch (e) {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

function startOrderStatusPolling(orderId) {
  stopOrderStatusPolling();
  if (!isSheetsConfigured() || !orderId) return;

  let requestInFlight = false;
  const checkOnce = async () => {
    if (requestInFlight || document.visibilityState !== "visible") return;
    requestInFlight = true;
    try {
      const result = await fetchOrderStatusFromSheets(orderId);
      if (!result || !result.found) return;

      const isDone = isCompletedOrderStatus(result.status, result.token);
      const cleanToken = result.token || (isDone ? t("receiptTokenFallback") : "");
      const updatedItem = updateOrderInHistory(orderId, {
        orderStatus: isDone ? "SELESAI" : (result.status || "MENUNGGU_VERIFIKASI"),
        voucherToken: cleanToken,
        syncText: isDone ? t("syncVerifiedSent") : t("syncQueue")
      });

      if (currentOrderContext && currentOrderContext.orderId === orderId) {
        currentOrderContext = {
          ...currentOrderContext,
          ...(updatedItem || {}),
          orderStatus: isDone ? "SELESAI" : (result.status || currentOrderContext.orderStatus),
          voucherToken: cleanToken || currentOrderContext.voucherToken,
          syncText: isDone ? t("syncVerifiedSent") : t("syncQueue")
        };
        showReceipt(currentOrderContext);
      }

      if (isDone) stopOrderStatusPolling();
    } finally {
      requestInFlight = false;
    }
  };

  statusPollCheck = checkOnce;
  // Keep checking while the customer page is open; pause in background tabs.
  // The admin may complete an order later than the previous five-minute window.
  setTimeout(checkOnce, 1500);
  statusPollTimer = setInterval(checkOnce, 10000);
}
async function lookupOrderById() {
  const inputEl = document.getElementById("lookupOrderInput");
  const msgEl = document.getElementById("lookupStatusMsg");
  const orderId = (inputEl?.value || "").trim().toUpperCase();
  if (!orderId) {
    if (msgEl) msgEl.textContent = t("lookupNeedId");
    return;
  }

  const localList = getOrderHistoryList();
  const localMatch = localList.find(item => String(item.orderId || "").toUpperCase() === orderId);
  if (localMatch && isCompletedOrderStatus(localMatch.orderStatus, localMatch.voucherToken)) {
    currentOrderContext = localMatch;
    showReceipt(localMatch);
    if (msgEl) {
      msgEl.textContent = `${t("lookupFoundPrefix")} ${t("statusDone")} • ${t("lookupFoundToken")}: ${localMatch.voucherToken}`;
    }
    return;
  }

  if (!isSheetsConfigured()) {
    if (msgEl) msgEl.textContent = t("lookupNoWebhook");
    return;
  }

  if (msgEl) msgEl.textContent = `${t("lookupChecking")} ${orderId}...`;
  const remote = await fetchOrderStatusFromSheets(orderId);
  if (remote && remote.found && isCompletedOrderStatus(remote.status, remote.token)) {
    const recoveredOrder = {
      ...(localMatch || {
        orderId,
        customerId: "-",
        productName: t("defaultProductCategory"),
        displayPriceIdr: "-",
        tokenAmount: "-",
        symbol: getTokenSymbol(),
        merchantAddress: getMerchantAddress(),
        methodLabel: "ME Pass / Web3",
        txHash: "-",
        timeLabel: new Date().toLocaleTimeString(getDateLocale(), { hour: "2-digit", minute: "2-digit" })
      }),
      orderId,
      orderStatus: "SELESAI",
      voucherToken: remote.token || t("receiptTokenFallback"),
      syncText: t("syncVerifiedSent")
    };
    saveOrderToHistory(recoveredOrder);
    currentOrderContext = recoveredOrder;
    showReceipt(recoveredOrder);
    if (msgEl) {
      msgEl.textContent = `${t("lookupFoundPrefix")} ${t("statusDone")} • ${t("lookupFoundToken")}: ${recoveredOrder.voucherToken}`;
    }
  } else {
    if (msgEl) {
      msgEl.textContent = `${t("lookupNotFoundPrefix")} ${orderId} ${t("lookupNotFoundSuffix")}`;
    }
  }
}

// Flow stepper helper and receipt view builder
function syncFlowStepUi(activeStepNum) {
  const stepEls = [
    document.getElementById("flowStep1"),
    document.getElementById("flowStep2"),
    document.getElementById("flowStep3")
  ];
  stepEls.forEach((el, idx) => {
    const stepNo = idx + 1;
    if (!el) return;
    el.classList.toggle("is-active", stepNo === activeStepNum);
    el.classList.toggle("is-done", stepNo < activeStepNum);
  });
}

async function copyReceiptSummary(orderId) {
  const list = getOrderHistoryList();
  const item = (currentOrderContext && currentOrderContext.orderId === orderId)
    ? currentOrderContext
    : list.find((r) => r.orderId === orderId);
  if (!item) return;

  const lines = [
    `ElsGlobal × Meta Earth`,
    `${t("receiptOrderId")} ${item.orderId}`,
    `${t("receiptTarget")} ${item.customerId}`,
    `${t("receiptProduct")} ${item.productName}`,
    `${t("receiptAmount")} ${item.tokenAmount} ${item.symbol}`,
    `${t("receiptRefTx")} ${item.txHash || "-"}`,
    `${t("historyStatusLabel")} ${isCompletedOrderStatus(item.orderStatus, item.voucherToken) ? t("statusDone") : (item.orderStatus || t("statusPending"))}`
  ];
  if (item.voucherToken) {
    lines.push(`${t("receiptTokenLabel")} ${item.voucherToken}`);
  }
  const btn = document.getElementById("btnCopySummary");
  const ok = await copyTextSafe(lines.join("\n"));
  if (btn) {
    const prev = t("copySummaryBtn");
    btn.textContent = ok ? t("copiedBtn") : t("copyFailedBtn");
    setTimeout(() => { btn.textContent = prev; }, 1800);
  }
}

function showReceipt(data) {
  const box = document.getElementById("receiptBox");
  const isDone = isCompletedOrderStatus(data.orderStatus, data.voucherToken);
  const isSim = Boolean(data.isSimulated);

  const rawSync = String(data.syncText || "").trim();
  const displaySyncText =
    currentLang === "en" && rawSync === "Terverifikasi & Terkirim"
      ? t("syncVerifiedSent")
      : (rawSync || t("syncLocal"));

  const rawToken = String(data.voucherToken || "").trim();
  const displayTokenText =
    currentLang === "en" && (!rawToken || rawToken.toUpperCase() === "BERHASIL DIPROSES")
      ? t("receiptTokenFallback")
      : (rawToken || t("receiptTokenFallback"));

  box.className = isSim ? "receipt show sim-mode" : "receipt show";
  syncFlowStepUi(isDone ? 3 : 2);

  const statusHeading = isDone
    ? t("receiptCompletedTitle")
    : t("receiptPendingTitle");

  const statusBadgeColor = isDone ? "#6ee7b7" : "#fcd34d";
  const rawStatus = String(data.orderStatus || "").trim().toUpperCase();
  const isInsufficient = rawStatus === "JUMLAH_KURANG" || rawStatus === "KURANG_BAYAR";
  const displayStatusText = isDone
    ? t("statusDone")
    : (isInsufficient ? t("statusInsufficientAmount") : (data.orderStatus || t("statusPending")));

  const tokenBlockHtml = isDone
    ? `
      <div class="token-highlight">
        <div class="token-header">
          <strong>${escapeHtml(t("receiptTokenLabel"))}</strong>
          <button type="button" class="btn-copy" onclick="copyTokenValue('${escapeHtml(displayTokenText)}', this)">${escapeHtml(t("copyTokenBtn"))}</button>
        </div>
        <div style="font-size:14px;font-weight:800;letter-spacing:0.04em;color:#6ee7b7;word-break:break-all;">${escapeHtml(displayTokenText)}</div>
      </div>
    `
    : `
      <div class="token-highlight" style="background:rgba(245,158,11,0.12);border-color:rgba(245,158,11,0.45);color:#fde68a;">
        <strong>${escapeHtml(t("receiptTokenLabel"))}</strong> ${escapeHtml(t("statusProcessingShort"))}...<br/>
        <span style="font-size:11.5px;color:#cbd5e1;">${escapeHtml(t("receiptPendingNote"))}</span>
      </div>
    `;

  const senderRowHtml = data.senderAddress
    ? `<div><strong>${escapeHtml(t("receiptSender"))}</strong> <code>${escapeHtml(data.senderAddress)}</code></div>`
    : "";

  const actualSentRowHtml = data.actualSentMec
    ? `<div><strong>${currentLang === "en" ? "Actual MEC Sent (On-Chain):" : "MEC Benar-Benar Dikirim (On-Chain):"}</strong> <span style="color:#6ee7b7;font-weight:700;">${escapeHtml(data.actualSentMec)} ${escapeHtml(data.symbol)}</span></div>`
    : "";

  const explorerHref = extractHex64Hash(data.txHash)
    ? getMainnetExplorerTxUrl(data.txHash)
    : LOCKED_EXPLORER_URL;
  const explorerBtnHtml = data.flowMode !== "manual_exchange" && data.txHash && !String(data.txHash).startsWith("TESTNET_TX_")
    ? `<a href="${escapeHtml(explorerHref)}" target="_blank" rel="noopener noreferrer" class="btn-reset" style="display:inline-flex;align-items:center;justify-content:center;gap:6px;text-decoration:none;"><i class="fa-solid fa-arrow-up-right-from-square"></i> ${escapeHtml(t("receiptCheckExplorer"))}</a>`
    : "";

  box.innerHTML = `
    <div style="font-weight:700;margin-bottom:6px;color:${statusBadgeColor};">${escapeHtml(statusHeading)}</div>
    <div class="receipt-timeline" aria-label="Status pesanan">
      <div class="receipt-stage is-done"><i class="fa-solid fa-circle-check"></i><span>${escapeHtml(t("stageRecorded"))}</span></div>
      <div class="receipt-stage ${isDone ? "is-done" : "is-active"}"><i class="fa-solid ${isDone ? "fa-circle-check" : "fa-spinner fa-spin"}"></i><span>${escapeHtml(t("stageVerifying"))}</span></div>
      <div class="receipt-stage ${isDone ? "is-done" : ""}"><i class="fa-solid ${isDone ? "fa-circle-check" : "fa-clock"}"></i><span>${escapeHtml(t("stageCompleted"))}</span></div>
    </div>
    <div><strong>${escapeHtml(t("receiptOrderId"))}</strong> ${escapeHtml(data.orderId)}</div>
    <div><strong>${escapeHtml(t("historyStatusLabel"))}:</strong> <span style="color:${statusBadgeColor};font-weight:700;">${escapeHtml(displayStatusText)}</span> (${escapeHtml(displaySyncText)})</div>
    ${senderRowHtml}
    <div><strong>${escapeHtml(t("receiptMethod"))}</strong> ${escapeHtml(data.methodLabel)}</div>
    <div><strong>${escapeHtml(t("receiptTarget"))}</strong> ${escapeHtml(data.customerId)}</div>
    <div><strong>${escapeHtml(t("receiptProduct"))}</strong> ${escapeHtml(data.productName)}</div>
    <div><strong>${escapeHtml(t("receiptProductLabel"))}</strong> ${escapeHtml(data.displayPriceIdr)}</div>
    <div><strong>${escapeHtml(t("receiptAmount"))}</strong> ${escapeHtml(data.tokenAmount)} ${escapeHtml(data.symbol)}</div>
    ${actualSentRowHtml}
    <div><strong>${escapeHtml(t("receiptMerchant"))}</strong> ${escapeHtml(data.merchantAddress)}</div>
    <div><strong>${escapeHtml(t("receiptRefTx"))}</strong> ${escapeHtml(data.txHash || "-")}</div>
    ${tokenBlockHtml}
    <div class="receipt-actions-row">
      <button type="button" id="btnCopySummary" class="btn-copy" onclick="copyReceiptSummary('${escapeHtml(data.orderId)}')">${escapeHtml(t("copySummaryBtn"))}</button>
      ${explorerBtnHtml}
      <button type="button" class="btn-reset" onclick="resetOrderForm()">${escapeHtml(t("btnResetOrder"))}</button>
    </div>
  `;
}

function clearPPOBCheckoutSelection() {
  clearSavedSelection();
  selectedProduct = { id: "", name: "", baseIdr: 0 };
  resetCustomerInputState();

  const banner = document.getElementById("selectedFromCatalogBanner");
  if (banner) {
    banner.classList.remove("show");
    banner.innerHTML = "";
  }

  document.body.classList.remove("catalog-checkout-active");
  currentOrderContext = null;
  syncFlowStepUi(1);

  const receiptBox = document.getElementById("receiptBox");
  if (receiptBox) {
    receiptBox.className = "receipt";
    receiptBox.innerHTML = "";
  }

  setCheckoutPlacement(false);
  updateSummary();
}

function returnToPPOBMenu() {
  clearPPOBCheckoutSelection();
  document.body.dataset.appView = "services";
  setMobileNavActive(document.querySelector('.mobile-nav-item[data-nav="services"]'));
  window.scrollTo({ top: 0, behavior: "smooth" });
}

function resetOrderForm() {
  stopOrderStatusPolling();
  currentOrderContext = null;
  syncFlowStepUi(1);
  clearCatalogSelectionState();
  isStablecoinMode = false;
  const swapBox = document.getElementById("stablecoinSwapBox");
  if (swapBox) swapBox.classList.remove("show");
  setCheckoutPlacement(false);
  resetIncomingWatcherBaseline();
  const box = document.getElementById("receiptBox");
  if (box) {
    box.className = "receipt";
    box.innerHTML = "";
  }
  updateSummary();
  startIncomingMecWatcher();
}

// Webhook order submission
async function sendOrderToGoogleSheets(payload) {
  if (!isSheetsConfigured()) {
    return { sent: false, reason: t("syncLocal") };
  }

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    try {
      await fetch(GOOGLE_SHEETS_WEBHOOK_URL, {
        method: "POST",
        mode: "no-cors",
        headers: { "Content-Type": "text/plain;charset=utf-8" },
        body: JSON.stringify(payload),
        signal: controller.signal
      });
      return { sent: true, reason: t("syncQueue") };
    } finally {
      clearTimeout(timer);
    }
  } catch (err) {
    return { sent: false, reason: t("syncLocal") };
  }
}

async function verifyMecFaucetSwapOnTestnet(rawHash) {
  const clean = normalizeTxHashInput(rawHash);
  if (!clean) {
    return { ok: false, reason: t("missingHashTestnet") };
  }

  // Mendukung Tx Hash simulasi maupun Tx Hash 64-hex asli di Testnet
  if (isValidSimulatedTestnetHash(clean)) {
    return {
      ok: true,
      simulated: true,
      txHash: clean.toUpperCase(),
      sender: "",
      recipient: TESTNET_FAUCET_ADDRESS,
      actualMec: ""
    };
  }

  const hex64 = extractHex64Hash(clean);
  if (!hex64) {
    return { ok: false, reason: t("verifyErrFormat") };
  }

  const chainRes = await querySingleTxUnified(hex64, false);
  if (!chainRes || !chainRes.found) {
    return { ok: false, reason: t("verifyErrNotFound") };
  }
  if (!chainRes.success) {
    return { ok: false, reason: t("verifyErrChainError") };
  }

  const parsed = parseTransferFromTxPayload(
    chainRes.tx,
    chainRes.txResponse,
    [TESTNET_FAUCET_ADDRESS, getMerchantAddress()]
  );

  return {
    ok: true,
    simulated: false,
    txHash: hex64,
    explorerUrl: getMainnetExplorerTxUrl(hex64),
    sender: parsed?.sender || "",
    recipient: parsed?.recipient || TESTNET_FAUCET_ADDRESS,
    actualMec: parsed?.amountMec || ""
  };
}

// Main payment confirmation & submission workflow (Mainnet address/QR + Testnet flow)
async function processManualExchangeOrder() {
  if (selectedStablecoinDirection === "buy" && selectedBuyPaymentRoute !== "BINANCE_UID") {
    await processBackendBuyMecOrder();
    return;
  }

  const isBuy = selectedStablecoinDirection === "buy";
  const mecUsd = getMecUsdPrice();
  const rawMec = Number(document.getElementById("swapMecAmountInput")?.value || 0);
  const rawBuyMec = Number(document.getElementById("buyUsdtAmountInput")?.value || 0);
  const destAddress = String(document.getElementById("stablecoinDestAddress")?.value || "").trim();
  const senderNetwork = getMecSenderNetwork();
  const payoutMethod = !isBuy ? getSellPayoutMethod() : "ONCHAIN";
  const destNetwork = isBuy ? "ME Network (MEC)" : (payoutMethod === "BINANCE_UID" ? "Binance UID (Internal Transfer)" : enforceActiveSwapNetwork());
  const paymentNetwork = isBuy
    ? (selectedBuyPaymentRoute === "BINANCE_UID" ? "Binance UID (Internal Transfer)" : "BEP-20 (BSC)")
    : "ME Network (MEC)";
  const paymentAddress = isBuy
    ? (selectedBuyPaymentRoute === "BINANCE_UID" ? ELSGLOBAL_BINANCE_UID : ELSGLOBAL_USDT_BEP20_ADDRESS)
    : LOCKED_MERCHANT_ADDRESS;
  const payAmount = isBuy
    ? (selectedBuyPaymentRoute === "BINANCE_UID"
        ? (mecUsd > 0 ? rawBuyMec * mecUsd / (1 - FIXED_STABLECOIN_MARGIN_RATE) : 0)
        : calculateBuyMecBep20Quote(document.getElementById("buyUsdtAmountInput")?.value || 0, mecUsd))
    : rawMec * (1 + FIXED_STABLECOIN_MARGIN_RATE);
  const receiveAmount = isBuy ? rawBuyMec : (rawMec * mecUsd);
  const receiveAsset = isBuy ? "MEC" : selectedStablecoinAsset;
  const payAsset = isBuy ? selectedStablecoinAsset : "MEC";
  const txHash = isBuy && selectedBuyPaymentRoute === "BINANCE_UID"
    ? normalizeTxHashInput(document.getElementById("manualTxHash")?.value || "")
    : extractHex64Hash(getResolvedTxHash());
  const buyPaymentSenderAddress = String(document.getElementById("buyPaymentSenderAddress")?.value || "").trim();
  const senderAddress = isBuy
    ? buyPaymentSenderAddress
    : (canonicalHashForStorage(txHashState.raw) === canonicalHashForStorage(txHash)
        ? String(txHashState.sender || detectedSenderAddress || "").trim()
        : "");

  if (isBuy ? (!Number.isFinite(rawBuyMec) || rawBuyMec < 0.1) : (!Number.isFinite(rawMec) || rawMec < 0.1)) {
    showElsAlert(
      currentLang === "en" ? "Invalid exchange amount" : "Nominal exchange tidak valid",
      isBuy
        ? (currentLang === "en" ? "Enter at least 0.1 MEC." : "Masukkan minimal 0.1 MEC.")
        : t("swapMissingMecBody"),
      { type: "warning", okLabel: t("modalFixBtn") }
    );
    return;
  }
  if (!Number.isFinite(mecUsd) || mecUsd <= 0 || !Number.isFinite(receiveAmount) || receiveAmount <= 0) {
    showElsAlert(currentLang === "en" ? "Rate unavailable" : "Kurs belum tersedia", currentLang === "en" ? "Please try again when the MEC rate is available." : "Silakan coba kembali saat kurs MEC tersedia.", { type: "warning", okLabel: t("modalOkLabel") });
    return;
  }
  if (!destAddress || !isValidSwapDestinationAddress(destAddress, destNetwork)) {
    showElsAlert(
      payoutMethod === "BINANCE_UID"
        ? (currentLang === "en" ? "Invalid Binance UID" : "Binance UID tidak valid")
        : t("swapInvalidBep20AddrTitle"),
      payoutMethod === "BINANCE_UID"
        ? (currentLang === "en" ? "Enter the customer's numeric Binance UID (6–12 digits)." : "Masukkan Binance UID pelanggan berupa 6–12 angka.")
        : isBuy
          ? (currentLang === "en" ? "Enter a valid ME Network address beginning with me1." : "Masukkan alamat ME Network yang valid dan diawali me1.")
          : t("swapInvalidBep20AddrBody"),
      { type: "warning", okLabel: t("modalFixBtn") }
    );
    return;
  }
  if (isBuy && !isValidSwapDestinationAddress(
      buyPaymentSenderAddress,
      selectedBuyPaymentRoute === "BINANCE_UID" ? "Binance UID (Internal Transfer)" : "BEP-20 (BSC)"
  )) {
    showElsAlert(
      selectedBuyPaymentRoute === "BINANCE_UID"
        ? (currentLang === "en" ? "Binance sender UID required" : "Binance UID pengirim wajib diisi")
        : (currentLang === "en" ? "BSC sender address required" : "Alamat pengirim BSC wajib diisi"),
      selectedBuyPaymentRoute === "BINANCE_UID"
        ? (currentLang === "en" ? "Enter the numeric Binance UID used to send the internal transfer." : "Masukkan Binance UID yang digunakan untuk mengirim transfer internal.")
        : (currentLang === "en" ? "Enter the public BEP-20 address that will send the USDT/USDC payment." : "Masukkan alamat publik BEP-20 yang digunakan untuk mengirim pembayaran USDT/USDC."),
      { type: "warning", okLabel: t("modalFixBtn") }
    );
    document.getElementById("buyPaymentSenderAddress")?.focus({ preventScroll: true });
    return;
  }
  const validPaymentReference = isBuy && selectedBuyPaymentRoute === "BINANCE_UID"
    ? /^[A-Za-z0-9_-]{6,100}$/.test(txHash)
    : Boolean(txHash);
  if (!validPaymentReference) {
    showElsAlert(
      currentLang === "en" ? "Payment reference required" : "Bukti pembayaran wajib diisi",
      isBuy && selectedBuyPaymentRoute === "BINANCE_UID"
        ? (currentLang === "en" ? "Enter the Binance internal transfer reference or transaction ID." : "Masukkan nomor referensi atau ID transaksi transfer internal Binance.")
        : (currentLang === "en" ? `Paste the ${payAsset} transaction hash on ${paymentNetwork}.` : `Tempel Tx Hash pembayaran ${payAsset} pada jaringan ${paymentNetwork}.`),
      { type: "warning", okLabel: t("modalFillHashBtn") }
    );
    document.getElementById("manualTxHash")?.focus({ preventScroll: true });
    return;
  }

  const duplicate = getOrderHistoryList().some(item =>
    item && canonicalHashForStorage(item.txHash) === txHash
  );
  if (duplicate) {
    showElsAlert(
      currentLang === "en" ? "Transaction hash already used" : "Tx Hash sudah pernah digunakan",
      currentLang === "en" ? "This hash is already linked to an exchange order." : "Tx Hash ini sudah tercatat pada pesanan exchange lain.",
      { type: "warning", okLabel: t("modalFixBtn") }
    );
    return;
  }

  const payBtn = document.getElementById("payBtn");
  if (payBtn) {
    payBtn.disabled = true;
    payBtn.textContent = currentLang === "en" ? "Recording order..." : "Mencatat pesanan...";
  }
  try {
    const orderId = generateUniqueOrderId();
    const payAmountText = payAmount.toFixed(4);
    const receiveAmountText = receiveAmount.toFixed(4);
    const directionLabel = isBuy ? "BUY_MEC" : "SELL_MEC";
    const productName = isBuy
      ? `Beli ${rawBuyMec.toFixed(4)} MEC dengan ${payAmountText} ${selectedStablecoinAsset} (${selectedBuyPaymentRoute === "BINANCE_UID" ? "Binance UID" : "BEP-20"})`
      : `Jual ${rawMec.toFixed(4)} MEC → ${receiveAmountText} ${selectedStablecoinAsset} (${destNetwork})`;
    const methodLabel = `${payAsset} / ${paymentNetwork}`;
    const payload = {
      orderId,
      timestamp: new Date().toISOString(),
      customerId: destAddress,
      productId: `manual-exchange-${directionLabel.toLowerCase()}`,
      productName,
      displayPriceIdr: `${receiveAmountText} ${receiveAsset}`,
      mecUsdPrice: mecUsd,
      payAsset,
      payNetwork: paymentNetwork,
      payAmount: payAmountText,
      paymentAddress,
      receiveAsset,
      receiveNetwork: destNetwork,
      receiveAmount: receiveAmountText,
      destinationWallet: destAddress,
      payoutMethod: payoutMethod,
      payoutMode: payoutMethod === "BINANCE_UID" ? "MANUAL_BINANCE_INTERNAL_TRANSFER" : "ONCHAIN_WALLET",
      senderAddress,
      senderNetwork,
      feeRatePercent: isBuy
        ? (selectedBuyPaymentRoute === "BINANCE_UID" ? "4%" : "0%")
        : "4%",
      feeAsset: isBuy ? selectedStablecoinAsset : "MEC",
      feeAmount: isBuy
        ? (selectedBuyPaymentRoute === "BINANCE_UID" ? (payAmount * FIXED_STABLECOIN_MARGIN_RATE).toFixed(4) : "0.0000")
        : (rawMec * FIXED_STABLECOIN_MARGIN_RATE).toFixed(4),
      unit: receiveAsset,
      symbol: receiveAsset,
      tokenAmount: receiveAmountText,
      merchantAddress: paymentAddress,
      method: methodLabel,
      network: paymentNetwork,
      flowMode: "manual_exchange",
      verificationStatus: "PENDING_ADMIN_REVIEW",
      isVerifiedOnChain: false,
      orderStatus: "MENUNGGU_VERIFIKASI",
      txHash,
      explorerUrl: "",
      walletAddress: "",
      swapDirection: directionLabel,
      swapAsset: receiveAsset,
      swapNetwork: destNetwork,
      swapDestAddress: destAddress,
      payoutMethod: payoutMethod,
      payoutMode: payoutMethod === "BINANCE_UID" ? "MANUAL_BINANCE_INTERNAL_TRANSFER" : "ONCHAIN_WALLET",
      swapMecQty: isBuy ? rawBuyMec.toFixed(4) : rawMec.toFixed(4),
      swapNetStablecoin: isBuy ? payAmountText : receiveAmountText
    };
    const sheetResult = await sendOrderToGoogleSheets(payload);
    markTxHashAsUsed(txHash, "mainnet");
    const orderRecord = {
      orderId,
      customerId: destAddress,
      productName,
      displayPriceIdr: payload.displayPriceIdr,
      tokenAmount: receiveAmountText,
      symbol: receiveAsset,
      merchantAddress: paymentAddress,
      methodLabel,
      network: paymentNetwork,
      flowMode: "manual_exchange",
      isMainnetContext: false,
      isSimulated: false,
      txHash,
      explorerUrl: "",
      orderStatus: "MENUNGGU_VERIFIKASI",
      verificationStatus: "PENDING_ADMIN_REVIEW",
      isVerifiedOnChain: false,
      voucherToken: "",
      sentToSheets: sheetResult.sent,
      syncText: sheetResult.sent
        ? (currentLang === "en" ? "Order submitted for review" : "Pesanan dikirim untuk pemeriksaan")
        : (currentLang === "en" ? "Saved locally; Sheets sync unavailable" : "Tersimpan lokal; sinkronisasi Sheets belum tersedia"),
      timeLabel: new Date().toLocaleTimeString(getDateLocale(), { hour: "2-digit", minute: "2-digit" }),
      payAsset,
      payNetwork: paymentNetwork,
      payAmount: payAmountText,
      receiveAsset,
      receiveNetwork: destNetwork,
      receiveAmount: receiveAmountText,
      senderAddress,
      senderNetwork,
      feeRatePercent: isBuy
        ? (selectedBuyPaymentRoute === "BINANCE_UID" ? "4%" : "0%")
        : "4%"
    };
    saveOrderToHistory(orderRecord);
    currentOrderContext = orderRecord;
    showReceipt(orderRecord);
    const lookupMsg = document.getElementById("lookupStatusMsg");
    if (lookupMsg) lookupMsg.textContent = currentLang === "en"
      ? "Order recorded. Await admin verification and processing."
      : "Pesanan tercatat. Menunggu verifikasi dan pemrosesan admin.";
  } catch (error) {
    showElsAlert(
      currentLang === "en" ? "Order could not be recorded" : "Pesanan belum berhasil dicatat",
      currentLang === "en" ? "Please check your connection and try again." : "Periksa koneksi internet lalu coba kembali.",
      { type: "warning", okLabel: t("modalOkLabel") }
    );
  } finally {
    if (payBtn) {
      payBtn.disabled = false;
      payBtn.textContent = currentLang === "en" ? "Submit Exchange Order" : "Kirim Pesanan Exchange";
    }
  }
}

async function processPayment() {
  if (isStablecoinMode) {
    await processManualExchangeOrder();
    return;
  }
  const customerInputEl = document.getElementById("customerId");
  let customerId = (customerInputEl?.value || "").trim();
  const sym = getTokenSymbol();
  const bufferRate = getBufferRate();
  const mecUsd = getMecUsdPrice();
  const { rate: usdIdr } = getActiveUsdIdr();
  const mecIdrRate = mecUsd * usdIdr;

  let productIdForOrder = selectedProduct.id;
  let productNameForOrder = selectedProduct.name;
  let displayPriceIdrText = "";
  let tokenAmountStr = "0";
  let swapMeta = null;

  let verifiedMecAmount = 0;

  if (isStablecoinMode) {
    const netName = enforceActiveSwapNetwork();
    const mecInputEl = document.getElementById("swapMecAmountInput");
    const rawMecVal = mecInputEl ? Number(mecInputEl.value) : 0;
    const destAddr = (document.getElementById("stablecoinDestAddress")?.value || "").trim();

    if (!Number.isFinite(rawMecVal) || rawMecVal < 0.1) {
      showElsAlert(
        t("swapMissingMecTitle"),
        t("swapMissingMecBody"),
        { type: "warning", okLabel: t("modalFixBtn") }
      );
      return;
    }

    if (!destAddr) {
      showElsAlert(
        t("swapMissingAddrTitle"),
        t("swapMissingAddrBody"),
        { type: "warning", okLabel: t("modalFixBtn") }
      );
      return;
    }

    if (!isValidSwapDestinationAddress(destAddr, netName)) {
      showElsAlert(
        t("swapInvalidBep20AddrTitle"),
        t("swapInvalidBep20AddrBody"),
        { type: "warning", okLabel: t("modalFixBtn") }
      );
      return;
    }

    const swapCalc = calculateStablecoinPayout(rawMecVal, mecUsd, FIXED_STABLECOIN_MARGIN_RATE);
    verifiedMecAmount = Number(swapCalc.swapMecQty) || rawMecVal;
    customerId = `${destAddr} [${netName}]`;
    productIdForOrder = `faucet-swap-mec-${selectedStablecoinAsset.toLowerCase()}`;
    productNameForOrder = `${t("swapOrderPrefix")} ${swapCalc.swapMecQty} ${sym} Faucet → ${swapCalc.netStablecoin} ${selectedStablecoinAsset} Faucet (${netName})`;
    displayPriceIdrText = `${swapCalc.netStablecoin} ${selectedStablecoinAsset} (Faucet)`;
    tokenAmountStr = swapCalc.mecQty;
    swapMeta = {
      asset: selectedStablecoinAsset,
      network: netName,
      destAddress: destAddr,
      swapMecQty: swapCalc.swapMecQty,
      networkFeeMec: swapCalc.networkFeeMec,
      feeRatePercent: "4%",
      netStablecoin: swapCalc.netStablecoin,
      faucetAddress: TESTNET_FAUCET_ADDRESS
    };
  } else {
    const hasSelectedProduct = Boolean(
      selectedProduct &&
      String(selectedProduct.id || "").trim() &&
      Number(selectedProduct.baseIdr) > 0
    );
    if (!hasSelectedProduct) {
      showElsAlert(
        currentLang === "en" ? "Product Not Selected Yet" : "Produk Belum Dipilih",
        currentLang === "en"
          ? "Please select a product from the menu or catalog first before continuing the transaction."
          : "Silakan pilih produk pada menu atau katalog terlebih dahulu sebelum melanjutkan transaksi.",
        { type: "warning", okLabel: t("modalOkLabel") }
      );
      return;
    }
    if (!customerId) {
      const latestSaved = getLatestSavedTargetInfo();
      if (!latestSaved.isDefault && latestSaved.target) {
        customerId = latestSaved.target;
        if (customerInputEl) {
          customerInputEl.value = customerId;
        }
      } else {
        showElsAlert(
          t("missingTargetTitle"),
          t("missingTargetBody"),
          { type: "warning", okLabel: t("modalOkLabel") }
        );
        return;
      }
    }
    const calc = calculateMecFromIdr(selectedProduct.baseIdr, mecIdrRate, bufferRate);
    displayPriceIdrText = formatIdr(calc.displayPriceIdr);
    tokenAmountStr = calc.mecAmount;
  }

  // ME Pass selalu menggunakan Mainnet. PPOB melalui Web3 mengikuti jaringan
  // yang dipilih pengguna (Testnet atau Mainnet), agar kedua jalur dapat diuji.
  const isPpobOrder = !isStablecoinMode;
  const isMainnetTx = activePaymentMethod === "mepass"
    ? true
    : isMainnetModeGlobal();
  let networkScope = isMainnetTx ? "mainnet" : "testnet";
  let merchant = getMerchantAddressForContext(isMainnetTx);
  const txHash = normalizeTxHashInput(getResolvedTxHash());

  if (!txHash) {
    showElsAlert(
      t("missingHashTitle"),
      isMainnetTx ? t("missingHashMainnet") : t("missingHashTestnet"),
      {
        type: "warning",
        okLabel: t("modalOkLabel")
      }
    );
    return;
  }

  if (!isValidHashForNetwork(txHash, isMainnetTx)) {
    showElsAlert(
      t("invalidHashTitle"),
      isMainnetTx ? t("invalidHashMainnet") : t("invalidHashTestnet"),
      { type: "warning", okLabel: t("modalFixBtn") }
    );
    return;
  }

  const alreadyUsed = await isTxHashAlreadyUsedRemoteOrLocal(txHash, networkScope);
  if (alreadyUsed) {
    showElsAlert(
      currentLang === "en" ? "Tx Hash Already Used" : "Tx Hash Sudah Pernah Dipakai",
      currentLang === "en"
        ? "This Tx Hash has already been recorded on an order. Send a new MEC transfer and enter a fresh Tx Hash."
        : "Tx Hash ini sudah pernah tercatat pada pesanan sebelumnya. Kirim transfer MEC baru dan gunakan Tx Hash yang belum pernah dipakai.",
      { type: "warning", okLabel: t("modalFixBtn") }
    );
    return;
  }

  const payBtn = document.getElementById("payBtn");
  const defaultBtnLabel = activePaymentMethod === "web3"
    ? (isMainnetTx ? t("payBtnMainnet") : t("payBtnTestnet"))
    : t("payBtnDefault");

  payBtn.disabled = true;
  payBtn.textContent = t("verifyingHashBtn");

  // Verifikasi sesuai jaringan. Jika lookup Mainnet belum dapat memastikan hash,
  // PPOB tetap boleh mengirim laporan pending untuk diperiksa admin.
  let verifyRes = await verifyTransactionHashUnified(txHash, isMainnetTx);
  let pendingMainnetVerification = false;
  const verifyReason = String((verifyRes && verifyRes.reason) || "");
  if (
    isPpobOrder &&
    isMainnetTx &&
    (!verifyRes || !verifyRes.ok) &&
    isValidRealBlockchainTxHash(txHash) &&
    !verifyReason.includes(t("verifyErrChainError")) &&
    !verifyReason.includes("MAINNET_TRANSFER_MISMATCH")
  ) {
    pendingMainnetVerification = true;
    verifyRes = {
      ok: true,
      verified: false,
      pendingMainnetVerification: true,
      simulated: false,
      network: "mainnet",
      chainId: LOCKED_MAINNET_CHAIN_ID,
      txHash: extractHex64Hash(txHash),
      sender: "",
      recipient: LOCKED_MERCHANT_ADDRESS,
      amountMec: ""
    };
  }
  if (!verifyRes || !verifyRes.ok) {
    payBtn.disabled = false;
    payBtn.textContent = defaultBtnLabel;
    showElsAlert(
      t("verifyFailedTitle"),
      escapeHtml((verifyRes && verifyRes.reason) || t("verifyErrGeneric")),
      { type: "warning", okLabel: t("modalFixBtn") }
    );
    return;
  }

  if (verifyRes.network) {
    networkScope = verifyRes.network;
    merchant = getMerchantAddressForContext(networkScope === "mainnet");
  }
  const isSimulatedTx = Boolean(verifyRes.simulated);
  if (verifyRes.sender && !detectedSenderAddress) {
    detectedSenderAddress = verifyRes.sender;
  }

  payBtn.textContent = t("sendingOrderBtn");

  const orderId = generateUniqueOrderId();
  const trackPrefix = currentLang === "en" ? "Track 2" : "Jalur 2";
  const methodLabel = activePaymentMethod === "web3"
  ? (isMainnetTx
      ? `${trackPrefix} — Mainnet Wallet`
      : `${trackPrefix} — Testnet`)
  : "ME Pass QR / Mainnet Wallet";

  let cleanActualSentMec = pendingMainnetVerification
    ? ""
    : (verifyRes.amountMec || txHashState.actualMecAmount || "");
  if (!pendingMainnetVerification && !cleanActualSentMec && txHash && isValidRealBlockchainTxHash(txHash)) {
    cleanActualSentMec = await syncActualSentMecFromInput(txHash);
  }
  cleanActualSentMec = String(cleanActualSentMec || "").trim();

  if (isStablecoinMode && swapMeta) {
    const onChainMecNum = Number(cleanActualSentMec);
    const effectiveMec = Number.isFinite(onChainMecNum) && onChainMecNum > 0
      ? onChainMecNum
      : verifiedMecAmount;
    const recalcSwap = calculateStablecoinPayout(effectiveMec, mecUsd, FIXED_STABLECOIN_MARGIN_RATE);
    swapMeta.swapMecQty = recalcSwap.swapMecQty;
    swapMeta.networkFeeMec = recalcSwap.networkFeeMec;
    swapMeta.netStablecoin = recalcSwap.netStablecoin;
    tokenAmountStr = recalcSwap.mecQty;
    displayPriceIdrText = `${recalcSwap.netStablecoin} ${selectedStablecoinAsset} (Faucet)`;
    productNameForOrder = `${t("swapOrderPrefix")} ${recalcSwap.swapMecQty} ${sym} Faucet → ${recalcSwap.netStablecoin} ${selectedStablecoinAsset} Faucet (${swapMeta.network})`;
  }

  const normalizedTxHash = verifyRes.txHash || canonicalHashForStorage(txHash);
  const explorerTxUrl = isMainnetTx
    ? getMainnetExplorerTxUrl(normalizedTxHash)
    : `${LOCKED_EXPLORER_URL.replace(/\/+$/, "")}/tx/${normalizedTxHash}`;

  const sheetsPayload = {
    orderId,
    timestamp: new Date().toISOString(),
    customerId,
    productId: productIdForOrder,
    productName: productNameForOrder,
    baseIdr: selectedProduct.baseIdr,
    bufferPercent: Math.round(bufferRate * 100),
    displayPriceIdr: displayPriceIdrText,
    mecUsdPrice: mecUsd,
    usdIdrRate: usdIdr,
    mecIdrRate: Math.round(mecIdrRate),
    tokenAmount: tokenAmountStr,
    actualSentMec: cleanActualSentMec,
    sentMec: cleanActualSentMec,
    unit: "MEC",
    symbol: sym,
    merchantAddress: merchant,
    senderAddress: verifyRes.sender || detectedSenderAddress || "",
    method: methodLabel,
    network: networkScope,
    flowMode: isMainnetTx ? "mainnet_flow" : "testnet_flow",
    chainId: isMainnetTx ? LOCKED_MAINNET_CHAIN_ID : LOCKED_CHAIN_ID,
    isSimulated: isSimulatedTx,
    verificationStatus: pendingMainnetVerification ? "PENDING_ADMIN_REVIEW" : "VERIFIED_ON_CHAIN",
    isVerifiedOnChain: !pendingMainnetVerification && !isSimulatedTx,
    txHash: normalizedTxHash,
    explorerUrl: explorerTxUrl,
    walletAddress: "",
    swapAsset: swapMeta ? swapMeta.asset : "",
    swapNetwork: swapMeta ? swapMeta.network : "",
    swapDestAddress: swapMeta ? swapMeta.destAddress : "",
    swapMecQty: swapMeta ? swapMeta.swapMecQty : "",
    swapNetworkFeeMec: swapMeta ? swapMeta.networkFeeMec : "",
    swapNetStablecoin: swapMeta ? swapMeta.netStablecoin : ""
  };

  const sheetResult = await sendOrderToGoogleSheets(sheetsPayload);
  markTxHashAsUsed(sheetsPayload.txHash, networkScope);

  const orderRecord = {
    orderId,
    customerId,
    productName: productNameForOrder,
    displayPriceIdr: displayPriceIdrText,
    tokenAmount: tokenAmountStr,
    actualSentMec: cleanActualSentMec,
    symbol: sym,
    merchantAddress: merchant,
    senderAddress: sheetsPayload.senderAddress,
    methodLabel,
    network: networkScope,
    flowMode: isMainnetTx ? "mainnet_flow" : "testnet_flow",
    isMainnetContext: isMainnetTx,
    isSimulated: isSimulatedTx,
    txHash: sheetsPayload.txHash,
    explorerUrl: explorerTxUrl,
    orderStatus: pendingMainnetVerification ? "MENUNGGU_VERIFIKASI_ADMIN" : "MENUNGGU_VERIFIKASI",
    verificationStatus: pendingMainnetVerification ? "PENDING_ADMIN_REVIEW" : "VERIFIED_ON_CHAIN",
    isVerifiedOnChain: !pendingMainnetVerification && !isSimulatedTx,
    voucherToken: "",
    sentToSheets: sheetResult.sent,
    syncText: pendingMainnetVerification
      ? (currentLang === "en" ? "Hash recorded — awaiting admin review" : "Hash tercatat — menunggu pemeriksaan admin")
      : (sheetResult.sent ? t("syncQueue") : t("syncLocal")),
    timeLabel: new Date().toLocaleTimeString(getDateLocale(), { hour: "2-digit", minute: "2-digit" })
  };

  saveOrderToHistory(orderRecord);
  currentOrderContext = orderRecord;
  showReceipt(orderRecord);
  startOrderStatusPolling(orderId);

  payBtn.disabled = false;
  payBtn.textContent = defaultBtnLabel;
}

// Language switcher implementation
function applyLanguageUi() {
  document.documentElement.lang = t("htmlLang");
  document.body.classList.toggle("lang-en", currentLang === "en");

  const btnId = document.getElementById("btnLangId");
  const btnEn = document.getElementById("btnLangEn");
  if (btnId) btnId.classList.toggle("active", currentLang === "id");
  if (btnEn) btnEn.classList.toggle("active", currentLang === "en");
  const infoMenuId = document.getElementById("infoMenuLangId");
  const infoMenuEn = document.getElementById("infoMenuLangEn");
  if (infoMenuId) infoMenuId.classList.toggle("active", currentLang === "id");
  if (infoMenuEn) infoMenuEn.classList.toggle("active", currentLang === "en");

  updateTimeGreeting();

  const setTxt = (id, val) => {
    const el = document.getElementById(id);
    if (el) el.textContent = val;
  };
  const setHtml = (id, val) => {
    const el = document.getElementById(id);
    if (el) el.innerHTML = val;
  };

  setTxt("splashSubtitle", t("splashSub"));
  setTxt("brandSubtitle", t("brandSubtitle"));
  setTxt("communityDisclaimer", t("communityDisclaimer"));
  setTxt("socialHeadingTitle", currentLang === "en" ? "Connect with ElsGlobal" : "Terhubung dengan ElsGlobal");
  setTxt("socialHeadingSubtitle", currentLang === "en" ? "Follow our official channels" : "Ikuti kanal resmi kami");
  syncMobileBottomNavLanguage();
  document.querySelectorAll("#exploreHomePanel [data-id][data-en]").forEach((el) => { el.textContent = currentLang === "en" ? el.dataset.en : el.dataset.id; });
  document.querySelectorAll("#desktopBrandHighlights [data-id][data-en]").forEach((el) => { el.textContent = currentLang === "en" ? el.dataset.en : el.dataset.id; });
  document.querySelectorAll(".workspace-back-button [data-id][data-en]").forEach((el) => { el.textContent = currentLang === "en" ? el.dataset.en : el.dataset.id; });
  document.querySelectorAll("#stablecoinSwapBox [data-id][data-en]").forEach((el) => { el.textContent = currentLang === "en" ? el.dataset.en : el.dataset.id; });
  setTxt("earlyBadgeText", t("earlyBadge"));

  setTxt("kasirHeadingText", t("kasirHeading"));
  setTxt("customerIdLabel", t("customerIdLabel"));
  const custInput = document.getElementById("customerId");
  if (custInput) custInput.placeholder = t("customerIdPlaceholder");
  updateSavedTargetCaption();

  setTxt("serviceMenuLabel", t("serviceMenuLabel"));
  setTxt("badgePulsa", t("badgePulsa"));
  const compactServiceTitles = window.matchMedia("(max-width: 640px)").matches;
  setTxt("titlePulsa", compactServiceTitles ? (currentLang === "en" ? "SWAP MOBILE CREDIT" : "Tukar Pulsa") : t("titlePulsa"));
  setTxt("titleData", compactServiceTitles ? (currentLang === "en" ? "SWAP DATA" : "Tukar Data") : t("titleData"));
  setTxt("titlePln", compactServiceTitles ? (currentLang === "en" ? "SWAP ELECTRICITY TOKEN" : "Tukar Token Listrik") : t("titlePln"));
  setTxt("titleEwallet", compactServiceTitles ? (currentLang === "en" ? "SWAP BALANCE" : "Tukar Saldo") : t("titleEwallet"));

  setTxt("subPulsa", t("subPulsa"));
  setTxt("badgeData", t("badgeData"));

  setTxt("subData", t("subData"));
  setTxt("badgePln", t("badgePln"));

  setTxt("subPln", t("subPln"));
  setTxt("badgeEwallet", t("badgeEwallet"));

  setTxt("subEwallet", t("subEwallet"));
  setTxt("badgeStablecoin", t("badgeStablecoin"));
  setTxt("titleStablecoin", t("titleStablecoin"));
  setTxt("subStablecoin", t("subStablecoin"));
  setTxt("readyStablecoin", t("readyStablecoin"));
  setTxt("readyEwallet", t("readyEwallet"));
  setTxt("readyPulsa", t("readyPulsa"));
  setTxt("readyData", t("readyData"));
  setTxt("readyPln", t("readyPln"));
  setTxt("badgeComingSoon", t("badgeComingSoon"));
  setTxt("titleComingSoon", t("titleComingSoon"));
  setTxt("subComingSoon", t("subComingSoon"));
  setTxt("readyComingSoon", t("readyComingSoon"));
  setTxt("swapBoxTitle", t("swapBoxTitle"));
  setTxt("btnCloseSwap", t("btnCloseSwap"));
  setTxt("lblSelectStablecoin", t("lblSelectStablecoin"));
  setTxt("lblSwapNetwork", t("lblSwapNetwork"));
  setHtml("stablecoinNetNotice", t("swapBep20OnlyNotice"));
  syncCustomWalletNetUi();
  setTxt("lblSwapMecInput", t("lblSwapMecInput"));
  setTxt("lblDestAddrPrefix", t("lblDestAddrPrefix"));
  setTxt("lblDestCoinTag", selectedStablecoinAsset);
  setTxt("lblDestAddrSuffix", t("lblDestAddrSuffix"));
  updateStablecoinDestHint();
  updateManualExchangeUi();
  setTxt("swapFeeCaption", t("swapFeeCaption"));

  document.querySelectorAll(".go-label").forEach((el) => {
    el.textContent = t("goLabel");
  });

  setTxt("mepassRegTitle", t("mepassRegTitle"));
  setTxt("mepassRegSub", t("mepassRegSub"));
  setTxt("mepassRegCta", t("mepassRegCta"));

  syncDefaultProductLanguage();
  refreshActiveSelectionBanner();

  setTxt("lblSumSwapNetwork", t("lblSumSwapNetwork"));
  setTxt("lblSumPriceIdr", t("lblSumPriceIdr"));
  setTxt("lblSumMecPrice", t("lblSumMecPrice"));
  setTxt("lblSumUsdIdr", t("lblSumUsdIdr"));
  setTxt("lblSumMecIdr", t("lblSumMecIdr"));
  setTxt("lblSumToken", t("lblSumToken"));
  setTxt("lblSumNetworkFee", t("lblSumNetworkFee"));
  setTxt("lblSumTotalMec", t("lblSumTotalMec"));
  setTxt("flowStep1Text", t("flowStep1"));
  setTxt("flowStep2Text", t("flowStep2"));
  setTxt("heroTargetLabel", t("heroTargetLabel"));
  setTxt("heroSendLabel", t("heroSendLabel"));
  setTxt("utilityNoteText", t("utilityNote"));

  setTxt("paymentMethodLabel", t("paymentMethodLabel"));
  setTxt("tabMepass", t("tabMepass"));
  setTxt("tabWeb3", t("tabWeb3"));
  setTxt("qrTitleText", t("qrTitle"));
  setTxt("qrSendPrefix", t("qrSendPrefix"));
  setTxt("qrSendSuffix", t("qrSendSuffix"));
  setTxt("copyAddrBtn", t("copyBtn"));
  setTxt("pasteHashBtn", t("pasteBtn"));
  setTxt("refreshPageBtnText", t("refreshPageBtn"));
  setTxt("pasteJalur2HashBtn", t("pasteBtn"));
  setTxt("refreshJalur2PageBtnText", t("refreshPageBtn"));
  const manualTx = document.getElementById("manualTxHash");
  if (manualTx) manualTx.placeholder = t("manualTxPlaceholder");

  if (activePaymentMethod === "mepass") {
    setTxt("payBtn", t("payBtnDefault"));
  } else {
    setJalur2Network(activeJalur2Network);
  }
  if (isStablecoinMode) updateManualExchangeUi();

  setTxt("historyHeadingText", t("historyHeading"));
  setTxt("historyClearBtn", t("historyClear"));
  const lookupInput = document.getElementById("lookupOrderInput");
  if (lookupInput) lookupInput.placeholder = t("lookupPlaceholder");
  setTxt("lookupOrderBtn", t("lookupBtn"));

  setTxt("netParamsHeading", t("netParamsHeading"));
  setHtml("netParamsDesc", t("netParamsDesc"));
  setTxt("mecDailyIdrPrefix", t("mecDailyIdrPrefix"));
  setTxt("usdIdrLabel", t("usdIdrLabel"));
  setTxt("mainnetGroupTitle", t("mainnetGroupTitle"));
  setTxt("mainnetChainIdLabel", t("mainnetChainIdLabel"));
  setTxt("mainnetExplorerLabel", t("mainnetExplorerLabel"));
  const mainExpLink = document.getElementById("mainnetExplorerUrl");
  if (mainExpLink) mainExpLink.title = t("mainnetExplorerTitle");
  setTxt("linkMainnetPortal", t("linkMainnetPortal"));
  setTxt("linkMainnetBridge", t("linkMainnetBridge"));
  setTxt("mainnetCommunityLink", t("mainnetCommunityLink"));
  setTxt("testnetGroupTitle", t("testnetGroupTitle"));
  setTxt("testnetRpcLabel", t("testnetRpcLabel"));
  setTxt("testnetChainIdLabel", t("testnetChainIdLabel"));
  setTxt("testnetExplorerLabel", t("testnetExplorerLabel"));
  const expLink = document.getElementById("explorerUrl");
  if (expLink) expLink.title = t("testnetExplorerTitle");
  setTxt("symbolLabel", t("symbolLabel"));
  setTxt("securityHeading", t("securityHeading"));
  const secList = document.getElementById("securityList");
  const secItems = t("securityItems");
  if (secList && Array.isArray(secItems)) {
    secList.innerHTML = secItems.map((item) => `<li>${item}</li>`).join("");
  }
  setTxt("communityHeading", t("communityHeading"));
  setHtml("communityBodyText", t("communityBody"));
  setHtml("guideCardText", t("guideCardText"));
  setTxt("guideCardBadgeLabel", t("guideCardBadge"));
  const guideCardLink = document.getElementById("guideLinkCard");
  if (guideCardLink) guideCardLink.title = t("guideCardTitle");
  setHtml("playstoreNoteText", t("playstoreNote"));
  setTxt("playstoreBadgeLabel", t("playstoreBadge"));
  const playstoreLink = document.querySelector("a.playstore-note");
  if (playstoreLink) playstoreLink.title = t("playstoreTitle");

  setTxt("modalBrandSub", t("modalBrandSub"));
  setTxt("btnBackToPPOBMenu", currentLang === "en" ? "Back to PPOB options" : "Kembali ke Pilihan PPOB");
  const modalCloseBtn = document.querySelector(".els-modal-close");
  if (modalCloseBtn) modalCloseBtn.setAttribute("aria-label", t("modalCloseLabel"));

  if (liveUsdIdr && usdIdrLastUpdatedAt) {
    const syncEl = document.getElementById("rateLastSyncText");
    if (syncEl) {
      syncEl.textContent = formatSyncStatusText(liveUsdIdr, usdIdrSourceLabel, usdIdrLastUpdatedAt);
    }
  }

  refreshMecRecipientSaveButtonLabel();
  refreshMecSenderSaveButtonLabel();
  updateSummary();
  renderOrderHistory();
  if (currentOrderContext) {
    showReceipt(currentOrderContext);
  }
}

function setLanguage(lang) {
  currentLang = lang === "en" ? "en" : "id";
  safeStorageSet(window.localStorage, LANG_KEY, currentLang);
  applyLanguageUi();
}

window.addEventListener("resize", () => {
  const compact = window.matchMedia("(max-width: 640px)").matches;
  const titles = {
    titleEwallet: compact ? (currentLang === "en" ? "SWAP BALANCE" : "Tukar Saldo") : (currentLang === "en" ? "Digital Wallet" : "Dompet Digital"),
    titlePulsa: compact ? (currentLang === "en" ? "SWAP MOBILE CREDIT" : "Tukar Pulsa") : (currentLang === "en" ? "Regular Mobile Credit" : "Pulsa Reguler"),
    titleData: compact ? (currentLang === "en" ? "SWAP DATA" : "Tukar Data") : (currentLang === "en" ? "Data Packages" : "Paket Data"),
    titlePln: compact ? (currentLang === "en" ? "SWAP ELECTRICITY TOKEN" : "Tukar Token") : (currentLang === "en" ? "Electricity Token" : "Token Listrik")
  };
  Object.entries(titles).forEach(([id, value]) => {
    const el = document.getElementById(id);
    if (el) el.textContent = value;
  });
});

// Initialization on page load
document.body.dataset.appView = "explore";
enforceLockedInputs();
// Fresh visits start at 0.5 MEC for both directions; the enforced minimum remains 0.1 MEC.
const sellMecDefaultInput = document.getElementById("swapMecAmountInput");
if (sellMecDefaultInput) {
  sellMecDefaultInput.min = "0.1";
  sellMecDefaultInput.value = "0.5";
  syncMecPresetButtons(0.5);
}
const buyUsdtDefaultInput = document.getElementById("buyUsdtAmountInput");
if (buyUsdtDefaultInput) {
  buyUsdtDefaultInput.min = "0.1";
  buyUsdtDefaultInput.step = "0.1";
  buyUsdtDefaultInput.value = "0.5";
  syncBuyMecPresetButtons(0.5);
}
applyLanguageUi();
enforceActiveSwapNetwork();
syncSavedMecRecipientAddress();
syncSavedMecSenderAddress();
syncBuyMecPresetButtons(0.5); applyLanguageUi(); enforceActiveSwapNetwork(); syncSavedMecRecipientAddress(); syncSavedMecSenderAddress(); setPaymentMethod("mepass");
const hasCatalogCheckout = applyUrlCatalogParams();
if (hasCatalogCheckout) {
  document.body.dataset.appView = "services";
  document.body.classList.add("catalog-checkout-active");
}
updateSummary();
renderOrderHistory();
fetchLiveUsdToIdr(true);
enforceActiveSwapNetwork();
syncConnectedBep20AddressToDestInput();
seedExistingIncomingHashes();
startIncomingMecWatcher();
hideElsSplashScreen();

setInterval(syncMecPriceByUtc, 60 * 1000);
setInterval(updateTimeGreeting, 60 * 1000);
setInterval(() => {
  fetchLiveUsdToIdr(true);
}, 5 * 60 * 1000);
window.addEventListener("online", () => fetchLiveUsdToIdr(true));
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible") fetchLiveUsdToIdr(true);
});


// Mobile bottom navigation helpers
function setMobileNavActive(item) {
  if (!item) return;
  document.querySelectorAll(".mobile-nav-item").forEach((link) => {
    link.classList.toggle("is-active", link === item);
  });
}
function openMobileNavMec(e, item) {
  if (e) e.preventDefault();
  setMobileNavActive(item);
  activateStablecoinMode(e);
}
function syncMobileBottomNavLanguage() {
  document.querySelectorAll(".mobile-nav-item span[data-id][data-en]").forEach((label) => {
    label.textContent = currentLang === "en" ? label.dataset.en : label.dataset.id;
  });
}


// Main application views: each navigation item presents a focused workspace.
function selectAppView(view, clickedItem) {
  const allowed = ["explore", "swap", "services", "history", "account"];
  const next = allowed.includes(view) ? view : "explore";
  const currentView = document.body.dataset.appView || "explore";
  const isMobileLayout = window.matchMedia("(max-width: 640px)").matches;

  // On mobile, leaving an unsubmitted PPOB checkout (or tapping PPOB again)
  // clears the saved catalog selection so the next visit starts at product choices.
  if (
    isMobileLayout &&
    currentView === "services" &&
    document.body.classList.contains("catalog-checkout-active")
  ) {
    clearPPOBCheckoutSelection();
  }

  document.body.dataset.appView = next;
  document.querySelectorAll(".mobile-nav-item").forEach((item) => {
    item.classList.toggle("is-active", item.dataset.nav === next);
  });
  if (next === "swap") {
    activateStablecoinMode();
  } else if (next === "services") {
    if (typeof exitStablecoinMode === "function") exitStablecoinMode();
  }
  if (next === "history") renderOrderHistory();
  window.scrollTo({ top: 0, behavior: "smooth" });
}


document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible" && statusPollCheck) {
    statusPollCheck();
  }
});
