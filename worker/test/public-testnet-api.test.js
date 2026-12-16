import test from "node:test";
import assert from "node:assert/strict";
import gateway from "../src/testnet/me-order-gateway.js";

const origin = "https://elsglobal.my.id";
const sender = "me1penezqay9fp9fl2y2we02za79jvz97lynscn6y";
const deposit = "me1tj4ycvkunqw4wvg2898nx8n6c6eem6fc036vn0";
const recipient = "0x1111111111111111111111111111111111111111";
const key = "public-idempotency-key-0001";

function fakeDb() {
  const orders = new Map();
  const idempotency = new Map();
  const limits = new Map();
  const payoutRequests = new Map();
  const cancellations = new Map();
  return {
    orders, limits, payoutRequests, cancellations,
    prepare(sql) {
      return {
        bind(...values) {
          return {
            async first() {
              if (sql.includes("me_testnet_public_rate_limits")) {
                const [scope, now, cutoff, nextWindow, nextCutoff] = values;
                const current = limits.get(scope);
                const next = !current || current.window_started_at <= nextCutoff
                  ? { window_started_at: nextWindow, request_count: 1 }
                  : { ...current, request_count: current.request_count + 1 };
                limits.set(scope, next);
                return { request_count: next.request_count };
              }
              if (sql.includes("WHERE idempotency_key = ? LIMIT 1")) return idempotency.get(values[0]) || null;
              if (sql.includes("FROM me_testnet_order_cancellations")) {
                return cancellations.has(values[0]) ? { cancelled_at: cancellations.get(values[0]) } : null;
              }
              if (sql.includes("SELECT order_id, status, source_tx_hash") && sql.includes("WHERE order_id = ?")) {
                return orders.get(values[0]) || null;
              }
              if (sql.includes("SELECT status, tx_hash FROM testnet_payout_requests")) {
                return payoutRequests.get(values[0]) || null;
              }
              if (sql.includes("lower(o.expected_sender)") || sql.includes("lower(expected_sender)")) {
                return [...orders.values()].find(row => {
                  const payout = row.payout_request_id ? payoutRequests.get(row.payout_request_id) : null;
                  const confirmedPayout = row.status === "PAYOUT_QUEUED" &&
                    row.payout_intent_status === "CONFIRMED" &&
                    Boolean(row.payout_request_id) &&
                    payout?.status === "CONFIRMED" &&
                    Boolean(payout?.tx_hash) &&
                    payout.tx_hash.toLowerCase() === String(row.payout_tx_hash || "").toLowerCase();
                  return row.expected_sender.toLowerCase() === values[0].toLowerCase() &&
                    ["AWAITING_MEC", "MEC_VERIFIED", "PAYOUT_QUEUED", "REVIEW"].includes(row.status) &&
                    !cancellations.has(row.order_id) && !confirmedPayout;
                }) || null;
              }
              throw new Error("unexpected SQL first: " + sql);
            },
            async run() {
              if (sql.includes("INSERT INTO me_testnet_orders")) {
                const [orderId, idempotencyKey, network, expectedSender, depositAddress,
                  totalMec, payoutRecipient, usdt, requested, fee, rate, quoteAt, createdAt, updatedAt] = values;
                if (idempotency.has(idempotencyKey) || orders.has(orderId)) return { meta: { changes: 0 } };
                const row = {
                  order_id: orderId, idempotency_key: idempotencyKey, source_network_id: network,
                  expected_sender: expectedSender, deposit_address: depositAddress,
                  expected_mec_base_units: totalMec, payout_recipient: payoutRecipient,
                  locked_usdt_base_units: usdt, requested_mec_base_units: requested,
                  fee_mec_base_units: fee, locked_rate: rate, quote_created_at: quoteAt,
                  status: "AWAITING_MEC", created_at: createdAt, updated_at: updatedAt
                };
                orders.set(orderId, row);
                idempotency.set(idempotencyKey, row);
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

function runtime(DB, overrides = {}) {
  return {
    DB,
    ME_TESTNET_DEPOSIT_ADDRESS: deposit,
    PUBLIC_FRONTEND_ORIGINS: origin,
    ...overrides
  };
}

function request(path, payload, options = {}) {
  return new Request("https://gateway.test" + path, {
    method: options.method || "POST",
    headers: {
      origin: options.origin || origin,
      "cf-connecting-ip": options.ip || "203.0.113.10",
      ...(payload === undefined ? {} : { "content-type": "application/json" })
    },
    body: payload === undefined ? undefined : JSON.stringify(payload)
  });
}

const payload = {
  requestedMec: "1",
  expectedSender: sender,
  payoutRecipient: recipient,
  idempotencyKey: key
};

test("public Testnet order calculates and locks the 4% MEC fee and USDT payout server-side", async () => {
  const db = fakeDb();
  const response = await gateway.fetch(request("/api/testnet/orders", payload), runtime(db));
  const result = await response.json();
  assert.equal(response.status, 201);
  assert.equal(result.status, "AWAITING_MEC");
  assert.equal(result.sourceNetwork, "mechain_400-1");
  assert.equal(result.payoutNetwork, "bsc-testnet");
  assert.equal(result.requestedMec, "1");
  assert.equal(result.feeMec, "0.04");
  assert.equal(result.totalMecToSend, "1.04");
  assert.equal(result.usdtPayout, result.lockedRate);
  assert.match(result.lockedRate, /^\d+\.\d{2}$/);
  assert.equal(result.depositAddress, deposit);
  assert.equal(db.orders.size, 1);
  const stored = [...db.orders.values()][0];
  assert.equal(stored.expected_mec_base_units, "104000000");
  assert.equal(
    stored.locked_usdt_base_units,
    (BigInt(result.lockedRate.replace(".", "")) * 10n ** 16n).toString()
  );
  assert.equal(stored.payout_recipient, recipient);
  assert.equal(response.headers.get("access-control-allow-origin"), origin);
});

test("public order creation releases the sender only after the matching BSC payout is confirmed", async () => {
  const db = fakeDb();
  const first = await gateway.fetch(request("/api/testnet/orders", payload), runtime(db));
  const firstBody = await first.json();
  assert.equal(first.status, 201);

  const oldOrder = db.orders.get(firstBody.orderId);
  const payoutRequestId = "MECUSDT-TN-" + firstBody.orderId.replace(/^ME-TN-/, "");
  Object.assign(oldOrder, {
    status: "PAYOUT_QUEUED",
    payout_intent_status: "CONFIRMED",
    payout_request_id: payoutRequestId,
    payout_tx_hash: "b".repeat(64)
  });
  db.payoutRequests.set(payoutRequestId, {
    status: "CONFIRMED",
    tx_hash: "b".repeat(64)
  });

  const nextPayload = { ...payload, idempotencyKey: "public-idempotency-key-0002" };
  const second = await gateway.fetch(request("/api/testnet/orders", nextPayload), runtime(db));
  const secondBody = await second.json();
  assert.equal(second.status, 201);
  assert.notEqual(secondBody.orderId, firstBody.orderId);
  assert.equal(db.orders.size, 2);
});

test("public endpoint rejects a browser origin not explicitly allowlisted", async () => {
  const db = fakeDb();
  const response = await gateway.fetch(
    request("/api/testnet/orders", payload, { origin: "https://evil.example" }),
    runtime(db)
  );
  assert.equal(response.status, 403);
  assert.equal((await response.json()).error, "public_origin_not_allowed");
  assert.equal(db.orders.size, 0);
});

test("public endpoint does not accept client-supplied quote, fee, or payout amount", async () => {
  const db = fakeDb();
  const response = await gateway.fetch(
    request("/api/testnet/orders", { ...payload, lockedRate: "999.99", feeMec: "0", lockedUsdtBaseUnits: "1" }),
    runtime(db)
  );
  assert.equal(response.status, 400);
  assert.equal((await response.json()).error, "invalid_public_order_fields");
  assert.equal(db.orders.size, 0);
});

test("public order creation is idempotent and does not create duplicate orders", async () => {
  const db = fakeDb();
  const runtimeEnv = runtime(db);
  const first = await gateway.fetch(request("/api/testnet/orders", payload), runtimeEnv);
  const second = await gateway.fetch(request("/api/testnet/orders", payload), runtimeEnv);
  const firstResult = await first.json();
  const result = await second.json();
  assert.equal(first.status, 201);
  assert.equal(second.status, 200);
  assert.equal(result.status, "AWAITING_MEC");
  assert.equal(result.totalMecToSend, "1.04");
  assert.equal(result.usdtPayout, firstResult.usdtPayout);
  assert.equal(result.lockedRate, firstResult.lockedRate);
  assert.equal(db.orders.size, 1);
});

test("public order creation applies a durable per-IP request limit", async () => {
  const db = fakeDb();
  const runtimeEnv = runtime(db);
  let last;
  for (let index = 0; index < 11; index += 1) {
    last = await gateway.fetch(request("/api/testnet/orders", payload), runtimeEnv);
  }
  assert.equal(last.status, 429);
  assert.equal((await last.json()).error, "public_order_rate_limited");
  assert.equal(db.orders.size, 1);
});

test("public API supports CORS preflight without creating an order", async () => {
  const db = fakeDb();
  const response = await gateway.fetch(request("/api/testnet/orders", undefined, { method: "OPTIONS" }), runtime(db));
  assert.equal(response.status, 204);
  assert.equal(response.headers.get("access-control-allow-origin"), origin);
  assert.equal(db.orders.size, 0);
});

test("public status lookup returns the stored order state without admin credentials", async () => {
  const db = fakeDb();
  const created = await gateway.fetch(request("/api/testnet/orders", payload), runtime(db));
  const createdBody = await created.json();
  const statusResponse = await gateway.fetch(
    request("/api/testnet/orders/" + createdBody.orderId, undefined, { method: "GET" }),
    runtime(db)
  );
  const status = await statusResponse.json();
  assert.equal(statusResponse.status, 200);
  assert.equal(status.orderId, createdBody.orderId);
  assert.equal(status.status, "AWAITING_MEC");
  assert.equal(status.sourceNetwork, "mechain_400-1");
  assert.equal(status.payoutNetwork, "bsc-testnet");
  assert.equal(status.lockedRate, createdBody.lockedRate);
  assert.equal(statusResponse.headers.get("access-control-allow-origin"), origin);
});

test("public status lookup exposes the BSC payout transaction only when a payout record exists", async () => {
  const db = fakeDb();
  const created = await gateway.fetch(request("/api/testnet/orders", payload), runtime(db));
  const createdBody = await created.json();
  const txHash = "a".repeat(64);
  db.payoutRequests.set(createdBody.orderId, { status: "SUBMITTED", tx_hash: txHash });
  const statusResponse = await gateway.fetch(
    request("/api/testnet/orders/" + createdBody.orderId, undefined, { method: "GET" }),
    runtime(db)
  );
  const status = await statusResponse.json();
  assert.equal(statusResponse.status, 200);
  assert.equal(status.payoutTransferStatus, "SUBMITTED");
  assert.equal(status.payoutTxHash, txHash);
  assert.equal(status.payoutExplorerUrl, "https://testnet.bscscan.com/tx/" + txHash);
});
