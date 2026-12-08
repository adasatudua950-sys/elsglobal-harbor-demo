const DEFAULT_ALLOWED_ORIGIN = "https://elsglobal.my.id";

function corsHeaders(origin, allowedOrigin) {
  const headers = {
    "Access-Control-Allow-Methods": "GET, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, Idempotency-Key",
    "Access-Control-Max-Age": "86400",
    "Vary": "Origin"
  };

  if (!origin || origin === allowedOrigin) {
    headers["Access-Control-Allow-Origin"] = allowedOrigin;
  }

  return headers;
}

function json(data, status, origin, allowedOrigin) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      ...corsHeaders(origin, allowedOrigin),
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff"
    }
  });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const origin = request.headers.get("Origin") || "";
    const allowedOrigin = env.ALLOWED_ORIGIN || DEFAULT_ALLOWED_ORIGIN;

    if (origin && origin !== allowedOrigin) {
      return new Response(null, { status: 403 });
    }

    if (request.method === "OPTIONS") {
      return new Response(null, {
        status: 204,
        headers: corsHeaders(origin, allowedOrigin)
      });
    }

    if (request.method !== "GET") {
      return json({ ok: false, error: "METHOD_NOT_ALLOWED" }, 405, origin, allowedOrigin);
    }

    if (url.pathname === "/health") {
      return json({
        ok: true,
        service: "elsglobal-mec-usdt-backend",
        mode: "foundation-only",
        deposits: "disabled",
        payouts: "disabled",
        databaseBound: Boolean(env.DB)
      }, 200, origin, allowedOrigin);
    }

    return json({ ok: false, error: "NOT_FOUND" }, 404, origin, allowedOrigin);
  }
};
