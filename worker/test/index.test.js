import test from "node:test";
import assert from "node:assert/strict";
import worker from "../src/index.js";

function request(path, method = "GET") {
  return new Request(`https://worker.example${path}`, { method });
}

test("health reports dedicated D1 table readiness without enabling execution", async () => {
  const DB = {
    prepare(sql) {
      if (sql.includes("sqlite_master") && sql.includes("type = 'table'")) {
        return { bind(...names) {
          assert.deepEqual(names, ["mec_usdt_orders", "mec_usdt_price_settings", "mec_usdt_price_history"]);
          return { async all() { return { results: [
            { name: "mec_usdt_orders" },
            { name: "mec_usdt_price_settings" },
            { name: "mec_usdt_price_history" }
          ] }; } };
        } };
      }
      if (sql.includes("sqlite_master") && sql.includes("type = 'trigger'")) {
        return { bind(...names) {
          assert.equal(names.length, 7);
          return { async all() { return { results: [
            { name: "mec_usdt_orders_initial_state_only" },
            { name: "mec_usdt_orders_valid_status_transition" },
            { name: "mec_usdt_orders_status_requires_evidence" },
            { name: "mec_usdt_orders_incoming_evidence_immutable" },
            { name: "mec_usdt_orders_payout_evidence_immutable" },
            { name: "mec_usdt_orders_amounts_canonical_insert" },
            { name: "mec_usdt_orders_amounts_canonical_update" }
          ] }; } };
        } };
      }
      if (sql.includes("PRAGMA table_info")) {
        return { async all() { return { results: [{ name: "payout_recipient_address" }, { name: "expected_me_sender_address" }] }; } };
      }
      throw new Error("Unexpected D1 query");
    }
  };
  const response = await worker.fetch(request("/health"), { DB });
  const body = await response.json();
  assert.equal(response.status, 200);
  assert.equal(body.database.configured, true);
  assert.equal(body.database.ordersTableReady, true);
  assert.equal(body.payout_enabled, false);
  assert.equal(body.live_verification, false);
});

test("health fails closed when D1 is unavailable", async () => {
  const response = await worker.fetch(request("/health"), {});
  const body = await response.json();
  assert.equal(body.database.configured, false);
  assert.equal(body.database.ordersTableReady, false);
  assert.equal(body.payout_enabled, false);
});

test("MEC verification endpoint requires a configured bearer token before touching D1", async () => {
  let touched = false;
  const DB = { prepare() { touched = true; throw new Error("must not be called"); } };
  const response = await worker.fetch(
    new Request("https://worker.example/v1/orders/ORD-123/verify-mec", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ txHash: "A".repeat(64) })
    }),
    { DB }
  );
  const body = await response.json();
  assert.equal(response.status, 401);
  assert.equal(body.error, "unauthorized");
  assert.equal(touched, false);
});

test("authorized MEC verification checks Mainnet transfer and records exact payment only", async () => {
  const txHash = "C".repeat(64);
  const recipient = "me1nrnq23purh95la5yfs9ghm5d9yxc0u5qzul4hc";
  const sender = "me1pncwwke2r0lzavqknj7l85duv2kvxwj4e0dyjt";
  const amount = "2052818";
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
              status: "MENUNGGU_PEMBAYARAN",
              incoming_mec_tx_hash: null
            };
          }
          if (sql.includes("SELECT expected_total_mec_base_units")) {
            return { expected_total_mec_base_units: amount, expected_me_sender_address: sender };
          }
          throw new Error("Unexpected SELECT");
        },
        async run() {
          assert.match(sql, /UPDATE mec_usdt_orders/);
          assert.equal(values[0], txHash);
          assert.equal(values[1], sender);
          assert.equal(values[2], amount);
          assert.equal(values[4], "TERVERIFIKASI");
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
  const response = await worker.fetch(
    new Request("https://worker.example/v1/orders/ORD-REAL-TEST/verify-mec", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: "Bearer " + token
      },
      body: JSON.stringify({ txHash })
    }),
    { DB, ORDER_VERIFY_TOKEN: token, ME_MAINNET_REST_URL: "https://hub-api.me-network.me", ME_MAINNET_FETCH }
  );
  const body = await response.json();
  assert.equal(response.status, 200);
  assert.equal(body.recorded, true);
  assert.equal(body.status, "TERVERIFIKASI");
  assert.equal(body.payoutEnabled, false);
  assert.equal(body.amountBaseUnits, amount);
});

test("public order creation remains disabled and does not write to D1", async () => {
  let touched = false;
  const DB = { prepare() { touched = true; throw new Error("must not be called"); } };
  const response = await worker.fetch(request("/v1/orders", "POST"), { DB });
  const body = await response.json();
  assert.equal(response.status, 503);
  assert.equal(body.error, "execution_not_configured");
  assert.equal(touched, false);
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
  const response = await worker.fetch(request("/v1/price"), { DB });
  const body = await response.json();
  assert.equal(response.status, 200);
  assert.equal(body.currency_pair, "MEC/USDT");
  assert.equal(body.source, "ELSGLOBAL_MANUAL_REFERENCE");
  assert.equal(body.priceUsd, "$10.07");
  assert.equal(body.nextChangeAt, "2099-01-01T00:00:00.000Z");
});

test("manual price endpoint rejects requests without admin bearer token", async () => {
  let touched = false;
  const DB = { prepare() { touched = true; throw new Error("must not be called"); } };
  const response = await worker.fetch(new Request("https://worker.example/v1/admin/price", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ priceUsd: "10.08" })
  }), { DB });
  assert.equal(response.status, 401);
  assert.deepEqual(await response.json(), { error: "unauthorized" });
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
  const response = await worker.fetch(new Request("https://worker.example/v1/admin/price", {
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
  const response = await worker.fetch(new Request("https://worker.example/v1/admin/price", {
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
