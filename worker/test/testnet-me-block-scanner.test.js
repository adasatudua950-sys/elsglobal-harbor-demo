import test from "node:test";
import assert from "node:assert/strict";
import { scanMeTestnetBlocks } from "../src/testnet/me-testnet-block-scanner.js";

const SENDER = "me1pncwwke2r0lzavqknj7l85duv2kvxwj4e0dyjt";
const RECEIVER = "me1tj4ycvkunqw4wvg2898nx8n6c6eem6fc036vn0";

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
function txBase64(includeExtraMessage = false) {
  const coin = concat(stringField(1, "umec"), stringField(2, "104000000"));
  const msg = concat(stringField(1, SENDER), stringField(2, RECEIVER), bytesField(3, coin));
  const any = concat(stringField(1, "/cosmos.bank.v1beta1.MsgSend"), bytesField(2, msg));
  const extra = concat(stringField(1, "/cosmos.bank.v1beta1.MsgBurn"), bytesField(2, new Uint8Array([1])));
  const body = concat(bytesField(1, any), ...(includeExtraMessage ? [bytesField(1, extra)] : []));
  const raw = concat(bytesField(1, body), bytesField(2, new Uint8Array()));
  let binary = "";
  for (const byte of raw) binary += String.fromCharCode(byte);
  return btoa(binary);
}

class FakeD1 {
  constructor({ cursor = null, orders = [] } = {}) {
    this.cursor = cursor;
    this.orders = orders;
    this.orderQuery = null;
    this.orderQueryArgs = null;
  }
  prepare(sql) {
    const db = this;
    const statement = args => ({
      async first() {
        if (sql.includes("SELECT chain_id, last_processed_height")) return db.cursor && { ...db.cursor };
        if (sql.includes("SELECT last_processed_height")) return db.cursor && { last_processed_height: db.cursor.last_processed_height };
        if (sql.includes("SELECT order_id FROM me_testnet_orders")) return null;
        if (sql.includes("SELECT order_id FROM me_testnet_payout_intents")) return null;
        throw new Error("Unexpected first query: " + sql);
      },
      async all() {
        if (sql.includes("SELECT * FROM me_testnet_orders")) { db.orderQuery = sql; db.orderQueryArgs = args; return { results: db.orders.map(order => ({ ...order })) }; }
        throw new Error("Unexpected all query: " + sql);
      },
      async run() {
        if (sql.includes("INSERT INTO me_testnet_block_scan_state")) {
          if (!db.cursor) db.cursor = { chain_id: args[0], last_processed_height: args[1], updated_at: args[2] };
          return { meta: { changes: 1 } };
        }
        if (sql.includes("UPDATE me_testnet_block_scan_state")) {
          if (db.cursor?.last_processed_height !== args[3]) return { meta: { changes: 0 } };
          db.cursor.last_processed_height = args[0];
          db.cursor.updated_at = args[1];
          return { meta: { changes: 1 } };
        }
        throw new Error("Unexpected run query: " + sql);
      }
    });
    return { bind: (...args) => statement(args), ...statement([]) };
  }
}

function mockFetch({ txs = [txBase64()], codes = [0], latest = "103", time = "2026-12-17T00:00:00Z" } = {}) {
  return async url => {
    const value = String(url);
    if (value.endsWith("/status")) {
      return Response.json({ result: { node_info: { network: "mechain_400-1" }, sync_info: { latest_block_height: latest } } });
    }
    if (value.includes("/block?height=")) {
      const height = new URL(value).searchParams.get("height");
      return Response.json({ result: { block: { header: { chain_id: "mechain_400-1", height, time }, data: { txs } } } });
    }
    if (value.includes("/block_results?height=")) {
      const height = new URL(value).searchParams.get("height");
      return Response.json({ result: { height, txs_results: codes.map(code => ({ code })) } });
    }
    throw new Error("Unexpected URL " + value);
  };
}

function openOrder() {
  return {
    order_id: "ME-TN-test-order",
    status: "AWAITING_MEC",
    source_tx_hash: null,
    expected_sender: SENDER,
    expected_mec_base_units: "104000000",
    deposit_address: RECEIVER,
    created_at: "2026-12-16T23:59:00.000Z"
  };
}

test("matches a successful ME Testnet block transfer and delegates confirmed block evidence", async () => {
  const db = new FakeD1({
    cursor: { chain_id: "mechain_400-1", last_processed_height: "100", updated_at: "t0" },
    orders: [openOrder()]
  });
  let verified = 0;
  const result = await scanMeTestnetBlocks({
    DB: db,
    ME_TESTNET_DEPOSIT_ADDRESS: RECEIVER,
    ME_TESTNET_RPC_URL: "https://beta-hub-26657.explorer-testnet.me",
    ME_TESTNET_FETCH: mockFetch()
  }, {
    now: () => "t1",
    verifyDeposit: async (request, orderId, blockEvidence) => {
      verified++;
      assert.equal(orderId, "ME-TN-test-order");
      const body = await request.json();
      assert.match(body.txHash, /^[A-F0-9]{64}$/);
      assert.equal(blockEvidence.sourceNetwork, "mechain_400-1");
      assert.equal(blockEvidence.height, "101");
      assert.equal(blockEvidence.latestHeight, "103");
      assert.equal(blockEvidence.confirmations, 3);
      assert.equal(blockEvidence.sender, SENDER);
      assert.equal(blockEvidence.recipient, RECEIVER);
      assert.equal(blockEvidence.amountBaseUnits, "104000000");
      assert.equal(blockEvidence.denom, "umec");
      return new Response(JSON.stringify({ status: "PAYOUT_QUEUED" }), { status: 200 });
    }
  });
  assert.equal(result.processedBlocks, 1);
  assert.equal(result.candidates, 1);
  assert.equal(result.verified, 1);
  assert.equal(result.payoutBroadcast, false);
  assert.equal(verified, 1);
  assert.equal(db.cursor.last_processed_height, "101");
});

test("does not scan a block until it has the required three confirmations", async () => {
  const db = new FakeD1({
    cursor: { chain_id: "mechain_400-1", last_processed_height: "100", updated_at: "t0" },
    orders: [openOrder()]
  });
  let blockReads = 0;
  const baseFetch = mockFetch({ latest: "102" });
  const fetchImpl = async (url, options) => {
    if (String(url).includes("/block?height=") || String(url).includes("/block_results?height=")) blockReads++;
    return baseFetch(url, options);
  };
  const result = await scanMeTestnetBlocks({
    DB: db,
    ME_TESTNET_DEPOSIT_ADDRESS: RECEIVER,
    ME_TESTNET_RPC_URL: "https://beta-hub-26657.explorer-testnet.me",
    ME_TESTNET_FETCH: fetchImpl
  }, { now: () => "t1", verifyDeposit: async () => new Response("{}", { status: 200 }) });
  assert.equal(result.processedBlocks, 0);
  assert.equal(result.candidates, 0);
  assert.equal(blockReads, 0);
  assert.equal(db.cursor.last_processed_height, "100");
});

test("does not match a MsgSend when the transaction contains an additional message", async () => {
  const db = new FakeD1({
    cursor: { chain_id: "mechain_400-1", last_processed_height: "100", updated_at: "t0" },
    orders: [openOrder()]
  });
  let verified = 0;
  const result = await scanMeTestnetBlocks({
    DB: db,
    ME_TESTNET_DEPOSIT_ADDRESS: RECEIVER,
    ME_TESTNET_FETCH: mockFetch({ txs: [txBase64(true)] })
  }, {
    now: () => "t1",
    verifyDeposit: async () => { verified++; return new Response("{}", { status: 200 }); }
  });
  assert.equal(result.candidates, 0);
  assert.equal(verified, 0);
  assert.equal(db.cursor.last_processed_height, "101");
});

test("retries payout-intent delivery for an already verified MEC deposit", async () => {
  const existingHash = "A".repeat(64);
  const pendingOrder = {
    ...openOrder(),
    status: "MEC_VERIFIED",
    source_tx_hash: existingHash
  };
  const db = new FakeD1({
    cursor: { chain_id: "mechain_400-1", last_processed_height: "100", updated_at: "t0" },
    orders: [pendingOrder]
  });
  let retried = 0;
  const result = await scanMeTestnetBlocks({
    DB: db,
    ME_TESTNET_DEPOSIT_ADDRESS: RECEIVER,
    ME_TESTNET_FETCH: mockFetch({ txs: [], codes: [] })
  }, {
    now: () => "t1",
    verifyDeposit: async (request, orderId) => {
      retried++;
      assert.equal(orderId, pendingOrder.order_id);
      const body = await request.json();
      assert.equal(body.txHash, existingHash);
      return new Response(JSON.stringify({ status: "PAYOUT_QUEUED" }), { status: 200 });
    }
  });
  assert.equal(retried, 1);
  assert.equal(result.deliveredOnRetry, 1);
  assert.equal(result.pendingDelivery, 0);
  assert.equal(result.candidates, 0);
  assert.equal(result.payoutBroadcast, false);
});

test("does not stall new block scanning when pending intent delivery is temporarily unavailable", async () => {
  const pendingOrder = {
    ...openOrder(),
    status: "MEC_VERIFIED",
    source_tx_hash: "C".repeat(64)
  };
  const db = new FakeD1({
    cursor: { chain_id: "mechain_400-1", last_processed_height: "100", updated_at: "t0" },
    orders: [pendingOrder]
  });
  const result = await scanMeTestnetBlocks({
    DB: db,
    ME_TESTNET_DEPOSIT_ADDRESS: RECEIVER,
    ME_TESTNET_FETCH: mockFetch({ txs: [], codes: [] })
  }, {
    now: () => "t1",
    verifyDeposit: async () => new Response(JSON.stringify({ error: "temporary_service_failure" }), { status: 503 })
  });
  assert.equal(result.pendingDeliveryErrors, 1);
  assert.equal(result.processedBlocks, 1);
  assert.equal(db.cursor.last_processed_height, "101");
});

test("retains a pending delivery for retry without rebinding its TxHash", async () => {
  const existingHash = "B".repeat(64);
  const pendingOrder = {
    ...openOrder(),
    status: "MEC_VERIFIED",
    source_tx_hash: existingHash
  };
  const db = new FakeD1({
    cursor: { chain_id: "mechain_400-1", last_processed_height: "100", updated_at: "t0" },
    orders: [pendingOrder]
  });
  const result = await scanMeTestnetBlocks({
    DB: db,
    ME_TESTNET_DEPOSIT_ADDRESS: RECEIVER,
    ME_TESTNET_FETCH: mockFetch({ txs: [], codes: [] })
  }, {
    now: () => "t1",
    verifyDeposit: async (request) => {
      assert.equal((await request.json()).txHash, existingHash);
      return new Response(JSON.stringify({ status: "MEC_VERIFIED", payoutIntentStatus: "PENDING_DELIVERY" }), { status: 202 });
    }
  });
  assert.equal(result.deliveredOnRetry, 0);
  assert.equal(result.pendingDelivery, 1);
  assert.equal(db.cursor.last_processed_height, "101");
});

test("does not match a failed transaction even if its protobuf is a matching MsgSend", async () => {
  const db = new FakeD1({
    cursor: { chain_id: "mechain_400-1", last_processed_height: "100", updated_at: "t0" },
    orders: [openOrder()]
  });
  let verified = 0;
  const result = await scanMeTestnetBlocks({
    DB: db,
    ME_TESTNET_DEPOSIT_ADDRESS: RECEIVER,
    ME_TESTNET_FETCH: mockFetch({ codes: [7] })
  }, {
    now: () => "t1",
    verifyDeposit: async () => { verified++; return new Response("{}", { status: 200 }); }
  });
  assert.equal(result.candidates, 0);
  assert.equal(verified, 0);
  assert.equal(db.cursor.last_processed_height, "101");
});

test("does not process a transfer when more than one active order matches", async () => {
  const second = { ...openOrder(), order_id: "ME-TN-another-order" };
  const db = new FakeD1({
    cursor: { chain_id: "mechain_400-1", last_processed_height: "100", updated_at: "t0" },
    orders: [openOrder(), second]
  });
  let verified = 0;
  const result = await scanMeTestnetBlocks({
    DB: db,
    ME_TESTNET_DEPOSIT_ADDRESS: RECEIVER,
    ME_TESTNET_FETCH: mockFetch()
  }, {
    now: () => "t1",
    verifyDeposit: async () => { verified++; return new Response("{}", { status: 200 }); }
  });
  assert.equal(result.candidates, 0);
  assert.equal(verified, 0);
  assert.equal(db.cursor.last_processed_height, "101");
});

test("keeps the cursor unchanged when the independent TxHash verifier rejects a block candidate", async () => {
  const db = new FakeD1({
    cursor: { chain_id: "mechain_400-1", last_processed_height: "100", updated_at: "t0" },
    orders: [openOrder()]
  });
  await assert.rejects(() => scanMeTestnetBlocks({
    DB: db,
    ME_TESTNET_DEPOSIT_ADDRESS: RECEIVER,
    ME_TESTNET_FETCH: mockFetch()
  }, {
    now: () => "t1",
    verifyDeposit: async () => new Response(JSON.stringify({
      error: "me_testnet_endpoint_rejected_request"
    }), { status: 422 })
  }), /candidate_verification_retry:me_testnet_endpoint_rejected_request/);
  assert.equal(db.cursor.last_processed_height, "100");
});

test("keeps the cursor unchanged if block results do not align with block transactions", async () => {
  const db = new FakeD1({
    cursor: { chain_id: "mechain_400-1", last_processed_height: "100", updated_at: "t0" },
    orders: [openOrder()]
  });
  await assert.rejects(() => scanMeTestnetBlocks({
    DB: db,
    ME_TESTNET_DEPOSIT_ADDRESS: RECEIVER,
    ME_TESTNET_FETCH: mockFetch({ codes: [] })
  }, {
    now: () => "t1",
    verifyDeposit: async () => new Response("{}", { status: 200 })
  }), /block_results_alignment_invalid/);
  assert.equal(db.cursor.last_processed_height, "100");
});


test("retries delivery for legacy verified deposits without admitting legacy unpaid quotes", async () => {
  const existingHash = "E".repeat(64);
  const legacyVerified = {
    ...openOrder(),
    created_at: "2026-12-13T00:00:00.000Z",
    status: "MEC_VERIFIED",
    source_tx_hash: existingHash
  };
  const db = new FakeD1({
    cursor: { chain_id: "mechain_400-1", last_processed_height: "100", updated_at: "t0" },
    orders: [legacyVerified]
  });
  let retried = 0;
  const result = await scanMeTestnetBlocks({
    DB: db,
    ME_TESTNET_DEPOSIT_ADDRESS: RECEIVER,
    ME_TESTNET_FETCH: mockFetch({ txs: [], codes: [] })
  }, {
    now: () => "t1",
    verifyDeposit: async request => {
      retried++;
      assert.equal((await request.json()).txHash, existingHash);
      return new Response("{}", { status: 200 });
    }
  });
  assert.equal(retried, 1);
  assert.equal(result.deliveredOnRetry, 1);
  assert.match(db.orderQuery, /status = 'AWAITING_MEC' AND source_tx_hash IS NULL AND created_at >= \?/);
  assert.match(db.orderQuery, /OR \(status = 'MEC_VERIFIED' AND source_tx_hash IS NOT NULL\)/);
  assert.equal(db.orderQueryArgs[0], "2026-12-16T10:09:15.000Z");
});

test("does not guess or create an ME Testnet scan cursor when none is initialized", async () => {
  const db = new FakeD1({ orders: [openOrder()] });
  let blockReads = 0;
  const baseFetch = mockFetch();
  const fetchImpl = async (url, options) => {
    if (String(url).includes("/block?height=") || String(url).includes("/block_results?height=")) blockReads++;
    return baseFetch(url, options);
  };
  let verified = 0;
  const result = await scanMeTestnetBlocks({
    DB: db,
    ME_TESTNET_DEPOSIT_ADDRESS: RECEIVER,
    ME_TESTNET_RPC_URL: "https://beta-hub-26657.explorer-testnet.me",
    ME_TESTNET_FETCH: fetchImpl
  }, {
    now: () => "t1",
    verifyDeposit: async () => { verified++; return new Response("{}", { status: 200 }); }
  });

  assert.equal(result.skipped, true);
  assert.equal(result.reason, "cursor_not_initialized");
  assert.equal(result.lastProcessedHeight, null);
  assert.equal(result.processedBlocks, 0);
  assert.equal(result.payoutBroadcast, false);
  assert.equal(db.cursor, null);
  assert.equal(blockReads, 0);
  assert.equal(verified, 0);
});
