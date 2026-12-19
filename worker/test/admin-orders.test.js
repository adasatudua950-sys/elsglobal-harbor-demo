import test from "node:test";
import assert from "node:assert/strict";
import worker from "../src/index.js";

const token = "S".repeat(40);
const request = (path, authorization = "Bearer " + token) => new Request(
  "https://worker.example" + path,
  { method: "GET", headers: { authorization } }
);

test("admin orders rejects unauthenticated requests before querying D1", async () => {
  let touched = false;
  const response = await worker.fetch(request("/v1/admin/orders", "Bearer wrong"), {
    SHEETS_PAYOUT_ADMIN_TOKEN: token,
    DB: { prepare() { touched = true; throw new Error("must not query"); } }
  });
  assert.equal(response.status, 401);
  assert.deepEqual(await response.json(), { error: "unauthorized" });
  assert.equal(touched, false);
});

test("admin orders returns safe order and cumulative receipt fields", async () => {
  let sql = "";
  let bindings = [];
  const DB = {
    prepare(query) {
      sql = query;
      return {
        bind(...values) { bindings = values; return this; },
        async all() {
          return { results: [{
            order_id: "MEC-ORDER-1",
            status: "TERVERIFIKASI",
            requested_mec_base_units: "1000000",
            fee_mec_base_units: "10000",
            expected_total_mec_base_units: "1010000",
            total_mec_base_units: "1010000",
            locked_usdt_base_units: "1250000000000000000",
            locked_rate: "1.25",
            quote_created_at: "2026-12-11T10:00:00.000Z",
            created_at: "2026-12-11T10:00:00.000Z",
            updated_at: "2026-12-11T10:01:00.000Z",
            payout_recipient_address: "0x2222222222222222222222222222222222222222",
            expected_me_sender_address: "me1sender",
            payout_usdt_tx_hash: null,
            payout_usdt_base_units: null,
            payout_submitted_at: null,
            payout_confirmed_at: null
          }] };
        }
      };
    }
  };
  const response = await worker.fetch(request("/v1/admin/orders?limit=20&offset=0"), {
    SHEETS_PAYOUT_ADMIN_TOKEN: token, DB
  });
  const body = await response.json();
  assert.equal(response.status, 200);
  assert.equal(body.count, 1);
  assert.equal(body.orders[0].orderId, "MEC-ORDER-1");
  assert.equal(body.orders[0].actualMecBaseUnits, "1010000");
  assert.equal(body.orders[0].lockedUsdtBaseUnits, "1250000000000000000");
  assert.equal(body.orders[0].payoutTxHash, null);
  assert.match(sql, /LEFT JOIN mec_usdt_receipt_totals/);
  assert.deepEqual(bindings, [20, 0]);
  assert.equal(JSON.stringify(body).includes("idempotency_key"), false);
});

test("admin orders rejects invalid pagination and unsupported filters", async () => {
  let touched = false;
  const env = {
    SHEETS_PAYOUT_ADMIN_TOKEN: token,
    DB: { prepare() { touched = true; throw new Error("must not query"); } }
  };
  const badLimit = await worker.fetch(request("/v1/admin/orders?limit=101"), env);
  assert.equal(badLimit.status, 400);
  assert.deepEqual(await badLimit.json(), { error: "invalid_pagination" });
  const badFilter = await worker.fetch(request("/v1/admin/orders?status=SELESAI"), env);
  assert.equal(badFilter.status, 400);
  assert.deepEqual(await badFilter.json(), { error: "invalid_query_parameters" });
  assert.equal(touched, false);
});
