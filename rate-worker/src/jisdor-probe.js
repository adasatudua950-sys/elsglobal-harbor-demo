const BI_LATEST_URL = "https://www.bi.go.id/biwebservice/wskursbi.asmx/getSubKursJisdor1?";
const BI_DATE_URL = "https://www.bi.go.id/biwebservice/wskursbi.asmx/getSubKursJisdor2";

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
      if (!/^\\d{4}-\\d{2}-\\d{2}$/.test(date)) {
        return Response.json({ error: "invalid_date_format", expected: "YYYY-MM-DD" }, { status: 400 });
      }
      const endpoint = new URL(BI_DATE_URL);
      endpoint.searchParams.set("tgl", date);
      return probe(endpoint.toString(), `Bank Indonesia wsKursBI getSubKursJisdor2 date ${date}`);
    }

    return Response.json({ error: "not_found" }, { status: 404 });
  }
};
