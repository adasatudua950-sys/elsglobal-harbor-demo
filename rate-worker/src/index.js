const TTL_MS = 5 * 60 * 1000;
const ALLOWED_ORIGIN = "https://elsglobal.my.id";
const INDODAX_PROVIDER = {
  name: "Indodax",
  url: "https://api.indodax.com/api/v2/ticker/bookTicker?symbol=USDTIDR"
};

const validRate = value => Number.isFinite(Number(value)) && Number(value) >= 10000 && Number(value) <= 25000
  ? Math.round(Number(value))
  : null;

function readIndodaxBid(payload) {
  const ticker = payload?.data ?? payload;
  if (!ticker || typeof ticker !== "object" || Array.isArray(ticker)) return null;
  if (ticker.symbol && ticker.symbol !== "USDTIDR") return null;
  return validRate(ticker.bidPrice);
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
  const isIndodaxCache = cached?.source === INDODAX_PROVIDER.name;

  // Never present a legacy Binance or FX-provider cache as an Indodax quote.
  if (isIndodaxCache && cachedRate && cachedAt > 0 && now >= cachedAt && now - cachedAt < TTL_MS) {
    return { rate: cachedRate, source: INDODAX_PROVIDER.name, updatedAt: cachedAt, stale: false };
  }

  try {
    const response = await fetchImpl(INDODAX_PROVIDER.url, {
      method: "GET",
      headers: {
        accept: "application/json",
        "user-agent": "ElsGlobalRateWorker/1.0 (+https://elsglobal.my.id)",
        origin: ALLOWED_ORIGIN,
        referer: `${ALLOWED_ORIGIN}/`
      },
      redirect: "follow",
      signal: AbortSignal.timeout(7000)
    });
    if (response.ok) {
      const payload = await response.json();
      const rate = readIndodaxBid(payload);
      if (rate !== null) {
        await db.prepare(`INSERT INTO usd_idr_rate_cache(singleton_id, rate_idr, source, fetched_at_ms)
          VALUES(1, ?, ?, ?)
          ON CONFLICT(singleton_id) DO UPDATE SET
            rate_idr=excluded.rate_idr, source=excluded.source, fetched_at_ms=excluded.fetched_at_ms`)
          .bind(rate, INDODAX_PROVIDER.name, now).run();
        return { rate, source: INDODAX_PROVIDER.name, updatedAt: now, stale: false };
      }
      console.warn("Indodax response contained no usable USDTIDR bid price", {
        symbol: payload?.symbol ?? payload?.data?.symbol ?? null,
        hasBidPrice: payload?.bidPrice != null || payload?.data?.bidPrice != null
      });
    } else {
      const errorBody = await response.text().catch(() => "");
      console.warn("Indodax returned non-OK HTTP status", {
        status: response.status,
        contentType: response.headers.get("content-type"),
        server: response.headers.get("server"),
        cfRay: response.headers.get("cf-ray"),
        bodyPreview: errorBody.slice(0, 240)
      });
    }
  } catch (error) {
    console.error("Indodax USD-IDR request failed:", error?.name || "Error", error?.message || String(error));
  }

  // Only a previous Indodax quote may be used as stale data.
  if (isIndodaxCache && cachedRate && cachedAt > 0) {
    return { rate: cachedRate, source: INDODAX_PROVIDER.name, updatedAt: cachedAt, stale: true };
  }
  throw new Error("indodax_rate_unavailable");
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
      return json({ error: "indodax_rate_unavailable" }, 503, ALLOWED_ORIGIN);
    }
  }
};
