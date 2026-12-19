import test from "node:test";
import assert from "node:assert/strict";
import worker, { getRate } from "../src/index.js";

function fakeDb(initial = null) {
  let row = initial;
  return {
    prepare(sql) {
      return {
        bind(...values) {
          return {
            async first() { return row; },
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

test("returns the same unexpired central D1 value without provider calls", async () => {
  const db = fakeDb({ rate_idr: 18400, source: "Frankfurter", fetched_at_ms: 1000000 });
  let calls = 0;
  const result = await getRate(db, 1001000, async () => { calls++; throw new Error("should not fetch"); });
  assert.equal(result.rate, 18400);
  assert.equal(result.stale, false);
  assert.equal(calls, 0);
});

test("refreshes an expired shared value and persists the new central quote", async () => {
  const db = fakeDb({ rate_idr: 18340, source: "Old", fetched_at_ms: 1000000 });
  const result = await getRate(db, 1400000, async () => new Response(JSON.stringify({ rates: { IDR: 18400.4 } }), { status: 200 }));
  assert.equal(result.rate, 18400);
  assert.equal(result.updatedAt, 1400000);
  assert.equal(db.current().rate_idr, 18400);
});

test("returns stale shared D1 value if every provider fails", async () => {
  const db = fakeDb({ rate_idr: 18380, source: "Central previous quote", fetched_at_ms: 1000000 });
  const result = await getRate(db, 1400000, async () => { throw new Error("offline"); });
  assert.equal(result.rate, 18380);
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
