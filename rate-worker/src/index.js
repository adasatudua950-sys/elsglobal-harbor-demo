const TTL_MS = 12 * 60 * 60 * 1000;
const ALLOWED_ORIGIN = "https://elsglobal.my.id";
const BI_SOURCE = "Bank Indonesia JISDOR";
const BI_LATEST_URL = "https://www.bi.go.id/biwebservice/wskursbi.asmx/getSubKursJisdor1?";
const PPOB_BI_SOURCE = "Bank Indonesia Kurs Transaksi (Beli)";
const PPOB_BI_URL = "https://www.bi.go.id/biwebservice/wskursbi.asmx/getSubKursLokal3";
const PPOB_TTL_MS = 3 * 60 * 60 * 1000;

const validRate = value =>
  Number.isFinite(Number(value)) && Number(value) >= 10000 && Number(value) <= 25000
    ? Math.round(Number(value))
    : null;

const validPreciseRate = value => {
  const number = Number(value);
  return Number.isFinite(number) && number >= 10000 && number <= 25000
    ? Math.round(number * 100) / 100
    : null;
};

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
    const buyText = read("beli_subkursasing");
    const sellText = read("jual_subkursasing");
    const nominalText = read("nil_subkursasing");
    if (currency !== "USD" || !publishedAt || !buyText || !sellText || !nominalText) continue;

    const dateMatch = publishedAt.match(/^(\d{4}-\d{2}-\d{2})T/);
    const buy = Number(buyText);
    const sell = Number(sellText);
    const nominal = Number(nominalText);
    if (!dateMatch || !Number.isFinite(buy) || !Number.isFinite(sell) ||
        !Number.isFinite(nominal) || nominal <= 0 || buy <= 0 || sell <= 0 ||
        buy !== sell) continue;

    const rate = validRate(sell / nominal);
    if (!rate) continue;
    rows.push({ rate, publicationDate: dateMatch[1] });
  }

  return rows.sort((a, b) => b.publicationDate.localeCompare(a.publicationDate));
}

export function parseKursTransaksiXml(xml) {
  const rows = [];
  const tablePattern = /<Table\b[^>]*>([\s\S]*?)<\/Table>/gi;
  let table;

  while ((table = tablePattern.exec(xml)) !== null) {
    const block = table[1];
    const read = tag => {
      const match = block.match(new RegExp("<" + tag + ">([\\s\\S]*?)<\\/" + tag + ">", "i"));
      return match ? match[1].trim() : null;
    };

    const currency = read("mts_subkurslokal")?.toUpperCase();
    const publishedAt = read("tgl_subkurslokal");
    const buyText = read("beli_subkurslokal");
    const nominalText = read("nil_subkurslokal");
    if (currency !== "USD" || !publishedAt || !buyText || !nominalText) continue;

    const dateMatch = publishedAt.match(/^(\d{4}-\d{2}-\d{2})T/);
    const buy = Number(buyText);
    const nominal = Number(nominalText);
    if (!dateMatch || !Number.isFinite(buy) || !Number.isFinite(nominal) ||
        nominal <= 0 || buy <= 0) continue;

    const rate = validPreciseRate(buy / nominal);
    if (rate === null) continue;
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

async function readPpobCache(db) {
  return db.prepare(
    "SELECT rate_idr, source, fetched_at_ms, publication_date FROM ppob_usd_idr_rate_cache WHERE singleton_id = 1"
  ).first();
}

function usablePpobCache(cached) {
  return cached?.source === PPOB_BI_SOURCE &&
    validPreciseRate(cached.rate_idr) !== null &&
    /^\d{4}-\d{2}-\d{2}$/.test(String(cached.publication_date || ""));
}

function ppobCacheResult(cached, today, forcedStale = false) {
  return {
    rate: validPreciseRate(cached.rate_idr),
    source: PPOB_BI_SOURCE,
    side: "BUY",
    updatedAt: Number(cached.fetched_at_ms),
    publicationDate: cached.publication_date,
    stale: forcedStale || cached.publication_date < today
  };
}

export async function getPpobBuyRate(db, now = Date.now(), fetchImpl = fetch, forceRefresh = false) {
  const today = jakartaDate(now);
  const cached = await readPpobCache(db);
  const hasPpobCache = usablePpobCache(cached);
  const cachedAt = Number(cached?.fetched_at_ms || 0);

  if (!forceRefresh && hasPpobCache && cachedAt > 0 && now >= cachedAt && now - cachedAt < PPOB_TTL_MS) {
    return ppobCacheResult(cached, today);
  }

  try {
    const startDate = new Date(Date.parse(`${today}T00:00:00.000Z`) - 7 * 24 * 60 * 60 * 1000)
      .toISOString().slice(0, 10);
    const requestUrl = `${PPOB_BI_URL}?mts=USD&startdate=${startDate}&enddate=${today}`;
    const response = await fetchImpl(requestUrl, {
      method: "GET",
      headers: {
        accept: "application/xml, text/xml;q=0.9, */*;q=0.8",
        "user-agent": "ElsGlobal-PPOB-BI-Transaction-Rate-Worker/1.0"
      },
      redirect: "follow",
      signal: AbortSignal.timeout(10000)
    });
    if (!response.ok) throw new Error(`bi_transaction_http_${response.status}`);

    const xml = await response.text();
    const latest = parseKursTransaksiXml(xml).find(row => row.publicationDate <= today);
    if (!latest) throw new Error("bi_transaction_usd_buy_record_not_found");

    await db.prepare(`INSERT INTO ppob_usd_idr_rate_cache
      (singleton_id, rate_idr, source, fetched_at_ms, publication_date)
      VALUES(1, ?, ?, ?, ?)
      ON CONFLICT(singleton_id) DO UPDATE SET
        rate_idr=excluded.rate_idr,
        source=excluded.source,
        fetched_at_ms=excluded.fetched_at_ms,
        publication_date=excluded.publication_date`)
      .bind(latest.rate, PPOB_BI_SOURCE, now, latest.publicationDate).run();

    return {
      rate: latest.rate,
      source: PPOB_BI_SOURCE,
      side: "BUY",
      updatedAt: now,
      publicationDate: latest.publicationDate,
      stale: latest.publicationDate < today
    };
  } catch (error) {
    console.error("Bank Indonesia Kurs Transaksi request failed:", error?.name || "Error", error?.message || String(error));
    if (hasPpobCache && cachedAt > 0) return ppobCacheResult(cached, today, true);
    throw new Error("ppob_bi_buy_rate_unavailable");
  }
}

export default {
  async scheduled(_controller, env, ctx) {
    const refreshJisdor = getRate(env.DB, Date.now(), fetch, true).catch(error => {
      console.error("Scheduled JISDOR refresh failed:", error?.message || String(error));
    });
    const refreshPpob = getPpobBuyRate(env.DB, Date.now(), fetch, true).catch(error => {
      console.error("Scheduled PPOB BI transaction-buy refresh failed:", error?.message || String(error));
    });
    const refresh = Promise.all([refreshJisdor, refreshPpob]);
    if (ctx?.waitUntil) ctx.waitUntil(refresh);
    else await refresh;
  },
  async fetch(request, env) {
    const url = new URL(request.url);
    const origin = request.headers.get("Origin");
    const isPpobRate = url.pathname === "/v1/public/ppob-usd-idr";
    if (url.pathname !== "/v1/public/usd-idr" && !isPpobRate) return json({ error: "not_found" }, 404);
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
      const rateData = isPpobRate
        ? await getPpobBuyRate(env.DB)
        : await getRate(env.DB);
      return json({
        ok: true,
        ...rateData,
        cacheTtlMs: isPpobRate ? PPOB_TTL_MS : TTL_MS
      }, 200);
    } catch (_) {
      return json({ error: "exchange_rate_unavailable" }, 503);
    }
  }
};
