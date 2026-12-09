import test from "node:test";
import assert from "node:assert/strict";
import worker from "../src/index.js";

test("health endpoint is read-only and reports D1 readiness without enabling execution", async () => {
  const db = {
    prepare(sql) {
      assert.match(sql, /sqlite_master/);
      return {
        bind(name) {
          assert.equal(name, "mec_usdt_orders");
          return this;
        },
        async first() { return { name: "mec_usdt_orders" }; }
      };
    }
  };
  const response = await worker.fetch(new Request("https://worker.example/health"), { DB: db });
  const body = await response.json();
  assert.equal(response.status, 200);
  assert.equal(body.state, "d1_ready_execution_disabled");
  assert.equal(body.database.ordersTableReady, true);
  assert.equal(body.live_verification, false);
  assert.equal(body.payout_enabled, false);
});

test("order endpoint fails closed and never creates an order", async () => {
  const response = await worker.fetch(new Request("https://worker.example/v1/orders", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ orderId: "ORD-TEST-1", amount: "1" })
  }), { DB: {} });
  const body = await response.json();
  assert.equal(response.status, 503);
  assert.equal(body.error, "execution_not_configured");
});

test("unknown routes return JSON 404", async () => {
  const response = await worker.fetch(new Request("https://worker.example/not-a-route"), {});
  assert.equal(response.status, 404);
  assert.deepEqual(await response.json(), { error: "not_found" });
});

test("preflight request returns CORS headers", async () => {
  const response = await worker.fetch(new Request("https://worker.example/v1/orders", { method: "OPTIONS" }), {});
  assert.equal(response.status, 204);
  assert.equal(response.headers.get("access-control-allow-origin"), "*");
});
