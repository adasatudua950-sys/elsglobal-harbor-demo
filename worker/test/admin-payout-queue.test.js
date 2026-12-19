import test from "node:test";
import assert from "node:assert/strict";
import worker from "../src/index.js";

const token = "Q".repeat(40);
const request = (path, authorization = "Bearer " + token) => new Request(
  "https://worker.example" + path,
  { method: "GET", headers: { authorization } }
);

test("admin payout queue rejects unauthenticated requests before querying D1", async () => {
  let touched = false;
  const response = await worker.fetch(request("/v1/admin/payout-queue", "Bearer wrong"), {
    PAYOUT_ADMIN_TOKEN: token,
    DB: { prepare() { touched = true; throw new Error("must not query"); } }
  });
  assert.equal(response.status, 401);
  assert.deepEqual(await response.json(), { error: "unauthorized" });
  assert.equal(touched, false);
});

test("admin payout queue returns only verified and in-progress payout details", async () => {
  let sql = "";
  let boundLimit = null;
  const DB = {
    prepare(query) {
      sql = query;
      return {
        bind(value) { boundLimit = value; return this; },
        async all() {
          return { results: [{
            order_id: "MEC-ORDER-1",
            status: "TERVERIFIKASI",
            locked_usdt_base_units: "1250000000000000000",
            payout_recipient_address: "0x2222222222222222222222222222222222222222",
            locked_rate: "1.25",
            quote_created_at: "2026-12-11T10:00:00.000Z",
            created_at: "2026-12-11T10:00:00.000Z",
            payout_usdt_tx_hash: null
          }] };
        }
      };
    }
  };
  const response = await worker.fetch(request("/v1/admin/payout-queue?limit=10"), {
    PAYOUT_ADMIN_TOKEN: token, DB
  });
  const body = await response.json();
  assert.equal(response.status, 200);
  assert.equal(body.count, 1);
  assert.equal(body.limit, 10);
  assert.equal(body.orders[0].orderId, "MEC-ORDER-1");
  assert.equal(body.orders[0].payoutUsdtBaseUnits, "1250000000000000000");
  assert.equal(body.orders[0].payoutRecipientAddress, "0x2222222222222222222222222222222222222222");
  assert.equal(body.orders[0].payoutTxHash, null);
  assert.match(sql, /status IN \('TERVERIFIKASI', 'PAYOUT_DIPROSES'\)/);
  assert.equal(boundLimit, 10);
});

test("admin payout queue rejects unsupported query parameters", async () => {
  let touched = false;
  const response = await worker.fetch(request("/v1/admin/payout-queue?status=SELESAI"), {
    PAYOUT_ADMIN_TOKEN: token,
    DB: { prepare() { touched = true; throw new Error("must not query"); } }
  });
  assert.equal(response.status, 400);
  assert.deepEqual(await response.json(), { error: "invalid_query_parameters" });
  assert.equal(touched, false);
});

test("admin payout queue caps page size at 50", async () => {
  let touched = false;
  const response = await worker.fetch(request("/v1/admin/payout-queue?limit=100"), {
    PAYOUT_ADMIN_TOKEN: token,
    DB: { prepare() { touched = true; throw new Error("must not query"); } }
  });
  assert.equal(response.status, 400);
  assert.deepEqual(await response.json(), { error: "invalid_limit" });
  assert.equal(touched, false);
});
