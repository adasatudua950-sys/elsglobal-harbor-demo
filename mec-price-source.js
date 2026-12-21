(function attachElsGlobalMecPriceSource(root) {
  "use strict";

  function isValidPricePayload(data) {
    return Boolean(
      data &&
      data.currency_pair === "MEC/USDT" &&
      data.source === "ELSGLOBAL_MANUAL_REFERENCE" &&
      data.catchUpPending === false &&
      Number.isInteger(data.priceCents) &&
      data.priceCents > 0 &&
      data.priceCents <= 100000
    );
  }

  function createController(options) {
    const config = options || {};
    const fetchImpl = config.fetchImpl || root.fetch.bind(root);
    const isActive = typeof config.isActive === "function" ? config.isActive : () => true;
    const onPrice = typeof config.onPrice === "function" ? config.onPrice : () => {};
    const now = typeof config.now === "function" ? config.now : () => Date.now();
    const maxAgeMs = Number.isFinite(config.maxAgeMs) ? config.maxAgeMs : 5 * 60 * 1000;
    let price = null;
    let updatedAt = 0;
    let requestVersion = 0;
    let activeController = null;

    function getFreshPrice() {
      if (!isActive() || !Number.isFinite(price) || price <= 0) return null;
      if (now() - updatedAt > maxAgeMs) return null;
      return price;
    }

    function invalidate() {
      requestVersion += 1;
      if (activeController) activeController.abort();
      activeController = null;
      price = null;
      updatedAt = 0;
    }

    async function refresh(url) {
      if (!isActive()) return false;

      const version = ++requestVersion;
      if (activeController) activeController.abort();
      const controller = new root.AbortController();
      activeController = controller;
      const timeoutId = root.setTimeout(() => controller.abort(), 5000);
      let accepted = false;

      try {
        const response = await fetchImpl(url, {
          method: "GET",
          cache: "no-store",
          signal: controller.signal
        });
        if (!response || !response.ok) return false;

        const data = await response.json();
        if (version !== requestVersion || !isActive() || !isValidPricePayload(data)) return false;

        price = data.priceCents / 100;
        updatedAt = now();
        onPrice(price);
        accepted = true;
        return true;
      } catch (error) {
        return false;
      } finally {
        root.clearTimeout(timeoutId);
        if (activeController === controller) activeController = null;
        if (!accepted && version === requestVersion && isActive()) {
          price = null;
          updatedAt = 0;
          onPrice(null);
        }
      }
    }

    return { getFreshPrice, invalidate, refresh };
  }

  const api = { createController, isValidPricePayload };
  root.ElsGlobalMecPriceSource = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(globalThis);
