
const SHEET_NAME = "Orders";
const INCOMING_SHEET_NAME = "TX_MEC_INCOMING";

const TELEGRAM_BOT_TOKEN = "";
const TELEGRAM_CHAT_ID = "6013244487";

// Alamat penerima khusus Mainnet & Testnet
const MAINNET_MERCHANT_ADDRESS = "me1nrnq23purh95la5yfs9ghm5d9yxc0u5qzul4hc";
const TESTNET_MERCHANT_ADDRESS = "me1tj4ycvkunqw4wvg2898nx8n6c6eem6fc036vn0";

// Endpoint jaringan
const CHAIN_ENDPOINTS = {
  MAINNET: {
    merchantAddress: MAINNET_MERCHANT_ADDRESS,
    restBase: "https://api.mec.me",
    rpcUrls: ["https://rpc.mec.me"]
  },
  TESTNET: {
    merchantAddress: TESTNET_MERCHANT_ADDRESS,
    restBase: "https://beta-hub-1317.explorer-testnet.me",
    rpcUrls: ["https://beta-hub-26657.explorer-testnet.me"]
  }
};

// Posisi kolom Orders
const COL_ORDER_ID = 1;
const COL_WAKTU = 2;
const COL_TUJUAN = 3;
const COL_PRODUK = 4;
const COL_HARGA_IDR = 5;
const COL_TOTAL_IDR = 6;
const COL_MEC_USD = 7;
const COL_KURS_IDR = 8;
const COL_NOMINAL = 9;
const COL_MEC_DIKIRIM = 10;
const COL_METODE = 11;
const COL_TX_HASH = 12;
const COL_STATUS = 13;
const COL_TOKEN = 14;

const REFERENCE_HEADERS = [
  "Order ID",
  "Waktu",
  "Nomor Tujuan",
  "Produk",
  "Harga Tagihan (IDR)",
  "Total Efektif (IDR)",
  "Harga MEC (USD)",
  "Kurs USD-IDR",
  "Nominal MEC",
  "MEC dkirim",
  "Metode Pembayaran",
  "Tx Hash / Ref",
  "Status",
  "Kode Token / SN"
];

// ======================================================
// MENU
// ======================================================

function onOpen() {
  SpreadsheetApp.getUi()
    .createMenu("ElsGlobal Admin")
    .addItem("✓ Selesaikan Order (Isi Token & SELESAI)", "completeSelectedOrder")
    .addItem("⏳ Set MENUNGGU_VERIFIKASI", "setSelectedOrderPending")
    .addItem("📋 Lihat Detail Order Terpilih", "showSelectedOrderDetails")
    .addItem("🧹 Rapikan Format Baris Terpilih", "formatSelectedRowSafe")
    .addSeparator()
    .addItem("🔄 Cek Transfer MEC Masuk Sekarang", "pollIncomingMecTransactions")
    .addItem("⏱️ Aktifkan Deteksi Otomatis (Tiap 1 Menit)", "installAutoPollTrigger")
    .addSeparator()
    .addItem("⚙️ Pasang Dropdown Status Kolom M", "setupStatusDropdown")
    .addToUi();
}

// ======================================================
// SHEET
// ======================================================

function getOrdersSheet_(ss) {
  let sheet = ss.getSheetByName(SHEET_NAME);

  if (!sheet) {
    sheet = ss.insertSheet(SHEET_NAME);
  }

  if (sheet.getLastRow() === 0) {
    sheet.appendRow(REFERENCE_HEADERS);
  } else {
    sheet.getRange(1, 1, 1, REFERENCE_HEADERS.length)
      .setValues([REFERENCE_HEADERS]);
  }

  return sheet;
}

function getOrCreateIncomingSheet_(ss) {
  let sheet = ss.getSheetByName(INCOMING_SHEET_NAME);

  if (!sheet) {
    sheet = ss.insertSheet(INCOMING_SHEET_NAME);
    sheet.appendRow([
      "Waktu Terdeteksi",
      "Jaringan",
      "Tx Hash",
      "Dari (Pengirim)",
      "Ke (Penerima)",
      "Nominal MEC",
      "Status On-Chain",
      "Cocok Order ID"
    ]);
  }

  return sheet;
}

// ======================================================
// KONVERSI NOMINAL MEC
// ======================================================

/**
 * Konversi nominal MEC.
 *
 * PENTING:
 * 1 umec = 0.00000001 MEC
 * 100.000.000 umec = 1 MEC
 *
 * 1 amec = 0.000000000000000001 MEC
 *
 * Parameter divideByHundred dipertahankan agar pemanggilan
 * fungsi lama tetap kompatibel, tetapi tidak digunakan lagi.
 */
function formatSafeMec_(rawVal, divideByHundred) {
  if (rawVal === undefined || rawVal === null || rawVal === "") {
    return "";
  }

  if (typeof rawVal === "number") {
    if (!isFinite(rawVal) || rawVal <= 0) return "";

    let numericValue = rawVal;

    // Angka besar tanpa satuan dianggap unit terkecil.
    if (numericValue >= 1e14) {
      numericValue = numericValue / 1e18;
    } else if (numericValue >= 1e7) {
      numericValue = numericValue / 1e8;
    }

    return Number(numericValue.toFixed(8));
  }

  let rawStr = String(rawVal).trim();

  if (!rawStr || rawStr === "-") return "";

  const isMicroDenom = /umec/i.test(rawStr);
  const isAttoDenom = /amec/i.test(rawStr);

  // Ambil angka dari teks, termasuk format desimal.
  let normalizedStr = rawStr.replace(/[^\d.,-]/g, "");

  const lastComma = normalizedStr.lastIndexOf(",");
  const lastDot = normalizedStr.lastIndexOf(".");

  if (lastComma !== -1 && lastDot !== -1) {
    if (lastDot > lastComma) {
      normalizedStr = normalizedStr.replace(/,/g, "");
    } else {
      normalizedStr = normalizedStr.replace(/\./g, "").replace(",", ".");
    }
  } else if (lastComma !== -1) {
    normalizedStr = normalizedStr.replace(",", ".");
  }

  const match = normalizedStr.match(/-?\d+(?:\.\d+)?/);

  if (!match) return "";

  let num = Number(match[0]);

  if (!isFinite(num) || num <= 0) return "";

  // Konversi berdasarkan denom.
  if (isAttoDenom) {
    num = num / 1e18;
  } else if (isMicroDenom) {
    num = num / 1e8;
  } else if (!/[.,]/.test(normalizedStr)) {
    // Untuk angka integer tanpa satuan.
    if (num >= 1e14) {
      num = num / 1e18;
    } else if (num >= 1e7) {
      num = num / 1e8;
    }
  }

  // Tidak ada pembagian tambahan /100.
  return Number(num.toFixed(8));
}

function formatSafeRupiahNum_(rawVal) {
  if (rawVal === undefined || rawVal === null || rawVal === "") {
    return "";
  }

  const cleaned = Number(String(rawVal).replace(/[^\d.-]/g, ""));

  if (!isFinite(cleaned) || cleaned <= 0) return "";

  return Math.round(cleaned);
}

function formatSafeUsdNum_(rawVal) {
  if (rawVal === undefined || rawVal === null || rawVal === "") {
    return "";
  }

  const cleanedStr = String(rawVal).trim().replace(/,/g, ".");
  const match = cleanedStr.match(/-?\d+(?:\.\d+)?/);

  if (!match) return "";

  const num = Number(match[0]);

  if (!isFinite(num) || num <= 0) return "";

  return Number(num.toFixed(4));
}

function formatSafeTarget_(rawTarget) {
  const str = String(rawTarget || "").trim();

  if (!str) return "";

  if (/^(0x|me1)/i.test(str) || str.includes("@") || /[a-zA-Z]/.test(str)) {
    return str;
  }

  const digits = str.replace(/\D/g, "");

  if (!digits) return str;

  if (digits.startsWith("62")) {
    return "0" + digits.slice(2);
  }

  if (digits.startsWith("8") && digits.length >= 9 && digits.length <= 13) {
    return "0" + digits;
  }

  return digits;
}

// ======================================================
// PERBANDINGAN NOMINAL
// ======================================================

function evaluateMecAmountMismatch_(nominalMec, mecDikirim) {
  const nom = Number(nominalMec);
  const sent = Number(mecDikirim);

  if (!isFinite(nom) || nom <= 0 || !isFinite(sent) || sent <= 0) {
    return {
      isUnderpaid: false,
      shortfall: 0,
      note: ""
    };
  }

  const threshold = nom * 0.99;

  if (sent < threshold) {
    const shortfall = Number((nom - sent).toFixed(8));

    return {
      isUnderpaid: true,
      shortfall: shortfall,
      note:
        "Nominal terkirim (" + sent +
        " MEC) kurang dari tagihan (" + nom +
        " MEC), selisih kurang " + shortfall + " MEC."
    };
  }

  return {
    isUnderpaid: false,
    shortfall: 0,
    note: ""
  };
}

// ======================================================
// FORMAT BARIS
// ======================================================

function applySafeRowFormats_(sheet, rowIndex) {
  try {
    sheet.getRange(rowIndex, COL_TUJUAN).setNumberFormat("@");
    sheet.getRange(rowIndex, COL_HARGA_IDR).setNumberFormat('"Rp"#,##0');
    sheet.getRange(rowIndex, COL_TOTAL_IDR).setNumberFormat('"Rp"#,##0');
    sheet.getRange(rowIndex, COL_MEC_USD).setNumberFormat('$#,##0.00##');
    sheet.getRange(rowIndex, COL_KURS_IDR).setNumberFormat('"Rp"#,##0');
    sheet.getRange(rowIndex, COL_NOMINAL).setNumberFormat("0.########");
    sheet.getRange(rowIndex, COL_MEC_DIKIRIM).setNumberFormat("0.########");
  } catch (fmtErr) {
    Logger.log("Format warning: " + String(fmtErr));
  }
}

function formatSelectedRowSafe() {
  const ui = SpreadsheetApp.getUi();
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = getOrdersSheet_(ss);
  const activeRange = sheet.getActiveRange();
  const row = activeRange ? activeRange.getRow() : 0;

  if (row < 2) {
    ui.alert("Silakan klik salah satu baris pesanan terlebih dahulu.");
    return;
  }

  const curTarget = sheet.getRange(row, COL_TUJUAN).getValue();
  const curHarga = sheet.getRange(row, COL_HARGA_IDR).getValue();
  const curTotal = sheet.getRange(row, COL_TOTAL_IDR).getValue();
  const curMecUsd = sheet.getRange(row, COL_MEC_USD).getValue();
  const curMec = sheet.getRange(row, COL_NOMINAL).getValue();
  const curMecDikirim = sheet.getRange(row, COL_MEC_DIKIRIM).getValue();
  const curKurs = sheet.getRange(row, COL_KURS_IDR).getValue();

  sheet.getRange(row, COL_TUJUAN).setValue(formatSafeTarget_(curTarget));

  if (curHarga !== "") {
    sheet.getRange(row, COL_HARGA_IDR).setValue(formatSafeRupiahNum_(curHarga));
  }

  if (curTotal !== "") {
    sheet.getRange(row, COL_TOTAL_IDR).setValue(formatSafeRupiahNum_(curTotal));
  }

  if (curMecUsd !== "") {
    sheet.getRange(row, COL_MEC_USD).setValue(formatSafeUsdNum_(curMecUsd));
  }

  if (curMec !== "") {
    sheet.getRange(row, COL_NOMINAL).setValue(formatSafeMec_(curMec, false));
  }

  // Kolom J berisi MEC desimal, bukan umec mentah.
  // Karena itu tidak dikonversi ulang dengan pembagi 100 atau 1e8.
  if (curMecDikirim !== "") {
    sheet.getRange(row, COL_MEC_DIKIRIM)
      .setValue(formatSafeMec_(curMecDikirim, false));
  }

  if (curKurs !== "") {
    sheet.getRange(row, COL_KURS_IDR).setValue(formatSafeRupiahNum_(curKurs));
  }

  applySafeRowFormats_(sheet, row);

  ui.alert("Format baris " + row + " berhasil dirapikan.");
}

// ======================================================
// STATUS ORDER
// ======================================================

function setupStatusDropdown() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = getOrdersSheet_(ss);
  const maxRows = Math.max(sheet.getMaxRows() - 1, 1);

  const rule = SpreadsheetApp.newDataValidation()
    .requireValueInList([
      "MENUNGGU_VERIFIKASI",
      "JUMLAH_KURANG",
      "DIPROSES",
      "SELESAI",
      "DIBATALKAN"
    ], true)
    .setAllowInvalid(false)
    .build();

  sheet.getRange(2, COL_STATUS, maxRows, 1).setDataValidation(rule);

  SpreadsheetApp.getUi().alert(
    "Dropdown status berhasil dipasang di kolom M (Status)."
  );
}

function completeSelectedOrder() {
  const ui = SpreadsheetApp.getUi();
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = getOrdersSheet_(ss);
  const activeRange = sheet.getActiveRange();
  const row = activeRange ? activeRange.getRow() : 0;

  if (row < 2) {
    ui.alert("Silakan klik salah satu baris pesanan terlebih dahulu.");
    return;
  }

  const orderId = String(sheet.getRange(row, COL_ORDER_ID).getValue() || "").trim();
  const produk = String(sheet.getRange(row, COL_PRODUK).getValue() || "").trim();
  const tujuan = String(sheet.getRange(row, COL_TUJUAN).getValue() || "").trim();
  const currentToken = String(sheet.getRange(row, COL_TOKEN).getValue() || "").trim();

  const promptTitle = "Selesaikan Order: " + (orderId || "Baris " + row);

  const promptBody =
    "Produk: " + (produk || "-") + "\n" +
    "Tujuan: " + (tujuan || "-") + "\n\n" +
    'Masukkan Kode Token PLN / SN / Catatan (kosongkan jika tetap "' +
    (currentToken || "-") + '"):';

  const response = ui.prompt(promptTitle, promptBody, ui.ButtonSet.OK_CANCEL);

  if (response.getSelectedButton() !== ui.Button.OK) {
    return;
  }

  const inputToken = String(response.getResponseText() || "").trim();

  const finalToken =
    inputToken ||
    (currentToken && currentToken !== "-" ? currentToken : "BERHASIL DIPROSES");

  sheet.getRange(row, COL_TOKEN).setValue(finalToken);
  sheet.getRange(row, COL_STATUS).setValue("SELESAI");

  ui.alert(
    "Order " + (orderId || row) +
    " ditandai SELESAI.\nToken/SN: " + finalToken
  );
}

function setSelectedOrderPending() {
  const ui = SpreadsheetApp.getUi();
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = getOrdersSheet_(ss);
  const activeRange = sheet.getActiveRange();
  const row = activeRange ? activeRange.getRow() : 0;

  if (row < 2) {
    ui.alert("Silakan klik salah satu baris pesanan terlebih dahulu.");
    return;
  }

  const orderId = String(sheet.getRange(row, COL_ORDER_ID).getValue() || "").trim();

  sheet.getRange(row, COL_STATUS).setValue("MENUNGGU_VERIFIKASI");

  ui.alert(
    "Status " + (orderId || "baris " + row) +
    " diubah menjadi MENUNGGU_VERIFIKASI."
  );
}

function showSelectedOrderDetails() {
  const ui = SpreadsheetApp.getUi();
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = getOrdersSheet_(ss);
  const activeRange = sheet.getActiveRange();
  const row = activeRange ? activeRange.getRow() : 0;

  if (row < 2) {
    ui.alert("Silakan klik salah satu baris pesanan terlebih dahulu.");
    return;
  }

  const vals = sheet.getRange(row, 1, 1, 14).getValues()[0];

  const info = [
    "Order ID         : " + (vals[0] || "-"),
    "Waktu            : " + (vals[1] || "-"),
    "Nomor Tujuan     : " + (vals[2] || "-"),
    "Produk           : " + (vals[3] || "-"),
    "Harga Tagihan IDR: " + (vals[4] || "-"),
    "Total Efektif IDR: " + (vals[5] || "-"),
    "Harga MEC USD    : " + (vals[6] || "-"),
    "Kurs USD-IDR     : " + (vals[7] || "-"),
    "Nominal MEC      : " + (vals[8] || "-"),
    "MEC dkirim       : " + (vals[9] || "-"),
    "Metode Pembayaran: " + (vals[10] || "-"),
    "Tx Hash / Ref    : " + (vals[11] || "-"),
    "Status           : " + (vals[12] || "-"),
    "Kode Token / SN  : " + (vals[13] || "-")
  ].join("\n");

  ui.alert("Detail Pesanan", info, ui.ButtonSet.OK);
}

// ======================================================
// TELEGRAM
// ======================================================

function getTelegramConfig_() {
  const props = PropertiesService.getScriptProperties();

  const token = String(
    props.getProperty("TELEGRAM_BOT_TOKEN") ||
    TELEGRAM_BOT_TOKEN ||
    ""
  ).trim();

  const chatId = String(
    props.getProperty("TELEGRAM_CHAT_ID") ||
    TELEGRAM_CHAT_ID ||
    ""
  ).trim();

  return {
    token: token,
    chatId: chatId
  };
}

function sendTelegramRaw(text) {
  const cfg = getTelegramConfig_();

  if (!cfg.token || !cfg.chatId) return;

  if (
    cfg.token.indexOf("ISI_") === 0 ||
    cfg.chatId.indexOf("ISI_") === 0
  ) {
    return;
  }

  const url =
    "https://api.telegram.org/bot" +
    cfg.token +
    "/sendMessage";

  const res = UrlFetchApp.fetch(url, {
    method: "post",
    contentType: "application/json",
    payload: JSON.stringify({
      chat_id: cfg.chatId,
      text: text
    }),
    muteHttpExceptions: true
  });

  Logger.log("Telegram response: " + res.getContentText());
}

function sendTelegramAlert(normalized, txHash, verificationInfo) {
  const kursNum = Number(
    String(normalized.kursUsdIdr || "").replace(/[^\d.-]/g, "")
  );

  const hargaNum = Number(
    String(normalized.hargaTagihanIdr || "").replace(/[^\d.-]/g, "")
  );

  const totalNum = Number(
    String(normalized.totalEfektifIdr || "").replace(/[^\d.-]/g, "")
  );

  const kursText =
    isFinite(kursNum) && kursNum > 0
      ? "Rp" + Math.round(kursNum).toLocaleString("id-ID")
      : (normalized.kursUsdIdr || "-");

  const hargaText =
    isFinite(hargaNum) && hargaNum > 0
      ? "Rp" + Math.round(hargaNum).toLocaleString("id-ID")
      : (normalized.hargaTagihanIdr || "-");

  const totalText =
    isFinite(totalNum) && totalNum > 0
      ? "Rp" + Math.round(totalNum).toLocaleString("id-ID")
      : (normalized.totalEfektifIdr || "-");

  const lines = [
    "🔔 ORDER MEC BARU MASUK (ELSGLOBAL)",
    "• Order ID: " + (normalized.orderId || "-"),
    "• Produk: " + (normalized.produk || "-"),
    "• Tujuan: " + (normalized.nomorTujuan || "-"),
    "• Nominal MEC: " + (normalized.nominalMec || "-"),
    "• MEC dkirim: " + (normalized.mecDikirim !== "" ? normalized.mecDikirim : "-"),
    "• Harga MEC (USD): " + (normalized.hargaMecUsd !== "" ? "$" + normalized.hargaMecUsd : "-"),
    "• Kurs USD-IDR: " + kursText,
    "• Harga Tagihan IDR: " + hargaText,
    "• Total Efektif IDR: " + totalText,
    "• Metode: " + (normalized.metodePembayaran || "-"),
    "• Tx Hash / Ref: " + txHash,
    "• Cek Jaringan: " + (verificationInfo || "-"),
    "• Waktu: " + (normalized.waktu || "-"),
    "• Status: " + (normalized.status || "MENUNGGU_VERIFIKASI")
  ];

  if (normalized.mismatchNote) {
    lines.push("⚠️ Peringatan Nominal: " + normalized.mismatchNote);
  }

  sendTelegramRaw(lines.join("\n"));
}

// ======================================================
// NORMALISASI ORDER
// ======================================================

function isPpobOrEwalletOrder_(data) {
  const produkText = String(
    data.produk || data.productName || ""
  ).toUpperCase();

  const metodeText = String(
    data.metodePembayaran ||
    data.paymentMethod ||
    data.method ||
    ""
  ).toUpperCase();

  const combined = produkText + " " + metodeText;

  return /PULSA|TOKEN|PLN|LISTRIK|EWALLET|E-WALLET|DANA|GOPAY|OVO|SHOPEEPAY|LINKAJA|PPOB|PAKET DATA|KUOTA/i.test(combined);
}

function normalizeOrderPayload_(data, txHash, ss) {
  const nominalRaw =
    (data.nominalMec !== undefined && data.nominalMec !== "")
      ? data.nominalMec
      : (
          data.tokenAmount !== undefined && data.tokenAmount !== ""
            ? data.tokenAmount
            : ""
        );

  let actualSentRaw =
    (data.actualSentMec !== undefined && data.actualSentMec !== "")
      ? data.actualSentMec
      : "";

  // Jika webhook tidak mengirim nominal aktual,
  // ambil dari tab TX_MEC_INCOMING.
  if (!actualSentRaw && ss && txHash) {
    const incMatch = findTxInIncomingSheet_(ss, txHash);

    if (incMatch && incMatch.amountText && incMatch.amountText !== "-") {
      actualSentRaw = incMatch.amountText;
    }
  }

  const kursRaw =
    (data.kursUsdIdr !== undefined && data.kursUsdIdr !== "")
      ? data.kursUsdIdr
      : (data.usdIdrRate !== undefined ? data.usdIdrRate : "");

  const hargaRaw =
    (data.hargaTagihanIdr !== undefined && data.hargaTagihanIdr !== "")
      ? data.hargaTagihanIdr
      : (data.basePriceIdr !== undefined ? data.basePriceIdr : "");

  const totalRaw =
    (data.totalEfektifIdr !== undefined && data.totalEfektifIdr !== "")
      ? data.totalEfektifIdr
      : (data.effectivePriceIdr !== undefined ? data.effectivePriceIdr : "");

  const mecUsdRaw =
    (data.hargaMecUsd !== undefined && data.hargaMecUsd !== "")
      ? data.hargaMecUsd
      : (
          data.mecUsdPrice !== undefined && data.mecUsdPrice !== ""
            ? data.mecUsdPrice
            : data.mecPriceUsd
        );

  const rawTarget = String(
    data.nomorTujuan || data.customerId || ""
  ).trim();

  const formattedNominal = formatSafeMec_(nominalRaw, false);

  // Tidak ada pembagian /100.
  // Jika nominal transfer belum diketahui, biarkan kosong.
  let formattedActual = "";

  if (actualSentRaw !== "") {
    formattedActual = formatSafeMec_(actualSentRaw, false);
  }

  const mismatch = evaluateMecAmountMismatch_(
    formattedNominal,
    formattedActual
  );

  let resolvedStatus = String(
    data.status || "MENUNGGU_VERIFIKASI"
  ).trim();

  if (
    mismatch.isUnderpaid &&
    resolvedStatus === "MENUNGGU_VERIFIKASI"
  ) {
    resolvedStatus = "JUMLAH_KURANG";
  }

  return {
    orderId: String(data.orderId || "").trim(),
    waktu: String(
      data.waktu || data.timestamp || new Date().toISOString()
    ).trim(),

    nomorTujuan: formatSafeTarget_(rawTarget),
    produk: String(data.produk || data.productName || "").trim(),

    hargaTagihanIdr: formatSafeRupiahNum_(hargaRaw),
    totalEfektifIdr: formatSafeRupiahNum_(totalRaw),
    hargaMecUsd: formatSafeUsdNum_(mecUsdRaw),
    kursUsdIdr: formatSafeRupiahNum_(kursRaw),

    nominalMec: formattedNominal,
    mecDikirim: formattedActual,

    metodePembayaran: String(
      data.metodePembayaran ||
      data.paymentMethod ||
      data.method ||
      data.network ||
      ""
    ).trim(),

    txHash: txHash,

    status: resolvedStatus,
    kodeToken: String(data.kodeToken || data.token || "-").trim() || "-",

    isUnderpaid: mismatch.isUnderpaid,
    shortfallMec: mismatch.shortfall,
    mismatchNote: mismatch.note
  };
}

// ======================================================
// JARINGAN
// ======================================================

function detectExpectedNetwork_(paymentMethodText, explicitNetwork) {
  const explicit = String(explicitNetwork || "").trim().toUpperCase();

  if (explicit === "MAINNET" || explicit === "TESTNET") {
    return explicit;
  }

  const text = String(paymentMethodText || "").toUpperCase();

  if (text.indexOf("TESTNET") !== -1) {
    return "TESTNET";
  }

  if (
    text.indexOf("MAINNET") !== -1 ||
    text.indexOf("ME-CHAIN") !== -1 ||
    text.indexOf("ME PASS") !== -1
  ) {
    return "MAINNET";
  }

  return "";
}

// ======================================================
// PENCARIAN TX HASH DI GOOGLE SHEETS
// ======================================================

function findTxInIncomingSheet_(ss, txHash) {
  const incSheet = ss.getSheetByName(INCOMING_SHEET_NAME);

  if (!incSheet) return null;

  const target = String(txHash || "").trim().toLowerCase();
  const rows = incSheet.getDataRange().getValues();

  for (let i = 1; i < rows.length; i++) {
    const rowHash = String(rows[i][2] || "").trim().toLowerCase();

    if (rowHash === target) {
      return {
        rowNumber: i + 1,
        network: String(rows[i][1] || "").trim().toUpperCase(),
        from: String(rows[i][3] || ""),
        to: String(rows[i][4] || ""),
        amountText: String(rows[i][5] || ""),
        status: String(rows[i][6] || "")
      };
    }
  }

  return null;
}

// ======================================================
// PEMBACAAN BLOCKCHAIN MAINNET / TESTNET
// ======================================================

function fetchChainIncomingUnified_(network, overrideAddr) {
  const netKey = String(network || "").trim().toUpperCase();
  const cfg = CHAIN_ENDPOINTS[netKey];

  if (!cfg) return [];

  const addr = String(
    overrideAddr || cfg.merchantAddress || ""
  ).trim();

  const targetLower = addr.toLowerCase();

  if (!targetLower) return [];

  const results = [];
  const seenHashes = {};

  function pushTx_(txHash, fromAddr, amountRaw, ts, statusStr) {
    const cleanHash = String(txHash || "").trim().toUpperCase();

    if (!cleanHash || seenHashes[cleanHash]) return;

    seenHashes[cleanHash] = true;

    // amountRaw dapat berupa "154000umec".
    // Fungsi konversi memakai pembagi 1e8.
    const parsedAmt = formatSafeMec_(amountRaw, false);

    results.push({
      network: netKey,
      txHash: cleanHash,
      from: String(fromAddr || "-").trim() || "-",
      to: addr,
      amountMec: parsedAmt === "" ? "" : String(parsedAmt),
      timestamp: ts || new Date().toISOString(),
      status: String(statusStr || "CONFIRMED").toUpperCase()
    });
  }

  // ---------------- REST ----------------

  if (cfg.restBase) {
    const restUrl =
      cfg.restBase.replace(/\/+$/, "") +
      "/cosmos/tx/v1beta1/txs?events=" +
      encodeURIComponent("transfer.recipient='" + addr + "'") +
      "&order_by=ORDER_BY_DESC&pagination.limit=15";

    try {
      const res = UrlFetchApp.fetch(restUrl, {
        muteHttpExceptions: true
      });

      if (res.getResponseCode() === 200) {
        const json = JSON.parse(res.getContentText());

        const responses = Array.isArray(json.tx_responses)
          ? json.tx_responses
          : [];

        for (let i = 0; i < responses.length; i++) {
          const resp = responses[i];

          const hash = String(resp.txhash || "").trim();

          if (!hash || Number(resp.code || 0) !== 0) {
            continue;
          }

          let sender = "-";
          let amountMec = "";

          const events = Array.isArray(resp.events)
            ? resp.events
            : [];

          for (let eIdx = 0; eIdx < events.length; eIdx++) {
            const ev = events[eIdx];

            if (
              ev.type === "transfer" &&
              Array.isArray(ev.attributes)
            ) {
              let isTarget = false;
              let rawAmt = "";
              let rawSender = "";

              for (let aIdx = 0; aIdx < ev.attributes.length; aIdx++) {
                const k = String(ev.attributes[aIdx].key || "");
                const v = String(ev.attributes[aIdx].value || "");

                if (
                  k === "recipient" &&
                  v.toLowerCase() === targetLower
                ) {
                  isTarget = true;
                }

                if (k === "sender") rawSender = v;
                if (k === "amount") rawAmt = v;
              }

              if (isTarget) {
                if (rawSender) sender = rawSender;

                const parsed = formatSafeMec_(rawAmt, false);

                if (parsed !== "") {
                  amountMec = String(parsed);
                  break;
                }
              }
            }
          }

          pushTx_(
            hash,
            sender,
            amountMec,
            resp.timestamp,
            "CONFIRMED"
          );
        }
      }
    } catch (restErr) {
      Logger.log(netKey + " REST poll error: " + String(restErr));
    }
  }

  // ---------------- RPC FALLBACK ----------------

  if (results.length === 0 && Array.isArray(cfg.rpcUrls)) {
    for (let rIdx = 0; rIdx < cfg.rpcUrls.length; rIdx++) {
      const rpcUrl = cfg.rpcUrls[rIdx];

      if (!rpcUrl) continue;

      try {
        const res = UrlFetchApp.fetch(rpcUrl, {
          method: "post",
          contentType: "application/json",
          payload: JSON.stringify({
            jsonrpc: "2.0",
            id: 1,
            method: "tx_search",
            params: {
              query: "transfer.recipient='" + targetLower + "'",
              prove: false,
              page: "1",
              per_page: "15",
              order_by: "desc"
            }
          }),
          muteHttpExceptions: true
        });

        if (res.getResponseCode() !== 200) continue;

        const json = JSON.parse(res.getContentText());

        const txs =
          json &&
          json.result &&
          Array.isArray(json.result.txs)
            ? json.result.txs
            : [];

        for (let i = 0; i < txs.length; i++) {
          const txObj = txs[i];

          const hash = String(txObj.hash || "").trim();
          const txResult = txObj.tx_result || {};

          if (!hash || Number(txResult.code || 0) !== 0) {
            continue;
          }

          let sender = "-";
          let amountMec = "";

          const events = Array.isArray(txResult.events)
            ? txResult.events
            : [];

          for (let eIdx = 0; eIdx < events.length; eIdx++) {
            const ev = events[eIdx];

            if (
              ev.type === "transfer" &&
              Array.isArray(ev.attributes)
            ) {
              let isTarget = false;
              let evSender = "";
              let evAmount = "";

              for (let aIdx = 0; aIdx < ev.attributes.length; aIdx++) {
                const k = String(ev.attributes[aIdx].key || "").trim();
                const v = String(ev.attributes[aIdx].value || "").trim();
                if (
                  k === "recipient" &&
                  v.toLowerCase() === targetLower
                ) {
                  isTarget = true;
                }

                if (k === "sender") evSender = v;
                if (k === "amount") evAmount = v;
              }

              if (isTarget) {
                if (evSender) sender = evSender;

                const parsed = formatSafeMec_(evAmount, false);

                if (parsed !== "") {
                  amountMec = String(parsed);
                  break;
                }
              }
            }
          }

          pushTx_(
            hash,
            sender,
            amountMec,
            new Date().toISOString(),
            "CONFIRMED"
          );
        }

        if (results.length > 0) break;

      } catch (rpcErr) {
        Logger.log(netKey + " RPC poll error: " + String(rpcErr));
      }
    }
  }

  return results;
}

// ======================================================
// VERIFIKASI TX HASH
// ======================================================

function verifyTxHashForNetwork_(ss, txHash, expectedNetwork) {
  const targetHash = String(txHash || "").trim().toLowerCase();

  const incomingMatch = findTxInIncomingSheet_(ss, targetHash);

  // Jika jaringan diketahui, coba baca ulang dari blockchain.
  // Jangan langsung memakai angka lama dari Google Sheets.
  if (expectedNetwork) {
    const targetTxs = fetchChainIncomingUnified_(expectedNetwork);

    for (let i = 0; i < targetTxs.length; i++) {
      if (
        String(targetTxs[i].txHash || "").trim().toLowerCase() === targetHash
      ) {
        recordIncomingMecTx_(ss, targetTxs[i], true);

        return {
          valid: true,
          code: "VERIFIED_ONCHAIN",
          detectedNetwork: expectedNetwork,
          tx: targetTxs[i],
          summary: expectedNetwork + " (terverifikasi on-chain)"
        };
      }
    }

    const oppositeNetwork =
      expectedNetwork === "MAINNET" ? "TESTNET" : "MAINNET";

    const oppositeTxs = fetchChainIncomingUnified_(oppositeNetwork);

    for (let j = 0; j < oppositeTxs.length; j++) {
      if (
        String(oppositeTxs[j].txHash || "").trim().toLowerCase() === targetHash
      ) {
        recordIncomingMecTx_(ss, oppositeTxs[j], true);

        return {
          valid: false,
          code: "NETWORK_MISMATCH",
          detectedNetwork: oppositeNetwork,
          message:
            "Tx Hash ini milik " + oppositeNetwork +
            ", bukan " + expectedNetwork +
            ". Transaksi ditolak."
        };
      }
    }
  }

  // Jika tidak ditemukan pada pencarian terbaru,
  // gunakan catatan lama sebagai fallback.
  if (incomingMatch && incomingMatch.network) {
    if (
      expectedNetwork &&
      incomingMatch.network !== expectedNetwork
    ) {
      return {
        valid: false,
        code: "NETWORK_MISMATCH",
        detectedNetwork: incomingMatch.network,
        message:
          "Tx Hash terdeteksi di jaringan " +
          incomingMatch.network +
          ", tidak sesuai dengan pilihan " +
          expectedNetwork + "."
      };
    }

    return {
      valid: true,
      code: "VERIFIED_INCOMING",
      detectedNetwork: incomingMatch.network,
      tx: {
        network: incomingMatch.network,
        amountMec: formatSafeMec_(incomingMatch.amountText, false),
        amountText: incomingMatch.amountText,
        from: incomingMatch.from,
        to: incomingMatch.to,
        txHash: txHash
      },
      summary: incomingMatch.network + " (tercatat di TX_MEC_INCOMING)"
    };
  }

  return {
    valid: true,
    code: "UNVERIFIED_MANUAL_OR_PENDING",
    detectedNetwork: expectedNetwork || "TIDAK_DIKETAHUI",
    summary:
      (expectedNetwork || "TIDAK_DIKETAHUI") +
      " (belum ditemukan di API/incoming; perlu cek manual)"
  };
}

// ======================================================
// WEBHOOK ORDER MASUK
// ======================================================


// Separate, report-only ledger for gateway Testnet orders.
// This sheet is intentionally not used by public order-status reads or manual completion.
function recordTestnetGatewayReport_(ss, data) {
  const name = "TESTNET_GATEWAY_REPORTS";
  let sheet = ss.getSheetByName(name);
  const headers = ["Waktu Laporan", "Gateway Order ID", "MEC Diminta", "Total MEC Dikirim", "Pengirim ME Testnet", "Penerima USDT BSC Testnet", "TxHash MEC", "Status Gateway", "Status Intent Payout", "Status Transfer USDT", "TxHash USDT BSC"];
  if (!sheet) {
    sheet = ss.insertSheet(name);
    sheet.appendRow(headers);
    sheet.setFrozenRows(1);
  }
  const orderId = String(data.orderId || "").trim();
  if (!orderId || !/^ME-TN-[A-Za-z0-9-]+$/i.test(orderId)) {
    return { ok: false, code: "INVALID_GATEWAY_ORDER_ID" };
  }
  const row = [
    data.timestamp || new Date().toISOString(), orderId,
    data.requestedMec || "", data.totalMecToSend || "",
    data.expectedSender || "", data.payoutRecipient || "",
    data.sourceTxHash || "", data.status || "",
    data.payoutIntentStatus || "", data.payoutTransferStatus || "",
    data.payoutTxHash || ""
  ];
  const last = sheet.getLastRow();
  let targetRow = 0;
  if (last >= 2) {
    const ids = sheet.getRange(2, 2, last - 1, 1).getValues();
    for (let i = 0; i < ids.length; i++) {
      if (String(ids[i][0] || "").trim() === orderId) { targetRow = i + 2; break; }
    }
  }
  const isNew = !targetRow;
  if (isNew) targetRow = sheet.getLastRow() + 1;
  sheet.getRange(targetRow, 1, 1, headers.length).setValues([row]);
  SpreadsheetApp.flush();
  if (isNew) {
    try {
      sendTelegramRaw(["🧪 LAPORAN ORDER TESTNET ELSGLOBAL", "• Gateway Order: " + orderId,
        "• MEC diminta: " + (data.requestedMec || "-"), "• Status: " + (data.status || "-")].join("\\n"));
    } catch (notifyErr) { Logger.log("Telegram Testnet report error: " + String(notifyErr)); }
  }
  return { ok: true, reportOnly: true, updated: !isNew, orderId: orderId };
}

function doPost(e) {
  const lock = LockService.getScriptLock();

  try {
    lock.waitLock(15000);

    const ss = SpreadsheetApp.getActiveSpreadsheet();

    const raw =
      e && e.postData && e.postData.contents
        ? e.postData.contents
        : "{}";

    const data = JSON.parse(raw);

    if (data.eventType === "testnet_gateway_report") {
      const report = recordTestnetGatewayReport_(ss, data);
      return ContentService.createTextOutput(JSON.stringify(report))
        .setMimeType(ContentService.MimeType.JSON);
    }

    const txHash = String(data.txHash || "").trim();

    if (!txHash) {
      return ContentService
        .createTextOutput(JSON.stringify({
          ok: false,
          found: false,
          code: "TX_HASH_REQUIRED",
          message: "Tx Hash wajib diisi."
        }))
        .setMimeType(ContentService.MimeType.JSON);
    }

    // Catat transaksi masuk otomatis.
    if (
      data.action === "log_incoming_mec" ||
      data.eventType === "incoming_tx"
    ) {
      const saved = recordIncomingMecTx_(ss, {
        network: data.network || "MAINNET",
        txHash: txHash,
        from: data.from || data.senderAddress || "-",
        to: data.to || data.recipientAddress || data.merchantAddress || "",
        amountMec: data.amountMec || "",
        timestamp: data.timestamp || new Date().toISOString()
      });

      return ContentService
        .createTextOutput(JSON.stringify({
          ok: true,
          saved: saved,
          txHash: txHash
        }))
        .setMimeType(ContentService.MimeType.JSON);
    }

    const sheet = getOrdersSheet_(ss);

    SpreadsheetApp.flush();

    const normalizedTxHash = txHash.toLowerCase();

    const incomingOrderId = String(
      data.orderId || ""
    ).trim().toUpperCase();

    const values = sheet.getDataRange().getValues();

    // Anti-duplikat berdasarkan Order ID dan Tx Hash.
    for (let i = 1; i < values.length; i++) {
      const existingOrderId = String(
        values[i][COL_ORDER_ID - 1] || ""
      ).trim().toUpperCase();

      const existingTx = String(
        values[i][COL_TX_HASH - 1] || ""
      ).trim().toLowerCase();

      if (
        incomingOrderId &&
        existingOrderId &&
        existingOrderId === incomingOrderId
      ) {
        return ContentService
          .createTextOutput(JSON.stringify({
            ok: true,
            duplicate: true,
            orderId: existingOrderId,
            code: "DUPLICATE_ORDER_ID",
            message: "Order ID sudah tercatat sebelumnya (duplikat diabaikan)."
          }))
          .setMimeType(ContentService.MimeType.JSON);
      }

      if (existingTx && existingTx === normalizedTxHash) {
        return ContentService
          .createTextOutput(JSON.stringify({
            ok: false,
            found: false,
            code: "DUPLICATE_TX_HASH",
            message: "Tx Hash ini sudah pernah digunakan pada pesanan lain."
          }))
          .setMimeType(ContentService.MimeType.JSON);
      }
    }

    const norm = normalizeOrderPayload_(data, txHash, ss);

    const expectedNetwork = detectExpectedNetwork_(
      norm.metodePembayaran,
      data.network
    );

    const verification = verifyTxHashForNetwork_(
      ss,
      txHash,
      expectedNetwork
    );

    if (!verification.valid) {
      return ContentService
        .createTextOutput(JSON.stringify({
          ok: false,
          found: false,
          code: verification.code || "INVALID_TX_HASH",
          detectedNetwork: verification.detectedNetwork || "",
          message:
            verification.message ||
            "Tx Hash tidak sesuai dengan jaringan yang dipilih."
        }))
        .setMimeType(ContentService.MimeType.JSON);
    }

    // NOMINAL ON-CHAIN SELALU MENJADI PRIORITAS.
    // Tidak peduli apakah webhook juga mengirim actualSentMec.
    const onchainAmt =
      verification.tx &&
      (
        verification.tx.amountMec ||
        verification.tx.amountText
      )
        ? (
            verification.tx.amountMec ||
            verification.tx.amountText
          )
        : "";

    if (onchainAmt && onchainAmt !== "-") {
      const parsedOnchain = formatSafeMec_(onchainAmt, false);

      if (parsedOnchain !== "") {
        norm.mecDikirim = parsedOnchain;
      }
    }

    const finalMismatch = evaluateMecAmountMismatch_(
      norm.nominalMec,
      norm.mecDikirim
    );

    norm.isUnderpaid = finalMismatch.isUnderpaid;
    norm.shortfallMec = finalMismatch.shortfall;
    norm.mismatchNote = finalMismatch.note;

    if (
      norm.isUnderpaid &&
      norm.status === "MENUNGGU_VERIFIKASI"
    ) {
      norm.status = "JUMLAH_KURANG";
    }

    const row = [
      norm.orderId,
      norm.waktu,
      norm.nomorTujuan,
      norm.produk,
      norm.hargaTagihanIdr,
      norm.totalEfektifIdr,
      norm.hargaMecUsd,
      norm.kursUsdIdr,
      norm.nominalMec,
      norm.mecDikirim,
      norm.metodePembayaran,
      norm.txHash,
      norm.status,
      norm.kodeToken
    ];

    sheet.appendRow(row);

    applySafeRowFormats_(sheet, sheet.getLastRow());

    SpreadsheetApp.flush();

    syncMatchedOrderToIncoming_(
      ss,
      norm.txHash,
      norm.orderId
    );

    try {
      sendTelegramAlert(norm, txHash, verification.summary);
    } catch (notifyErr) {
      Logger.log("Telegram error: " + String(notifyErr));
    }

    return ContentService
      .createTextOutput(JSON.stringify({
        ok: true,
        orderId: norm.orderId,
        status: norm.status,
        networkCheck: verification.code,
        mecDikirim: norm.mecDikirim,
        isUnderpaid: norm.isUnderpaid,
        shortfallMec: norm.shortfallMec,
        warning: norm.mismatchNote || ""
      }))
      .setMimeType(ContentService.MimeType.JSON);

  } catch (err) {
    return ContentService
      .createTextOutput(JSON.stringify({
        ok: false,
        found: false,
        error: String(err)
      }))
      .setMimeType(ContentService.MimeType.JSON);

  } finally {
    try {
      lock.releaseLock();
    } catch (lockErr) {}
  }
}

// ======================================================
// WEBHOOK PEMBACAAN ORDER
// ======================================================

function doGet(e) {
  try {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const sheet = getOrdersSheet_(ss);

    const params = e && e.parameter ? e.parameter : {};
    const orderId = params.orderId
      ? String(params.orderId).trim()
      : "";

    if (params.mode === "recent_incoming") {
      const net = String(params.network || "").toUpperCase();

      const incSheet = getOrCreateIncomingSheet_(ss);
      const rows = incSheet.getDataRange().getValues();

      const items = [];

      for (
        let i = rows.length - 1;
        i >= 1 && items.length < 15;
        i--
      ) {
        if (
          net &&
          String(rows[i][1] || "").toUpperCase() !== net
        ) {
          continue;
        }

        items.push({
          timestamp: rows[i][0],
          network: rows[i][1],
          txHash: rows[i][2],
          from: rows[i][3],
          to: rows[i][4],
          amountMec: rows[i][5],
          status: rows[i][6],
          matchedOrderId: rows[i][7]
        });
      }

      return ContentService
        .createTextOutput(JSON.stringify({
          ok: true,
          items: items
        }))
        .setMimeType(ContentService.MimeType.JSON);
    }

    if (!orderId) {
      return ContentService
        .createTextOutput(JSON.stringify({
          ok: true,
          message: "ElsGlobal Webhook Ready"
        }))
        .setMimeType(ContentService.MimeType.JSON);
    }

    const values = sheet.getDataRange().getValues();

    for (let i = 1; i < values.length; i++) {
      if (
        String(values[i][0] || "").trim().toUpperCase() ===
        orderId.toUpperCase()
      ) {
        const rawStatus = String(
          values[i][COL_STATUS - 1] || "MENUNGGU_VERIFIKASI"
        ).trim();

        const rawToken = String(
          values[i][COL_TOKEN - 1] || ""
        ).trim();

        const cleanToken = rawToken === "-" ? "" : rawToken;

        return ContentService
          .createTextOutput(JSON.stringify({
            ok: true,
            found: true,
            orderId: String(
              values[i][COL_ORDER_ID - 1] || orderId
            ).trim(),

            customerId: String(
              values[i][COL_TUJUAN - 1] || ""
            ),

            productName: String(
              values[i][COL_PRODUK - 1] || ""
            ),

            tokenAmount: String(
              values[i][COL_NOMINAL - 1] || ""
            ),

            actualSentMec: String(
              values[i][COL_MEC_DIKIRIM - 1] || ""
            ),

            paymentMethod: String(
              values[i][COL_METODE - 1] || ""
            ),

            txHash: String(
              values[i][COL_TX_HASH - 1] || ""
            ),

            status: rawStatus,
            token: cleanToken,
            kodeToken: rawToken || "-"
          }))
          .setMimeType(ContentService.MimeType.JSON);
      }
    }

    return ContentService
      .createTextOutput(JSON.stringify({
        ok: false,
        found: false,
        message: "Order not found"
      }))
      .setMimeType(ContentService.MimeType.JSON);

  } catch (err) {
    return ContentService
      .createTextOutput(JSON.stringify({
        ok: false,
        found: false,
        error: String(err)
      }))
      .setMimeType(ContentService.MimeType.JSON);
  }
}

// ======================================================
// SINKRONISASI ORDER DAN INCOMING
// ======================================================

function syncMatchedOrderToIncoming_(ss, txHash, orderId) {
  const cleanHash = String(txHash || "").trim().toLowerCase();
  const cleanOrderId = String(orderId || "").trim();

  if (!cleanHash || !cleanOrderId) return;

  const incSheet = ss.getSheetByName(INCOMING_SHEET_NAME);

  if (!incSheet) return;

  const rows = incSheet.getDataRange().getValues();

  for (let i = 1; i < rows.length; i++) {
    const rowHash = String(rows[i][2] || "").trim().toLowerCase();
    const currentMatch = String(rows[i][7] || "").trim();

    if (
      rowHash === cleanHash &&
      (!currentMatch || currentMatch === "-")
    ) {
      incSheet.getRange(i + 1, 8).setValue(cleanOrderId);
    }
  }
}

// ======================================================
// MEMPERBARUI NOMINAL TRANSAKSI YANG SUDAH TERCATAT
// ======================================================

function updateExistingIncomingTx_(ss, item, rowNumber) {
  const incSheet = getOrCreateIncomingSheet_(ss);

  const amount = item.amountMec !== undefined &&
    item.amountMec !== null &&
    item.amountMec !== ""
      ? formatSafeMec_(item.amountMec, false)
      : "";

  // Perbarui informasi incoming jika ada data baru.
  if (item.network) {
    incSheet.getRange(rowNumber, 2)
      .setValue(String(item.network).toUpperCase());
  }

  if (item.from && item.from !== "-") {
    incSheet.getRange(rowNumber, 4).setValue(item.from);
  }

  if (item.to && item.to !== "-") {
    incSheet.getRange(rowNumber, 5).setValue(item.to);
  }

  if (amount !== "") {
    incSheet.getRange(rowNumber, 6).setValue(amount + " MEC");
  }

  if (item.status) {
    incSheet.getRange(rowNumber, 7).setValue(item.status);
  }

  // Jika TX Hash juga sudah tercatat di Orders,
  // perbarui kolom J menggunakan angka on-chain terbaru.
  if (amount !== "") {
    const orderSheet = ss.getSheetByName(SHEET_NAME);

    if (orderSheet) {
      const orderValues = orderSheet.getDataRange().getValues();
      const normalizedHash = String(item.txHash || "").trim().toLowerCase();

      for (let j = 1; j < orderValues.length; j++) {
        const existingHash = String(
          orderValues[j][COL_TX_HASH - 1] || ""
        ).trim().toLowerCase();

        if (existingHash === normalizedHash) {
          const orderRow = j + 1;

          orderSheet.getRange(orderRow, COL_MEC_DIKIRIM)
            .setValue(amount);

          const nominal = orderSheet.getRange(
            orderRow,
            COL_NOMINAL
          ).getValue();

          const mismatch = evaluateMecAmountMismatch_(
            nominal,
            amount
          );

          const currentStatus = String(
            orderSheet.getRange(orderRow, COL_STATUS).getValue() || ""
          ).trim();

          if (currentStatus !== "SELESAI" &&
              currentStatus !== "DIBATALKAN") {
            if (mismatch.isUnderpaid) {
              orderSheet.getRange(orderRow, COL_STATUS)
                .setValue("JUMLAH_KURANG");
            } else if (currentStatus === "JUMLAH_KURANG") {
              orderSheet.getRange(orderRow, COL_STATUS)
                .setValue("MENUNGGU_VERIFIKASI");
            }
          }

          applySafeRowFormats_(orderSheet, orderRow);
        }
      }
    }
  }

  SpreadsheetApp.flush();
}

// ======================================================
// CATAT TRANSAKSI MASUK
// ======================================================

function recordIncomingMecTx_(ss, item, suppressAlert) {
  const incSheet = getOrCreateIncomingSheet_(ss);

  const normalizedHash = String(
    item.txHash || ""
  ).trim().toLowerCase();

  if (!normalizedHash) return false;

  const incValues = incSheet.getDataRange().getValues();

  // Jika TX Hash sudah ada, perbarui data lama.
  // Jangan langsung mengabaikan transaksi duplikat.
  for (let i = 1; i < incValues.length; i++) {
    const existingHash = String(
      incValues[i][2] || ""
    ).trim().toLowerCase();

    if (existingHash === normalizedHash) {
      updateExistingIncomingTx_(ss, item, i + 1);
      return false;
    }
  }

  let matchedOrderId = "-";

  const orderSheet = ss.getSheetByName(SHEET_NAME);

  if (orderSheet) {
    const orderValues = orderSheet.getDataRange().getValues();

    for (let j = 1; j < orderValues.length; j++) {
      if (
        String(
          orderValues[j][COL_TX_HASH - 1] || ""
        ).trim().toLowerCase() === normalizedHash
      ) {
        matchedOrderId = String(
          orderValues[j][COL_ORDER_ID - 1] || "TERCATAT"
        );

        break;
      }
    }
  }

  const normalizedAmount = item.amountMec !== undefined &&
    item.amountMec !== null &&
    item.amountMec !== ""
      ? formatSafeMec_(item.amountMec, false)
      : "";

  incSheet.appendRow([
    item.timestamp || new Date().toISOString(),
    String(item.network || "").toUpperCase(),
    String(item.txHash || "").trim(),
    item.from || "-",
    item.to || "-",
    normalizedAmount !== "" ? normalizedAmount + " MEC" : "-",
    item.status || "CONFIRMED",
    matchedOrderId
  ]);

  SpreadsheetApp.flush();

  // Telegram hanya untuk transaksi baru yang belum cocok dengan order.
  if (!suppressAlert && matchedOrderId === "-") {
    try {
      sendTelegramRaw([
        "💸 TRANSFER MEC MASUK OTOMATIS (" +
          String(item.network || "").toUpperCase() + ")",

        "• Nominal: " +
          (normalizedAmount !== "" ? normalizedAmount + " MEC" : "-"),

        "• Dari: " + (item.from || "-"),
        "• Ke: " + (item.to || "-"),
        "• Tx Hash: " + String(item.txHash || "").trim(),
        "• Cocok Order: " + matchedOrderId
      ].join("\n"));

    } catch (err) {
      Logger.log("Telegram incoming alert error: " + String(err));
    }
  }

  return true;
}

// ======================================================
// PEMERIKSAAN OTOMATIS TRANSAKSI
// ======================================================

function pollIncomingMecTransactions() {
  const lock = LockService.getScriptLock();

  if (!lock.tryLock(8000)) return;

  try {
    const ss = SpreadsheetApp.getActiveSpreadsheet();

    const networks = ["MAINNET", "TESTNET"];

    let allTxs = [];

    for (let n = 0; n < networks.length; n++) {
      allTxs = allTxs.concat(
        fetchChainIncomingUnified_(networks[n])
      );
    }

    let newCount = 0;
    let updatedCount = 0;

    for (let i = 0; i < allTxs.length; i++) {
      const existed = findTxInIncomingSheet_(
        ss,
        allTxs[i].txHash
      );

      const saved = recordIncomingMecTx_(
        ss,
        allTxs[i],
        false
      );

      if (saved) {
        newCount++;
      } else if (existed) {
        updatedCount++;
      }
    }

    Logger.log(
      "Poll selesai. Transaksi baru: " +
      newCount +
      ". Transaksi diperbarui: " +
      updatedCount
    );

  } finally {
    try {
      lock.releaseLock();
    } catch (lockErr) {}
  }
}

// ======================================================
// TRIGGER OTOMATIS
// ======================================================

function installAutoPollTrigger() {
  const triggers = ScriptApp.getProjectTriggers();

  for (let i = 0; i < triggers.length; i++) {
    if (
      triggers[i].getHandlerFunction() ===
      "pollIncomingMecTransactions"
    ) {
      ScriptApp.deleteTrigger(triggers[i]);
    }
  }

  ScriptApp.newTrigger("pollIncomingMecTransactions")
    .timeBased()
    .everyMinutes(1)
    .create();

  SpreadsheetApp.getUi().alert(
    "Deteksi otomatis aktif! Apps Script akan mengecek transfer MEC masuk (Mainnet & Testnet) setiap 1 menit ke tab TX_MEC_INCOMING."
  );
}