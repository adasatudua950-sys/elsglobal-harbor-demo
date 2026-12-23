// Stablecoin swap UI and address-management controller.
// Shared application state and utilities are provided by app.js.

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
  selectedBuyPaymentRoute = value === "BINANCE_UID" ? "BINANCE_UID" : "BEP20";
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
  const isBuyBinanceUid = isBuy && selectedBuyPaymentRoute === "BINANCE_UID";
  if (senderField) senderField.classList.toggle("hidden-ui", isBuy);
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
    ? (getMecUsdPrice() > 0
        ? (Number(document.getElementById("buyUsdtAmountInput")?.value) || 0) * getMecUsdPrice() / (1 - FIXED_STABLECOIN_MARGIN_RATE)
        : 0)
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
}
