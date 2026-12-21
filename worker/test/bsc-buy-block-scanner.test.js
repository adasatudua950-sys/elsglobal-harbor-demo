import test from "node:test";
import assert from "node:assert/strict";
import { scanBscBuyPayments } from "../src/bsc-buy-block-scanner.js";

const TOKEN = "0x55d398326f99059ff775485246999027b3197955";
const SENDER = "0x1111111111111111111111111111111111111111";
const TREASURY = "0x29a6463b7b5c2865568714efa0ab394cce49c3f4";
const TRANSFER = "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef";
const TX = "0x" + "a".repeat(64);
const topic = (address) => "0x" + address.slice(2).toLowerCase().padStart(64, "0");

function fakeDb({ duplicatePaymentHash = false, priorPayment = false, priorPaymentBlockNumber = "128", priorPaymentBlockHash = "0x" + "b".repeat(64), cursorChainId = "bsc-mainnet" } = {}) {
  const writes = [];
  return {
    writes,
    prepare(sql) {
      const statement = {
        first: async () => sql.includes("mec_bsc_buy_scan_cursor")
          ? { chain_id: cursorChainId, last_processed_block: "100", updated_at: "now" }
          : sql.includes("lower(incoming_bsc_tx_hash)")
            ? (priorPayment ? { order_id: "BUY-MEC-ORDER-01", stablecoin_contract_address: TOKEN, incoming_bsc_sender: SENDER, incoming_bsc_recipient: TREASURY, incoming_bsc_amount_base_units: "1000000000000000000", incoming_bsc_block_number: priorPaymentBlockNumber, incoming_bsc_block_hash: priorPaymentBlockHash } : null)
          : sql.includes("FROM mec_buy_orders")
            ? {
                order_id: "BUY-MEC-ORDER-01",
                status: "MENUNGGU_PEMBAYARAN",
                incoming_bsc_tx_hash: null,
                stablecoin_contract_address: TOKEN,
                expected_bsc_sender_address: SENDER,
                expected_bsc_recipient_address: TREASURY,
                expected_stablecoin_base_units: "1000000000000000000"
              }
            : null,
        bind(...values) {
          return {
            first: async () => sql.includes("mec_bsc_buy_scan_cursor")
              ? { chain_id: cursorChainId, last_processed_block: "100", updated_at: "now" }
              : sql.includes("lower(incoming_bsc_tx_hash)")
              ? (priorPayment ? { order_id: "BUY-MEC-ORDER-01", stablecoin_contract_address: TOKEN, incoming_bsc_sender: SENDER, incoming_bsc_recipient: TREASURY, incoming_bsc_amount_base_units: "1000000000000000000", incoming_bsc_block_number: priorPaymentBlockNumber, incoming_bsc_block_hash: priorPaymentBlockHash } : null)
            : sql.includes("FROM mec_buy_orders")
                ? {
                    order_id: "BUY-MEC-ORDER-01",
                    status: "MENUNGGU_PEMBAYARAN",
                    incoming_bsc_tx_hash: null,
                    stablecoin_contract_address: TOKEN,
                    expected_bsc_sender_address: SENDER,
                    expected_bsc_recipient_address: TREASURY,
                    expected_stablecoin_base_units: "1000000000000000000"
                  }
                : null,
            all: async () => ({
              results: [{
                order_id: "BUY-MEC-ORDER-01",
                expected_stablecoin_base_units: "1000000000000000000",
                expected_bsc_sender_address: SENDER,
                expected_bsc_recipient_address: TREASURY,
                stablecoin_contract_address: TOKEN
              }]
            }),
            run: async () => {
              if (duplicatePaymentHash && /UPDATE mec_buy_orders/.test(sql)) {
                throw new Error("UNIQUE constraint failed: mec_buy_orders.incoming_bsc_tx_hash");
              }
              writes.push({ sql, values });
              return { meta: { changes: 1 } };
            }
          };
        }
      };
      return statement;
    }
  };
}

function rpcFetch({ chainId = "0x38", logs = null, receiptBlockHash = null, receiptMissing = false } = {}) {
  const calls = [];
  const fetchImpl = async (_url, init) => {
    const request = JSON.parse(init.body);
    calls.push(request);
    let result;
    const blockHash = "0x" + "b".repeat(64);
    if (request.method === "eth_chainId") result = chainId;
    else if (request.method === "eth_blockNumber") result = "0x100";
    else if (request.method === "eth_getLogs") result = logs ?? [{
      address: TOKEN,
      topics: [TRANSFER, topic(SENDER), topic(TREASURY)],
      data: "0x" + (10n ** 18n).toString(16).padStart(64, "0"),
      blockNumber: "0x80",
      blockHash,
      transactionHash: TX,
      removed: false
    }];
    else if (request.method === "eth_getTransactionReceipt") result = receiptMissing ? null : {
      transactionHash: TX, blockHash: receiptBlockHash || blockHash, blockNumber: "0x80", status: "0x1",
      logs: [{
        address: TOKEN,
        topics: [TRANSFER, topic(SENDER), topic(TREASURY)],
        data: "0x" + (10n ** 18n).toString(16).padStart(64, "0")
      }]
    };
    else if (request.method === "eth_getTransactionByHash") result = {
      hash: TX, blockHash: receiptBlockHash || blockHash, blockNumber: "0x80", from: SENDER, to: TOKEN
    };
    else if (request.method === "eth_getBlockByNumber") result = {
      hash: blockHash, number: "0x80"
    };
    else throw new Error("Unexpected RPC method " + request.method);
    return { ok: true, json: async () => ({ jsonrpc: "2.0", id: request.id, result }) };
  };
  fetchImpl.calls = calls;
  return fetchImpl;
}

test("BSC Buy scanner detects a matching confirmed Transfer log in dry-run without writes", async () => {
  const db = fakeDb();
  const fetchImpl = rpcFetch();
  const result = await scanBscBuyPayments({
    db, rpcUrl: "https://bsc-dataseed.bnbchain.org",
    maxBlocks: 100, minConfirmations: 12, fetchImpl, dryRun: true
  });
  assert.equal(result.ready, true);
  assert.equal(result.dryRun, true);
  assert.equal(result.observedTransactions, 1);
  assert.equal(result.verifiedPayments, 1);
  assert.equal(result.queuedForReview, 0);
  assert.equal(result.lastProcessedBlock, "200");
  assert.equal(db.writes.length, 0);
  assert.ok(fetchImpl.calls.some((call) => call.method === "eth_getLogs"));
});

test("BSC Buy scanner queues a receipt whose block hash differs from the observed Transfer log", async () => {
  const db = fakeDb();
  const result = await scanBscBuyPayments({
    db, rpcUrl: "https://bsc-dataseed.bnbchain.org",
    fetchImpl: rpcFetch({ receiptBlockHash: "0x" + "c".repeat(64) }),
    dryRun: true
  });
  assert.equal(result.verifiedPayments, 0);
  assert.equal(result.queuedForReview, 1);
});

test("BSC Buy scanner ignores provider logs outside the requested cursor window", async () => {
  const db = fakeDb();
  const outsideWindow = [{
    address: TOKEN,
    topics: [TRANSFER, topic(SENDER), topic(TREASURY)],
    data: "0x" + (10n ** 18n).toString(16).padStart(64, "0"),
    blockNumber: "0x200",
    transactionHash: TX,
    removed: false
  }];
  const result = await scanBscBuyPayments({
    db, rpcUrl: "https://bsc-dataseed.bnbchain.org",
    fetchImpl: rpcFetch({ logs: outsideWindow }), dryRun: true
  });
  assert.equal(result.observedTransactions, 0);
  assert.equal(result.verifiedPayments, 0);
  assert.equal(db.writes.length, 0);
});

test("BSC Buy scanner refuses a non-BSC chain before reading cursor or logs", async () => {
  const db = fakeDb();
  await assert.rejects(
    scanBscBuyPayments({
      db, rpcUrl: "https://rpc.example",
      fetchImpl: rpcFetch({ chainId: "0x61" }), dryRun: true
    }),
    /BSC_BUY_SCAN_WRONG_CHAIN/
  );
});

test("BSC Buy scanner refuses a cursor for a different chain before reading height or logs", async () => {
  const db = fakeDb({ cursorChainId: "bsc-testnet" });
  const fetchImpl = rpcFetch();
  await assert.rejects(
    scanBscBuyPayments({
      db, rpcUrl: "https://bsc-dataseed.bnbchain.org",
      fetchImpl, dryRun: true
    }),
    /BSC_BUY_SCAN_CURSOR_WRONG_CHAIN/
  );
  assert.equal(fetchImpl.calls.some((call) => call.method === "eth_blockNumber" || call.method === "eth_getLogs"), false);
  assert.equal(db.writes.length, 0);
});

test("BSC Buy scanner refuses unencrypted RPC endpoints", async () => {
  await assert.rejects(
    scanBscBuyPayments({ db: fakeDb(), rpcUrl: "http://localhost:8545", fetchImpl: rpcFetch() }),
    /BSC_BUY_SCAN_HTTPS_RPC_REQUIRED/
  );
});

test("BSC Buy scanner enforces at least 12 confirmations before scanning", async () => {
  const fetchImpl = rpcFetch();
  await assert.rejects(
    scanBscBuyPayments({
      db: fakeDb(), rpcUrl: "https://bsc-dataseed.bnbchain.org",
      minConfirmations: 11, fetchImpl, dryRun: true
    }),
    /BSC_BUY_SCAN_CONFIRMATIONS_INVALID/
  );
  assert.equal(fetchImpl.calls.length, 0);
});


test("BSC Buy scanner safely recognizes an exact payment replay after a cursor interruption", async () => {
  const db = fakeDb({ priorPayment: true });
  const fetchImpl = rpcFetch();
  const result = await scanBscBuyPayments({
    db, rpcUrl: "https://bsc-dataseed.bnbchain.org",
    fetchImpl, dryRun: false
  });
  assert.equal(result.verifiedPayments, 1);
  assert.equal(result.queuedForReview, 0);
  assert.equal(db.writes.length, 1);
  assert.match(db.writes[0].sql, /UPDATE mec_bsc_buy_scan_cursor/);
  assert.equal(fetchImpl.calls.some(call => call.method === "eth_getTransactionReceipt"), false);
});

test("BSC Buy scanner quarantines a replay when the block hash differs at the same height", async () => {
  const db = fakeDb({ priorPayment: true, priorPaymentBlockNumber: "128", priorPaymentBlockHash: "0x" + "c".repeat(64) });
  const result = await scanBscBuyPayments({
    db, rpcUrl: "https://bsc-dataseed.bnbchain.org",
    fetchImpl: rpcFetch(), dryRun: false, now: () => "2026-12-18T00:00:00.000Z"
  });
  assert.equal(result.verifiedPayments, 0);
  assert.equal(result.queuedForReview, 1);
  assert.ok(db.writes.some((write) =>
    /INSERT INTO mec_bsc_buy_review_queue/.test(write.sql) &&
    write.values.includes("PAYMENT_BLOCK_HASH_MISMATCH")
  ));
  assert.ok(db.writes.some((write) => /UPDATE mec_bsc_buy_scan_cursor/.test(write.sql)));
});

test("BSC Buy scanner quarantines an exact-evidence TxHash replay if its stored block number differs", async () => {
  const db = fakeDb({ priorPayment: true, priorPaymentBlockNumber: "127" });
  const result = await scanBscBuyPayments({
    db, rpcUrl: "https://bsc-dataseed.bnbchain.org",
    fetchImpl: rpcFetch(), dryRun: false, now: () => "2026-12-18T00:00:00.000Z"
  });
  assert.equal(result.verifiedPayments, 0);
  assert.equal(result.queuedForReview, 1);
  assert.ok(db.writes.some((write) =>
    /INSERT INTO mec_bsc_buy_review_queue/.test(write.sql) &&
    write.values.includes("PAYMENT_BLOCK_NUMBER_MISMATCH")
  ));
  assert.ok(db.writes.some((write) => /UPDATE mec_bsc_buy_scan_cursor/.test(write.sql)));
});

test("BSC Buy scanner quarantines a payment hash already assigned to another order and advances", async () => {
  const db = fakeDb({ duplicatePaymentHash: true });
  const result = await scanBscBuyPayments({
    db, rpcUrl: "https://bsc-dataseed.bnbchain.org",
    fetchImpl: rpcFetch(), dryRun: false, now: () => "2026-12-18T00:00:00.000Z"
  });
  assert.equal(result.observedTransactions, 1);
  assert.equal(result.verifiedPayments, 0);
  assert.equal(result.queuedForReview, 1);
  assert.equal(result.lastProcessedBlock, "200");
  assert.ok(db.writes.some((write) => /INSERT INTO mec_bsc_buy_review_queue/.test(write.sql) &&
    write.values.includes("PAYMENT_TX_HASH_ALREADY_USED")));
  assert.ok(db.writes.some((write) => /UPDATE mec_bsc_buy_scan_cursor/.test(write.sql)));
});

test("BSC Buy scanner leaves its cursor unchanged when the RPC has not indexed a payment receipt yet", async () => {
  const db = fakeDb();
  await assert.rejects(
    scanBscBuyPayments({
      db, rpcUrl: "https://bsc-dataseed.bnbchain.org",
      fetchImpl: rpcFetch({ receiptMissing: true }), dryRun: false
    }),
    /BSC_BUY_SCAN_RETRY:PAYMENT_TRANSACTION_NOT_FOUND/
  );
  assert.equal(db.writes.some((write) => /UPDATE mec_bsc_buy_scan_cursor/.test(write.sql)), false);
  assert.equal(db.writes.some((write) => /INSERT INTO mec_bsc_buy_review_queue/.test(write.sql)), false);
});
