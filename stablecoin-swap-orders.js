async function processManualExchangeOrder() {
  const isBuy = selectedStablecoinDirection === "buy";
  const mecUsd = getMecUsdPrice();
  const rawMec = Number(document.getElementById("swapMecAmountInput")?.value || 0);
  const rawBuyMec = Number(document.getElementById("buyUsdtAmountInput")?.value || 0);
  const destAddress = String(document.getElementById("stablecoinDestAddress")?.value || "").trim();
  const payoutMethod = !isBuy ? getSellPayoutMethod() : "ONCHAIN";
  const destNetwork = isBuy ? "ME Network (MEC)" : (payoutMethod === "BINANCE_UID" ? "Binance UID (Internal Transfer)" : enforceActiveSwapNetwork());
  const paymentNetwork = isBuy
    ? (selectedBuyPaymentRoute === "BINANCE_UID" ? "Binance UID (Internal Transfer)" : "BEP-20 (BSC)")
    : "ME Network (MEC)";
  // The sender pays on the payment route; do not depend on a removed sender-network helper.
  const senderNetwork = paymentNetwork;
  const paymentAddress = isBuy
    ? (selectedBuyPaymentRoute === "BINANCE_UID" ? ELSGLOBAL_BINANCE_UID : ELSGLOBAL_USDT_BEP20_ADDRESS)
    : LOCKED_MERCHANT_ADDRESS;
  const payAmount = isBuy
    ? (mecUsd > 0 ? rawBuyMec * mecUsd / (1 - FIXED_STABLECOIN_MARGIN_RATE) : 0)
    : rawMec * (1 + FIXED_STABLECOIN_MARGIN_RATE);
  const receiveAmount = isBuy ? rawBuyMec : (rawMec * mecUsd);
  const receiveAsset = isBuy ? "MEC" : selectedStablecoinAsset;
  const payAsset = isBuy ? selectedStablecoinAsset : "MEC";
  const txHash = isBuy && selectedBuyPaymentRoute === "BINANCE_UID"
    ? normalizeTxHashInput(document.getElementById("manualTxHash")?.value || "")
    : extractHex64Hash(getResolvedTxHash());
  let senderAddress = !isBuy && canonicalHashForStorage(txHashState.raw) === canonicalHashForStorage(txHash)
    ? String(txHashState.sender || detectedSenderAddress || "").trim()
    : "";
  let actualSentMec = "";
  let actualSentMecStatus = isBuy ? "" : "PENDING_AUTO_VERIFICATION";
  let explorerUrl = "";

  // For MEC sells, resolve the exact submitted hash against ME Network before
  // recording the order. Only a successful transfer to the merchant address
  // may populate the actual amount; never substitute the quoted/requested MEC.
  if (!isBuy && isValidRealBlockchainTxHash(txHash)) {
    try {
      const chainVerification = await verifyTransactionHashUnified(txHash, true);
      if (
        chainVerification?.ok &&
        !chainVerification.simulated &&
        Number.isFinite(Number(chainVerification.amountMec)) &&
        Number(chainVerification.amountMec) > 0
      ) {
        actualSentMec = String(chainVerification.amountMec);
        actualSentMecStatus = "AUTO_VERIFIED_ON_CHAIN";
        senderAddress = String(chainVerification.sender || senderAddress || "").trim();
        explorerUrl = String(chainVerification.explorerUrl || getMainnetExplorerTxUrl(txHash));
      }
    } catch (verificationError) {
      console.warn("MEC swap Tx Hash lookup deferred:", verificationError);
    }
  }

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
      actualSentMec,
      actualSentMecStatus,
      paymentAddress,
      receiveAsset,
      receiveNetwork: destNetwork,
      receiveAmount: receiveAmountText,
      destinationWallet: destAddress,
      payoutMethod: payoutMethod,
      payoutMode: payoutMethod === "BINANCE_UID" ? "MANUAL_BINANCE_INTERNAL_TRANSFER" : "ONCHAIN_WALLET",
      senderAddress,
      senderNetwork,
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
      explorerUrl,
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
    // Manual exchange orders are tracked in order history; do not classify their
    // payment references as an automatically verified Mainnet/Testnet transaction.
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
      explorerUrl,
      orderStatus: "MENUNGGU_VERIFIKASI",
      verificationStatus: "PENDING_ADMIN_REVIEW",
      isVerifiedOnChain: false,
      voucherToken: "",
      sentToSheets: Boolean(sheetResult.confirmed),
      sheetDispatchAttempted: Boolean(sheetResult.attempted),
      syncText: sheetResult.confirmed
        ? (currentLang === "en" ? "Order saved to Google Sheets" : "Pesanan tersimpan di Google Sheets")
        : sheetResult.attempted
          ? (currentLang === "en"
              ? "Request dispatched; Google Sheets write is not yet confirmed"
              : "Permintaan dikirim; penulisan Google Sheets belum terkonfirmasi")
          : (currentLang === "en" ? "Saved locally; Sheets sync unavailable" : "Tersimpan lokal; sinkronisasi Sheets belum tersedia"),
      timeLabel: new Date().toLocaleTimeString(getDateLocale(), { hour: "2-digit", minute: "2-digit" }),
      payAsset,
      payNetwork: paymentNetwork,
      payAmount: payAmountText,
      actualSentMec,
      actualSentMecStatus,
      receiveAsset,
      receiveNetwork: destNetwork,
      receiveAmount: receiveAmountText,
      senderAddress,
      senderNetwork,
    };
    saveOrderToHistory(orderRecord);
    currentOrderContext = orderRecord;
    showReceipt(orderRecord);
    // Start status synchronization immediately on the active order receipt;
    // customers should not need to open Activity History to see completion.
    startOrderStatusPolling(orderId);
    const lookupMsg = document.getElementById("lookupStatusMsg");
    if (lookupMsg) lookupMsg.textContent = currentLang === "en"
      ? "Order recorded. Await admin verification and processing."
      : "Pesanan tercatat. Menunggu verifikasi dan pemrosesan admin.";
  } catch (error) {
    console.error("MEC manual exchange order recording failed:", error);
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
