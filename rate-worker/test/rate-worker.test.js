import test from "node:test";
import assert from "node:assert/strict";
import worker, { getRate } from "../src/index.js";

function fakeDb(initial = null) {
  let row = initial;
  return {
    prepare() {
      return {
        bind(...values) {
          return {
            async run() {
              row = { rate_idr: values[0], source: values[1], fetched_at_ms: values[2] };
              return { success: true };
            }
          };
        },
        async first() { return row; }
      };
    },
    current() { return row; }
  };
}

const indodaxTicker = (bidPrice, askPrice = "18464") => ({
  symbol: "USDTIDR",
  bidPrice: String(bidPrice),
  bidQty: "2310.25669897",
  askPrice: String(askPrice),
  askQty: "20357.26637108"
});

test("returns a fresh Indodax cache without another provider call", async () => {
  const db = fakeDb({ rate_idr: 18463, source: "Indodax", fetched_at_ms: 1000000 });
  let calls = 0;
  const result = await getRate(db, 1001000, async () => { calls++; throw new Error("should not fetch"); });
  assert.equal(result.rate, 18463);
  assert.equal(result.source, "Indodax");
  assert.equal(result.stale, false);
  assert.equal(calls, 0);
});

test("refreshes from Indodax USDTIDR best bid and persists bid rather than ask", async () => {
  const db = fakeDb({ rate_idr: 18340, source: "Binance P2P", fetched_at_ms: 1000000 });
  let requestedUrl = "";
  let requestedInit;
  const result = await getRate(db, 1400000, async (url, init) => {
    requestedUrl = url;
    requestedInit = init;
    return new Response(JSON.stringify(indodaxTicker(18463, 18464)), { status: 200 });
  });
  assert.match(requestedUrl, /api\/v2\/ticker\/bookTicker/);
  assert.match(requestedUrl, /symbol=USDTIDR/);
  assert.equal(requestedInit.method, "GET");
  assert.equal(requestedInit.headers.accept, "application/json");
  assert.equal(requestedInit.headers.origin, "https://elsglobal.my.id");
  assert.equal(requestedInit.headers.referer, "https://elsglobal.my.id/");
  assert.ok(requestedInit.headers["user-agent"].startsWith("ElsGlobalRateWorker/1.0"));
  assert.equal(result.rate, 18463);
  assert.equal(result.source, "Indodax");
  assert.equal(result.updatedAt, 1400000);
  assert.equal(result.stale, false);
  assert.equal(db.current().source, "Indodax");
  assert.equal(db.current().rate_idr, 18463);
});

test("rejects a ticker for a different market", async () => {
  const db = fakeDb();
  await assert.rejects(() => getRate(db, 1500000, async () => new Response(JSON.stringify({
    ...indodaxTicker(18463),
    symbol: "BTCIDR"
  }), { status: 200 })), /indodax_rate_unavailable/);
});

test("does not return a legacy Binance or FX cache if Indodax is unavailable", async () => {
  for (const source of ["Binance P2P", "Frankfurter"]) {
    const db = fakeDb({ rate_idr: 18420, source, fetched_at_ms: 1000000 });
    await assert.rejects(() => getRate(db, 1001000, async () => { throw new Error("offline"); }), /indodax_rate_unavailable/);
  }
});

test("returns stale cache only when the last stored quote came from Indodax", async () => {
  const db = fakeDb({ rate_idr: 18420, source: "Indodax", fetched_at_ms: 1000000 });
  const result = await getRate(db, 1400000, async () => { throw new Error("offline"); });
  assert.equal(result.rate, 18420);
  assert.equal(result.source, "Indodax");
  assert.equal(result.stale, true);
});

test("rejects requests from origins other than ElsGlobal", async () => {
  const response = await worker.fetch(new Request("https://rate.example/v1/public/usd-idr", {
    headers: { Origin: "https://example.com" }
  }), { DB: fakeDb() });
  assert.equal(response.status, 403);
});

test("allows only read-only GET/OPTIONS methods", async () => {
  const response = await worker.fetch(new Request("https://rate.example/v1/public/usd-idr", {
    method: "POST", headers: { Origin: "https://elsglobal.my.id" }
  }), { DB: fakeDb() });
  assert.equal(response.status, 405);
});
