const TTL_MS = 5 * 60 * 1000;
const ALLOWED_ORIGIN = "https://elsglobal.my.id";
const BINANCE_PROVIDER = {
  name: "Binance P2P",
  url: "https://www.binance.com/bapi/c2c/v1/public/c2c/agent/ad-list?fiat=IDR&asset=USDT&tradeType=SELL&limit=20"
};
const validRate = value => Number.isFinite(Number(value)) && Number(value) >= 10000 && Number(value) <= 25000
  ? Math.round(Number(value))
  : null;

function readBinanceP2pMedian(payload) {
  if (payload?.success === false || (payload?.code && payload.code !== "000000")) return null;
  const ads = Array.isArray(payload?.data)
    ? payload.data
    : Array.isArray(payload?.data?.list) ? payload.data.list
    : Array.isArray(payload?.data?.data) ? payload.data.data
    : Array.isArray(payload?.data?.items) ? payload.data.items
    : [];
  const prices = ads
    .map(item => validRate(item?.adv?.price ?? item?.price))
    .filter(value => value !== null)
    .sort((a, b) => a - b);
  if (prices.length < 3) return null;
  const middle = Math.floor(prices.length / 2);
  return prices.length % 2
    ? prices[middle]
    : Math.round((prices[middle - 1] + prices[middle]) / 2);
}

function json(data, status, origin) {
  return new Response(JSON.stringify(data), { status, headers: {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store",
    "vary": "Origin",
    "access-control-allow-origin": origin,
    "access-control-allow-methods": "GET, OPTIONS",
    "access-control-allow-headers": "content-type"
  }});
}

async function readCache(db) {
  return db.prepare("SELECT rate_idr, source, fetched_at_ms FROM usd_idr_rate_cache WHERE singleton_id = 1").first();
}

export async function getRate(db, now = Date.now(), fetchImpl = fetch) {
  const cached = await readCache(db);
  const cachedRate = validRate(cached?.rate_idr);
  const cachedAt = Number(cached?.fetched_at_ms || 0);
  const isBinanceCache = cached?.source === BINANCE_PROVIDER.name;

  // Do not serve a fresh legacy Frankfurter/FX-provider cache as if it were Binance P2P.
  if (isBinanceCache && cachedRate && cachedAt > 0 && now >= cachedAt && now - cachedAt < TTL_MS) {
    return { rate: cachedRate, source: BINANCE_PROVIDER.name, updatedAt: cachedAt, stale: false };
  }

  try {
    const response = await fetchImpl(BINANCE_PROVIDER.url, {
      method: "GET",
      headers: {
        accept: "application/json",
        referer: "https://www.binance.com/",
        origin: "https://www.binance.com",
        "user-agent": "Mozilla/5.0"
      },
      redirect: "follow",
      signal: AbortSignal.timeout(7000)
    });
    if (response.ok) {
      const payload = await response.json();
      const rate = readBinanceP2pMedian(payload);
      if (rate !== null) {
        await db.prepare(`INSERT INTO usd_idr_rate_cache(singleton_id, rate_idr, source, fetched_at_ms)
          VALUES(1, ?, ?, ?)
          ON CONFLICT(singleton_id) DO UPDATE SET
            rate_idr=excluded.rate_idr, source=excluded.source, fetched_at_ms=excluded.fetched_at_ms`)
          .bind(rate, BINANCE_PROVIDER.name, now).run();
        return { rate, source: BINANCE_PROVIDER.name, updatedAt: now, stale: false };
      }
      const data = payload?.data;
      console.warn("Binance P2P response contained no usable IDR prices", {
        success: payload?.success ?? null,
        code: payload?.code ?? null,
        dataType: Array.isArray(data) ? "array" : typeof data,
        dataKeys: data && typeof data === "object" && !Array.isArray(data) ? Object.keys(data) : []
      });
    } else {
      console.warn("Binance P2P returned non-OK HTTP status", response.status);
    }
  } catch (error) {
    console.error("Binance P2P USD-IDR request failed:", error?.name || "Error", error?.message || String(error));
  }

  // Only a previous Binance P2P quote may be used as stale data.
  if (isBinanceCache && cachedRate && cachedAt > 0) {
    return { rate: cachedRate, source: BINANCE_PROVIDER.name, updatedAt: cachedAt, stale: true };
  }
  throw new Error("binance_p2p_rate_unavailable");
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const origin = request.headers.get("Origin");
    if (url.pathname !== "/v1/public/usd-idr") return json({ error: "not_found" }, 404, ALLOWED_ORIGIN);
    if (origin !== ALLOWED_ORIGIN) return json({ error: "origin_not_allowed" }, 403, ALLOWED_ORIGIN);
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: {
      "access-control-allow-origin": ALLOWED_ORIGIN,
      "access-control-allow-methods": "GET, OPTIONS",
      "access-control-allow-headers": "content-type",
      "vary": "Origin"
    }});
    if (request.method !== "GET") return json({ error: "method_not_allowed" }, 405, ALLOWED_ORIGIN);
    if (!env.DB) return json({ error: "database_unavailable" }, 503, ALLOWED_ORIGIN);
    try {
      return json({ ok: true, ...(await getRate(env.DB)), cacheTtlMs: TTL_MS }, 200, ALLOWED_ORIGIN);
    } catch (_) {
      return json({ error: "binance_p2p_rate_unavailable" }, 503, ALLOWED_ORIGIN);
    }
  }
};
