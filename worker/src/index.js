const json = (body, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
      "access-control-allow-origin": "*",
      "access-control-allow-methods": "GET, POST, OPTIONS",
      "access-control-allow-headers": "content-type, authorization, x-request-id"
    }
  });

export default {
  async fetch(request) {
    const url = new URL(request.url);

    if (request.method === "OPTIONS") {
      return new Response(null, {
        status: 204,
        headers: {
          "access-control-allow-origin": "*",
          "access-control-allow-methods": "GET, POST, OPTIONS",
          "access-control-allow-headers": "content-type, authorization, x-request-id",
          "access-control-max-age": "86400"
        }
      });
    }

    if (request.method === "GET" && url.pathname === "/health") {
      return json({
        service: "ElsGlobal MEC-USDT",
        state: "scaffold_only",
        live_verification: false,
        payout_enabled: false,
        note: "No live order processing or token transfer is enabled."
      });
    }

    if (request.method === "POST" && url.pathname === "/v1/orders") {
      return json({
        error: "execution_not_configured",
        message: "MEC chain verification, durable order storage, and BSC payout are not configured. No transaction was processed."
      }, 503);
    }

    return json({ error: "not_found" }, 404);
  }
};
