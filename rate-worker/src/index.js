const TTL_MS = 5 * 60 * 1000;
const ALLOWED_ORIGIN = "https://elsglobal.my.id";
const PROVIDERS = [
  {
    name: "Binance P2P",
    url: "https://www.binance.com/bapi/c2c/v1/public/c2c/agent/ad-list?fiat=IDR&asset=USDT&tradeType=SELL&limit=20",
    read: d => {
      if (d?.success === false) return null;
      const ads = Array.isArray(d?.data)
        ? d.data
        : Array.isArray(d?.data?.list) ? d.data.list : [];
      const prices = ads
        .map(item => validRate(item?.adv?.price ?? item?.price))
        .filter(Boolean)
        .sort((a, b) => a - b);
      if (!prices.length) return null;
      const middle = Math.floor(prices.length / 2);
      return prices.length % 2
        ? prices[middle]
        : Math.round((prices[middle - 1] + prices[middle]) / 2);
    }
  },
  { name: "OpenER-API", url: "https://open.er-api.com/v6/latest/USD", read: d => d?.rates?.IDR },
  { name: "Fawaz-CDN", url: "https://cdn.jsdelivr.net/npm/@fawazahmed0/currency-api@latest/v1/currencies/usd.json", read: d => d?.usd?.idr }
];
const validRate = value => Number.isFinite(Number(value)) && Number(value) >= 10000 && Number(value) <= 25000 ? Math.round(Number(value)) : null;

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
  if (cachedRate && cachedAt > 0 && now >= cachedAt && now - cachedAt < TTL_MS) {
    return { rate: cachedRate, source: cached.source, updatedAt: cachedAt, stale: false };
  }

  for (const provider of PROVIDERS) {
    try {
      const response = await fetchImpl(provider.url, {
        headers: {
          accept: "application/json",
          referer: "https://www.binance.com/",
          origin: "https://www.binance.com"
        },
        redirect: "follow",
        signal: AbortSignal.timeout(5000)
      });
      if (!response.ok) continue;
      const rate = validRate(provider.read(await response.json()));
      if (!rate) continue;
      await db.prepare(`INSERT INTO usd_idr_rate_cache(singleton_id, rate_idr, source, fetched_at_ms)
        VALUES(1, ?, ?, ?)
        ON CONFLICT(singleton_id) DO UPDATE SET
          rate_idr=excluded.rate_idr, source=excluded.source, fetched_at_ms=excluded.fetched_at_ms`)
        .bind(rate, provider.name, now).run();
      return { rate, source: provider.name, updatedAt: now, stale: false };
    } catch (error) {
      console.error("USD-IDR provider request failed:", provider.name, error?.name || "Error", error?.message || String(error));
    }
  }

  if (cachedRate && cachedAt > 0) {
    return { rate: cachedRate, source: cached.source, updatedAt: cachedAt, stale: true };
  }
  throw new Error("shared_rate_unavailable");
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
      return json({ error: "exchange_rate_unavailable" }, 503, ALLOWED_ORIGIN);
    }
  }
};
