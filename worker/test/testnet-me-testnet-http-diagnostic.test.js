import test from "node:test";
import assert from "node:assert/strict";
import gateway from "../src/testnet/me-order-gateway.js";
import { diagnoseMeTestnetHttp } from "../src/testnet/me-testnet-http-diagnostic.js";

const sender = "me1penezqay9fp9fl2y2we02za79jvz97lynscn6y";
const recipient = "me1tj4ycvkunqw4wvg2898nx8n6c6eem6fc036vn0";
const hash = "62026660DAC6D7769966A36B13D5D11EA3183EF84DA0030F0967F0C273435044";
const amount = "104000000";

function responses(overrides = {}) {
  return {
    status: {
      result: {
        node_info: { network: "mechain_400-1" },
        sync_info: { latest_block_height: "5857527" }
      }
    },
    tx: {
      tx: { body: { messages: [{
        "@type": "/cosmos.bank.v1beta1.MsgSend",
        from_address: sender,
        to_address: recipient,
        amount: [{ denom: "umec", amount }]
      }] } },
      tx_response: { txhash: hash, height: "5857145", code: 0 }
    },
    ...overrides
  };
}

function fetchMock(data = responses()) {
  const calls = [];
  const fetchImpl = async (url, options) => {
    calls.push({ url, options });
    const body = url.endsWith("/status") ? data.status : data.tx;
    return { ok: true, status: 200, json: async () => body };
  };
  return { fetchImpl, calls };
}

test("direct-IP diagnostic checks the exact ME Testnet transfer but labels it untrusted HTTP evidence", async () => {
  const { fetchImpl, calls } = fetchMock();
  const result = await diagnoseMeTestnetHttp({
    txHash: hash,
    expectedSender: sender,
    expectedRecipient: recipient,
    expectedAmountBaseUnits: amount,
    fetchImpl
  });
  assert.equal(result.diagnosticOnly, true);
  assert.equal(result.transport.startsWith("HTTP (unencrypted"), true);
  assert.equal(result.chainId, "mechain_400-1");
  assert.equal(result.height, "5857145");
  assert.equal(result.confirmations, 383);
  assert.equal(result.allChecksPassed, true);
  assert.ok(Object.values(result.checks).every(Boolean));
  assert.equal(result.orderStatusChanged, false);
  assert.equal(result.payoutIntentCreated, false);
  assert.equal(result.payoutBroadcast, false);
  assert.equal(calls.length, 2);
  assert.ok(calls.some(call => call.url === "http://118.175.0.249:26657/status"));
  assert.ok(calls.some(call => call.url === "http://118.175.0.249:1317/cosmos/tx/v1beta1/txs/" + hash));
  assert.ok(calls.every(call => call.options.method === "GET"));
});

test("diagnostic reports mismatches as failed checks and never treats them as verified evidence", async () => {
  const data = responses();
  data.status.result.node_info.network = "me-chain";
  data.tx.tx.body.messages[0].amount[0].amount = "1";
  const { fetchImpl } = fetchMock(data);
  const result = await diagnoseMeTestnetHttp({
    txHash: hash, expectedSender: sender, expectedRecipient: recipient,
    expectedAmountBaseUnits: amount, fetchImpl
  });
  assert.equal(result.checks.chainId, false);
  assert.equal(result.checks.amount, false);
  assert.equal(result.allChecksPassed, false);
  assert.equal(result.diagnosticOnly, true);
  assert.equal(result.payoutBroadcast, false);
});

test("diagnostic rejects malformed inputs before any endpoint request", async () => {
  const { fetchImpl, calls } = fetchMock();
  await assert.rejects(diagnoseMeTestnetHttp({
    txHash: "bad", expectedSender: sender, expectedRecipient: recipient,
    expectedAmountBaseUnits: amount, fetchImpl
  }), /tx_hash_invalid/);
  assert.equal(calls.length, 0);
});

test("admin HTTP diagnostic route is read-only and leaves the existing order untouched", async () => {
  const order = {
    order_id: "ME-TN-existing-order",
    status: "AWAITING_MEC",
    expected_sender: sender,
    deposit_address: recipient,
    expected_mec_base_units: amount,
    source_tx_hash: null,
    payout_intent_status: null
  };
  const db = {
    prepare(sql) {
      return {
        bind(orderId) {
          return {
            async first() {
              assert.match(sql, /SELECT \* FROM me_testnet_orders WHERE order_id = \?/);
              return orderId === order.order_id ? order : null;
            }
          };
        }
      };
    }
  };
  const { fetchImpl } = fetchMock();
  const adminToken = "test-only-me-testnet-admin-token-with-32-bytes";
  const response = await gateway.fetch(new Request(
    "https://gateway.test/admin/me-testnet/orders/ME-TN-existing-order/diagnose-http",
    {
      method: "POST",
      headers: {
        authorization: "Bearer " + adminToken,
        "content-type": "application/json"
      },
      body: JSON.stringify({ txHash: hash })
    }
  ), {
    DB: db,
    ME_TESTNET_ADMIN_TOKEN: adminToken,
    ME_TESTNET_DIAGNOSTIC_FETCH: fetchImpl
  });
  const result = await response.json();
  assert.equal(response.status, 200);
  assert.equal(result.existingOrderStatus, "AWAITING_MEC");
  assert.equal(result.diagnostic.allChecksPassed, true);
  assert.equal(order.status, "AWAITING_MEC");
  assert.equal(order.source_tx_hash, null);
  assert.equal(order.payout_intent_status, null);
  assert.equal(result.diagnostic.orderStatusChanged, false);
  assert.equal(result.diagnostic.payoutIntentCreated, false);
  assert.equal(result.diagnostic.payoutBroadcast, false);
});

test("admin HTTP diagnostic route requires authorization", async () => {
  const response = await gateway.fetch(new Request(
    "https://gateway.test/admin/me-testnet/orders/ME-TN-existing-order/diagnose-http",
    { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ txHash: hash }) }
  ), {
    DB: { prepare() { throw new Error("database must not be accessed"); } },
    ME_TESTNET_ADMIN_TOKEN: "test-only-me-testnet-admin-token-with-32-bytes"
  });
  assert.equal(response.status, 401);
  assert.equal((await response.json()).error, "unauthorized");
});
