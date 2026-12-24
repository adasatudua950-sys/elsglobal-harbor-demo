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
  const explorerUrl = "";
  const senderAddress = !isBuy && canonicalHashForStorage(txHashState.raw) === canonicalHashForStorage(txHash)
    ? String(txHashState.sender || detectedSenderAddress || "").trim()
    : "";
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
      paymentAddress,
      receiveAsset,
      receiveNetwork: destNetwork,
      receiveAmount: receiveAmountText,
      destinationWallet: destAddress,
      payoutMethod: payoutMethod,
      payoutMode: payoutMethod === "BINANCE_UID" ? "MANUAL_BINANCE_INTERNAL_TRANSFER" : "ONCHAIN_WALLET",
      senderAddress,
      senderNetwork,
      feeRatePercent: "4%",
      feeAsset: isBuy ? selectedStablecoinAsset : "MEC",
      feeAmount: isBuy ? (payAmount * FIXED_STABLECOIN_MARGIN_RATE).toFixed(4) : (rawMec * FIXED_STABLECOIN_MARGIN_RATE).toFixed(4),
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
    // Create and show the customer's report first. Google Sheets is a
    // separate best-effort copy and must never block the Swap receipt/history.
    // Manual exchange orders are not automatically verified on-chain here.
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
      sentToSheets: false,
      syncText: currentLang === "en"
        ? "Report saved; syncing to Sheets"
        : "Laporan tersimpan; menyinkronkan ke Sheets",
      timeLabel: new Date().toLocaleTimeString(getDateLocale(), { hour: "2-digit", minute: "2-digit" }),
      payAsset,
      payNetwork: paymentNetwork,
      payAmount: payAmountText,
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

    // Forward the same payload after the local report is already saved and visible.
    // Update only the sync indicator when the request settles.
    Promise.resolve()
      .then(() => sendOrderToGoogleSheets(payload))
      .then((sheetResult) => {
        const synced = Boolean(sheetResult && sheetResult.sent);
        const syncText = synced
          ? (currentLang === "en" ? "Order submitted for review" : "Pesanan dikirim untuk pemeriksaan")
          : (currentLang === "en" ? "Saved locally; Sheets sync unavailable" : "Tersimpan lokal; sinkronisasi Sheets belum tersedia");
        const updatedRecord = updateOrderInHistory(orderId, {
          sentToSheets: synced,
          syncText
        });
        if (updatedRecord && currentOrderContext && currentOrderContext.orderId === orderId) {
          currentOrderContext = updatedRecord;
          showReceipt(updatedRecord);
        }
      })
      .catch((syncError) => {
        console.warn("MEC Swap Sheets forwarding failed:", syncError);
        const syncText = currentLang === "en"
          ? "Saved locally; Sheets sync unavailable"
          : "Tersimpan lokal; sinkronisasi Sheets belum tersedia";
        const updatedRecord = updateOrderInHistory(orderId, {
          sentToSheets: false,
          syncText
        });
        if (updatedRecord && currentOrderContext && currentOrderContext.orderId === orderId) {
          currentOrderContext = updatedRecord;
          showReceipt(updatedRecord);
        }
      });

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
