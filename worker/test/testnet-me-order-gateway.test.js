import test from "node:test";
import assert from "node:assert/strict";
import gateway from "../src/testnet/me-order-gateway.js";
import { ME_TESTNET_CHAIN_ID, ME_TESTNET_DENOM, ME_TESTNET_REST_URL } from "../src/testnet/me-testnet-verifier.js";

const adminToken = "test-only-me-testnet-admin-token-with-32-bytes";
const sender = "me1penezqay9fp9fl2y2we02za79jvz97lynscn6y";
const deposit = "me1tj4ycvkunqw4wvg2898nx8n6c6eem6fc036vn0";
const txHash = "C".repeat(64);
const orderInput = {
  orderId: "ME-ORDER-0001",
  idempotencyKey: "idempotency-key-000001",
  expectedSender: sender,
  payoutRecipient: "0x1111111111111111111111111111111111111111",
  expectedMecBaseUnits: "104000000",
  lockedUsdtBaseUnits: "10070000000000000000"
};

function fakeDb() {
  const orders = new Map();
  const idempotency = new Map();
  const intents = new Map();
  const cancellations = new Map();
  const state = { forceOrderReviewUpdateConflict: false, forceIntentReviewUpdateConflict: false };
  return {
    orders, intents, cancellations, state,
    prepare(sql) {
      return {
        async first() {
          if (sql.includes("FROM me_testnet_block_scan_state")) return state.cursor || null;
          throw new Error("unexpected unbound SQL first: " + sql);
        },
        bind(...values) {
          return {
            async first() {
              if (sql.includes("lower(o.expected_sender)") || sql.includes("lower(expected_sender)")) {
                return [...orders.values()].find(row => row.expected_sender.toLowerCase() === values[0].toLowerCase() &&
                  ["AWAITING_MEC", "MEC_VERIFIED", "PAYOUT_QUEUED", "REVIEW"].includes(row.status) &&
                  !cancellations.has(row.order_id)) || null;
              }
              if (sql.includes("FROM me_testnet_block_scan_state")) {
                return state.cursor || null;
              }
              if (sql.includes("FROM me_testnet_order_cancellations")) {
                return cancellations.has(values[0]) ? { cancelled_at: cancellations.get(values[0]) } : null;
              }
              if (sql.includes("WHERE idempotency_key = ? OR order_id = ?")) {
                return idempotency.get(values[0]) || orders.get(values[1]) || null;
              }
              if (sql.includes("FROM me_testnet_payout_intents WHERE order_id = ?")) {
                return intents.get(values[0]) || null;
              }
              if (sql.includes("WHERE order_id = ?")) return orders.get(values[0]) || null;
              throw new Error("unexpected SQL first: " + sql);
            },
            async run() {
              if (sql.includes("INSERT INTO me_testnet_block_scan_state")) {
                if (state.cursor) throw new Error("UNIQUE constraint failed");
                const [chainId, height, updatedAt] = values;
                state.cursor = { chain_id: chainId, last_processed_height: height, updated_at: updatedAt };
                return { meta: { changes: 1 } };
              }
              if (sql.includes("INSERT INTO me_testnet_order_cancellations")) {
                const [cancelledAt, orderId] = values;
                const row = orders.get(orderId);
                if (!row || row.status !== "AWAITING_MEC" || row.source_tx_hash ||
                    intents.has(orderId) || cancellations.has(orderId)) return { meta: { changes: 0 } };
                cancellations.set(orderId, cancelledAt);
                return { meta: { changes: 1 } };
              }
              if (sql.includes("INSERT INTO me_testnet_orders")) {
                const [orderId, key, network, expectedSender, depositAddress,
                  expectedMec, recipient, usdt, createdAt, updatedAt] = values;
                if (idempotency.has(key) || orders.has(orderId)) return { meta: { changes: 0 } };
                const row = {
                  order_id: orderId, idempotency_key: key, source_network_id: network,
                  expected_sender: expectedSender, deposit_address: depositAddress,
                  expected_mec_base_units: expectedMec, payout_recipient: recipient,
                  locked_usdt_base_units: usdt, status: "AWAITING_MEC",
                  source_tx_hash: null, verified_mec_base_units: null, source_height: null,
                  source_evidence_json: null, payout_intent_status: null,
                  created_at: createdAt, updated_at: updatedAt
                };
                orders.set(orderId, row);
                idempotency.set(key, row);
                return { meta: { changes: 1 } };
              }
              if (sql.includes("UPDATE me_testnet_orders SET status = 'MEC_VERIFIED'")) {
                const [hash, amount, height, evidence, updatedAt, orderId, sameHash] = values;
                const row = orders.get(orderId);
                if (!row || cancellations.has(orderId) || !["AWAITING_MEC", "MEC_VERIFIED"].includes(row.status) ||
                    (row.source_tx_hash && row.source_tx_hash !== sameHash)) return { meta: { changes: 0 } };
                Object.assign(row, {
                  status: "MEC_VERIFIED", source_tx_hash: hash,
                  verified_mec_base_units: amount, source_height: height,
                  source_evidence_json: evidence, updated_at: updatedAt
                });
                return { meta: { changes: 1 } };
              }
              if (sql.includes("UPDATE me_testnet_orders SET status = 'REVIEW'")) {
                const [updatedAt, orderId, hash] = values;
                if (state.forceOrderReviewUpdateConflict) return { meta: { changes: 0 } };
                const row = orders.get(orderId);
                if (!row || row.source_tx_hash !== hash ||
                    !["MEC_VERIFIED", "PAYOUT_QUEUED", "REVIEW"].includes(row.status)) {
                  return { meta: { changes: 0 } };
                }
                Object.assign(row, { status: "REVIEW", payout_intent_status: "REVIEW", updated_at: updatedAt });
                return { meta: { changes: 1 } };
              }
              if (sql.includes("UPDATE me_testnet_orders SET status = 'PAYOUT_QUEUED'")) {
                const [updatedAt, orderId, hash] = values;
                const row = orders.get(orderId);
                if (!row || row.source_tx_hash !== hash || row.status !== "MEC_VERIFIED") {
                  return { meta: { changes: 0 } };
                }
                Object.assign(row, { status: "PAYOUT_QUEUED", payout_intent_status: "QUEUED", updated_at: updatedAt });
                return { meta: { changes: 1 } };
              }
              if (sql.includes("UPDATE me_testnet_payout_intents SET status = 'REVIEW'")) {
                const [updatedAt, orderId, hash] = values;
                if (state.forceIntentReviewUpdateConflict) return { meta: { changes: 0 } };
                const row = intents.get(orderId);
                if (!row || row.source_tx_hash !== hash || row.status !== "QUEUED") {
                  return { meta: { changes: 0 } };
                }
                Object.assign(row, { status: "REVIEW", updated_at: updatedAt });
                return { meta: { changes: 1 } };
              }
              throw new Error("unexpected SQL run: " + sql);
            }
          };
        }
      };
    }
  };
}

function env(db, overrides = {}) {
  const txData = {
    tx: { body: { messages: [{
      "@type": "/cosmos.bank.v1beta1.MsgSend",
      from_address: sender, to_address: deposit,
      amount: [{ denom: ME_TESTNET_DENOM, amount: orderInput.expectedMecBaseUnits }]
    }] } },
    tx_response: { txhash: txHash, height: "100", code: 0 }
  };
  const latestBlockData = { result: {
    node_info: { network: ME_TESTNET_CHAIN_ID },
    sync_info: { latest_block_height: "102" }
  } };
  return {
    DB: db,
    ME_TESTNET_ADMIN_TOKEN: adminToken,
    ME_TESTNET_DEPOSIT_ADDRESS: deposit,
    ME_TESTNET_MIN_CONFIRMATIONS: "3",
    ME_TESTNET_FETCH: async (url) => ({
      ok: true, status: 200,
      json: async () => url.endsWith("/status") ? latestBlockData : txData
    }),
    ...overrides
  };
}

function request(path, payload, token = adminToken) {
  return new Request("https://gateway.test" + path, {
    method: "POST",
    headers: token ? { authorization: "Bearer " + token, "content-type": "application/json" } : { "content-type": "application/json" },
    body: JSON.stringify(payload)
  });
}

test("creates an isolated ME Testnet order and returns its dedicated deposit address", async () => {
  const db = fakeDb();
  const response = await gateway.fetch(request("/admin/me-testnet/orders", orderInput), env(db));
  const result = await response.json();
  assert.equal(response.status, 201);
  assert.equal(result.status, "AWAITING_MEC");
  assert.equal(result.sourceNetwork, ME_TESTNET_CHAIN_ID);
  assert.equal(result.depositAddress, deposit);
  assert.equal(result.denom, "umec");
  assert.equal(db.orders.size, 1);
});


test("admin can cancel only an unpaid AWAITING_MEC order and reuse its sender without deleting history", async () => {
  const db = fakeDb();
  const runtime = env(db);
  const created = await gateway.fetch(request("/admin/me-testnet/orders", orderInput), runtime);
  assert.equal(created.status, 201);

  const cancelled = await gateway.fetch(
    request("/admin/me-testnet/orders/ME-ORDER-0001/cancel", {}), runtime
  );
  const result = await cancelled.json();
  assert.equal(cancelled.status, 200);
  assert.equal(result.status, "CANCELLED");
  assert.equal(db.orders.size, 1, "original order record must be retained");
  assert.equal(db.cancellations.has(orderInput.orderId), true);

  const retry = await gateway.fetch(
    request("/admin/me-testnet/orders/ME-ORDER-0001/cancel", {}), runtime
  );
  assert.equal(retry.status, 200);
  assert.equal((await retry.json()).status, "CANCELLED");

  const replacement = {
    ...orderInput,
    orderId: "ME-ORDER-0002",
    idempotencyKey: "idempotency-key-000002"
  };
  const next = await gateway.fetch(request("/admin/me-testnet/orders", replacement), runtime);
  assert.equal(next.status, 201);
  assert.equal(db.orders.size, 2);
});

test("admin cancellation refuses an order once it has a source transaction", async () => {
  const db = fakeDb();
  const runtime = env(db);
  await gateway.fetch(request("/admin/me-testnet/orders", orderInput), runtime);
  Object.assign(db.orders.get(orderInput.orderId), {
    status: "MEC_VERIFIED", source_tx_hash: txHash
  });
  const response = await gateway.fetch(
    request("/admin/me-testnet/orders/ME-ORDER-0001/cancel", {}), runtime
  );
  assert.equal(response.status, 409);
  assert.equal((await response.json()).error, "order_not_cancellable");
  assert.equal(db.cancellations.size, 0);
});

test("admin cancellation requires authentication", async () => {
  const db = fakeDb();
  const response = await gateway.fetch(
    request("/admin/me-testnet/orders/ME-ORDER-0001/cancel", {}, null), env(db)
  );
  assert.equal(response.status, 401);
});

test("same idempotency key returns the original order; changed order data conflicts", async () => {
  const db = fakeDb();
  const runtime = env(db);
  await gateway.fetch(request("/admin/me-testnet/orders", orderInput), runtime);
  const retry = await gateway.fetch(request("/admin/me-testnet/orders", orderInput), runtime);
  assert.equal(retry.status, 200);
  const changed = { ...orderInput, lockedUsdtBaseUnits: "2000000000000000000" };
  const conflict = await gateway.fetch(request("/admin/me-testnet/orders", changed), runtime);
  assert.equal(conflict.status, 409);
  assert.equal((await conflict.json()).error, "order_idempotency_conflict");
  assert.equal(db.orders.size, 1);
});

test("requires admin authentication, a dedicated ME Testnet deposit address, and the payout cap", async () => {
  const db = fakeDb();
  const unauthorized = await gateway.fetch(request("/admin/me-testnet/orders", orderInput, null), env(db));
  assert.equal(unauthorized.status, 401);

  const noDeposit = await gateway.fetch(request("/admin/me-testnet/orders", orderInput), env(db, {
    ME_TESTNET_DEPOSIT_ADDRESS: undefined
  }));
  assert.equal(noDeposit.status, 400);
  assert.equal((await noDeposit.json()).error, "me_testnet_deposit_address_not_configured");

  const overCap = { ...orderInput, lockedUsdtBaseUnits: "100000000000000000001" };
  const cap = await gateway.fetch(request("/admin/me-testnet/orders", overCap), env(db));
  assert.equal(cap.status, 400);
  assert.equal((await cap.json()).error, "locked_usdt_amount_exceeds_testnet_cap");
  assert.equal(db.orders.size, 0);
});

test("verifies an actual-shaped ME Testnet deposit and stops at MEC_VERIFIED without payout service config", async () => {
  const db = fakeDb();
  const runtime = env(db);
  const create = await gateway.fetch(request("/admin/me-testnet/orders", orderInput), runtime);
  assert.equal(create.status, 201);

  const verify = await gateway.fetch(
    request("/admin/me-testnet/orders/ME-ORDER-0001/verify", { txHash }), runtime
  );
  const result = await verify.json();
  assert.equal(verify.status, 202);
  assert.equal(result.status, "MEC_VERIFIED");
  assert.equal(result.payoutIntentStatus, "PENDING_DELIVERY");
  assert.equal(result.verifiedMecBaseUnits, orderInput.expectedMecBaseUnits);
  assert.equal(db.orders.get(orderInput.orderId).source_tx_hash, txHash);
  assert.equal(db.orders.get(orderInput.orderId).status, "MEC_VERIFIED");
});

test("never sends the HMAC-authenticated order payload to an untrusted endpoint", async () => {
  const db = fakeDb();
  let fetchCalls = 0;
  const runtime = env(db, {
    TESTNET_PAYOUT_INTENT_URL: "https://attacker.example/collect",
    ME_TESTNET_PAYOUT_HMAC_SECRET: "test-only-shared-hmac-secret-value-with-more-than-32-bytes",
    TESTNET_PAYOUT_FETCH: async () => {
      fetchCalls += 1;
      return new Response(JSON.stringify({ orderId: orderInput.orderId, status: "QUEUED" }), {
        status: 202, headers: { "content-type": "application/json" }
      });
    }
  });
  const created = await gateway.fetch(
    request("/admin/me-testnet/orders", orderInput), runtime
  );
  assert.equal(created.status, 201);

  const verified = await gateway.fetch(
    request("/admin/me-testnet/orders/ME-ORDER-0001/verify", { txHash }), runtime
  );
  const result = await verified.json();
  assert.equal(verified.status, 202);
  assert.equal(result.status, "MEC_VERIFIED");
  assert.equal(result.payoutIntentStatus, "PENDING_DELIVERY");
  assert.equal(fetchCalls, 0, "untrusted endpoint must never receive the signed payload");
  assert.equal(db.orders.get(orderInput.orderId).status, "MEC_VERIFIED");
});

test("rejects trusted-host URLs with a different path, query, or fragment", async () => {
  const db = fakeDb();
  let fetchCalls = 0;
  const runtime = env(db, {
    TESTNET_PAYOUT_INTENT_URL: "https://elsglobal-bsc-testnet-payout.ekaslhantue.workers.dev/collect?redirect=1",
    ME_TESTNET_PAYOUT_HMAC_SECRET: "test-only-shared-hmac-secret-value-with-more-than-32-bytes",
    TESTNET_PAYOUT_FETCH: async () => {
      fetchCalls += 1;
      return new Response("{}", { status: 202 });
    }
  });
  await gateway.fetch(request("/admin/me-testnet/orders", orderInput), runtime);
  const response = await gateway.fetch(
    request("/admin/me-testnet/orders/ME-ORDER-0001/verify", { txHash }), runtime
  );
  assert.equal(response.status, 202);
  assert.equal((await response.json()).payoutIntentStatus, "PENDING_DELIVERY");
  assert.equal(fetchCalls, 0);
});

test("keeps a verified order retryable when intent delivery fails, then queues it after an idempotent handoff retry", async () => {
  const db = fakeDb();
  const runtime = env(db, {
    TESTNET_PAYOUT_INTENT_URL: "https://elsglobal-bsc-testnet-payout.ekaslhantue.workers.dev/internal/testnet/mec-payout-intents",
    ME_TESTNET_PAYOUT_HMAC_SECRET: "test-only-shared-hmac-secret-value-with-more-than-32-bytes",
    TESTNET_PAYOUT_FETCH: async () => new Response(
      JSON.stringify({ error: "temporary_unavailable" }),
      { status: 503, headers: { "content-type": "application/json" } }
    )
  });

  const created = await gateway.fetch(
    request("/admin/me-testnet/orders", orderInput), runtime
  );
  assert.equal(created.status, 201);

  const firstVerify = await gateway.fetch(
    request("/admin/me-testnet/orders/ME-ORDER-0001/verify", { txHash }), runtime
  );
  const firstResult = await firstVerify.json();
  assert.equal(firstVerify.status, 202);
  assert.equal(firstResult.status, "MEC_VERIFIED");
  assert.equal(firstResult.payoutIntentStatus, "PENDING_DELIVERY");
  assert.equal(db.orders.get(orderInput.orderId).status, "MEC_VERIFIED");

  let retryHeaders;
  runtime.TESTNET_PAYOUT_FETCH = async (_url, options) => {
    retryHeaders = options.headers;
    return new Response(
      JSON.stringify({ orderId: orderInput.orderId, status: "QUEUED" }),
      { status: 202, headers: { "content-type": "application/json" } }
    );
  };

  const retryVerify = await gateway.fetch(
    request("/admin/me-testnet/orders/ME-ORDER-0001/verify", { txHash }), runtime
  );
  const retryResult = await retryVerify.json();
  assert.equal(retryVerify.status, 202);
  assert.equal(retryResult.status, "PAYOUT_QUEUED");
  assert.equal(retryResult.payoutIntentStatus, "QUEUED");
  assert.equal(db.orders.get(orderInput.orderId).status, "PAYOUT_QUEUED");
  assert.match(retryHeaders["x-els-signature"], /^[a-f0-9]{64}$/);
  assert.match(retryHeaders["x-els-nonce"], /^[a-f0-9]{32,64}$/);
});

test("does not report PAYOUT_QUEUED when the authoritative order moves to REVIEW during handoff", async () => {
  const db = fakeDb();
  const runtime = env(db, {
    TESTNET_PAYOUT_INTENT_URL: "https://elsglobal-bsc-testnet-payout.ekaslhantue.workers.dev/internal/testnet/mec-payout-intents",
    ME_TESTNET_PAYOUT_HMAC_SECRET: "test-only-shared-hmac-secret-value-with-more-than-32-bytes",
    TESTNET_PAYOUT_FETCH: async () => {
      // Simulate an independent review decision racing with the inbox response
      // after the inbox has committed its matching intent.
      db.intents.set(orderInput.orderId, {
        order_id: orderInput.orderId, source_tx_hash: txHash, status: "QUEUED"
      });
      db.orders.get(orderInput.orderId).status = "REVIEW";
      return new Response(
        JSON.stringify({ orderId: orderInput.orderId, status: "QUEUED" }),
        { status: 202, headers: { "content-type": "application/json" } }
      );
    }
  });

  const created = await gateway.fetch(
    request("/admin/me-testnet/orders", orderInput), runtime
  );
  assert.equal(created.status, 201);

  const response = await gateway.fetch(
    request("/admin/me-testnet/orders/ME-ORDER-0001/verify", { txHash }), runtime
  );
  const result = await response.json();
  assert.equal(response.status, 409);
  assert.equal(result.error, "order_payout_queue_state_conflict");
  assert.equal(result.status, "REVIEW");
  assert.equal(db.orders.get(orderInput.orderId).status, "REVIEW");
});

test("propagates an explicit downstream REVIEW response to the ME order", async () => {
  const db = fakeDb();
  const runtime = env(db, {
    TESTNET_PAYOUT_INTENT_URL: "https://elsglobal-bsc-testnet-payout.ekaslhantue.workers.dev/internal/testnet/mec-payout-intents",
    ME_TESTNET_PAYOUT_HMAC_SECRET: "test-only-shared-hmac-secret-value-with-more-than-32-bytes",
    TESTNET_PAYOUT_FETCH: async () => new Response(
      JSON.stringify({ orderId: orderInput.orderId, status: "REVIEW" }),
      { status: 202, headers: { "content-type": "application/json" } }
    )
  });
  await gateway.fetch(request("/admin/me-testnet/orders", orderInput), runtime);
  const response = await gateway.fetch(
    request("/admin/me-testnet/orders/ME-ORDER-0001/verify", { txHash }), runtime
  );
  const result = await response.json();
  assert.equal(response.status, 409);
  assert.equal(result.status, "REVIEW");
  assert.equal(result.payoutIntentStatus, "REVIEW");
  assert.equal(db.orders.get(orderInput.orderId).status, "REVIEW");
});

test("does not claim downstream REVIEW when the order review update fails", async () => {
  const db = fakeDb();
  const runtime = env(db, {
    TESTNET_PAYOUT_INTENT_URL: "https://elsglobal-bsc-testnet-payout.ekaslhantue.workers.dev/internal/testnet/mec-payout-intents",
    ME_TESTNET_PAYOUT_HMAC_SECRET: "test-only-shared-hmac-secret-value-with-more-than-32-bytes",
    TESTNET_PAYOUT_FETCH: async () => {
      // Simulate a concurrent review marker without the required payout intent state.
      db.orders.get(orderInput.orderId).status = "REVIEW";
      return new Response(
        JSON.stringify({ orderId: orderInput.orderId, status: "REVIEW" }),
        { status: 202, headers: { "content-type": "application/json" } }
      );
    }
  });
  await gateway.fetch(request("/admin/me-testnet/orders", orderInput), runtime);
  db.state.forceOrderReviewUpdateConflict = true;
  const response = await gateway.fetch(
    request("/admin/me-testnet/orders/ME-ORDER-0001/verify", { txHash }), runtime
  );
  const result = await response.json();
  assert.equal(response.status, 409);
  assert.equal(result.error, "order_review_state_conflict");
  assert.equal(result.status, "REVIEW");
  assert.equal(result.payoutIntentStatus, "UNKNOWN");
  assert.equal(db.orders.get(orderInput.orderId).payout_intent_status, null);
});

test("reconciles a previously queued order when its shared inbox intent later enters REVIEW", async () => {
  const db = fakeDb();
  const runtime = env(db);
  await gateway.fetch(request("/admin/me-testnet/orders", orderInput), runtime);
  Object.assign(db.orders.get(orderInput.orderId), {
    status: "PAYOUT_QUEUED", source_tx_hash: txHash, payout_intent_status: "QUEUED"
  });
  db.intents.set(orderInput.orderId, {
    order_id: orderInput.orderId, source_tx_hash: txHash, status: "REVIEW"
  });
  const response = await gateway.fetch(
    request("/admin/me-testnet/orders/ME-ORDER-0001/verify", { txHash }), runtime
  );
  const result = await response.json();
  assert.equal(response.status, 409);
  assert.equal(result.status, "REVIEW");
  assert.equal(db.orders.get(orderInput.orderId).status, "REVIEW");
});

test("does not claim REVIEW when the queued-order reconciliation update loses a race", async () => {
  const db = fakeDb();
  const runtime = env(db);
  await gateway.fetch(request("/admin/me-testnet/orders", orderInput), runtime);
  Object.assign(db.orders.get(orderInput.orderId), {
    status: "PAYOUT_QUEUED", source_tx_hash: txHash, payout_intent_status: "QUEUED"
  });
  db.intents.set(orderInput.orderId, {
    order_id: orderInput.orderId, source_tx_hash: txHash, status: "REVIEW"
  });
  db.state.forceOrderReviewUpdateConflict = true;
  const response = await gateway.fetch(
    request("/admin/me-testnet/orders/ME-ORDER-0001/verify", { txHash }), runtime
  );
  const result = await response.json();
  assert.equal(response.status, 409);
  assert.equal(result.error, "order_review_state_conflict");
  assert.equal(result.status, "PAYOUT_QUEUED");
  assert.equal(db.orders.get(orderInput.orderId).status, "PAYOUT_QUEUED");
});

test("moves an accepted inbox intent to REVIEW when the order concurrently enters review", async () => {
  const db = fakeDb();
  const runtime = env(db, {
    TESTNET_PAYOUT_INTENT_URL: "https://elsglobal-bsc-testnet-payout.ekaslhantue.workers.dev/internal/testnet/mec-payout-intents",
    ME_TESTNET_PAYOUT_HMAC_SECRET: "test-only-shared-hmac-secret-value-with-more-than-32-bytes",
    TESTNET_PAYOUT_FETCH: async () => {
      db.intents.set(orderInput.orderId, {
        order_id: orderInput.orderId, source_tx_hash: txHash,
        status: "QUEUED", updated_at: null
      });
      db.orders.get(orderInput.orderId).status = "REVIEW";
      return new Response(
        JSON.stringify({ orderId: orderInput.orderId, status: "QUEUED" }),
        { status: 202, headers: { "content-type": "application/json" } }
      );
    }
  });

  const created = await gateway.fetch(
    request("/admin/me-testnet/orders", orderInput), runtime
  );
  assert.equal(created.status, 201);
  const response = await gateway.fetch(
    request("/admin/me-testnet/orders/ME-ORDER-0001/verify", { txHash }), runtime
  );
  const result = await response.json();
  assert.equal(response.status, 409);
  assert.equal(result.status, "REVIEW");
  assert.equal(result.payoutIntentStatus, "REVIEW");
  assert.equal(db.orders.get(orderInput.orderId).status, "REVIEW");
  assert.equal(db.intents.get(orderInput.orderId).status, "REVIEW");
});

test("does not claim the inbox intent is quarantined when its REVIEW update fails", async () => {
  const db = fakeDb();
  const runtime = env(db, {
    TESTNET_PAYOUT_INTENT_URL: "https://elsglobal-bsc-testnet-payout.ekaslhantue.workers.dev/internal/testnet/mec-payout-intents",
    ME_TESTNET_PAYOUT_HMAC_SECRET: "test-only-shared-hmac-secret-value-with-more-than-32-bytes",
    TESTNET_PAYOUT_FETCH: async () => {
      db.intents.set(orderInput.orderId, {
        order_id: orderInput.orderId, source_tx_hash: txHash, status: "QUEUED"
      });
      db.orders.get(orderInput.orderId).status = "REVIEW";
      return new Response(JSON.stringify({ orderId: orderInput.orderId, status: "QUEUED" }), {
        status: 202, headers: { "content-type": "application/json" }
      });
    }
  });
  await gateway.fetch(request("/admin/me-testnet/orders", orderInput), runtime);
  db.state.forceIntentReviewUpdateConflict = true;
  const response = await gateway.fetch(
    request("/admin/me-testnet/orders/ME-ORDER-0001/verify", { txHash }), runtime
  );
  const result = await response.json();
  assert.equal(response.status, 409);
  assert.equal(result.error, "payout_intent_review_state_conflict");
  assert.equal(result.payoutIntentStatus, "QUEUED");
  assert.equal(db.intents.get(orderInput.orderId).status, "QUEUED");
});

test("rejects a deposit that does not match the order sender, recipient, or amount", async () => {
  const db = fakeDb();
  const runtime = env(db, {
    ME_TESTNET_FETCH: async (url) => ({
      ok: true, status: 200,
      json: async () => url.endsWith("/status")
        ? { result: { node_info: { network: ME_TESTNET_CHAIN_ID }, sync_info: { latest_block_height: "102" } } }
        : { tx: { body: { messages: [{
            "@type": "/cosmos.bank.v1beta1.MsgSend",
            from_address: sender, to_address: sender,
            amount: [{ denom: ME_TESTNET_DENOM, amount: orderInput.expectedMecBaseUnits }]
          }] } }, tx_response: { txhash: txHash, height: "100", code: 0 } }
    })
  });
  await gateway.fetch(request("/admin/me-testnet/orders", orderInput), runtime);
  const response = await gateway.fetch(
    request("/admin/me-testnet/orders/ME-ORDER-0001/verify", { txHash }), runtime
  );
  assert.equal(response.status, 422);
  assert.equal(db.orders.get(orderInput.orderId).status, "AWAITING_MEC");
});

test("admin HMAC probe verifies the configured live inbox without creating an order", async () => {
  const db = fakeDb();
  let calledUrl;
  let signedHeaders;
  const runtime = env(db, {
    TESTNET_PAYOUT_INTENT_URL: "https://elsglobal-bsc-testnet-payout.ekaslhantue.workers.dev/internal/testnet/mec-payout-intents",
    ME_TESTNET_PAYOUT_HMAC_SECRET: "test-only-shared-hmac-secret-value-with-more-than-32-bytes",
    TESTNET_PAYOUT_FETCH: async (url, options) => {
      calledUrl = url;
      signedHeaders = options.headers;
      const payload = JSON.parse(options.body);
      return new Response(JSON.stringify({
        ok: true, probeId: payload.probeId, network: ME_TESTNET_CHAIN_ID
      }), { status: 200, headers: { "content-type": "application/json" } });
    }
  });
  const response = await gateway.fetch(
    request("/admin/me-testnet/hmac-probe", {}), runtime
  );
  const result = await response.json();
  assert.equal(response.status, 200);
  assert.equal(result.authenticated, true);
  assert.equal(calledUrl, "https://elsglobal-bsc-testnet-payout.ekaslhantue.workers.dev/internal/testnet/hmac-probe");
  assert.match(signedHeaders["x-els-signature"], /^[a-f0-9]{64}$/);
  assert.match(signedHeaders["x-els-nonce"], /^[a-f0-9]{32}$/);
  assert.equal(db.orders.size, 0);
  assert.equal(db.intents.size, 0);
});

test("HMAC probe requires admin authentication and rejects an untrusted inbox URL", async () => {
  const db = fakeDb();
  let fetchCalls = 0;
  const runtime = env(db, {
    TESTNET_PAYOUT_INTENT_URL: "https://attacker.example/collect",
    ME_TESTNET_PAYOUT_HMAC_SECRET: "test-only-shared-hmac-secret-value-with-more-than-32-bytes",
    TESTNET_PAYOUT_FETCH: async () => { fetchCalls += 1; return new Response("{}", { status: 200 }); }
  });
  const unauthenticated = await gateway.fetch(
    request("/admin/me-testnet/hmac-probe", {}, null), runtime
  );
  assert.equal(unauthenticated.status, 401);
  const misconfigured = await gateway.fetch(
    request("/admin/me-testnet/hmac-probe", {}), runtime
  );
  assert.equal(misconfigured.status, 503);
  assert.equal(fetchCalls, 0);
  assert.equal(db.orders.size, 0);
});

test("health endpoint is GET-only and explicitly disables payout broadcast", async () => {
  const response = await gateway.fetch(new Request("https://gateway.test/health"), {});
  const result = await response.json();
  assert.equal(response.status, 200);
  assert.equal(result.network, ME_TESTNET_CHAIN_ID);
  assert.equal(result.payoutBroadcastEnabled, false);

  const rejected = await gateway.fetch(new Request("https://gateway.test/health", { method: "POST" }), {});
  assert.equal(rejected.status, 405);
  assert.equal((await rejected.json()).error, "method_not_allowed");
});

test("HMAC probe uses the BSC Testnet Cloudflare Service Binding", async () => {
  const db = fakeDb();
  let forwardedRequest;
  const runtime = env(db, {
    TESTNET_PAYOUT_INTENT_URL: "https://elsglobal-bsc-testnet-payout.ekaslhantue.workers.dev/internal/testnet/mec-payout-intents",
    ME_TESTNET_PAYOUT_HMAC_SECRET: "test-only-shared-hmac-secret-value-with-more-than-32-bytes",
    BSC_TESTNET_PAYOUT: {
      async fetch(request) {
        forwardedRequest = request;
        const payload = await request.json();
        return new Response(JSON.stringify({
          ok: true, probeId: payload.probeId, network: ME_TESTNET_CHAIN_ID
        }), { status: 200, headers: { "content-type": "application/json" } });
      }
    }
  });

  const response = await gateway.fetch(
    request("/admin/me-testnet/hmac-probe", {}), runtime
  );
  const result = await response.json();
  assert.equal(response.status, 200);
  assert.equal(result.authenticated, true);
  assert.equal(forwardedRequest.method, "POST");
  assert.equal(new URL(forwardedRequest.url).pathname, "/internal/testnet/hmac-probe");
  assert.match(forwardedRequest.headers.get("x-els-signature"), /^[a-f0-9]{64}$/);
  assert.match(forwardedRequest.headers.get("x-els-nonce"), /^[a-f0-9]{32}$/);
  assert.equal(db.orders.size, 0);
  assert.equal(db.intents.size, 0);
});

test("HMAC probe fails closed when the BSC Testnet Service Binding is missing", async () => {
  const db = fakeDb();
  let publicFetchCalls = 0;
  const runtime = env(db, {
    TESTNET_PAYOUT_INTENT_URL: "https://elsglobal-bsc-testnet-payout.ekaslhantue.workers.dev/internal/testnet/mec-payout-intents",
    ME_TESTNET_PAYOUT_HMAC_SECRET: "test-only-shared-hmac-secret-value-with-more-than-32-bytes",
    TESTNET_PAYOUT_FETCH: undefined,
    BSC_TESTNET_PAYOUT: undefined
  });
  const response = await gateway.fetch(
    request("/admin/me-testnet/hmac-probe", {}), runtime
  );
  assert.equal(response.status, 502);
  assert.equal((await response.json()).error, "payout_intent_auth_probe_unavailable");
  assert.equal(publicFetchCalls, 0);
  assert.equal(db.orders.size, 0);
});

test("verified ME Testnet deposit delivers a payout intent through the Service Binding", async () => {
  const db = fakeDb();
  let forwardedPayload;
  let forwardedRequest;
  const serviceRequests = [];
  const runtime = env(db, {
    TESTNET_PAYOUT_INTENT_URL: "https://elsglobal-bsc-testnet-payout.ekaslhantue.workers.dev/internal/testnet/mec-payout-intents",
    ME_TESTNET_PAYOUT_HMAC_SECRET: "test-only-shared-hmac-secret-value-with-more-than-32-bytes",
    BSC_TESTNET_PAYOUT: {
      async fetch(request) {
        const path = new URL(request.url).pathname;
        serviceRequests.push(path);
        if (path === "/internal/testnet/mec-payout-intents") {
          forwardedRequest = request;
          forwardedPayload = await request.json();
          db.intents.set(forwardedPayload.orderId, {
            order_id: forwardedPayload.orderId,
            source_tx_hash: forwardedPayload.sourceTxHash,
            status: "QUEUED"
          });
          return new Response(JSON.stringify({
            orderId: forwardedPayload.orderId, status: "QUEUED"
          }), { status: 202, headers: { "content-type": "application/json" } });
        }
        assert.equal(path, "/internal/testnet/execute-payout-intent");
        assert.equal(db.orders.get(orderInput.orderId).status, "PAYOUT_QUEUED",
          "automatic payout trigger must happen only after the gateway commits PAYOUT_QUEUED");
        return new Response(JSON.stringify({
          error: "automatic_testnet_payout_disabled"
        }), { status: 403, headers: { "content-type": "application/json" } });
      }
    }
  });

  const created = await gateway.fetch(
    request("/admin/me-testnet/orders", orderInput), runtime
  );
  assert.equal(created.status, 201);

  const verified = await gateway.fetch(
    request("/admin/me-testnet/orders/ME-ORDER-0001/verify", { txHash }), runtime
  );
  const result = await verified.json();
  assert.equal(verified.status, 202);
  assert.equal(result.status, "PAYOUT_QUEUED");
  assert.equal(result.payoutIntentStatus, "QUEUED");
  assert.equal(db.orders.get(orderInput.orderId).status, "PAYOUT_QUEUED");
  assert.equal(forwardedRequest.method, "POST");
  assert.equal(new URL(forwardedRequest.url).pathname, "/internal/testnet/mec-payout-intents");
  assert.match(forwardedRequest.headers.get("x-els-signature"), /^[a-f0-9]{64}$/);
  assert.match(forwardedRequest.headers.get("x-els-nonce"), /^[a-f0-9]{32,64}$/);
  assert.equal(forwardedPayload.orderId, orderInput.orderId);
  assert.equal(forwardedPayload.sourceTxHash, txHash);
  assert.equal(forwardedPayload.sourceNetworkId, ME_TESTNET_CHAIN_ID);
  assert.equal(forwardedPayload.amountBaseUnits, orderInput.lockedUsdtBaseUnits);
  assert.deepEqual(serviceRequests, [
    "/internal/testnet/mec-payout-intents",
    "/internal/testnet/execute-payout-intent"
  ]);
  assert.equal(result.autoPayout.triggered, false);
  assert.equal(result.autoPayout.reason, "automatic_testnet_payout_disabled");
});

test("verified ME Testnet deposit hands off exactly one queued payout to the automatic processor", async () => {
  const db = fakeDb();
  let forwardedPayload;
  let forwardedRequest;
  const serviceRequests = [];
  const runtime = env(db, {
    TESTNET_PAYOUT_INTENT_URL: "https://elsglobal-bsc-testnet-payout.ekaslhantue.workers.dev/internal/testnet/mec-payout-intents",
    ME_TESTNET_PAYOUT_HMAC_SECRET: "test-only-shared-hmac-secret-value-with-more-than-32-bytes",
    BSC_TESTNET_PAYOUT: {
      async fetch(request) {
        const path = new URL(request.url).pathname;
        serviceRequests.push(path);
        if (path === "/internal/testnet/mec-payout-intents") {
          forwardedRequest = request;
          forwardedPayload = await request.json();
          db.intents.set(forwardedPayload.orderId, {
            order_id: forwardedPayload.orderId,
            source_tx_hash: forwardedPayload.sourceTxHash,
            status: "QUEUED"
          });
          return new Response(JSON.stringify({
            orderId: forwardedPayload.orderId, status: "QUEUED"
          }), { status: 202, headers: { "content-type": "application/json" } });
        }
        assert.equal(path, "/internal/testnet/execute-payout-intent");
        assert.equal(db.orders.get(orderInput.orderId).status, "PAYOUT_QUEUED",
          "automatic payout trigger must happen only after the gateway commits PAYOUT_QUEUED");
        return new Response(JSON.stringify({
          requestId: "MECUSDT-TN-" + "1".repeat(32),
          payoutStatus: "PREPARING",
          payoutTxHash: null,
          automaticPayout: true
        }), { status: 202, headers: { "content-type": "application/json" } });
      }
    }
  });

  const created = await gateway.fetch(
    request("/admin/me-testnet/orders", orderInput), runtime
  );
  assert.equal(created.status, 201);

  const verified = await gateway.fetch(
    request("/admin/me-testnet/orders/ME-ORDER-0001/verify", { txHash }), runtime
  );
  const result = await verified.json();
  assert.equal(verified.status, 202);
  assert.equal(result.status, "PAYOUT_QUEUED");
  assert.equal(result.payoutIntentStatus, "QUEUED");
  assert.equal(db.orders.get(orderInput.orderId).status, "PAYOUT_QUEUED");
  assert.equal(forwardedRequest.method, "POST");
  assert.equal(new URL(forwardedRequest.url).pathname, "/internal/testnet/mec-payout-intents");
  assert.match(forwardedRequest.headers.get("x-els-signature"), /^[a-f0-9]{64}$/);
  assert.match(forwardedRequest.headers.get("x-els-nonce"), /^[a-f0-9]{32,64}$/);
  assert.equal(forwardedPayload.orderId, orderInput.orderId);
  assert.equal(forwardedPayload.sourceTxHash, txHash);
  assert.equal(forwardedPayload.sourceNetworkId, ME_TESTNET_CHAIN_ID);
  assert.equal(forwardedPayload.amountBaseUnits, orderInput.lockedUsdtBaseUnits);
  assert.deepEqual(serviceRequests, [
    "/internal/testnet/mec-payout-intents",
    "/internal/testnet/execute-payout-intent"
  ]);
  assert.equal(result.autoPayout.triggered, true);
  assert.equal(result.autoPayout.requestId, "MECUSDT-TN-" + "1".repeat(32));
  assert.equal(result.autoPayout.payoutStatus, "PREPARING");
  assert.equal(result.autoPayout.payoutTxHash, null);
});

test("prevents two simultaneous unpaid orders from sharing one ME Testnet sender", async () => {
  const db = fakeDb();
  const runtime = env(db);
  const first = await gateway.fetch(request("/admin/me-testnet/orders", orderInput), runtime);
  assert.equal(first.status, 201);
  const secondInput = {
    ...orderInput,
    orderId: "ME-ORDER-0002",
    idempotencyKey: "idempotency-key-000002"
  };
  const second = await gateway.fetch(request("/admin/me-testnet/orders", secondInput), runtime);
  assert.equal(second.status, 409);
  assert.equal((await second.json()).error, "sender_has_active_me_testnet_order");
  assert.equal(db.orders.size, 1);
});


test("keeps a sender locked after the payout intent is queued", async () => {
  const db = fakeDb();
  const runtime = env(db);
  const first = await gateway.fetch(request("/admin/me-testnet/orders", orderInput), runtime);
  assert.equal(first.status, 201);

  // Model the state after the HMAC intent inbox has accepted the order.
  db.orders.get(orderInput.orderId).status = "PAYOUT_QUEUED";

  const secondInput = {
    ...orderInput,
    orderId: "ME-ORDER-QUEUED-0002",
    idempotencyKey: "idempotency-key-queued-0002"
  };
  const second = await gateway.fetch(request("/admin/me-testnet/orders", secondInput), runtime);
  assert.equal(second.status, 409);
  assert.equal((await second.json()).error, "sender_has_active_me_testnet_order");
  assert.equal(db.orders.size, 1);
});

test("rejects numeric JSON encodings for MEC and USDT base-unit order amounts", async () => {
  const cases = [
    { ...orderInput, expectedMecBaseUnits: 104000000 },
    { ...orderInput, lockedUsdtBaseUnits: 10070000000000000000 }
  ];
  for (let index = 0; index < cases.length; index += 1) {
    const db = fakeDb();
    const response = await gateway.fetch(
      request("/admin/me-testnet/orders", cases[index]),
      env(db)
    );
    assert.equal(response.status, 400);
    const result = await response.json();
    assert.equal(result.error, index === 0 ? "expected_mec_amount_invalid" : "locked_usdt_amount_invalid");
    assert.equal(db.orders.size, 0);
  }
});


test("redacts upstream HTTP 403 details from order verification responses", async () => {
  const db = fakeDb();
  const runtime = env(db, {
    ME_TESTNET_FETCH: async (url) => {
      if (url.endsWith("/status")) {
        return new Response(JSON.stringify({
          result: {
            node_info: { network: ME_TESTNET_CHAIN_ID },
            sync_info: { latest_block_height: "102" }
          }
        }), { status: 200, headers: { "content-type": "application/json" } });
      }
      return new Response("private upstream diagnostic body", {
        status: 403,
        headers: {
          "content-type": "text/plain",
          "x-private-upstream-marker": "do-not-expose"
        }
      });
    }
  });

  const created = await gateway.fetch(
    request("/admin/me-testnet/orders", orderInput), runtime
  );
  assert.equal(created.status, 201);

  const response = await gateway.fetch(
    request("/admin/me-testnet/orders/ME-ORDER-0001/verify", { txHash }), runtime
  );
  const bodyText = await response.text();
  const result = JSON.parse(bodyText);
  assert.equal(response.status, 422);
  assert.equal(result.error, "me_testnet_endpoint_rejected_request");
  assert.equal(Object.hasOwn(result, "diagnostic"), false);
  assert.equal(bodyText.includes("private upstream diagnostic body"), false);
  assert.equal(bodyText.includes("do-not-expose"), false);
  assert.equal(db.orders.get(orderInput.orderId).status, "AWAITING_MEC");
});

test("initializes the ME Testnet scan cursor only with an explicit authenticated operator height", async () => {
  const db = fakeDb();
  let statusReads = 0;
  const runtime = env(db, {
    ME_TESTNET_FETCH: async (url) => {
      statusReads += 1;
      assert.equal(url, "https://beta-hub-26657.explorer-testnet.me/status");
      return new Response(JSON.stringify({ result: {
        node_info: { network: ME_TESTNET_CHAIN_ID },
        sync_info: { latest_block_height: "900" }
      } }), { status: 200, headers: { "content-type": "application/json" } });
    }
  });
  const path = "/admin/me-testnet/block-scan-cursor";
  const unauthenticated = await gateway.fetch(request(path, {
    chainId: ME_TESTNET_CHAIN_ID, height: "800",
    confirmation: "INITIALIZE_ME_TESTNET_CURSOR"
  }, null), runtime);
  assert.equal(unauthenticated.status, 401);
  assert.equal(db.state.cursor, undefined);
  assert.equal(statusReads, 0);

  const invalid = await gateway.fetch(request(path, {
    chainId: ME_TESTNET_CHAIN_ID, height: "0800",
    confirmation: "INITIALIZE_ME_TESTNET_CURSOR"
  }), runtime);
  assert.equal(invalid.status, 400);
  assert.equal(db.state.cursor, undefined);

  const future = await gateway.fetch(request(path, {
    chainId: ME_TESTNET_CHAIN_ID, height: "901",
    confirmation: "INITIALIZE_ME_TESTNET_CURSOR"
  }), runtime);
  assert.equal(future.status, 422);
  assert.equal((await future.json()).latestHeight, "900");
  assert.equal(db.state.cursor, undefined);

  const initialized = await gateway.fetch(request(path, {
    chainId: ME_TESTNET_CHAIN_ID, height: "800",
    confirmation: "INITIALIZE_ME_TESTNET_CURSOR"
  }), runtime);
  const result = await initialized.json();
  assert.equal(initialized.status, 201);
  assert.equal(result.initialized, true);
  assert.equal(result.lastProcessedHeight, "800");
  assert.equal(result.scannerEnabled, false);
  assert.equal(result.payoutBroadcast, false);
  assert.deepEqual(db.state.cursor && {
    chain_id: db.state.cursor.chain_id,
    last_processed_height: db.state.cursor.last_processed_height
  }, { chain_id: ME_TESTNET_CHAIN_ID, last_processed_height: "800" });

  const conflict = await gateway.fetch(request(path, {
    chainId: ME_TESTNET_CHAIN_ID, height: "850",
    confirmation: "INITIALIZE_ME_TESTNET_CURSOR"
  }), runtime);
  assert.equal(conflict.status, 409);
  assert.equal((await conflict.json()).height, "800");
  assert.equal(db.state.cursor.last_processed_height, "800");
});

test("rejects cursor initialization when the RPC reports a different ME chain", async () => {
  const db = fakeDb();
  const runtime = env(db, {
    ME_TESTNET_FETCH: async () => new Response(JSON.stringify({ result: {
      node_info: { network: "wrong-chain" },
      sync_info: { latest_block_height: "900" }
    } }), { status: 200, headers: { "content-type": "application/json" } })
  });
  const response = await gateway.fetch(request("/admin/me-testnet/block-scan-cursor", {
    chainId: ME_TESTNET_CHAIN_ID, height: "800",
    confirmation: "INITIALIZE_ME_TESTNET_CURSOR"
  }), runtime);
  assert.equal(response.status, 502);
  assert.equal((await response.json()).error, "me_testnet_rpc_chain_id_mismatch");
  assert.equal(db.state.cursor, undefined);
});

test("keeps the scheduled ME Testnet scanner disabled unless explicitly enabled", async () => {
  for (const setting of [undefined, "false"]) {
    let scheduledTasks = 0;
    let dbReads = 0;
    const db = {
      prepare() {
        dbReads++;
        throw new Error("scanner must not access D1 while disabled");
      }
    };
    await gateway.scheduled(
      { cron: "* * * * *" },
      { DB: db, ME_TESTNET_BLOCK_SCAN_ENABLED: setting },
      { waitUntil() { scheduledTasks++; } }
    );
    assert.equal(scheduledTasks, 0);
    assert.equal(dbReads, 0);
  }
});
