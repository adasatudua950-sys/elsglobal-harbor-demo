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

const binancePayload = prices => ({
  success: true,
  code: "000000",
  data: { items: prices.map(price => ({ price: String(price) })) }
});

test("returns a fresh Binance P2P cache without another provider call", async () => {
  const db = fakeDb({ rate_idr: 18450, source: "Binance P2P", fetched_at_ms: 1000000 });
  let calls = 0;
  const result = await getRate(db, 1001000, async () => { calls++; throw new Error("should not fetch"); });
  assert.equal(result.rate, 18450);
  assert.equal(result.source, "Binance P2P");
  assert.equal(result.stale, false);
  assert.equal(calls, 0);
});

test("refreshes the quote from Binance P2P and persists the median sell-USDT price", async () => {
  const db = fakeDb({ rate_idr: 18340, source: "Frankfurter", fetched_at_ms: 1000000 });
  let requestedUrl = "";
  const result = await getRate(db, 1400000, async url => {
    requestedUrl = url;
    return new Response(JSON.stringify(binancePayload([18440, 18460, 18450, 18470, 18430])), { status: 200 });
  });
  assert.match(requestedUrl, /fiat=IDR/);
  assert.match(requestedUrl, /asset=USDT/);
  assert.match(requestedUrl, /tradeType=SELL/);
  assert.equal(result.rate, 18450);
  assert.equal(result.source, "Binance P2P");
  assert.equal(result.updatedAt, 1400000);
  assert.equal(result.stale, false);
  assert.equal(db.current().source, "Binance P2P");
});

test("parses Binance live response shape with data.items and direct price fields", async () => {
  const db = fakeDb();
  const result = await getRate(db, 1500000, async () => new Response(JSON.stringify({
    success: true,
    code: "000000",
    data: { items: [
      { price: "18450" }, { price: "18460" }, { price: "18470" },
      { price: "18480" }, { price: "18490" }
    ] }
  }), { status: 200 }));
  assert.equal(result.rate, 18470);
  assert.equal(result.source, "Binance P2P");
  assert.equal(db.current().rate_idr, 18470);
});

test("does not return legacy Frankfurter cache if Binance is unavailable", async () => {
  const db = fakeDb({ rate_idr: 18420, source: "Frankfurter", fetched_at_ms: 1000000 });
  await assert.rejects(() => getRate(db, 1001000, async () => { throw new Error("offline"); }), /binance_p2p_rate_unavailable/);
});

test("returns stale cache only when the last stored quote came from Binance P2P", async () => {
  const db = fakeDb({ rate_idr: 18420, source: "Binance P2P", fetched_at_ms: 1000000 });
  const result = await getRate(db, 1400000, async () => { throw new Error("offline"); });
  assert.equal(result.rate, 18420);
  assert.equal(result.source, "Binance P2P");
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
