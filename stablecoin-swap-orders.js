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
  let senderAddress = !isBuy && canonicalHashForStorage(txHashState.raw) === canonicalHashForStorage(txHash)
    ? String(txHashState.sender || detectedSenderAddress || "").trim()
    : "";
  let verifiedMecTx = null;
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
    const isBinanceUidDestination = (isBuy && selectedBuyPaymentRoute === "BINANCE_UID") || (!isBuy && payoutMethod === "BINANCE_UID");
    showElsAlert(
      isBuy && isBinanceUidDestination
        ? t("swapInvalidBep20AddrTitle")
        : payoutMethod === "BINANCE_UID"
          ? (currentLang === "en" ? "Invalid Binance UID" : "Binance UID tidak valid")
          : t("swapInvalidBep20AddrTitle"),
      isBinanceUidDestination
        ? (currentLang === "en" ? "Enter a valid Binance transaction ID." : "Masukkan ID Transaksi Binance yang valid.")
        : isBuy
          ? (currentLang === "en" ? "Enter a valid BEP-20 address beginning with 0x." : "Masukkan alamat BEP20 yang valid dan diawali 0x.")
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
      currentLang === "en" ? "Tx Hash / Transfer ID Required" : "Tx Hash / ID Transfer Wajib Diisi",
      isBuy && selectedBuyPaymentRoute === "BINANCE_UID"
        ? (currentLang === "en" ? "Enter the Binance internal transfer reference or transaction ID." : "Masukkan nomor referensi atau ID transaksi transfer internal Binance.")
        : (currentLang === "en" ? `Please paste the MEC payment Tx Hash on ${paymentNetwork} before continuing.` : `Silakan tempel Tx Hash pembayaran MEC pada jaringan ${paymentNetwork} sebelum melanjutkan.`),
      { type: "warning", okLabel: t("modalFillHashBtn") }
    );
    document.getElementById("manualTxHash")?.focus({ preventScroll: true });
    return;
  }

  if (!isBuy) {
    // Verify the submitted hash against ME Network before accepting a SELL order.
    // The amount and recipient must come from the successful on-chain transaction,
    // never from the customer's requested amount or browser input.
    verifiedMecTx = await verifyMainnetTxHashOnChain(txHash);
    if (!verifiedMecTx || !verifiedMecTx.ok || !verifiedMecTx.amountMec) {
      showElsAlert(
        currentLang === "en" ? "MEC Transfer Not Verified" : "Transfer MEC Belum Terverifikasi",
        currentLang === "en"
          ? "We could not confirm a successful MEC transfer to the ElsGlobal address. Please check the Tx Hash and try again."
          : "Sistem belum dapat memastikan transfer MEC berhasil masuk ke alamat ElsGlobal. Periksa Tx Hash dan coba kembali.",
        { type: "warning", okLabel: t("modalFixBtn") }
      );
      return;
    }

    senderAddress = String(verifiedMecTx.sender || senderAddress || "").trim();
    const actualAmount = Number(verifiedMecTx.amountMec);
    const requiredAmount = Number(payAmount);
    if (!Number.isFinite(actualAmount) || actualAmount <= 0) {
      showElsAlert(
        currentLang === "en" ? "Actual MEC Amount Unavailable" : "Jumlah MEC Aktual Belum Terbaca",
        currentLang === "en"
          ? "The transaction was found, but its actual MEC amount could not be read. The order has not been submitted."
          : "Transaksi ditemukan, tetapi jumlah MEC yang benar-benar dikirim belum dapat dibaca. Pesanan belum dikirim.",
        { type: "warning", okLabel: t("modalFixBtn") }
      );
      return;
    }
    if (actualAmount + 0.00000001 < requiredAmount) {
      showElsAlert(
        currentLang === "en" ? "Insufficient MEC Received" : "Jumlah MEC yang Diterima Kurang",
        currentLang === "en"
          ? `Requested payment: ${requiredAmount.toFixed(8)} MEC. Actual received: ${actualAmount.toFixed(8)} MEC. Please send the remaining MEC in a new transfer and submit its Tx Hash.`
          : `Jumlah yang harus dikirim: ${requiredAmount.toFixed(8)} MEC. Jumlah yang benar-benar diterima: ${actualAmount.toFixed(8)} MEC. Kirim kekurangannya melalui transfer baru, lalu gunakan Tx Hash transfer tersebut.`,
        { type: "warning", okLabel: t("modalFixBtn") }
      );
      return;
    }
  }

  // Use the same duplicate-hash protection as the established MEC Rupiah flow:
  // check saved exchange history first, then ask the shared Orders endpoint.
  const normalizedTxHash = canonicalHashForStorage(txHash);
  const duplicateLocal = getOrderHistoryList().some(item =>
    item && canonicalHashForStorage(item.txHash) === normalizedTxHash
  ) || (typeof getUsedTxHashSet === "function" && getUsedTxHashSet("mainnet").has(normalizedTxHash));
  let duplicateRemote = null;
  if (!duplicateLocal && typeof isTxHashAlreadyUsedRemoteOrLocal === "function") {
    // Check every submitted reference, including Binance transfer IDs.
    duplicateRemote = await isTxHashAlreadyUsedRemoteOrLocal(txHash, "mainnet");
  }
  if (duplicateLocal || duplicateRemote === true) {
    showElsAlert(
      currentLang === "en" ? "Tx Hash Already Used" : "Tx Hash Sudah Pernah Dipakai",
      currentLang === "en" ? "This Tx Hash has already been recorded on a previous order. Please send a new MEC transfer and use a Tx Hash that has never been used before." : "Tx Hash ini sudah pernah tercatat pada pesanan sebelumnya. Kirim transfer MEC baru dan gunakan Tx Hash yang belum pernah dipakai.",
      { type: "warning", okLabel: t("modalFixBtn") }
    );
    return;
  }
  if (duplicateRemote !== false) {
    showElsAlert(
      currentLang === "en" ? "Transaction Check Temporarily Unavailable" : "Pemeriksaan Transaksi Tertunda",
      currentLang === "en"
        ? "We could not check the transaction history. Please try again in a few moments. Your order has not been submitted."
        : "Riwayat Tx Hash belum dapat diperiksa. Silakan coba kembali beberapa saat lagi. Pesanan Anda belum dikirim.",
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
    // For SELL MEC, independently read the actual incoming amount from Mainnet.
    // Never substitute the requested payment amount when chain data is unavailable.
    const actualSentMec = !isBuy
      ? String(verifiedMecTx?.amountMec || "")
      : "";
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
      verificationStatus: !isBuy ? "ONCHAIN_VERIFIED_PENDING_ADMIN_REVIEW" : "PENDING_ADMIN_REVIEW",
      isVerifiedOnChain: !isBuy,
      orderStatus: "MENUNGGU_VERIFIKASI",
      txHash,
      explorerUrl: "",
      // Explicit aliases allow the production Sheet normalizer to populate
      // the actual-on-chain column without confusing it with payAmount.
      actualSentMec,
      actualMecAmount: actualSentMec,
      sentMec: actualSentMec,
      mecDikirimAktualOnchain: actualSentMec,
      "MEC Dikirim (Aktual On-chain)": actualSentMec,
      walletAddress: "",
      swapDirection: directionLabel,
      swapAsset: receiveAsset,
      swapNetwork: destNetwork,
      swapDestAddress: destAddress,
      payoutMethod: payoutMethod,
      payoutMode: payoutMethod === "BINANCE_UID" ? "MANUAL_BINANCE_INTERNAL_TRANSFER" : "ONCHAIN_WALLET",
      swapMecQty: isBuy ? rawBuyMec.toFixed(4) : rawMec.toFixed(4),
      swapNetStablecoin: isBuy ? payAmountText : receiveAmountText,
      // PPOB-compatible aliases consumed by the production Orders normalizer.
      // Keep the swap-specific fields above for audit and receipt details.
      produk: productName,
      nominalMec: isBuy ? rawBuyMec.toFixed(4) : payAmountText,
      metodePembayaran: methodLabel,
      paymentMethod: methodLabel
    };
    const sheetResult = await sendOrderToGoogleSheets(payload);
    // Cache locally only after the order was successfully recorded centrally.
    if (sheetResult && sheetResult.sent && typeof markTxHashAsUsed === "function" && txHash) {
      markTxHashAsUsed(txHash, "mainnet");
    }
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
      actualSentMec,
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
