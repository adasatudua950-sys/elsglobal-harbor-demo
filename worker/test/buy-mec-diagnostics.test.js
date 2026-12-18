import test from "node:test";
import assert from "node:assert/strict";
import { inspectBuyMecReadiness } from "../src/buy-mec-diagnostics.js";

const columns = [
  "order_id", "idempotency_key", "stablecoin_symbol", "stablecoin_contract_address",
  "expected_stablecoin_base_units", "requested_mec_base_units", "locked_rate_cents",
  "expected_bsc_sender_address", "expected_bsc_recipient_address", "expected_me_recipient_address",
  "status", "incoming_bsc_tx_hash", "incoming_bsc_sender", "incoming_bsc_recipient",
  "incoming_bsc_amount_base_units", "incoming_bsc_block_number", "incoming_bsc_confirmations",
  "incoming_bsc_verified_at", "incoming_bsc_block_hash", "payout_me_tx_hash", "payout_me_sender",
  "payout_me_recipient", "payout_me_amount_base_units", "payout_me_height",
  "payout_me_confirmed_at", "created_at", "updated_at"
];
const triggers = [
  "mec_buy_orders_initial_state_only",
  "mec_buy_orders_valid_status_transition",
  "mec_buy_orders_status_requires_evidence",
  "mec_buy_orders_quote_immutable",
  "mec_buy_orders_incoming_evidence_immutable",
  "mec_buy_orders_payout_evidence_immutable",
  "mec_buy_orders_no_delete",
  "mec_buy_orders_new_payment_requires_block_hash",
  "mec_buy_orders_incoming_block_hash_immutable"
];

function readyDb(cursor = null, missingColumn = null) {
  return {
    prepare(sql) {
      if (sql.includes("sqlite_master") && sql.includes("type = 'table'")) {
        return { bind: async (...names) => ({ all: async () => ({
          results: names.filter(name => name !== "unused").map(name => ({ name }))
        }) }) };
      }
      if (sql.includes("PRAGMA table_info(mec_buy_orders)")) {
        return { all: async () => ({ results: columns.filter(name => name !== missingColumn).map(name => ({ name })) }) };
      }
      if (sql.includes("type = 'trigger'")) {
        return { bind: async (...names) => ({ all: async () => ({ results: names.map(name => ({ name })) }) }) };
      }
      if (sql.includes("FROM mec_bsc_buy_scan_cursor")) {
        return { first: async () => cursor };
      }
      throw new Error("Unexpected SQL: " + sql);
    }
  };
}

test("Buy MEC diagnostics recognizes migrated schema but keeps scanner not ready without a cursor", async () => {
  const result = await inspectBuyMecReadiness(readyDb(), {
    buyEnabled: false, scannerEnabled: false, rpcUrl: "https://bsc-dataseed.bnbchain.org"
  });
  assert.equal(result.database.schemaReady, true);
  assert.equal(result.database.orderColumnsReady, true);
  assert.equal(result.database.orderTriggersReady, true);
  assert.equal(result.database.scannerTablesReady, true);
  assert.equal(result.scanner.cursorInitialized, false);
  assert.equal(result.scanner.ready, false);
  assert.equal(result.scanner.reason, "cursor_not_initialized");
  assert.equal(result.buyMecEnabled, false);
});

test("Buy MEC scanner readiness requires the correct chain cursor and HTTPS RPC", async () => {
  const result = await inspectBuyMecReadiness(readyDb({
    chain_id: "bsc-mainnet", last_processed_block: "123456"
  }), {
    buyEnabled: true, scannerEnabled: true, rpcUrl: "https://bsc-dataseed.bnbchain.org"
  });
  assert.equal(result.scanner.cursorInitialized, true);
  assert.equal(result.scanner.ready, true);
  assert.equal(result.scanner.reason, "ready");
  assert.equal(result.scanner.lastProcessedBlock, "123456");
});

test("Buy MEC diagnostics fails closed for missing schema columns and unsafe RPC URLs", async () => {
  const missing = await inspectBuyMecReadiness(readyDb(null, "incoming_bsc_block_hash"), {
    rpcUrl: "http://bsc.example"
  });
  assert.equal(missing.database.schemaReady, false);
  assert.equal(missing.database.orderColumnsReady, false);
  assert.equal(missing.scanner.ready, false);
  assert.equal(missing.scanner.reason, "schema_not_ready");
});

test("Buy MEC diagnostics fails closed when the cursor belongs to another chain", async () => {
  const result = await inspectBuyMecReadiness(readyDb({
    chain_id: "bsc-testnet", last_processed_block: "123456"
  }), {
    scannerEnabled: true, rpcUrl: "https://bsc-dataseed.bnbchain.org"
  });
  assert.equal(result.scanner.cursorInitialized, false);
  assert.equal(result.scanner.ready, false);
  assert.equal(result.scanner.reason, "cursor_not_initialized");
});
