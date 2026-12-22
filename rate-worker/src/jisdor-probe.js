const BI_URL = "https://www.bi.go.id/biwebservice/wskursbi.asmx/getSubKursJisdor1?";

export default {
  async fetch(request) {
    const url = new URL(request.url);
    if (url.pathname !== "/probe") {
      return Response.json({ error: "not_found" }, { status: 404 });
    }
    if (request.method !== "GET") {
      return Response.json({ error: "method_not_allowed" }, { status: 405 });
    }

    try {
      const response = await fetch(BI_URL, {
        method: "GET",
        headers: {
          "accept": "application/xml, text/xml;q=0.9, */*;q=0.8",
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
        source: "Bank Indonesia wsKursBI getSubKursJisdor1",
        diagnosticOnly: true
      }, { status: response.ok ? 200 : 502, headers: { "cache-control": "no-store" } });
    } catch (error) {
      return Response.json({
        ok: false,
        error: "bi_upstream_unreachable",
        detail: error?.name || "Error",
        source: "Bank Indonesia wsKursBI getSubKursJisdor1",
        diagnosticOnly: true
      }, { status: 502, headers: { "cache-control": "no-store" } });
    }
  }
};
