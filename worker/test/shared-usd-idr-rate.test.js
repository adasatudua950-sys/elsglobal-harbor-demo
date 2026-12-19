import test from "node:test";
import assert from "node:assert/strict";
import { getSharedUsdIdrRate } from "../src/shared-usd-idr-rate.js";

function dbWith(row = null) {
  let current = row;
  return {
    prepare(sql) {
      if (sql.startsWith("SELECT")) {
        return { async first() { return current; } };
      }
      return {
        bind(rate, source, at) {
          return {
            async run() {
              current = { rate_idr: rate, source, fetched_at_ms: at };
            }
          };
        }
      };
    }
  };
}

test("fresh shared rate is served from D1 without upstream calls", async () => {
  let calls = 0;
  const result = await getSharedUsdIdrRate(
    dbWith({ rate_idr: 16000, source: "Frankfurter", fetched_at_ms: 900000 }),
    1000000,
    async () => { calls++; throw new Error("should not fetch"); }
  );
  assert.equal(result.rate, 16000);
  assert.equal(result.stale, false);
  assert.equal(calls, 0);
});

test("upstream quote is persisted and returned as shared canonical rate", async () => {
  const result = await getSharedUsdIdrRate(dbWith(), 1000000, async () =>
    new Response(JSON.stringify({ rates: { IDR: 16234.6 } }), { status: 200 })
  );
  assert.equal(result.rate, 16235);
  assert.equal(result.source, "Frankfurter");
  assert.equal(result.updatedAt, 1000000);
});

test("provider outage returns old shared quote marked stale", async () => {
  const result = await getSharedUsdIdrRate(
    dbWith({ rate_idr: 15900, source: "OpenER-API", fetched_at_ms: 500000 }),
    1000000,
    async () => new Response("", { status: 503 })
  );
  assert.equal(result.rate, 15900);
  assert.equal(result.stale, true);
});

test("invalid upstream rate never creates an invented quote", async () => {
  await assert.rejects(
    getSharedUsdIdrRate(dbWith(), 1000000, async () =>
      new Response(JSON.stringify({ rates: { IDR: 2 } }), { status: 200 })
    ),
    /SHARED_USD_IDR_RATE_UNAVAILABLE/
  );
});
