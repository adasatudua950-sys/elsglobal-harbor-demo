// Swap-specific runtime. Loaded only by swap.html; shared app state/helpers are
// provided by app.js and are resolved when these functions are called.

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
  return window.StablecoinSwapDomain.isValidDestinationAddress(addr, netName);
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
  return window.StablecoinSwapDomain.calculatePayout(mecAmountInput, mecUsdPrice, bufferRate);
}



function initializeStablecoinSwapDefaults() {
  // Fresh visits start at 0.5 MEC for both directions; minimum remains 0.1 MEC.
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
}

function finalizeStablecoinSwapInitialization() {
  enforceActiveSwapNetwork();
  syncSavedMecRecipientAddress();
  syncSavedMecSenderAddress();
  syncBuyMecPresetButtons(0.5);
}

function updateStablecoinSwapSummary({ safeSetText, toggleRow, mecUsd, sym }) {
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
      const buyGross = mecUsd > 0 ? buyMecTarget * mecUsd / (1 - FIXED_STABLECOIN_MARGIN_RATE) : 0;
      const receiveAmount = isBuy ? buyMecTarget.toFixed(4) : sellCalc.netStablecoin;
      const payAmount = isBuy ? buyGross.toFixed(4) : sellCalc.mecQty;
      const receiveAsset = isBuy ? "MEC" : selectedStablecoinAsset;
      syncAutomaticStablecoinRoutes(buyGross, sellCalc.netStablecoin);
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
      return isBuy ? "0" : sellCalc.mecQty;
}


function updateStablecoinSwapLanguageUi({ setTxt, setHtml }) {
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
}



// Swap-specific summary labels and checkout destination rules. The shared app
// calls these only while the standalone swap page is active.
function getStablecoinDynamicCategoryLabels() {
  return {
    selectedLabel: t("lblSelectedAsset"),
    receivedLabel: t("lblSumNetStablecoin"),
    receivedHero: currentLang === "en" ? "Net received without deductions" : "Terima bersih tanpa potongan"
  };
}

function getStablecoinCheckoutPaymentDetails() {
  const isBuy = selectedStablecoinDirection === "buy";
  const usesBinanceUid = isBuy && selectedBuyPaymentRoute === "BINANCE_UID";
  const address = isBuy
    ? (usesBinanceUid ? ELSGLOBAL_BINANCE_UID : ELSGLOBAL_USDT_BEP20_ADDRESS)
    : LOCKED_MERCHANT_ADDRESS;
  return {
    address,
    hideQr: usesBinanceUid,
    qrAddress: usesBinanceUid ? "" : address
  };
}


let stablecoinSwapOrdersLoadPromise = null;

function loadStablecoinSwapOrders() {
  if (typeof processManualExchangeOrder === "function") return Promise.resolve();
  if (stablecoinSwapOrdersLoadPromise) return stablecoinSwapOrdersLoadPromise;

  stablecoinSwapOrdersLoadPromise = new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = new URL("./stablecoin-swap-orders.js?v=1", document.baseURI).href;
    script.async = true;
    script.onload = () => {
      if (typeof processManualExchangeOrder === "function") {
        resolve();
      } else {
        stablecoinSwapOrdersLoadPromise = null;
        reject(new Error("Stablecoin order handler did not initialize."));
      }
    };
    script.onerror = () => {
      stablecoinSwapOrdersLoadPromise = null;
      reject(new Error("Stablecoin order handler failed to load."));
    };
    document.head.appendChild(script);
  });

  return stablecoinSwapOrdersLoadPromise;
}

async function processStablecoinSwapPayment() {
  try {
    await loadStablecoinSwapOrders();
  } catch (error) {
    showElsAlert(
      currentLang === "en" ? "Exchange service unavailable" : "Layanan exchange belum tersedia",
      currentLang === "en"
        ? "Please refresh the page and try again."
        : "Silakan muat ulang halaman lalu coba kembali.",
      { type: "warning", okLabel: t("modalOkLabel") }
    );
    return;
  }
  await processManualExchangeOrder();
}
