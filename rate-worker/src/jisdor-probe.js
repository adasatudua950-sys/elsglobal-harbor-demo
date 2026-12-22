const BI_LATEST_URL = "https://www.bi.go.id/biwebservice/wskursbi.asmx/getSubKursJisdor1?";
const BI_DATE_URL = "https://www.bi.go.id/biwebservice/wskursbi.asmx/getSubKursJisdor2";
const BI_RANGE_URL = "https://www.bi.go.id/biwebservice/wskursbi.asmx/getSubKursJisdor3";

function parseJisdorXml(xml) {
  const rows = [];
  const tablePattern = /<Table\b[^>]*>([\s\S]*?)<\/Table>/gi;
  let table;

  while ((table = tablePattern.exec(xml)) !== null) {
    const block = table[1];
    const read = (tag) => {
      const match = block.match(new RegExp("<" + tag + ">([\\s\\S]*?)<\\/" + tag + ">", "i"));
      return match ? match[1].trim() : null;
    };

    const currency = read("mts_subkursasing")?.trim().toUpperCase();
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

    rows.push({
      currency: "USD",
      rate: sell / nominal,
      publicationDate: dateMatch[1],
      nominal,
      buy,
      sell
    });
  }

  return rows.sort((a, b) => b.publicationDate.localeCompare(a.publicationDate));
}

async function probe(url, source) {
  try {
    const response = await fetch(url, {
      method: "GET",
      headers: {
        accept: "application/xml, text/xml;q=0.9, */*;q=0.8",
        "user-agent": "ElsGlobal-JISDOR-Connectivity-Probe/1.0"
      },
      redirect: "follow",
      signal: AbortSignal.timeout(12000)
    });
    const body = await response.text();
    return Response.json({
      ok: response.ok,
      upstreamStatus: response.status,
      contentType: response.headers.get("content-type"),
      bodyLength: body.length,
      bodyPreview: body.slice(0, 12000),
      source,
      diagnosticOnly: true
    }, {
      status: response.ok ? 200 : 502,
      headers: { "cache-control": "no-store" }
    });
  } catch (error) {
    return Response.json({
      ok: false,
      error: "bi_upstream_unreachable",
      detail: error?.name || "Error",
      source,
      diagnosticOnly: true
    }, { status: 502, headers: { "cache-control": "no-store" } });
  }
}

async function probeParsedRange(startDate, endDate) {
  const endpoint = new URL(BI_RANGE_URL);
  endpoint.searchParams.set("mts", "USD");
  endpoint.searchParams.set("startDate", startDate);
  endpoint.searchParams.set("endDate", endDate);

  try {
    const response = await fetch(endpoint.toString(), {
      method: "GET",
      headers: {
        accept: "application/xml, text/xml;q=0.9, */*;q=0.8",
        "user-agent": "ElsGlobal-JISDOR-Connectivity-Probe/1.0"
      },
      redirect: "follow",
      signal: AbortSignal.timeout(12000)
    });
    const xml = await response.text();
    if (!response.ok) {
      return Response.json({
        ok: false,
        error: "bi_upstream_http_error",
        upstreamStatus: response.status,
        diagnosticOnly: true
      }, { status: 502, headers: { "cache-control": "no-store" } });
    }

    const records = parseJisdorXml(xml).filter(row =>
      row.publicationDate >= startDate && row.publicationDate <= endDate
    );

    return Response.json({
      ok: records.length > 0,
      source: "Bank Indonesia JISDOR getSubKursJisdor3",
      requestedCurrency: "USD",
      requestedStartDate: startDate,
      requestedEndDate: endDate,
      records,
      recordCount: records.length,
      parserValidated: true,
      diagnosticOnly: true
    }, {
      status: records.length > 0 ? 200 : 502,
      headers: { "cache-control": "no-store" }
    });
  } catch (error) {
    return Response.json({
      ok: false,
      error: "bi_upstream_unreachable",
      detail: error?.name || "Error",
      diagnosticOnly: true
    }, { status: 502, headers: { "cache-control": "no-store" } });
  }
}

export default {
  async fetch(request) {
    const url = new URL(request.url);
    if (request.method !== "GET") {
      return Response.json({ error: "method_not_allowed" }, { status: 405 });
    }

    if (url.pathname === "/probe") {
      return probe(BI_LATEST_URL, "Bank Indonesia wsKursBI getSubKursJisdor1");
    }

    if (url.pathname === "/probe-jisdor-date") {
      const date = url.searchParams.get("tgl") || "2026-12-22";
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
        return Response.json({ error: "invalid_date_format", expected: "YYYY-MM-DD" }, { status: 400 });
      }
      const endpoint = new URL(BI_DATE_URL);
      endpoint.searchParams.set("tgl", date);
      return probe(endpoint.toString(), `Bank Indonesia wsKursBI getSubKursJisdor2 date ${date}`);
    }

    if (url.pathname === "/probe-jisdor-range" || url.pathname === "/probe-jisdor-parse") {
      const startDate = url.searchParams.get("startDate") || "2026-12-22";
      const endDate = url.searchParams.get("endDate") || "2026-12-22";
      const startDateValid = /^\d{4}-\d{2}-\d{2}$/.test(startDate);
      const endDateValid = /^\d{4}-\d{2}-\d{2}$/.test(endDate);
      if (!startDateValid || !endDateValid || startDate > endDate) {
        return Response.json({
          error: "invalid_date_range",
          expected: "YYYY-MM-DD and startDate <= endDate",
          received: { startDate, endDate, startDateValid, endDateValid, orderValid: startDate <= endDate },
          diagnosticOnly: true
        }, { status: 400 });
      }
      if (url.pathname === "/probe-jisdor-parse") {
        return probeParsedRange(startDate, endDate);
      }
      const endpoint = new URL(BI_RANGE_URL);
      endpoint.searchParams.set("mts", "USD");
      endpoint.searchParams.set("startDate", startDate);
      endpoint.searchParams.set("endDate", endDate);
      return probe(endpoint.toString(), `Bank Indonesia wsKursBI getSubKursJisdor3 USD ${startDate} to ${endDate}`);
    }

    if (url.pathname === "/probe-jisdor-all") {
      const date = url.searchParams.get("startDate") || "2026-12-22";
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
        return Response.json({ error: "invalid_date_format", expected: "YYYY-MM-DD" }, { status: 400 });
      }
      const endpoint = new URL("https://www.bi.go.id/biwebservice/wskursbi.asmx/getSubKursJisdor4");
      endpoint.searchParams.set("startDate", date);
      return probe(endpoint.toString(), `Bank Indonesia wsKursBI getSubKursJisdor4 date ${date}`);
    }

    return Response.json({ error: "not_found" }, { status: 404 });
  }
};
