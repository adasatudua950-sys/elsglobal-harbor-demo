import test from "node:test";
import assert from "node:assert/strict";
import worker from "../src/testnet/index.js";

const requestId = "auth-test-request-0001";

test("payout creation requires the dedicated Testnet admin bearer token", async () => {
  const response = await worker.fetch(new Request("https://worker.example/admin/testnet/payout", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ requestId, recipient: "0x1111111111111111111111111111111111111111", amount: "1" })
  }), {});
  assert.equal(response.status, 401);
  assert.deepEqual(await response.json(), { error: "unauthorized" });
});

test("payout status lookup also requires the dedicated Testnet admin bearer token", async () => {
  const response = await worker.fetch(new Request(
    "https://worker.example/admin/testnet/payout/" + requestId
  ), {});
  assert.equal(response.status, 401);
  assert.deepEqual(await response.json(), { error: "unauthorized" });
});

test("unrelated paths are not exposed by the payout Worker", async () => {
  const response = await worker.fetch(new Request("https://worker.example/"), {});
  assert.equal(response.status, 404);
  assert.deepEqual(await response.json(), { error: "not_found" });
});

test("authenticated requests fail closed when isolated D1 is not configured", async () => {
  const token = "test-admin-token-".padEnd(40, "x");
  const response = await worker.fetch(new Request(
    "https://worker.example/admin/testnet/payout/" + requestId,
    { headers: { authorization: "Bearer " + token } }
  ), { TESTNET_ADMIN_TOKEN: token });
  assert.equal(response.status, 503);
  assert.deepEqual(await response.json(), { error: "testnet_database_not_configured" });
});
