import test from "node:test";
import assert from "node:assert/strict";
import {
  createBuyMecOrderOnce,
  verifyAndRecordBscBuyPayment,
  verifyAndRecordManualMecBuyPayout
} from "../src/buy-order-store.js";

const meTreasury = "me1penezqay9fp9fl2y2we02za79jvz97lynscn6y";
const meCustomer = "me1pncwwke2r0lzavqknj7l85duv2kvxwj4e0dyjt";
const bscSender = "0x1111111111111111111111111111111111111111";
const bscTreasury = "0x29A6463B7B5c2865568714Efa0aB394CcE49C3F4";
const usdt = "0x55d398326f99059fF775485246999027B3197955";
const txHash = "0x" + "a".repeat(64);
const meHash = "B".repeat(64);
const amount = "10070000000000000000";

function makeRow(overrides = {}) {
  return {
    order_id: "BUY-MEC-TEST-001",
    idempotency_key: "buy-mec-idempotency-001",
    stablecoin_symbol: "USDT",
    stablecoin_contract_address: usdt.toLowerCase(),
    expected_stablecoin_base_units: amount,
    requested_mec_base_units: "100000000",
    locked_rate_cents: 1007,
    expected_bsc_sender_address: bscSender,
    expected_bsc_recipient_address: bscTreasury.toLowerCase(),
    expected_me_recipient_address: meCustomer,
    expected_me_payout_sender_address: meTreasury,
    status: "MENUNGGU_PEMBAYARAN",
    incoming_bsc_tx_hash: null,
    payout_me_tx_hash: null,
    ...overrides
  };
}

function fakeDb(initial = null, options = {}) {
  let row = initial;
  return {
    get row() { return row; },
    prepare(sql) {
      let values = [];
      return {
        bind(...args) { values = args; return this; },
        async first() {
          if (sql.includes("SELECT order_id FROM mec_buy_orders")) return null;
          if (sql.includes("WHERE idempotency_key")) return row?.idempotency_key === values[0] ? row : null;
          if (sql.includes("WHERE order_id")) return row?.order_id === values[0] ? row : null;
          return null;
        },
        async run() {
          if (sql.includes("INSERT INTO mec_buy_orders")) {
            row = {
              order_id: values[0], idempotency_key: values[1],
              stablecoin_symbol: values[2], stablecoin_contract_address: values[3],
              expected_stablecoin_base_units: values[4], requested_mec_base_units: values[5],
              locked_rate_cents: values[6], expected_bsc_sender_address: values[7],
              expected_bsc_recipient_address: values[8], expected_me_recipient_address: values[9],
              expected_me_payout_sender_address: values[10],
              created_at: values[11], updated_at: values[12], status: "MENUNGGU_PEMBAYARAN",
              incoming_bsc_tx_hash: null, payout_me_tx_hash: null
            };
            return { meta: { changes: 1 } };
          }
          if (sql.includes("UPDATE mec_buy_orders") && sql.includes("incoming_bsc_tx_hash")) {
            if (options.forceDuplicatePaymentTxHash) {
              throw new Error("UNIQUE constraint failed: mec_buy_orders.incoming_bsc_tx_hash");
            }
            if (!row || row.status !== "MENUNGGU_PEMBAYARAN" || row.incoming_bsc_tx_hash) return { meta: { changes: 0 } };
            Object.assign(row, {
              incoming_bsc_tx_hash: values[0], incoming_bsc_sender: values[1],
              incoming_bsc_recipient: values[2], incoming_bsc_amount_base_units: values[3],
              incoming_bsc_block_number: values[4], incoming_bsc_block_hash: values[5], incoming_bsc_confirmations: values[6],
              incoming_bsc_verified_at: values[7], status: "PEMBAYARAN_TERVERIFIKASI"
            });
            return { meta: { changes: 1 } };
          }
          return { meta: { changes: 0 } };
        }
      };
    },
    async batch(statements) {
      assert.equal(statements.length, 2);
      if (options.forceDuplicatePayoutTxHash) {
        throw new Error("UNIQUE constraint failed: mec_buy_orders.payout_me_tx_hash");
      }
      return [{ meta: { changes: 1 } }, { meta: { changes: 1 } }];
    }
  };
}

function mockBsc({ transferAmount = BigInt(amount), sender = bscSender } = {}) {
  const blockHash = "0x" + "b".repeat(64);
  const transferTopic = "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef";
  const topic = address => "0x" + address.slice(2).toLowerCase().padStart(64, "0");
  const receipt = {
    transactionHash: txHash, status: "0x1", blockNumber: "0x64", blockHash,
    logs: [{
      address: usdt, topics: [transferTopic, topic(sender), topic(bscTreasury)],
      data: "0x" + transferAmount.toString(16).padStart(64, "0")
    }]
  };
  const transaction = { hash: txHash, from: sender, to: usdt, blockNumber: "0x64", blockHash };
  return async (_url, init) => {
    const req = JSON.parse(init.body);
    const result = req.method === "eth_chainId" ? "0x38"
      : req.method === "eth_getTransactionReceipt" ? receipt
      : req.method === "eth_getTransactionByHash" ? transaction
      : req.method === "eth_blockNumber" ? "0x70"
      : req.method === "eth_getBlockByNumber" ? { number: "0x64", hash: blockHash }
      : null;
    return { ok: true, json: async () => ({ result }) };
  };
}

function mockMePayout() {
  const payload = {
    tx: { body: { messages: [{
      "@type": "/cosmos.bank.v1beta1.MsgSend",
      from_address: meTreasury,
      to_address: meCustomer,
      amount: [{ denom: "umec", amount: "100000000" }]
    }] } },
    tx_response: { code: 0, txhash: meHash, height: "123456" }
  };
  return async (url) => url.endsWith("/node_info")
    ? { ok: true, status: 200, json: async () => ({ default_node_info: { network: "me-chain" } }) }
    : { ok: true, status: 200, json: async () => payload };
}

test("creates a Buy MEC order with a locked stablecoin quote and idempotent replay", async () => {
  const db = fakeDb();
  const input = {
    orderId: "BUY-MEC-TEST-001", requestedMecBaseUnits: "100000000",
    stablecoinSymbol: "USDT", expectedBscSenderAddress: bscSender,
    expectedMeRecipientAddress: meCustomer, expectedMePayoutSenderAddress: meTreasury, priceCents: 1007
  };
  const first = await createBuyMecOrderOnce(db, input, "buy-mec-idempotency-001", "2026-12-17T14:00:00.000Z");
  assert.equal(first.created, true);
  assert.equal(first.order.expected_stablecoin_base_units, amount);
  const replay = await createBuyMecOrderOnce(db, { ...input, priceCents: 1099 }, "buy-mec-idempotency-001", "2026-12-17T15:00:00.000Z");
  assert.equal(replay.created, false);
  assert.equal(replay.order.expected_stablecoin_base_units, amount);
});

test("verifies exact BSC stablecoin payment and records immutable evidence", async () => {
  const db = fakeDb(makeRow());
  const result = await verifyAndRecordBscBuyPayment(db, {
    orderId: "BUY-MEC-TEST-001", txHash, rpcUrl: "https://bsc-rpc.example",
    fetchImpl: mockBsc(), verifiedAt: "2026-12-17T14:10:00.000Z"
  });
  assert.equal(result.verified, true);
  assert.equal(result.status, "PEMBAYARAN_TERVERIFIKASI");
  assert.equal(db.row.incoming_bsc_tx_hash, txHash);
  assert.equal(db.row.incoming_bsc_amount_base_units, amount);
  assert.equal(db.row.incoming_bsc_block_hash, "0x" + "b".repeat(64));
});

test("does not record an incorrect BSC payment amount", async () => {
  const db = fakeDb(makeRow());
  const result = await verifyAndRecordBscBuyPayment(db, {
    orderId: "BUY-MEC-TEST-001", txHash, rpcUrl: "https://bsc-rpc.example",
    fetchImpl: mockBsc({ transferAmount: BigInt(amount) - 1n })
  });
  assert.equal(result.verified, false);
  assert.equal(db.row.incoming_bsc_tx_hash, null);
});

test("classifies a BSC payment TxHash already assigned to another order as a hard conflict", async () => {
  const db = fakeDb(makeRow(), { forceDuplicatePaymentTxHash: true });
  await assert.rejects(
    verifyAndRecordBscBuyPayment(db, {
      orderId: "BUY-MEC-TEST-001", txHash, rpcUrl: "https://bsc-rpc.example",
      fetchImpl: mockBsc()
    }),
    /BUY_PAYMENT_TX_HASH_ALREADY_USED/
  );
  assert.equal(db.row.incoming_bsc_tx_hash, null);
  assert.equal(db.row.status, "MENUNGGU_PEMBAYARAN");
});

test("verifies a manually sent ME MEC payout before marking Buy MEC complete", async () => {
  const db = fakeDb(makeRow({ status: "PEMBAYARAN_TERVERIFIKASI", incoming_bsc_tx_hash: txHash }));
  const result = await verifyAndRecordManualMecBuyPayout(db, {
    orderId: "BUY-MEC-TEST-001", txHash: meHash,
    restUrl: "https://mainnet-rest.example.org", allowedRestHost: "mainnet-rest.example.org", fetchImpl: mockMePayout(),
    confirmedAt: "2026-12-17T14:20:00.000Z"
  });
  assert.equal(result.confirmed, true);
  assert.equal(result.status, "SELESAI");
});


test("classifies an ME MEC payout TxHash already assigned to another order as a hard conflict", async () => {
  const db = fakeDb(makeRow({
    status: "PEMBAYARAN_TERVERIFIKASI",
    incoming_bsc_tx_hash: txHash
  }), { forceDuplicatePayoutTxHash: true });
  await assert.rejects(
    verifyAndRecordManualMecBuyPayout(db, {
      orderId: "BUY-MEC-TEST-001", txHash: meHash,
      restUrl: "https://mainnet-rest.example.org",
      allowedRestHost: "mainnet-rest.example.org",
      expectedSender: meTreasury,
      fetchImpl: mockMePayout()
    }),
    /BUY_MEC_PAYOUT_TX_HASH_ALREADY_USED/
  );
  assert.equal(db.row.status, "PEMBAYARAN_TERVERIFIKASI");
  assert.equal(db.row.payout_me_tx_hash, null);
});
