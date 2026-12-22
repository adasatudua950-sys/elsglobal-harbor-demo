import test from "node:test";
import assert from "node:assert/strict";
import { createOrderOnce, recordIncomingTransfer, recordPayoutSubmitted, confirmPayout } from "../src/order-store.js";

const order = {
  orderId: "ORD-STORE-0001",
  payoutRecipientAddress: "0x" + "1".repeat(40),
  expectedMeSenderAddress: "me1pncwwke2r0lzavqknj7l85duv2kvxwj4e0dyjt",
  requestedMecBaseUnits: "100000000",
  feeMecBaseUnits: "4000000",
  expectedTotalMecBaseUnits: "104000000",
  lockedUsdtBaseUnits: "10070000000000000000",
  lockedRate: "10.07",
  quoteCreatedAt: "2026-12-10T00:00:00.000Z"
};

function fakeDb({ throwUniqueOnIncoming = false, raceTransferOnSecondLookup = null, failPostInsertRead = false } = {}) {
  const rows = new Map();
  const totals = new Map();
  const transfers = new Map();
  const usedPayout = new Set();
  let incomingLookupCount = 0;
  let failNextPostInsertRead = failPostInsertRead;
  return {
    prepare(sql) {
      let values = [];
      return {
        bind(...args) { values = args; return this; },
        async run() {
          if (sql.includes("INSERT INTO mec_usdt_orders")) {
            const [orderId, key, recipient, meSender, requested, fee, total, usdt, rate, quoteAt, createdAt, updatedAt] = values;
            if (rows.has(key)) return { meta: { changes: 0 } };
            const activeSender = [...rows.values()].some(row =>
              row.expected_me_sender_address.toLowerCase() === meSender.toLowerCase() &&
              ["MENUNGGU_PEMBAYARAN", "MENUNGGU_VERIFIKASI", "JUMLAH_KURANG"].includes(row.status)
            );
            if (activeSender) throw new Error("UNIQUE constraint failed: index 'idx_mec_usdt_one_active_order_per_sender'");
            const row = {
              order_id: orderId, idempotency_key: key, payout_recipient_address: recipient, expected_me_sender_address: meSender,
              requested_mec_base_units: requested, fee_mec_base_units: fee,
              expected_total_mec_base_units: total, locked_usdt_base_units: usdt,
              locked_rate: rate, quote_created_at: quoteAt, created_at: createdAt,
              updated_at: updatedAt, status: "MENUNGGU_PEMBAYARAN",
              incoming_mec_tx_hash: null, incoming_sender: null, actual_mec_base_units: null,
              incoming_verified_at: null, payout_usdt_tx_hash: null
            };
            rows.set(key, row);
            totals.set(orderId, { total_mec_base_units: "0", version: 0 });
            return { meta: { changes: 1 } };
          }
          if (sql.includes("INSERT INTO mec_usdt_incoming_transfers")) {
            const [hash, id, sender, recipient, amount, denom, network, height, verifiedAt, expectedVersion, totalAfter] = values;
            const row = [...rows.values()].find(x => x.order_id === id);
            const total = totals.get(id);
            if (transfers.has(hash) || (throwUniqueOnIncoming && hash)) {
              if (transfers.has(hash)) throw new Error("UNIQUE constraint failed: mec_usdt_incoming_transfers.tx_hash");
            }
            if (!row || !total || total.version !== expectedVersion) throw new Error("RECEIPT_TOTAL_VERSION_CONFLICT_OR_ORDER_NOT_ELIGIBLE");
            if (!["MENUNGGU_PEMBAYARAN", "MENUNGGU_VERIFIKASI", "JUMLAH_KURANG"].includes(row.status)) throw new Error("RECEIPT_TOTAL_VERSION_CONFLICT_OR_ORDER_NOT_ELIGIBLE");
            if (row.expected_me_sender_address.toLowerCase() !== sender.toLowerCase()) throw new Error("RECEIPT_TOTAL_VERSION_CONFLICT_OR_ORDER_NOT_ELIGIBLE");
            transfers.set(hash, { order_id: id, amount_mec_base_units: amount, sender, recipient, denom, network_id: network, height, verified_at: verifiedAt });
            total.total_mec_base_units = totalAfter;
            total.version++;
            if (!row.incoming_mec_tx_hash) {
              row.incoming_mec_tx_hash = hash;
              row.incoming_sender = sender;
              row.actual_mec_base_units = amount;
              row.incoming_verified_at = verifiedAt;
            }
            const actual = BigInt(totalAfter), required = BigInt(row.expected_total_mec_base_units);
            row.status = actual < required ? "JUMLAH_KURANG" : actual === required ? "TERVERIFIKASI" : "PERLU_PENINJAUAN";
            row.updated_at = verifiedAt;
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
          throw new Error("Unexpected SQL in fake D1: " + sql);
        },
        async first() {
          if (sql.includes("FROM mec_usdt_incoming_transfers WHERE tx_hash")) {
            incomingLookupCount++;
            if (raceTransferOnSecondLookup && incomingLookupCount === 2) {
              const injected = raceTransferOnSecondLookup;
              const row = [...rows.values()].find(x => x.order_id === injected.orderId);
              const total = totals.get(injected.orderId);
              transfers.set(injected.txHash.toUpperCase(), {
                order_id: injected.orderId, sender: injected.sender,
                recipient: "me1nrnq23purh95la5yfs9ghm5d9yxc0u5qzul4hc",
                amount_mec_base_units: injected.amount,
                denom: "umec", network_id: "me-chain", height: injected.height
              });
              total.total_mec_base_units = injected.amount;
              total.version++;
              row.status = BigInt(injected.amount) < BigInt(row.expected_total_mec_base_units)
                ? "JUMLAH_KURANG" : BigInt(injected.amount) === BigInt(row.expected_total_mec_base_units)
                  ? "TERVERIFIKASI" : "PERLU_PENINJAUAN";
            }
            return transfers.get(values[0]) || null;
          }
          if (sql.includes("FROM mec_usdt_orders") && sql.includes("lower(expected_me_sender_address)")) {
            return [...rows.values()].find(row =>
              row.expected_me_sender_address.toLowerCase() === String(values[0]).toLowerCase() &&
              ["MENUNGGU_PEMBAYARAN", "MENUNGGU_VERIFIKASI", "JUMLAH_KURANG"].includes(row.status) &&
              row.idempotency_key !== values[1]
            ) ? { order_id: "existing-active-order" } : null;
          }
          if (sql.includes("JOIN mec_usdt_receipt_totals")) {
            if (failNextPostInsertRead && transfers.size > 0) {
              failNextPostInsertRead = false;
              throw new Error("simulated transient D1 read failure after committed insert");
            }
            const row = [...rows.values()].find(x => x.order_id === values[0]);
            const total = totals.get(values[0]);
            return row && total ? {
              status: row.status,
              expected_total_mec_base_units: row.expected_total_mec_base_units,
              total_mec_base_units: total.total_mec_base_units
            } : null;
          }
          if (sql.includes("SELECT total_mec_base_units, version")) {
            return totals.get(values[0]) || null;
          }
          if (sql.includes("SELECT expected_total_mec_base_units, expected_me_sender_address, status")) {
            const row = [...rows.values()].find(x => x.order_id === values[0]);
            return row ? {
              expected_total_mec_base_units: row.expected_total_mec_base_units,
              expected_me_sender_address: row.expected_me_sender_address,
              status: row.status
            } : null;
          }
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
    actualMecBaseUnits: "104000000", status: "TERVERIFIKASI",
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
    createOrderOnce(db, { ...order, feeMecBaseUnits: "5000000", expectedTotalMecBaseUnits: "105000000" }, "checkout-key-0001"),
    /IDEMPOTENCY_KEY_REUSED_WITH_DIFFERENT_QUOTE/
  );
});

test("prevents two active orders from sharing the same ME sender address", async () => {
  const db = fakeDb();
  await createOrderOnce(db, order, "checkout-key-sender-active-1");
  await assert.rejects(
    createOrderOnce(db, { ...order, orderId: "ORD-STORE-OTHER" }, "checkout-key-sender-active-2"),
    /ME_SENDER_HAS_ACTIVE_ORDER/
  );
});

test("incoming MEC transfer is recorded once and keeps cumulative underpayment status", async () => {
  const db = fakeDb();
  await createOrderOnce(db, order, "checkout-key-0002");
  const result = await recordIncomingTransfer(db, {
    orderId: order.orderId, txHash: "a".repeat(64), sender: order.expectedMeSenderAddress,
    actualMecBaseUnits: "100000000", verifiedAt: "2026-12-10T01:00:00.000Z"
  });
  assert.equal(result.status, "JUMLAH_KURANG");
  assert.equal(result.cumulativeMecBaseUnits, "100000000");
  const replay = await recordIncomingTransfer(db, {
    orderId: order.orderId, txHash: "a".repeat(64), sender: order.expectedMeSenderAddress,
    actualMecBaseUnits: "100000000", verifiedAt: "2026-12-10T01:01:00.000Z"
  });
  assert.equal(replay.idempotentReplay, true);
  assert.equal(replay.cumulativeMecBaseUnits, "100000000");
  assert.equal(replay.requiredMecBaseUnits, "104000000");
  assert.equal(replay.remainingMecBaseUnits, "4000000");
});

test("same TxHash committed concurrently is recognized during optimistic retry", async () => {
  const raced = {
    orderId: order.orderId, txHash: "e".repeat(64),
    sender: order.expectedMeSenderAddress, amount: "104000000", height: "12345"
  };
  const db = fakeDb({ raceTransferOnSecondLookup: raced });
  await createOrderOnce(db, order, "checkout-key-race-replay");
  const result = await recordIncomingTransfer(db, {
    orderId: raced.orderId, txHash: raced.txHash, sender: raced.sender,
    actualMecBaseUnits: raced.amount, height: raced.height,
    verifiedAt: "2026-12-10T01:00:00.000Z"
  });
  assert.equal(result.recorded, false);
  assert.equal(result.idempotentReplay, true);
  assert.equal(result.status, "TERVERIFIKASI");
  assert.equal(result.cumulativeMecBaseUnits, raced.amount);
});

test("incoming MEC TxHash replay rejects altered immutable evidence", async () => {
  const db = fakeDb();
  await createOrderOnce(db, order, "checkout-key-replay-evidence");
  const original = {
    orderId: order.orderId, txHash: "c".repeat(64), sender: order.expectedMeSenderAddress,
    actualMecBaseUnits: "100000000", height: "12345",
    verifiedAt: "2026-12-10T01:00:00.000Z"
  };
  await recordIncomingTransfer(db, original);

  await assert.rejects(recordIncomingTransfer(db, {
    ...original, actualMecBaseUnits: "1000001"
  }), /INCOMING_MEC_TX_HASH_REPLAY_EVIDENCE_MISMATCH/);
  await assert.rejects(recordIncomingTransfer(db, {
    ...original, sender: "me1tj4ycvkunqw4wvg2898nx8n6c6eem6fc036vn0"
  }), /INCOMING_MEC_TX_HASH_REPLAY_EVIDENCE_MISMATCH/);
  await assert.rejects(recordIncomingTransfer(db, {
    ...original, height: "12346"
  }), /INCOMING_MEC_TX_HASH_REPLAY_EVIDENCE_MISMATCH/);

  const replay = await recordIncomingTransfer(db, {
    ...original, verifiedAt: "2026-12-10T01:05:00.000Z"
  });
  assert.equal(replay.idempotentReplay, true);
  assert.equal(replay.cumulativeMecBaseUnits, "100000000");
});

test("multiple partial MEC transfers accumulate to the exact required total", async () => {
  const db = fakeDb();
  await createOrderOnce(db, order, "checkout-key-cumulative");
  const first = await recordIncomingTransfer(db, {
    orderId: order.orderId, txHash: "1".repeat(64), sender: order.expectedMeSenderAddress,
    actualMecBaseUnits: "100000000", verifiedAt: "2026-12-10T01:00:00.000Z"
  });
  assert.equal(first.status, "JUMLAH_KURANG");
  assert.equal(first.remainingMecBaseUnits, "4000000");
  const second = await recordIncomingTransfer(db, {
    orderId: order.orderId, txHash: "2".repeat(64), sender: order.expectedMeSenderAddress,
    actualMecBaseUnits: "4000000", verifiedAt: "2026-12-10T01:01:00.000Z"
  });
  assert.equal(second.status, "TERVERIFIKASI");
  assert.equal(second.cumulativeMecBaseUnits, "104000000");
  assert.equal(second.remainingMecBaseUnits, "0");
});

test("a short MEC transfer remains underpaid regardless of caller-supplied status", async () => {
  const db = fakeDb();
  await createOrderOnce(db, order, "checkout-key-short-guard");
  const result = await recordIncomingTransfer(db, {
    orderId: order.orderId, txHash: "f".repeat(64), sender: order.expectedMeSenderAddress,
    actualMecBaseUnits: "100000000", status: "TERVERIFIKASI",
    verifiedAt: "2026-12-10T01:00:00.000Z"
  });
  assert.equal(result.status, "JUMLAH_KURANG");
});

test("an overpayment is always routed to manual review", async () => {
  const db = fakeDb();
  await createOrderOnce(db, order, "checkout-key-overpay-guard");
  const result = await recordIncomingTransfer(db, {
    orderId: order.orderId, txHash: "8".repeat(64), sender: order.expectedMeSenderAddress,
    actualMecBaseUnits: "104000001", status: "TERVERIFIKASI",
    verifiedAt: "2026-12-10T01:00:00.000Z"
  });
  assert.equal(result.status, "PERLU_PENINJAUAN");
});

test("overpayment can only be stored for manual review", async () => {
  const db = fakeDb();
  await createOrderOnce(db, order, "checkout-key-overpay-review");
  const result = await recordIncomingTransfer(db, {
    orderId: order.orderId, txHash: "7".repeat(64), sender: order.expectedMeSenderAddress,
    actualMecBaseUnits: "104000001", status: "PERLU_PENINJAUAN",
    verifiedAt: "2026-12-10T01:00:00.000Z"
  });
  assert.equal(result.status, "PERLU_PENINJAUAN");
});

test("an exact cumulative MEC payment is verified regardless of caller-supplied status", async () => {
  const db = fakeDb();
  await createOrderOnce(db, order, "checkout-key-full-guard");
  const result = await recordIncomingTransfer(db, {
    orderId: order.orderId, txHash: "9".repeat(64), sender: order.expectedMeSenderAddress,
    actualMecBaseUnits: "104000000", status: "JUMLAH_KURANG",
    verifiedAt: "2026-12-10T01:00:00.000Z"
  });
  assert.equal(result.status, "TERVERIFIKASI");
});

test("rejects payout amount that differs from the immutable quote", async () => {
  const db = fakeDb();
  await createOrderOnce(db, order, "checkout-key-amount-guard");
  await recordIncomingTransfer(db, {
    orderId: order.orderId, txHash: "d".repeat(64), sender: order.expectedMeSenderAddress,
    actualMecBaseUnits: "104000000", status: "TERVERIFIKASI",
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
        transactionHash: txHash, status: "0x1", blockNumber: "0x64", blockHash: "0x" + "b".repeat(64),
        logs: [{
          address: token,
          topics: [transferTopic, indexed(treasury), indexed(recipient)],
          data: amountHex
        }]
      },
      eth_getTransactionByHash: { hash: txHash, from: treasury, to: token, blockNumber: "0x64", blockHash: "0x" + "b".repeat(64) },
      eth_blockNumber: "0x70",
      eth_getBlockByNumber: { number: "0x64", hash: "0x" + "b".repeat(64) }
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
    actualMecBaseUnits: "104000000", status: "TERVERIFIKASI",
    verifiedAt: "2026-12-10T01:00:00.000Z"
  }), /INCOMING_MEC_SENDER_DOES_NOT_MATCH_ORDER/);
});


test("normalizes a D1 UNIQUE collision on incoming MEC TxHash", async () => {
  const db = fakeDb({ throwUniqueOnIncoming: true });
  const secondOrder = {
    ...order, orderId: "ORD-STORE-0002",
    expectedMeSenderAddress: "me1tj4ycvkunqw4wvg2898nx8n6c6eem6fc036vn0"
  };
  await createOrderOnce(db, order, "checkout-key-duplicate-1");
  await createOrderOnce(db, secondOrder, "checkout-key-duplicate-2");
  const tx = {
    txHash: "f".repeat(64), sender: order.expectedMeSenderAddress,
    actualMecBaseUnits: "104000000", status: "TERVERIFIKASI",
    verifiedAt: "2026-12-10T01:00:00.000Z"
  };
  await recordIncomingTransfer(db, { orderId: order.orderId, ...tx });
  await assert.rejects(
    recordIncomingTransfer(db, { orderId: secondOrder.orderId, ...tx }),
    /INCOMING_MEC_TX_HASH_ALREADY_USED/
  );
});

test("partial MEC payment followed by cumulative overpayment is held for review and cannot pay out", async () => {
  const db = fakeDb();
  await createOrderOnce(db, order, "checkout-key-partial-overpay");

  const first = await recordIncomingTransfer(db, {
    orderId: order.orderId, txHash: "3".repeat(64), sender: order.expectedMeSenderAddress,
    actualMecBaseUnits: "100000000", verifiedAt: "2026-12-10T01:00:00.000Z"
  });
  assert.equal(first.status, "JUMLAH_KURANG");
  assert.equal(first.remainingMecBaseUnits, "4000000");

  const second = await recordIncomingTransfer(db, {
    orderId: order.orderId, txHash: "4".repeat(64), sender: order.expectedMeSenderAddress,
    actualMecBaseUnits: "4000001", verifiedAt: "2026-12-10T01:01:00.000Z"
  });
  assert.equal(second.status, "PERLU_PENINJAUAN");
  assert.equal(second.cumulativeMecBaseUnits, "104000001");

  await assert.rejects(recordPayoutSubmitted(db, {
    orderId: order.orderId, txHash: "0x" + "5".repeat(64),
    amountBaseUnits: order.lockedUsdtBaseUnits, submittedAt: "2026-12-10T01:02:00.000Z"
  }), /ORDER_NOT_ELIGIBLE_OR_PAYOUT_ALREADY_RECORDED/);
});

test("additional MEC transfers are rejected after the exact cumulative amount is reached", async () => {
  const db = fakeDb();
  await createOrderOnce(db, order, "checkout-key-no-extra-after-exact");

  const exact = await recordIncomingTransfer(db, {
    orderId: order.orderId, txHash: "6".repeat(64), sender: order.expectedMeSenderAddress,
    actualMecBaseUnits: "104000000", verifiedAt: "2026-12-10T01:00:00.000Z"
  });
  assert.equal(exact.status, "TERVERIFIKASI");

  await assert.rejects(recordIncomingTransfer(db, {
    orderId: order.orderId, txHash: "7".repeat(64), sender: order.expectedMeSenderAddress,
    actualMecBaseUnits: "1", verifiedAt: "2026-12-10T01:01:00.000Z"
  }), /ORDER_NOT_ELIGIBLE_FOR_ADDITIONAL_MEC_TRANSFER/);
});


test("committed MEC transfer is safely recovered when the response read fails", async () => {
  const db = fakeDb({ failPostInsertRead: true });
  await createOrderOnce(db, order, "checkout-key-response-recovery");
  const transfer = {
    orderId: order.orderId, txHash: "f".repeat(64),
    sender: order.expectedMeSenderAddress, actualMecBaseUnits: "104000000",
    height: "223344", verifiedAt: "2026-12-10T02:00:00.000Z"
  };

  await assert.rejects(
    recordIncomingTransfer(db, transfer),
    /simulated transient D1 read failure/
  );

  const recovered = await recordIncomingTransfer(db, {
    ...transfer, verifiedAt: "2026-12-10T02:01:00.000Z"
  });
  assert.equal(recovered.recorded, false);
  assert.equal(recovered.idempotentReplay, true);
  assert.equal(recovered.status, "TERVERIFIKASI");
  assert.equal(recovered.cumulativeMecBaseUnits, "104000000");
  assert.equal(recovered.requiredMecBaseUnits, "104000000");
  assert.equal(recovered.remainingMecBaseUnits, "0");
});
