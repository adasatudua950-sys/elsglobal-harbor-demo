import test from "node:test";
import assert from "node:assert/strict";
import worker from "../src/testnet/unified-worker.js";

async function json(response) {
  return response.json();
}

test("unified Worker keeps the public health endpoint ME Testnet-only", async () => {
  const response = await worker.fetch(
    new Request("https://test.invalid/health"),
    { TESTNET_PAYOUT_ENABLED: "false", TESTNET_AUTO_PAYOUT_ENABLED: "false" }
  );
  const body = await json(response);
  assert.equal(response.status, 200);
  assert.equal(body.network, "mechain_400-1");
  assert.equal(body.mode, "testnet-only");
  assert.equal(body.payoutBroadcastEnabled, false);
});

test("unified Worker exposes BSC payout health internally without a second Worker", async () => {
  const response = await worker.fetch(
    new Request("https://test.invalid/internal/testnet/payout-health"),
    { TESTNET_PAYOUT_ENABLED: "false", TESTNET_AUTO_PAYOUT_ENABLED: "false" }
  );
  const body = await json(response);
  assert.equal(response.status, 200);
  assert.equal(body.chainId, 97);
  assert.equal(body.mode, "queue-only");
  assert.equal(body.signingEnabled, false);
  assert.equal(body.broadcastEnabled, false);
});

test("unified Worker keeps payout execution disabled", async () => {
  const response = await worker.fetch(
    new Request("https://test.invalid/internal/testnet/execute-payout-intent", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: "{}"
    }),
    { TESTNET_PAYOUT_ENABLED: "false", TESTNET_AUTO_PAYOUT_ENABLED: "false" }
  );
  const body = await json(response);
  assert.equal(response.status, 403);
  assert.equal(body.error, "automatic_testnet_payout_disabled");
});

test("unified Worker still requires authentication for BSC admin routes", async () => {
  const response = await worker.fetch(
    new Request("https://test.invalid/admin/testnet/payout-preflight"),
    { TESTNET_PAYOUT_ENABLED: "false", TESTNET_AUTO_PAYOUT_ENABLED: "false" }
  );
  const body = await json(response);
  assert.equal(response.status, 401);
  assert.equal(body.error, "unauthorized");
});
