// ELSGLOBAL SWAP STANDALONE CORE
// Isolated copy for swap.html; do not load app.js or shared-app-runtime.js here.
// Keep swap order, verification, history, and Sheets behavior intact.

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

function generateUniqueOrderId() {
  const timePart = Date.now().toString().slice(-6);
  const randPart = Math.floor(100 + Math.random() * 900);
  return `ORD-${timePart}${randPart}`;
}

const LOCKED_MERCHANT_ADDRESS = "me1nrnq23purh95la5yfs9ghm5d9yxc0u5qzul4hc";
const ELSGLOBAL_USDT_BEP20_ADDRESS = "0x29A6463B7B5c2865568714Efa0aB394CcE49c3F4";
const ELSGLOBAL_BINANCE_UID = "1129610623";
let selectedBuyPaymentRoute = "BEP20";
let wasBuyPaymentRouteChoiceAvailable = false;
let wasSellPayoutRouteChoiceAvailable = false;

const LOCKED_MAINNET_CHAIN_ID = "me-chain";
const LOCKED_MAINNET_EXPLORER_URL = "https://explorer.mec.me/";
const LOCKED_MAINNET_TX_EXPLORER_BASE = "https://explorer.mec.me/en-US/transactions/";
const LOCKED_MAINNET_REST_URL = "https://hub-api.me-network.me";
const LOCKED_MAINNET_PORTAL_URL = "https://www.mec.me/";
const LOCKED_MAINNET_BRIDGE_URL = "https://bridge.mec.me/";
const LOCKED_MAINNET_COMMUNITY_URL = "https://www.mec.me/en-US/community";

const LOCKED_SYMBOL = "MEC";

const BASE_UTC_MIDNIGHT = Date.UTC(2026, 10, 30, 0, 0, 0, 0);
const FALLBACK_USD_IDR = window.ElsUsdIdr.fallbackRate;
const FIXED_BUFFER_RATE = 0.08;
const FIXED_STABLECOIN_MARGIN_RATE = 0.04;
const FIXED_MEC_BASE_USD = 9.98;
const FIXED_MEC_DAILY_STEP = 0.01;
const CACHE_KEY = "elsglobal_usd_idr_cache_v7";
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
    badgeEwallet: "Jual MEC",
    titleEwallet: "Jual MEC (Rupiah)",
    subEwallet: "Jual MEC dan terima Rupiah melalui e-wallet",
    badgeStablecoin: "USDT / USDC",
    titleStablecoin: "BELI / JUAL MEC",
    subStablecoin: "Beli MEC dengan USDT • Jual MEC untuk USDT / USDC",
    readyStablecoin: "● Available",
    readyEwallet: "● Available",
    readyPulsa: "● Available",
    readyData: "● Available",
    readyPln: "● Available",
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
    lblSumMecPrice: "Harga MEC",
    lblSumUsdIdr: "Kurs USD–IDR Live API ElsGlobal:",
    lblSumMecIdr: "Harga 1 MEC (IDR):",
    lblSumToken: "Jumlah Penukaran MEC:",
    lblSumNetworkFee: "Biaya Layanan Jaringan:",
    lblSumTotalMec: "Total MEC Dikirim:",
    utilityNote: "✓ Harga mengikuti pembaruan harian 00:00 UTC & real-time pasar serta pergerakan kurs yang berlaku.",
    paymentMethodLabel: "Metode Penukaran MEC (Internal & Web3 On-Chain)",
    tabMepass: "Meta Earth Mainnet",
    tabWeb3: "Web3 / Testnet",
    qrTitle: "MEC Payment Address (ME Pass)",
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
    jalur2MainnetDescSuffix: ")</strong> aktif. Kirim <strong>MEC Mainnet</strong> ke alamat merchant di bawah lalu klik Refresh. <strong>Tx Hash asli (64 karakter hex)</strong> akan terdeteksi otomatis.",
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
    usdIdrLabel: "Kurs USD–IDR Live API ElsGlobal",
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
      "<strong>Peringatan:</strong> ElsGlobal tidak pernah meminta <em>Seed Phrase</em> atau <em>Private Key</em> Anda dengan alasan apa pun."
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
    invalidHashTestnet: "Masukkan <strong>Tx Hash asli (64 karakter hex)</strong> dari transaksi blockchain atau klik <strong>Buat Tx Hash Simulasi Testnet</strong> di tab Jalur 2. Teks sembarang akan ditolak secara otomatis.",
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
    morningSub: "Start your day with ease—MEC services are here to support your everyday digital needs.",
    afternoonTitle: "Good Afternoon",
    afternoonSub: "Stay productive midday—redeem MEC for mobile credit, data, PLN tokens, or e-wallets with ease.",
    eveningTitle: "Good Evening",
    eveningSub: "As the day winds down, make sure your data, mobile credit, and electricity tokens are ready for the hours ahead.",
    nightTitle: "Good Night",
    nightSub: "While others rest, MEC services remain available. Take care of your digital needs with ease tonight.",
    brandSubtitle: "Digital Services, PPOB & MEC Redemption",
    communityDisclaimer: "ElsGlobal is a community service designed to help members increase their MEC supply and exchange or redeem digital assets through available services. ElsGlobal is not a cryptocurrency exchange, broker, financial institution, investment company, or financial adviser. ElsGlobal does not promise investment profits or returns and does not manage funds for investment purposes. Digital asset transactions involve risks, including price fluctuations, network disruptions, delays, and incorrect destination addresses. Users are responsible for checking transaction details and wallet addresses before confirmation. All services are subject to applicable terms.",
    earlyBadge: "✦ Built by Early ME Pass & MEC Community",
    refreshPageBtn: "Refresh",
    kasirHeading: "ElsGlobal Digital Cashier",
    rateBadgePrefix: "USD-IDR",
    rateLoading: "Loading...",
    sourceFallback: "Central bank rate",
    sourceFallbackShort: "Central bank rate",
    sourceLive: "Live API",
    sourceYesterdayCache: "Yesterday’s cached rate",
    customerIdLabel: "Phone Number / PLN Customer ID / Destination E-Wallet Number",
    customerIdPlaceholder: "Auto-filled from selected product category",
    savedTargetLastTx: "Last transaction target",
    savedTargetSavedHistory: "Saved History",
    serviceMenuLabel: "Digital Services, PPOB & MEC Redemption",
    badgePulsa: "Credit",
    titlePulsa: "Regular Mobile Credit",
    subPulsa: "Redeem MEC for mobile credit",
    badgeData: "Data",
    titleData: "Data Packages",
    subData: "Redeem MEC for mobile data",
    badgePln: "PLN",
    titlePln: "Electricity Token",
    subPln: "Redeem MEC for PLN power token",
    badgeEwallet: "Sell MEC",
    titleEwallet: "Sell MEC for IDR",
    subEwallet: "Sell MEC and receive Indonesian Rupiah via e-wallet",
    badgeStablecoin: "USDT / USDC",
    titleStablecoin: "BUY / SELL MEC",
    subStablecoin: "Buy MEC with USDT • Sell MEC for USDT / USDC",
    readyStablecoin: "● Available",
    readyEwallet: "● Available",
    readyPulsa: "● Available",
    readyData: "● Available",
    readyPln: "● Available",
    badgeComingSoon: "Coming Soon",
    titleComingSoon: "Upcoming Service",
    subComingSoon: "Coming soon to MEC ecosystem",
    readyComingSoon: "◐ Coming Soon",
    comingSoonModalTitle: "Coming Soon",
    comingSoonModalBody: "This 6th product card is currently being prepared for the next service integration on <strong>ElsGlobal × Meta Earth</strong>. Stay tuned for official updates.",
    swapBoxTitle: "BUY / SELL MEC — USDT / USDC",
    btnCloseSwap: "Close",
    lblSelectStablecoin: "Select Receiving Asset (USDT / USDC)",
    lblSwapNetwork: "Select Recipient Network",
    walletNetActiveBadge: "ACTIVE",
    walletNetOffBadge: "UNAVAILABLE",
    lblSwapMecInput: "Amount of MEC you want to sell (minimum 0.1 MEC)",
    lblDestAddrPrefix: "Recipient",
    lblDestAddrSuffix: "Wallet Address",
    swapFeeCaption: "Automatic conversion based on daily MEC price",
    swapBep20OnlyNotice: "Send MEC through <strong>ME Network</strong>. USDT/USDC receiving addresses must use <strong>BEP-20 (BSC)</strong>.",
    swapOptBep20: "BEP-20 (BSC)",
    swapDestPlaceholderBep20: "Enter your BEP-20 (BSC) USDT/USDC receiving address (0x...)",
    swapLockedNetTitle: "Network Unavailable",
    swapLockedNetBody: "When selling MEC, your USDT/USDC receiving address must use <strong>BEP-20 (BSC)</strong>. Send MEC to ElsGlobal through <strong>ME Network</strong>.",
    swapInvalidBep20AddrTitle: "Invalid Destination Address",
    swapInvalidBep20AddrBody: "Enter a valid <strong>BEP-20 (BSC)</strong> USDT/USDC receiving address. It must start with <strong>0x</strong> and contain 42 characters.",
    swapDestHintIdle: "Enter your USDT/USDC receiving address (BEP-20, 0x...)",
    swapDestHintValid: "✓ Valid receiving address",
    swapDestHintInvalid: "⚠ Enter a BEP-20 address that starts with 0x and contains 42 characters.",
    swapReceivePrefix: "Net Amount Received",
    lblSumNetEwallet: "Received e-wallet:",
    lblSumNetStablecoin: "Amount received (no deductions):",
    lblSumProductReceived: "Received item:",
    lblSelectedAsset: "Selected asset:",
    lblSelectedEwallet: "Selected e-wallet:",
    lblSelectedItem: "Selected item:",
    lblReceivedEwallet: "Received e-wallet:",
    lblReceivedItem: "Received item:",
    swapOrderPrefix: "Sell",
    swapMissingMecTitle: "Minimum Swap Amount: 0.1 MEC",
    swapMissingMecBody: "The minimum amount for a MEC-to-USDT / USDC swap is <strong>0.1 MEC</strong>. Please adjust the amount of MEC you send.",
    swapMissingAddrTitle: "Recipient Wallet Address Required",
    swapMissingAddrBody: "Enter your <strong>USDT / USDC</strong> receiving address for the selected network. The address must be entered manually.",
    goLabel: "Select",
    mepassRegTitle: "Register for Meta Earth ME Pass",
    mepassRegSub: "Don't have an ME Pass account yet? Sign up via official referral link",
    mepassRegCta: "Sign Up",
    activeProductPrefix: "Active product",
    activeTargetPrefix: "Target",
    lblSumProduct: "Selected item:",
    lblSumSwapNetwork: "Selected Network:",
    lblSumPriceIdr: "Product Price (IDR):",
    lblSumMecPrice: "MEC Price",
    lblSumUsdIdr: "USD–IDR Live API by ElsGlobal:",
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
    watcherScanningDetail: "Monitoring incoming transfers to the merchant address on the active network...",
    watcherMatchedDetail: "The latest Tx Hash is locked automatically to prevent it from changing.",
    watcherSenderLabel: "Sender Address:",
    watcherHashLabel: "Detected Tx Hash:",
    watcherCheckNowBtn: "Refresh",
    jalur2TestnetTitle: "ME Hub Testnet Mode",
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
    jalur2FaucetHint: "Use this faucet address to receive test MEC on the Testnet.",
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
    usdIdrLabel: "USD–IDR Live API by ElsGlobal",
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
    communityBody: "Built on ElsGlobal’s real-world digital and PPOB services, this community initiative brings together <strong>ME Pass</strong> users and <strong>MEC</strong> holders to support everyday use on <strong>Meta Earth</strong>. We aim to make digital transactions easier and more accessible while steadily improving service flows and supporting practical adoption.",
    guideCardText: "Read the complete step-by-step guide for swapping <strong>MEC → USDT / USDC</strong> on <strong>BEP-20</strong>.",
    guideCardBadge: "Open Guide",
    guideCardTitle: "Open MEC to USDT / USDC swap flow guide page",
    playstoreNote: "Part of <strong>ELSGLOBAL</strong> digital and PPOB services, available on Android through Google Play and via official referral links.",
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
    verifyErrFormat: "The Tx Hash must contain 64 hexadecimal characters or be an officially generated simulated Tx Hash.",
    verifyErrChainError: "The transaction was found on Testnet, but it failed on the blockchain.",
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
  // First-time visitors start in English; respect an explicit saved choice.
  return saved === "id" ? "id" : "en";
})();

let liveUsdIdr = null;
let usdIdrSourceLabel = "Cadangan";
let usdIdrLastUpdatedAt = null;
let usdIdrDateKey = "";
let isFetchingUsdIdr = false;
let activePaymentMethod = "mepass";
let statusPollTimer = null;
let statusPollCheck = null;
let incomingWatcherTimer = null;
let currentOrderContext = null;
let lastRenderedMecUsd = null;
let isStablecoinMode = Boolean(document.getElementById("stablecoinSwapBox"));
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
  return {
    rate: document.getElementById("stablecoinSwapBox") ? FALLBACK_USD_IDR : window.ElsUsdIdr.fallbackRate,
    source: t("sourceFallbackShort")
  };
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
    explorerEl.href = LOCKED_MAINNET_EXPLORER_URL;
  }
  if (explorerTextEl) {
    explorerTextEl.textContent = LOCKED_MAINNET_EXPLORER_URL.replace(/\/+$/, "");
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
function getMerchantAddressForContext() {
  return LOCKED_MERCHANT_ADDRESS;
}

function isMainnetModeGlobal() {
  return true;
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


async function copyDetectedHash() {
  const hashToCopy = detectedIncomingTxHash || getResolvedTxHash();
  if (!hashToCopy || hashToCopy === "-") return;
  await copyTextSafe(hashToCopy);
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

function getMainnetExplorerTxUrl(rawHash) {
  const hex64 = extractHex64Hash(rawHash);
  if (!hex64) return LOCKED_MAINNET_EXPLORER_URL;
  return `${LOCKED_MAINNET_EXPLORER_URL.replace(/\/+$/, "")}/en-US/transactions/${hex64}`;
}

function getActiveTxNetworkContextFor_() {
  return {
    isMainnet: true,
    useTestnetFlow: false,
    scope: "mainnet",
    chainId: LOCKED_MAINNET_CHAIN_ID,
    restBase: LOCKED_MAINNET_REST_URL,
    explorerTxBase: LOCKED_MAINNET_TX_EXPLORER_BASE,
    rpcUrls: ["https://hub-rpc.me-network.me"],
    targetAddresses: [LOCKED_MERCHANT_ADDRESS]
  };
}

function getActiveTxNetworkContext() {
  return getActiveTxNetworkContextFor_();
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

  // Accept a raw hash, an explorer transaction URL, or text copied around
  // the hash. Explorer links may include query strings, fragments, or a
  // trailing slash; none of those should turn a real 64-hex hash into invalid.
  const withoutQueryOrFragment = str.split(/[?#]/, 1)[0].trim().replace(/\/+$/, "");
  const segments = withoutQueryOrFragment.split("/").filter(Boolean);
  const lastSegment = (segments[segments.length - 1] || withoutQueryOrFragment)
    .trim()
    .replace(/\s+/g, "");

  const hashMatch = str.match(/(?:0x)?([0-9a-f]{64})(?![0-9a-f])/i);
  if (hashMatch) return hashMatch[1];

  return lastSegment;
}

function extractHex64Hash(rawHash) {
  const clean = normalizeTxHashInput(rawHash).replace(/^0x/i, "").toUpperCase();
  return /^[0-9A-F]{64}$/.test(clean) ? clean : "";
}

function isValidSimulatedTestnetHash() {
  return false;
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
  const ids = ["manualTxHash"];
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
  const mainVal = normalizeTxHashInput(mainInput?.value || "");

  // The visible input fields are the source of truth for payment confirmation.
  // Do not revive a previously detected hash from memory after the user clears
  // the field; watcher-driven hashes are synchronized into these inputs.
  return mainVal;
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
  if (!norm) return null;
  if (getUsedTxHashSet(targetNet).has(norm)) return true;

  // Fail-closed: hash hanya boleh dipakai jika server secara eksplisit
  // mengonfirmasi bahwa hash belum tercatat di Orders.
  if (!isSheetsConfigured()) return null;
  try {
    const checkUrl = `${GOOGLE_SHEETS_WEBHOOK_URL}?txHash=${encodeURIComponent(norm)}&network=${encodeURIComponent(targetNet)}&_t=${Date.now()}`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    try {
      const res = await fetch(checkUrl, { signal: controller.signal, cache: "no-store" });
      if (!res.ok) return null;
      const data = await res.json();
      if (!data || typeof data !== "object") return null;
      if (data.used === true || data.exists === true || data.duplicate === true) {
        const respNet = String(data.network || "").toLowerCase();
        if (!respNet || respNet === targetNet) {
          markTxHashAsUsed(norm, targetNet);
          return true;
        }
        return null;
      }
      if (data.used === false || data.exists === false || data.duplicate === false) return false;
      return null;
    } finally {
      clearTimeout(timer);
    }
  } catch (e) {
    return null;
  }
}

function decodeMecTxAttribute_(value) {
  const raw = String(value ?? "").trim();
  if (!raw) return "";
  if (/^[A-Za-z0-9+/]+={0,2}$/.test(raw) && raw.length >= 4) {
    try {
      const decoded = atob(raw);
      const text = decodeURIComponent(Array.from(decoded, ch =>
        "%" + ch.charCodeAt(0).toString(16).padStart(2, "0")
      ).join(""));
      if (text && /^[\w .,:;@+\-/]+$/.test(text)) return text.trim();
    } catch (e) {}
  }
  return raw;
}

function parseNormalizedMecUnit(rawAmountStr) {
  if (rawAmountStr === undefined || rawAmountStr === null) return "";
  const rawStr = String(rawAmountStr).trim();
  if (!rawStr || rawStr === "-") return "";

  // Transaction events may contain several comma-separated coins.
  // Prefer the coin whose denomination explicitly identifies MEC.
  const parts = rawStr.split(",");
  const targetPart = parts.find((part) => /(?:umec|mec)/i.test(part)) || parts[0];

  const tokenMatch = targetPart.match(/^\s*([+-]?\d[\d.,]*(?:e[+-]?\d+)?)\s*(umec|mec)?\s*$/i);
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

  if (unitToken === "umec") {
    // Meta Earth mainnet documentation: 1 MEC = 1,000,000 umec (6 decimal places).
    num = num / 1e6;
  }
  // Explicit MEC and unitless values are already expressed in display MEC.
  // Do not apply an extra /100 conversion or guess an undocumented unit.

  if (!Number.isFinite(num) || num <= 0) return "";
  return Number(num.toFixed(8)).toString();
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
      .map((a) => String(a || "").trim().toLowerCase()).filter(Boolean)
  );
  if (!targetSet.size) return null;

  let sender = "";
  let recipient = "";
  let amountMec = "";

  const msgs = txItem?.body?.messages || txItem?.tx?.body?.messages || [];
  if (Array.isArray(msgs)) {
    for (const msg of msgs) {
      const toAddr = String(msg?.to_address || msg?.recipient || msg?.to || "").trim().toLowerCase();
      const fromAddr = String(msg?.from_address || msg?.sender || msg?.from || "").trim();
      if (!toAddr || !targetSet.has(toAddr)) continue;
      sender = fromAddr;
      recipient = toAddr;
      const coins = Array.isArray(msg?.amount) ? msg.amount
        : (msg?.amount && typeof msg.amount === "object" ? [msg.amount] : []);
      const mecCoin = coins.find(c => /^(?:u?mec)$/i.test(String(c?.denom || "")));
      if (mecCoin && mecCoin.amount !== undefined) {
        amountMec = parseNormalizedMecUnit(`${mecCoin.amount}${mecCoin.denom || ""}`);
      } else if (typeof msg?.amount === "string") {
        amountMec = parseNormalizedMecUnit(msg.amount);
      }
      if (amountMec) break;
    }
  }

  // ME Hub may expose events at the tx_response root, nested tx_result,
  // or inside execution logs depending on the REST/RPC response version.
  const eventSources = [
    respObj?.events,
    respObj?.tx_result?.events,
    respObj?.tx_response?.events,
    ...(Array.isArray(respObj?.logs) ? respObj.logs.map(log => log?.events) : [])
  ];
  const events = eventSources.filter(Array.isArray).flat();
  const candidates = [];
  for (const ev of events) {
    if (!["transfer", "coin_received", "message"].includes(String(ev?.type || ""))) continue;
    const attrs = Array.isArray(ev?.attributes) ? ev.attributes
      : (ev?.attributes && typeof ev.attributes === "object"
        ? Object.entries(ev.attributes).map(([key, value]) => ({ key, value })) : []);
    let evSender = "";
    let evRecipient = "";
    let evAmount = "";
    let evDenom = "";
    for (const attr of attrs) {
      const k = decodeMecTxAttribute_(attr?.key).toLowerCase();
      const v = decodeMecTxAttribute_(attr?.value);
      if (k === "sender" || k === "spender") evSender = v;
      if (k === "recipient" || k === "receiver" || k === "to") evRecipient = v.toLowerCase();
      if (k === "amount" || k === "coin") evAmount = v;
      if (k === "denom" || k === "denomination") evDenom = v;
    }
    if (!evRecipient || !targetSet.has(evRecipient)) continue;
    if (evSender && evSender.toLowerCase() === evRecipient) continue;
    if (evAmount && evDenom && !/(?:umec|mec)/i.test(evAmount)) evAmount += evDenom;
    if (!evAmount || !isMecDenomStr_(evAmount)) continue;
    const parsed = parseNormalizedMecUnit(evAmount);
    if (parsed) candidates.push({ type: ev.type, sender: evSender, recipient: evRecipient, amountMec: parsed });
  }

  if (candidates.length) {
    const best = candidates.find(c => c.type === "transfer" && c.sender) ||
      candidates.find(c => c.type === "coin_received") || candidates[0];
    if (!sender && best.sender) sender = best.sender;
    if (!recipient) recipient = best.recipient;
    if (!amountMec) amountMec = best.amountMec;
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
      // Accept the standard Cosmos REST envelope and common wrapped variants.
      const root = data?.data || data?.result || data;
      const resp = root?.tx_response || root?.txResponse ||
        (root && (root.txhash || root.txHash || root.height || root.code !== undefined) ? root : null);
      const txItem = root?.tx || data?.tx || root?.transaction || null;
      if (!resp) continue;

      const code = Number(resp?.code ?? resp?.tx_result?.code ?? 0);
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
        // Prefer the Tendermint HTTP GET endpoint first: browser CORS policies
        // often reject cross-origin JSON-RPC POST preflights.
        const rpcGetController = new AbortController();
        const rpcGetTimer = setTimeout(() => rpcGetController.abort(), 4500);
        try {
          const rpcGetUrl = `${rpcUrl}/tx?hash=${encodeURIComponent(hParam)}&prove=false`;
          const rpcGetRes = await fetch(rpcGetUrl, {
            method: "GET",
            signal: rpcGetController.signal,
            cache: "no-store"
          });
          if (rpcGetRes.ok) {
            const rpcGetJson = await rpcGetRes.json();
            const rpcGetResult = rpcGetJson?.result;
            if (rpcGetResult && (rpcGetResult.hash || rpcGetResult.tx_result)) {
              const rpcGetCode = Number(rpcGetResult?.tx_result?.code ?? 0);
              return {
                found: true,
                success: rpcGetCode === 0,
                code: rpcGetCode,
                source: "rpc_get",
                txResponse: {
                  txhash: hex64,
                  code: rpcGetCode,
                  events: rpcGetResult?.tx_result?.events || []
                },
                tx: null
              };
            }
          }
        } catch (e) {
        } finally {
          clearTimeout(rpcGetTimer);
        }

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
          isFaucet: false,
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

async function lookupIncomingMecFromSheetByHash(rawHash, isMainnetCtx, flowMode = "") {
  const clean = canonicalHashForStorage(rawHash);
  if (!clean) return "";
  const netScope = isMainnetCtx ? "MAINNET" : "TESTNET";
  // MEC Swap selalu memakai endpoint Web App yang sama dengan swap.html.
  // Jangan fallback ke webhook PPOB agar pencarian hash tidak tercampur.
  const endpoints = flowMode === "manual_exchange"
    ? [MEC_SWAP_SHEETS_WEBHOOK_URL]
    : (isSheetsConfigured() ? [GOOGLE_SHEETS_WEBHOOK_URL] : []);

  for (const endpointBase of endpoints) {
    if (!endpointBase) continue;
    const modes = ["recent_incoming"];
    for (const mode of modes) {
      const url = `${endpointBase}?mode=${encodeURIComponent(mode)}&network=${encodeURIComponent(netScope)}&txHash=${encodeURIComponent(clean)}&_t=${Date.now()}`;
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 5000);
      try {
        const res = await fetch(url, { signal: controller.signal, cache: "no-store" });
        if (!res.ok) continue;
        const data = await res.json();
        const rows = Array.isArray(data?.items) ? data.items
          : Array.isArray(data?.orders) ? data.orders
          : [data?.item || data?.order || data?.record || data];
        const found = rows.find(item =>
          item && canonicalHashForStorage(
            item.txHash || item.tx_hash || item.paymentReference || item.reference || item.refTx
          ) === clean
        );
        if (found) {
          const amount = found.actualSentMec || found.actual_sent_mec ||
            found.actualMecAmount || found.actual_mec_amount ||
            found.amountMec || found.amount_mec || found.sentMec ||
            found.sent_mec || found.mecDikirimAktualOnchain ||
            found.mec_dikirim_aktual_onchain ||
            found["MEC Dikirim (Aktual On-chain)"];
          const parsed = parseNormalizedMecUnit(amount);
          if (parsed) return parsed;
        }
      } catch (e) {
        // Try the next supported endpoint/mode.
      } finally {
        clearTimeout(timer);
      }
    }
  }
  return "";
}

async function syncActualSentMecFromInput(rawHash, flowMode = "") {
  const clean = normalizeTxHashInput(rawHash);
  if (!clean || isValidSimulatedTestnetHash(clean) || !isValidRealBlockchainTxHash(clean)) {
    setUnifiedTxState({ actualMecAmount: "" });
    return "";
  }
  const { isMainnet } = getActiveTxNetworkContext();
  let actualVal = await resolveActualSentMecForHash(clean, isMainnet);
  if (!actualVal) {
    actualVal = await lookupIncomingMecFromSheetByHash(clean, isMainnet, flowMode);
  }
  setUnifiedTxState({ actualMecAmount: actualVal || "" });
  return actualVal || "";
}

// Verifikasi transaksi mengikuti alur testnet secara konsisten untuk mainnet & testnet
async function verifyTransactionHashUnified(rawHash, isMainnetCtx) {
  isMainnetCtx = true;
  const clean = normalizeTxHashInput(rawHash);
  const netScope = "mainnet";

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
        : getMainnetExplorerTxUrl(hex64),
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

async function seedExistingIncomingHashes() {
  if (incomingTxScanInFlight) return false;
  incomingTxScanInFlight = true;
  try {
    const mainItems = await fetchRecentTransfersUnified(true, 20);
    mainItems.forEach((it) => seenTxSetByNet.mainnet.add(it.txHash));

    // Retired Testnet is marked seeded without making any network request.
    isBaselineSeededByNet.mainnet = true;
    isBaselineSeededByNet.testnet = true;
    isMainnetBaselineSeeded = true;
    isTestnetBaselineSeeded = true;
    return true;
  } finally {
    incomingTxScanInFlight = false;
  }
}

async function sendIncomingTxToGoogleSheets(txInfo) {
  if (!txInfo || !txInfo.txHash) return false;
  const normHash = canonicalHashForStorage(txInfo.txHash);
  const netScope = "mainnet";
  const isMatchingSwapSellOrder = Boolean(
    currentOrderContext &&
    currentOrderContext.flowMode === "manual_exchange" &&
    String(currentOrderContext.payAsset || "").toUpperCase() === "MEC" &&
    canonicalHashForStorage(currentOrderContext.txHash) === normHash
  );
  const webhookUrl = isMatchingSwapSellOrder
    ? MEC_SWAP_SHEETS_WEBHOOK_URL
    : GOOGLE_SHEETS_WEBHOOK_URL;
  if (!normHash || !webhookUrl || (!isMatchingSwapSellOrder && !isSheetsConfigured())) return false;

  const dedupKey = `${isMatchingSwapSellOrder ? "manual_exchange" : "shared"}:${netScope}:${normHash}`;
  if (reportedIncomingTxSet.has(dedupKey)) return false;
  reportedIncomingTxSet.add(dedupKey);

  const isMainnet = true;
  let resolvedAmount = String(txInfo.amountMec || "").trim();
  if (!resolvedAmount && extractHex64Hash(normHash)) {
    resolvedAmount = await resolveActualSentMecForHash(normHash, isMainnet);
  }

  const payload = {
    eventType: "incoming_tx",
    sheet: "TX_MEC_INCOMING",
    timestamp: new Date().toISOString(),
    orderId: isMatchingSwapSellOrder ? currentOrderContext.orderId : "",
    txHash: normHash,
    explorerUrl: getMainnetExplorerTxUrl(normHash),
    senderAddress: txInfo.sender || "",
    recipientAddress: txInfo.recipient || getMerchantAddressForContext(isMainnet),
    merchantAddress: getMerchantAddressForContext(isMainnet),
    amountMec: resolvedAmount,
    actualSentMec: resolvedAmount,
    sentMec: resolvedAmount,
    network: netScope,
    chainId: LOCKED_MAINNET_CHAIN_ID,
    flowMode: isMatchingSwapSellOrder ? "manual_exchange" : "mainnet_flow",
    isFaucet: Boolean(txInfo.isFaucet)
  };

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    try {
      await fetch(webhookUrl, {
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

let incomingTxScanInFlight = false;

async function pollIncomingTxInBackground() {
  if (document.hidden || incomingTxScanInFlight) return;
  const { isMainnet, scope } = getActiveTxNetworkContext();
  if (!isBaselineSeededByNet[scope]) return;
  if (isIncomingTxLocked && txHashState.raw) {
    stopIncomingMecWatcher();
    return;
  }

  const mainInput = document.getElementById("manualTxHash");
  const userTypedManual = mainInput && mainInput.value.trim() && mainInput.dataset.autoDetected !== "1";
  if (userTypedManual) return;

  incomingTxScanInFlight = true;
  try {
    const usedSet = getUsedTxHashSet(scope);
    const seenSet = seenTxSetByNet[scope];
    const transfers = await fetchRecentTransfersUnified(isMainnet, 10);

    const freshItem = transfers.find(
      (it) => it.txHash && !seenSet.has(it.txHash) && !usedSet.has(it.txHash)
    );
    if (!freshItem) return;

    seenSet.add(freshItem.txHash);
    applyDetectedTransferToUnifiedState(freshItem, isMainnet, true);
    renderWatcherState(true);
    stopIncomingMecWatcher();
  } finally {
    incomingTxScanInFlight = false;
  }
}

async function scanIncomingMecNow(forceUnlock = false) {
  if (incomingTxScanInFlight) return false;
  incomingTxScanInFlight = true;
  try {
    const { isMainnet, scope } = getActiveTxNetworkContext();
    const currentInputVal = normalizeTxHashInput(getResolvedTxHash());

    if (forceUnlock) {
      isIncomingTxLocked = false;
      seenTxSetByNet[scope].clear();
    }

    const usedSet = getUsedTxHashSet(scope);
    const transfers = await fetchRecentTransfersUnified(isMainnet, 10);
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
    return true;
  } finally {
    incomingTxScanInFlight = false;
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
  }, 10000);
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

  ["manualTxHash"].forEach((id) => {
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
    if (isStablecoinMode && selectedStablecoinDirection === "sell") {
      const statusEl = document.getElementById("mecHashVerificationStatus");
      const amountEl = document.getElementById("mecHashActualAmount");
      const metaEl = document.getElementById("mecHashVerificationMeta");
      if (statusEl) statusEl.textContent = currentLang === "en" ? "Waiting for transaction hash" : "Menunggu Tx Hash";
      if (amountEl) amountEl.textContent = "—";
      if (metaEl) metaEl.textContent = currentLang === "en" ? "Paste a Mainnet transaction hash to read the actual MEC transfer amount." : "Tempel Tx Hash Mainnet untuk membaca jumlah MEC yang benar-benar ditransfer.";
    }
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
  if (isStablecoinMode && selectedStablecoinDirection === "sell") {
    verifyMecSwapHashPreview(clean);
  } else {
    syncActualSentMecFromInput(clean);
  }
}

function handleManualTxHashInput(inputEl) {
  if (!inputEl) return;
  if (isStablecoinMode && selectedStablecoinDirection === "buy" && selectedBuyPaymentRoute === "BINANCE_UID") {
    inputEl.dataset.autoDetected = "0";
    return;
  }
  handleUnifiedTxHashInput(inputEl.value, "manualTxHash");
}
 
// SELL MEC hash preview: cek format saja. Status tetap menunggu pemeriksaan admin.
async function verifyMecSwapHashPreview(rawHash) {
  const statusEl = document.getElementById("mecHashVerificationStatus");
  const amountEl = document.getElementById("mecHashActualAmount");
  const metaEl = document.getElementById("mecHashVerificationMeta");
  if (!statusEl || !amountEl || !metaEl) return null;

  const clean = extractHex64Hash(rawHash);
  const requestId = (Number(window.__mecSwapHashPreviewRequest || 0) + 1);
  window.__mecSwapHashPreviewRequest = requestId;

  setUnifiedTxState({ sender: "", recipient: "", actualMecAmount: "" });
  amountEl.textContent = "—";
  if (!clean) {
    statusEl.textContent = currentLang === "en" ? "Invalid transaction hash" : "Format Tx Hash tidak valid";
    metaEl.textContent = currentLang === "en" ? "Enter a valid 64-character transaction hash." : "Masukkan Tx Hash valid sebanyak 64 karakter.";
    renderWatcherState(false);
    return null;
  }

  statusEl.textContent = currentLang === "en" ? "Hash received — Pending Review" : "Hash diterima — Menunggu Verifikasi";
  metaEl.textContent = currentLang === "en"
    ? "Your order can be submitted. The transaction will be checked before USDT/USDC is paid."
    : "Pesanan dapat dikirim. Transaksi akan diperiksa sebelum USDT/USDC dibayarkan.";
  renderWatcherState(true);
  return {
    ok: true,
    verified: false,
    pendingMainnetVerification: true,
    txHash: clean
  };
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
  const keepStablecoin = isStablecoinMode;

  if (btnEl) btnEl.disabled = true;

  try {
    syncMecPriceByUtc();
    await fetchLiveUsdToIdr(true);

    const isManualMecSellOrder = Boolean(
      currentOrderContext &&
      currentOrderContext.flowMode === "manual_exchange" &&
      String(currentOrderContext.payAsset || "").toUpperCase() === "MEC"
    );
    const isNewSwapSell = keepStablecoin &&
      selectedStablecoinDirection === "sell" &&
      !currentOrderContext;

    if (keepMethod === "mepass") {
      if (isManualMecSellOrder && currentOrderContext.txHash) {
        // Once an order exists, refresh only that order's hash. Never replace it
        // with another customer's newer incoming transfer.
        const orderHash = currentOrderContext.txHash;
        const actualAmount = (await syncActualSentMecFromInput(orderHash, "manual_exchange")) || currentOrderContext.actualSentMec || txHashState.actualMecAmount || "";
        if (actualAmount) {
          await sendIncomingTxToGoogleSheets({
            txHash: orderHash,
            sender: txHashState.sender || detectedSenderAddress || "",
            recipient: txHashState.recipient || LOCKED_MERCHANT_ADDRESS,
            amountMec: actualAmount,
            network: "mainnet"
          });
          const actualPatch = { actualSentMec: actualAmount };
          const localUpdated = updateOrderInHistory(currentOrderContext.orderId, actualPatch);
          currentOrderContext = {
            ...currentOrderContext,
            ...(localUpdated || {}),
            ...actualPatch
          };
          showReceipt(currentOrderContext);
        }
      } else if (!keepStablecoin || isNewSwapSell) {
        // PPOB and a new SELL MEC session may discover a fresh incoming transfer.
        // BUY MEC orders are paid in stablecoins and must not scan ME Network.
        await scanIncomingMecNow(true);
      }
    }

    if (currentOrderContext && currentOrderContext.orderId) {
      const remote = await fetchOrderStatusFromSheets(
        currentOrderContext.orderId,
        currentOrderContext.flowMode || ""
      );
      if (remote && remote.found) {
        const isDone = isCompletedOrderStatus(remote.status, remote.token);
        const tokenText = String(remote.token || "").trim();
        const remoteDetails = { ...(remote.details || {}) };
        if (!String(remoteDetails.actualSentMec || "").trim()) {
          remoteDetails.actualSentMec = currentOrderContext.actualSentMec || "";
        }
        const patched = updateOrderInHistory(currentOrderContext.orderId, {
          ...remoteDetails,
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
function getDynamicCategoryLabels(productObj = null, productNameStr = "") {
  if (isStablecoinMode) return getStablecoinDynamicCategoryLabels();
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

  const rateSourceDisplay = currentLang === "en" ? "ElsGlobal reference rate" : "Kurs acuan ElsGlobal";
  safeSetText("rateSourceBadge", currentLang === "en" ? "USD–IDR Live API by ElsGlobal" : "Kurs USD–IDR Live API ElsGlobal");
  safeSetVal("usdIdrOverride", formatIdr(usdIdr));
  safeSetText("sumMecDate", formattedToday);
  safeSetText("mecDailyDateLabel", formattedToday);
  safeSetVal("mecDailyIdrValue", formatIdr(mecIdrRate));
  safeSetText("sumMecUsd", `USD ${mecUsd.toFixed(2)}`);
  const desktopRateEl = document.getElementById("sumUsdIdrDesktop");
  const mobileRateEl = document.getElementById("sumUsdIdrMobile");
  const rateDisplayText = `${formatIdr(usdIdr)} · ${rateSourceDisplay}`;
  if (desktopRateEl) desktopRateEl.textContent = rateDisplayText;
  if (mobileRateEl) mobileRateEl.textContent = rateDisplayText;
  safeSetText("sumMecIdr", `≈ ${formatIdr(mecIdrRate)} / ${sym}`);
  const mobilePriceHeading = document.getElementById("mobileMecPriceHeading");
  const mobilePriceUsd = document.getElementById("mobileMecPriceUsd");
  const mobilePriceIdr = document.getElementById("mobileMecPriceIdr");
  const mobilePriceNote = document.getElementById("mobileMecPriceNote");
  if (mobilePriceHeading) {
    mobilePriceHeading.textContent = currentLang === "en" ? "TODAY’S MEC PRICE" : "HARGA MEC HARI INI";
  }
  if (mobilePriceUsd) mobilePriceUsd.textContent = `USDT ${mecUsd.toFixed(2)} / MEC`;
  if (mobilePriceIdr) mobilePriceIdr.textContent = `${formatIdr(mecIdrRate)} / MEC`;
  if (mobilePriceNote) {
    mobilePriceNote.textContent = currentLang === "en"
      ? "USDT and USDC follow today’s MEC price."
      : "Harga USDT dan USDC mengikuti harga MEC hari ini.";
  }
  const desktopPriceNote = document.getElementById("desktopMecPriceNote");
  if (desktopPriceNote) desktopPriceNote.textContent = currentLang === "en"
    ? "USDT follows today’s MEC price; the IDR value is calculated using the latest USD–IDR exchange rate."
    : "USDT mengikuti harga MEC hari ini; nilai Rupiah dihitung dari kurs USD–IDR terkini.";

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
    finalMecToSend = updateStablecoinSwapSummary({ safeSetText, toggleRow, mecUsd, sym });
  } else {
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
          ? `${(mecUsd > 0 ? (Number(document.getElementById("buyUsdtAmountInput")?.value) || 0) * mecUsd / (1 - FIXED_STABLECOIN_MARGIN_RATE) : 0).toFixed(4)} ${selectedStablecoinAsset}`
          : `${finalMecToSend} ${sym}`)
  );

  // Shared checkout delegates swap-specific address and QR rules to the swap runtime.
  const swapPayment = isStablecoinMode ? getStablecoinCheckoutPaymentDetails() : null;
  const addr = swapPayment ? swapPayment.address : getMerchantAddress();
  safeSetText("merchantAddrDisplay", addr);
  const qrBox = document.querySelector("#merchantQrImg")?.closest(".qr-box");
  if (qrBox) qrBox.classList.toggle("hidden-ui", Boolean(swapPayment?.hideQr));
  updateMerchantQrImage(swapPayment ? swapPayment.qrAddress : addr);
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
  const isEnglish = currentLang === "en";
  const isJisdor = source === "BI_CURRENT" || source === "BI_STALE";
  const sourceText = isJisdor
    ? (source === "BI_STALE"
      ? (isEnglish ? "Bank Indonesia Central bank rate" : "Kurs pusat Bank Indonesia")
      : (isEnglish ? "Bank Indonesia Central bank rate" : "Kurs pusat Bank Indonesia"))
    : (isEnglish ? "ElsGlobal reference rate" : "Kurs acuan ElsGlobal");
  return `${formatIdr(rate)} • ${sourceText}`;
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

  // Update the visible rate field immediately, independently of summary rendering.
  const rateInput = document.getElementById("usdIdrOverride");
  if (rateInput) {
    rateInput.type = "text";
    rateInput.value = formatIdr(liveUsdIdr);
    rateInput.readOnly = true;
  }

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

  // A summary rendering issue must not prevent the rate/status display
  // from being finalized.
  try { updateSummary(); } catch (_) {}
  return true;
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

const USD_IDR_SHARED_API_URL = "/data/usd-idr.json";

async function fetchLiveUsdToIdr(forceRefresh = false) {
  if (isFetchingUsdIdr) return;
  isFetchingUsdIdr = true;
  const syncEl = document.getElementById("rateLastSyncText");
  if (syncEl && !liveUsdIdr) syncEl.textContent = t("rateSyncChecking");
  try {
    const result = await window.ElsUsdIdr.getRate({ force: Boolean(forceRefresh) });
    setUsdIdrState(result.rate, result.source, result.updatedAt, false);
  } catch (_) {
    const result = window.ElsUsdIdr.getCachedRate();
    setUsdIdrState(result.rate, result.source, result.updatedAt, false);
  } finally {
    // Never leave the customer-facing status at "checking..." indefinitely.
    if (!liveUsdIdr) {
      try {
        const fallback = window.ElsUsdIdr.getCachedRate();
        setUsdIdrState(fallback.rate, fallback.source, fallback.updatedAt, false);
      } catch (_) {
        const fallbackRate = Number(window.ElsUsdIdr && window.ElsUsdIdr.fallbackRate) || FALLBACK_USD_IDR;
        const rateInput = document.getElementById("usdIdrOverride");
        const status = document.getElementById("rateLastSyncText");
        if (rateInput) rateInput.value = formatIdr(fallbackRate);
        if (status) status.textContent = formatSyncStatusText(fallbackRate, "BI_FALLBACK", Date.now());
      }
    }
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

function translateOrderStatus(status) {
 const raw=String(status||"").trim(); if(currentLang!=="en") return raw||t("statusPending");
 const labels={MENUNGGU_PEMBAYARAN:"AWAITING_PAYMENT",MENUNGGU_VERIFIKASI:"AWAITING_VERIFICATION",JUMLAH_KURANG:"INSUFFICIENT_AMOUNT",KURANG_BAYAR:"UNDERPAID",PERLU_PENINJAUAN:"REQUIRES_REVIEW",TERVERIFIKASI:"VERIFIED",PAYOUT_DIPROSES:"PAYOUT_PROCESSING",SELESAI:"COMPLETED",PAYOUT_GAGAL:"PAYOUT_FAILED"};
 return labels[raw.toUpperCase()]||raw||t("statusPending");
}
function translateHistoryProductName(value) {
  const raw = String(value || "").trim();
  if (currentLang !== "en") return raw;
  const labels = {
    "Pembelian MEC dengan Rupiah": "MEC Purchase (IDR)",
    "Pembelian MEC Rupiah": "MEC Purchase (IDR)"
  };
  return labels[raw] || raw;
}
function translateHistorySyncText(value) {
 const raw=String(value||"").trim(); if(!raw||currentLang!=="en") return raw;
 const labels={"Terverifikasi & Terkirim":"Verified & Sent","Terverifikasi":"Verified","Terkirim ke Antrean Proses":"Sent to Processing Queue","Mode Lokal":"Local Mode","Riwayat Tersimpan":"Saved History","Status diperbarui dari laporan admin":"Status updated from admin report","Status diperoleh dari laporan pesanan ElsGlobal":"Status retrieved from ElsGlobal order report","Pesanan dicatat; menunggu pemeriksaan admin":"Order recorded; awaiting admin review","Menunggu pemeriksaan admin":"Awaiting admin review","Menunggu data admin":"Awaiting admin data","Belum dikirim":"Not sent yet"};
 return labels[raw]||raw;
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
    const badgeText = isDone ? t("statusDone") : translateOrderStatus(item.orderStatus);
    const badgeColor = isDone ? "#6ee7b7" : "#fcd34d";
    const isMecPurchase = item.flowMode === "manual_fiat_purchase";
    const isManualMecSell = item.flowMode === "manual_exchange" && item.payAsset === "MEC";
    const tokenLine = isMecPurchase
      ? `<div class="history-token-preview">${escapeHtml(currentLang === "en" ? "Estimated:" : "Estimasi:")} <strong>${escapeHtml(item.tokenAmount || "-")} MEC</strong> · ${escapeHtml(currentLang === "en" ? "Actual MEC sent:" : "MEC dikirim aktual:")} <strong>${escapeHtml(item.actualSentMec || (isDone ? (currentLang === "en" ? "Awaiting admin data" : "Menunggu data admin") : (currentLang === "en" ? "Not sent yet" : "Belum dikirim")))}</strong></div>`
      : (isManualMecSell
        ? `<div class="history-token-preview">${escapeHtml(currentLang === "en" ? "Actual MEC received on-chain:" : "MEC aktual diterima on-chain:")} <strong>${escapeHtml(item.actualSentMec || (currentLang === "en" ? "Not readable yet" : "Belum terbaca"))} MEC</strong></div>`
        : (item.voucherToken
          ? `<div class="history-token-preview">${escapeHtml(t("receiptTokenLabel"))} <strong>${escapeHtml(item.voucherToken)}</strong></div>`
          : `<div class="history-token-preview" style="color:#fcd34d;">${escapeHtml(t("receiptTokenLabel"))} ${escapeHtml(t("statusProcessingShort"))}</div>`));
    const syncShort = translateHistorySyncText(item.syncText) || (item.sentToSheets ? t("syncQueue") : t("syncLocal"));

    return `
      <div class="history-item" data-history-order="${escapeHtml(item.orderId)}" tabindex="0" role="group" aria-label="${escapeHtml(t("historyViewReceipt"))}: ${escapeHtml(item.orderId)}">
        <div><strong>${escapeHtml(item.orderId)}</strong> • ${escapeHtml(translateHistoryProductName(item.productName))} (${escapeHtml(item.tokenAmount)} ${escapeHtml(item.symbol)})</div>
        <div>${escapeHtml(t("receiptTarget"))} ${escapeHtml(item.customerId)} • ${escapeHtml(t("historyStatusLabel"))}: <strong style="color:${badgeColor};">${escapeHtml(badgeText)}</strong> • ${escapeHtml(syncShort)}</div>
        ${tokenLine}
        <div class="history-foot">
          <span style="color:var(--muted);font-size:10.5px;">${escapeHtml(item.timeLabel || "")}</span>
          <button type="button" class="btn-history-view" onclick="event.stopPropagation(); openHistoryOrder('${escapeHtml(item.orderId)}')">${escapeHtml(t("historyViewReceipt"))} ${escapeHtml(t("historyViewToken"))}</button>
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
  // The main checkout receipt is hidden in the Activity History view.
  // Render a dedicated receipt inside the visible history panel instead.
  showReceipt(found, "historyReceiptBox");
  if (!isCompletedOrderStatus(found.orderStatus, found.voucherToken)) {
    startOrderStatusPolling(found.orderId);
  }
  const box = document.getElementById("historyReceiptBox");
  if (box) box.scrollIntoView({ behavior: "smooth", block: "nearest" });
}

// Make the complete transaction card open its receipt on desktop and mobile.
const historyListHost = document.getElementById("historyList");
if (historyListHost && !historyListHost.dataset.clickHandlerReady) {
  historyListHost.dataset.clickHandlerReady = "true";
  historyListHost.addEventListener("click", (event) => {
    const card = event.target.closest(".history-item[data-history-order]");
    if (!card || !historyListHost.contains(card)) return;
    event.preventDefault();
    openHistoryOrder(card.getAttribute("data-history-order"));
  });
  historyListHost.addEventListener("keydown", (event) => {
    const card = event.target.closest(".history-item[data-history-order]");
    if (!card || event.target !== card || (event.key !== "Enter" && event.key !== " ")) return;
    event.preventDefault();
    openHistoryOrder(card.getAttribute("data-history-order"));
  });
}

function stopOrderStatusPolling() {
  if (statusPollTimer) {
    clearInterval(statusPollTimer);
    statusPollTimer = null;
  }
  statusPollCheck = null;
}

async function fetchOrderStatusFromSheets(orderId, flowMode = "") {
  if (!orderId) return null;

  const localOrder = getOrderHistoryList().find(
    item => String(item.orderId || "").toUpperCase() === String(orderId).toUpperCase()
  );
  const resolvedMode = flowMode || localOrder?.flowMode ||
    (currentOrderContext?.orderId === orderId ? currentOrderContext.flowMode : "");
  const endpointBases = resolvedMode === "manual_exchange"
    ? [MEC_SWAP_SHEETS_WEBHOOK_URL]
    : (resolvedMode
      ? [GOOGLE_SHEETS_WEBHOOK_URL]
      : [MEC_SWAP_SHEETS_WEBHOOK_URL, GOOGLE_SHEETS_WEBHOOK_URL]);

  for (const endpointBase of endpointBases) {
    if (!endpointBase) continue;
    if (endpointBase === GOOGLE_SHEETS_WEBHOOK_URL && !isSheetsConfigured()) continue;

    const endpoint = resolvedMode === "manual_exchange"
      ? `${endpointBase}?action=status&orderId=${encodeURIComponent(orderId)}&_t=${Date.now()}`
      : `${endpointBase}?orderId=${encodeURIComponent(orderId)}&_t=${Date.now()}`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    try {
      const res = await fetch(endpoint, { signal: controller.signal, cache: "no-store" });
      if (!res.ok) continue;

      const data = await res.json();
      if (!data || data.ok === false || data.found === false) continue;

      const row = Array.isArray(data.orders)
        ? data.orders.find(r =>
            String(r.orderId || r.Order_ID || r.order_id || "").trim().toUpperCase() === String(orderId).toUpperCase()
          )
        : (data.order || data.record || data);
      if (!row || typeof row !== "object") continue;

      const first = (...values) => {
        for (const value of values) {
          if (value !== undefined && value !== null && String(value).trim() !== "") return value;
        }
        return "";
      };
      const statusVal = String(first(row.orderStatus, row.status, row.Status, row.statusLabel)).trim();
      const tokenVal = String(first(row.voucherToken, row.token, row.sn, row.Token, row.SN, row.Kode_Token, row.kodeToken)).trim();
      const details = {
        orderId: String(first(row.orderId, row.Order_ID, row.order_id, orderId)).trim(),
        timeLabel: first(row.timeLabel, row.timestamp, row.createdAt, row.created_at, row.waktu, row.Waktu),
        customerId: first(row.customerId, row.target, row.destination, row.nomorTujuan, row.nomor_tujuan),
        productName: first(row.productName, row.product, row.product_name, row.Produk, row.produk),
        displayPriceIdr: first(row.displayPriceIdr, row.priceIdr, row.hargaTagihanIdr, row.harga_tagihan_idr, row.productPriceIdr),
        effectiveTotalIdr: first(row.effectiveTotalIdr, row.totalEfektifIdr, row.total_efektif_idr),
        mecUsdPrice: first(row.mecUsdPrice, row.hargaMecUsd, row.harga_mec_usd),
        usdIdrRate: first(row.usdIdrRate, row.kursUsdIdr, row.kurs_usd_idr),
        tokenAmount: first(row.tokenAmount, row.nominalMec, row.redemptionAmount, row.nominal_mec, row.amount),
        actualSentMec: first(row.actualSentMec, row.actualMecSent, row.actual_mec_sent, row.actual_sent_mec, row.actualMecAmount, row.actual_mec_amount, row.sentMec, row.sent_mec, row.mecDikirimAktualOnchain, row.mec_dikirim_aktual_onchain, row["MEC Dikirim (Aktual On-chain)"], row.mecDikirim, row.mec_dikirim),
        verificationStatus: first(row.verificationStatus, row.verification_status, row.Status_Verifikasi),
        actualVerified: row.actualVerified === true || String(row.actualVerified || "").toLowerCase() === "true" ||
          String(first(row.verificationStatus, row.verification_status)).toUpperCase() === "TX_MAINNET_TERVERIFIKASI",
        symbol: first(row.symbol, row.tokenSymbol, row.token_symbol),
        methodLabel: first(row.methodLabel, row.paymentMethod, row.method, row.metodePembayaran, row.metode_pembayaran),
        merchantAddress: first(row.merchantAddress, row.merchant_address, row.merchant, row.alamatMerchant),
        senderAddress: first(row.senderAddress, row.sender_address, row.payerAddress, row.payer_address),
        txHash: first(row.txHash, row.paymentReference, row.tx_hash, row.txRef, row.reference, row.refTx),
        payerName: first(row.payerName, row.payer_name, row.namaPengirim),
        payerAccount: first(row.payerAccount, row.payer_account, row.rekeningPengirim),
        flowMode: first(row.flowMode, row.flow_mode, row.flowType),
        voucherToken: tokenVal
      };
      const hasDetails = Object.entries(details).some(([key, value]) => key !== "orderId" && value !== "");
      return {
        found: Boolean(data.found || statusVal || tokenVal || details.orderId),
        status: statusVal,
        token: tokenVal,
        details: hasDetails ? details : {}
      };
    } catch (e) {
      continue;
    } finally {
      clearTimeout(timer);
    }
  }
  return null;
}
function startOrderStatusPolling(orderId) {
  stopOrderStatusPolling();
  if (!orderId) return;

  let requestInFlight = false;
  const checkOnce = async () => {
    if (requestInFlight || document.visibilityState !== "visible") return;
    requestInFlight = true;
    try {
      const result = await fetchOrderStatusFromSheets(orderId, currentOrderContext?.orderId === orderId ? currentOrderContext.flowMode : "");
      if (!result || !result.found) return;

      const isDone = isCompletedOrderStatus(result.status, result.token);
      const cleanToken = result.token || (isDone ? t("receiptTokenFallback") : "");
      const localOrder = getOrderHistoryList().find(item => item.orderId === orderId);
      // A status-only Apps Script response often contains empty detail columns.
      // Never let those blanks erase the complete order data already saved locally.
      const remoteDetailsRaw = { ...(result.details || {}) };
      const remoteDetails = Object.fromEntries(
        Object.entries(remoteDetailsRaw).filter(([key, value]) =>
          key === "orderId" || (value !== undefined && value !== null && String(value).trim() !== "")
        )
      );
      const updatedItem = updateOrderInHistory(orderId, {
        ...remoteDetails,
        orderStatus: isDone ? "SELESAI" : (result.status || "MENUNGGU_VERIFIKASI"),
        voucherToken: cleanToken || localOrder?.voucherToken || "",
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
  statusPollTimer = setInterval(checkOnce, 5000);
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
  const remote = await fetchOrderStatusFromSheets(orderId, localMatch?.flowMode || "");
  if (remote && remote.found && isCompletedOrderStatus(remote.status, remote.token)) {
    const details = remote.details || {};
    const keepValue = (remoteValue, localValue, fallback = "") => {
      const value = remoteValue === undefined || remoteValue === null ? "" : String(remoteValue).trim();
      return value && value !== "-" ? remoteValue : (localValue || fallback);
    };
    const recoveredOrder = {
      ...(localMatch || {}),
      orderId,
      customerId: keepValue(details.customerId, localMatch?.customerId, "-"),
      productName: keepValue(details.productName, localMatch?.productName, t("defaultProductCategory")),
      displayPriceIdr: keepValue(details.displayPriceIdr, localMatch?.displayPriceIdr, "-"),
      effectiveTotalIdr: keepValue(details.effectiveTotalIdr, localMatch?.effectiveTotalIdr, ""),
      mecUsdPrice: keepValue(details.mecUsdPrice, localMatch?.mecUsdPrice, ""),
      usdIdrRate: keepValue(details.usdIdrRate, localMatch?.usdIdrRate, ""),
      tokenAmount: keepValue(details.tokenAmount, localMatch?.tokenAmount, "-"),
      actualSentMec: keepValue(details.actualSentMec, localMatch?.actualSentMec, ""),
      symbol: keepValue(details.symbol, localMatch?.symbol, getTokenSymbol()),
      merchantAddress: keepValue(details.merchantAddress, localMatch?.merchantAddress, getMerchantAddress()),
      methodLabel: keepValue(details.methodLabel, localMatch?.methodLabel, "ME Pass / Web3"),
      senderAddress: keepValue(details.senderAddress, localMatch?.senderAddress, ""),
      txHash: keepValue(details.txHash, localMatch?.txHash, "-"),
      timeLabel: keepValue(details.timeLabel, localMatch?.timeLabel, new Date().toLocaleString(getDateLocale())),
      flowMode: keepValue(details.flowMode, localMatch?.flowMode, ""),
      orderStatus: "SELESAI",
      voucherToken: remote.token || details.voucherToken || localMatch?.voucherToken || t("receiptTokenFallback"),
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
    `${t("receiptProduct")} ${translateHistoryProductName(item.productName)}`,
    `${t("receiptAmount")} ${item.tokenAmount} ${item.symbol}`,
    `${t("receiptRefTx")} ${item.txHash || "-"}`,
    `${t("historyStatusLabel")} ${isCompletedOrderStatus(item.orderStatus, item.voucherToken) ? t("statusDone") : translateOrderStatus(item.orderStatus)}`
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

function showReceipt(data, targetBoxId = "receiptBox") {
  const box = document.getElementById(targetBoxId);
  if (!box) return;
  const isDone = isCompletedOrderStatus(data.orderStatus, data.voucherToken);
  const isSim = Boolean(data.isSimulated);

  const rawSync = String(data.syncText || "").trim();
  const displaySyncText = translateHistorySyncText(rawSync) || t("syncLocal");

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
    : (isInsufficient ? t("statusInsufficientAmount") : translateOrderStatus(data.orderStatus));

  const isMecPurchase = data.flowMode === "manual_fiat_purchase";
  const tokenBlockHtml = isMecPurchase
    ? `<div class="token-highlight"><strong>${escapeHtml(currentLang === "en" ? "MEC Purchase (IDR)" : "Pembelian MEC Rupiah")}</strong><br><span style="font-size:13px;color:#6ee7b7;font-weight:800;">${escapeHtml(data.actualSentMec || (isDone ? (currentLang === "en" ? "Waiting for actual amount from admin" : "Menunggu jumlah aktual dari admin") : (currentLang === "en" ? "Not sent yet" : "Belum dikirim"))) }${data.actualSentMec ? " MEC" : ""}</span><br><span style="font-size:11px;color:#cbd5e1;">${escapeHtml(currentLang === "en" ? "Order estimate:" : "Estimasi pesanan:")} ${escapeHtml(data.tokenAmount || "-")} MEC</span></div>`
    : (isDone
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
    `);

  const senderRowHtml = data.senderAddress
    ? `<div><strong>${escapeHtml(t("receiptSender"))}</strong> <code>${escapeHtml(data.senderAddress)}</code></div>`
    : "";

  const actualSentSymbol = data.flowMode === "manual_exchange" && data.payAsset === "MEC"
    ? "MEC"
    : (data.symbol || "MEC");
  const isManualMecSellOrder = data.flowMode === "manual_exchange" &&
    String(data.payAsset || "").toUpperCase() === "MEC";
  const actualSentRowHtml = isManualMecSellOrder
    ? `<div><strong>${currentLang === "en" ? "Actual MEC Sent (Mainnet):" : "MEC Aktual Dikirim (Mainnet):"}</strong> <span style="color:${data.actualSentMec ? "#6ee7b7" : "#fcd34d"};font-weight:700;">${data.actualSentMec ? `${escapeHtml(data.actualSentMec)} ${escapeHtml(actualSentSymbol)}` : (currentLang === "en" ? "Awaiting Mainnet transaction verification" : "Menunggu verifikasi transaksi Mainnet")}</span></div>`
    : "";

  const explorerHref = extractHex64Hash(data.txHash)
    ? getMainnetExplorerTxUrl(data.txHash)
    : LOCKED_MAINNET_EXPLORER_URL;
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
    <div><strong>${escapeHtml(t("receiptProduct"))}</strong> ${escapeHtml(translateHistoryProductName(data.productName))}</div>
    <div><strong>${escapeHtml(t("receiptProductLabel"))}</strong> ${isMecPurchase ? escapeHtml(new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", maximumFractionDigits: 0 }).format(Number(data.displayPriceIdr || 0))) : escapeHtml(data.displayPriceIdr)}</div>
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
  // PPOB options belong to the homepage, not the standalone swap page.
  if (window.location.pathname.toLowerCase().endsWith("/swap.html")) {
    window.location.href = "./index.html?view=services";
    return;
  }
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
  const swapBox = document.getElementById("stablecoinSwapBox");
  const isStandaloneSwapPage = Boolean(swapBox);
  isStablecoinMode = isStandaloneSwapPage;
  if (swapBox) swapBox.classList.toggle("show", isStandaloneSwapPage);
  setCheckoutPlacement(isStandaloneSwapPage);
  if (!isStandaloneSwapPage) resetIncomingWatcherBaseline();
  const box = document.getElementById("receiptBox");
  if (box) {
    box.className = "receipt";
    box.innerHTML = "";
  }
  updateSummary();
  if (!isStandaloneSwapPage) startIncomingMecWatcher();
}

// All order types use the same production Google Sheets receiver.
const MEC_SWAP_SHEETS_WEBHOOK_URL = GOOGLE_SHEETS_WEBHOOK_URL;

// Webhook order submission
async function sendOrderToGoogleSheets(payload) {
  // Samakan amplop laporan semua pesanan dengan format Beli MEC Rupiah.
  // Data khusus tiap produk tetap dipertahankan di dalam payload.
  const orderPayload = {
    ...payload,
    action: "create_order",
    eventType: "order",
    sheet: "Orders"
  };
  const isMecSwapOrder = Boolean(
    payload && String(payload.flowMode || "").trim() === "manual_exchange"
  );
  const webhookUrl = isMecSwapOrder
    ? MEC_SWAP_SHEETS_WEBHOOK_URL
    : GOOGLE_SHEETS_WEBHOOK_URL;

  if (!webhookUrl || (!isMecSwapOrder && !isSheetsConfigured())) {
    return { sent: false, reason: t("syncLocal") };
  }

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    try {
      await fetch(webhookUrl, {
        method: "POST",
        mode: "no-cors",
        headers: { "Content-Type": "text/plain;charset=utf-8" },
        body: JSON.stringify(orderPayload),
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

// Main payment confirmation & submission workflow (Mainnet address/QR + Testnet flow)

async function processPayment() {
  if (isStablecoinMode) {
    await processStablecoinSwapPayment();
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
  if (alreadyUsed !== false) {
    const isDuplicate = alreadyUsed === true;
    showElsAlert(
      isDuplicate
        ? (currentLang === "en" ? "Tx Hash Already Used" : "Tx Hash Sudah Pernah Dipakai")
        : (currentLang === "en" ? "Transaction Check Temporarily Unavailable" : "Pemeriksaan Tx Hash Sementara Tidak Tersedia"),
      isDuplicate
        ? (currentLang === "en"
          ? "This Tx Hash has already been recorded on a previous order. Please send a new MEC transfer and use a Tx Hash that has never been used before."
          : "Tx Hash ini sudah pernah tercatat pada pesanan sebelumnya, termasuk dari perangkat lain. Kirim transfer MEC baru dan gunakan Tx Hash yang belum pernah dipakai.")
        : (currentLang === "en"
          ? "We could not confirm this Tx Hash against the order history. Your order has not been submitted. Please try again in a few moments."
          : "Riwayat Tx Hash belum dapat diperiksa. Pesanan Anda belum dikirim. Silakan coba kembali beberapa saat lagi."),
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

  // JUAL MEC (Swap USDT/USDC): hash berformat valid dicatat untuk pemeriksaan admin.
  // Tidak mewajibkan lookup/verifikasi otomatis dan tidak menandai transaksi sebagai terkonfirmasi.
  const isManualStablecoinSell = isStablecoinMode && selectedStablecoinDirection === "sell";
  let pendingMainnetVerification = false;
  let verifyRes;
  if (isManualStablecoinSell && isMainnetTx && isValidRealBlockchainTxHash(txHash)) {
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
  } else {
    verifyRes = await verifyTransactionHashUnified(txHash, isMainnetTx);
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

  const normalizedTxHash = verifyRes.txHash || canonicalHashForStorage(txHash);
  const explorerTxUrl = isMainnetTx
    ? getMainnetExplorerTxUrl(normalizedTxHash)
    : getMainnetExplorerTxUrl(normalizedTxHash);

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
    chainId: LOCKED_MAINNET_CHAIN_ID,
    isSimulated: isSimulatedTx,
    verificationStatus: pendingMainnetVerification ? "PENDING_ADMIN_REVIEW" : "VERIFIED_ON_CHAIN",
    isVerifiedOnChain: !pendingMainnetVerification && !isSimulatedTx,
    txHash: normalizedTxHash,
    explorerUrl: explorerTxUrl,
    walletAddress: "",
    swapAsset: "",
    swapNetwork: "",
    swapDestAddress: "",
    swapMecQty: "",
    swapNetworkFeeMec: "",
    swapNetStablecoin: ""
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

function applyLanguageUi() {
  document.documentElement.lang = t("htmlLang");
  if (window.location.pathname.toLowerCase().endsWith("/swap.html")) {
    document.title = currentLang === "en" ? "MEC / Stablecoin Swap — ElsGlobal" : "ElsGlobal — Penukaran MEC ke USDT / USDC";
  }
  document.body.classList.toggle("lang-en", currentLang === "en");

  const btnId = document.getElementById("btnLangId");
  const btnEn = document.getElementById("btnLangEn");
  if (btnId) btnId.classList.toggle("active", currentLang === "id");
  if (btnEn) btnEn.classList.toggle("active", currentLang === "en");
  const infoMenuId = document.getElementById("infoMenuLangId");
  const infoMenuEn = document.getElementById("infoMenuLangEn");
  if (infoMenuId) infoMenuId.classList.toggle("active", currentLang === "id");
  if (infoMenuEn) infoMenuEn.classList.toggle("active", currentLang === "en");

  if (document.getElementById("timeGreetingTitle") && document.getElementById("timeGreetingSub")) {
    updateTimeGreeting();
  }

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
  setTxt("mobileMecPriceHeading", currentLang === "en" ? "TODAY’S MEC PRICE" : "HARGA MEC HARI INI");
  setTxt("mobileMecPriceNote", currentLang === "en"
    ? "USDT and USDC follow today’s MEC price."
    : "Harga USDT dan USDC mengikuti harga MEC hari ini.");
  setTxt("desktopMecPriceNote", currentLang === "en"
    ? "USDT follows today’s MEC price; the IDR value is calculated using the latest USD–IDR exchange rate."
    : "USDT mengikuti harga MEC hari ini; nilai Rupiah dihitung dari kurs USD–IDR terkini.");
  setTxt("socialHeadingTitle", currentLang === "en" ? "Connect with ElsGlobal" : "Terhubung dengan ElsGlobal");
  setTxt("socialHeadingSubtitle", currentLang === "en" ? "Follow our official channels" : "Ikuti kanal resmi kami");
  syncMobileBottomNavLanguage();
  document.querySelectorAll("[data-id][data-en]").forEach((el) => {
    el.textContent = currentLang === "en" ? el.dataset.en : el.dataset.id;
  });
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
  setTxt("titleEwallet", compactServiceTitles ? (currentLang === "en" ? "SELL MEC (IDR)" : "Jual MEC (Rupiah)") : t("titleEwallet"));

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
  if (document.getElementById("stablecoinSwapBox")) {
    updateStablecoinSwapLanguageUi({ setTxt, setHtml });
  }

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

  setTxt("payBtn", t("payBtnDefault"));
  // Swap language refresh already updates the manual-exchange UI in its runtime.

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

  if (document.getElementById("stablecoinSwapBox")) {
    if (typeof refreshMecRecipientSaveButtonLabel === "function") {
      refreshMecRecipientSaveButtonLabel();
    }
  }
  updateSummary();
  renderOrderHistory();
  if (currentOrderContext) {
    showReceipt(currentOrderContext);
    // The history view owns a separate receipt container. Refresh it too
    // when the user changes language while a restored transaction is open.
    const historyReceiptBox = document.getElementById("historyReceiptBox");
    if (
      historyReceiptBox &&
      historyReceiptBox.classList.contains("show") &&
      document.body.dataset.appView === "history"
    ) {
      showReceipt(currentOrderContext, "historyReceiptBox");
    }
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
    titleEwallet: compact ? (currentLang === "en" ? "SELL MEC (IDR)" : "Jual MEC (Rupiah)") : (currentLang === "en" ? "Sell MEC for IDR" : "Jual MEC (Rupiah)"),
    titlePulsa: compact ? (currentLang === "en" ? "SWAP MOBILE CREDIT" : "Tukar Pulsa") : (currentLang === "en" ? "Regular Mobile Credit" : "Pulsa Reguler"),
    titleData: compact ? (currentLang === "en" ? "SWAP DATA" : "Tukar Data") : (currentLang === "en" ? "Data Packages" : "Paket Data"),
    titlePln: compact ? (currentLang === "en" ? "SWAP ELECTRICITY TOKEN" : "Tukar Token") : (currentLang === "en" ? "Electricity Token" : "Token Listrik")
  };
  Object.entries(titles).forEach(([id, value]) => {
    const el = document.getElementById(id);
    if (el) el.textContent = value;
  });
});

// PPOB-only startup work stays out of the standalone swap page.
function initializePPOBPage() {
  const hasCatalogCheckout = applyUrlCatalogParams();
  if (hasCatalogCheckout) {
    document.body.dataset.appView = "services";
    document.body.classList.add("catalog-checkout-active");
  }
  seedExistingIncomingHashes();
}

// Initialization on page load
document.body.dataset.appView = "explore";
enforceLockedInputs();
const hasStablecoinSwapPage = Boolean(document.getElementById("stablecoinSwapBox"));
if (hasStablecoinSwapPage) {
  initializeStablecoinSwapDefaults();
}
applyLanguageUi();
setInterval(updateTimeGreeting, 60 * 1000);
if (hasStablecoinSwapPage) finalizeStablecoinSwapInitialization();
setPaymentMethod("mepass");
if (!hasStablecoinSwapPage) initializePPOBPage();
// Initialize the shared rate before the first summary render. This keeps
// Swap from remaining on the HTML "checking..." placeholder if another
// summary/UI routine encounters an unrelated rendering error.
try {
  const initialUsdIdr = window.ElsUsdIdr.getCachedRate();
  setUsdIdrState(initialUsdIdr.rate, initialUsdIdr.source, initialUsdIdr.updatedAt, false);
} catch (_) {
  const rateInput = document.getElementById("usdIdrOverride");
  const syncEl = document.getElementById("rateLastSyncText");
  const fallbackRate = Number(window.ElsUsdIdr && window.ElsUsdIdr.fallbackRate) || FALLBACK_USD_IDR;
  if (rateInput) rateInput.value = formatIdr(fallbackRate);
  if (syncEl) syncEl.textContent = formatSyncStatusText(fallbackRate, "BI_FALLBACK", Date.now());
}
updateSummary();
renderOrderHistory();
// Refresh the shared API in the background after the cached rate is visible.
fetchLiveUsdToIdr(true);
if (hasStablecoinSwapPage) {
  enforceActiveSwapNetwork();
  // Restore the selected route's saved recipient after all startup UI updates.
  if (typeof syncSavedMecRecipientAddress === "function") {
    syncSavedMecRecipientAddress();
  }
}
// Splash dismissal is handled by the same load timer as other standalone pages.

setInterval(syncMecPriceByUtc, 60 * 1000);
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

function syncMobileBottomNavLanguage() {
  document.querySelectorAll(".mobile-nav-item span[data-id][data-en]").forEach((label) => {
    label.textContent = currentLang === "en" ? label.dataset.en : label.dataset.id;
  });
}


// Main application views: each navigation item presents a focused workspace.
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible" && statusPollCheck) {
    statusPollCheck();
  }
});
