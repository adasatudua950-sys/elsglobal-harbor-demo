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
const TESTNET_FAUCET_ADDRESS = "me1tj4ycvkunqw4wvg2898nx8n6c6eem6fc036vn0";
const LOCKED_RPC_URL = "https://beta-hub-26657.explorer-testnet.me";
const LOCKED_CHAIN_ID = "mechain_400-1";
const LOCKED_EXPLORER_URL = "https://www.explorer-testnet.me/";

const LOCKED_MAINNET_CHAIN_ID = "me-chain";
const LOCKED_MAINNET_EXPLORER_URL = "https://explorer.mec.me/";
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
    missingHashMainnet: "Silakan kirim MEC Mainnet ke alamat merchant lalu refresh atau tempel<strong> Tx Hash Mainnet (64 hex)</strong> sebelum konfirmasi.",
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
let activeJalur2Network = "testnet";
let statusPollTimer = null;
let incomingWatcherTimer = null;
let currentOrderContext = null;
let lastRenderedMecUsd = null;
let isStablecoinMode = false;
let selectedStablecoinAsset = "USDT";
let currentExpectedMecAmount = 0;
let watcherSessionStartedAt = Date.now() - 120000;
let seenIncomingTxSet = new Set();
let detectedSenderAddress = "";
let detectedIncomingTxHash = "";
let detectedRecipientAddress = "";
let isIncomingTxLocked = false;
const reportedIncomingTxSet = new Set();

function normalizeTxHashInput(rawHash) {
  return String(rawHash || "").trim().replace(/\s+/g, "");
}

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
    rpcUrl: LOCKED_RPC_URL,
    chainId: LOCKED_CHAIN_ID,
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
      descEl.innerHTML = `${t("jalur2MainnetDescPrefix")}${escapeHtml(LOCKED_MAINNET_CHAIN_ID)}${t("jalur2MainnetDescSuffix")}<div class="jalur2-merchant-box"><span class="jalur2-merchant-label">${escapeHtml(t("jalur2MerchantLabel"))}</span><div class="jalur2-merchant-row"><code class="jalur2-merchant-code">${escapeHtml(getMerchantAddressForContext(true))}</code><button type="button" class="btn-copy" onclick="copyTextValue('${escapeHtml(getMerchantAddressForContext(true))}', this)">${escapeHtml(t("copyBtn"))}</button></div></div>`;
    }
    const faucetSlotEl = document.getElementById("jalur2FaucetSlot");
    if (faucetSlotEl) {
      faucetSlotEl.innerHTML = "";
    }
    if (metaGridEl) {
      metaGridEl.innerHTML = `
        <div class="testnet-meta-item">
          <span>${escapeHtml(t("jalur2MainnetChainId"))}</span>
          <code>${escapeHtml(LOCKED_MAINNET_CHAIN_ID)}</code>
        </div>
        <div class="testnet-meta-item">
          <span>${escapeHtml(t("jalur2MainnetExplorer"))}</span>
          <code>${escapeHtml(LOCKED_MAINNET_EXPLORER_URL.replace(/\/+$/, ""))}</code>
        </div>
        <div class="testnet-meta-item">
          <span>${escapeHtml(t("jalur2MainnetBridge"))}</span>
          <code>${escapeHtml(LOCKED_MAINNET_BRIDGE_URL.replace(/\/+$/, ""))}</code>
        </div>
      `;
    }
    if (simBtnEl) simBtnEl.style.display = "none";
    if (linksEl) {
      linksEl.style.marginLeft = "0";
      linksEl.innerHTML = "";
    }
    if (hashInputEl) {
      hashInputEl.placeholder = t("jalur2MainnetHashPlaceholder");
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

function setPaymentMethod(method) {
  activePaymentMethod = method === "web3" ? "web3" : "mepass";
  const isMepass = activePaymentMethod === "mepass";
  document.getElementById("tabMepass").classList.toggle("active", isMepass);
  document.getElementById("tabWeb3").classList.toggle("active", !isMepass);
  document.getElementById("mepassQrPanel").style.display = isMepass ? "block" : "none";
  document.getElementById("jalur2Panel").style.display = !isMepass ? "block" : "none";
  if (isMepass) {
    document.getElementById("payBtn").textContent = t("payBtnDefault");
    startIncomingMecWatcher();
  } else {
    stopIncomingMecWatcher();
    setJalur2Network(activeJalur2Network);
  }
}

function syncTxHashFromMepass(val) {
  const clean = String(val || "").trim();
  const jalur2Input = document.getElementById("jalur2TxHash");
  if (jalur2Input && jalur2Input.value.trim() !== clean) {
    jalur2Input.value = clean;
  }
}

function syncTxHashFromJalur2(val) {
  const clean = String(val || "").trim();
  const mainInput = document.getElementById("manualTxHash");
  if (mainInput && mainInput.value.trim() !== clean) {
    mainInput.value = clean;
  }
  syncActualSentMecFromInput(clean);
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

let detectedActualMecAmount = "";

function parseNormalizedMecUnit(rawAmountStr) {
  if (rawAmountStr === undefined || rawAmountStr === null) return "";
  const rawStr = String(rawAmountStr).trim();
  if (!rawStr) return "";

  const isAtto = /(?:^|[^a-z])amec(?:$|[^a-z])/i.test(rawStr);
  const isMicro = /(?:^|[^a-z])umec(?:$|[^a-z])/i.test(rawStr);

  // Ambil angka sebelum satuan denom bila ada (misal "1200umec" -> "1200")
  const denomMatch = rawStr.match(/(-?\d+(?:[.,]\d+)?)\s*(?:amec|umec|mmec|mec)?/i);
  const rawNumToken = denomMatch ? denomMatch[1] : rawStr;
  const normalizedNumStr = String(rawNumToken).replace(/,/g, ".");
  const match = normalizedNumStr.match(/-?\d+(?:\.\d+)?/);
  if (!match) return "";

  let num = Number(match[0]);
  if (!Number.isFinite(num) || num <= 0) return "";

  const hasDecimalDot = match[0].includes(".");

  if (hasDecimalDot) {
    return Number(num.toFixed(6)).toString();
  }

  if (isAtto) {
    num = num / 1e18;
  } else if (isMicro) {
    num = num / 1e6;
  } else if (num >= 1e14) {
    num = num / 1e18;
  } else if (num >= 1e7) {
    num = num / 1e6;
  }

  return Number(num.toFixed(6)).toString();
}

function extractRecipientMecFromTxResp(respObj, txItem, targetAddressesSet) {
  console.log("RAW_TX_EVENT:", respObj?.events, txItem?.body?.messages);
  if (!respObj && !txItem) return "";

  const isMecDenomStr = (val) => {
    const s = String(val || "").trim().toLowerCase();
    if (!s) return false;
    if (/^\d+(?:\.\d+)?$/.test(s)) return true;
    return /(?:a|u|m)?mec\b/.test(s);
  };

  const msgs = txItem?.body?.messages || [];
  if (Array.isArray(msgs)) {
    for (const msg of msgs) {
      const toAddr = String(msg?.to_address || msg?.recipient || msg?.to || "").trim().toLowerCase();
      if (!toAddr || !targetAddressesSet.has(toAddr)) continue;
      if (Array.isArray(msg?.amount)) {
        const mecCoin = msg.amount.find(c => isMecDenomStr(c?.denom));
        if (mecCoin && mecCoin.amount !== undefined) {
          const parsed = parseNormalizedMecUnit(
            mecCoin.denom ? `${mecCoin.amount}${mecCoin.denom}` : mecCoin.amount
          );
          if (parsed) return parsed;
        }
      }
      if (msg?.amount !== undefined && typeof msg.amount !== "object" && isMecDenomStr(msg.amount)) {
        const parsed = parseNormalizedMecUnit(msg.amount);
        if (parsed) return parsed;
      }
    }
  }

  const events = respObj?.events || [];
  for (const ev of events) {
    if (ev?.type !== "transfer" || !Array.isArray(ev?.attributes)) continue;
    let isTarget = false;
    let rawAmt = "";
    for (const attr of ev.attributes) {
      const k = String(attr.key || "").trim();
      const v = String(attr.value || "").trim();
      if (k === "recipient" && targetAddressesSet.has(v.toLowerCase())) isTarget = true;
      if (k === "amount" && isMecDenomStr(v)) rawAmt = v;
    }
    if (isTarget && rawAmt) {
      const parsed = parseNormalizedMecUnit(rawAmt);
      if (parsed) return parsed;
    }
  }

  return "";
}

function normalizeTestnetMecValue_(rawAmountStr) {
  return parseNormalizedMecUnit(rawAmountStr);
}

function extractMecForRecipientFromEvents_(events, recipientAddr) {
  if (!Array.isArray(events) || !recipientAddr) return "";
  const targetLower = String(recipientAddr).trim().toLowerCase();

  for (let i = 0; i < events.length; i++) {
    const ev = events[i];
    if (ev?.type === "transfer" && Array.isArray(ev?.attributes)) {
      let matchedRecipient = false;
      let rawAmt = "";

      for (let j = 0; j < ev.attributes.length; j++) {
        const key = String(ev.attributes[j]?.key || "").trim();
        const val = String(ev.attributes[j]?.value || "").trim();
        if (key === "recipient" && val.toLowerCase() === targetLower) {
          matchedRecipient = true;
        }
        if (key === "amount") {
          rawAmt = val;
        }
      }

      if (matchedRecipient && rawAmt) {
        const parsed = normalizeTestnetMecValue_(rawAmt);
        if (parsed) return parsed;
      }
    }
  }
  return "";
}

async function fetchTestnetTxViaRpc(txHash) {
  const cleanHex = String(txHash || "").trim().replace(/^0x/i, "").toUpperCase();
  if (!/^[0-9A-F]{64}$/.test(cleanHex)) return null;

  const rpcUrls = [
    typeof LOCKED_RPC_URL !== "undefined" ? LOCKED_RPC_URL : "",
    "https://beta-hub-26657.explorer-testnet.me"
  ].filter(Boolean);

  const hashCandidates = [`0x${cleanHex}`, cleanHex];
  if (typeof encodeHexToBase64TxHash === "function") {
    const b64 = encodeHexToBase64TxHash(cleanHex);
    if (b64) hashCandidates.push(b64);
  }

  for (const rpcUrl of rpcUrls) {
    for (const hParam of hashCandidates) {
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
        const txResult = json?.result?.tx_result;
        if (json?.result?.hash && txResult && Number(txResult.code ?? 0) === 0) {
          return {
            tx_response: {
              txhash: cleanHex,
              code: Number(txResult.code ?? 0),
              events: txResult.events || []
            },
            tx: null
          };
        }
      } catch (err) {
      } finally {
        clearTimeout(timer);
      }
    }
  }

  return null;
}

async function resolveActualSentMecForHash(rawHash, isMainnetCtx) {
  const cleanHash = normalizeTxHashInput(rawHash).replace(/^0x/i, "").toUpperCase();
  if (!cleanHash || !/^[0-9A-F]{64}$/.test(cleanHash)) {
    return "";
  }

  const targetSet = new Set(
    isMainnetCtx
      ? [getMerchantAddress().toLowerCase()]
      : [getMerchantAddress().toLowerCase(), TESTNET_FAUCET_ADDRESS.toLowerCase()]
  );

  const restBase = isMainnetCtx
    ? "https://api.mec.me"
    : "https://beta-hub-1317.explorer-testnet.me";

  const endpoints = [
    `${restBase}/cosmos/tx/v1beta1/txs/${cleanHash}`,
    `${restBase}/cosmos/tx/v1beta1/txs/${cleanHash.toLowerCase()}`
  ];

  for (const url of endpoints) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 4500);
    try {
      const res = await fetch(url, { signal: controller.signal, cache: "no-store" });
      if (!res.ok) continue;
      const data = await res.json();
      const resp = data?.tx_response || null;
      const txItem = data?.tx || null;
      if (!resp || Number(resp?.code ?? 0) !== 0) continue;

      const mecVal = extractRecipientMecFromTxResp(resp, txItem, targetSet);
      if (mecVal) return mecVal;
    } catch (e) {
    } finally {
      clearTimeout(timer);
    }
  }

  if (!isMainnetCtx) {
    const rpcData = await fetchTestnetTxViaRpc(cleanHash);
    const events = rpcData?.tx_response?.events || [];
    for (const addr of targetSet) {
      const rpcMec = extractMecForRecipientFromEvents_(events, addr);
      if (rpcMec) return rpcMec;
    }
  }

  return "";
}

async function syncActualSentMecFromInput(rawHash) {
  const clean = normalizeTxHashInput(rawHash);
  if (!clean || isValidSimulatedTestnetHash(clean) || !isValidRealBlockchainTxHash(clean)) {
    detectedActualMecAmount = "";
    return "";
  }
  const isMainnetCtx = activePaymentMethod === "mepass" ? true : isMainnetModeGlobal();
  const actualVal = await resolveActualSentMecForHash(clean, isMainnetCtx);
  detectedActualMecAmount = actualVal || "";
  return detectedActualMecAmount;
}

function getResolvedTxHash() {
  const mainInput = document.getElementById("manualTxHash");
  const jalur2Input = document.getElementById("jalur2TxHash");
  const mainVal = normalizeTxHashInput(mainInput?.value || "");
  const jalur2Val = normalizeTxHashInput(jalur2Input?.value || "");

  if (activePaymentMethod === "web3") {
    if (jalur2Val) return jalur2Val;
    if (mainVal) return mainVal;
    return "";
  }
  if (mainVal) return mainVal;
  if (jalur2Val) return jalur2Val;
  return "";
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
  detectedIncomingTxHash = demoHash;
  isIncomingTxLocked = true;
  const hashInput = document.getElementById("manualTxHash");
  if (hashInput) {
    hashInput.value = demoHash;
    hashInput.dataset.autoDetected = "0";
  }
  const jalur2Input = document.getElementById("jalur2TxHash");
  if (jalur2Input) {
    jalur2Input.value = demoHash;
    jalur2Input.dataset.autoDetected = "0";
  }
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
  const addr = getMerchantAddress();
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

function handleManualTxHashInput(inputEl) {
  if (!inputEl) return;
  const val = inputEl.value.trim();
  syncTxHashFromMepass(val);
  if (!val) {
    inputEl.dataset.autoDetected = "0";
    isIncomingTxLocked = false;
    detectedIncomingTxHash = "";
    detectedSenderAddress = "";
    detectedRecipientAddress = "";
    renderWatcherState(false);
  } else if (inputEl.dataset.autoDetected === "1" && val.toUpperCase() !== detectedIncomingTxHash) {
    detectedIncomingTxHash = val;
    isIncomingTxLocked = true;
    renderWatcherState(true);
  }
  syncActualSentMecFromInput(val);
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

// EIP-6963 provider discovery listener
window.__elsEip6963Providers = window.__elsEip6963Providers || [];
window.addEventListener("eip6963:announceProvider", function(event) {
  const detail = event && event.detail;
  if (!detail || !isEvmProviderLike(detail.provider)) return;
  const exists = window.__elsEip6963Providers.some(function(entry) {
    return entry.provider === detail.provider || (entry.info && detail.info && entry.info.uuid === detail.info.uuid);
  });
  if (!exists) {
    window.__elsEip6963Providers.push(detail);
  }
  restoreConnectedWallet();
});
try {
  window.dispatchEvent(new Event("eip6963:requestProvider"));
} catch (e) {}

// Web3 provider and transaction helpers
function isEvmProviderLike(p) {
  return Boolean(p && typeof p.request === "function");
}

function getMetaEarthCandidateProviders() {
  const candidates = [];
  const seen = new Set();

  const addCandidate = (prov, label) => {
    if (!isEvmProviderLike(prov) || seen.has(prov)) return;
    seen.add(prov);
    candidates.push({ provider: prov, label });
  };

  const directKeys = Object.keys(window).filter((key) => {
    const low = key.toLowerCase();
    return (
      low.includes("metaearth") ||
      low.includes("meta_earth") ||
      low.includes("earth") ||
      low.includes("mepass") ||
      low.includes("me_wallet") ||
      low.includes("mewallet") ||
      low === "me"
    );
  });

  for (const key of directKeys) {
    const val = window[key];
    if (!val) continue;
    if (isEvmProviderLike(val)) {
      addCandidate(val, `Meta Earth Wallet (${key})`);
    } else if (val.provider && isEvmProviderLike(val.provider)) {
      addCandidate(val.provider, `Meta Earth Wallet (${key}.provider)`);
    } else if (val.ethereum && isEvmProviderLike(val.ethereum)) {
      addCandidate(val.ethereum, `Meta Earth Wallet (${key}.ethereum)`);
    } else if (val.wallet && isEvmProviderLike(val.wallet)) {
      addCandidate(val.wallet, `Meta Earth Wallet (${key}.wallet)`);
    }
  }

  if (window.ethereum && Array.isArray(window.ethereum.providers)) {
    for (const p of window.ethereum.providers) {
      if (!isEvmProviderLike(p)) continue;
      const infoName = String(p?.info?.name || p?.name || "").toLowerCase();
      const flags = Object.keys(p).join(" ").toLowerCase();
      if (
        p.isMetaEarth ||
        p.isMEWallet ||
        p.isMeWallet ||
        infoName.includes("meta earth") ||
        infoName.includes("me pass") ||
        flags.includes("metaearth") ||
        flags.includes("earth")
      ) {
        addCandidate(p, "Meta Earth Wallet");
      }
    }
  }

  if (Array.isArray(window.__elsEip6963Providers)) {
    for (const item of window.__elsEip6963Providers) {
      const lowName = String(item?.info?.name || "").toLowerCase();
      const lowRdns = String(item?.info?.rdns || "").toLowerCase();
      if (
        lowName.includes("meta earth") ||
        lowName.includes("me pass") ||
        lowRdns.includes("metaearth") ||
        lowRdns.includes("earth")
      ) {
        addCandidate(item.provider, item.info.name || "Meta Earth Wallet");
      }
    }
  }

  return candidates;
}

function getPreferredEvmProvider() {
  const meCandidates = getMetaEarthCandidateProviders();
  if (meCandidates.length > 0) {
    return meCandidates[0];
  }

  if (window.okxwallet && isEvmProviderLike(window.okxwallet)) {
    return { provider: window.okxwallet, label: "OKX Wallet" };
  }

  if (window.ethereum && Array.isArray(window.ethereum.providers) && window.ethereum.providers.length > 0) {
    const okxProv = window.ethereum.providers.find(p => p && p.isOkxWallet);
    if (isEvmProviderLike(okxProv)) {
      return { provider: okxProv, label: "OKX Wallet" };
    }
    const mmProv = window.ethereum.providers.find(p => p && p.isMetaMask);
    if (isEvmProviderLike(mmProv)) {
      return { provider: mmProv, label: "MetaMask" };
    }
  }

  if (window.ethereum && isEvmProviderLike(window.ethereum)) {
    return {
      provider: window.ethereum,
      label: window.ethereum.isOkxWallet ? "OKX Wallet" : "MetaMask / Web3"
    };
  }

  return null;
}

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

// On-chain incoming transfer watcher (shows only the latest user transaction hash)
function renderWatcherState(isMatched) {
  const boxEl = document.getElementById("onchainWatcherBox");
  const titleEl = document.getElementById("watcherStatusTitle");
  const detailEl = document.getElementById("watcherStatusDetail");
  const senderRow = document.getElementById("watcherSenderRow");
  const senderCode = document.getElementById("watcherSenderAddr");
  const hashRow = document.getElementById("watcherHashRow");
  const hashCode = document.getElementById("watcherDetectedHash");
  const checkBtn = document.getElementById("btnScanNow");

  if (!boxEl || !titleEl || !detailEl) return;
  if (checkBtn) checkBtn.textContent = t("watcherCheckNowBtn");
  const sLbl = document.getElementById("watcherSenderLabel");
  const hLbl = document.getElementById("watcherHashLabel");
  if (sLbl) sLbl.textContent = t("watcherSenderLabel");
  if (hLbl) hLbl.textContent = currentLang === "en" ? "Last Tx Hash:" : "Hash Transaksi Terakhir:";

  const latestHashToShow = getResolvedTxHash() || getLatestUserSubmittedHash();
  const hasLatestHash = Boolean(latestHashToShow);

  boxEl.classList.toggle("is-matched", hasLatestHash);

  const isMainnetWatcher = activePaymentMethod === "mepass" ? true : isMainnetModeGlobal();
  const netLabel = isMainnetWatcher
    ? `Mainnet (${LOCKED_MAINNET_CHAIN_ID})`
    : `Testnet (${LOCKED_CHAIN_ID})`;

  if (hasLatestHash) {
    titleEl.textContent = currentLang === "en"
      ? `Last Transaction Hash • ${netLabel}`
      : `Hash Transaksi Terakhir • ${netLabel}`;
    detailEl.textContent = currentLang === "en"
      ? `Displaying your latest transaction hash on ${netLabel} so it does not keep changing.`
      : `Menampilkan hash transaksi terakhir Anda pada ${netLabel} agar tidak berganti-ganti.`;
    if (senderRow) senderRow.classList.add("hidden-ui");
    if (hashRow && hashCode) {
      hashRow.classList.remove("hidden-ui");
      hashCode.textContent = latestHashToShow;
    }
  } else {
    titleEl.textContent = currentLang === "en"
      ? `Last Transaction Hash • ${netLabel}`
      : `Hash Transaksi Terakhir • ${netLabel}`;
    const activeWatchAddr = getMerchantAddressForContext(isMainnetWatcher);
    detailEl.textContent = currentLang === "en"
      ? `Monitoring ${netLabel} wallet (${activeWatchAddr}). Refresh or Paste Tx Hash to record your latest hash.`
      : `Memantau wallet ${netLabel} (${activeWatchAddr}). Refresh atau Tempel Tx Hash untuk mencatat hash terakhir Anda.`;
    if (senderRow) senderRow.classList.add("hidden-ui");
    if (hashRow) hashRow.classList.add("hidden-ui");
  }
}

function resetIncomingWatcherBaseline() {
  watcherSessionStartedAt = Date.now() - 120000;
  isIncomingTxLocked = false;
  detectedSenderAddress = "";
  detectedIncomingTxHash = "";
  detectedRecipientAddress = "";
  const manualInput = document.getElementById("manualTxHash");
  if (manualInput && manualInput.dataset.autoDetected === "1") {
    manualInput.value = "";
    manualInput.dataset.autoDetected = "0";
  }
  const jalur2Input = document.getElementById("jalur2TxHash");
  if (jalur2Input && jalur2Input.dataset.autoDetected === "1") {
    jalur2Input.value = "";
    jalur2Input.dataset.autoDetected = "0";
  }
  renderWatcherState(false);
}

function extractSenderAndRecipientFromTx(txItem, respObj, targetSet) {
  if (!respObj && !txItem) return null;
  let sender = "";
  let recipient = "";
  let amountStr = "";

  const msgs = txItem?.body?.messages || [];
  if (Array.isArray(msgs)) {
    for (const msg of msgs) {
      const toAddr = String(msg?.to_address || msg?.recipient || msg?.to || "").trim().toLowerCase();
      const fromAddr = String(msg?.from_address || msg?.sender || msg?.from || "").trim();
      if (toAddr && targetSet.has(toAddr)) {
        sender = fromAddr;
        recipient = toAddr;
        if (Array.isArray(msg?.amount) && msg.amount[0]?.amount) {
          amountStr = String(msg.amount[0].amount);
        }
        break;
      }
    }
  }

  if (!recipient) {
    const events = respObj?.events || [];
    for (const ev of events) {
      if (ev?.type === "transfer" && Array.isArray(ev?.attributes)) {
        let evSender = "";
        let evRecipient = "";
        let evAmount = "";
        for (const attr of ev.attributes) {
          const k = String(attr.key || "").trim();
          const v = String(attr.value || "").trim();
          if (k === "sender") evSender = v;
          if (k === "recipient") evRecipient = v.toLowerCase();
          if (k === "amount") evAmount = v;
        }
        if (evRecipient && targetSet.has(evRecipient)) {
          if (!sender && evSender) sender = evSender;
          recipient = evRecipient;
          amountStr = evAmount;
          break;
        }
      }
    }
  }

  if (!recipient && !sender) return null;
  return { sender, recipient, amount: amountStr };
}

function getSeenSetForNetwork(isMainnetCtx) {
  return isMainnetCtx ? seenMainnetTxSet : seenTestnetTxSet;
}

function getUsedSetForNetwork(isMainnetCtx) {
  return getUsedTxHashSet(isMainnetCtx ? "mainnet" : "testnet");
}

async function sendIncomingTxToGoogleSheets(txInfo) {
  if (!isSheetsConfigured() || !txInfo || !txInfo.txHash) {
    return false;
  }

  const normHash = normalizeHashForUsageCheck(txInfo.txHash);
  const netScope = txInfo.network || (activePaymentMethod === "mepass" ? "mainnet" : (isMainnetModeGlobal() ? "mainnet" : "testnet"));
  const dedupKey = `${netScope}:${normHash}`;
  if (!normHash || reportedIncomingTxSet.has(dedupKey)) {
    return false;
  }

  reportedIncomingTxSet.add(dedupKey);

  const payload = {
    eventType: "incoming_tx",
    sheet: "TX_MEC_INCOMING",
    timestamp: new Date().toISOString(),
    txHash: normHash,
    senderAddress: txInfo.sender || "",
    recipientAddress: txInfo.recipient || getMerchantAddressForContext(netScope === "mainnet"),
    merchantAddress: getMerchantAddressForContext(netScope === "mainnet"),
    network: netScope,
    chainId: netScope === "mainnet" ? LOCKED_MAINNET_CHAIN_ID : LOCKED_CHAIN_ID,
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

async function fetchRecentIncomingTransfers() {
  const merchantLower = getMerchantAddress().toLowerCase();
  const faucetLower = TESTNET_FAUCET_ADDRESS.toLowerCase();
  const isMainnetCtx = activePaymentMethod === "mepass" ? true : isMainnetModeGlobal();
  const targetSet = new Set(isMainnetCtx ? [merchantLower] : [merchantLower, faucetLower]);
  const restBase = isMainnetCtx
    ? "https://api.mec.me"
    : "https://beta-hub-1317.explorer-testnet.me";
  const seenSet = getSeenSetForNetwork(isMainnetCtx);

  const endpoints = isMainnetCtx
    ? [
        `${restBase}/cosmos/tx/v1beta1/txs?order_by=ORDER_BY_DESC&pagination.limit=15&events=transfer.recipient='${encodeURIComponent(getMerchantAddress())}'`,
        `${restBase}/cosmos/tx/v1beta1/txs?order_by=ORDER_BY_DESC&pagination.limit=15`
      ]
    : [
        `${restBase}/cosmos/tx/v1beta1/txs?order_by=ORDER_BY_DESC&pagination.limit=15&events=transfer.recipient='${encodeURIComponent(TESTNET_FAUCET_ADDRESS)}'`,
        `${restBase}/cosmos/tx/v1beta1/txs?order_by=ORDER_BY_DESC&pagination.limit=15&events=transfer.recipient='${encodeURIComponent(getMerchantAddress())}'`,
        `${restBase}/cosmos/tx/v1beta1/txs?order_by=ORDER_BY_DESC&pagination.limit=15`
      ];

  for (const ep of endpoints) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 4500);
    try {
      const res = await fetch(ep, { signal: controller.signal, cache: "no-store" });
      if (!res.ok) continue;
      const data = await res.json();

      if (Array.isArray(data?.tx_responses)) {
        for (let i = 0; i < data.tx_responses.length; i++) {
          const resp = data.tx_responses[i];
          const txItem = Array.isArray(data.txs) ? data.txs[i] : null;
          const hash = normalizeTxHashInput(resp?.txhash).toUpperCase();
          if (!hash || Number(resp?.code ?? 0) !== 0) continue;

          const parsed = extractSenderAndRecipientFromTx(txItem, resp, targetSet);
          if (!parsed || !parsed.recipient) continue;

          if (!seenSet.has(hash)) {
            seenSet.add(hash);
            return {
              txHash: hash,
              sender: parsed.sender || "",
              recipient: parsed.recipient,
              isFaucet: !isMainnetCtx && parsed.recipient === faucetLower,
              network: isMainnetCtx ? "mainnet" : "testnet"
            };
          }
        }
      }
    } catch (e) {
    } finally {
      clearTimeout(timer);
    }
  }
  return null;
}

const USED_TX_HASHES_MAINNET_KEY = "elsglobal_used_tx_hashes_mainnet_v1";
const USED_TX_HASHES_TESTNET_KEY = "elsglobal_used_tx_hashes_testnet_v1";
let seenMainnetTxSet = new Set();
let seenTestnetTxSet = new Set();
let isMainnetBaselineSeeded = false;
let isTestnetBaselineSeeded = false;

function normalizeHashForUsageCheck(hash) {
  return normalizeTxHashInput(hash).replace(/^0x/i, "").toUpperCase();
}

function getUsedTxHashKey(networkScope = null) {
  if (networkScope === "mainnet") return USED_TX_HASHES_MAINNET_KEY;
  if (networkScope === "testnet") return USED_TX_HASHES_TESTNET_KEY;
  const isMainnetCtx = activePaymentMethod === "mepass" ? true : isMainnetModeGlobal();
  return isMainnetCtx ? USED_TX_HASHES_MAINNET_KEY : USED_TX_HASHES_TESTNET_KEY;
}

function getUsedTxHashSet(networkScope = null) {
  const usedSet = new Set();
  const targetKey = getUsedTxHashKey(networkScope);
  const targetNet = networkScope || (activePaymentMethod === "mepass" ? "mainnet" : (isMainnetModeGlobal() ? "mainnet" : "testnet"));
  try {
    const raw = safeStorageGet(window.localStorage, targetKey);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        for (const item of parsed) {
          const norm = normalizeHashForUsageCheck(item);
          if (norm) usedSet.add(norm);
        }
      }
    }
  } catch (e) {}

  try {
    const hist = getOrderHistoryList();
    if (Array.isArray(hist)) {
      for (const ord of hist) {
        if (!ord || !ord.txHash) continue;
        const ordNet = ord.network || (ord.isMainnet ? "mainnet" : "testnet");
        if (ordNet === targetNet) {
          const norm = normalizeHashForUsageCheck(ord.txHash);
          if (norm) usedSet.add(norm);
        }
      }
    }
  } catch (e) {}

  return usedSet;
}

function markTxHashAsUsed(hash, networkScope = null) {
  const norm = normalizeHashForUsageCheck(hash);
  if (!norm) return;
  const targetKey = getUsedTxHashKey(networkScope);
  const usedSet = getUsedTxHashSet(networkScope);
  usedSet.add(norm);
  try {
    safeStorageSet(window.localStorage, targetKey, JSON.stringify(Array.from(usedSet)));
  } catch (e) {}
}

async function isTxHashAlreadyUsedRemoteOrLocal(rawHash, networkScope = null) {
  const norm = normalizeHashForUsageCheck(rawHash);
  if (!norm) return false;
  const targetNet = networkScope || (activePaymentMethod === "mepass" ? "mainnet" : (isMainnetModeGlobal() ? "mainnet" : "testnet"));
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

async function seedMainnetIncomingHashes() {
  const merchantAddr = getMerchantAddress();
  const endpoints = [
    `https://api.mec.me/cosmos/tx/v1beta1/txs?order_by=ORDER_BY_DESC&pagination.limit=20&events=transfer.recipient='${encodeURIComponent(merchantAddr)}'`,
    `https://api.mec.me/cosmos/tx/v1beta1/txs?order_by=ORDER_BY_DESC&pagination.limit=20`
  ];

  for (const ep of endpoints) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 4000);
    try {
      const res = await fetch(ep, { signal: controller.signal, cache: "no-store" });
      if (!res.ok) continue;
      const data = await res.json();
      if (Array.isArray(data?.tx_responses)) {
        for (const resp of data.tx_responses) {
          const h = normalizeTxHashInput(resp?.txhash).toUpperCase();
          if (h) seenMainnetTxSet.add(h);
        }
      }
    } catch (e) {
    } finally {
      clearTimeout(timer);
    }
  }
  isMainnetBaselineSeeded = true;
}

async function seedTestnetIncomingHashes() {
  const merchantAddr = getMerchantAddress();
  const endpoints = [
    `https://beta-hub-1317.explorer-testnet.me/cosmos/tx/v1beta1/txs?order_by=ORDER_BY_DESC&pagination.limit=20&events=transfer.recipient='${encodeURIComponent(TESTNET_FAUCET_ADDRESS)}'`,
    `https://beta-hub-1317.explorer-testnet.me/cosmos/tx/v1beta1/txs?order_by=ORDER_BY_DESC&pagination.limit=20&events=transfer.recipient='${encodeURIComponent(merchantAddr)}'`,
    `https://beta-hub-1317.explorer-testnet.me/cosmos/tx/v1beta1/txs?order_by=ORDER_BY_DESC&pagination.limit=20`
  ];

  for (const ep of endpoints) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 4000);
    try {
      const res = await fetch(ep, { signal: controller.signal, cache: "no-store" });
      if (!res.ok) continue;
      const data = await res.json();
      if (Array.isArray(data?.tx_responses)) {
        for (const resp of data.tx_responses) {
          const h = normalizeTxHashInput(resp?.txhash).toUpperCase();
          if (h) seenTestnetTxSet.add(h);
        }
      }
    } catch (e) {
    } finally {
      clearTimeout(timer);
    }
  }
  isTestnetBaselineSeeded = true;
}

async function readTestnetTxDetails(rawHash) {
  const clean = String(rawHash || "").trim();
  if (!clean) return null;
  if (isValidSimulatedTestnetHash(clean)) {
    return {
      valid: true,
      simulated: true,
      txHash: clean.toUpperCase(),
      code: 0,
      sender: "",
      recipient: ""
    };
  }
  const hexOnly = clean.replace(/^0x/i, "").toUpperCase();
  if (!/^[0-9A-F]{64}$/.test(hexOnly)) {
    return { valid: false, reason: t("verifyErrFormat") };
  }
  const verified = await verifyTestnetTxHashOnChain(hexOnly);
  if (!verified.ok) {
    return { valid: false, reason: verified.reason || t("verifyErrNotFound") };
  }
  const respObj = verified.txResponse || {};
  const allTargets = new Set([
    getMerchantAddress().toLowerCase(),
    TESTNET_FAUCET_ADDRESS.toLowerCase()
  ]);
  const parsed = extractSenderAndRecipientFromTx(respObj?.tx || null, respObj, allTargets);
  return {
    valid: true,
    simulated: false,
    txHash: hexOnly,
    code: Number(respObj?.code ?? respObj?.tx_result?.code ?? 0),
    sender: parsed?.sender || "",
    recipient: parsed?.recipient || ""
  };
}

async function seedExistingIncomingHashes() {
  await Promise.all([seedMainnetIncomingHashes(), seedTestnetIncomingHashes()]);
}

async function pollIncomingTxInBackground() {
  if (document.hidden) return;
  const isMainnetCtx = activePaymentMethod === "mepass" ? true : isMainnetModeGlobal();
  const netScope = isMainnetCtx ? "mainnet" : "testnet";
  if (isMainnetCtx && !isMainnetBaselineSeeded) return;
  if (!isMainnetCtx && !isTestnetBaselineSeeded) return;
  if (isIncomingTxLocked && detectedIncomingTxHash) {
    stopIncomingMecWatcher();
    return;
  }

  const mainInput = document.getElementById("manualTxHash");
  const jalur2Input = document.getElementById("jalur2TxHash");
  const userTypedManual =
    (mainInput && mainInput.value.trim() && mainInput.dataset.autoDetected !== "1") ||
    (jalur2Input && jalur2Input.value.trim() && jalur2Input.dataset.autoDetected !== "1");
  if (userTypedManual) return;

  const found = await fetchRecentIncomingTransfers();
  if (found && found.txHash) {
    const candidateHash = normalizeTxHashInput(found.txHash).toUpperCase();
    if (!candidateHash || getUsedTxHashSet(netScope).has(normalizeHashForUsageCheck(candidateHash))) return;

    detectedIncomingTxHash = candidateHash;
    detectedRecipientAddress = found.recipient || "";
    if (found.sender && !detectedSenderAddress) {
      detectedSenderAddress = found.sender;
    }
    isIncomingTxLocked = true;

    if (mainInput) {
      mainInput.value = candidateHash;
      mainInput.dataset.autoDetected = "1";
    }
    if (jalur2Input) {
      jalur2Input.value = candidateHash;
      jalur2Input.dataset.autoDetected = "1";
    }
    sendIncomingTxToGoogleSheets({
      txHash: candidateHash,
      sender: found.sender || "",
      recipient: found.recipient || "",
      isFaucet: Boolean(found.isFaucet),
      network: netScope
    });
    renderWatcherState(true);
    stopIncomingMecWatcher();
  }
}

async function fetchLatestChainTxHashForRefresh(isMainnetCtx) {
  const merchantAddr = getMerchantAddress();
  const merchantLower = merchantAddr.toLowerCase();
  const faucetLower = TESTNET_FAUCET_ADDRESS.toLowerCase();
  const targetSet = new Set(isMainnetCtx ? [merchantLower] : [merchantLower, faucetLower]);
  const restBase = isMainnetCtx
    ? "https://api.mec.me"
    : "https://beta-hub-1317.explorer-testnet.me";

  const endpoints = isMainnetCtx
    ? [
        `${restBase}/cosmos/tx/v1beta1/txs?order_by=ORDER_BY_DESC&pagination.limit=15&events=transfer.recipient='${encodeURIComponent(merchantAddr)}'`,
        `${restBase}/cosmos/tx/v1beta1/txs?order_by=ORDER_BY_DESC&pagination.limit=15`
      ]
    : [
        `${restBase}/cosmos/tx/v1beta1/txs?order_by=ORDER_BY_DESC&pagination.limit=15&events=transfer.recipient='${encodeURIComponent(TESTNET_FAUCET_ADDRESS)}'`,
        `${restBase}/cosmos/tx/v1beta1/txs?order_by=ORDER_BY_DESC&pagination.limit=15&events=transfer.recipient='${encodeURIComponent(merchantAddr)}'`,
        `${restBase}/cosmos/tx/v1beta1/txs?order_by=ORDER_BY_DESC&pagination.limit=15`
      ];

  for (const ep of endpoints) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 4500);
    try {
      const res = await fetch(ep, { signal: controller.signal, cache: "no-store" });
      if (!res.ok) continue;
      const data = await res.json();
      if (Array.isArray(data?.tx_responses)) {
        for (let i = 0; i < data.tx_responses.length; i++) {
          const resp = data.tx_responses[i];
          const txItem = Array.isArray(data.txs) ? data.txs[i] : null;
          const hash = normalizeTxHashInput(resp?.txhash).toUpperCase();
          if (!hash || Number(resp?.code ?? 0) !== 0) continue;
          const parsed = extractSenderAndRecipientFromTx(txItem, resp, targetSet);
          if (parsed && parsed.recipient) {
            return {
              txHash: hash,
              sender: parsed.sender || "",
              recipient: parsed.recipient,
              isFaucet: !isMainnetCtx && parsed.recipient === faucetLower,
              network: isMainnetCtx ? "mainnet" : "testnet"
            };
          }
        }
      }
    } catch (e) {
    } finally {
      clearTimeout(timer);
    }
  }
  return null;
}

async function scanIncomingMecNow(forceUnlock = false) {
  const manualInput = document.getElementById("manualTxHash");
  const jalur2Input = document.getElementById("jalur2TxHash");
  const currentManualVal = (manualInput?.value || "").trim();
  const currentJalur2Val = (jalur2Input?.value || "").trim();
  const isMainnetCtx = activePaymentMethod === "mepass" ? true : isMainnetModeGlobal();
  const netScope = isMainnetCtx ? "mainnet" : "testnet";

  if (forceUnlock) {
    isIncomingTxLocked = false;
    getSeenSetForNetwork(isMainnetCtx).clear();
  }

  let found = await fetchRecentIncomingTransfers();
  if (!found || !found.txHash) {
    found = await fetchLatestChainTxHashForRefresh(isMainnetCtx);
  }

  if (found && found.txHash) {
    const candidateHash = normalizeTxHashInput(found.txHash).toUpperCase();
    const alreadyUsed = getUsedTxHashSet(netScope).has(normalizeHashForUsageCheck(candidateHash));
    if (!alreadyUsed || forceUnlock) {
      detectedIncomingTxHash = candidateHash;
      detectedRecipientAddress = found.recipient || "";
      if (found.sender) {
        detectedSenderAddress = found.sender;
      }
      isIncomingTxLocked = true;

      if (manualInput) {
        manualInput.value = candidateHash;
        manualInput.dataset.autoDetected = "1";
      }
      if (jalur2Input) {
        jalur2Input.value = candidateHash;
        jalur2Input.dataset.autoDetected = "1";
      }
      stopIncomingMecWatcher();
      syncActualSentMecFromInput(candidateHash);
      sendIncomingTxToGoogleSheets({
        txHash: candidateHash,
        sender: found.sender || "",
        recipient: found.recipient || "",
        isFaucet: Boolean(found.isFaucet),
        network: netScope
      });
      renderWatcherState(true);
      return;
    }
  }

  const fallbackHash = currentJalur2Val || currentManualVal || detectedIncomingTxHash;
  if (fallbackHash) {
    detectedIncomingTxHash = normalizeTxHashInput(fallbackHash);
    isIncomingTxLocked = true;
    if (manualInput && !manualInput.value.trim()) {
      manualInput.value = detectedIncomingTxHash;
      manualInput.dataset.autoDetected = "1";
    }
    if (jalur2Input && !jalur2Input.value.trim()) {
      jalur2Input.value = detectedIncomingTxHash;
      jalur2Input.dataset.autoDetected = "1";
    }
    renderWatcherState(true);
  } else {
    renderWatcherState(false);
  }
}

function startIncomingMecWatcher() {
  stopIncomingMecWatcher();
  if (isIncomingTxLocked && detectedIncomingTxHash) {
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

// Product classification and summary calculation (e-wallets display product name)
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
  const statusKurs = String(source || "").toLowerCase().includes("live")
    ? (currentLang === "en" ? "Live" : "Real-Time")
    : (currentLang === "en" ? "Fallback" : "Cadangan");
  safeSetText("sumUsdIdr", `${formatIdr(usdIdr)} · ${statusKurs}`);
  safeSetText("sumMecIdr", `≈ ${formatIdr(mecIdrRate)} / ${sym}`);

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
    const netName = enforceActiveSwapNetwork();
    const mecInputEl = document.getElementById("swapMecAmountInput");
    const rawMecVal = mecInputEl ? Number(mecInputEl.value) : 0.1;
    syncMecPresetButtons(rawMecVal);
    updateStablecoinDestHint();
    const swapCalc = calculateStablecoinPayout(rawMecVal, mecUsd, FIXED_STABLECOIN_MARGIN_RATE);

    toggleRow("rowSumPriceIdr", false);
    toggleRow("rowSumUsdIdr", false);
    toggleRow("rowSumMecIdr", false);
    toggleRow("rowSumSwapNetwork", true);
    toggleRow("rowSumToken", true);
    toggleRow("rowSumNetworkFee", true);
    toggleRow("rowSumTotalMec", true);
    toggleRow("rowSumNetStablecoin", true);

    const swapDisplayName = `${t("swapOrderPrefix")} ${swapCalc.swapMecQty} ${sym} → ${selectedStablecoinAsset}`;
    safeSetText("sumProduct", swapDisplayName);
    safeSetText("sumSwapNetwork", netName === "BEP-20 (BSC)" ? t("swapOptBep20") : netName);
    safeSetText("sumToken", `${swapCalc.swapMecQty} ${sym}`);
    safeSetText("sumNetworkFee", `${swapCalc.networkFeeMec} ${sym}`);
    safeSetText("sumTotalMec", `${swapCalc.mecQty} ${sym}`);
    safeSetText("lblSumNetStablecoin", itemReceivedLabel);
    safeSetText("sumNetStablecoin", `${swapCalc.netStablecoin} ${selectedStablecoinAsset}`);

    const destAddrVal = (document.getElementById("stablecoinDestAddress")?.value || "").trim();
    safeSetText("heroTargetValue", destAddrVal ? shortenMiddle(destAddrVal, 10, 6) : "-");
    safeSetText("heroReceivedValue", `${swapCalc.netStablecoin} ${selectedStablecoinAsset}`);
    safeSetText("heroSendValue", `${swapCalc.mecQty} ${sym}`);

    const previewEl = document.getElementById("swapNetReceivePreview");
    if (previewEl) {
      previewEl.textContent = `${t("swapReceivePrefix")}: ${swapCalc.netStablecoin} ${selectedStablecoinAsset}`;
    }

    finalMecToSend = swapCalc.mecQty;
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
      : `${finalMecToSend} ${sym}`
  );

  const addr = getMerchantAddress();
  safeSetText("merchantAddrDisplay", addr);
  updateMerchantQrImage(addr);
  renderWatcherState(Boolean(detectedIncomingTxHash || detectedSenderAddress || isIncomingTxLocked));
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

async function fetchLiveUsdToIdr(forceRefresh = false) {
  if (isFetchingUsdIdr) return;
  const todayKey = getLocalDateKey();

  if (!forceRefresh && liveUsdIdr && usdIdrDateKey === todayKey && usdIdrLastUpdatedAt && (Date.now() - usdIdrLastUpdatedAt) < CACHE_TTL_MS) {
    updateSummary();
    return;
  }

  isFetchingUsdIdr = true;
  const syncEl = document.getElementById("rateLastSyncText");
  if (!liveUsdIdr && syncEl) {
    syncEl.textContent = t("rateSyncChecking");
  }

  const providers = [
    {
      name: "Frankfurter",
      fn: async () => {
        const d = await fetchWithTimeout("https://api.frankfurter.app/latest?from=USD&to=IDR");
        return d?.rates?.IDR;
      }
    },
    {
      name: "OpenER-API",
      fn: async () => {
        const d = await fetchWithTimeout("https://open.er-api.com/v6/latest/USD");
        return d?.rates?.IDR;
      }
    },
    {
      name: "Fawaz-CDN",
      fn: async () => {
        const d = await fetchWithTimeout("https://cdn.jsdelivr.net/npm/@fawazahmed0/currency-api@latest/v1/currencies/usd.json");
        return d?.usd?.idr;
      }
    }
  ];

  let updated = false;
  for (const p of providers) {
    try {
      const val = await p.fn();
      if (setUsdIdrState(val, `${p.name} (${t("sourceLive")})`, Date.now(), true)) {
        updated = true;
        break;
      }
    } catch (err) {}
  }

  if (!updated && !liveUsdIdr) {
    const hadCache = loadCachedUsdIdr();
    if (!hadCache) {
      setUsdIdrState(FALLBACK_USD_IDR, t("sourceFallback"), Date.now(), false);
    }
  }

  isFetchingUsdIdr = false;
}

// Wallet connection handlers (Meta Earth Wallet / OKX / MetaMask)
function shortenAddr(addr) {
  if (!addr || addr.length < 10) return addr || "";
  return addr.slice(0, 6) + "..." + addr.slice(-4);
}

function shortenMiddle(str, startChars = 12, endChars = 8) {
  const clean = String(str || "").trim();
  if (!clean || clean.length <= startChars + endChars + 3) return clean;
  return `${clean.slice(0, startChars)}...${clean.slice(-endChars)}`;
}

function setWalletDisconnectedUi() {
  connectedAccount = null;
  const statusEl = document.getElementById("walletStatus");
  const btnEl = document.getElementById("connectBtn");
  if (statusEl) {
    statusEl.textContent = t("walletDisconnected");
    statusEl.classList.remove("connected");
  }
  if (btnEl) {
    btnEl.textContent = t("connectBtn");
    btnEl.classList.remove("connected");
  }
  clearAutofilledBep20Address();
}

function attachAccountChangeListener(provider, label) {
  if (!provider || typeof provider.on !== "function" || provider.__elsAccountsListenerAttached) return;
  provider.__elsAccountsListenerAttached = true;
  provider.on("accountsChanged", function(accounts) {
    if (Array.isArray(accounts) && accounts.length > 0) {
      safeStorageRemove(window.localStorage, WALLET_DISCONNECTED_KEY);
      setWalletConnectedUi(accounts[0], label);
    } else {
      setWalletDisconnectedUi();
    }
  });
}

function setWalletConnectedUi(addr, providerLabel = "Wallet") {
  connectedAccount = addr;
  const statusEl = document.getElementById("walletStatus");
  const btnEl = document.getElementById("connectBtn");
  if (statusEl) {
    statusEl.textContent = `${t("walletConnectedLabel")} (${providerLabel}): ${shortenAddr(addr)}`;
    statusEl.classList.add("connected");
  }
  if (btnEl) {
    btnEl.textContent = t("disconnectBtn");
    btnEl.classList.add("connected");
  }
  syncConnectedBep20AddressToDestInput();
}

async function handleWalletAction() {
  if (connectedAccount) {
    safeStorageSet(window.localStorage, WALLET_DISCONNECTED_KEY, "1");
    setWalletDisconnectedUi();
    return;
  }
  safeStorageRemove(window.localStorage, WALLET_DISCONNECTED_KEY);
  await connectWallet();
}

async function connectWallet() {
  const selected = getPreferredEvmProvider();
  if (!selected) {
    showElsAlert(
      t("walletNotFoundTitle"),
      t("walletNotFoundBody"),
      { type: "warning", okLabel: t("modalOkLabel") }
    );
    return;
  }

  const { provider, label } = selected;
  let pendingTimer = setTimeout(() => {
    showElsAlert(
      t("walletPendingTitle"),
      t("walletPendingBody"),
      { type: "info", okLabel: t("modalOkLabel") }
    );
  }, 1500);
  try {
    const accounts = await provider.request({ method: "eth_requestAccounts" });
    clearTimeout(pendingTimer);
    closeElsModal();
    if (Array.isArray(accounts) && accounts.length > 0) {
      safeStorageRemove(window.localStorage, WALLET_DISCONNECTED_KEY);
      setWalletConnectedUi(accounts[0], label);
    }
  } catch (err) {
    clearTimeout(pendingTimer);
    closeElsModal();
    const msg = err?.message || String(err);
    showElsAlert(
      t("walletTxRejectedTitle"),
      escapeHtml(msg),
      { type: "warning", okLabel: t("modalCloseBtn") }
    );
  }
}

async function restoreConnectedWallet() {
  if (safeStorageGet(window.localStorage, WALLET_DISCONNECTED_KEY) === "1") {
    setWalletDisconnectedUi();
    return;
  }
  const selected = getPreferredEvmProvider();
  if (!selected) return;
  const { provider, label } = selected;
  try {
    const accounts = await provider.request({ method: "eth_accounts" });
    if (Array.isArray(accounts) && accounts.length > 0) {
      setWalletConnectedUi(accounts[0], label);
      syncConnectedBep20AddressToDestInput();
    }
  } catch (e) {}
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

  let attempts = 0;
  const maxAttempts = 60;

  const checkOnce = async () => {
    attempts += 1;
    const result = await fetchOrderStatusFromSheets(orderId);
    if (result && result.found) {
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

      if (isDone) {
        stopOrderStatusPolling();
        return;
      }
    }

    if (attempts >= maxAttempts) {
      stopOrderStatusPolling();
    }
  };

  setTimeout(checkOnce, 2500);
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
  box.className = isSim ? "receipt show sim-mode" : "receipt show";
  syncFlowStepUi(isDone ? 3 : 2);

  const statusHeading = isDone
    ? t("receiptCompletedTitle")
    : t("receiptPendingTitle");

  const statusBadgeColor = isDone ? "#6ee7b7" : "#fcd34d";
  const displayStatusText = isDone ? t("statusDone") : (data.orderStatus || t("statusPending"));

  const tokenBlockHtml = isDone
    ? `
      <div class="token-highlight">
        <div class="token-header">
          <strong>${escapeHtml(t("receiptTokenLabel"))}</strong>
          <button type="button" class="btn-copy" onclick="copyTokenValue('${escapeHtml(data.voucherToken || t("receiptTokenFallback"))}', this)">${escapeHtml(t("copyTokenBtn"))}</button>
        </div>
        <div style="font-size:14px;font-weight:800;letter-spacing:0.04em;color:#6ee7b7;word-break:break-all;">${escapeHtml(data.voucherToken || t("receiptTokenFallback"))}</div>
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

  const explorerHref = data.isMainnetContext ? LOCKED_MAINNET_EXPLORER_URL : LOCKED_EXPLORER_URL;
  const explorerBtnHtml = data.txHash && !String(data.txHash).startsWith("TESTNET_TX_")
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
    <div><strong>${escapeHtml(t("historyStatusLabel"))}:</strong> <span style="color:${statusBadgeColor};font-weight:700;">${escapeHtml(displayStatusText)}</span> (${escapeHtml(data.syncText || t("syncLocal"))})</div>
    ${senderRowHtml}
    <div><strong>${escapeHtml(t("receiptMethod"))}</strong> ${escapeHtml(data.methodLabel)}</div>
    <div><strong>${escapeHtml(t("receiptTarget"))}</strong> ${escapeHtml(data.customerId)}</div>
    <div><strong>${escapeHtml(t("receiptProduct"))}</strong> ${escapeHtml(data.productName)}</div>
    <div><strong>${escapeHtml(t("receiptProductLabel"))}</strong> ${escapeHtml(data.displayPriceIdr)}</div>
    <div><strong>${escapeHtml(t("receiptAmount"))}</strong> ${escapeHtml(data.tokenAmount)} ${escapeHtml(data.symbol)}</div>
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

function resetOrderForm() {
  stopOrderStatusPolling();
  currentOrderContext = null;
  detectedActualMecAmount = "";
  syncFlowStepUi(1);
  clearCatalogSelectionState();
  isStablecoinMode = false;
  const swapBox = document.getElementById("stablecoinSwapBox");
  if (swapBox) swapBox.classList.remove("show");
  setCheckoutPlacement(false);
  const manualHash = document.getElementById("manualTxHash");
  if (manualHash) {
    manualHash.value = "";
    manualHash.dataset.autoDetected = "0";
  }
  const jalur2Hash = document.getElementById("jalur2TxHash");
  if (jalur2Hash) {
    jalur2Hash.value = "";
    jalur2Hash.dataset.autoDetected = "0";
  }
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

// On-chain transaction hash validation (Mainnet & Testnet)
function isValidSimulatedTestnetHash(hashStr) {
  return /^TESTNET_TX_[0-9A-F]{64}$/i.test(String(hashStr || "").trim());
}

function isValidRealBlockchainTxHash(hashStr) {
  const clean = String(hashStr || "").trim().replace(/^0x/i, "");
  return /^[0-9A-Fa-f]{64}$/.test(clean);
}

function encodeHexToBase64TxHash(hex64) {
  try {
    const cleanHex = String(hex64 || "").replace(/^0x/i, "").toUpperCase();
    if (!/^[0-9A-F]{64}$/.test(cleanHex)) return "";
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

async function verifyTestnetTxHashOnChain(rawHash) {
  const clean = String(rawHash || "").trim();
  if (isValidSimulatedTestnetHash(clean)) {
    return { ok: true, simulated: true };
  }

  const hexOnly = clean.replace(/^0x/i, "").toUpperCase();
  if (!/^[0-9A-F]{64}$/.test(hexOnly)) {
    return {
      ok: false,
      reason: t("verifyErrFormat")
    };
  }

  const restEndpoints = [
    `https://beta-hub-1317.explorer-testnet.me/cosmos/tx/v1beta1/txs/${hexOnly}`,
    `https://beta-hub-1317.explorer-testnet.me/cosmos/tx/v1beta1/txs/${hexOnly.toLowerCase()}`,
    `https://beta-hub-1317.explorer-testnet.me/tx?hash=0x${hexOnly}`,
    `https://beta-hub-1317.explorer-testnet.me/tx?hash=${hexOnly}`
  ];

  for (const url of restEndpoints) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    try {
      const res = await fetch(url, { signal: controller.signal, cache: "no-store" });
      if (res.ok) {
        const data = await res.json();
        const txResp = data?.tx_response || data?.result?.tx_result || data?.result;
        const foundHash = String(txResp?.txhash || txResp?.hash || data?.result?.hash || "").replace(/^0x/i, "").toUpperCase();
        if (txResp && (!foundHash || foundHash === hexOnly || data?.result?.tx)) {
          const code = txResp?.code ?? txResp?.tx_result?.code ?? 0;
          if (Number(code) !== 0) {
            return {
              ok: false,
              reason: t("verifyErrChainError")
            };
          }
          return { ok: true, simulated: false, txResponse: txResp };
        }
      }
    } catch (e) {
    } finally {
      clearTimeout(timer);
    }
  }

  const rpcCandidates = [
    LOCKED_RPC_URL,
    "https://beta-hub-26657.explorer-testnet.me"
  ];
  const base64Hash = encodeHexToBase64TxHash(hexOnly);
  const hashParamVariants = [`0x${hexOnly}`, hexOnly, base64Hash].filter(Boolean);

  for (const rpcEndpoint of rpcCandidates) {
    for (const hParam of hashParamVariants) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 5000);
      try {
        const rpcRes = await fetch(rpcEndpoint, {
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
        if (rpcRes.ok) {
          const rpcData = await rpcRes.json();
          if (rpcData?.result?.hash || rpcData?.result?.tx_result) {
            const txCode = rpcData?.result?.tx_result?.code ?? 0;
            if (Number(txCode) !== 0) {
              return {
                ok: false,
                reason: t("verifyErrChainError")
              };
            }
            return { ok: true, simulated: false, txResponse: rpcData.result };
          }
        }
      } catch (e) {
      } finally {
        clearTimeout(timer);
      }
    }
  }

  return {
    ok: false,
    reason: t("verifyErrNotFound")
  };
}

async function verifyMainnetTxHashOnChain(rawHash) {
  const hexOnly = String(rawHash || "").trim().replace(/^0x/i, "").toUpperCase();
  if (!/^[0-9A-F]{64}$/.test(hexOnly)) {
    return {
      ok: false,
      reason: currentLang === "en"
        ? "Mainnet Tx Hash must be 64 hexadecimal characters."
        : "Tx Hash Mainnet harus berupa 64 karakter heksadesimal."
    };
  }

  const restEndpoints = [
    `https://api.mec.me/cosmos/tx/v1beta1/txs/${hexOnly}`,
    `https://explorer.mec.me/api/v2/transactions/0x${hexOnly}`
  ];

  for (const url of restEndpoints) {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 4500);
      try {
        const res = await fetch(url, { signal: controller.signal, cache: "no-store" });
        if (res.ok) {
          const data = await res.json();
          const txResp = data?.tx_response || data?.result;
          const code = txResp?.code ?? 0;
          if (Number(code) !== 0) {
            return {
              ok: false,
              reason: currentLang === "en"
                ? "Transaction was found on Mainnet but failed/errored on-chain."
                : "Transaksi ditemukan di Mainnet namun berstatus gagal/error di blockchain."
            };
          }
          return { ok: true, simulated: false };
        }
      } finally {
        clearTimeout(timer);
      }
    } catch (e) {}
  }

  return { ok: true, simulated: false, unverifiedRemote: true };
}

// Main payment confirmation & submission workflow
async function processPayment() {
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
    customerId = `${destAddr} [${netName}]`;
    productIdForOrder = `swap-mec-${selectedStablecoinAsset.toLowerCase()}`;
    productNameForOrder = `${t("swapOrderPrefix")} ${swapCalc.swapMecQty} ${sym} → ${swapCalc.netStablecoin} ${selectedStablecoinAsset} (${netName})`;
    displayPriceIdrText = `${swapCalc.netStablecoin} ${selectedStablecoinAsset}`;
    tokenAmountStr = swapCalc.mecQty;
    swapMeta = {
      asset: selectedStablecoinAsset,
      network: netName,
      destAddress: destAddr,
      swapMecQty: swapCalc.swapMecQty,
      networkFeeMec: swapCalc.networkFeeMec,
      feeRatePercent: "4%",
      netStablecoin: swapCalc.netStablecoin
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

  const isMainnetTx = activePaymentMethod === "mepass" ? true : isMainnetModeGlobal();
  const networkScope = isMainnetTx ? "mainnet" : "testnet";
  const merchant = getMerchantAddressForContext(isMainnetTx);
  const txHash = normalizeTxHashInput(getResolvedTxHash());

  if (!txHash) {
    showElsAlert(
      t("missingHashTitle"),
      isMainnetTx
        ? t("missingHashMainnet")
        : t("missingHashTestnet"),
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

  if (isMainnetTx) {
    if (!isValidRealBlockchainTxHash(txHash)) {
      showElsAlert(
        t("invalidHashTitle"),
        t("invalidHashMainnet"),
        { type: "warning", okLabel: t("modalFixBtn") }
      );
      return;
    }
  } else {
    if (!isValidRealBlockchainTxHash(txHash) && !isValidSimulatedTestnetHash(txHash)) {
      showElsAlert(
        t("invalidHashTitle"),
        t("invalidHashTestnet"),
        { type: "warning", okLabel: t("modalFixBtn") }
      );
      return;
    }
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
  payBtn.disabled = true;

  let isSimulatedTx = false;

  if (!isMainnetTx) {
    payBtn.textContent = t("verifyingHashBtn");
    const verifyRes = await readTestnetTxDetails(txHash);
    if (!verifyRes || !verifyRes.valid) {
      payBtn.disabled = false;
      payBtn.textContent = t("payBtnTestnet");
      showElsAlert(
        t("verifyFailedTitle"),
        escapeHtml((verifyRes && verifyRes.reason) || t("verifyErrGeneric")),
        { type: "warning", okLabel: t("modalFixBtn") }
      );
      return;
    }
    isSimulatedTx = Boolean(verifyRes.simulated);
    if (verifyRes.sender && !detectedSenderAddress) {
      detectedSenderAddress = verifyRes.sender;
    }
  } else {
    payBtn.textContent = t("verifyingHashBtn");
    const mainVerify = await verifyMainnetTxHashOnChain(txHash);
    if (!mainVerify.ok) {
      payBtn.disabled = false;
      payBtn.textContent = t("payBtnMainnet");
      showElsAlert(
        currentLang === "en" ? "Mainnet Tx Hash Invalid" : "Tx Hash Mainnet Tidak Valid",
        escapeHtml(mainVerify.reason || t("invalidHashMainnet")),
        { type: "warning", okLabel: t("modalFixBtn") }
      );
      return;
    }
  }

  payBtn.textContent = t("sendingOrderBtn");

  const orderId = generateUniqueOrderId();
  const methodLabel = activePaymentMethod === "web3"
    ? (isMainnetTx
        ? `Jalur 2 — Mainnet (${LOCKED_MAINNET_CHAIN_ID})`
        : `Jalur 2 — Testnet (${LOCKED_CHAIN_ID})`)
    : `ME Pass QR / Internal (${LOCKED_MAINNET_CHAIN_ID})`;

  if (txHash && isValidRealBlockchainTxHash(txHash)) {
    await syncActualSentMecFromInput(txHash);
  }

  const cleanActualSentMec =
  detectedActualMecAmount !== undefined &&
  detectedActualMecAmount !== null &&
  String(detectedActualMecAmount).trim() !== ""
    ? String(detectedActualMecAmount).trim()
    : "";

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
  unit: "MEC",
  symbol: sym,
  merchantAddress: merchant,
  senderAddress: detectedSenderAddress || "",
  method: methodLabel,
  network: networkScope,
  chainId: isMainnetTx ? LOCKED_MAINNET_CHAIN_ID : LOCKED_CHAIN_ID,
  isSimulated: isSimulatedTx,
  txHash,
  walletAddress: connectedAccount || "",
  swapAsset: swapMeta ? swapMeta.asset : "",
  swapNetwork: swapMeta ? swapMeta.network : "",
  swapDestAddress: swapMeta ? swapMeta.destAddress : "",
  swapMecQty: swapMeta ? swapMeta.swapMecQty : "",
  swapNetworkFeeMec: swapMeta ? swapMeta.networkFeeMec : "",
  swapNetStablecoin: swapMeta ? swapMeta.netStablecoin : ""
};

  const sheetResult = await sendOrderToGoogleSheets(sheetsPayload);
  markTxHashAsUsed(txHash, networkScope);

  const orderRecord = {
    orderId,
    customerId,
    productName: productNameForOrder,
    displayPriceIdr: displayPriceIdrText,
    tokenAmount: tokenAmountStr,
    symbol: sym,
    merchantAddress: merchant,
    senderAddress: detectedSenderAddress || "",
    methodLabel,
    network: networkScope,
    isMainnetContext: isMainnetTx,
    isSimulated: isSimulatedTx,
    txHash,
    orderStatus: "MENUNGGU_VERIFIKASI",
    voucherToken: "",
    sentToSheets: sheetResult.sent,
    syncText: sheetResult.sent ? t("syncQueue") : t("syncLocal"),
    timeLabel: new Date().toLocaleTimeString(getDateLocale(), { hour: "2-digit", minute: "2-digit" })
  };

  saveOrderToHistory(orderRecord);
  currentOrderContext = orderRecord;
  showReceipt(orderRecord);
  startOrderStatusPolling(orderId);

  payBtn.disabled = false;
  payBtn.textContent = activePaymentMethod === "web3"
    ? (isMainnetTx ? t("payBtnMainnet") : t("payBtnTestnet"))
    : t("payBtnDefault");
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

setInterval(syncMecPriceByUtc, 60 * 1000);
setInterval(updateTimeGreeting, 60 * 1000);
setInterval(() => {
  fetchLiveUsdToIdr(true);
}, 5 * 60 * 1000);
