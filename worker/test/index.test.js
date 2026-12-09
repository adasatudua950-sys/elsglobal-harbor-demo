import test from "node:test";
import assert from "node:assert/strict";
import worker from "../src/index.js";

function request(path, method = "GET") {
  return new Request(`https://worker.example${path}`, { method });
}

test("health reports dedicated D1 table readiness without enabling execution", async () => {
  const DB = {
    prepare(sql) {
      assert.match(sql, /sqlite_master/);
      return { bind(name) {
        assert.equal(name, "mec_usdt_orders");
        return { async first() { return { name: "mec_usdt_orders" }; } };
      } };
    }
  };
  const response = await worker.fetch(request("/health"), { DB });
  const body = await response.json();
  assert.equal(response.status, 200);
  assert.equal(body.database.configured, true);
  assert.equal(body.database.ordersTableReady, true);
  assert.equal(body.payout_enabled, false);
  assert.equal(body.live_verification, false);
});

test("health fails closed when D1 is unavailable", async () => {
  const response = await worker.fetch(request("/health"), {});
  const body = await response.json();
  assert.equal(body.database.configured, false);
  assert.equal(body.database.ordersTableReady, false);
  assert.equal(body.payout_enabled, false);
});

test("MEC verification endpoint requires a configured bearer token before touching D1", async () => {
  let touched = false;
  const DB = { prepare() { touched = true; throw new Error("must not be called"); } };
  const response = await worker.fetch(
    new Request("https://worker.example/v1/orders/ORD-123/verify-mec", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ txHash: "A".repeat(64) })
    }),
    { DB }
  );
  const body = await response.json();
  assert.equal(response.status, 401);
  assert.equal(body.error, "unauthorized");
  assert.equal(touched, false);
});

test("public order creation remains disabled and does not write to D1", async () => {
  let touched = false;
  const DB = { prepare() { touched = true; throw new Error("must not be called"); } };
  const response = await worker.fetch(request("/v1/orders", "POST"), { DB });
  const body = await response.json();
  assert.equal(response.status, 503);
  assert.equal(body.error, "execution_not_configured");
  assert.equal(touched, false);
});
