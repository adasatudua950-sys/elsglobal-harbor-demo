import test from "node:test";
import assert from "node:assert/strict";
import { createOrderOnce, recordIncomingTransfer, recordPayoutSubmitted, confirmPayout } from "../src/order-store.js";

const order = {
  orderId: "ORD-STORE-0001",
  payoutRecipientAddress: "0x" + "1".repeat(40),
  expectedMeSenderAddress: "me1pncwwke2r0lzavqknj7l85duv2kvxwj4e0dyjt",
  requestedMecBaseUnits: "1000000",
  feeMecBaseUnits: "40000",
  expectedTotalMecBaseUnits: "1040000",
  lockedUsdtBaseUnits: "10070000000000000000",
  lockedRate: "10.07",
  quoteCreatedAt: "2026-12-10T00:00:00.000Z"
};

function fakeDb({ throwUniqueOnIncoming = false } = {}) {
  const rows = new Map();
  const usedIncoming = new Set();
  const usedPayout = new Set();
  return {
    prepare(sql) {
      let values = [];
      return {
        bind(...args) { values = args; return this; },
        async run() {
          if (sql.includes("INSERT INTO mec_usdt_orders")) {
            const [orderId, key, recipient, meSender, requested, fee, total, usdt, rate, quoteAt, createdAt, updatedAt] = values;
            if (rows.has(key)) return { meta: { changes: 0 } };
            rows.set(key, {
              order_id: orderId, idempotency_key: key, payout_recipient_address: recipient, expected_me_sender_address: meSender,
              requested_mec_base_units: requested, fee_mec_base_units: fee,
              expected_total_mec_base_units: total, locked_usdt_base_units: usdt,
              locked_rate: rate, quote_created_at: quoteAt, created_at: createdAt,
              updated_at: updatedAt, status: "MENUNGGU_PEMBAYARAN",
              incoming_mec_tx_hash: null, payout_usdt_tx_hash: null
            });
            return { meta: { changes: 1 } };
          }
          if (sql.includes("UPDATE mec_usdt_orders") && sql.includes("incoming_mec_tx_hash = ?")) {
            const [hash, sender, amount, verifiedAt, status, updatedAt, id] = values;
            const row = [...rows.values()].find(x => x.order_id === id);
            if (throwUniqueOnIncoming && usedIncoming.has(hash)) {
              throw new Error("UNIQUE constraint failed: mec_usdt_orders.incoming_mec_tx_hash");
            }
            if (!row || row.incoming_mec_tx_hash || !["MENUNGGU_PEMBAYARAN","MENUNGGU_VERIFIKASI"].includes(row.status) || usedIncoming.has(hash)) return { meta: { changes: 0 } };
            row.incoming_mec_tx_hash = hash; row.incoming_sender = sender; row.actual_mec_base_units = amount; row.incoming_verified_at = verifiedAt; row.status = status; row.updated_at = updatedAt; usedIncoming.add(hash);
            return { meta: { changes: 1 } };
          }
          if (sql.includes("UPDATE mec_usdt_orders") && sql.includes("SET payout_usdt_tx_hash = ?")) {
            const [hash, amount, submittedAt, updatedAt, id, expectedAmount] = values;
            const row = [...rows.values()].find(x => x.order_id === id);
            if (!row || row.status !== "TERVERIFIKASI" || row.payout_usdt_tx_hash || usedPayout.has(hash) || row.locked_usdt_base_units !== expectedAmount) return { meta: { changes: 0 } };
            row.payout_usdt_tx_hash = hash; row.payout_usdt_base_units = amount; row.payout_submitted_at = submittedAt; row.updated_at = updatedAt; row.status = "PAYOUT_DIPROSES"; usedPayout.add(hash);
            return { meta: { changes: 1 } };
          }
          if (sql.includes("SET payout_confirmed_at = ?")) {
            const [confirmedAt, updatedAt, id, hash] = values;
            const row = [...rows.values()].find(x => x.order_id === id);
            if (!row || row.status !== "PAYOUT_DIPROSES" || row.payout_usdt_tx_hash !== hash) return { meta: { changes: 0 } };
            row.payout_confirmed_at = confirmedAt; row.updated_at = updatedAt; row.status = "SELESAI";
            return { meta: { changes: 1 } };
          }
          throw new Error("Unexpected SQL in fake D1");
        },
        async first() {
          if (sql.includes("WHERE order_id = ?")) {
            const row = [...rows.values()].find(x => x.order_id === values[0]);
            if (!row) return null;
            if (sql.includes("payout_usdt_tx_hash")) return {
              payout_usdt_tx_hash: row.payout_usdt_tx_hash,
              payout_usdt_base_units: row.payout_usdt_base_units,
              payout_recipient_address: row.payout_recipient_address,
              status: row.status
            };
            return { expected_total_mec_base_units: row.expected_total_mec_base_units, expected_me_sender_address: row.expected_me_sender_address };
          }
          const row = [...rows.values()].find(x => x.idempotency_key === values[0]);
          return row ? { ...row } : null;
        }
      };
    }
  };
}

async function makeVerifiedPayout(db, idempotencyKey = "checkout-key-0003") {
  await createOrderOnce(db, order, idempotencyKey);
  await recordIncomingTransfer(db, {
    orderId: order.orderId, txHash: "b".repeat(64), sender: order.expectedMeSenderAddress,
    actualMecBaseUnits: "1040000", status: "TERVERIFIKASI",
    verifiedAt: "2026-12-10T01:00:00.000Z"
  });
  await recordPayoutSubmitted(db, {
    orderId: order.orderId, txHash: "0x" + "c".repeat(64),
    amountBaseUnits: "10070000000000000000", submittedAt: "2026-12-10T01:02:00.000Z"
  });
}

test("order creation is idempotent and preserves the first quote snapshot", async () => {
  const db = fakeDb();
  const first = await createOrderOnce(db, order, "checkout-key-0001", "2026-12-10T01:00:00.000Z");
  const retry = await createOrderOnce(db, order, "checkout-key-0001", "2026-12-10T02:00:00.000Z");
  assert.equal(first.created, true);
  assert.equal(retry.created, false);
  assert.equal(first.order.locked_usdt_base_units, "10070000000000000000");
  assert.equal(retry.order.created_at, first.order.created_at);
  const retryAfterPriceChange = await createOrderOnce(db, {
    ...order, orderId: "ORD-RETRY-GENERATED", quoteCreatedAt: "2026-12-11T00:00:00.000Z",
    lockedUsdtBaseUnits: "10080000000000000000", lockedRate: "10.08"
  }, "checkout-key-0001", "2026-12-11T00:00:00.000Z");
  assert.equal(retryAfterPriceChange.created, false);
  assert.equal(retryAfterPriceChange.order.order_id, order.orderId);
  assert.equal(retryAfterPriceChange.order.locked_rate, "10.07");
  await assert.rejects(
    createOrderOnce(db, { ...order, feeMecBaseUnits: "50000", expectedTotalMecBaseUnits: "1050000" }, "checkout-key-0001"),
    /IDEMPOTENCY_KEY_REUSED_WITH_DIFFERENT_QUOTE/
  );
});

test("incoming MEC transaction is recorded once and keeps underpayment status", async () => {
  const db = fakeDb();
  await createOrderOnce(db, order, "checkout-key-0002");
  const result = await recordIncomingTransfer(db, {
    orderId: order.orderId, txHash: "a".repeat(64), sender: order.expectedMeSenderAddress,
    actualMecBaseUnits: "1000000", status: "JUMLAH_KURANG",
    verifiedAt: "2026-12-10T01:00:00.000Z"
  });
  assert.equal(result.status, "JUMLAH_KURANG");
  await assert.rejects(recordIncomingTransfer(db, {
    orderId: order.orderId, txHash: "a".repeat(64), sender: order.expectedMeSenderAddress,
    actualMecBaseUnits: "1000000", status: "JUMLAH_KURANG",
    verifiedAt: "2026-12-10T01:01:00.000Z"
  }), /ORDER_NOT_ELIGIBLE_OR_TX_ALREADY_USED/);
});

test("does not allow a short MEC payment to be recorded as fully verified", async () => {
  const db = fakeDb();
  await createOrderOnce(db, order, "checkout-key-short-guard");
  await assert.rejects(recordIncomingTransfer(db, {
    orderId: order.orderId, txHash: "f".repeat(64), sender: order.expectedMeSenderAddress,
    actualMecBaseUnits: "1000000", status: "TERVERIFIKASI",
    verifiedAt: "2026-12-10T01:00:00.000Z"
  }), /VERIFIED_STATUS_REQUIRES_EXACT_MEC_AMOUNT/);
});

test("does not allow an overpayment to be marked fully verified", async () => {
  const db = fakeDb();
  await createOrderOnce(db, order, "checkout-key-overpay-guard");
  await assert.rejects(recordIncomingTransfer(db, {
    orderId: order.orderId, txHash: "8".repeat(64), sender: order.expectedMeSenderAddress,
    actualMecBaseUnits: "1040001", status: "TERVERIFIKASI",
    verifiedAt: "2026-12-10T01:00:00.000Z"
  }), /VERIFIED_STATUS_REQUIRES_EXACT_MEC_AMOUNT/);
});

test("overpayment can only be stored for manual review", async () => {
  const db = fakeDb();
  await createOrderOnce(db, order, "checkout-key-overpay-review");
  const result = await recordIncomingTransfer(db, {
    orderId: order.orderId, txHash: "7".repeat(64), sender: order.expectedMeSenderAddress,
    actualMecBaseUnits: "1040001", status: "PERLU_PENINJAUAN",
    verifiedAt: "2026-12-10T01:00:00.000Z"
  });
  assert.equal(result.status, "PERLU_PENINJAUAN");
});

test("does not allow a full MEC payment to be mislabeled as underpayment", async () => {
  const db = fakeDb();
  await createOrderOnce(db, order, "checkout-key-full-guard");
  await assert.rejects(recordIncomingTransfer(db, {
    orderId: order.orderId, txHash: "9".repeat(64), sender: order.expectedMeSenderAddress,
    actualMecBaseUnits: "1040000", status: "JUMLAH_KURANG",
    verifiedAt: "2026-12-10T01:00:00.000Z"
  }), /UNDERPAYMENT_STATUS_REQUIRES_SHORT_MEC_AMOUNT/);
});

test("rejects payout amount that differs from the immutable quote", async () => {
  const db = fakeDb();
  await createOrderOnce(db, order, "checkout-key-amount-guard");
  await recordIncomingTransfer(db, {
    orderId: order.orderId, txHash: "d".repeat(64), sender: order.expectedMeSenderAddress,
    actualMecBaseUnits: "1040000", status: "TERVERIFIKASI",
    verifiedAt: "2026-12-10T01:00:00.000Z"
  });
  await assert.rejects(recordPayoutSubmitted(db, {
    orderId: order.orderId, txHash: "0x" + "e".repeat(64),
    amountBaseUnits: "10070001", submittedAt: "2026-12-10T01:02:00.000Z"
  }), /ORDER_NOT_ELIGIBLE_OR_PAYOUT_ALREADY_RECORDED/);
});

test("payout completion independently verifies the BSC receipt and ignores caller-supplied proof", async () => {
  const db = fakeDb();
  await makeVerifiedPayout(db);
  const txHash = "0x" + "c".repeat(64);
  const treasury = "0x29A6463B7B5c2865568714Efa0aB394CcE49C3F4";
  const token = "0x55d398326f99059fF775485246999027B3197955";
  const transferTopic = "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef";
  const indexed = (address) => "0x" + address.slice(2).toLowerCase().padStart(64, "0");
  const amountHex = "0x" + BigInt(order.lockedUsdtBaseUnits).toString(16).padStart(64, "0");
  const mockRpc = (recipient) => async (_url, init) => {
    const { method } = JSON.parse(init.body);
    const values = {
      eth_chainId: "0x38",
      eth_getTransactionReceipt: {
        transactionHash: txHash, status: "0x1", blockNumber: "0x64",
        logs: [{
          address: token,
          topics: [transferTopic, indexed(treasury), indexed(recipient)],
          data: amountHex
        }]
      },
      eth_getTransactionByHash: { hash: txHash, from: treasury, to: token },
      eth_blockNumber: "0x70"
    };
    return { ok: true, status: 200, json: async () => ({ jsonrpc: "2.0", id: 1, result: values[method] }) };
  };
  await assert.rejects(confirmPayout(db, {
    orderId: order.orderId, txHash, confirmedAt: "2026-12-10T01:03:00.000Z",
    receiptVerification: { verified: true, txHash, recipient: order.payoutRecipientAddress, amountBaseUnits: order.lockedUsdtBaseUnits }
  }), /BSC_RPC_URL/);
  await assert.rejects(confirmPayout(db, {
    orderId: order.orderId, txHash, confirmedAt: "2026-12-10T01:03:00.000Z",
    rpcUrl: "https://bsc-dataseed.bnbchain.org", tokenAddress: token, treasuryAddress: treasury,
    fetchImpl: mockRpc("0x" + "2".repeat(40))
  }), /BSC_PAYOUT_NOT_CONFIRMED/);
  const result = await confirmPayout(db, {
    orderId: order.orderId, txHash, confirmedAt: "2026-12-10T01:04:00.000Z",
    rpcUrl: "https://bsc-dataseed.bnbchain.org", tokenAddress: token, treasuryAddress: treasury,
    fetchImpl: mockRpc(order.payoutRecipientAddress)
  });
  assert.equal(result.status, "SELESAI");
  assert.equal(result.verification.verified, true);
  assert.equal(result.verification.amountBaseUnits, order.lockedUsdtBaseUnits);
});

test("rejects an incoming MEC transfer whose sender differs from the order-bound ME wallet", async () => {
  const db = fakeDb();
  await createOrderOnce(db, order, "checkout-key-sender-guard");
  await assert.rejects(recordIncomingTransfer(db, {
    orderId: order.orderId, txHash: "a".repeat(64), sender: "me1tj4ycvkunqw4wvg2898nx8n6c6eem6fc036vn0",
    actualMecBaseUnits: "1040000", status: "TERVERIFIKASI",
    verifiedAt: "2026-12-10T01:00:00.000Z"
  }), /INCOMING_MEC_SENDER_DOES_NOT_MATCH_ORDER/);
});


test("normalizes a D1 UNIQUE collision on incoming MEC TxHash", async () => {
  const db = fakeDb({ throwUniqueOnIncoming: true });
  const secondOrder = { ...order, orderId: "ORD-STORE-0002" };
  await createOrderOnce(db, order, "checkout-key-duplicate-1");
  await createOrderOnce(db, secondOrder, "checkout-key-duplicate-2");
  const tx = {
    txHash: "f".repeat(64), sender: order.expectedMeSenderAddress,
    actualMecBaseUnits: "1040000", status: "TERVERIFIKASI",
    verifiedAt: "2026-12-10T01:00:00.000Z"
  };
  await recordIncomingTransfer(db, { orderId: order.orderId, ...tx });
  await assert.rejects(
    recordIncomingTransfer(db, { orderId: secondOrder.orderId, ...tx }),
    /INCOMING_MEC_TX_HASH_ALREADY_USED/
  );
});
