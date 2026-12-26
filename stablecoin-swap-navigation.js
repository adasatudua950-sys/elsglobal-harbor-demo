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
  // The first summary pass can finalize the automatic payout route.
  // Restore the saved recipient only after that route is settled.
  syncSavedMecRecipientAddress();
  // On the standalone swap page, start at the top instead of auto-scrolling.
  // Keep the existing scroll behavior when Swap is opened from the homepage.
  if (swapBox && !window.location.pathname.toLowerCase().endsWith("/swap.html")) {
    swapBox.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }
}

function exitStablecoinMode() {
  // The swap experience lives on its own page; closing it returns to Explore.
  if (window.location.pathname.toLowerCase().endsWith("/swap.html")) {
    window.location.href = "./index.html";
    return;
  }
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
