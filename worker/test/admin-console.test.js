import test from "node:test";
import assert from "node:assert/strict";
import worker from "../src/index.js";

const token = "S".repeat(48);
const access = { ADMIN_ACCESS_VERIFY: async () => true };

function request(path, options = {}) {
  return new Request("https://admin.example" + path, options);
}

test("admin console fails closed without a valid Cloudflare Access assertion", async () => {
  let touched = false;
  const response = await worker.fetch(request("/v1/admin/console/payout-queue"), {
    PAYOUT_ADMIN_TOKEN: token,
    DB: { prepare() { touched = true; throw new Error("must not query"); } }
  });
  assert.equal(response.status, 401);
  assert.deepEqual(await response.json(), { error: "admin_access_required" });
  assert.equal(touched, false);
});

test("admin page is served only after Access verification and never contains the payout token", async () => {
  const response = await worker.fetch(request("/admin/payouts"), {
    ...access, PAYOUT_ADMIN_TOKEN: token
  });
  const body = await response.text();
  assert.equal(response.status, 200);
  assert.match(response.headers.get("content-security-policy"), /frame-ancestors 'none'/);
  assert.match(body, /Antrean pembayaran USDT/);
  assert.match(body, /MetaMask/);
  assert.match(body, /Verifikasi ulang/);
  assert.doesNotMatch(body, new RegExp(token));
  assert.doesNotMatch(body, /PAYOUT_ADMIN_TOKEN/);
});

test("Access-protected console proxies queue reads with the server-side token", async () => {
  let authHeader = "";
  const DB = {
    prepare(sql) {
      assert.match(sql, /status IN \('TERVERIFIKASI', 'PAYOUT_DIPROSES'\)/);
      return { bind(limit) {
        assert.equal(limit, 50);
        return { async all() { return { results: [{
          order_id: "MEC-UI-1", status: "TERVERIFIKASI",
          locked_usdt_base_units: "1000000000000000000",
          payout_recipient_address: "0x2222222222222222222222222222222222222222",
          locked_rate: "1.00", quote_created_at: "2026-12-11T10:00:00.000Z",
          created_at: "2026-12-11T10:00:00.000Z", payout_usdt_tx_hash: null
        }] }; } };
      } };
    }
  };
  const response = await worker.fetch(request("/v1/admin/console/payout-queue"), {
    ...access, PAYOUT_ADMIN_TOKEN: token, DB
  });
  const body = await response.json();
  assert.equal(response.status, 200);
  assert.equal(body.orders[0].orderId, "MEC-UI-1");
});

test("console payout submission rejects cross-origin requests before forwarding", async () => {
  let touched = false;
  const response = await worker.fetch(request(
    "/v1/admin/console/orders/MEC-UI-1/confirm-payout",
    { method: "POST", headers: {
      origin: "https://attacker.example", "content-type": "application/json"
    }, body: JSON.stringify({ txHash: "0x" + "a".repeat(64) }) }
  ), {
    ...access, PAYOUT_ADMIN_TOKEN: token,
    DB: { prepare() { touched = true; throw new Error("must not query"); } }
  });
  assert.equal(response.status, 403);
  assert.deepEqual(await response.json(), { error: "request_origin_invalid" });
  assert.equal(touched, false);
});
