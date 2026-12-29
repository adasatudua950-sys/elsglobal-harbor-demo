/* ElsGlobal shared USD-IDR rate service.
 * All site pages use this single fetch, cache, and fallback policy.
 */
(function () {
  "use strict";
  if (window.ElsUsdIdr && typeof window.ElsUsdIdr.getRate === "function") return;

  const API_URL = "https://elsglobal-jisdor-test.adasatudua950.workers.dev/";
  const LEGACY_API_URL = "/data/usd-idr.json";
  const CACHE_KEY = "elsglobal_usd_idr_cache_v7";
  const FALLBACK_RATE = 18442;
  const MIN_RATE = 10000;
  const MAX_RATE = 25000;
  const REQUEST_TIMEOUT_MS = 8000;
  const CACHE_TTL_MS = 5 * 60 * 1000;
  let inFlight = null;
  let lastResult = null;
  let lastFetchAt = 0;

  function validRate(value) {
    const rate = Number(value);
    return Number.isFinite(rate) && rate >= MIN_RATE && rate <= MAX_RATE;
  }

  function readCache() {
    try {
      const value = JSON.parse(window.localStorage.getItem(CACHE_KEY) || "null");
      const rate = Number(value && value.rate);
      const updatedAt = Number(value && value.updatedAt);
      if (validRate(rate) && Number.isFinite(updatedAt) && updatedAt > 0) {
        return {
          rate: Math.round(rate),
          source: value.source || "BI_CACHE",
          updatedAt: updatedAt,
          stale: true,
          fallback: false,
          cached: true
        };
      }
    } catch (_) {}
    return null;
  }

  function saveCache(result) {
    try {
      window.localStorage.setItem(CACHE_KEY, JSON.stringify({
        rate: result.rate,
        source: result.source,
        updatedAt: result.updatedAt,
        dateKey: new Date(result.updatedAt).toISOString().slice(0, 10)
      }));
    } catch (_) {}
  }

  function fallbackResult() {
    return readCache() || {
      rate: FALLBACK_RATE,
      source: "BI_FALLBACK",
      updatedAt: Date.now(),
      stale: true,
      fallback: true,
      cached: false
    };
  }

  async function requestRate() {
    const controller = new AbortController();
    let timeoutId;
    try {
      const timeout = new Promise((_, reject) => {
        timeoutId = window.setTimeout(() => {
          controller.abort();
          reject(new Error("usd_idr_timeout"));
        }, REQUEST_TIMEOUT_MS);
      });
      const request = (async () => {
        let lastError = null;
        for (const endpoint of [API_URL, LEGACY_API_URL]) {
          try {
            const response = await fetch(endpoint, {
              signal: controller.signal,
              cache: "no-store",
              headers: { "Accept": "application/json" }
            });
            if (!response.ok) throw new Error("usd_idr_http_" + response.status);
            const data = await response.json();
            const rate = Number(data && data.rate);
            const updatedAt = Number(data && data.updatedAt);
            if (!data || !data.ok || !validRate(rate) ||
                !Number.isFinite(updatedAt) || updatedAt <= 0) {
              throw new Error("shared_usd_idr_rate_invalid");
            }
            return data;
          } catch (error) {
            lastError = error;
            if (controller.signal.aborted) throw error;
          }
        }
        throw lastError || new Error("usd_idr_sources_unavailable");
      })();
      const data = await Promise.race([request, timeout]);
      const rate = Number(data && data.rate);
      const updatedAt = Number(data && data.updatedAt);
      const result = {
        rate: Math.round(rate),
        source: String(data.source || (data.stale ? "BI_STALE" : "BI_CURRENT")).toLowerCase().includes("elsglobal")
          ? "ELSGLOBAL_REFERENCE"
          : (data.stale ? "BI_STALE" : "BI_CURRENT"),
        updatedAt: updatedAt,
        stale: Boolean(data.stale),
        fallback: false,
        cached: false
      };
      saveCache(result);
      return result;
    } finally {
      if (timeoutId) window.clearTimeout(timeoutId);
    }
  }

  function getRate(options) {
    const force = Boolean(options && options.force);
    const now = Date.now();
    if (!force && lastResult && now - lastFetchAt < CACHE_TTL_MS) {
      return Promise.resolve(Object.assign({}, lastResult));
    }
    if (inFlight) return inFlight.then(result => Object.assign({}, result));
    inFlight = requestRate().catch(() => fallbackResult()).then(result => {
      lastResult = result;
      lastFetchAt = Date.now();
      return Object.assign({}, result);
    }).finally(() => {
      inFlight = null;
    });
    return inFlight.then(result => Object.assign({}, result));
  }

  function getCachedRate() {
    return readCache() || {
      rate: FALLBACK_RATE,
      source: "BI_FALLBACK",
      updatedAt: Date.now(),
      stale: true,
      fallback: true,
      cached: false
    };
  }

  window.ElsUsdIdr = Object.freeze({
    getRate: getRate,
    getCachedRate: getCachedRate,
    refresh: function () { return getRate({ force: true }); },
    fallbackRate: FALLBACK_RATE,
    cacheKey: CACHE_KEY
  });
})();
