import test from "node:test";
import assert from "node:assert/strict";
import { consumePublicRateLimit } from "../src/public-rate-limit.js";

function fakeDb() {
  const rows = new Map();
  return {
    rows,
    prepare(sql) {
      assert.match(sql, /INSERT INTO public_rate_limits/);
      return {
        bind(rateKey, windowStart, expiresAt) {
          return {
            async first() {
              const prior = rows.get(rateKey);
              const count = prior && prior.windowStart === windowStart ? prior.count + 1 : 1;
              rows.set(rateKey, { windowStart, expiresAt, count });
              return { request_count: count };
            }
          };
        }
      };
    }
  };
}

function request(ip = "203.0.113.10") {
  return new Request("https://worker.example/v1/public/orders", {
    headers: { "cf-connecting-ip": ip }
  });
}

test("public rate limiter enforces separate fixed-window limits per gateway route and client", async () => {
  const db = fakeDb();
  for (let i = 0; i < 10; i++) {
    const result = await consumePublicRateLimit(db, request(), "create_sell", "R".repeat(32), 120_000);
    assert.equal(result.allowed, true);
  }
  const blocked = await consumePublicRateLimit(db, request(), "create_sell", "R".repeat(32), 120_000);
  assert.equal(blocked.allowed, false);
  assert.equal(blocked.limit, 10);
  assert.equal(blocked.retryAfter, 60);

  const otherRoute = await consumePublicRateLimit(db, request(), "verify_sell", "R".repeat(32), 120_000);
  assert.equal(otherRoute.allowed, true);
  assert.equal(otherRoute.limit, 6);

  const otherClient = await consumePublicRateLimit(db, request("203.0.113.11"), "create_sell", "R".repeat(32), 120_000);
  assert.equal(otherClient.allowed, true);
});

test("public rate limiter resets at the next UTC-aligned minute window", async () => {
  const db = fakeDb();
  for (let i = 0; i < 10; i++) await consumePublicRateLimit(db, request(), "create_buy", "R".repeat(32), 120_000);
  assert.equal((await consumePublicRateLimit(db, request(), "create_buy", "R".repeat(32), 120_000)).allowed, false);
  const nextWindow = await consumePublicRateLimit(db, request(), "create_buy", "R".repeat(32), 180_000);
  assert.equal(nextWindow.allowed, true);
  assert.equal(nextWindow.remaining, 9);
});

test("public rate limiter rejects missing or invalid Cloudflare client IP", async () => {
  const db = fakeDb();
  await assert.rejects(
    consumePublicRateLimit(db, new Request("https://worker.example"), "buy_status", "R".repeat(32), 120_000),
    /PUBLIC_RATE_LIMIT_CLIENT_IP_UNAVAILABLE/
  );
  await assert.rejects(
    consumePublicRateLimit(db, request("999.1.1.1"), "buy_status", "R".repeat(32), 120_000),
    /PUBLIC_RATE_LIMIT_CLIENT_IP_UNAVAILABLE/
  );
});

test("public rate limiter fails closed when the D1 schema is unavailable", async () => {
  await assert.rejects(
    consumePublicRateLimit({ prepare() { throw new Error("missing table"); } }, request(), "verify_buy", "R".repeat(32), 120_000),
    /missing table/
  );
});

test("public rate limiter requires a strong secret for keyed client pseudonyms", async () => {
  await assert.rejects(
    consumePublicRateLimit(fakeDb(), request(), "create_sell", "short", 120_000),
    /PUBLIC_RATE_LIMIT_HASH_SECRET_UNAVAILABLE/
  );
});

test("public rate limiter uses a keyed digest so raw IPs and unkeyed hashes are not stored", async () => {
  const db = fakeDb();
  await consumePublicRateLimit(db, request(), "create_sell", "R".repeat(32), 120_000);
  const storedKey = [...db.rows.keys()][0];
  assert.equal(storedKey.length, 64);
  assert.notEqual(storedKey, "203.0.113.10");
  const otherSecret = fakeDb();
  await consumePublicRateLimit(otherSecret, request(), "create_sell", "S".repeat(32), 120_000);
  assert.notEqual([...otherSecret.rows.keys()][0], storedKey);
});
