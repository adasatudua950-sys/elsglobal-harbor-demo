import test from "node:test";
import assert from "node:assert/strict";
import worker from "../src/index.js";

const HEALTH_DIAGNOSTICS_TOKEN = "D".repeat(40);

test("ME Mainnet scanner refuses activation while live verification is disabled before D1 access", async () => {
  await assert.rejects(
    worker.scheduled({ cron: "* * * * *" }, {
      ME_BLOCK_SCAN_ENABLED: "true",
      LIVE_VERIFICATION_ENABLED: "false"
    }),
    /ME_BLOCK_SCAN_REQUIRES_LIVE_VERIFICATION_FLAG/
  );
});


function request(path, method = "GET") {
  const normalizedPath = path.startsWith("/health") ? path.replace("/health", "/v1/admin/diagnostics") : path;
  const headers = normalizedizedHeaders(normalizedPath);
  return new Request(`https://worker.example${normalizedPath}`, { method, headers });
}
function normalizedizedHeaders(path) {
  return path.startsWith("/v1/admin/diagnostics")
    ? { authorization: `Bearer ${HEALTH_DIAGNOSTICS_TOKEN}` }
    : {};
}
async function fetchWorker(req, env = {}) {
  return worker.fetch(req, {
    ME_MAINNET_REST_ALLOWED_HOST: "mainnet-rest.example.org",
    ME_MAINNET_RPC_ALLOWED_HOST: "mainnet-rpc.example.org",
    ...env, HEALTH_DIAGNOSTICS_TOKEN
  });
}

test("public health is static and never touches D1 or outbound providers", async () => {
  let dbTouched = false;
  let fetched = false;
  const DB = { prepare() { dbTouched = true; throw new Error("must not inspect D1"); } };
  const response = await worker.fetch(new Request("https://worker.example/health?probe_outbound=1&probe_me_tx=1"), {
    DB,
    ME_MAINNET_FETCH: async () => { fetched = true; throw new Error("must not fetch"); },
    ME_MAINNET_RPC_FETCH: async () => { fetched = true; throw new Error("must not fetch"); },
    BSC_FETCH: async () => { fetched = true; throw new Error("must not fetch"); }
  });
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { status: "ok" });
  assert.equal(dbTouched, false);
  assert.equal(fetched, false);
});

test("private diagnostics rejects missing or short credentials before D1 or network access", async () => {
  let dbTouched = false;
  let fetched = false;
  const DB = { prepare() { dbTouched = true; throw new Error("must not inspect D1"); } };
  const noToken = await worker.fetch(request("/v1/admin/diagnostics"), { DB,
    ME_MAINNET_FETCH: async () => { fetched = true; throw new Error("must not fetch"); }
  });
  assert.equal(noToken.status, 401);
  assert.deepEqual(await noToken.json(), { error: "unauthorized" });
  const shortToken = "S".repeat(31);
  const shortRequest = new Request("https://worker.example/v1/admin/diagnostics", {
    headers: { authorization: "Bearer " + shortToken }
  });
  const shortResponse = await worker.fetch(shortRequest, { DB, HEALTH_DIAGNOSTICS_TOKEN: shortToken });
  assert.equal(shortResponse.status, 401);
  assert.equal(dbTouched, false);
  assert.equal(fetched, false);
});

test("private diagnostics preflight does not advertise permissive CORS", async () => {
  const response = await worker.fetch(new Request("https://worker.example/v1/admin/diagnostics", {
    method: "OPTIONS", headers: { origin: "https://attacker.example" }
  }), { HEALTH_DIAGNOSTICS_TOKEN: HEALTH_DIAGNOSTICS_TOKEN });
  assert.equal(response.status, 404);
  assert.equal(response.headers.get("access-control-allow-origin"), null);
});

test("health reports dedicated D1 table readiness without enabling execution", async () => {
  const DB = {
    prepare(sql) {
      if (sql.includes("sqlite_master") && sql.includes("type = 'table'")) {
        return { bind(...names) {
          assert.deepEqual(names, ["mec_usdt_orders", "mec_usdt_price_settings", "mec_usdt_price_history", "mec_usdt_receipt_totals", "mec_usdt_incoming_transfers"]);
          return { async all() { return { results: [
            { name: "mec_usdt_orders" },
            { name: "mec_usdt_price_settings" },
            { name: "mec_usdt_price_history" },
            { name: "mec_usdt_receipt_totals" },
            { name: "mec_usdt_incoming_transfers" }
          ] }; } };
        } };
      }
      if (sql.includes("sqlite_master") && sql.includes("type = 'trigger'")) {
        return { bind(...names) {
          assert.equal(names.length, 14);
          return { async all() { return { results: [
            { name: "mec_usdt_orders_initial_state_only" },
            { name: "mec_usdt_orders_valid_status_transition" },
            { name: "mec_usdt_orders_status_requires_evidence" },
            { name: "mec_usdt_orders_incoming_evidence_immutable" },
            { name: "mec_usdt_orders_payout_evidence_immutable" },
            { name: "mec_usdt_orders_amounts_canonical_insert" },
            { name: "mec_usdt_orders_amounts_canonical_update" },
            { name: "mec_usdt_orders_create_receipt_total" },
            { name: "mec_usdt_incoming_transfers_validate_insert", sql: "CAST(NEW.amount_mec_base_units AS INTEGER) 9223372036854775807" },
            { name: "mec_usdt_incoming_transfers_apply_insert" },
            { name: "mec_usdt_incoming_transfers_immutable_update" },
            { name: "mec_usdt_incoming_transfers_immutable_delete" },
            { name: "mec_usdt_receipt_totals_update_guard" },
            { name: "mec_usdt_receipt_totals_immutable_delete" }
          ] }; } };
        } };
      }
      if (sql.includes("PRAGMA table_info")) {
        return { async all() { return { results: [{ name: "payout_recipient_address" }, { name: "expected_me_sender_address" }] }; } };
      }
      throw new Error("Unexpected D1 query");
    },
    async batch() { return []; }
  };
  const token = "H".repeat(40);
  const response = await fetchWorker(request("/health"), { DB, ORDER_CREATE_TOKEN: token });
  const body = await response.json();
  assert.equal(response.status, 200);
  assert.equal(body.database.configured, true);
  assert.equal(body.database.ordersTableReady, true);
  assert.equal(body.database.cumulativeIncomingReady, true);
  assert.equal(body.database.exactTransferSumReady, true);
  assert.equal(body.payout_enabled, false);
  assert.equal(body.live_verification, false);
  assert.equal(body.order_create_token_configured, true);
  assert.equal(body.order_creation_d1_binding_ready, true);
  assert.equal(body.order_creation_schema_ready, true);
  assert.equal(body.quote_order_creation_enabled, true);
  assert.equal(body.public_sell_order_creation_enabled, false);
  assert.equal(body.public_order_gateway_ready, false);
});


test("health does not expose provider-supplied BSC RPC errors", async () => {
  const privateDetail = "provider response leaked-secret-token";
  const response = await fetchWorker(request("/health"), {
    BSC_RPC_URL: "https://rpc.example/private-path-token",
    BSC_FETCH: async () => { throw new Error(privateDetail); }
  });
  const body = await response.json();
  assert.equal(body.bsc_token_inspection.ready, false);
  assert.equal(body.bsc_token_inspection.reason, "bsc_inspection_failed");
  assert.equal(body.bsc_buy_token_inspection.usdc.ready, false);
  assert.equal(body.bsc_buy_token_inspection.usdc.reason, "bsc_usdc_inspection_failed");
  assert.equal(JSON.stringify(body).includes(privateDetail), false);
  assert.equal(JSON.stringify(body).includes("private-path-token"), false);
});

test("health rejects legacy cumulative trigger without exact arithmetic from migration 0009", async () => {
  const triggerNames = [
    "mec_usdt_orders_initial_state_only",
    "mec_usdt_orders_valid_status_transition",
    "mec_usdt_orders_status_requires_evidence",
    "mec_usdt_orders_incoming_evidence_immutable",
    "mec_usdt_orders_payout_evidence_immutable",
    "mec_usdt_orders_amounts_canonical_insert",
    "mec_usdt_orders_amounts_canonical_update",
    "mec_usdt_orders_create_receipt_total",
    "mec_usdt_incoming_transfers_validate_insert",
    "mec_usdt_incoming_transfers_apply_insert",
    "mec_usdt_incoming_transfers_immutable_update",
    "mec_usdt_incoming_transfers_immutable_delete",
    "mec_usdt_receipt_totals_update_guard",
    "mec_usdt_receipt_totals_immutable_delete"
  ];
  const DB = {
    prepare(sql) {
      if (sql.includes("sqlite_master") && sql.includes("type = 'table'")) {
        return { bind() { return { async all() { return { results: [
          "mec_usdt_orders", "mec_usdt_price_settings", "mec_usdt_price_history",
          "mec_usdt_receipt_totals", "mec_usdt_incoming_transfers"
        ].map(item => typeof item === "string" ? ({ name: item }) : item) }; } }; } };
      }
      if (sql.includes("sqlite_master") && sql.includes("type = 'trigger'")) {
        return { bind() { return { async all() { return { results: triggerNames.map(name => ({
          name,
          sql: name === "mec_usdt_incoming_transfers_validate_insert"
            ? "CREATE TRIGGER legacy_validator BEFORE INSERT ON mec_usdt_incoming_transfers BEGIN SELECT 1; END"
            : "CREATE TRIGGER placeholder"
        })) }; } }; } };
      }
      if (sql.includes("PRAGMA table_info")) {
        return { async all() { return { results: [
          { name: "payout_recipient_address" }, { name: "expected_me_sender_address" }
        ] }; } };
      }
      throw new Error("Unexpected D1 query");
    },
    async batch() { return []; }
  };
  const token = "L".repeat(40);
  const response = await fetchWorker(request("/health"), { DB, ORDER_CREATE_TOKEN: token });
  const body = await response.json();
  assert.equal(response.status, 200);
  assert.equal(body.database.cumulativeIncomingReady, false);
  assert.equal(body.database.exactTransferSumReady, false);
  assert.equal(body.order_creation_schema_ready, false);
  assert.equal(body.quote_order_creation_enabled, false);
  assert.equal(body.payout_enabled, false);
});

test("health fails closed when D1 is unavailable", async () => {
  const response = await fetchWorker(request("/health"), {});
  const body = await response.json();
  assert.equal(body.database.configured, false);
  assert.equal(body.database.ordersTableReady, false);
  assert.equal(body.payout_enabled, false);
});

test("MEC verification endpoint stays disabled before token validation or touching D1", async () => {
  let touched = false;
  const DB = { prepare() { touched = true; throw new Error("must not be called"); } };
  const response = await fetchWorker(
    new Request("https://worker.example/v1/orders/ORD-123/verify-mec", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ txHash: "A".repeat(64) })
    }),
    { DB }
  );
  const body = await response.json();
  assert.equal(response.status, 503);
  assert.equal(body.error, "live_verification_disabled");
  assert.equal(touched, false);
});

test("MEC verification stays disabled even when a valid bearer token is supplied", async () => {
  let touched = false;
  let fetched = false;
  const token = "G".repeat(40);
  const DB = { prepare() { touched = true; throw new Error("must not be called"); } };
  const response = await fetchWorker(
    new Request("https://worker.example/v1/orders/ORD-123/verify-mec", {
      method: "POST",
      headers: { "content-type": "application/json", authorization: "Bearer " + token },
      body: JSON.stringify({ txHash: "A".repeat(64) })
    }),
    {
      DB,
      ORDER_VERIFY_TOKEN: token,
      ME_MAINNET_REST_URL: "https://mainnet-rest.example.org",
      ME_MAINNET_FETCH: async () => { fetched = true; throw new Error("must not fetch"); }
    }  );
  assert.equal(response.status, 503);
  assert.deepEqual(await response.json(), { error: "live_verification_disabled" });
  assert.equal(touched, false);
  assert.equal(fetched, false);
});

test("MEC verification rejects oversized authenticated JSON before D1 or chain access", async () => {
  let touched = false;
  let fetched = false;
  const token = "V".repeat(40);
  const DB = { prepare() { touched = true; throw new Error("must not be called"); } };
  const response = await fetchWorker(new Request("https://worker.example/v1/orders/ORD-123/verify-mec", {
    method: "POST",
    headers: { "content-type": "application/json", authorization: "Bearer " + token },
    body: "x".repeat(16_385)
  }), {
    DB, ORDER_VERIFY_TOKEN: token, LIVE_VERIFICATION_ENABLED: "true",
    ME_MAINNET_REST_URL: "https://mainnet-rest.example.org",
    ME_MAINNET_FETCH: async () => { fetched = true; throw new Error("must not fetch"); }
  });
  assert.equal(response.status, 413);
  assert.deepEqual(await response.json(), { error: "request_too_large" });
  assert.equal(touched, false);
  assert.equal(fetched, false);
});

test("authorized MEC verification records Mainnet transfers and derives cumulative status", async () => {
  const txHash = "C".repeat(64);
  const recipient = "me1nrnq23purh95la5yfs9ghm5d9yxc0u5qzul4hc";
  const sender = "me1pncwwke2r0lzavqknj7l85duv2kvxwj4e0dyjt";
  const amount = "2052818";
  let orderStatus = "MENUNGGU_PEMBAYARAN";
  let total = "0";
  let version = 0;
  let inserted = false;
  let priorTransfer = null;
  const DB = {
    prepare(sql) {
      let values = [];
      return {
        bind(...args) { values = args; return this; },
        async first() {
          if (sql.includes("SELECT order_id, expected_total_mec_base_units")) {
            return {
              order_id: "ORD-REAL-TEST",
              expected_total_mec_base_units: amount,
              expected_me_sender_address: sender,
              status: orderStatus
            };
          }
          if (sql.includes("FROM mec_usdt_incoming_transfers WHERE tx_hash")) return priorTransfer;
          if (sql.includes("SELECT expected_total_mec_base_units, expected_me_sender_address, status")) {
            return { expected_total_mec_base_units: amount, expected_me_sender_address: sender, status: orderStatus };
          }
          if (sql.includes("SELECT total_mec_base_units, version")) return { total_mec_base_units: total, version };
          if (sql.includes("JOIN mec_usdt_receipt_totals")) return {
            status: orderStatus, expected_total_mec_base_units: amount,
            total_mec_base_units: total
          };
          throw new Error("Unexpected SELECT: " + sql);
        },
        async run() {
          assert.match(sql, /INSERT INTO mec_usdt_incoming_transfers/);
          assert.equal(values[0], txHash);
          assert.equal(values[2], sender);
          assert.equal(values[4], amount);
          assert.equal(values[5], "umec");
          assert.equal(values[6], "me-chain");
          total = values[10];
          version++;
          orderStatus = BigInt(total) < BigInt(amount) ? "JUMLAH_KURANG" :
            BigInt(total) === BigInt(amount) ? "TERVERIFIKASI" : "PERLU_PENINJAUAN";
          priorTransfer = {
            order_id: "ORD-REAL-TEST", sender, recipient, amount_mec_base_units: amount,
            denom: "umec", network_id: "me-chain", height: "16457707"
          };
          inserted = true;
          return { meta: { changes: 1 } };
        }
      };
    }
  };
  const ME_MAINNET_FETCH = async (url) => {
    if (url.endsWith("/cosmos/base/tendermint/v1beta1/node_info")) {
      return { ok: true, status: 200, json: async () => ({ default_node_info: { network: "me-chain" } }) };
    }
    assert.ok(url.endsWith("/cosmos/tx/v1beta1/txs/" + txHash));
    return {
      ok: true,
      status: 200,
      json: async () => ({
        tx: { body: { messages: [{
          "@type": "/cosmos.bank.v1beta1.MsgSend",
          from_address: sender,
          to_address: recipient,
          amount: [{ denom: "umec", amount }]
        }] } },
        tx_response: { code: 0, txhash: txHash, height: "16457707" }
      })
    };
  };
  const token = "T".repeat(40);
  const response = await fetchWorker(
    new Request("https://worker.example/v1/orders/ORD-REAL-TEST/verify-mec", {
      method: "POST",
      headers: { "content-type": "application/json", authorization: "Bearer " + token },
      body: JSON.stringify({ txHash })
    }),
    { DB, ORDER_VERIFY_TOKEN: token, LIVE_VERIFICATION_ENABLED: "true", ME_MAINNET_REST_URL: "https://mainnet-rest.example.org", ME_MAINNET_RECEIVE_ADDRESS: "me1nrnq23purh95la5yfs9ghm5d9yxc0u5qzul4hc", ME_MAINNET_FETCH }
  );
  const body = await response.json();
  assert.equal(response.status, 200);
  assert.equal(body.recorded, true);
  assert.equal(body.status, "TERVERIFIKASI");
  assert.equal(body.cumulativeMecBaseUnits, amount);
  assert.equal(body.payoutEnabled, false);
  assert.equal(inserted, true);

  const retryResponse = await fetchWorker(
    new Request("https://worker.example/v1/orders/ORD-REAL-TEST/verify-mec", {
      method: "POST",
      headers: { "content-type": "application/json", authorization: "Bearer " + token },
      body: JSON.stringify({ txHash })
    }),
    { DB, ORDER_VERIFY_TOKEN: token, LIVE_VERIFICATION_ENABLED: "true", ME_MAINNET_REST_URL: "https://mainnet-rest.example.org", ME_MAINNET_RECEIVE_ADDRESS: "me1nrnq23purh95la5yfs9ghm5d9yxc0u5qzul4hc", ME_MAINNET_FETCH }
  );
  const retryBody = await retryResponse.json();
  assert.equal(retryResponse.status, 200);
  assert.equal(retryBody.recorded, false);
  assert.equal(retryBody.idempotentReplay, true);
  assert.equal(retryBody.cumulativeMecBaseUnits, amount);
  assert.equal(retryBody.requiredMecBaseUnits, amount);
  assert.equal(retryBody.remainingMecBaseUnits, "0");
  assert.equal(version, 1);
});


test("ME Hub transaction not indexed yet returns retryable 503 without writing payment evidence", async () => {
  const txHash = "D".repeat(64);
  const sender = "me1pncwwke2r0lzavqknj7l85duv2kvxwj4e0dyjt";
  let writes = 0;
  const DB = {
    prepare(sql) {
      return {
        bind() { return this; },
        async first() {
          if (sql.includes("SELECT order_id, expected_total_mec_base_units")) {
            return {
              order_id: "ORD-INDEX-LAG",
              expected_total_mec_base_units: "104000000",
              expected_me_sender_address: sender,
              status: "MENUNGGU_PEMBAYARAN"
            };
          }
          throw new Error("Unexpected SELECT: " + sql);
        },
        async run() { writes++; throw new Error("No transfer may be recorded"); }
      };
    }
  };
  const token = "V".repeat(40);
  const ME_MAINNET_FETCH = async (url) => {
    if (url.endsWith("/cosmos/base/tendermint/v1beta1/node_info")) {
      return { ok: true, status: 200, json: async () => ({ default_node_info: { network: "me-chain" } }) };
    }
    return { ok: false, status: 404, json: async () => ({}) };
  };
  const response = await fetchWorker(new Request("https://worker.example/v1/orders/ORD-INDEX-LAG/verify-mec", {
    method: "POST",
    headers: { "content-type": "application/json", authorization: "Bearer " + token },
    body: JSON.stringify({ txHash })
  }), {
    DB, ORDER_VERIFY_TOKEN: token, LIVE_VERIFICATION_ENABLED: "true",
    ME_MAINNET_REST_URL: "https://mainnet-rest.example.org", ME_MAINNET_RECEIVE_ADDRESS: "me1nrnq23purh95la5yfs9ghm5d9yxc0u5qzul4hc", ME_MAINNET_FETCH
  });
  const body = await response.json();
  assert.equal(response.status, 503);
  assert.equal(body.error, "me_chain_data_temporarily_unavailable");
  assert.equal(body.retryable, true);
  assert.equal(body.verification.reason, "TRANSACTION_NOT_FOUND");
  assert.equal(writes, 0);
});

test("order creation requires its server-side bearer token before touching D1", async () => {
  let touched = false;
  const DB = { prepare() { touched = true; throw new Error("must not be called"); } };
  const response = await fetchWorker(request("/v1/orders", "POST"), { DB });
  const body = await response.json();
  assert.equal(response.status, 401);
  assert.equal(body.error, "unauthorized");
  assert.equal(touched, false);
});


test("order creation fails closed when D1 migrations are incomplete", async () => {
  let writes = 0;
  const DB = {
    prepare(sql) {
      return {
        bind() { return this; },
        async all() {
          if (sql.includes("sqlite_master") && sql.includes("type = 'table'")) {
            return { results: [{ name: "mec_usdt_orders" }] };
          }
          if (sql.includes("PRAGMA table_info")) return { results: [] };
          if (sql.includes("sqlite_master") && sql.includes("type = 'trigger'")) return { results: [] };
          throw new Error("Unexpected schema query");
        },
        async run() { writes++; throw new Error("Must not write"); }
      };
    },
    async batch() { writes++; throw new Error("Must not batch"); }
  };
  const token = "R".repeat(40);
  const response = await fetchWorker(new Request("https://worker.example/v1/orders", {
    method: "POST",
    headers: { "content-type": "application/json", authorization: "Bearer " + token },
    body: JSON.stringify({
      idempotencyKey: "checkout-session-schema-01",
      requestedMecBaseUnits: "100000000",
      feeMecBaseUnits: "0",
      payoutRecipientAddress: "0x" + "1".repeat(40),
      expectedMeSenderAddress: "me1pncwwke2r0lzavqknj7l85duv2kvxwj4e0dyjt"
    })
  }), { DB, ORDER_CREATE_TOKEN: token });
  assert.equal(response.status, 503);
  assert.deepEqual(await response.json(), { error: "order_ledger_not_ready" });
  assert.equal(writes, 0);
});

test("authenticated order creation locks the server price and idempotent retries retain the first quote", async () => {
  const rows = new Map();
  let currentPrice = 1007;
  const DB = {
    prepare(sql) {
      let values = [];
      return {
        bind(...args) { values = args; return this; },
        async all() {
          if (sql.includes("sqlite_master") && sql.includes("type = 'table'")) {
            return { results: [
              { name: "mec_usdt_orders" },
              { name: "mec_usdt_price_settings" },
              { name: "mec_usdt_price_history" },
              { name: "mec_usdt_receipt_totals" },
              { name: "mec_usdt_incoming_transfers" }
            ] };
          }
          if (sql.includes("PRAGMA table_info")) {            return { results: [{ name: "payout_recipient_address" }, { name: "expected_me_sender_address" }] };
          }
          if (sql.includes("sqlite_master") && sql.includes("type = 'trigger'")) {
            return { results: [
              "mec_usdt_orders_initial_state_only",
              "mec_usdt_orders_valid_status_transition",
              "mec_usdt_orders_status_requires_evidence",
              "mec_usdt_orders_incoming_evidence_immutable",
              "mec_usdt_orders_payout_evidence_immutable",
              "mec_usdt_orders_amounts_canonical_insert",
              "mec_usdt_orders_amounts_canonical_update",
              "mec_usdt_orders_create_receipt_total",
              { name: "mec_usdt_incoming_transfers_validate_insert", sql: "CAST(NEW.amount_mec_base_units AS INTEGER) 9223372036854775807" },
              "mec_usdt_incoming_transfers_apply_insert",
              "mec_usdt_incoming_transfers_immutable_update",
              "mec_usdt_incoming_transfers_immutable_delete",
              "mec_usdt_receipt_totals_update_guard",
              "mec_usdt_receipt_totals_immutable_delete"
            ].map(item => typeof item === "string" ? ({ name: item }) : item) };
          }
          throw new Error("Unexpected schema query");
        },
        async first() {
          if (sql.includes("lower(expected_me_sender_address)")) {
            const active = [...rows.values()].find(order =>
              order.expected_me_sender_address.toLowerCase() === String(values[0]).toLowerCase() &&
              order.idempotency_key !== values[1] &&
              ["MENUNGGU_PEMBAYARAN", "MENUNGGU_VERIFIKASI", "JUMLAH_KURANG"].includes(order.status)
            );
            return active ? { order_id: active.order_id } : null;
          }
          if (sql.includes("mec_usdt_price_settings")) {
            return { id: 1, price_cents: currentPrice, next_change_at: "2099-01-01T00:00:00.000Z", version: 1 };
          }
          if (sql.includes("SELECT * FROM mec_usdt_orders")) return rows.get(values[0]) || null;
          throw new Error("Unexpected SELECT");
        },
        async run() {
          if (!sql.includes("INSERT INTO mec_usdt_orders")) throw new Error("Unexpected write");
          const [orderId, key, recipient, sender, requested, fee, total, usdt, rate, quoteAt, createdAt, updatedAt] = values;
          if (rows.has(key)) return { meta: { changes: 0 } };
          rows.set(key, {
            order_id: orderId, idempotency_key: key, payout_recipient_address: recipient,
            expected_me_sender_address: sender, requested_mec_base_units: requested,
            fee_mec_base_units: fee, expected_total_mec_base_units: total,
            locked_usdt_base_units: usdt, locked_rate: rate, quote_created_at: quoteAt,
            created_at: createdAt, updated_at: updatedAt, status: "MENUNGGU_PEMBAYARAN"
          });
          return { meta: { changes: 1 } };
        }
      };
    },
    async batch() { throw new Error("No scheduled price change expected"); }
  };
  const token = "O".repeat(40);
  const body = {
    idempotencyKey: "checkout-session-order-01",
    requestedMecBaseUnits: "100000000",
    payoutRecipientAddress: "0x" + "1".repeat(40),
    expectedMeSenderAddress: "me1pncwwke2r0lzavqknj7l85duv2kvxwj4e0dyjt"
  };
  const send = () => fetchWorker(new Request("https://worker.example/v1/orders", {
    method: "POST",
    headers: { "content-type": "application/json", authorization: "Bearer " + token },
    body: JSON.stringify(body)
  }), { DB, ORDER_CREATE_TOKEN: token });
  const first = await send();
  const firstBody = await first.json();
  assert.equal(first.status, 201);
  assert.equal(firstBody.order.lockedRate, "10.07");
  assert.equal(firstBody.order.expectedTotalMecBaseUnits, "104000000");
  assert.equal(firstBody.order.lockedUsdtBaseUnits, "10070000000000000000");
  assert.equal(firstBody.depositAddress, null);
  assert.equal(firstBody.verificationEnabled, false);
  assert.equal(firstBody.payoutEnabled, false);

  currentPrice = 1008;
  const retry = await send();
  const retryBody = await retry.json();
  assert.equal(retry.status, 200);
  assert.equal(retryBody.idempotentReplay, true);
  assert.equal(retryBody.order.orderId, firstBody.order.orderId);
  assert.equal(retryBody.order.lockedRate, "10.07");

  const conflicting = await fetchWorker(new Request("https://worker.example/v1/orders", {
    method: "POST",
    headers: { "content-type": "application/json", authorization: "Bearer " + token },
    body: JSON.stringify({ ...body, idempotencyKey: "checkout-session-order-02" })
  }), { DB, ORDER_CREATE_TOKEN: token });
  assert.equal(conflicting.status, 409);
  assert.deepEqual(await conflicting.json(), { error: "me_sender_has_active_order" });

  const oversized = await fetchWorker(new Request("https://worker.example/v1/orders", {
    method: "POST",
    headers: { "content-type": "application/json", authorization: "Bearer " + token },
    body: "x".repeat(16_385)
  }), { DB, ORDER_CREATE_TOKEN: token });
  assert.equal(oversized.status, 413);
  assert.deepEqual(await oversized.json(), { error: "request_too_large" });
});

test("public price endpoint returns the stored manual reference price", async () => {
  const DB = {
    prepare(sql) {
      assert.match(sql, /SELECT id, price_cents, next_change_at, version/);
      return {
        async first() {
          return {
            id: 1,
            price_cents: 1007,
            next_change_at: "2099-01-01T00:00:00.000Z",
            version: 1
          };
        }
      };
    },
    async batch() { throw new Error("No update expected before next UTC midnight"); }
  };
  const response = await fetchWorker(request("/v1/price"), { DB });
  const body = await response.json();
  assert.equal(response.status, 200);
  assert.equal(body.currency_pair, "MEC/USDT");
  assert.equal(body.source, "ELSGLOBAL_MANUAL_REFERENCE");
  assert.equal(body.priceUsd, "$10.07");
  assert.equal(body.nextChangeAt, "2099-01-01T00:00:00.000Z");
});

test("public price endpoint is cross-origin readable but remains GET-only and read-only", async () => {
  let writes = 0;
  const DB = {
    prepare(sql) {
      assert.match(sql, /SELECT id, price_cents, next_change_at, version/);
      return {
        async first() {
          return {
            id: 1,
            price_cents: 1019,
            next_change_at: "2099-01-01T00:00:00.000Z",
            version: 13
          };
        }
      };
    },
    async batch() { writes++; throw new Error("public price reads must not write"); }
  };
  const response = await fetchWorker(new Request("https://worker.example/v1/price", {
    headers: { origin: "https://elsglobal.my.id" }
  }), { DB });
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("access-control-allow-origin"), "*");
  assert.equal(response.headers.get("cache-control"), "no-store");
  assert.equal(response.headers.get("access-control-allow-methods"), "GET, OPTIONS");
  const body = await response.json();
  assert.equal(body.priceCents, 1019);
  assert.equal(body.source, "ELSGLOBAL_MANUAL_REFERENCE");

  const preflight = await fetchWorker(new Request("https://worker.example/v1/price", {
    method: "OPTIONS",
    headers: { origin: "https://elsglobal.my.id", "access-control-request-method": "GET" }
  }), { DB });
  assert.equal(preflight.status, 204);
  assert.equal(preflight.headers.get("access-control-allow-methods"), "GET, OPTIONS");

  const post = await fetchWorker(new Request("https://worker.example/v1/price", {
    method: "POST",
    headers: { origin: "https://elsglobal.my.id" }
  }), { DB });
  assert.equal(post.status, 404);
  assert.equal(writes, 0);
});

test("manual price endpoint rejects requests without admin bearer token", async () => {
  let touched = false;
  const DB = { prepare() { touched = true; throw new Error("must not be called"); } };
  const response = await fetchWorker(new Request("https://worker.example/v1/admin/price", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ priceUsd: "10.08" })
  }), { DB });
  assert.equal(response.status, 401);
  assert.deepEqual(await response.json(), { error: "unauthorized" });
  assert.equal(touched, false);
});

test("manual price endpoint rejects oversized authenticated JSON before touching D1", async () => {
  let touched = false;
  const token = "W".repeat(40);
  const DB = { prepare() { touched = true; throw new Error("must not be called"); } };
  const response = await fetchWorker(new Request("https://worker.example/v1/admin/price", {
    method: "POST",
    headers: { "content-type": "application/json", authorization: "Bearer " + token },
    body: "x".repeat(2_049)
  }), { DB, PRICE_ADMIN_TOKEN: token });
  assert.equal(response.status, 413);
  assert.deepEqual(await response.json(), { error: "request_too_large" });
  assert.equal(touched, false);
});

test("manual price endpoint updates the price only with a valid admin token", async () => {
  const token = "P".repeat(40);
  const statements = [];
  const DB = {
    prepare(sql) {
      return {
        bind(...values) {
          statements.push({ sql, values });
          return this;
        },
        async first() {
          assert.match(sql, /SELECT version FROM mec_usdt_price_settings/);
          return { version: 1 };
        }
      };
    },
    async batch(items) {
      assert.equal(items.length, 2);
      return [{ meta: { changes: 1 } }, { meta: { changes: 1 } }];
    }
  };
  const response = await fetchWorker(new Request("https://worker.example/v1/admin/price", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      authorization: "Bearer " + token
    },
    body: JSON.stringify({ priceUsd: "10.08" })
  }), { DB, PRICE_ADMIN_TOKEN: token });
  const body = await response.json();
  assert.equal(response.status, 200);
  assert.equal(body.updated, true);
  assert.equal(body.priceUsd, "$10.08");
  assert.equal(body.nextChangeAt.endsWith("T00:00:00.000Z"), true);
  assert.equal(statements.length, 2);
  assert.equal(statements[0].values[0], 1008);
  assert.equal(statements[0].values[2], 2);
});

test("manual price endpoint rejects malformed price without touching D1", async () => {
  const token = "P".repeat(40);
  let touched = false;
  const DB = { prepare() { touched = true; throw new Error("must not be called"); } };
  const response = await fetchWorker(new Request("https://worker.example/v1/admin/price", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      authorization: "Bearer " + token
    },
    body: JSON.stringify({ priceUsd: "10.8" })
  }), { DB, PRICE_ADMIN_TOKEN: token });
  assert.equal(response.status, 400);
  assert.equal(touched, false);
});


test("health distinguishes ME Hub request timeouts without exposing exception details", async () => {
  const ME_MAINNET_FETCH = async () => {
    const error = new Error("sensitive transport detail");
    error.name = "TimeoutError";
    throw error;
  };
  const response = await fetchWorker(request("/health"), {
    ME_MAINNET_REST_URL: "https://mainnet-rest.example.org",
    ME_MAINNET_FETCH
  });
  const body = await response.json();
  assert.equal(response.status, 200);
  assert.equal(body.me_mainnet_api.reachable, false);
  assert.equal(body.me_mainnet_api.ready, false);
  assert.equal(body.me_mainnet_api.reason, "request_timeout");
  assert.equal(JSON.stringify(body).includes("sensitive transport detail"), false);
  assert.equal(body.payout_enabled, false);
});

test("health classifies ME Hub fetch network failures safely", async () => {
  const response = await fetchWorker(request("/health"), {
    ME_MAINNET_REST_URL: "https://mainnet-rest.example.org",
    ME_MAINNET_FETCH: async () => { throw new TypeError("private network detail"); }
  });
  const body = await response.json();
  assert.equal(response.status, 200);
  assert.equal(body.me_mainnet_api.reason, "network_error");
  assert.equal(JSON.stringify(body).includes("private network detail"), false);
});


test("health exposes only allowlisted ME Hub transport diagnostic codes", async () => {
  const cases = [
    ["ENOTFOUND", "dns_resolution_failed"],
    ["EAI_AGAIN", "dns_temporary_failure"],
    ["ECONNREFUSED", "connection_refused"],
    ["ECONNRESET", "connection_reset"],
    ["ETIMEDOUT", "transport_timeout"],
    ["CERT_HAS_EXPIRED", "tls_certificate_expired"],
    ["ERR_TLS_CERT_ALTNAME_INVALID", "tls_hostname_mismatch"],    ["UNABLE_TO_VERIFY_LEAF_SIGNATURE", "tls_certificate_untrusted"]
  ];
  for (const [code, expected] of cases) {
    const response = await fetchWorker(request("/health"), {
      ME_MAINNET_REST_URL: "https://mainnet-rest.example.org",
      ME_MAINNET_FETCH: async () => {
        const error = new TypeError("private transport message");
        error.cause = { code, detail: "private nested detail" };
        throw error;
      }
    });
    const body = await response.json();
    const isTimeout = expected === "transport_timeout";
    assert.equal(body.me_mainnet_api.reason, isTimeout ? "request_timeout" : "network_error");
    assert.equal(body.me_mainnet_api.diagnosticCode, expected);
    assert.equal(JSON.stringify(body).includes("private transport message"), false);
    assert.equal(JSON.stringify(body).includes("private nested detail"), false);
  }
});

test("health finds allowlisted transport codes in nested fetch causes without leaking details", async () => {
  const response = await fetchWorker(request("/health"), {
    ME_MAINNET_REST_URL: "https://mainnet-rest.example.org",
    ME_MAINNET_FETCH: async () => {
      const error = new TypeError("private outer message");
      error.cause = new Error("private middle message", {
        cause: Object.assign(new Error("private socket message"), {
          code: "UND_ERR_CONNECT_TIMEOUT",
          privateDetail: "must not escape"
        })
      });
      throw error;
    }
  });
  const body = await response.json();
  assert.equal(body.me_mainnet_api.reason, "request_timeout");
  assert.equal(body.me_mainnet_api.diagnosticCode, "transport_timeout");
  assert.equal(body.me_mainnet_api.diagnosticContext.errorName, "TypeError");
  assert.equal(body.me_mainnet_api.diagnosticContext.causeName, "Error");
  assert.equal(body.me_mainnet_api.diagnosticContext.causeDepth, 2);
  const serialized = JSON.stringify(body);
  for (const secret of ["private outer message", "private middle message", "private socket message", "UND_ERR_CONNECT_TIMEOUT", "must not escape"]) {
    assert.equal(serialized.includes(secret), false);
  }
});

test("health uses a generic safe diagnostic for unknown transport codes", async () => {
  const response = await fetchWorker(request("/health"), {
    ME_MAINNET_REST_URL: "https://mainnet-rest.example.org",
    ME_MAINNET_FETCH: async () => {
      const error = new TypeError("secret endpoint and credentials");
      error.cause = { code: "PRIVATE_INTERNAL_CODE", detail: "must not escape" };
      throw error;
    }
  });
  const body = await response.json();
  assert.equal(body.me_mainnet_api.reason, "network_error");
  assert.equal(body.me_mainnet_api.diagnosticCode, "transport_error_unclassified");
  assert.equal(JSON.stringify(body).includes("PRIVATE_INTERNAL_CODE"), false);
  assert.equal(JSON.stringify(body).includes("must not escape"), false);
});

test("health transaction probe rejects unapproved ME endpoints before network access", async () => {
  const urls = [
    ["http://hub-api.me-network.me", "https_required"],
    ["https://example.com", "unapproved_me_hub_host"],
    ["https://user:password@hub-api.me-network.me", "unapproved_me_hub_host"],
    ["https://mainnet-rest.example.org:8443", "unapproved_me_hub_host"],
    ["not-a-url", "invalid_endpoint_url"]
  ];
  for (const [endpoint, expectedReason] of urls) {
    let called = false;
    const response = await fetchWorker(request("/health?probe_me_tx=1"), {
      ME_MAINNET_REST_URL: endpoint,
      ME_MAINNET_FETCH: async () => {
        called = true;
        throw new Error("must not call unapproved endpoint");
      }
    });
    const body = await response.json();
    assert.equal(body.me_transaction_query_probe.reason, expectedReason);
    assert.equal(body.me_transaction_query_probe.reachable, false);
    assert.equal(called, false);
  }
});

test("health probes the pinned ME Mainnet RPC endpoint independently", async () => {
  let requestedUrl = "";
  const response = await fetchWorker(request("/health"), {
    ME_MAINNET_RPC_URL: "https://mainnet-rpc.example.org",
    ME_MAINNET_RPC_ALLOWED_HOST: "mainnet-rpc.example.org",
    ME_MAINNET_RPC_FETCH: async (url, options) => {
      requestedUrl = String(url);
      assert.equal(options.redirect, "manual");
      return new Response(JSON.stringify({
        result: {
          node_info: { network: "me-chain" },
          sync_info: { latest_block_height: "123456"
          }
        }
      }), { status: 200, headers: { "content-type": "application/json" } });
    }
  });
  const body = await response.json();
  assert.equal(requestedUrl, "https://mainnet-rpc.example.org/status");
  assert.equal(body.me_mainnet_rpc_api.reachable, true);
  assert.equal(body.me_mainnet_rpc_api.ready, true);
  assert.equal(body.me_mainnet_rpc_api.network, "me-chain");
  assert.equal(body.me_mainnet_rpc_api.latestHeight, "123456");
});

test("health refuses an unapproved ME RPC host before making a request", async () => {
  let called = false;
  const response = await fetchWorker(request("/health"), {
    ME_MAINNET_RPC_URL: "https://example.com",
    ME_MAINNET_RPC_FETCH: async () => { called = true; throw new Error("must not call"); }
  });
  const body = await response.json();
  assert.equal(body.me_mainnet_rpc_api.reason, "unapproved_me_rpc_host");
  assert.equal(called, false);
});


test("public MEC sell order creation stays disabled until its explicit feature and verification gates are enabled", async () => {
  for (const gates of [
    { PUBLIC_SELL_ORDER_CREATION_ENABLED: "false", LIVE_VERIFICATION_ENABLED: "true", ORDER_VERIFY_TOKEN: "V".repeat(40) },
    { PUBLIC_SELL_ORDER_CREATION_ENABLED: "true", LIVE_VERIFICATION_ENABLED: "false", ORDER_VERIFY_TOKEN: "V".repeat(40) },
    { PUBLIC_SELL_ORDER_CREATION_ENABLED: "true", LIVE_VERIFICATION_ENABLED: "true", ORDER_VERIFY_TOKEN: "short" }
  ]) {
    let challenged = false;
    let dbTouched = false;
    const response = await fetchWorker(new Request("https://worker.example/v1/public/orders", {
      method: "POST",
      headers: { origin: "https://elsglobal.my.id", "content-type": "application/json" },
      body: JSON.stringify({
        idempotencyKey: "public-disabled-gate-test",
        requestedMecBaseUnits: "100000000",
        payoutRecipientAddress: "0x" + "1".repeat(40),
        expectedMeSenderAddress: "me1pncwwke2r0lzavqknj7l85duv2kvxwj4e0dyjt",
        turnstileToken: "T".repeat(20)
      })
    }), {
      PUBLIC_APP_ORIGINS: "https://elsglobal.my.id",
      ...gates,
      ORDER_CREATE_TOKEN: "O".repeat(40),
      TURNSTILE_SECRET_KEY: "S".repeat(32),
      TURNSTILE_FETCH: async () => { challenged = true; throw new Error("must not call Turnstile while disabled"); },
      DB: { prepare() { dbTouched = true; throw new Error("must not access D1 while disabled"); } }
    });
    assert.equal(response.status, 503);
    assert.deepEqual(await response.json(), { error: "sell_order_creation_disabled" });
    assert.equal(response.headers.get("access-control-allow-origin"), "https://elsglobal.my.id");
    assert.equal(challenged, false);
    assert.equal(dbTouched, false);
  }
});
test("public MEC sell order gateway enforces the 0.1 MEC minimum before Turnstile or D1", async () => {
  let challenged = false;
  let dbTouched = false;
  const response = await fetchWorker(new Request("https://worker.example/v1/public/orders", {
    method: "POST",
    headers: { origin: "https://elsglobal.my.id", "content-type": "application/json" },
    body: JSON.stringify({
      idempotencyKey: "public-minimum-test-001",
      requestedMecBaseUnits: "9999999",
      payoutRecipientAddress: "0x" + "1".repeat(40),
      expectedMeSenderAddress: "me1pncwwke2r0lzavqknj7l85duv2kvxwj4e0dyjt",
      turnstileToken: "T".repeat(20)
    })
  }), {
    PUBLIC_APP_ORIGINS: "https://elsglobal.my.id",
    TURNSTILE_SECRET_KEY: "S".repeat(32),
    TURNSTILE_FETCH: async () => { challenged = true; throw new Error("must not verify below minimum"); },
    DB: { prepare() { dbTouched = true; throw new Error("must not access D1 below minimum"); } }
  });
  assert.equal(response.status, 400);
  assert.deepEqual(await response.json(), { error: "minimum_mec_amount_not_met" });
  assert.equal(challenged, false);
  assert.equal(dbTouched, false);
});

test("public order gateway rejects missing or unapproved browser origins before challenge verification", async () => {
  let challenged = false;
  const env = {
    PUBLIC_APP_ORIGINS: "https://elsglobal.my.id",
    TURNSTILE_SECRET_KEY: "S".repeat(32),
    ORDER_CREATE_TOKEN: "O".repeat(40),
    PUBLIC_RATE_LIMIT_HASH_SECRET: "R".repeat(32),
    DB: { prepare() { return { bind() { return { first: async () => ({ request_count: 1 }) }; } }; } },
    TURNSTILE_FETCH: async () => { challenged = true; throw new Error("must not run"); }
  };
  for (const origin of [null, "https://evil.example"]) {
    const headers = { "content-type": "application/json" };
    if (origin) headers.origin = origin;
    const response = await fetchWorker(new Request("https://worker.example/v1/public/orders", {
      method: "POST", headers, body: JSON.stringify({ turnstileToken: "T".repeat(20) })
    }), env);
    assert.equal(response.status, 403);
    assert.equal((await response.json()).error, "origin_not_allowed");
  }
  assert.equal(challenged, false);
});

test("public order gateway fails closed until the Turnstile secret is configured", async () => {
  let touched = false;
  const response = await fetchWorker(new Request("https://worker.example/v1/public/orders", {
    method: "POST",
    headers: { origin: "https://elsglobal.my.id", "content-type": "application/json" },
    body: JSON.stringify({
      idempotencyKey: "public-checkout-session-01",
      requestedMecBaseUnits: "100000000",
      payoutRecipientAddress: "0x" + "1".repeat(40),
      expectedMeSenderAddress: "me1pncwwke2r0lzavqknj7l85duv2kvxwj4e0dyjt",
      turnstileToken: "T".repeat(20)
    })
  }), { PUBLIC_APP_ORIGINS: "https://elsglobal.my.id", PUBLIC_SELL_ORDER_CREATION_ENABLED: "true", LIVE_VERIFICATION_ENABLED: "true", ORDER_VERIFY_TOKEN: "V".repeat(40), DB: { prepare() { touched = true; } } });
  assert.equal(response.status, 503);
  assert.equal((await response.json()).error, "public_gateway_not_configured");
  assert.equal(touched, false);
});

test("Turnstile Siteverify HTTP failures log only safe diagnostic metadata", async () => {
  const originalWarn = console.warn;
  const logs = [];
  console.warn = (...args) => logs.push(args);
  try {
    const response = await fetchWorker(new Request("https://worker.example/v1/public/orders", {
      method: "POST",
      headers: {
        origin: "https://elsglobal.my.id",
        "cf-connecting-ip": "203.0.113.10",
        "content-type": "application/json",
        "cf-ray": "test-ray-123"
      },
      body: JSON.stringify({
        idempotencyKey: "turnstile-http-error-test",
        requestedMecBaseUnits: "100000000",
        payoutRecipientAddress: "0x" + "1".repeat(40),
        expectedMeSenderAddress: "me1pncwwke2r0lzavqknj7l85duv2kvxwj4e0dyjt",
        turnstileToken: "private-challenge-token-value"
      })
    }), {
      PUBLIC_APP_ORIGINS: "https://elsglobal.my.id",
    PUBLIC_SELL_ORDER_CREATION_ENABLED: "true",
    LIVE_VERIFICATION_ENABLED: "true",
    ORDER_VERIFY_TOKEN: "V".repeat(40),
      TURNSTILE_SECRET_KEY: "private-turnstile-secret-value",
      ORDER_CREATE_TOKEN: "O".repeat(40),
      PUBLIC_RATE_LIMIT_HASH_SECRET: "R".repeat(32),
      DB: { prepare() { return { bind() { return { first: async () => ({ request_count: 1 }) }; } }; } },      TURNSTILE_FETCH: async () => new Response(JSON.stringify({ "error-codes": ["invalid-input-secret", "bad-request"] }), { status: 400, headers: { "content-type": "application/json" } })
    });
    assert.equal(response.status, 503);
    assert.deepEqual(await response.json(), { error: "turnstile_verification_unavailable" });
    assert.equal(logs.length, 1);
    assert.equal(logs[0][0], "turnstile_siteverify_http_error");
    assert.deepEqual(logs[0][1], { status: 400, action: "create_order", rayId: "test-ray-123", errorCodes: ["invalid-input-secret", "bad-request"] });
    const serialized = JSON.stringify(logs);
    assert.equal(serialized.includes("private-turnstile-secret-value"), false);
    assert.equal(serialized.includes("private-challenge-token-value"), false);
  } finally {
    console.warn = originalWarn;
  }
});

test("Turnstile Siteverify fetch failures log only exception class and correlation metadata", async () => {
  const originalError = console.error;
  const logs = [];
  console.error = (...args) => logs.push(args);
  try {
    const response = await fetchWorker(new Request("https://worker.example/v1/public/orders", {
      method: "POST",
      headers: {
        origin: "https://elsglobal.my.id",
        "cf-connecting-ip": "203.0.113.11",
        "content-type": "application/json",
        "cf-ray": "test-ray-456"
      },
      body: JSON.stringify({
        idempotencyKey: "turnstile-fetch-error-test",
        requestedMecBaseUnits: "100000000",
        payoutRecipientAddress: "0x" + "1".repeat(40),
        expectedMeSenderAddress: "me1pncwwke2r0lzavqknj7l85duv2kvxwj4e0dyjt",
        turnstileToken: "private-challenge-token-value"
      })
    }), {
      PUBLIC_APP_ORIGINS: "https://elsglobal.my.id",
    PUBLIC_SELL_ORDER_CREATION_ENABLED: "true",
    LIVE_VERIFICATION_ENABLED: "true",
    ORDER_VERIFY_TOKEN: "V".repeat(40),
      TURNSTILE_SECRET_KEY: "private-turnstile-secret-value",
      ORDER_CREATE_TOKEN: "O".repeat(40),
      PUBLIC_RATE_LIMIT_HASH_SECRET: "R".repeat(32),
      DB: { prepare() { return { bind() { return { first: async () => ({ request_count: 1 }) }; } }; } },
      TURNSTILE_FETCH: async () => { throw new Error("sensitive-provider-error-detail"); }
    });
    assert.equal(response.status, 503);
    assert.deepEqual(await response.json(), { error: "turnstile_verification_unavailable" });
    assert.equal(logs.length, 1);
    assert.equal(logs[0][0], "turnstile_siteverify_fetch_error");
    assert.deepEqual(logs[0][1], { errorName: "Error", action: "create_order", rayId: "test-ray-456" });
    const serialized = JSON.stringify(logs);
    assert.equal(serialized.includes("private-turnstile-secret-value"), false);
    assert.equal(serialized.includes("private-challenge-token-value"), false);
    assert.equal(serialized.includes("sensitive-provider-error-detail"), false);
  } finally {
    console.error = originalError;
  }
});

test("public gateway validates Turnstile hostname and action and never accepts a token from another site", async () => {
  let touched = false;
  const token = "C".repeat(40);
  const send = (turnstileResult) => fetchWorker(new Request("https://worker.example/v1/public/orders", {
    method: "POST",
    headers: { origin: "https://elsglobal.my.id", "cf-connecting-ip": "203.0.113.12", "content-type": "application/json" },
    body: JSON.stringify({
      idempotencyKey: "public-checkout-session-02",
      requestedMecBaseUnits: "100000000",
      payoutRecipientAddress: "0x" + "1".repeat(40),
      expectedMeSenderAddress: "me1pncwwke2r0lzavqknj7l85duv2kvxwj4e0dyjt",
      turnstileToken: "T".repeat(20)
    })
  }), {
    PUBLIC_APP_ORIGINS: "https://elsglobal.my.id",
    PUBLIC_SELL_ORDER_CREATION_ENABLED: "true",
    LIVE_VERIFICATION_ENABLED: "true",
    ORDER_VERIFY_TOKEN: "V".repeat(40),
    TURNSTILE_SECRET_KEY: "S".repeat(32),
    ORDER_CREATE_TOKEN: "O".repeat(40),
    PUBLIC_RATE_LIMIT_HASH_SECRET: "R".repeat(32),
    TURNSTILE_FETCH: async (url, init) => {
      assert.equal(url, "https://challenges.cloudflare.com/turnstile/v0/siteverify");
      assert.match(init.body, /secret=/);
      assert.match(init.body, /response=/);
      return { ok: true, json: async () => turnstileResult };
    },
    DB: { prepare(sql) { touched = true; assert.match(sql, /INSERT INTO public_rate_limits/); return { bind() { return { first: async () => ({ request_count: 1 }) }; } }; } }
  });
  for (const result of [
    { success: true, hostname: "attacker.example", action: "create_order" },
    { success: true, hostname: "elsglobal.my.id", action: "verify_mec" },
    { success: false, hostname: "elsglobal.my.id", action: "create_order" }
  ]) {
    const response = await send(result);
    assert.equal(response.status, 403);
    assert.equal((await response.json()).error, "turnstile_verification_failed");
  }
  assert.equal(touched, true);
});

test("public gateway keeps the private order token server-side and returns exact-origin CORS", async () => {
  const response = await fetchWorker(new Request("https://worker.example/v1/public/orders", {
    method: "POST",
    headers: { origin: "https://elsglobal.my.id", "content-type": "application/json" },
    body: JSON.stringify({
      idempotencyKey: "public-checkout-session-03",
      requestedMecBaseUnits: "100000000",
      payoutRecipientAddress: "0x" + "1".repeat(40),
      expectedMeSenderAddress: "me1pncwwke2r0lzavqknj7l85duv2kvxwj4e0dyjt",
      turnstileToken: "T".repeat(20)
    })
  }), {
    PUBLIC_APP_ORIGINS: "https://elsglobal.my.id",
    PUBLIC_SELL_ORDER_CREATION_ENABLED: "true",
    LIVE_VERIFICATION_ENABLED: "true",
    ORDER_VERIFY_TOKEN: "V".repeat(40),
    TURNSTILE_SECRET_KEY: "S".repeat(32),
    TURNSTILE_FETCH: async () => ({ ok: true, json: async () => ({
      success: true, hostname: "elsglobal.my.id", action: "create_order"
    }) })
  });
  assert.equal(response.status, 503);
  assert.equal(response.headers.get("access-control-allow-origin"), "https://elsglobal.my.id");
  assert.equal((await response.json()).error, "public_gateway_not_configured");
});


test("ME block dry-run route stays disabled until explicitly enabled", async () => {
  let touched = false;
  let fetched = false;
  const token = "D".repeat(40);
  const response = await fetchWorker(new Request("https://worker.example/v1/admin/me-block-scan/dry-run", {
    method: "POST",
    headers: { authorization: "Bearer " + token }
  }), {
    ME_BLOCK_SCAN_DRY_RUN_ENABLED: "false",
    ME_BLOCK_SCAN_ENABLED: "false",
    ME_BLOCK_SCAN_DRY_RUN_TOKEN: token,
    DB: { prepare() { touched = true; throw new Error("must not touch D1"); } },
    ME_MAINNET_FETCH: async () => { fetched = true; throw new Error("must not fetch chain"); }
  });
  assert.equal(response.status, 503);
  assert.deepEqual(await response.json(), { error: "me_block_scan_dry_run_disabled" });
  assert.equal(touched, false);
  assert.equal(fetched, false);
});

test("ME block dry-run route requires its dedicated bearer token before D1 or chain access", async () => {
  let touched = false;
  let fetched = false;
  const token = "E".repeat(40);
  const response = await fetchWorker(new Request("https://worker.example/v1/admin/me-block-scan/dry-run", {
    method: "POST"
  }), {
    ME_BLOCK_SCAN_DRY_RUN_ENABLED: "true",
    ME_BLOCK_SCAN_ENABLED: "false",
    ME_BLOCK_SCAN_DRY_RUN_TOKEN: token,
    DB: { prepare() { touched = true; throw new Error("must not touch D1"); } },
    ME_MAINNET_FETCH: async () => { fetched = true; throw new Error("must not fetch chain"); }
  });
  assert.equal(response.status, 401);
  assert.deepEqual(await response.json(), { error: "unauthorized" });
  assert.equal(touched, false);
  assert.equal(fetched, false);
});

test("ME block dry-run route refuses to overlap with the live scanner", async () => {
  let touched = false;
  const token = "F".repeat(40);
  const response = await fetchWorker(new Request("https://worker.example/v1/admin/me-block-scan/dry-run", {
    method: "POST",
    headers: { authorization: "Bearer " + token }
  }), {
    ME_BLOCK_SCAN_DRY_RUN_ENABLED: "true",
    ME_BLOCK_SCAN_ENABLED: "true",
    ME_BLOCK_SCAN_DRY_RUN_TOKEN: token,
    DB: { prepare() { touched = true; throw new Error("must not touch D1"); } }
  });
  assert.equal(response.status, 503);
  assert.deepEqual(await response.json(), { error: "me_block_scan_dry_run_disabled" });
  assert.equal(touched, false);
});


test("public MEC verification gateway requires verify_mec Turnstile and remains blocked when live verification is disabled", async () => {
  let d1Touched = false;
  let chainFetched = false;
  const response = await fetchWorker(new Request("https://worker.example/v1/public/orders/ORD-PUBLIC-VERIFY/verify-mec", {
    method: "POST",
    headers: { origin: "https://elsglobal.my.id", "cf-connecting-ip": "203.0.113.13", "content-type": "application/json" },
    body: JSON.stringify({ txHash: "A".repeat(64), turnstileToken: "T".repeat(20) })
  }), {
    PUBLIC_APP_ORIGINS: "https://elsglobal.my.id",
    PUBLIC_SELL_ORDER_CREATION_ENABLED: "true",
    LIVE_VERIFICATION_ENABLED: "true",
    ORDER_VERIFY_TOKEN: "V".repeat(40),
    TURNSTILE_SECRET_KEY: "S".repeat(32),
    TURNSTILE_FETCH: async (url, init) => {
      assert.equal(url, "https://challenges.cloudflare.com/turnstile/v0/siteverify");
      assert.match(init.body, /response=/);
      return { ok: true, json: async () => ({
        success: true, hostname: "elsglobal.my.id", action: "verify_mec"
      }) };
    },
    ORDER_VERIFY_TOKEN: "V".repeat(40),
    LIVE_VERIFICATION_ENABLED: "false",
    DB: { prepare() { d1Touched = true; throw new Error("must not touch D1 while verification is disabled"); } },
    ME_MAINNET_FETCH: async () => { chainFetched = true; throw new Error("must not query ME Mainnet"); }
  });
  assert.equal(response.status, 503);
  assert.deepEqual(await response.json(), { error: "live_verification_disabled" });
  assert.equal(response.headers.get("access-control-allow-origin"), "https://elsglobal.my.id");
  assert.equal(d1Touched, false);
  assert.equal(chainFetched, false);
});

test("public MEC verification gateway rejects a Turnstile token with the wrong action", async () => {
  let d1Touched = false;
  const response = await fetchWorker(new Request("https://worker.example/v1/public/orders/ORD-PUBLIC-VERIFY/verify-mec", {
    method: "POST",
    headers: { origin: "https://elsglobal.my.id", "content-type": "application/json", "cf-connecting-ip": "203.0.113.13" },
    body: JSON.stringify({ txHash: "B".repeat(64), turnstileToken: "T".repeat(20) })
  }), {
    PUBLIC_APP_ORIGINS: "https://elsglobal.my.id",
    PUBLIC_SELL_ORDER_CREATION_ENABLED: "true",
    LIVE_VERIFICATION_ENABLED: "true",
    ORDER_VERIFY_TOKEN: "V".repeat(40),
    TURNSTILE_SECRET_KEY: "S".repeat(32),
    TURNSTILE_FETCH: async () => ({ ok: true, json: async () => ({
      success: true, hostname: "elsglobal.my.id", action: "create_order"
    }) }),
    ORDER_VERIFY_TOKEN: "V".repeat(40),
    LIVE_VERIFICATION_ENABLED: "true",
    PUBLIC_RATE_LIMIT_HASH_SECRET: "R".repeat(32),
    DB: { prepare(sql) { d1Touched = true; assert.match(sql, /INSERT INTO public_rate_limits/); return { bind() { return { first: async () => ({ request_count: 1 }) }; } }; } }
  });
  assert.equal(response.status, 403);
  assert.deepEqual(await response.json(), { error: "turnstile_verification_failed" });
  assert.equal(d1Touched, true);
});


test("Buy MEC routes remain explicitly disabled before D1 or chain access", async () => {
  let d1Touched = false;
  let chainFetched = false;
  const token = "B".repeat(40);
  const response = await fetchWorker(new Request("https://worker.example/v1/buy-orders", {
    method: "POST",
    headers: { authorization: "Bearer " + token, "content-type": "application/json" },    body: JSON.stringify({})
  }), {
    BUY_MEC_ENABLED: "false",
    LIVE_VERIFICATION_ENABLED: "false",
    ORDER_CREATE_TOKEN: token,
    DB: { prepare() { d1Touched = true; throw new Error("must not touch D1"); } },
    BSC_FETCH: async () => { chainFetched = true; throw new Error("must not query BSC"); }
  });
  assert.equal(response.status, 503);
  assert.deepEqual(await response.json(), { error: "buy_mec_disabled" });
  assert.equal(d1Touched, false);
  assert.equal(chainFetched, false);
});

test("public Buy MEC quote gateway uses its own Turnstile action and remains gated", async () => {
  let d1Touched = false;
  const token = "C".repeat(40);
  const response = await fetchWorker(new Request("https://worker.example/v1/public/buy-orders", {
    method: "POST",
    headers: { origin: "https://elsglobal.my.id", "content-type": "application/json" },
    body: JSON.stringify({
      idempotencyKey: "public-buy-order-session-01",
      requestedMecBaseUnits: "100000000",
      stablecoinSymbol: "USDT",
      expectedBscSenderAddress: "0x1111111111111111111111111111111111111111",
      expectedMeRecipientAddress: "me1pncwwke2r0lzavqknj7l85duv2kvxwj4e0dyjt",
      turnstileToken: "T".repeat(20)
    })
  }), {
    PUBLIC_APP_ORIGINS: "https://elsglobal.my.id",
    TURNSTILE_SECRET_KEY: "S".repeat(32),
    TURNSTILE_FETCH: async () => ({ ok: true, json: async () => ({
      success: true, hostname: "elsglobal.my.id", action: "create_buy_order"
    }) }),
    ORDER_CREATE_TOKEN: token,
    BUY_MEC_ENABLED: "false",
    LIVE_VERIFICATION_ENABLED: "false",
    DB: { prepare() { d1Touched = true; throw new Error("must not touch D1"); } }
  });
  assert.equal(response.status, 503);
  assert.deepEqual(await response.json(), { error: "buy_mec_disabled" });
  assert.equal(response.headers.get("access-control-allow-origin"), "https://elsglobal.my.id");
  assert.equal(d1Touched, false);
});

test("public Buy MEC BSC verification gateway uses verify_buy_bsc action and stays gated", async () => {
  let d1Touched = false;
  let chainFetched = false;
  const response = await fetchWorker(new Request("https://worker.example/v1/public/buy-orders/BUY-MEC-0001/verify-bsc", {
    method: "POST",
    headers: { origin: "https://elsglobal.my.id", "content-type": "application/json" },
    body: JSON.stringify({ txHash: "0x" + "a".repeat(64), turnstileToken: "T".repeat(20) })
  }), {
    PUBLIC_APP_ORIGINS: "https://elsglobal.my.id",
    TURNSTILE_SECRET_KEY: "S".repeat(32),
    TURNSTILE_FETCH: async () => ({ ok: true, json: async () => ({
      success: true, hostname: "elsglobal.my.id", action: "verify_buy_bsc"
    }) }),
    ORDER_VERIFY_TOKEN: "V".repeat(40),
    BUY_MEC_ENABLED: "false",
    LIVE_VERIFICATION_ENABLED: "false",
    DB: { prepare() { d1Touched = true; throw new Error("must not touch D1"); } },
    BSC_FETCH: async () => { chainFetched = true; throw new Error("must not query BSC"); }
  });
  assert.equal(response.status, 503);
  assert.deepEqual(await response.json(), { error: "buy_mec_disabled" });
  assert.equal(d1Touched, false);
  assert.equal(chainFetched, false);
});

test("public Buy MEC status endpoint exposes only payment status and requires the configured site origin", async () => {
  const orderId = "BUY-MEC-12345678-1234-1234-1234-123456789012";
  const storedOrderId = "BUY-MEC-" + orderId.slice(8).toLowerCase();
  const verifyToken = "V".repeat(40);
  let queriedId = null;
  const DB = {
    prepare(sql) {
      if (sql.includes("INSERT INTO public_rate_limits")) {
        return { bind() { return { first: async () => ({ request_count: 1 }) }; } };
      }
      assert.match(sql, /SELECT order_id, status, incoming_bsc_tx_hash/);
      return { bind(id) {
        queriedId = id;
        return { first: async () => ({
          order_id: storedOrderId,
          status: "PEMBAYARAN_TERVERIFIKASI",
          incoming_bsc_tx_hash: "0x" + "a".repeat(64),
          incoming_bsc_confirmations: "12",
          incoming_bsc_verified_at: "2026-12-18T00:00:00.000Z",
          expected_bsc_sender_address: "must-not-be-exposed"
        }) };
      }};
    }
  };
  const response = await worker.fetch(new Request("https://worker.example/v1/public/buy-orders/" + orderId + "/status", {
    method: "GET", headers: { origin: "https://elsglobal.my.id", "cf-connecting-ip": "203.0.113.10" }
  }), {
    PUBLIC_APP_ORIGINS: "https://elsglobal.my.id",
    ORDER_VERIFY_TOKEN: verifyToken,
    PUBLIC_RATE_LIMIT_HASH_SECRET: "R".repeat(32),
    DB
  });
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("access-control-allow-origin"), "https://elsglobal.my.id");
  assert.equal(queriedId, storedOrderId);
  assert.deepEqual(await response.json(), {
    orderId: storedOrderId,
    status: "PEMBAYARAN_TERVERIFIKASI",
    txHash: "0x" + "a".repeat(64),
    confirmations: "12",
    verifiedAt: "2026-12-18T00:00:00.000Z"
  });
  const denied = await worker.fetch(new Request("https://worker.example/v1/public/buy-orders/" + orderId + "/status", {
    method: "GET", headers: { origin: "https://attacker.example" }
  }), { PUBLIC_APP_ORIGINS: "https://elsglobal.my.id", ORDER_VERIFY_TOKEN: verifyToken, DB });
  assert.equal(denied.status, 403);
});

 
test("ME block scan cursor initialization requires its dedicated admin token before D1 access", async () => {
  let touched = false;
  const DB = { prepare() { touched = true; throw new Error("must not touch D1"); } };
  const response = await worker.fetch(new Request("https://worker.example/v1/admin/me-block-scan/initialize", {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ startHeight: "100" })
  }), { DB, ME_BLOCK_SCAN_ADMIN_TOKEN: "M".repeat(40) });
  assert.equal(response.status, 401);
  assert.deepEqual(await response.json(), { error: "unauthorized" });
  assert.equal(touched, false);
});

test("ME block scan cursor cannot be initialized while the live scanner is enabled", async () => {
  let touched = false;
  const token = "M".repeat(40);
  const response = await worker.fetch(new Request("https://worker.example/v1/admin/me-block-scan/initialize", {
    method: "POST",
    headers: { "content-type": "application/json", authorization: "Bearer " + token },
    body: JSON.stringify({ startHeight: "100" })
  }), { ME_BLOCK_SCAN_ADMIN_TOKEN: token, ME_BLOCK_SCAN_ENABLED: "true",
    DB: { prepare() { touched = true; throw new Error("must not touch D1"); } }
  });
  assert.equal(response.status, 409);
  assert.deepEqual(await response.json(), { error: "me_block_scan_must_be_disabled_for_cursor_initialization" });
  assert.equal(touched, false);
});

test("authorized ME block scan cursor initialization persists an explicit positive start height", async () => {
  const token = "M".repeat(40);
  const calls = [];
  const DB = {
    prepare(sql) {
      calls.push({ sql, values: [] });
      const current = calls[calls.length - 1];
      return {
        bind(...values) { current.values = values; return this; },
        async run() { return { meta: { changes: 1 } }; },
        async first() { return { chain_id: "me-chain", last_processed_height: "123456", updated_at: "2026-12-18T00:00:00.000Z" }; }
      };
    }
  };
  const response = await worker.fetch(new Request("https://worker.example/v1/admin/me-block-scan/initialize", {
    method: "POST",
    headers: { "content-type": "application/json", authorization: "Bearer " + token },
    body: JSON.stringify({ startHeight: "123456" })
  }), {
    DB, ME_BLOCK_SCAN_ADMIN_TOKEN: token, ME_BLOCK_SCAN_ENABLED: "false",
    ME_MAINNET_REST_URL: "https://hub-api.me-network.me",
    ME_MAINNET_REST_ALLOWED_HOST: "hub-api.me-network.me",
    ME_MAINNET_FETCH: async () => new Response(JSON.stringify({
      block: { header: { chain_id: "me-chain", height: "123456" }, data: { txs: [] } }
    }), { status: 200, headers: { "content-type": "application/json" } })
  });
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { initialized: true, chainId: "me-chain", lastProcessedHeight: "123456", latestHeight: "123456" });
  assert.equal(calls.length, 2);
  assert.match(calls[0].sql, /INSERT INTO mec_me_block_scan_cursor/);
  assert.deepEqual(calls[0].values.slice(0, 1), ["123456"]);
  assert.match(calls[1].sql, /SELECT chain_id, last_processed_height/);
});

test("ME block scan cursor initialization rejects zero and malformed start heights", async () => {
  const token = "M".repeat(40);
  let touched = false;
  const DB = { prepare() { touched = true; throw new Error("must not touch D1"); } };
  for (const startHeight of ["0", "-1", "01", "1.5", "abc"]) {
    const response = await worker.fetch(new Request("https://worker.example/v1/admin/me-block-scan/initialize", {
      method: "POST",
      headers: { "content-type": "application/json", authorization: "Bearer " + token },
      body: JSON.stringify({ startHeight })
    }), { DB, ME_BLOCK_SCAN_ADMIN_TOKEN: token });
    assert.equal(response.status, 400);
    assert.deepEqual(await response.json(), { error: "invalid_start_height" });
  }
  assert.equal(touched, false);
});


test("ME block scan cursor initialization rejects a start height above the verified Mainnet tip", async () => {
  const token = "M".repeat(40);
  let touched = false;
  const response = await worker.fetch(new Request("https://worker.example/v1/admin/me-block-scan/initialize", {
    method: "POST",
    headers: { "content-type": "application/json", authorization: "Bearer " + token },
    body: JSON.stringify({ startHeight: "123457" })
  }), {
    ME_BLOCK_SCAN_ADMIN_TOKEN: token, ME_BLOCK_SCAN_ENABLED: "false",
    ME_MAINNET_REST_URL: "https://hub-api.me-network.me",
    ME_MAINNET_REST_ALLOWED_HOST: "hub-api.me-network.me",
    ME_MAINNET_FETCH: async () => new Response(JSON.stringify({
      block: { header: { chain_id: "me-chain", height: "123456" }, data: { txs: [] } }
    }), { status: 200 }),
    DB: { prepare() { touched = true; throw new Error("must not touch D1"); } }
  });
  assert.equal(response.status, 400);
  assert.deepEqual(await response.json(), { error: "start_height_above_me_mainnet_tip", latestHeight: "123456" });
  assert.equal(touched, false);
});

test("BSC Buy scanner cursor initialization refuses to run while the scanner is enabled", async () => {
  const token = "B".repeat(40);
  let touched = false;
  const response = await worker.fetch(new Request("https://worker.example/v1/admin/buy-mec-scan/initialize", {
    method: "POST",
    headers: { "content-type": "application/json", authorization: "Bearer " + token },
    body: JSON.stringify({ startBlock: "100" })
  }), {
    BSC_BUY_SCAN_ADMIN_TOKEN: token, BSC_BUY_BLOCK_SCAN_ENABLED: "true",
    DB: { prepare() { touched = true; throw new Error("must not touch D1"); } }
  });
  assert.equal(response.status, 409);
  assert.deepEqual(await response.json(), { error: "bsc_buy_block_scan_must_be_disabled_for_cursor_initialization" });
  assert.equal(touched, false);
});

test("BSC Buy scanner cursor initialization checks chain identity and rejects a future block", async () => {
  const token = "B".repeat(40);
  let touched = false;
  const response = await worker.fetch(new Request("https://worker.example/v1/admin/buy-mec-scan/initialize", {
    method: "POST",
    headers: { "content-type": "application/json", authorization: "Bearer " + token },
    body: JSON.stringify({ startBlock: "101" })
  }), {
    BSC_BUY_SCAN_ADMIN_TOKEN: token, BSC_BUY_BLOCK_SCAN_ENABLED: "false",
    BSC_RPC_URL: "https://bsc-dataseed.bnbchain.org",
    BSC_FETCH: async (_url, options) => {
      const request = JSON.parse(options.body);
      const result = request.method === "eth_chainId" ? "0x38" : "0x64";
      return new Response(JSON.stringify({ jsonrpc: "2.0", id: 1, result }), {
        status: 200, headers: { "content-type": "application/json" }
      });
    },    DB: { prepare() { touched = true; throw new Error("must not touch D1"); } }
  });
  assert.equal(response.status, 400);
  assert.deepEqual(await response.json(), { error: "start_block_above_bsc_mainnet_tip", latestBlock: "100" });
  assert.equal(touched, false);
});

test("Sell MEC manual payout confirmation has an independent gate before D1 or RPC access", async () => {
  let d1Touched = false;
  let chainFetched = false;
  const token = "P".repeat(40);
  const response = await worker.fetch(new Request("https://worker.example/v1/admin/orders/MEC-test-order/confirm-payout", {
    method: "POST",
    headers: { "content-type": "application/json", authorization: "Bearer " + token },
    body: JSON.stringify({ txHash: "a".repeat(64) })
  }), {
    LIVE_VERIFICATION_ENABLED: "true",
    MANUAL_PAYOUT_CONFIRMATION_ENABLED: "false",
    PAYOUT_ADMIN_TOKEN: token,
    DB: { prepare() { d1Touched = true; throw new Error("must not touch D1"); } },
    BSC_RPC_URL: "https://bsc-dataseed.bnbchain.org",
    BSC_FETCH: async () => { chainFetched = true; throw new Error("must not query BSC"); }
  });
  assert.equal(response.status, 503);
  assert.deepEqual(await response.json(), { error: "manual_payout_confirmation_disabled" });
  assert.equal(d1Touched, false);
  assert.equal(chainFetched, false);
});

test("Buy MEC manual payout confirmation has an independent gate before D1 or ME RPC access", async () => {
  let d1Touched = false;
  let chainFetched = false;
  const token = "P".repeat(40);
  const response = await worker.fetch(new Request("https://worker.example/v1/admin/buy-orders/BUY-MEC-test-order/confirm-mec-payout", {
    method: "POST",
    headers: { "content-type": "application/json", authorization: "Bearer " + token },
    body: JSON.stringify({ txHash: "b".repeat(64) })
  }), {
    BUY_MEC_ENABLED: "true",
    LIVE_VERIFICATION_ENABLED: "true",
    MANUAL_PAYOUT_CONFIRMATION_ENABLED: "false",
    PAYOUT_ADMIN_TOKEN: token,
    DB: { prepare() { d1Touched = true; throw new Error("must not touch D1"); }, batch() { d1Touched = true; throw new Error("must not touch D1"); } },
    ME_MAINNET_REST_URL: "https://hub-api.me-network.me",
    ME_MAINNET_REST_ALLOWED_HOST: "hub-api.me-network.me",
    ME_MAINNET_FETCH: async () => { chainFetched = true; throw new Error("must not query ME"); }
  });
  assert.equal(response.status, 503);
  assert.deepEqual(await response.json(), { error: "manual_payout_confirmation_disabled" });
  assert.equal(d1Touched, false);
  assert.equal(chainFetched, false);
});


test("private diagnostics reports Buy MEC and BSC scanner gates without enabling execution", async () => {
  const response = await fetchWorker(request("/v1/admin/diagnostics"), {});
  const body = await response.json();
  assert.equal(response.status, 200);
  assert.equal(body.buy_mec_enabled, false);
  assert.equal(body.bsc_buy_block_scan_enabled, false);
  assert.equal(body.bsc_buy_scan_dry_run_enabled, false);
  assert.equal(body.me_block_scan_dry_run_enabled, false);
  assert.equal(body.buy_mec_state, "schema_not_ready_execution_disabled");
  assert.equal(body.buy_mec_database.configured, false);
  assert.equal(body.buy_mec_database.schemaReady, false);
  assert.equal(body.bsc_buy_scanner.enabled, false);
  assert.equal(body.bsc_buy_scanner.ready, false);
  assert.equal(body.buy_mec_public_order_gateway_ready, false);
  assert.equal(body.buy_mec_public_verification_gateway_ready, false);
  assert.equal(body.manual_payout_confirmation_enabled, false);
  assert.equal(body.payout_enabled, false);
});


test("private diagnostics reports installed ME scanner schema while scanner remains disabled", async () => {
  const DB = {
    prepare(sql) {
      let values = [];
      return {
        bind(...args) { values = args; return this; },
        async all() {
          if (values.includes("mec_me_block_scan_cursor") && values.includes("mec_me_block_review_queue")) {
            return { results: [
              { name: "mec_me_block_scan_cursor" },
              { name: "mec_me_block_review_queue" }
            ] };
          }
          return { results: [] };
        },
        async first() { return null; }
      };
    }
  };
  const response = await fetchWorker(request("/v1/admin/diagnostics"), { DB, ME_BLOCK_SCAN_DRY_RUN_ENABLED: "true" });
  const body = await response.json();
  assert.equal(response.status, 200);
  assert.equal(body.me_block_scan_dry_run_enabled, true);
  assert.equal(body.me_block_scanner.enabled, false);
  assert.equal(body.me_block_scanner.schemaReady, true);
  assert.equal(body.me_block_scanner.cursorInitialized, false);
  assert.equal(body.me_block_scanner.ready, false);
  assert.equal(body.me_block_scanner.reason, "disabled");
});

test("public Sell MEC status endpoint returns bounded cumulative status and rejects foreign origins", async () => {
  const orderId = "MEC-12345678-1234-1234-1234-123456789012";
  const storedOrderId = "MEC-" + orderId.slice(4).toLowerCase();
  const calls = [];
  const DB = {
    prepare(sql) {
      if (sql.includes("INSERT INTO public_rate_limits")) {
        return { bind(...args) {
          calls.push({ kind: "rate", args });
          return { first: async () => ({ request_count: 1 }) };
        } };
      }
      assert.match(sql, /SELECT o\.order_id, o\.status, o\.requested_mec_base_units/);
      return { bind(id) {
        calls.push({ kind: "order", id });
        return { first: async () => ({
          order_id: storedOrderId,
          status: "JUMLAH_KURANG",
          requested_mec_base_units: "100000000",
          expected_total_mec_base_units: "104000000",
          total_mec_base_units: "40000000",
          expected_me_sender_address: "must-not-be-exposed",
          payout_recipient_address: "must-not-be-exposed"
        }) };
      } };
    }
  };
  const response = await worker.fetch(new Request("https://worker.example/v1/public/orders/" + orderId + "/status", {
    method: "GET",
    headers: {
      origin: "https://elsglobal.my.id",
      "cf-connecting-ip": "203.0.113.10"
    }
  }), {
    PUBLIC_APP_ORIGINS: "https://elsglobal.my.id",
    PUBLIC_RATE_LIMIT_HASH_SECRET: "R".repeat(32),
    DB
  });
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("access-control-allow-origin"), "https://elsglobal.my.id");
  assert.equal(response.headers.get("cache-control"), "no-store");
  assert.equal(calls.filter(call => call.kind === "rate").length, 1);
  assert.deepEqual(calls.find(call => call.kind === "order"), { kind: "order", id: storedOrderId });
  assert.deepEqual(await response.json(), {
    orderId: storedOrderId,
    status: "JUMLAH_KURANG",
    requestedMecBaseUnits: "100000000",
    expectedTotalMecBaseUnits: "104000000",
    receivedMecBaseUnits: "40000000",
    remainingMecBaseUnits: "64000000",
    payoutEnabled: false
  });

  let foreignOriginDbTouched = false;
  const denied = await worker.fetch(new Request("https://worker.example/v1/public/orders/" + orderId + "/status", {
    method: "GET",
    headers: { origin: "https://attacker.example", "cf-connecting-ip": "203.0.113.11" }
  }), {
    PUBLIC_APP_ORIGINS: "https://elsglobal.my.id",
    PUBLIC_RATE_LIMIT_HASH_SECRET: "R".repeat(32),
    DB: { prepare() { foreignOriginDbTouched = true; throw new Error("must reject before D1"); } }
  });
  assert.equal(denied.status, 403);
  assert.equal(foreignOriginDbTouched, false);
});

test("internal Buy MEC order creation enforces the 0.1 MEC minimum before D1 access", async () => {
  let d1Touched = false;
  const token = "M".repeat(40);
  const response = await worker.fetch(new Request("https://worker.example/v1/buy-orders", {
    method: "POST",
    headers: { authorization: "Bearer " + token, "content-type": "application/json" },
    body: JSON.stringify({
      idempotencyKey: "buy-mec-minimum-session",
      requestedMecBaseUnits: "9999999",
      stablecoinSymbol: "USDT",
      expectedBscSenderAddress: "0x1111111111111111111111111111111111111111",
      expectedMeRecipientAddress: "me1pncwwke2r0lzavqknj7l85duv2kvxwj4e0dyjt"
    })
  }), {
    BUY_MEC_ENABLED: "true",
    LIVE_VERIFICATION_ENABLED: "true",
    ORDER_CREATE_TOKEN: token,
    DB: { prepare() { d1Touched = true; throw new Error("minimum must be checked before D1"); } }
  });
  assert.equal(response.status, 400);
  assert.deepEqual(await response.json(), { error: "minimum_mec_amount_not_met" });
  assert.equal(d1Touched, false);
});

test("public Buy MEC order creation enforces the 0.1 MEC minimum before Turnstile or D1", async () => {
  let d1Touched = false;
  let turnstileCalled = false;
  const response = await worker.fetch(new Request("https://worker.example/v1/public/buy-orders", {
    method: "POST",
    headers: { origin: "https://elsglobal.my.id", "content-type": "application/json" },
    body: JSON.stringify({
      idempotencyKey: "public-buy-mec-minimum",
      requestedMecBaseUnits: "9999999",
      stablecoinSymbol: "USDT",
      expectedBscSenderAddress: "0x1111111111111111111111111111111111111111",
      expectedMeRecipientAddress: "me1pncwwke2r0lzavqknj7l85duv2kvxwj4e0dyjt",
      turnstileToken: "T".repeat(20)
    })
  }), {
    PUBLIC_APP_ORIGINS: "https://elsglobal.my.id",
    TURNSTILE_SECRET_KEY: "S".repeat(32),
    TURNSTILE_FETCH: async () => { turnstileCalled = true; return { ok: true, json: async () => ({ success: true, hostname: "elsglobal.my.id", action: "create_buy_order" }) }; },
    ORDER_CREATE_TOKEN: "C".repeat(40),
    BUY_MEC_ENABLED: "false",
    LIVE_VERIFICATION_ENABLED: "false",
    DB: { prepare() { d1Touched = true; throw new Error("minimum must be checked before D1"); } }
  });
  assert.equal(response.status, 400);
  assert.deepEqual(await response.json(), { error: "minimum_mec_amount_not_met" });
  assert.equal(turnstileCalled, false);
  assert.equal(d1Touched, false);
});

