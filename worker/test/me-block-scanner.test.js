import test from "node:test";
import assert from "node:assert/strict";
import { scanMeMainnetBlocks, initializeMeBlockScanCursor } from "../src/me-block-scanner.js";

const RECEIVER = "me1nrnq23purh95la5yfs9ghm5d9yxc0u5qzul4hc";
const SENDER = "me1pncwwke2r0lzavqknj7l85duv2kvxwj4e0dyjt";

class FakeD1 {
  constructor({ cursor = null, orders = [] } = {}) {
    this.cursor = cursor;
    this.orders = orders;
    this.transfers = new Map();
    this.reviews = new Map();
  }
  prepare(sql) {
    const db = this;
    const statement = args => ({
      async first() {
        if (sql.includes("SELECT chain_id, last_processed_height")) return db.cursor && { ...db.cursor };
        if (sql.includes("SELECT order_id FROM mec_usdt_incoming_transfers")) {
          return db.transfers.get(args[0]) || null;
        }
        throw new Error("Unexpected FakeD1 first query: " + sql);
      },
      async all() {
        if (sql.includes("SELECT order_id FROM mec_usdt_orders")) {
          return { results: db.orders.filter(order =>
            order.expected_me_sender_address.toLowerCase() === String(args[0]).toLowerCase() &&
            args.slice(1).includes(order.status)
          ).slice(0, 2).map(order => ({ order_id: order.order_id })) };
        }
        throw new Error("Unexpected FakeD1 all query: " + sql);
      },
      async run() {
        if (sql.includes("INSERT INTO mec_me_block_scan_cursor")) {
          if (!db.cursor) db.cursor = { chain_id: "me-chain", last_processed_height: args[0], updated_at: args[1] };
          return { meta: { changes: 1 } };
        }
        if (sql.includes("INSERT INTO mec_me_block_review_queue")) {
          const hash = args[0];
          if (db.reviews.has(hash)) return { meta: { changes: 0 } };
          db.reviews.set(hash, { tx_hash: hash, block_height: args[1], review_reason: args[7] });
          return { meta: { changes: 1 } };
        }
        if (sql.includes("UPDATE mec_me_block_scan_cursor")) {
          if (db.cursor?.last_processed_height !== args[2]) return { meta: { changes: 0 } };
          db.cursor.last_processed_height = args[0];
          db.cursor.updated_at = args[1];
          return { meta: { changes: 1 } };
        }
        throw new Error("Unexpected FakeD1 run query: " + sql);
      }
    });
    return { ...statement([]), bind: (...args) => statement(args) };
  }
}

function varint(value) {
  const out = [];
  let n = BigInt(value);
  while (n > 127n) { out.push(Number(n & 127n) | 128); n >>= 7n; }
  out.push(Number(n));
  return out;
}
function bytesField(number, value) {
  const bytes = Array.from(value);
  return [...varint((number << 3) | 2), ...varint(bytes.length), ...bytes];
}
function stringField(number, value) { return bytesField(number, new TextEncoder().encode(value)); }
function concat(...parts) { return Uint8Array.from(parts.flat()); }
function incomingTxBase64() {
  const coin = concat(stringField(1, "umec"), stringField(2, "1040000"));
  const msg = concat(stringField(1, SENDER), stringField(2, RECEIVER), bytesField(3, coin));
  const any = concat(stringField(1, "/cosmos.bank.v1beta1.MsgSend"), bytesField(2, msg));
  const body = concat(bytesField(1, any));
  const raw = concat(bytesField(1, body), bytesField(2, new Uint8Array()));
  let binary = "";
  for (const byte of raw) binary += String.fromCharCode(byte);
  return btoa(binary);
}
function ambiguousIncomingTxBase64() {
  const coinA = concat(stringField(1, "umec"), stringField(2, "500000"));
  const coinB = concat(stringField(1, "umec"), stringField(2, "540000"));
  const msgA = concat(stringField(1, SENDER), stringField(2, RECEIVER), bytesField(3, coinA));
  const msgB = concat(stringField(1, SENDER), stringField(2, RECEIVER), bytesField(3, coinB));
  const anyA = concat(stringField(1, "/cosmos.bank.v1beta1.MsgSend"), bytesField(2, msgA));
  const anyB = concat(stringField(1, "/cosmos.bank.v1beta1.MsgSend"), bytesField(2, msgB));
  const body = concat(bytesField(1, anyA), bytesField(1, anyB));
  const raw = concat(bytesField(1, body), bytesField(2, new Uint8Array()));
  let binary = "";
  for (const byte of raw) binary += String.fromCharCode(byte);
  return btoa(binary);
}
function block(height, txs = []) {
  return { block: { header: { chain_id: "me-chain", height: String(height) }, data: { txs } } };
}
function mockFetch(blocks, latestHeight) {
  return async url => {
    const match = String(url).match(/\/blocks\/(latest|[0-9]+)$/);
    if (!match) throw new Error("Unexpected ME URL " + url);
    const payload = match[1] === "latest" ? block(latestHeight) : blocks.get(match[1]);
    if (!payload) return { ok: false, status: 404, json: async () => ({}) };
    return { ok: true, status: 200, json: async () => payload };
  };
}

test("does not scan or guess a start height before the cursor is initialized", async () => {
  const db = new FakeD1();
  const result = await scanMeMainnetBlocks({
    db, restUrl: "https://mainnet-rest.example.org", allowedRestHost: "mainnet-rest.example.org",
    fetchImpl: async () => { throw new Error("must not fetch without cursor"); }
  });
  assert.equal(result.ready, false);
  assert.equal(result.reason, "cursor_not_initialized");
});

test("initializes the cursor once and never resets an existing cursor", async () => {
  const db = new FakeD1();
  const first = await initializeMeBlockScanCursor(db, { startHeight: "100", initializedAt: "t1" });
  const second = await initializeMeBlockScanCursor(db, { startHeight: "500", initializedAt: "t2" });
  assert.equal(first.last_processed_height, "100");
  assert.equal(second.last_processed_height, "100");
});

test("processes blocks sequentially and advances only one height at a time", async () => {
  const db = new FakeD1({ cursor: { chain_id: "me-chain", last_processed_height: "100", updated_at: "t0" } });
  const blocks = new Map([["101", block(101)], ["102", block(102)]]);
  const result = await scanMeMainnetBlocks({
    db, restUrl: "https://mainnet-rest.example.org", allowedRestHost: "mainnet-rest.example.org", maxBlocks: 2,
    fetchImpl: mockFetch(blocks, 102), now: () => "t1"
  });
  assert.equal(result.processedBlocks, 2);
  assert.equal(result.lastProcessedHeight, "102");
  assert.equal(db.cursor.last_processed_height, "102");
});


test("dry-run scans and verifies candidates without writing ledger, review queue, or cursor", async () => {
  const db = new FakeD1({
    cursor: { chain_id: "me-chain", last_processed_height: "100", updated_at: "t0" },
    orders: [{ order_id: "order-1", expected_me_sender_address: SENDER, status: "MENUNGGU_PEMBAYARAN" }]
  });
  const blocks = new Map([["101", block(101, [incomingTxBase64()])]]);
  let recorded = 0;
  const result = await scanMeMainnetBlocks({
    db, restUrl: "https://mainnet-rest.example.org", allowedRestHost: "mainnet-rest.example.org", dryRun: true,
    fetchImpl: mockFetch(blocks, 101), now: () => "t1",
    verifyTransfer: async input => ({
      verified: true, txHash: input.txHash, height: "101", sender: SENDER,
      recipient: RECEIVER, amountBaseUnits: "1040000", denom: "umec"
    }),
    recordTransfer: async () => { recorded++; throw new Error("dry-run must not write ledger"); }
  });
  assert.equal(result.dryRun, true);
  assert.equal(result.processedBlocks, 1);
  assert.equal(result.eligibleTransfers, 1);
  assert.equal(result.recordedTransfers, 0);
  assert.equal(recorded, 0);
  assert.equal(db.cursor.last_processed_height, "100");
  assert.equal(db.reviews.size, 0);
  assert.equal(db.transfers.size, 0);
});

test("passes the explicitly approved REST host to every TxHash verification", async () => {
  const db = new FakeD1({
    cursor: { chain_id: "me-chain", last_processed_height: "100", updated_at: "t0" },
    orders: [{ order_id: "order-1", expected_me_sender_address: SENDER, status: "MENUNGGU_PEMBAYARAN" }]
  });
  const blocks = new Map([["101", block(101, [incomingTxBase64()])]]);
  let seenHost = null;
  await scanMeMainnetBlocks({
    db, restUrl: "https://mainnet-rest.example.org", allowedRestHost: "mainnet-rest.example.org",
    fetchImpl: mockFetch(blocks, 101), now: () => "t1",
    verifyTransfer: async input => {
      seenHost = input.allowedRestHost;
      return {
        verified: true, txHash: input.txHash, height: "101", sender: SENDER,
        recipient: RECEIVER, amountBaseUnits: "1040000", denom: "umec"
      };
    },
    recordTransfer: async () => ({ recorded: true })
  });
  assert.equal(seenHost, "mainnet-rest.example.org");
});

test("records a verified candidate only when exactly one eligible sender order exists", async () => {
  const db = new FakeD1({
    cursor: { chain_id: "me-chain", last_processed_height: "100", updated_at: "t0" },
    orders: [{ order_id: "order-1", expected_me_sender_address: SENDER, status: "MENUNGGU_PEMBAYARAN" }]
  });
  const blocks = new Map([["101", block(101, [incomingTxBase64()])]]);
  let recorded = 0;
  const result = await scanMeMainnetBlocks({
    db, restUrl: "https://mainnet-rest.example.org", allowedRestHost: "mainnet-rest.example.org",
    fetchImpl: mockFetch(blocks, 101), now: () => "t1",
    verifyTransfer: async input => ({
      verified: true, txHash: input.txHash, height: "101", sender: SENDER,
      recipient: RECEIVER, amountBaseUnits: "1040000", denom: "umec"
    }),
    recordTransfer: async (_db, input) => { recorded++; assert.equal(input.orderId, "order-1"); return { recorded: true }; }
  });
  assert.equal(recorded, 1);
  assert.equal(result.recordedTransfers, 1);
  assert.equal(db.cursor.last_processed_height, "101");
});

test("queues unmatched transfers for review before advancing the cursor", async () => {
  const db = new FakeD1({ cursor: { chain_id: "me-chain", last_processed_height: "100", updated_at: "t0" } });
  const blocks = new Map([["101", block(101, [incomingTxBase64()])]]);
  const result = await scanMeMainnetBlocks({
    db, restUrl: "https://mainnet-rest.example.org", allowedRestHost: "mainnet-rest.example.org",
    fetchImpl: mockFetch(blocks, 101), now: () => "t1",
    verifyTransfer: async input => ({
      verified: true, txHash: input.txHash, height: "101", sender: SENDER,
      recipient: RECEIVER, amountBaseUnits: "1040000", denom: "umec"
    })
  });
  assert.equal(result.queuedForReview, 1);
  assert.equal(db.reviews.size, 1);
  assert.equal([...db.reviews.values()][0].review_reason, "NO_MATCHING_ORDER");
  assert.equal(db.cursor.last_processed_height, "101");
});

test("does not advance the cursor when TxHash verification is temporarily unavailable", async () => {
  const db = new FakeD1({
    cursor: { chain_id: "me-chain", last_processed_height: "100", updated_at: "t0" },
    orders: [{ order_id: "order-1", expected_me_sender_address: SENDER, status: "MENUNGGU_PEMBAYARAN" }]
  });
  const blocks = new Map([["101", block(101, [incomingTxBase64()])]]);
  await assert.rejects(() => scanMeMainnetBlocks({
    db, restUrl: "https://mainnet-rest.example.org", allowedRestHost: "mainnet-rest.example.org",
    fetchImpl: mockFetch(blocks, 101), now: () => "t1",
    verifyTransfer: async () => ({ verified: false, reason: "TRANSACTION_NOT_FOUND" })
  }), /ME_BLOCK_TX_VERIFICATION_RETRY/);
  assert.equal(db.cursor.last_processed_height, "100");
});

test("does not advance past a block containing undecodable transaction bytes", async () => {
  const db = new FakeD1({ cursor: { chain_id: "me-chain", last_processed_height: "100", updated_at: "t0" } });
  const blocks = new Map([["101", block(101, ["!!!!"]) ]]);
  await assert.rejects(() => scanMeMainnetBlocks({
    db, restUrl: "https://mainnet-rest.example.org", allowedRestHost: "mainnet-rest.example.org",
    fetchImpl: mockFetch(blocks, 101), now: () => "t1"
  }), /INVALID_BLOCK_TRANSACTION_BASE64/);
  assert.equal(db.cursor.last_processed_height, "100");
});

test("queues a transfer when multiple eligible orders share the sender", async () => {
  const db = new FakeD1({
    cursor: { chain_id: "me-chain", last_processed_height: "100", updated_at: "t0" },
    orders: [
      { order_id: "order-1", expected_me_sender_address: SENDER, status: "MENUNGGU_PEMBAYARAN" },
      { order_id: "order-2", expected_me_sender_address: SENDER, status: "JUMLAH_KURANG" }
    ]
  });
  const blocks = new Map([["101", block(101, [incomingTxBase64()])]]);
  const result = await scanMeMainnetBlocks({
    db, restUrl: "https://mainnet-rest.example.org", allowedRestHost: "mainnet-rest.example.org",
    fetchImpl: mockFetch(blocks, 101), now: () => "t1",
    verifyTransfer: async input => ({
      verified: true, txHash: input.txHash, height: "101", sender: SENDER,
      recipient: RECEIVER, amountBaseUnits: "1040000", denom: "umec"
    })
  });
  assert.equal(result.queuedForReview, 1);
  assert.equal([...db.reviews.values()][0].review_reason, "MULTIPLE_MATCHING_ORDERS");
  assert.equal(db.cursor.last_processed_height, "101");
});

test("does not credit a transaction whose on-chain execution failed", async () => {
  const db = new FakeD1({
    cursor: { chain_id: "me-chain", last_processed_height: "100", updated_at: "t0" },
    orders: [{ order_id: "order-1", expected_me_sender_address: SENDER, status: "MENUNGGU_PEMBAYARAN" }]
  });
  const blocks = new Map([["101", block(101, [incomingTxBase64()])]]);
  let recorded = 0;
  const result = await scanMeMainnetBlocks({
    db, restUrl: "https://mainnet-rest.example.org", allowedRestHost: "mainnet-rest.example.org",
    fetchImpl: mockFetch(blocks, 101), now: () => "t1",
    verifyTransfer: async () => ({ verified: false, reason: "TRANSACTION_FAILED" }),
    recordTransfer: async () => { recorded++; return { recorded: true }; }
  });
  assert.equal(recorded, 0);
  assert.equal(result.recordedTransfers, 0);
  assert.equal(db.cursor.last_processed_height, "101");
});


test("recovers an ME transfer committed before a scanner crash and advances on exact replay", async () => {
  const db = new FakeD1({
    cursor: { chain_id: "me-chain", last_processed_height: "100", updated_at: "t0" },
    orders: [{ order_id: "order-1", expected_me_sender_address: SENDER, status: "MENUNGGU_PEMBAYARAN" }]
  });
  const blocks = new Map([["101", block(101, [incomingTxBase64()])]]);
  let recordCalls = 0;
  const verifyTransfer = async input => ({
    verified: true, txHash: input.txHash, height: "101", sender: SENDER,
    recipient: RECEIVER, amountBaseUnits: "1040000", denom: "umec"
  });
  const recordTransfer = async (_db, input) => {
    recordCalls++;
    const hash = String(input.txHash).toUpperCase();
    if (recordCalls === 1) {
      // Simulate D1 committing the ledger row while the Worker loses its
      // response before it can advance the block cursor.
      db.transfers.set(hash, { order_id: input.orderId });
      throw new Error("simulated_worker_disconnect_after_ledger_commit");
    }
    assert.equal(db.transfers.get(hash).order_id, "order-1");
    return { recorded: false, idempotentReplay: true };
  };
  const options = {
    db, restUrl: "https://mainnet-rest.example.org",
    allowedRestHost: "mainnet-rest.example.org",
    fetchImpl: mockFetch(blocks, 101), now: () => "t1",
    verifyTransfer, recordTransfer
  };

  await assert.rejects(
    scanMeMainnetBlocks(options),
    /simulated_worker_disconnect_after_ledger_commit/
  );
  assert.equal(db.cursor.last_processed_height, "100");

  const recovered = await scanMeMainnetBlocks(options);
  assert.equal(recordCalls, 2);
  assert.equal(recovered.recordedTransfers, 0);
  assert.equal(recovered.processedBlocks, 1);
  assert.equal(recovered.lastProcessedHeight, "101");
  assert.equal(db.cursor.last_processed_height, "101");
});

test("does not advance the cursor when a durable ledger write fails", async () => {
  const db = new FakeD1({
    cursor: { chain_id: "me-chain", last_processed_height: "100", updated_at: "t0" },
    orders: [{ order_id: "order-1", expected_me_sender_address: SENDER, status: "MENUNGGU_PEMBAYARAN" }]
  });
  const blocks = new Map([["101", block(101, [incomingTxBase64()])]]);
  await assert.rejects(() => scanMeMainnetBlocks({
    db, restUrl: "https://mainnet-rest.example.org", allowedRestHost: "mainnet-rest.example.org",
    fetchImpl: mockFetch(blocks, 101), now: () => "t1",
    verifyTransfer: async input => ({
      verified: true, txHash: input.txHash, height: "101", sender: SENDER,
      recipient: RECEIVER, amountBaseUnits: "1040000", denom: "umec"
    }),
    recordTransfer: async () => { throw new Error("D1_LEDGER_WRITE_FAILED"); }
  }), /D1_LEDGER_WRITE_FAILED/);
  assert.equal(db.cursor.last_processed_height, "100");
});

test("queues malformed protobuf transactions for review and advances without losing their hash", async () => {
  const db = new FakeD1({ cursor: { chain_id: "me-chain", last_processed_height: "100", updated_at: "t0" } });
  // Valid base64 and a hashable byte sequence, but not a valid TxRaw protobuf.
  const malformed = btoa(String.fromCharCode(0x0a));
  const blocks = new Map([["101", block(101, [malformed])]]);
  const result = await scanMeMainnetBlocks({
    db, restUrl: "https://mainnet-rest.example.org", allowedRestHost: "mainnet-rest.example.org",
    fetchImpl: mockFetch(blocks, 101), now: () => "t1"
  });
  assert.equal(result.queuedForReview, 1);
  assert.equal([...db.reviews.values()][0].review_reason, "BLOCK_DECODE_FAILED");
  assert.equal([...db.reviews.keys()][0].length, 64);
  assert.equal(db.cursor.last_processed_height, "101");
});

test("queues multiple incoming sends in one transaction for manual review", async () => {
  const db = new FakeD1({ cursor: { chain_id: "me-chain", last_processed_height: "100", updated_at: "t0" } });
  const blocks = new Map([["101", block(101, [ambiguousIncomingTxBase64()])]]);
  const result = await scanMeMainnetBlocks({
    db, restUrl: "https://mainnet-rest.example.org", allowedRestHost: "mainnet-rest.example.org",
    fetchImpl: mockFetch(blocks, 101), now: () => "t1"
  });
  assert.equal(result.queuedForReview, 1);
  assert.equal([...db.reviews.values()][0].review_reason, "AMBIGUOUS_INCOMING_SENDS");
  assert.equal(db.cursor.last_processed_height, "101");
});

test("does not advance the cursor when fetching a block fails", async () => {
  const db = new FakeD1({ cursor: { chain_id: "me-chain", last_processed_height: "100", updated_at: "t0" } });
  await assert.rejects(() => scanMeMainnetBlocks({
    db, restUrl: "https://mainnet-rest.example.org", allowedRestHost: "mainnet-rest.example.org",
    fetchImpl: async url => {
      if (String(url).endsWith("/latest")) return { ok: true, status: 200, json: async () => block(101) };
      throw new Error("ME_BLOCK_FETCH_TEMPORARY_FAILURE");
    }
  }), /ME_BLOCK_FETCH_TEMPORARY_FAILURE/);
  assert.equal(db.cursor.last_processed_height, "100");
});
