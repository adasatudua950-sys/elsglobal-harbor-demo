const TTL_MS = 12 * 60 * 60 * 1000;
const ALLOWED_ORIGIN = "https://elsglobal.my.id";
const BI_SOURCE = "Bank Indonesia JISDOR";
const BI_LATEST_URL = "https://www.bi.go.id/biwebservice/wskursbi.asmx/getSubKursJisdor1?";

const validRate = value =>
  Number.isFinite(Number(value)) && Number(value) >= 10000 && Number(value) <= 25000
    ? Math.round(Number(value))
    : null;

function jakartaDate(now = Date.now()) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Jakarta",
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  }).formatToParts(new Date(now));
  const values = Object.fromEntries(parts.map(part => [part.type, part.value]));
  return `${values.year}-${values.month}-${values.day}`;
}

function parseJisdorXml(xml) {
  const rows = [];
  const tablePattern = /<Table\b[^>]*>([\s\S]*?)<\/Table>/gi;
  let table;

  while ((table = tablePattern.exec(xml)) !== null) {
    const block = table[1];
    const read = tag => {
      const match = block.match(new RegExp("<" + tag + ">([\\s\\S]*?)<\\/" + tag + ">", "i"));
      return match ? match[1].trim() : null;
    };

    const currency = read("mts_subkursasing")?.toUpperCase();
    const publishedAt = read("tgl_subkursasing");
    const sellText = read("jual_subkursasing");
    const nominalText = read("nil_subkursasing");
    // JISDOR is one reference rate, not a buy/sell quote. BI may omit
    // the buy field; if nominal is absent, the quoted nominal is one.
    if (currency !== "USD" || !publishedAt || !sellText) continue;

    const dateMatch = publishedAt.match(/^(\d{4}-\d{2}-\d{2})T/);
    const sell = Number(sellText);
    const nominal = nominalText == null || nominalText === "" ? 1 : Number(nominalText);
    if (!dateMatch || !Number.isFinite(sell) || sell <= 0 ||
        !Number.isFinite(nominal) || nominal <= 0) continue;

    const rate = validRate(sell / nominal);
    if (!rate) continue;
    rows.push({ rate, publicationDate: dateMatch[1] });
  }

  return rows.sort((a, b) => b.publicationDate.localeCompare(a.publicationDate));
}

function json(data, status, origin = ALLOWED_ORIGIN) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
      "vary": "Origin",
      "access-control-allow-origin": origin,
      "access-control-allow-methods": "GET, OPTIONS",
      "access-control-allow-headers": "content-type"
    }
  });
}

async function readCache(db) {
  return db.prepare(
    "SELECT rate_idr, source, fetched_at_ms, publication_date FROM usd_idr_rate_cache WHERE singleton_id = 1"
  ).first();
}

function usableJisdorCache(cached) {
  return cached?.source === BI_SOURCE &&
    validRate(cached.rate_idr) !== null &&
    /^\d{4}-\d{2}-\d{2}$/.test(String(cached.publication_date || ""));
}

function cacheResult(cached, today, forcedStale = false) {
  return {
    rate: validRate(cached.rate_idr),
    source: BI_SOURCE,
    updatedAt: Number(cached.fetched_at_ms),
    publicationDate: cached.publication_date,
    stale: forcedStale || cached.publication_date < today
  };
}

export async function getRate(db, now = Date.now(), fetchImpl = fetch, forceRefresh = false) {
  const today = jakartaDate(now);
  const cached = await readCache(db);
  const hasJisdorCache = usableJisdorCache(cached);
  const cachedAt = Number(cached?.fetched_at_ms || 0);

  if (!forceRefresh && hasJisdorCache && cachedAt > 0 && now >= cachedAt && now - cachedAt < TTL_MS) {
    return cacheResult(cached, today);
  }

  try {
    const response = await fetchImpl(BI_LATEST_URL, {
      method: "GET",
      headers: {
        accept: "application/xml, text/xml;q=0.9, */*;q=0.8",
        "user-agent": "ElsGlobal-JISDOR-Rate-Worker/1.0"
      },
      redirect: "follow",
      signal: AbortSignal.timeout(10000)
    });
    if (!response.ok) throw new Error(`bi_http_${response.status}`);

    const xml = await response.text();
    const latest = parseJisdorXml(xml).find(row => row.publicationDate <= today);
    if (!latest) throw new Error("jisdor_usd_record_not_found");

    await db.prepare(`INSERT INTO usd_idr_rate_cache
      (singleton_id, rate_idr, source, fetched_at_ms, publication_date)
      VALUES(1, ?, ?, ?, ?)
      ON CONFLICT(singleton_id) DO UPDATE SET
        rate_idr=excluded.rate_idr,
        source=excluded.source,
        fetched_at_ms=excluded.fetched_at_ms,
        publication_date=excluded.publication_date`)
      .bind(latest.rate, BI_SOURCE, now, latest.publicationDate).run();

    return {
      rate: latest.rate,
      source: BI_SOURCE,
      updatedAt: now,
      publicationDate: latest.publicationDate,
      stale: latest.publicationDate < today
    };
  } catch (error) {
    console.error("Bank Indonesia JISDOR request failed:", error?.name || "Error", error?.message || String(error));
    if (hasJisdorCache && cachedAt > 0) {
      return cacheResult(cached, today, true);
    }
    throw new Error("jisdor_rate_unavailable");
  }
}

export default {
  async scheduled(_controller, env, ctx) {
    const refresh = getRate(env.DB, Date.now(), fetch, true).catch(error => {
      console.error("Scheduled JISDOR refresh failed:", error?.message || String(error));
    });
    if (ctx?.waitUntil) ctx.waitUntil(refresh);
    else await refresh;
  },
  async fetch(request, env) {
    const url = new URL(request.url);
    const origin = request.headers.get("Origin");
    if (url.pathname !== "/v1/public/usd-idr") return json({ error: "not_found" }, 404);
    if (origin !== ALLOWED_ORIGIN) return json({ error: "origin_not_allowed" }, 403);
    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: {
        "access-control-allow-origin": ALLOWED_ORIGIN,
        "access-control-allow-methods": "GET, OPTIONS",
        "access-control-allow-headers": "content-type",
        "vary": "Origin"
      }});
    }
    if (request.method !== "GET") return json({ error: "method_not_allowed" }, 405);
    if (!env.DB) return json({ error: "database_unavailable" }, 503);

    try {
      return json({ ok: true, ...(await getRate(env.DB)), cacheTtlMs: TTL_MS }, 200);
    } catch (_) {
      return json({ error: "exchange_rate_unavailable" }, 503);
    }
  }
};
