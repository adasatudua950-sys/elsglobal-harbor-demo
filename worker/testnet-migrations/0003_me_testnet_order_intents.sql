-- Isolated ME Hub Testnet order intake and authenticated payout-intent queue.
-- These records are separate from production MEC orders and from executable
-- BSC payout requests. QUEUED intents are not signed or broadcast automatically.

CREATE TABLE IF NOT EXISTS me_testnet_orders (
  order_id TEXT PRIMARY KEY,
  idempotency_key TEXT NOT NULL UNIQUE,
  source_network_id TEXT NOT NULL CHECK (source_network_id = 'mechain_400-1'),
  expected_sender TEXT NOT NULL,
  deposit_address TEXT NOT NULL,
  expected_mec_base_units TEXT NOT NULL,
  payout_recipient TEXT NOT NULL,
  locked_usdt_base_units TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('AWAITING_MEC', 'MEC_VERIFIED', 'PAYOUT_QUEUED', 'REVIEW')),
  source_tx_hash TEXT UNIQUE,
  verified_mec_base_units TEXT,
  source_height TEXT,
  source_evidence_json TEXT,
  payout_intent_status TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_me_testnet_orders_status
  ON me_testnet_orders(status, updated_at);

CREATE TABLE IF NOT EXISTS me_testnet_payout_intents (
  order_id TEXT PRIMARY KEY,
  source_tx_hash TEXT NOT NULL UNIQUE,
  source_network_id TEXT NOT NULL CHECK (source_network_id = 'mechain_400-1'),
  source_sender TEXT NOT NULL,
  source_deposit_address TEXT NOT NULL,
  source_amount_base_units TEXT NOT NULL,
  recipient TEXT NOT NULL,
  amount_base_units TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('QUEUED', 'REVIEW')),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS me_testnet_service_nonces (
  nonce TEXT PRIMARY KEY,
  issued_at TEXT NOT NULL,
  consumed_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_me_testnet_service_nonces_time
  ON me_testnet_service_nonces(consumed_at);
