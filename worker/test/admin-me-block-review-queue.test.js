import test from "node:test";
import assert from "node:assert/strict";
import worker from "../src/index.js";

const token = "M".repeat(40);
const request = (path, authorization = "Bearer " + token) => new Request(
  "https://worker.example" + path,
  { method: "GET", headers: { authorization } }
);

test("ME review queue rejects unauthenticated requests before querying D1", async () => {
  let touched = false;
  const response = await worker.fetch(request("/v1/admin/me-block-review-queue", "Bearer wrong"), {
    ME_BLOCK_SCAN_ADMIN_TOKEN: token,
    DB: { prepare() { touched = true; throw new Error("must not query"); } }
  });
  assert.equal(response.status, 401);
  assert.deepEqual(await response.json(), { error: "unauthorized" });
  assert.equal(touched, false);
});

test("ME review queue returns only safe review evidence with pending status by default", async () => {
  let sql = "";
  let bindings = [];
  const DB = {
    prepare(query) {
      sql = query;
      return {
        bind(...values) { bindings = values; return this; },
        async all() {
          return { results: [{
            tx_hash: "A".repeat(64),
            chain_id: "me-chain",
            block_height: "12345",
            tx_index: 2,
            sender: "me1sender",
            recipient: "me1recipient",
            amount_mec_base_units: "104000000",
            denom: "umec",
            review_reason: "NO_MATCHING_ORDER",
            status: "PENDING",
            resolution_note: null,
            first_seen_at: "2026-12-19T00:00:00.000Z",
            resolved_at: null
          }] };
        }
      };
    }
  };
  const response = await worker.fetch(request("/v1/admin/me-block-review-queue?limit=20&offset=0"), {
    ME_BLOCK_SCAN_ADMIN_TOKEN: token, DB
  });
  const body = await response.json();
  assert.equal(response.status, 200);
  assert.equal(body.count, 1);
  assert.equal(body.status, "PENDING");
  assert.equal(body.items[0].txHash, "A".repeat(64));
  assert.equal(body.items[0].amountMecBaseUnits, "104000000");
  assert.equal(body.items[0].reviewReason, "NO_MATCHING_ORDER");
  assert.match(sql, /FROM mec_me_block_review_queue/);
  assert.match(sql, /WHERE status = \?/);
  assert.match(sql, /ORDER BY length\\(block_height\\) ASC, block_height ASC/);
  assert.deepEqual(bindings, ["PENDING", 20, 0]);
  assert.equal(JSON.stringify(body).includes("idempotency_key"), false);
  assert.equal(JSON.stringify(body).includes("private_key"), false);
});

test("ME review queue supports ALL without interpolating user-supplied SQL", async () => {
  let sql = "";
  let bindings = [];
  const DB = {
    prepare(query) {
      sql = query;
      return { bind(...values) { bindings = values; return this; }, async all() { return { results: [] }; } };
    }
  };
  const response = await worker.fetch(request("/v1/admin/me-block-review-queue?status=ALL"), {
    ME_BLOCK_SCAN_ADMIN_TOKEN: token, DB
  });
  const body = await response.json();
  assert.equal(response.status, 200);
  assert.equal(body.status, "ALL");
  assert.equal(body.count, 0);
  assert.doesNotMatch(sql, /WHERE status =/);
  assert.deepEqual(bindings, [50, 0]);
});

test("ME review queue rejects invalid status, pagination, and unsupported filters before D1", async () => {
  let touched = false;
  const env = {
    ME_BLOCK_SCAN_ADMIN_TOKEN: token,
    DB: { prepare() { touched = true; throw new Error("must not query"); } }
  };
  const badStatus = await worker.fetch(request("/v1/admin/me-block-review-queue?status=EXECUTE"), env);
  assert.equal(badStatus.status, 400);
  assert.deepEqual(await badStatus.json(), { error: "invalid_status" });
  const badLimit = await worker.fetch(request("/v1/admin/me-block-review-queue?limit=101"), env);
  assert.equal(badLimit.status, 400);
  assert.deepEqual(await badLimit.json(), { error: "invalid_pagination" });
  const badFilter = await worker.fetch(request("/v1/admin/me-block-review-queue?status=PENDING&sort=tx_hash"), env);
  assert.equal(badFilter.status, 400);
  assert.deepEqual(await badFilter.json(), { error: "invalid_query_parameters" });
  assert.equal(touched, false);
});
