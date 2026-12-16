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
const FIXED_BUFFER_RATE = 0.06;
const FIXED_STABLECOIN_MARGIN_RATE = 0.04;
const FIXED_MEC_BASE_USD = 9.98;
const FIXED_MEC_DAILY_STEP = 0.01;
const CACHE_KEY = "elsglobal_usd_idr_cache_v4";
const CACHE_TTL_MS = 5 * 60 * 1000; // 5 menit
const HISTORY_KEY = "elsglobal_checkout_history_v1";
const ACTIVE_SELECTION_KEY = "elsglobal_active_selection_v1";
const LANG_KEY = "elsglobal_ui_lang_v1";
const WALLET_DISCONNECTED_KEY = "elsglobal_wallet_disconnected_v1";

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
    earlyBadge: "✦ Built by Early ME Pass & MEC Community",
    walletDisconnected: "Wallet Belum Terhubung",
    walletConnectedLabel: "Terhubung",
    connectBtn: "Hubungkan Wallet",
    disconnectBtn: "Putuskan",
    refreshPageBtn: "Refresh",
    kasirHeading: "Kasir Digital ElsGlobal",
    rateBadgePrefix: "USD-IDR",
    rateLoading: "Memuat...",
    sourceFallback: "Cadangan",
    sourceFallbackShort: "Fallback",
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
    titleStablecoin: "Tukar MEC → USDT / USDC",
    subStablecoin: "Terima USDT/USDC",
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
    swapBoxTitle: "Penukaran MEC → USDT / USDC",
    btnCloseSwap: "Tutup Mode Swap",
    lblSelectStablecoin: "Pilih Aset Penerima (USDT / USDC)",
    lblSwapNetwork: "Pilih Jaringan (Alamat Wallet)",
    walletNetActiveBadge: "AKTIF",
    walletNetOffBadge: "NONAKTIF",
    lblSwapMecInput: "Masukkan Jumlah MEC (Minimal 0.1 MEC)",
    lblDestAddrPrefix: "Alamat Wallet Penerima",
    lblDestAddrSuffix: "Anda",
    swapFeeCaption: "Konversi otomatis berbasis harga MEC harian",
    swapBep20OnlyNotice: "Jaringan aktif: <strong>ME Network (MEC)</strong> &amp; <strong>BEP-20 (BSC)</strong>.",
    swapOptBep20: "BEP-20 (BSC)",
    swapDestPlaceholderBep20: "Tempel alamat wallet BEP-20 USDT/USDC tujuan Anda (0x...)",
    swapLockedNetTitle: "Jaringan Belum Aktif",
    swapLockedNetBody: "Saat ini jaringan aktif untuk penukaran adalah <strong>ME Network (MEC)</strong> dan <strong>BEP-20 (BSC)</strong>. Jaringan lainnya belum diaktifkan.",
    swapInvalidBep20AddrTitle: "Alamat Tujuan Tidak Valid",
    swapInvalidBep20AddrBody: "Masukkan alamat tujuan yang valid sesuai jaringan terpilih: <strong>me1...</strong> untuk ME Network atau <strong>0x...</strong> (42 karakter hex) untuk BEP-20.",
    swapDestHintIdle: "Pilih jaringan wallet lalu tempel alamat me1... (ME Network) atau 0x... (BEP-20)",
    swapDestHintValid: "✓ Alamat wallet tujuan valid",
    swapDestHintInvalid: "⚠ Masukkan alamat me1... (ME Network) atau 0x... 42 hex (BEP-20)",
    swapReceivePrefix: "Terima Bersih",
    lblSumNetEwallet: "E-wallet diterima:",
    lblSumNetStablecoin: "Terima bersih tanpa potongan:",
    lblSumProductReceived: "Item diterima:",
    lblSelectedAsset: "Aset dipilih:",
    lblSelectedEwallet: "E-wallet dipilih:",
    lblSelectedItem: "Item dipilih:",
    lblReceivedEwallet: "E-wallet diterima:",
    lblReceivedItem: "Item diterima:",
    swapOrderPrefix: "Tukar",
    swapMissingMecTitle: "Minimal Penukaran 0.1 MEC",
    swapMissingMecBody: "Minimal penukaran MEC ke USDT / USDC adalah <strong>0.1 MEC</strong>. Silakan sesuaikan jumlah MEC yang dikirim.",
    swapMissingAddrTitle: "Alamat Wallet Penerima Wajib Diisi",
    swapMissingAddrBody: "Silakan masukkan alamat wallet <strong>USDT / USDC</strong> tujuan Anda pada jaringan yang dipilih sebelum melanjutkan transaksi, atau hubungkan wallet Anda agar alamat penerima terdeteksi otomatis.",
    goLabel: "Pilih",
    mepassRegTitle: "DAFTAR ME PASS SEKARANG — PELUANG JUAL KOIN MEC KAPAN SAJA!",
    mepassRegSub: "Buat akun melalui referral resmi. Setelah memiliki MEC, manfaatkan jalur jual-beli/P2P yang tersedia.",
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
    paymentMethodLabel: "Pilih Jaringan Transaksi",
    tabMepass: "Mainnet",
    tabWeb3: "ME Hub Testnet",
    qrTitle: "MEC payment address (ME Pass)",
    qrSendPrefix: "Kirim tepat",
    qrSendSuffix: "ke alamat merchant ElsGlobal — scan QR atau salin alamat.",
    copyBtn: "Salin",
    copiedBtn: "Tersalin!",
    copyFailedBtn: "Gagal Salin",
    pasteBtn: "Tempel",
    walletTxRejectedTitle: "Transaksi Dibatalkan / Gagal",
    walletPendingTitle: "Menunggu Konfirmasi di Ekstensi Wallet",
    walletPendingBody: "Jendela persetujuan koneksi sudah terbuka di ikon ekstensi <strong>MetaMask / OKX Wallet / Meta Earth Wallet</strong> (pojok kanan atas browser). Klik ikon ekstensi tersebut untuk menyetujui koneksi.",
    manualTxPlaceholder: "Tempel Tx Hash / ID Transfer ME Pass (atau otomatis terdeteksi)",
    watcherTitleScanning: "Auto-Deteksi Transfer Masuk On-Chain",
    watcherTitleMatched: "Transfer MEC Masuk Terdeteksi On-Chain (Terkunci)",
    watcherScanningDetail: "Memantau transaksi masuk ke alamat merchant & jaringan aktif...",
    watcherMatchedDetail: "Tx Hash terbaru/terakhir dikunci otomatis agar tidak berganti.",
    watcherSenderLabel: "Alamat Pengirim:",
    watcherHashLabel: "Tx Hash Terdeteksi:",
    watcherCheckNowBtn: "Refresh",
    jalur2TestnetTitle: "Mode Pengujian ME Hub Testnet",
    testnetSwapHeading: "Penukaran MEC Testnet → USDT Testnet",
    testnetSwapAmountLabel: "Jumlah MEC yang ingin ditukar",
    testnetSwapSenderLabel: "Alamat wallet pengirim MEC (ME Testnet)",
    testnetSwapRecipientLabel: "Alamat penerima USDT (BSC Testnet)",
    btnJalur2Testnet: "Testnet (mechain_400-1)",
    btnJalur2Mainnet: "Mainnet (me-chain)",
    jalur2TestnetDesc: "Uji alur dengan token faucet saja. Harga dikunci oleh server saat pesanan dibuat. Biaya layanan dibayar dalam MEC dan ditambahkan ke jumlah yang dikirim.",
    testnetServiceFeeLabel: "Biaya layanan (MEC):",
    testnetCreateBtn: "Buat Quote & Pesanan Testnet",
    testnetCreating: "Sedang membuat quote...",
    testnetVerifyBtn: "Verifikasi Deposit MEC",
    testnetVerifying: "Sedang memverifikasi deposit...",
    testnetRefreshBtn: "Cek Status",
    testnetRefreshing: "Memperbarui status...",
    jalur2MetaChainId: "Chain ID",
    jalur2MetaRpc: "RPC Endpoint",
    jalur2MetaRest: "REST API",
    btnTestnetSim: "Buat Tx Hash Simulasi Testnet",
    faucetLink: "Faucet Testnet",
    explorerTestnetLink: "Explorer Testnet",
    jalur2FaucetLabel: "Alamat Deposit MEC Testnet ElsGlobal",
    jalur2FaucetHint: "Ini alamat deposit ElsGlobal, bukan alamat faucet. Ambil MEC dari Faucet resmi, lalu kirim sesuai quote pesanan.",
    jalur2TestnetHashPlaceholder: "Ketik atau tempel Tx Hash Testnet manual (64 hex atau simulasi)",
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
    netParamsDesc: "Menampilkan parameter resmi <strong>Meta Earth Mainnet (me-chain)</strong> sekaligus <strong>Meta Earth Testnet (mechain_400-1)</strong> untuk transparansi jaringan dan alur penukaran <strong>MEC</strong>. Kurs <strong>USD–IDR</strong> dan nilai <strong>MEC</strong> diperbarui otomatis setiap 00:00 UTC.",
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
    walletGuideCardText: "Hubungkan wallet <strong>BEP-20</strong> dari HP tanpa ekstensi browser. (Opsional) Jika ingin alamat wallet terdeteksi otomatis.",
    walletGuideCardBadge: "Panduan Wallet HP",
    walletGuideCardTitle: "Buka panduan cara menghubungkan wallet BEP-20 dari HP",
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
    walletNotFoundTitle: "Wallet Web3 Tidak Terdeteksi (Opsional)",
    walletNotFoundBody: "Menghubungkan wallet bersifat <strong>opsional</strong> jika Anda ingin alamat wallet terdeteksi otomatis. Di PC, ekstensi browser tetap bisa dipakai—atau Anda tetap bisa mengisi alamat secara manual di setiap transaksi, membuka halaman ini langsung lewat <strong>aplikasi Web3</strong>, maupun menggunakan jalur <strong>ME Pass QR / Internal</strong> dan <strong>Jalur 2 (Testnet)</strong>. Silakan baca <strong>halaman panduan</strong> (termasuk panduan koneksi dari browser berekstensi) untuk langkah lengkapnya.",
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
    earlyBadge: "✦ Built by Early ME Pass & MEC Community",
    walletDisconnected: "Wallet Not Connected",
    walletConnectedLabel: "Connected",
    connectBtn: "Connect Wallet",
    disconnectBtn: "Disconnect",
    refreshPageBtn: "Refresh",
    kasirHeading: "ElsGlobal Digital Cashier",
    rateBadgePrefix: "USD-IDR",
    rateLoading: "Loading...",
    sourceFallback: "Fallback",
    sourceFallbackShort: "Fallback",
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
    titleStablecoin: "Swap MEC → USDT / USDC",
    subStablecoin: "Receive USDT/USDC",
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
    swapBoxTitle: "Swap MEC → USDT / USDC",
    btnCloseSwap: "Close Swap Mode",
    lblSelectStablecoin: "Select Receiving Asset (USDT / USDC)",
    lblSwapNetwork: "Select Network (Wallet Address)",
    walletNetActiveBadge: "ACTIVE",
    walletNetOffBadge: "DISABLED",
    lblSwapMecInput: "Enter MEC Amount (Minimum 0.1 MEC)",
    lblDestAddrPrefix: "Recipient",
    lblDestAddrSuffix: "Wallet Address",
    swapFeeCaption: "Automatic conversion based on daily MEC price",
    swapBep20OnlyNotice: "Active networks: <strong>ME Network (MEC)</strong> &amp; <strong>BEP-20 (BSC)</strong>.",
    swapOptBep20: "BEP-20 (BSC)",
    swapDestPlaceholderBep20: "Paste your BEP-20 USDT/USDC recipient wallet address (0x...)",
    swapLockedNetTitle: "Network Not Yet Active",
    swapLockedNetBody: "Currently active networks for swaps are <strong>ME Network (MEC)</strong> and <strong>BEP-20 (BSC)</strong>. Other networks are not enabled yet.",
    swapInvalidBep20AddrTitle: "Invalid Destination Address",
    swapInvalidBep20AddrBody: "Enter a valid destination address for the selected network: <strong>me1...</strong> for ME Network or <strong>0x...</strong> (42 hex chars) for BEP-20.",
    swapDestHintIdle: "Select wallet network then paste me1... (ME Network) or 0x... (BEP-20) address",
    swapDestHintValid: "✓ Valid destination wallet address",
    swapDestHintInvalid: "⚠ Enter a me1... (ME Network) or 0x... 42-hex (BEP-20) address",
    swapReceivePrefix: "Net Receive",
    lblSumNetEwallet: "Received e-wallet:",
    lblSumNetStablecoin: "Net received without deductions:",
    lblSumProductReceived: "Received item:",
    lblSelectedAsset: "Selected asset:",
    lblSelectedEwallet: "Selected e-wallet:",
    lblSelectedItem: "Selected item:",
    lblReceivedEwallet: "Received e-wallet:",
    lblReceivedItem: "Received item:",
    swapOrderPrefix: "Swap",
    swapMissingMecTitle: "Minimum Swap 0.1 MEC",
    swapMissingMecBody: "The minimum MEC swap to USDT / USDC is <strong>0.1 MEC</strong>. Please adjust the MEC amount sent.",
    swapMissingAddrTitle: "Recipient Wallet Address Required",
    swapMissingAddrBody: "Please enter your destination <strong>USDT / USDC</strong> wallet address on the selected network before continuing, or connect your wallet so the recipient address is detected automatically.",
    goLabel: "Select",
    mepassRegTitle: "REGISTER FOR ME PASS — EXPLORE OPPORTUNITIES TO SELL MEC!",
    mepassRegSub: "Create an account through the official referral. Once you hold MEC, explore available selling/P2P options.",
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
    paymentMethodLabel: "Select Transaction Network",
    tabMepass: "Mainnet",
    tabWeb3: "ME Hub Testnet",
    qrTitle: "MEC payment address (ME Pass)",
    qrSendPrefix: "Send exact",
    qrSendSuffix: "to the ElsGlobal merchant address — scan the QR code or copy the address.",
    copyBtn: "Copy",
    copiedBtn: "Copied!",
    copyFailedBtn: "Copy Failed",
    pasteBtn: "Paste",
    walletTxRejectedTitle: "Transaction Cancelled / Failed",
    walletPendingTitle: "Waiting for Wallet Extension Approval",
    walletPendingBody: "A connection approval prompt is already open in your <strong>MetaMask / OKX Wallet / Meta Earth Wallet</strong> browser extension icon (top right). Click the extension icon to approve.",
    manualTxPlaceholder: "Paste ME Pass Tx Hash / Transfer ID (or auto-detected)",
    watcherTitleScanning: "Auto-Detect Incoming On-Chain Transfer",
    watcherTitleMatched: "Incoming MEC Transfer Detected On-Chain (Locked)",
    watcherScanningDetail: "Watching incoming transfers to merchant & active network addresses...",
    watcherMatchedDetail: "Latest/last Tx Hash auto-locked so it does not keep changing.",
    watcherSenderLabel: "Sender Address:",
    watcherHashLabel: "Detected Tx Hash:",
    watcherCheckNowBtn: "Refresh",
    jalur2TestnetTitle: "ME Hub Testnet Testing Mode",
    testnetSwapHeading: "ME Testnet MEC → USDT Testnet Swap",
    testnetSwapAmountLabel: "Amount of MEC to swap",
    testnetSwapSenderLabel: "MEC sender wallet address (ME Testnet)",
    testnetSwapRecipientLabel: "USDT recipient address (BSC Testnet)",
    btnJalur2Testnet: "Testnet (mechain_400-1)",
    btnJalur2Mainnet: "Mainnet (me-chain)",
    jalur2TestnetDesc: "Test the flow using faucet tokens only. The price is locked by the server when the order is created. The service fee is paid in MEC and added to the amount sent.",
    testnetServiceFeeLabel: "Service fee (MEC):",
    testnetCreateBtn: "Create Testnet Quote & Order",
    testnetCreating: "Creating quote...",
    testnetVerifyBtn: "Verify MEC Deposit",
    testnetVerifying: "Verifying deposit...",
    testnetRefreshBtn: "Check Status",
    testnetRefreshing: "Refreshing status...",
    jalur2MetaChainId: "Chain ID",
    jalur2MetaRpc: "RPC Endpoint",
    jalur2MetaRest: "REST API",
    btnTestnetSim: "Generate Testnet Simulated Tx Hash",
    faucetLink: "Testnet Faucet",
    explorerTestnetLink: "Testnet Explorer",
    jalur2FaucetLabel: "ElsGlobal ME Testnet Deposit Address",
    jalur2FaucetHint: "This is the ElsGlobal deposit address, not a faucet. Claim MEC from the official faucet, then send the exact amount shown in your quote.",
    jalur2TestnetHashPlaceholder: "Type or paste Testnet Tx Hash manually (64 hex or simulated)",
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
    netParamsDesc: "Displays official <strong>Meta Earth Mainnet (me-chain)</strong> and <strong>Meta Earth Testnet (mechain_400-1)</strong> parameters for network transparency and <strong>MEC</strong> redemption flow. <strong>USD–IDR</strong> rates and <strong>MEC</strong> values update automatically at 00:00 UTC.",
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
    walletGuideCardText: "Connect your <strong>BEP-20</strong> wallet from mobile without browser extensions. (Optional) If you want your wallet address auto-detected.",
    walletGuideCardBadge: "Mobile Wallet Guide",
    walletGuideCardTitle: "Open mobile BEP-20 wallet connection guide",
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
    walletNotFoundTitle: "Web3 Wallet Not Detected (Optional)",
    walletNotFoundBody: "Connecting a wallet is <strong>optional</strong> if you want your wallet address auto-detected. On PC, browser extensions remain supported—or you can enter the address manually per transaction, open this page directly inside a <strong>Web3 app</strong>, or use <strong>ME Pass QR / Internal</strong> and <strong>Track 2 (Testnet)</strong>. Please read the <strong>guide page</strong> (including extension-browser connection steps) for full details.",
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
let connectedAccount = null;
let activePaymentMethod = "mepass";
let statusPollTimer = null;
let incomingWatcherTimer = null;
let currentOrderContext = null;
let lastRenderedMecUsd = null;
let isStablecoinMode = false;
let selectedStablecoinAsset = "USDT";
let currentExpectedMecAmount = 0;
let watcherSessionStartedAt = Date.now() - 120000;
let isIncomingTxLocked = false;
let isProcessingOrder = false;
let detectedSenderAddress = "";
let detectedIncomingTxHash = "";
let detectedRecipientAddress = "";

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
      options.onOk();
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
    mainnetChainId: LOCKED_MAINNET_CHAIN_ID,
    symbol: LOCKED_SYMBOL,
    bufferPercent: "6%",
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

function activateStablecoinMode(e) {
  if (e) e.preventDefault();
  clearCatalogSelectionState();
  isStablecoinMode = true;
  const swapBox = document.getElementById("stablecoinSwapBox");
  if (swapBox) swapBox.classList.add("show");
  setCheckoutPlacement(true);
  resetIncomingWatcherBaseline();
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
}

const ACTIVE_STABLECOIN_NETWORKS = ["BEP-20 (BSC)", "ME Network (MEC)"];
const DEFAULT_STABLECOIN_NETWORK = "BEP-20 (BSC)";

function isValidSwapDestinationAddress(addr, netName) {
  const raw = String(addr || "").trim();
  if (!raw) return false;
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
  let currentNet = hiddenNet?.value || DEFAULT_STABLECOIN_NETWORK;
  if (!ACTIVE_STABLECOIN_NETWORKS.includes(currentNet)) {
    currentNet = DEFAULT_STABLECOIN_NETWORK;
    if (hiddenNet) hiddenNet.value = currentNet;
  }

  const labelEl = document.getElementById("walletNetSelectedLabel");
  if (labelEl) {
    labelEl.textContent = currentNet === "BEP-20 (BSC)" ? t("swapOptBep20") : currentNet;
  }

  const badgeEl = document.getElementById("walletNetSelectedBadge");
  if (badgeEl) badgeEl.textContent = t("walletNetActiveBadge");

  document.querySelectorAll("#walletNetworkDropdown .els-dd-option").forEach((optBtn) => {
    const optVal = optBtn.getAttribute("data-net-value");
    const isAllowed = ACTIVE_STABLECOIN_NETWORKS.includes(optVal);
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
        ? "Paste ME Network recipient address (me1...)"
        : "Tempel alamat wallet tujuan ME Network (me1...)";
    } else {
      destInput.placeholder = t("swapDestPlaceholderBep20");
    }
  }
}

function selectCustomWalletNet(netValue, isActive, e) {
  if (e) e.stopPropagation();
  closeWalletNetDropdown();
  if (!isActive || !ACTIVE_STABLECOIN_NETWORKS.includes(netValue)) {
    syncCustomWalletNetUi();
    updateSummary();
    showElsAlert(
      t("swapLockedNetTitle"),
      t("swapLockedNetBody"),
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
  const netInput = document.getElementById("stablecoinNetwork");
  let currentNet = netInput ? netInput.value : DEFAULT_STABLECOIN_NETWORK;
  if (!ACTIVE_STABLECOIN_NETWORKS.includes(currentNet)) {
    currentNet = DEFAULT_STABLECOIN_NETWORK;
    if (netInput) netInput.value = currentNet;
  }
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

function updateStablecoinDestHint() {
  const hintEl = document.getElementById("stablecoinDestHint");
  const destInput = document.getElementById("stablecoinDestAddress");
  if (!hintEl || !destInput) return;
  const netName = enforceActiveSwapNetwork();
  const raw = destInput.value.trim();
  hintEl.classList.remove("is-valid", "is-invalid");

  if (!raw) {
    hintEl.textContent = t("swapDestHintIdle");
    return;
  }
  if (isValidSwapDestinationAddress(raw, netName)) {
    hintEl.classList.add("is-valid");
    hintEl.textContent = t("swapDestHintValid");
  } else {
    hintEl.classList.add("is-invalid");
    hintEl.textContent = t("swapDestHintInvalid");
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
  const destInput = document.getElementById("stablecoinDestAddress");
  const netInput = document.getElementById("stablecoinNetwork");
  if (!destInput || !netInput) return;

  const currentNet = (netInput.value || DEFAULT_STABLECOIN_NETWORK).trim();
  const currentVal = destInput.value.trim();
  const rawAccount = typeof connectedAccount === "string" ? connectedAccount.trim() : "";
  const hasValidConnectedEvm = /^0x[a-fA-F0-9]{40}$/.test(rawAccount);

  if (currentNet === "BEP-20 (BSC)" && hasValidConnectedEvm) {
    if (!currentVal || destInput.dataset.autofilled === "1" || currentVal !== rawAccount) {
      destInput.value = rawAccount;
      destInput.dataset.autofilled = "1";
      updateStablecoinDestHint();
      updateSummary();
    }
  } else if (destInput.dataset.autofilled === "1") {
    destInput.value = "";
    destInput.dataset.autofilled = "0";
    updateStablecoinDestHint();
    updateSummary();
  }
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

const seenTxSetByNet = { mainnet: new Set() };

const isBaselineSeededByNet = { mainnet: false };

const txHashState = {
  network: "mainnet",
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
let isMainnetBaselineSeeded = false;

// Mainnet menggunakan endpoint REST dan Explorer Mainnet; Testnet tetap menggunakan jalur Testnet.
function getMainnetExplorerTxUrl(rawHash) {
  const hex64 = extractHex64Hash(rawHash);
  if (!hex64) return LOCKED_MAINNET_EXPLORER_URL;
  return `${LOCKED_MAINNET_TX_EXPLORER_BASE}${hex64}`;
}

function getActiveTxNetworkContextFor_() {
  return {
    isMainnet: true,
    useTestnetFlow: false,
    scope: "mainnet",
    chainId: LOCKED_MAINNET_CHAIN_ID,
    restBase: LOCKED_MAINNET_REST_URL,
    explorerTxBase: LOCKED_MAINNET_TX_EXPLORER_BASE,
    rpcUrls: [],
    targetAddresses: [LOCKED_MERCHANT_ADDRESS]
  };
}

function getActiveTxNetworkContext() {
  return getActiveTxNetworkContextFor_();
}

function setPaymentMethod() {
  activePaymentMethod = "mepass";
  const panel = document.getElementById("mepassQrPanel");
  if (panel) {
    panel.style.display = "block";
    panel.setAttribute("aria-hidden", "false");
  }
  document.getElementById("tabWeb3")?.remove();
  document.getElementById("jalur2Panel")?.remove();
  document.getElementById("tabMepass")?.classList.add("active");
  ["stablecoinSwapBox", "flowStepper", "selectedFromCatalogBanner", "checkoutSummary", "payBtn", "receiptBox"].forEach((id) => {
    const el = document.getElementById(id);
    if (el) el.style.display = "";
  });
  const historyBox = document.querySelector(".history-box");
  if (historyBox) historyBox.style.display = "";
  const payBtn = document.getElementById("payBtn");
  if (payBtn) payBtn.textContent = t("payBtnDefault");
  startIncomingMecWatcher();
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

function isValidRealBlockchainTxHash(hashStr) {
  return Boolean(extractHex64Hash(hashStr));
}

// Alur validasi hash disamakan dengan alur testnet (menerima 64-hex atau TESTNET_TX_...)
function isValidHashForNetwork(rawHash, isMainnetCtx) {
  const clean = normalizeTxHashInput(rawHash);
  if (!clean) return false;
  return isValidRealBlockchainTxHash(clean);
}

function canonicalHashForStorage(rawHash) {
  const clean = normalizeTxHashInput(rawHash);
  if (!clean) return "";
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
  const mainVal = normalizeTxHashInput(document.getElementById("manualTxHash")?.value || "");
  return mainVal || txHashState.raw || "";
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
  return USED_TX_HASHES_MAINNET_KEY;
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
  const restUrls = [`${ctx.restBase}/cosmos/tx/v1beta1/txs/${hex64}`];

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

  return null;
}

async function fetchRecentTransfersUnified  return null;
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
  const netScope = "MAINNET";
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
  if (!clean || !isValidRealBlockchainTxHash(clean)) {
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
  const netScope = "mainnet";

  if (!clean) {
    return { ok: false, reason: isMainnetCtx ? t("missingHashMainnet") : t("missingHashTestnet") };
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
    const expectedRecipient = LOCKED_MERCHANT_ADDRESS;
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
  const mainItems = await fetchRecentTransfersUnified(true, 20);
  mainItems.forEach((it) => seenTxSetByNet.mainnet.add(it.txHash));
  isBaselineSeededByNet.mainnet = true;
  isMainnetBaselineSeeded = true;
}

async function sendIncomingTxToGoogleSheeate(transferItem, isMainnetCtx, isAuto = true) {
  if (!transferItem || !transferItem.txHash) return;
  const netScope = isMainnetCtx ? "mainnet" : "testnet";
  const hashVal = canonicalHashForStorage(transferItem.txHash);

  setUnifiedTxState({
    network: netScope,
    raw: hashVal,
    hex64: extractHex64Hash(hashVal),
    isSimulated: false,
    source: isAuto ? "auto" : "manual",
    sender: transferItem.sender || txHashState.sender || "",
    recipient: transferItem.recipient || "",
    actualMecAmount: transferItem.amountMec || ""
  });

  syncTxStateToInputs(hashVal, isAuto);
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
  const userTypedManual = mainInput && mainInput.value.trim() && mainInput.dataset.autoDetected !== "1";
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
    return;
  }

  const isSim = false;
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

// Main payment confirmation & submission workflow (Mainnet address/QR + Testnet flow)
async function processPayment() {
  if (isProcessingOrder) return;
  isProcessingOrder = true;
  try {
    return await processPaymentInternal();
  } finally {
    isProcessingOrder = false;
  }
}

async function processPaymentInternal() {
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
    productIdForOrder = `swap-mec-${selectedStablecoinAsset.toLowerCase()}`;
    productNameForOrder = `${t("swapOrderPrefix")} ${swapCalc.swapMecQty} ${sym} → ${selectedStablecoinAsset}`;
    displayPriceIdrText = `${swapCalc.netStablecoin} ${selectedStablecoinAsset}`;
    tokenAmountStr = swapCalc.swapMecQty;
    swapMeta = {
      asset: selectedStablecoinAsset,
      network: netName,
      destAddress: destAddr,
      swapMecQty: swapCalc.swapMecQty,
      networkFeeMec: swapCalc.networkFeeMec,
      feeRatePercent: "4%",
      netStablecoin: swapCalc.netStablecoin,
      faucetAddress: TESTNET_DEPOSIT_ADDRESS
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

  // Menu 1 (Internal / ME Pass) always uses Mainnet.
  // Menu 2 (Web3 On-Chain) always uses Testnet and is never eligible for a real swap payout.
  const isPpobOrder = !isStablecoinMode;
  const isMainnetTx = activePaymentMethod === "mepass";
  if (isStablecoinMode && !isMainnetTx) {
    showElsAlert(
      currentLang === "en" ? "Mainnet Required" : "Wajib Menggunakan Mainnet",
      currentLang === "en"
        ? "Real MEC to USDT/USDC exchange is available only through Menu 1 (Internal / Mainnet). Menu 2 is Testnet-only and cannot trigger a real payout."
        : "Penukaran MEC ke USDT/USDC yang nyata hanya tersedia melalui Menu 1 (Internal / Mainnet). Menu 2 khusus Testnet dan tidak dapat memicu pembayaran nyata.",
      { type: "warning", okLabel: t("modalOkLabel") }
    );
    return;
  }
  let networkScope = "mainnet";
  let merchant = getMerchantAddressForContext(isMainnetTx);
  const txHash = normalizeTxHashInput(getResolvedTxHash());

  if (!txHash) {
    showElsAlert(
      t("missingHashTitle"),
      isMainnetTx ? t("missingHashMainnet") : t("missingHashTestnet"),
      {
        type: "warning",
        okLabel: t("modalFillHashBtn"),
        onOk: () => {
          const targetHashEl = activePaymentMethod === "web3"
            ? document.getElementById("jalur2TxHash")
            : document.getElementById("manualTxHash");
          if (targetHashEl) {
            targetHashEl.focus({ preventScroll: true });
          }
        }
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
  const defaultBtnLabel = t("payBtnDefault");

  payBtn.disabled = true;
  payBtn.textContent = t("verifyingHashBtn");

  // Verifikasi sesuai jaringan. Jika lookup Mainnet belum dapat memastikan hash,
  // PPOB tetap boleh mengirim laporan pending untuk diperiksa admin.
  const verifyRes = await verifyTransactionHashUnified(txHash, isMainnetTx);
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

  if (verifyRes.network && verifyRes.network !== networkScope) {
    payBtn.disabled = false;
    payBtn.textContent = defaultBtnLabel;
    showElsAlert(
      currentLang === "en" ? "Network Mismatch" : "Jaringan Tidak Sesuai",
      currentLang === "en"
        ? "The transaction was verified on a different network than the selected payment menu. Please use the correct transaction hash."
        : "Transaksi terverifikasi pada jaringan yang berbeda dari menu pembayaran yang dipilih. Gunakan Tx Hash dari jaringan yang sesuai.",
      { type: "warning", okLabel: t("modalFixBtn") }
    );
    return;
  }
  if (verifyRes.network) {
    merchant = getMerchantAddressForContext(isMainnetTx);
  }
  const isSimulatedTx = Boolean(verifyRes.simulated);
  if (verifyRes.sender && !detectedSenderAddress) {
    detectedSenderAddress = verifyRes.sender;
  }

  payBtn.textContent = t("sendingOrderBtn");

  const orderId = generateUniqueOrderId();
  const methodLabel = "ME Pass QR / Mainnet Wallet";

  let cleanActualSentMec = pendingMainnetVerification
    ? ""
    : (verifyRes.amountMec || txHashState.actualMecAmount || "");
  if (!pendingMainnetVerification && !cleanActualSentMec && txHash && isValidRealBlockchainTxHash(txHash)) {
    cleanActualSentMec = await syncActualSentMecFromInput(txHash);
  }
  cleanActualSentMec = String(cleanActualSentMec || "").trim();

  // Nilai swap dikunci saat pelanggan mengonfirmasi pesanan.
  // Jangan hitung ulang setelah verifikasi on-chain: nominal, biaya, dan harga
  // harus tetap sama dengan ringkasan yang disetujui pelanggan.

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
    walletAddress: connectedAccount || "",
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
  setTxt("earlyBadgeText", t("earlyBadge"));

  if (connectedAccount) {
    const currentStatusText = document.getElementById("walletStatus")?.textContent || "";
    const parenIdx = currentStatusText.indexOf("(");
    const providerPart = parenIdx !== -1 ? currentStatusText.slice(parenIdx, currentStatusText.indexOf(")") + 1) : "";
    setTxt("walletStatus", `${t("walletConnectedLabel")} ${providerPart}: ${shortenAddr(connectedAccount)}`);
    setTxt("connectBtn", t("disconnectBtn"));
  } else {
    setTxt("walletStatus", t("walletDisconnected"));
    setTxt("connectBtn", t("connectBtn"));
  }

  setTxt("kasirHeadingText", t("kasirHeading"));
  setTxt("customerIdLabel", t("customerIdLabel"));
  const custInput = document.getElementById("customerId");
  if (custInput) custInput.placeholder = t("customerIdPlaceholder");
  updateSavedTargetCaption();

  setTxt("serviceMenuLabel", t("serviceMenuLabel"));
  setTxt("badgePulsa", t("badgePulsa"));
  setTxt("titlePulsa", t("titlePulsa"));
  setTxt("subPulsa", t("subPulsa"));
  setTxt("badgeData", t("badgeData"));
  setTxt("titleData", t("titleData"));
  setTxt("subData", t("subData"));
  setTxt("badgePln", t("badgePln"));
  setTxt("titlePln", t("titlePln"));
  setTxt("subPln", t("subPln"));
  setTxt("badgeEwallet", t("badgeEwallet"));
  setTxt("titleEwallet", t("titleEwallet"));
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
  setTxt("btnCreateTestnetSwapOrder", t("testnetCreateBtn"));
  setTxt("btnVerifyTestnetSwapDeposit", t("testnetVerifyBtn"));
  setTxt("btnRefreshTestnetSwapStatus", t("testnetRefreshBtn"));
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
  setTxt("testnetSwapDescription", t("jalur2TestnetDesc"));
  setTxt("testnetSwapHeading", t("testnetSwapHeading"));
  setTxt("testnetSwapAmountLabel", t("testnetSwapAmountLabel"));
  setTxt("testnetSwapSenderLabel", t("testnetSwapSenderLabel"));
  setTxt("testnetSwapRecipientLabel", t("testnetSwapRecipientLabel"));
  setTxt("testnetRpcLabel", t("testnetRpcLabel"));
  setTxt("testnetChainIdLabel", t("testnetChainIdLabel"));
  setTxt("testnetExplorerLabel", t("testnetExplorerLabel"));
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
  const modalCloseBtn = document.querySelector(".els-modal-close");
  if (modalCloseBtn) modalCloseBtn.setAttribute("aria-label", t("modalCloseLabel"));

  if (liveUsdIdr && usdIdrLastUpdatedAt) {
    const syncEl = document.getElementById("rateLastSyncText");
    if (syncEl) {
      syncEl.textContent = formatSyncStatusText(liveUsdIdr, usdIdrSourceLabel, usdIdrLastUpdatedAt);
    }
  }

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

// Initialization on page load
enforceLockedInputs();
applyLanguageUi();
enforceActiveSwapNetwork();
setPaymentMethod("mepass");
applyUrlCatalogParams();
updateSummary();
renderOrderHistory();
loadCachedUsdIdr();
fetchLiveUsdToIdr(false);
restoreConnectedWallet().then(() => {
  enforceActiveSwapNetwork();
  syncConnectedBep20AddressToDestInput();
});
enforceActiveSwapNetwork();
syncConnectedBep20AddressToDestInput();
seedExistingIncomingHashes();
startIncomingMecWatcher();
hideElsSplashScreen();
restorePublicTestnetSwapOrder();

setInterval(() => {
  if (!activePublicTestnetOrder?.orderId) return;
  if (["SELESAI", "CANCELLED", "REVIEW", "PAYOUT_GAGAL"].includes(activePublicTestnetOrder.status)) return;
  refreshPublicTestnetSwapStatus();
}, 15000);

setInterval(syncMecPriceByUtc, 60 * 1000);
setInterval(updateTimeGreeting, 60 * 1000);
setInterval(() => {
  fetchLiveUsdToIdr(true);
}, 5 * 60 * 1000);