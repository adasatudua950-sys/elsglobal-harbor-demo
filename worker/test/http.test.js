import test from "node:test";
import assert from "node:assert/strict";
import worker from "../src/index.js";

test("health endpoint is read-only and reports D1 readiness without enabling execution", async () => {
  const db = {
    prepare(sql) {
      if (sql.includes("sqlite_master") && sql.includes("type = 'table'")) {
        return {
          bind(...names) {
            assert.deepEqual(names, ["mec_usdt_orders", "mec_usdt_price_settings", "mec_usdt_price_history"]);
            return this;
          },
          async all() { return { results: [
            { name: "mec_usdt_orders" },
            { name: "mec_usdt_price_settings" },
            { name: "mec_usdt_price_history" }
          ] }; }
        };
      }
      if (sql.includes("sqlite_master") && sql.includes("type = 'trigger'")) {
        return {
          bind(...names) {
            assert.equal(names.length, 7);
            return this;
          },
          async all() { return { results: [
            { name: "mec_usdt_orders_initial_state_only" },
            { name: "mec_usdt_orders_valid_status_transition" },
            { name: "mec_usdt_orders_status_requires_evidence" },
            { name: "mec_usdt_orders_incoming_evidence_immutable" },
            { name: "mec_usdt_orders_payout_evidence_immutable" },
            { name: "mec_usdt_orders_amounts_canonical_insert" },
            { name: "mec_usdt_orders_amounts_canonical_update" }
          ] }; }
        };
      }
      if (sql.includes("PRAGMA table_info")) {
        return { async all() { return { results: [{ name: "payout_recipient_address" }, { name: "expected_me_sender_address" }] }; } };
      }
      throw new Error("Unexpected D1 query");
    }
  };
  const response = await worker.fetch(new Request("https://worker.example/health"), { DB: db });
  const body = await response.json();
  assert.equal(response.status, 200);
  assert.equal(body.state, "d1_ready_execution_disabled");
  assert.equal(body.database.ordersTableReady, true);
  assert.equal(body.live_verification, false);
  assert.equal(body.payout_enabled, false);
});

test("order endpoint requires a server-side creation token", async () => {
  const response = await worker.fetch(new Request("https://worker.example/v1/orders", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ orderId: "ORD-TEST-1", amount: "1" })
  }), { DB: {} });
  const body = await response.json();
  assert.equal(response.status, 401);
  assert.equal(body.error, "unauthorized");
});

test("unknown routes return JSON 404", async () => {
  const response = await worker.fetch(new Request("https://worker.example/not-a-route"), {});
  assert.equal(response.status, 404);
  assert.deepEqual(await response.json(), { error: "not_found" });
});

test("preflight request returns CORS headers", async () => {
  const response = await worker.fetch(new Request("https://worker.example/v1/orders", { method: "OPTIONS" }), {});
  assert.equal(response.status, 204);
  assert.equal(response.headers.get("access-control-allow-origin"), "*");
});

test("health endpoint checks official ME Hub HTTPS node identity without enabling execution", async () => {
  const response = await worker.fetch(new Request("https://worker.example/health"), {
    DB: {},
    ME_MAINNET_REST_URL: "https://hub-api.me-network.me",
    ME_MAINNET_FETCH: async (url) => {
      assert.equal(url, "https://hub-api.me-network.me/cosmos/base/tendermint/v1beta1/node_info");
      return {
        ok: true,
        status: 200,
        json: async () => ({ default_node_info: { network: "me-chain" } })
      };
    }
  });
  const body = await response.json();
  assert.equal(body.me_mainnet_api.ready, true);
  assert.equal(body.me_mainnet_api.network, "me-chain");
  assert.equal(body.live_verification, false);
  assert.equal(body.payout_enabled, false);
});

test("health endpoint fails closed when ME Hub reports a different network", async () => {
  const response = await worker.fetch(new Request("https://worker.example/health"), {
    DB: {},
    ME_MAINNET_REST_URL: "https://hub-api.me-network.me",
    ME_MAINNET_FETCH: async () => ({
      ok: true,
      status: 200,
      json: async () => ({ default_node_info: { network: "mechain_400-1" } })
    })
  });
  const body = await response.json();
  assert.equal(body.me_mainnet_api.ready, false);
  assert.equal(body.me_mainnet_api.reason, "wrong_network");
  assert.equal(body.payout_enabled, false);
});

test("health endpoint clearly identifies the selected Binance-Peg BEP-20 payout asset", async () => {
  const response = await worker.fetch(new Request("https://worker.example/health"), {
    DB: {},
    ME_MAINNET_REST_URL: "https://hub-api.me-network.me",
    ME_MAINNET_FETCH: async () => ({
      ok: true,
      status: 200,
      json: async () => ({ default_node_info: { network: "me-chain" } })
    })
  });
  const body = await response.json();
  assert.equal(body.payout_network, "BEP-20 (BNB Smart Chain)");
  assert.equal(body.payout_chain_id, 56);
  assert.equal(body.payout_token_contract, "0x55d398326f99059fF775485246999027B3197955");
  assert.equal(body.payout_token_decimals, 18);
  assert.equal(body.payout_token_issuer, "Binance-Peg (not native Tether USDt)");
  assert.equal(body.payout_enabled, false);
});

test("health endpoint inspects pinned BSC token and treasury read-only when RPC is configured", async () => {
  const word = (n) => BigInt(n).toString(16).padStart(64, "0");
  const symbol = "0x" + word(32) + word(4) + "55534454".padEnd(64, "0");
  const response = await worker.fetch(new Request("https://worker.example/health"), {
    DB: {},
    BSC_RPC_URL: "https://bsc-rpc.example",
    BSC_FETCH: async (_url, options) => {
      const body = JSON.parse(options.body);
      let result;
      if (body.method === "eth_chainId") result = "0x38";
      else if (body.method === "eth_getCode") result = "0x6000";
      else if (body.method === "eth_call" && body.params[0].data === "0x95d89b41") result = symbol;
      else if (body.method === "eth_call" && body.params[0].data === "0x313ce567") result = "0x" + word(18);
      else if (body.method === "eth_call") result = "0x" + word(123n * 10n ** 18n);
      else throw new Error("Unexpected RPC call");
      return { ok: true, status: 200, json: async () => ({ result }) };
    }
  });
  const body = await response.json();
  assert.equal(body.bsc_token_inspection.ready, true);
  assert.equal(body.bsc_token_inspection.symbol, "USDT");
  assert.equal(body.bsc_token_inspection.decimals, 18);
  assert.equal(body.bsc_token_inspection.balanceBaseUnits, (123n * 10n ** 18n).toString());
  assert.equal(body.payout_enabled, false);
});


test("authenticated order creation locks the server price and requires an explicit fee", async () => {
  let inserted;
  const db = {
    prepare(sql) {
      let values = [];
      return {
        bind(...args) { values = args; return this; },
        async first() {
          if (sql.includes("mec_usdt_price_settings")) {
            return { id: 1, price_cents: 1007, next_change_at: "2026-12-11T00:00:00.000Z", version: 1 };
          }
          if (sql.includes("SELECT * FROM mec_usdt_orders")) return inserted;
          throw new Error("Unexpected first query");
        },
        async run() {
          if (!sql.includes("INSERT INTO mec_usdt_orders")) throw new Error("Unexpected run query");
          const [orderId, idempotencyKey, recipient, sender, requested, fee, total, usdt, rate, quoteAt, createdAt, updatedAt] = values;
          inserted = {
            order_id: orderId, idempotency_key: idempotencyKey, payout_recipient_address: recipient,
            expected_me_sender_address: sender, requested_mec_base_units: requested,
            fee_mec_base_units: fee, expected_total_mec_base_units: total,
            locked_usdt_base_units: usdt, locked_rate: rate, quote_created_at: quoteAt,
            created_at: createdAt, updated_at: updatedAt, status: "MENUNGGU_PEMBAYARAN"
          };
          return { meta: { changes: 1 } };
        }
      };
    },
    async batch() { throw new Error("No price roll-forward expected"); }
  };
  const response = await worker.fetch(new Request("https://worker.example/v1/orders", {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${"x".repeat(40)}` },
    body: JSON.stringify({
      idempotencyKey: "checkout-session-0001",
      requestedMecBaseUnits: "1000000",
      feeMecBaseUnits: "40000",
      payoutRecipientAddress: "0x" + "1".repeat(40),
      expectedMeSenderAddress: "me1pncwwke2r0lzavqknj7l85duv2kvxwj4e0dyjt",
      lockedRate: "999.99"
    })
  }), { DB: db, ORDER_CREATE_TOKEN: "x".repeat(40) });
  const body = await response.json();
  assert.equal(response.status, 400);
  assert.equal(body.error, "invalid_order_fields");
});

test("authenticated order creation uses only server price and stores a quote-only order", async () => {
  let inserted;
  const db = {
    prepare(sql) {
      let values = [];
      return {
        bind(...args) { values = args; return this; },
        async first() {
          if (sql.includes("mec_usdt_price_settings")) {
            return { id: 1, price_cents: 1007, next_change_at: "2026-12-11T00:00:00.000Z", version: 1 };
          }
          if (sql.includes("SELECT * FROM mec_usdt_orders")) return inserted;
          throw new Error("Unexpected first query");
        },
        async run() {
          if (!sql.includes("INSERT INTO mec_usdt_orders")) throw new Error("Unexpected run query");
          const [orderId, idempotencyKey, recipient, sender, requested, fee, total, usdt, rate, quoteAt, createdAt, updatedAt] = values;
          inserted = {
            order_id: orderId, idempotency_key: idempotencyKey, payout_recipient_address: recipient,
            expected_me_sender_address: sender, requested_mec_base_units: requested,
            fee_mec_base_units: fee, expected_total_mec_base_units: total,
            locked_usdt_base_units: usdt, locked_rate: rate, quote_created_at: quoteAt,
            created_at: createdAt, updated_at: updatedAt, status: "MENUNGGU_PEMBAYARAN"
          };
          return { meta: { changes: 1 } };
        }
      };
    },
    async batch() { throw new Error("No price roll-forward expected"); }
  };
  const response = await worker.fetch(new Request("https://worker.example/v1/orders", {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${"x".repeat(40)}` },
    body: JSON.stringify({
      idempotencyKey: "checkout-session-0002",
      requestedMecBaseUnits: "1000000",
      feeMecBaseUnits: "40000",
      payoutRecipientAddress: "0x" + "1".repeat(40),
      expectedMeSenderAddress: "me1pncwwke2r0lzavqknj7l85duv2kvxwj4e0dyjt"
    })
  }), { DB: db, ORDER_CREATE_TOKEN: "x".repeat(40) });
  const body = await response.json();
  assert.equal(response.status, 201);
  assert.equal(body.order.lockedRate, "10.07");
  assert.equal(body.order.expectedTotalMecBaseUnits, "1040000");
  assert.equal(body.order.lockedUsdtBaseUnits, "10070000000000000000");
  assert.equal(body.depositAddress, "me1nrnq23purh95la5yfs9ghm5d9yxc0u5qzul4hc");
  assert.equal(body.payoutEnabled, false);
});
