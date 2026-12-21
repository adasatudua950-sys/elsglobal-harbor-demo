const REQUIRED_ORDER_COLUMNS = [
  "order_id", "idempotency_key", "stablecoin_symbol", "stablecoin_contract_address",
  "expected_stablecoin_base_units", "requested_mec_base_units", "locked_rate_cents",
  "expected_bsc_sender_address", "expected_bsc_recipient_address", "expected_me_recipient_address",
  "expected_me_payout_sender_address", "status", "incoming_bsc_tx_hash", "incoming_bsc_sender", "incoming_bsc_recipient",
  "incoming_bsc_amount_base_units", "incoming_bsc_block_number", "incoming_bsc_confirmations",
  "incoming_bsc_verified_at", "incoming_bsc_block_hash", "payout_me_tx_hash", "payout_me_sender",
  "payout_me_recipient", "payout_me_amount_base_units", "payout_me_height",
  "payout_me_confirmed_at", "created_at", "updated_at"
];

const REQUIRED_CURSOR_COLUMNS = ["singleton_id", "chain_id", "last_processed_block", "updated_at"];
const REQUIRED_REVIEW_COLUMNS = [
  "tx_hash", "token_contract", "token_symbol", "sender", "recipient",
  "amount_base_units", "block_number", "review_reason", "status", "first_seen_at", "reviewed_at"
];

const REQUIRED_ORDER_TRIGGERS = [
  "mec_buy_orders_initial_state_only",
  "mec_buy_orders_payout_sender_required_on_insert",
  "mec_buy_orders_valid_status_transition",
  "mec_buy_orders_status_requires_evidence",
  "mec_buy_orders_quote_immutable",
  "mec_buy_orders_incoming_evidence_immutable",
  "mec_buy_orders_payout_evidence_immutable",
  "mec_buy_orders_no_delete",
  "mec_buy_orders_new_payment_requires_block_hash",
  "mec_buy_orders_incoming_block_hash_immutable"
];

function inspectRpcUrl(value) {
  if (typeof value !== "string" || !value.trim()) {
    return { configured: false, valid: false, reason: "rpc_url_not_configured" };
  }
  try {
    const url = new URL(value);
    const valid = url.protocol === "https:" && !url.username && !url.password &&
      !url.port && !url.search && !url.hash;
    return { configured: true, valid, reason: valid ? "https_rpc_configured" : "https_rpc_required" };
  } catch {
    return { configured: true, valid: false, reason: "invalid_rpc_url" };
  }
}

/**
 * Read-only readiness inspection for the isolated Buy MEC ledger and scanner.
 * It never initializes a cursor, changes D1, calls an RPC, or enables a feature.
 */
export async function inspectBuyMecReadiness(db, {
  buyEnabled = false, scannerEnabled = false, rpcUrl
} = {}) {
  const rpc = inspectRpcUrl(rpcUrl);
  const empty = {
    database: {
      configured: Boolean(db && typeof db.prepare === "function"),
      ordersTableReady: false,
      orderColumnsReady: false,
      presentOrderColumnCount: 0,
      requiredOrderColumnCount: REQUIRED_ORDER_COLUMNS.length,
      orderTriggersReady: false,
      installedOrderTriggerCount: 0,
      requiredOrderTriggerCount: REQUIRED_ORDER_TRIGGERS.length,
      scannerTablesReady: false,
      scannerColumnsReady: false,
      presentScannerColumnCount: 0,
      requiredScannerColumnCount: REQUIRED_CURSOR_COLUMNS.length + REQUIRED_REVIEW_COLUMNS.length,
      schemaReady: false,
      reason: "database_not_ready"
    },
    scanner: {
      enabled: scannerEnabled,
      schemaReady: false,
      cursorInitialized: false,
      rpcConfigured: rpc.configured,
      rpcUrlValid: rpc.valid,
      ready: false,
      lastProcessedBlock: null,
      reason: "database_not_ready"
    },
    buyMecEnabled: buyEnabled,
    scannerEnabled
  };
  if (!db || typeof db.prepare !== "function") return empty;

  try {
    const tableRows = await db.prepare(
      "SELECT name FROM sqlite_master WHERE type = 'table' AND name IN (?, ?, ?)"
    ).bind("mec_buy_orders", "mec_bsc_buy_scan_cursor", "mec_bsc_buy_review_queue").all();
    const tables = new Set((tableRows.results || []).map(row => row.name));
    const ordersTableReady = tables.has("mec_buy_orders");
    const scannerTablesExist = tables.has("mec_bsc_buy_scan_cursor") &&
      tables.has("mec_bsc_buy_review_queue");
    let cursorColumns = new Set();
    let reviewColumns = new Set();
    if (tables.has("mec_bsc_buy_scan_cursor")) {
      const rows = await db.prepare("PRAGMA table_info(mec_bsc_buy_scan_cursor)").all();
      cursorColumns = new Set((rows.results || []).map(column => column.name));
    }
    if (tables.has("mec_bsc_buy_review_queue")) {
      const rows = await db.prepare("PRAGMA table_info(mec_bsc_buy_review_queue)").all();
      reviewColumns = new Set((rows.results || []).map(column => column.name));
    }
    const presentScannerColumnCount =
      REQUIRED_CURSOR_COLUMNS.filter(name => cursorColumns.has(name)).length +
      REQUIRED_REVIEW_COLUMNS.filter(name => reviewColumns.has(name)).length;
    const scannerColumnsReady = presentScannerColumnCount ===
      REQUIRED_CURSOR_COLUMNS.length + REQUIRED_REVIEW_COLUMNS.length;
    const scannerTablesReady = scannerTablesExist && scannerColumnsReady;

    let columnNames = new Set();
    if (ordersTableReady) {
      const columns = await db.prepare("PRAGMA table_info(mec_buy_orders)").all();
      columnNames = new Set((columns.results || []).map(column => column.name));
    }
    const presentOrderColumnCount = REQUIRED_ORDER_COLUMNS.filter(name => columnNames.has(name)).length;
    const orderColumnsReady = ordersTableReady && presentOrderColumnCount === REQUIRED_ORDER_COLUMNS.length;

    let triggerNames = new Set();
    if (ordersTableReady) {
      const triggerRows = await db.prepare(
        "SELECT name FROM sqlite_master WHERE type = 'trigger' AND name IN (" +
        REQUIRED_ORDER_TRIGGERS.map(() => "?").join(", ") + ")"
      ).bind(...REQUIRED_ORDER_TRIGGERS).all();
      triggerNames = new Set((triggerRows.results || []).map(row => row.name));
    }
    const installedOrderTriggerCount = REQUIRED_ORDER_TRIGGERS.filter(name => triggerNames.has(name)).length;
    const orderTriggersReady = installedOrderTriggerCount === REQUIRED_ORDER_TRIGGERS.length;
    const schemaReady = ordersTableReady && orderColumnsReady && orderTriggersReady && scannerTablesReady;

    let cursor = null;
    if (scannerTablesReady) {
      cursor = await db.prepare(
        "SELECT chain_id, last_processed_block FROM mec_bsc_buy_scan_cursor WHERE singleton_id = 1"
      ).first();
    }
    const cursorInitialized = Boolean(
      cursor && cursor.chain_id === "bsc-mainnet" &&
      /^(0|[1-9][0-9]*)$/.test(String(cursor.last_processed_block ?? ""))
    );
    const scannerReady = schemaReady && cursorInitialized && rpc.valid;

    return {
      database: {
        configured: true,
        ordersTableReady,
        orderColumnsReady,
        presentOrderColumnCount,
        requiredOrderColumnCount: REQUIRED_ORDER_COLUMNS.length,
        orderTriggersReady,
        installedOrderTriggerCount,
        requiredOrderTriggerCount: REQUIRED_ORDER_TRIGGERS.length,
        scannerTablesReady,
        scannerColumnsReady,
        presentScannerColumnCount,
        requiredScannerColumnCount: REQUIRED_CURSOR_COLUMNS.length + REQUIRED_REVIEW_COLUMNS.length,
        schemaReady,
        reason: schemaReady ? "buy_mec_schema_ready" : "buy_mec_schema_incomplete"
      },
      scanner: {
        enabled: scannerEnabled,
        schemaReady,
        cursorInitialized,
        rpcConfigured: rpc.configured,
        rpcUrlValid: rpc.valid,
        ready: scannerReady,
        lastProcessedBlock: cursorInitialized ? String(cursor.last_processed_block) : null,
        reason: !schemaReady ? "schema_not_ready" :
          !cursorInitialized ? "cursor_not_initialized" :
          !rpc.valid ? rpc.reason : scannerEnabled ? "ready" : "disabled"
      },
      buyMecEnabled: buyEnabled,
      scannerEnabled
    };
  } catch {
    return {
      ...empty,
      database: { ...empty.database, configured: true, reason: "buy_mec_schema_inspection_failed" },
      scanner: { ...empty.scanner, reason: "buy_mec_scanner_inspection_failed" }
    };
  }
}
