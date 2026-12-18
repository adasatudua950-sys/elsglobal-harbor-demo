const LIMITS = Object.freeze({
  create_sell: 10,
  create_buy: 10,
  verify_sell: 6,
  verify_buy: 6,
  buy_status: 30,
  sell_status: 30
});

function validCloudflareIp(value) {
  if (typeof value !== "string" || value.length > 64) return false;
  const ip = value.trim();
  if (/^(?:\d{1,3}\.){3}\d{1,3}$/.test(ip)) {
    return ip.split(".").every(part => Number(part) >= 0 && Number(part) <= 255);
  }
  return ip.includes(":") && /^[0-9a-fA-F:.]{3,64}$/.test(ip);
}

async function digestRateKey(route, ip, secret) {
  if (typeof secret !== "string" || secret.length < 32) {
    throw new Error("PUBLIC_RATE_LIMIT_HASH_SECRET_UNAVAILABLE");
  }
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const bytes = new TextEncoder().encode("elsglobal-public-rate-v1|" + route + "|" + ip);
  const digest = await crypto.subtle.sign("HMAC", key, bytes);
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, "0")).join("");
}

export async function consumePublicRateLimit(db, request, route, hashSecret, nowMs = Date.now()) {
  const limit = LIMITS[route];
  if (!limit) throw new Error("PUBLIC_RATE_LIMIT_ROUTE_INVALID");
  if (!db || typeof db.prepare !== "function") throw new Error("PUBLIC_RATE_LIMIT_DB_UNAVAILABLE");
  const ip = request.headers.get("cf-connecting-ip");
  if (!validCloudflareIp(ip)) throw new Error("PUBLIC_RATE_LIMIT_CLIENT_IP_UNAVAILABLE");

  const windowSeconds = 60;
  const windowStart = Math.floor(nowMs / 1000 / windowSeconds) * windowSeconds;
  const expiresAt = windowStart + windowSeconds * 2;
  const rateKey = await digestRateKey(route, ip.trim(), hashSecret);
  const row = await db.prepare(`
    INSERT INTO public_rate_limits (rate_key, window_start, request_count, expires_at)
    VALUES (?, ?, 1, ?)
    ON CONFLICT(rate_key) DO UPDATE SET
      request_count = CASE
        WHEN public_rate_limits.window_start = excluded.window_start
          THEN public_rate_limits.request_count + 1
        ELSE 1
      END,
      window_start = excluded.window_start,
      expires_at = excluded.expires_at
    RETURNING request_count
  `).bind(rateKey, windowStart, expiresAt).first();

  if (!row || !Number.isSafeInteger(Number(row.request_count))) {
    throw new Error("PUBLIC_RATE_LIMIT_RESULT_INVALID");
  }
  const count = Number(row.request_count);
  return {
    allowed: count <= limit,
    limit,
    remaining: Math.max(0, limit - count),
    retryAfter: Math.max(1, windowStart + windowSeconds - Math.floor(nowMs / 1000))
  };
}
