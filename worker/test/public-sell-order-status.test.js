import test from "node:test";
import assert from "node:assert/strict";
import worker from "../src/index.js";

const origin = "https://elsglobal.my.id";
const orderId = "MEC-123e4567-e89b-12d3-a456-426614174000";

function request(path, method = "GET") {
  return new Request("https://worker.example" + path, {
    method,
    headers: {
      origin,
      "cf-connecting-ip": "203.0.113.10"
    }
  });
}

function envFor(orderRow) {
  let statusSql = "";
  const DB = {
    prepare(sql) {
      if (sql.includes("INSERT INTO public_rate_limits")) {
        return {
          bind() {
            return { async first() { return { request_count: 1 }; } };
          }
        };
      }
      statusSql = sql;
      return {
        bind(id) {
          assert.equal(id, orderId);
          return { async first() { return orderRow; } };
        }
      };
    }
  };
  return {
    env: {
      PUBLIC_APP_ORIGINS: origin,
      PUBLIC_RATE_LIMIT_HASH_SECRET: "R".repeat(40),
      DB
    },
    getStatusSql: () => statusSql
  };
}

test("public MEC sell status is read-only and returns cumulative amounts without wallet data", async () => {
  const { env, getStatusSql } = envFor({
    order_id: orderId,
    status: "JUMLAH_KURANG",
    requested_mec_base_units: "100000000",
    expected_total_mec_base_units: "104000000",
    total_mec_base_units: "50000000"
  });
  const response = await worker.fetch(request("/v1/public/orders/" + orderId + "/status"), env);
  const body = await response.json();
  assert.equal(response.status, 200);
  assert.equal(body.orderId, orderId);
  assert.equal(body.status, "JUMLAH_KURANG");
  assert.equal(body.requestedMecBaseUnits, "100000000");
  assert.equal(body.expectedTotalMecBaseUnits, "104000000");
  assert.equal(body.receivedMecBaseUnits, "50000000");
  assert.equal(body.remainingMecBaseUnits, "54000000");
  assert.equal(body.payoutEnabled, false);
  assert.match(response.headers.get("access-control-allow-methods"), /GET/);
  assert.match(getStatusSql(), /LEFT JOIN mec_usdt_receipt_totals/);
  assert.doesNotMatch(getStatusSql(), /payout_recipient_address|expected_me_sender_address|idempotency_key/);
  assert.equal(JSON.stringify(body).includes("Address"), false);
});

test("public MEC sell status reports missing order without exposing database details", async () => {
  const { env } = envFor(null);
  const response = await worker.fetch(request("/v1/public/orders/" + orderId + "/status"), env);
  assert.equal(response.status, 404);
  assert.deepEqual(await response.json(), { error: "order_not_found" });
});

test("public MEC sell status rejects unapproved origins before touching D1", async () => {
  let touched = false;
  const response = await worker.fetch(new Request("https://worker.example/v1/public/orders/" + orderId + "/status", {
    headers: { origin: "https://attacker.example", "cf-connecting-ip": "203.0.113.10" }
  }), {
    PUBLIC_APP_ORIGINS: origin,
    DB: { prepare() { touched = true; throw new Error("must not query"); } }
  });
  assert.equal(response.status, 403);
  assert.equal(touched, false);
});

test("public MEC sell status supports GET preflight and rejects mutation methods", async () => {
  const { env } = envFor(null);
  const preflight = await worker.fetch(request("/v1/public/orders/" + orderId + "/status", "OPTIONS"), env);
  assert.equal(preflight.status, 204);
  assert.match(preflight.headers.get("access-control-allow-methods"), /GET/);
  const post = await worker.fetch(request("/v1/public/orders/" + orderId + "/status", "POST"), env);
  assert.equal(post.status, 405);
  assert.deepEqual(await post.json(), { error: "method_not_allowed" });
});
