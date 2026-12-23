/* Pure MEC ↔ USDT/USDC domain helpers. Keep this file free of DOM and app state. */
(function (root) {
  "use strict";

  function isValidDestinationAddress(addr, netName) {
    const raw = String(addr || "").trim();
    if (!raw) return false;
    if (netName === "Binance UID (Internal Transfer)") return /^\\d{6,12}$/.test(raw);
    if (netName === "ME Network (MEC)") return /^me1[a-z0-9]{25,85}$/.test(raw);
    if (netName === "BEP-20 (BSC)") return /^0x[a-fA-F0-9]{40}$/.test(raw);
    return false;
  }

  function calculatePayout(mecAmountInput, mecUsdPrice, bufferRate) {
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

  root.StablecoinSwapDomain = Object.freeze({
    isValidDestinationAddress,
    calculatePayout
  });
})(window);
