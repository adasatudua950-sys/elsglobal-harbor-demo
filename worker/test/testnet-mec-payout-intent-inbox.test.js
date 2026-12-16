import test from "node:test";
import assert from "node:assert/strict";
import worker from "../src/testnet/index.js";
import { signMecPayoutIntent } from "../src/testnet/mec-payout-auth.js";
import { ME_TESTNET_CHAIN_ID, ME_TESTNET_DENOM, ME_TESTNET_REST_URL } from "../src/testnet/me-testnet-verifier.js";

const secret = "test-only-shared-hmac-secret-value-with-more-than-32-bytes";
const sender = "me1pncwwke2r0lzavqknj7l85duv2kvxwj4e0dyjt";
const deposit = "me1tj4ycvkunqw4wvg2898nx8n6c6eem6fc036vn0";
const txHash = "A".repeat(64);
const body = {
  orderId: "ME-TEST-0001",
  sourceNetworkId: ME_TESTNET_CHAIN_ID,
  sourceTxHash: txHash,
  sourceSender: sender,
  sourceDepositAddress: deposit,
  sourceAmountBaseUnits: "1040000",
  sourceHeight: "100",
  recipient: "0x1111111111111111111111111111111111111111",
  amountBaseUnits: "1000000000000000000"
};

function fakeDb() {
  const nonces = new Set();
  const nonceTimes = new Map();
  const intents = new Map();
  const hashes = new Set();
  const orders = new Map();
  return {
    nonces, nonceTimes, intents, orders,
    prepare(sql) {
      return {
        bind(...values) {
          return {
            async run() {
              if (sql.includes("INSERT INTO me_testnet_service_nonces")) {
                const [nonce, issuedAt, consumedAt] = values;
                if (nonces.has(nonce)) return { meta: { changes: 0 } };
                nonces.add(nonce);
                nonceTimes.set(nonce, consumedAt);
                return { meta: { changes: 1 } };
              }
              if (sql.includes("DELETE FROM me_testnet_service_nonces")) {
                const [cutoff] = values;
                for (const [nonce, consumedAt] of nonceTimes) {
                  if (consumedAt < cutoff) {
                    nonceTimes.delete(nonce);
                    nonces.delete(nonce);
                  }
                }
                return { meta: { changes: 0 } };
              }
              if (sql.includes("INSERT INTO me_testnet_payout_intents")) {
                const [orderId, sourceTxHash, sourceNetworkId, sourceSender,
                  sourceDepositAddress, sourceAmountBaseUnits, recipient,
                  amountBaseUnits, createdAt, updatedAt] = values;
                if (intents.has(orderId)) return { meta: { changes: 0 } };
                if (hashes.has(sourceTxHash)) throw new Error("UNIQUE constraint failed");
                hashes.add(sourceTxHash);
                intents.set(orderId, {
                  order_id: orderId, source_tx_hash: sourceTxHash,
                  source_network_id: sourceNetworkId, source_sender: sourceSender,
                  source_deposit_address: sourceDepositAddress,
                  source_amount_base_units: sourceAmountBaseUnits,
                  recipient, amount_base_units: amountBaseUnits,
                  status: "QUEUED", created_at: createdAt, updated_at: updatedAt
                });
                return { meta: { changes: 1 } };
              }
              throw new Error("unexpected SQL run: " + sql);
            },
            async first() {
              if (sql.includes("SELECT * FROM me_testnet_orders")) {
                return orders.get(values[0]) || null;
              }
              if (sql.includes("SELECT * FROM me_testnet_payout_intents")) {
                return intents.get(values[0]) || null;
              }
              throw new Error("unexpected SQL first: " + sql);
            }
          };
        }
      };
    }
  };
}

function seedOrder(db, overrides = {}) {
  const orderId = overrides.order_id || body.orderId;
  db.orders.set(orderId, {
    order_id: orderId,
    source_network_id: body.sourceNetworkId,
    source_tx_hash: body.sourceTxHash,
    expected_sender: body.sourceSender,
    deposit_address: body.sourceDepositAddress,
    expected_mec_base_units: body.sourceAmountBaseUnits,
    source_height: body.sourceHeight,
    payout_recipient: body.recipient,
    locked_usdt_base_units: body.amountBaseUnits,
    status: "MEC_VERIFIED",
    ...overrides
  });
}

function env(db, overrides = {}) {
  const txData = {
    tx: { body: { messages: [{
      "@type": "/cosmos.bank.v1beta1.MsgSend",
      from_address: sender,
      to_address: deposit,
      amount: [{ denom: ME_TESTNET_DENOM, amount: body.sourceAmountBaseUnits }]
    }] } },
    tx_response: { txhash: txHash, height: "100", code: 0 }
  };
  const latestBlockData = { result: {
    node_info: { network: ME_TESTNET_CHAIN_ID },
    sync_info: { latest_block_height: "102" }
  } };
  return {
    DB: db,
    ME_TESTNET_PAYOUT_HMAC_SECRET: secret,
    ME_TESTNET_DEPOSIT_ADDRESS: deposit,
    TESTNET_TOKEN_DECIMALS: "18",
    TESTNET_MAX_PAYOUT_AMOUNT: "100",
    ME_TESTNET_FETCH: async (url) => ({
      ok: true, status: 200,
      json: async () => url.endsWith("/status") ? latestBlockData : txData
    }),
    ...overrides
  };
}

async function signedRequest(payload = body, {
  nonce = "a".repeat(32), signatureOverride, timestamp = String(Date.now()),
  signatureBody
} = {}) {
  const raw = JSON.stringify(payload);
  const headers = { ...(await signMecPayoutIntent({
    body: signatureBody ?? raw, secret, timestamp, nonce
  })) };
  if (signatureOverride) headers["x-els-signature"] = signatureOverride;
  return new Request("https://worker.test/internal/testnet/mec-payout-intents", {
    method: "POST", headers, body: raw
  });
}

async function signedProbeRequest({
  probeId = "f".repeat(32), nonce = "e".repeat(32), timestamp = String(Date.now())
} = {}) {
  const raw = JSON.stringify({ probeId });
  const headers = await signMecPayoutIntent({ body: raw, secret, timestamp, nonce });
  return new Request("https://worker.test/internal/testnet/hmac-probe", {
    method: "POST", headers, body: raw
  });
}

test("HMAC probe validates the shared secret and consumes a replay nonce without creating business records", async () => {
  const db = fakeDb();
  const first = await worker.fetch(await signedProbeRequest(), env(db));
  const result = await first.json();
  assert.equal(first.status, 200);
  assert.equal(result.ok, true);
  assert.equal(result.network, ME_TESTNET_CHAIN_ID);
  assert.equal(db.nonces.size, 1);
  assert.equal(db.orders.size, 0);
  assert.equal(db.intents.size, 0);

  const replay = await worker.fetch(await signedProbeRequest(), env(db));
  assert.equal(replay.status, 409);
  assert.equal((await replay.json()).error, "service_request_replay_detected");
  assert.equal(db.nonces.size, 1);
  assert.equal(db.orders.size, 0);
  assert.equal(db.intents.size, 0);
});

test("HMAC probe rejects invalid signatures and malformed probe payloads without consuming a nonce", async () => {
  const db = fakeDb();
  const invalidSignature = new Request(
    "https://worker.test/internal/testnet/hmac-probe",
    { method: "POST", headers: {
      "content-type": "application/json",
      "x-els-timestamp": String(Date.now()),
      "x-els-nonce": "d".repeat(32),
      "x-els-signature": "0".repeat(64)
    }, body: JSON.stringify({ probeId: "f".repeat(32) }) }
  );
  const unauthorized = await worker.fetch(invalidSignature, env(db));
  assert.equal(unauthorized.status, 401);
  assert.equal(db.nonces.size, 0);

  const raw = JSON.stringify({ probeId: "f".repeat(32), unexpected: true });
  const headers = await signMecPayoutIntent({ body: raw, secret, nonce: "c".repeat(32) });
  const malformed = await worker.fetch(new Request(
    "https://worker.test/internal/testnet/hmac-probe",
    { method: "POST", headers, body: raw }
  ), env(db));
  assert.equal(malformed.status, 400);
  assert.equal((await malformed.json()).error, "invalid_hmac_probe_payload");
  assert.equal(db.nonces.size, 0);
});

test("automatic payout trigger stays disabled before HMAC validation or D1 access by default", async () => {
  const db = fakeDb();
  const response = await worker.fetch(new Request(
    "https://worker.test/internal/testnet/execute-payout-intent",
    { method: "POST", body: JSON.stringify({ orderId: "ME-TN-" + "a".repeat(32) }) }
  ), env(db, {
    TESTNET_PAYOUT_ENABLED: "false",
    TESTNET_AUTO_PAYOUT_ENABLED: "false"
  }));
  assert.equal(response.status, 403);
  assert.equal((await response.json()).error, "automatic_testnet_payout_disabled");
  assert.equal(db.nonces.size, 0, "disabled trigger must not consume an HMAC nonce");
  assert.equal(db.intents.size, 0, "disabled trigger must not read or mutate payout intent records");
});

test("rejects unauthenticated service calls before touching D1", async () => {
  const db = fakeDb();
  const response = await worker.fetch(new Request(
    "https://worker.test/internal/testnet/mec-payout-intents", { method: "POST", body: JSON.stringify(body) }
  ), env(db));
  assert.equal(response.status, 401);
  assert.equal(db.intents.size, 0);
  assert.equal(db.nonces.size, 0);
});

test("independently verifies ME Testnet evidence and queues an intent without signing or broadcasting", async () => {
  const db = fakeDb();
  seedOrder(db);
  const response = await worker.fetch(await signedRequest(), env(db));
  const result = await response.json();
  assert.equal(response.status, 202);
  assert.equal(result.status, "QUEUED");
  assert.equal(result.orderId, body.orderId);
  assert.equal(result.sourceNetwork, ME_TESTNET_CHAIN_ID);
  assert.equal(db.intents.size, 1);
  assert.equal(db.nonces.size, 1);
  assert.equal("txHash" in result, false);
});

test("uses persisted gateway block evidence without a second ME RPC transaction lookup", async () => {
  const db = fakeDb();
  const evidence = {
    verified: true,
    sourceNetwork: ME_TESTNET_CHAIN_ID,
    txHash,
    height: "100",
    latestHeight: "102",
    confirmations: 3,
    sender,
    recipient: deposit,
    amountBaseUnits: body.sourceAmountBaseUnits,
    denom: ME_TESTNET_DENOM,
    verificationSource: "verified_me_testnet_block_and_results"
  };
  seedOrder(db, { source_evidence_json: JSON.stringify(evidence) });
  const response = await worker.fetch(await signedRequest(), env(db, {
    ME_TESTNET_FETCH: async () => { throw new Error("unexpected_second_rpc_lookup"); }
  }));
  const result = await response.json();
  assert.equal(response.status, 202);
  assert.equal(result.status, "QUEUED");
  assert.equal(result.orderId, body.orderId);
  assert.equal(db.intents.size, 1);
  assert.equal(db.nonces.size, 1);
});

test("rejects mismatched persisted gateway block evidence without falling back to RPC", async () => {
  const db = fakeDb();
  const evidence = {
    verified: true,
    sourceNetwork: ME_TESTNET_CHAIN_ID,
    txHash,
    height: "100",
    latestHeight: "102",
    confirmations: 3,
    sender,
    recipient: sender,
    amountBaseUnits: body.sourceAmountBaseUnits,
    denom: ME_TESTNET_DENOM
  };
  seedOrder(db, { source_evidence_json: JSON.stringify(evidence) });
  const response = await worker.fetch(await signedRequest(), env(db, {
    ME_TESTNET_FETCH: async () => { throw new Error("must_not_fallback"); }
  }));
  assert.equal(response.status, 409);
  assert.equal((await response.json()).error, "me_testnet_source_evidence_mismatch");
  assert.equal(db.intents.size, 0);
});

test("rejects replayed nonces and makes a new-nonce identical retry idempotent", async () => {
  const db = fakeDb();
  seedOrder(db);
  const first = await worker.fetch(await signedRequest(body, { nonce: "b".repeat(32) }), env(db));
  assert.equal(first.status, 202);
  const replay = await worker.fetch(await signedRequest(body, { nonce: "b".repeat(32) }), env(db));
  assert.equal(replay.status, 409);
  assert.equal((await replay.json()).error, "service_request_replay_detected");
  const retry = await worker.fetch(await signedRequest(body, { nonce: "c".repeat(32) }), env(db));
  assert.equal(retry.status, 202);
  assert.equal((await retry.json()).status, "QUEUED");
  assert.equal(db.intents.size, 1);
});

test("prunes nonce records older than 24 hours while retaining recent replay protection", async () => {
  const db = fakeDb();
  seedOrder(db);
  db.nonces.add("9".repeat(32));
  db.nonceTimes.set("9".repeat(32), new Date(Date.now() - 25 * 60 * 60 * 1000).toISOString());
  db.nonces.add("8".repeat(32));
  db.nonceTimes.set("8".repeat(32), new Date(Date.now() - 60 * 60 * 1000).toISOString());

  const response = await worker.fetch(await signedRequest(body, { nonce: "7".repeat(32) }), env(db));
  assert.equal(response.status, 202);
  assert.equal(db.nonces.has("9".repeat(32)), false, "expired nonce record is pruned");
  assert.equal(db.nonces.has("8".repeat(32)), true, "recent nonce record remains protected");
  assert.equal(db.nonces.has("7".repeat(32)), true, "current nonce is retained");
});

test("rejects changed payout payload for an already-queued order", async () => {
  const db = fakeDb();
  seedOrder(db);
  await worker.fetch(await signedRequest(body, { nonce: "d".repeat(32) }), env(db));
  const changed = { ...body, amountBaseUnits: "2000000000000000000" };
  const response = await worker.fetch(await signedRequest(changed, { nonce: "e".repeat(32) }), env(db));
  assert.equal(response.status, 409);
  assert.equal((await response.json()).error, "mec_payout_intent_does_not_match_immutable_order");
});

test("rejects a Mainnet source network, a different deposit address, and an amount above cap", async () => {
  const db = fakeDb();
  const wrongNetwork = { ...body, sourceNetworkId: "me-chain" };
  const networkResponse = await worker.fetch(await signedRequest(wrongNetwork), env(db));
  assert.equal(networkResponse.status, 400);

  const wrongDeposit = { ...body, sourceDepositAddress: sender };
  const depositResponse = await worker.fetch(await signedRequest(wrongDeposit, { nonce: "f".repeat(32) }), env(db));
  assert.equal(depositResponse.status, 400);

  const overCap = { ...body, amountBaseUnits: "100000000000000000001" };
  seedOrder(db, { locked_usdt_base_units: overCap.amountBaseUnits });
  const capResponse = await worker.fetch(await signedRequest(overCap, { nonce: "1".repeat(32) }), env(db));
  assert.equal(capResponse.status, 400);
  assert.equal(db.intents.size, 0);
});

test("rejects source transactions whose live ME evidence does not match the signed intent", async () => {
  const db = fakeDb();
  seedOrder(db);
  const badFetch = async (url) => ({
    ok: true, status: 200,
    json: async () => url.endsWith("/status")
      ? { result: { node_info: { network: ME_TESTNET_CHAIN_ID }, sync_info: { latest_block_height: "102" } } }
      : { tx: { body: { messages: [{
          "@type": "/cosmos.bank.v1beta1.MsgSend",
          from_address: sender, to_address: sender,
          amount: [{ denom: ME_TESTNET_DENOM, amount: body.sourceAmountBaseUnits }]
        }] } }, tx_response: { txhash: txHash, height: "100", code: 0 } }
  });
  const response = await worker.fetch(await signedRequest(), env(db, { ME_TESTNET_FETCH: badFetch }));
  assert.equal(response.status, 422);
  assert.equal(db.intents.size, 0);
  assert.equal(db.nonces.size, 1, "authenticated nonces are consumed before external verification to stop replay floods");
});

test("rejects a bad HMAC signature", async () => {
  const db = fakeDb();
  const request = await signedRequest(body, { nonce: "2".repeat(32), signatureOverride: "0".repeat(64) });
  const response = await worker.fetch(request, env(db));
  assert.equal(response.status, 401);
  assert.equal(db.intents.size, 0);
});

test("rejects expired and future-dated HMAC requests before consuming a nonce", async () => {
  const db = fakeDb();
  const expired = await worker.fetch(await signedRequest(body, {
    nonce: "4".repeat(32), timestamp: String(Date.now() - 300_001)
  }), env(db));
  assert.equal(expired.status, 401);
  assert.equal((await expired.json()).error, "service_auth_timestamp_expired");

  const future = await worker.fetch(await signedRequest(body, {
    nonce: "5".repeat(32), timestamp: String(Date.now() + 310_000)
  }), env(db));
  assert.equal(future.status, 401);
  assert.equal((await future.json()).error, "service_auth_timestamp_expired");
  assert.equal(db.nonces.size, 0);
});

test("rejects a body modified after its HMAC signature was generated", async () => {
  const db = fakeDb();
  const alteredSignedBody = JSON.stringify({ ...body, amountBaseUnits: "2000000000000000000" });
  const request = await signedRequest(body, {
    nonce: "6".repeat(32), signatureBody: alteredSignedBody
  });
  const response = await worker.fetch(request, env(db));
  assert.equal(response.status, 401);
  assert.equal((await response.json()).error, "service_auth_signature_invalid");
  assert.equal(db.nonces.size, 0);
  assert.equal(db.intents.size, 0);
});

test("rejects signed intents without a matching server-side verified source order", async () => {
  const db = fakeDb();
  const missing = await worker.fetch(await signedRequest(body, { nonce: "3".repeat(32) }), env(db));
  assert.equal(missing.status, 404);
  assert.equal((await missing.json()).error, "me_testnet_source_order_not_found");

  seedOrder(db, { status: "AWAITING_MEC" });
  const unverified = await worker.fetch(await signedRequest(body, { nonce: "4".repeat(32) }), env(db));
  assert.equal(unverified.status, 409);
  assert.equal((await unverified.json()).error, "mec_payout_intent_does_not_match_immutable_order");
  assert.equal(db.intents.size, 0);
});

test("rejects a signed intent when its immutable ME source order is already in REVIEW", async () => {
  const db = fakeDb();
  seedOrder(db, { status: "REVIEW" });
  const response = await worker.fetch(
    await signedRequest(body, { nonce: "6".repeat(32) }), env(db)
  );
  assert.equal(response.status, 409);
  assert.equal((await response.json()).error, "mec_payout_intent_does_not_match_immutable_order");
  assert.equal(db.intents.size, 0);
});

test("does not turn an existing REVIEW intent back into QUEUED on an identical retry", async () => {
  const db = fakeDb();
  seedOrder(db);
  const first = await worker.fetch(
    await signedRequest(body, { nonce: "7".repeat(32) }), env(db)
  );
  assert.equal(first.status, 202);
  db.intents.get(body.orderId).status = "REVIEW";
  const retry = await worker.fetch(
    await signedRequest(body, { nonce: "8".repeat(32) }), env(db)
  );
  const result = await retry.json();
  assert.equal(retry.status, 202);
  assert.equal(result.status, "REVIEW");
  assert.equal(db.intents.get(body.orderId).status, "REVIEW");
  assert.equal(db.intents.size, 1);
});

test("rejects reuse of one source transaction hash for a different order", async () => {
  const db = fakeDb();
  seedOrder(db);
  const first = await worker.fetch(
    await signedRequest(body, { nonce: "9".repeat(32) }), env(db)
  );
  assert.equal(first.status, 202);
  const secondOrderId = "ME-TEST-0002";
  seedOrder(db, { order_id: secondOrderId });
  const changed = { ...body, orderId: secondOrderId };
  const response = await worker.fetch(
    await signedRequest(changed, { nonce: "a".repeat(32) }), env(db)
  );
  assert.equal(response.status, 409);
  assert.equal((await response.json()).error, "mec_payout_intent_conflict");
  assert.equal(db.intents.size, 1);
});

test("rejects numeric JSON encodings for base-unit amounts and source height", async () => {
  const db = fakeDb();
  seedOrder(db);
  const cases = [
    { ...body, sourceAmountBaseUnits: 1040000 },
    { ...body, sourceHeight: 100 },
    { ...body, amountBaseUnits: 1000000000000000000 }
  ];
  for (let index = 0; index < cases.length; index += 1) {
    const nonce = (index + 5).toString(16).padStart(32, "0");
    const response = await worker.fetch(
      await signedRequest(cases[index], { nonce }),
      env(db)
    );
    assert.equal(response.status, 400);
    assert.equal((await response.json()).error, "invalid_mec_payout_intent");
  }
  assert.equal(db.intents.size, 0);
});
