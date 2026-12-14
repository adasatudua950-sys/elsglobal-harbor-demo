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

test("read-only status lookup works for an unsigned request without a signer", async () => {
  const token = "test-admin-token-".padEnd(40, "x");
  const row = { request_id: requestId, recipient: "0x1111111111111111111111111111111111111111",
    amount_base_units: "1000000000000000000", status: "PREPARING", tx_hash: null,
    raw_signed_tx: null, error_code: null, created_at: new Date().toISOString() };
  const env = {
    DB: { prepare() { return { bind() { return this; }, async first() { return row; } }; } },
    TESTNET_RPC_URL: "https://example.invalid",
    TESTNET_CHAIN_ID: "97",
    TESTNET_TOKEN_ADDRESS: "0x337610d27c682E347C9cD60BD4b3b107C9d34dDd",
    TESTNET_TOKEN_DECIMALS: "18",
    TESTNET_MAX_PAYOUT_AMOUNT: "100",
    TESTNET_ADMIN_TOKEN: token
  };
  const response = await worker.fetch(new Request(
    "https://worker.example/admin/testnet/payout/" + requestId,
    { headers: { authorization: "Bearer " + token } }
  ), env);
  assert.equal(response.status, 202);
  assert.deepEqual(await response.json(), { requestId, status: "PREPARING" });
});

test("signed request status remains visible but is not inspected without a signer", async () => {
  const token = "test-admin-token-".padEnd(40, "x");
  const row = { request_id: requestId, recipient: "0x1111111111111111111111111111111111111111",
    amount_base_units: "1000000000000000000", status: "SUBMITTED", tx_hash: "0x" + "1".repeat(64),
    raw_signed_tx: "0x1234", error_code: null, created_at: new Date().toISOString() };
  const env = {
    DB: { prepare() { return { bind() { return this; }, async first() { return row; } }; } },
    TESTNET_RPC_URL: "https://example.invalid",
    TESTNET_CHAIN_ID: "97",
    TESTNET_TOKEN_ADDRESS: "0x337610d27c682E347C9cD60BD4b3b107C9d34dDd",
    TESTNET_TOKEN_DECIMALS: "18",
    TESTNET_MAX_PAYOUT_AMOUNT: "100",
    TESTNET_ADMIN_TOKEN: token
  };
  const response = await worker.fetch(new Request(
    "https://worker.example/admin/testnet/payout/" + requestId,
    { headers: { authorization: "Bearer " + token } }
  ), env);
  assert.equal(response.status, 202);
  const body = await response.json();
  assert.equal(body.status, "SUBMITTED");
  assert.equal(body.txHash, row.tx_hash);
  assert.match(body.note, /testnet_signer_secret_not_configured/);
});

test("payout creation is rejected before claiming a request when signer is absent", async () => {
  const token = "test-admin-token-".padEnd(40, "x");
  const env = {
    DB: { prepare() { throw new Error("database must not be queried"); } },
    TESTNET_RPC_URL: "https://example.invalid",
    TESTNET_CHAIN_ID: "97",
    TESTNET_TOKEN_ADDRESS: "0x337610d27c682E347C9cD60BD4b3b107C9d34dDd",
    TESTNET_TOKEN_DECIMALS: "18",
    TESTNET_MAX_PAYOUT_AMOUNT: "100",
    TESTNET_ADMIN_TOKEN: token,
    TESTNET_PAYOUT_ENABLED: "true"
  };
  const response = await worker.fetch(new Request(
    "https://worker.example/admin/testnet/payout",
    { method: "POST", headers: { authorization: "Bearer " + token, "content-type": "application/json" },
      body: JSON.stringify({ requestId, recipient: "0x1111111111111111111111111111111111111111", amount: "1" }) }
  ), env);
  assert.equal(response.status, 503);
  assert.deepEqual(await response.json(), { error: "testnet_signer_secret_not_configured" });
});

test("invalid private-key scalars are rejected before payout creation can claim a request", async () => {
  const token = "test-admin-token-".padEnd(40, "x");
  const env = {
    DB: { prepare() { throw new Error("database must not be queried"); } },
    TESTNET_RPC_URL: "https://example.invalid",
    TESTNET_CHAIN_ID: "97",
    TESTNET_TOKEN_ADDRESS: "0x337610d27c682E347C9cD60BD4b3b107C9d34dDd",
    TESTNET_PAYOUT_PRIVATE_KEY: "0x" + "0".repeat(64),
    TESTNET_TOKEN_DECIMALS: "18",
    TESTNET_MAX_PAYOUT_AMOUNT: "100",
    TESTNET_ADMIN_TOKEN: token,
    TESTNET_PAYOUT_ENABLED: "true"
  };
  const response = await worker.fetch(new Request(
    "https://worker.example/admin/testnet/payout",
    { method: "POST", headers: { authorization: "Bearer " + token, "content-type": "application/json" },
      body: JSON.stringify({ requestId, recipient: "0x1111111111111111111111111111111111111111", amount: "1" }) }
  ), env);
  assert.equal(response.status, 503);
  assert.deepEqual(await response.json(), { error: "testnet_signer_secret_invalid" });
});
