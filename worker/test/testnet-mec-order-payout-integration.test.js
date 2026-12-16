import test from "node:test";
import assert from "node:assert/strict";
import gateway from "../src/testnet/me-order-gateway.js";
import payoutWorker from "../src/testnet/index.js";
import {
  ME_TESTNET_CHAIN_ID, ME_TESTNET_DENOM, ME_TESTNET_REST_URL
} from "../src/testnet/me-testnet-verifier.js";

const secret = "test-only-shared-secret-used-by-both-test-workers-123";
const adminToken = "test-only-admin-token-for-me-testnet-gateway-123";
const sender = "me1pncwwke2r0lzavqknj7l85duv2kvxwj4e0dyjt";
const deposit = "me1tj4ycvkunqw4wvg2898nx8n6c6eem6fc036vn0";
const txHash = "D".repeat(64);
const orderInput = {
  orderId: "ME-E2E-ORDER-0001",
  idempotencyKey: "me-e2e-idempotency-0001",
  expectedSender: sender,
  payoutRecipient: "0x1111111111111111111111111111111111111111",
  expectedMecBaseUnits: "1040000",
  lockedUsdtBaseUnits: "10070000000000000000"
};

class GatewayD1 {
  constructor(orders = new Map()) {
    this.orders = orders;
    this.keys = new Map();
    this.intents = new Map();
    this.cancellations = new Map();
  }
  prepare(sql) {
    return { bind: (...v) => ({
      first: async () => sql.includes("FROM me_testnet_order_cancellations")
        ? this.cancellations.get(v[0]) || null
        : sql.includes("FROM me_testnet_payout_intents WHERE order_id = ?")
        ? this.intents.get(v[0]) || null
        : sql.includes("lower(o.expected_sender)") || sql.includes("lower(expected_sender)")
        ? [...this.orders.values()].find(row => row.expected_sender.toLowerCase() === v[0].toLowerCase() &&
            ["AWAITING_MEC", "MEC_VERIFIED", "REVIEW"].includes(row.status)) || null
        : sql.includes("idempotency_key = ? OR order_id = ?")
          ? this.keys.get(v[0]) || this.orders.get(v[1]) || null
          : this.orders.get(v[0]) || null,
      run: async () => {
        if (sql.includes("INSERT INTO me_testnet_orders")) {
          const [id,key,network,from,to,mec,recipient,usdt,created,updated] = v;
          if (this.orders.has(id) || this.keys.has(key)) return { meta: { changes: 0 } };
          const row = {
            order_id:id,idempotency_key:key,source_network_id:network,
            expected_sender:from,deposit_address:to,expected_mec_base_units:mec,
            payout_recipient:recipient,locked_usdt_base_units:usdt,
            status:"AWAITING_MEC",source_tx_hash:null,verified_mec_base_units:null,
            source_height:null,source_evidence_json:null,payout_intent_status:null,
            created_at:created,updated_at:updated
          };
          this.orders.set(id,row); this.keys.set(key,row);
          return { meta: { changes: 1 } };
        }
        if (sql.includes("UPDATE me_testnet_orders SET status = 'MEC_VERIFIED'")) {
          const [hash,amount,height,evidence,updated,id,sameHash] = v;
          const row = this.orders.get(id);
          if (!row || this.cancellations.has(id) || !["AWAITING_MEC","MEC_VERIFIED"].includes(row.status) ||
              (row.source_tx_hash && row.source_tx_hash !== sameHash)) return { meta: { changes: 0 } };
          Object.assign(row,{status:"MEC_VERIFIED",source_tx_hash:hash,
            verified_mec_base_units:amount,source_height:height,
            source_evidence_json:evidence,updated_at:updated});
          return { meta: { changes: 1 } };
        }
        if (sql.includes("UPDATE me_testnet_orders SET status = 'PAYOUT_QUEUED'")) {
          const [updated,id,hash] = v;
          const row = this.orders.get(id);
          if (!row || row.source_tx_hash !== hash || row.status !== "MEC_VERIFIED") return { meta: { changes: 0 } };
          Object.assign(row,{status:"PAYOUT_QUEUED",payout_intent_status:"QUEUED",updated_at:updated});
          return { meta: { changes: 1 } };
        }
        throw new Error("unexpected gateway SQL: " + sql);
      }
    })};
  }
}

class PayoutD1 {
  constructor(orders = new Map()) {
    this.orders = orders;
    this.nonces = new Set();
    this.intents = new Map();
    this.hashes = new Set();
  }
  prepare(sql) {
    return { bind: (...v) => ({
      run: async () => {
        if (sql.includes("INSERT INTO me_testnet_service_nonces")) {
          if (this.nonces.has(v[0])) return { meta: { changes: 0 } };
          this.nonces.add(v[0]); return { meta: { changes: 1 } };
        }
        if (sql.includes("INSERT INTO me_testnet_payout_intents")) {
          const [id,hash,network,sender,deposit,sourceAmount,recipient,amount,created,updated] = v;
          if (this.intents.has(id)) return { meta: { changes: 0 } };
          if (this.hashes.has(hash)) throw new Error("UNIQUE constraint failed");
          this.hashes.add(hash);
          this.intents.set(id,{order_id:id,source_tx_hash:hash,source_network_id:network,
            source_sender:sender,source_deposit_address:deposit,
            source_amount_base_units:sourceAmount,recipient,amount_base_units:amount,
            status:"QUEUED",created_at:created,updated_at:updated});
          return { meta: { changes: 1 } };
        }
        throw new Error("unexpected payout SQL: " + sql);
      },
      first: async () => sql.includes("SELECT * FROM me_testnet_orders")
        ? this.orders.get(v[0]) || null
        : this.intents.get(v[0]) || null
    })};
  }
}

function meFetch(url) {
  return Promise.resolve({
    ok: true, status: 200,
    json: async () => url.endsWith("/status")
      ? { result: { node_info: { network: ME_TESTNET_CHAIN_ID }, sync_info: { latest_block_height: "102" } } }
      : {
          tx: { body: { messages: [{
            "@type": "/cosmos.bank.v1beta1.MsgSend",
            from_address: sender, to_address: deposit,
            amount: [{ denom: ME_TESTNET_DENOM, amount: orderInput.expectedMecBaseUnits }]
          }] } },
          tx_response: { txhash: txHash, height: "100", code: 0 }
        }
  });
}

test("ME Testnet order -> verified deposit -> HMAC handoff -> queued BSC intent; no payout is signed", async () => {
  const sharedOrders = new Map();
  const gatewayDb = new GatewayD1(sharedOrders);
  const payoutDb = new PayoutD1(sharedOrders);
  gatewayDb.intents = payoutDb.intents;
  const payoutEnv = {
    DB: payoutDb,
    ME_TESTNET_PAYOUT_HMAC_SECRET: secret,
    ME_TESTNET_DEPOSIT_ADDRESS: deposit,
    TESTNET_TOKEN_DECIMALS: "18",
    TESTNET_MAX_PAYOUT_AMOUNT: "100",
    TESTNET_PAYOUT_ENABLED: "false",
    TESTNET_AUTO_PAYOUT_ENABLED: "false",
    ME_TESTNET_FETCH: meFetch
  };
  let handoffCalls = 0;
  const gatewayEnv = {
    DB: gatewayDb,
    ME_TESTNET_ADMIN_TOKEN: adminToken,
    ME_TESTNET_DEPOSIT_ADDRESS: deposit,
    ME_TESTNET_MIN_CONFIRMATIONS: "3",
    ME_TESTNET_PAYOUT_HMAC_SECRET: secret,
    TESTNET_PAYOUT_INTENT_URL: "https://elsglobal-bsc-testnet-payout.ekaslhantue.workers.dev/internal/testnet/mec-payout-intents",
    ME_TESTNET_FETCH: meFetch,
    TESTNET_PAYOUT_FETCH: async (url, init) => {
      handoffCalls += 1;
      const response = await payoutWorker.fetch(new Request(url, init), payoutEnv);
      if (handoffCalls === 1) {
        // The inbox commits the QUEUED intent, but the gateway loses the
        // response. The next request must recover through a fresh-nonce,
        // idempotent handoff rather than creating a second intent.
        await response.text();
        throw new Error("simulated_response_lost_after_inbox_commit");
      }
      return response;
    }
  };

  const create = await gateway.fetch(new Request("https://me-gateway.example/admin/me-testnet/orders", {
    method: "POST",
    headers: { authorization: "Bearer " + adminToken, "content-type": "application/json" },
    body: JSON.stringify(orderInput)
  }), gatewayEnv);
  assert.equal(create.status, 201);
  assert.equal((await create.json()).status, "AWAITING_MEC");

  const verify = await gateway.fetch(new Request(
    "https://me-gateway.example/admin/me-testnet/orders/ME-E2E-ORDER-0001/verify", {
      method: "POST",
      headers: { authorization: "Bearer " + adminToken, "content-type": "application/json" },
      body: JSON.stringify({ txHash })
    }), gatewayEnv);
  const result = await verify.json();

  assert.equal(verify.status, 202);
  assert.equal(result.status, "MEC_VERIFIED");
  assert.equal(result.payoutIntentStatus, "PENDING_DELIVERY");
  assert.equal(gatewayDb.orders.get(orderInput.orderId).status, "MEC_VERIFIED");
  assert.equal(payoutDb.intents.size, 1);
  assert.equal(payoutDb.intents.get(orderInput.orderId).status, "QUEUED",
    "the inbox committed the intent even though its response was lost");
  assert.equal(payoutDb.intents.get(orderInput.orderId).source_tx_hash, txHash);
  assert.equal(payoutDb.intents.get(orderInput.orderId).amount_base_units, orderInput.lockedUsdtBaseUnits);
  assert.equal(payoutDb.nonces.size, 1);
  assert.equal(handoffCalls, 1);

  const retry = await gateway.fetch(new Request(
    "https://me-gateway.example/admin/me-testnet/orders/ME-E2E-ORDER-0001/verify", {
      method: "POST",
      headers: { authorization: "Bearer " + adminToken, "content-type": "application/json" },
      body: JSON.stringify({ txHash })
    }), gatewayEnv);
  assert.equal(retry.status, 202);
  assert.equal((await retry.json()).status, "PAYOUT_QUEUED");
  assert.equal(gatewayDb.orders.get(orderInput.orderId).status, "PAYOUT_QUEUED");
  assert.equal(handoffCalls, 3, "retry repeats the idempotent intent handoff and then attempts the separately gated automatic trigger");
  assert.equal(payoutDb.intents.size, 1, "idempotent retry does not duplicate the intent");
  assert.equal(payoutDb.nonces.size, 2, "each authenticated delivery uses a fresh nonce");
});
