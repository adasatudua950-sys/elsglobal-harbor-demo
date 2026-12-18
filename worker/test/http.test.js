import test from "node:test";
import assert from "node:assert/strict";
import worker from "../src/index.js";

const DIAGNOSTICS_TOKEN = "Q".repeat(40);
function diagnosticsRequest() {
  return new Request("https://worker.example/v1/admin/diagnostics", {
    headers: { authorization: `Bearer ${DIAGNOSTICS_TOKEN}` }
  });
}
async function fetchWorker(request, env = {}) {
  return worker.fetch(request, { ...env, HEALTH_DIAGNOSTICS_TOKEN: DIAGNOSTICS_TOKEN });
}

test("health endpoint is read-only and reports D1 readiness without enabling execution", async () => {
  const db = {
    prepare(sql) {
      if (sql.includes("sqlite_master") && sql.includes("type = 'table'")) {
        return {
          bind(...names) {
            assert.deepEqual(names, ["mec_usdt_orders", "mec_usdt_price_settings", "mec_usdt_price_history", "mec_usdt_receipt_totals", "mec_usdt_incoming_transfers"]);
            return this;
          },
          async all() { return { results: [
            { name: "mec_usdt_orders" },
            { name: "mec_usdt_price_settings" },
            { name: "mec_usdt_price_history" },
            { name: "mec_usdt_receipt_totals" },
            { name: "mec_usdt_incoming_transfers" }
          ] }; }
        };
      }
      if (sql.includes("sqlite_master") && sql.includes("type = 'trigger'")) {
        return {
          bind(...names) {
            assert.equal(names.length, 14);
            return this;
          },
          async all() { return { results: [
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
          ] }; }
        };
      }
      if (sql.includes("PRAGMA table_info")) {
        return { async all() { return { results: [{ name: "payout_recipient_address" }, { name: "expected_me_sender_address" }] }; } };
      }
      throw new Error("Unexpected D1 query");
    }
  };
  const response = await fetchWorker(diagnosticsRequest(), { DB: db });
  const body = await response.json();
  assert.equal(response.status, 200);
  assert.equal(body.state, "d1_ready_execution_disabled");
  assert.equal(body.database.ordersTableReady, true);
  assert.equal(body.database.cumulativeIncomingReady, true);
  assert.equal(body.live_verification, false);
  assert.equal(body.me_block_scanner.enabled, false);
  assert.equal(body.me_block_scanner.reason, "disabled");
  assert.equal(body.payout_enabled, false);
});

test("unknown routes return JSON 404", async () => {
  const response = await fetchWorker(new Request("https://worker.example/not-a-route"), {});
  assert.equal(response.status, 404);
  assert.deepEqual(await response.json(), { error: "not_found" });
});

test("preflight request returns CORS headers", async () => {
  const response = await fetchWorker(new Request("https://worker.example/v1/orders", { method: "OPTIONS" }), {});
  assert.equal(response.status, 204);
  assert.equal(response.headers.get("access-control-allow-origin"), "*");
});

test("health endpoint checks official ME Hub HTTPS node identity without enabling execution", async () => {
  const response = await fetchWorker(diagnosticsRequest(), {
    DB: {},
    ME_MAINNET_REST_URL: "https://mainnet-rest.example.org",
    ME_MAINNET_REST_ALLOWED_HOST: "mainnet-rest.example.org",
    ME_MAINNET_FETCH: async (url) => {
      assert.equal(url, "https://mainnet-rest.example.org/cosmos/base/tendermint/v1beta1/node_info");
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
  const response = await fetchWorker(diagnosticsRequest(), {
    DB: {},
    ME_MAINNET_REST_URL: "https://mainnet-rest.example.org",
    ME_MAINNET_REST_ALLOWED_HOST: "mainnet-rest.example.org",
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
  const response = await fetchWorker(diagnosticsRequest(), {
    DB: {},
    ME_MAINNET_REST_URL: "https://mainnet-rest.example.org",
    ME_MAINNET_REST_ALLOWED_HOST: "mainnet-rest.example.org",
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
  const response = await fetchWorker(diagnosticsRequest(), {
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
