PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS orders (
  id TEXT PRIMARY KEY,
  status TEXT NOT NULL CHECK (status IN (
    'AWAITING_DEPOSIT',
    'DETECTED',
    'VERIFIED',
    'READY_FOR_PAYOUT',
    'PAID',
    'EXPIRED_FUNDS_REVIEW',
    'MANUAL_REVIEW',
    'PAYOUT_FAILED',
    'CANCELLED'
  )),
  network TEXT NOT NULL CHECK (network IN ('mainnet', 'testnet')),
  mec_receive_address TEXT NOT NULL,
  usdt_recipient_address TEXT NOT NULL,
  locked_price_usd TEXT NOT NULL,
  redemption_mec TEXT NOT NULL,
  buffer_rate TEXT NOT NULL DEFAULT '0.04',
  expected_deposit_mec TEXT NOT NULL,
  verified_deposit_mec TEXT NOT NULL DEFAULT '0',
  quoted_usdt TEXT NOT NULL,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_orders_status_expiry
  ON orders(status, expires_at);

CREATE TABLE IF NOT EXISTS deposits (
  id TEXT PRIMARY KEY,
  order_id TEXT NOT NULL REFERENCES orders(id),
  network TEXT NOT NULL CHECK (network IN ('mainnet', 'testnet')),
  tx_hash TEXT NOT NULL,
  sender_address TEXT,
  recipient_address TEXT NOT NULL,
  amount_mec TEXT NOT NULL,
  block_height TEXT,
  verified_at TEXT,
  created_at TEXT NOT NULL,
  UNIQUE(network, tx_hash)
);

CREATE INDEX IF NOT EXISTS idx_deposits_order
  ON deposits(order_id);

CREATE TABLE IF NOT EXISTS payouts (
  id TEXT PRIMARY KEY,
  order_id TEXT NOT NULL REFERENCES orders(id),
  token_network TEXT NOT NULL DEFAULT 'bep20',
  token_symbol TEXT NOT NULL DEFAULT 'USDT',
  recipient_address TEXT NOT NULL,
  amount_usdt TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN (
    'DISABLED',
    'PENDING_REVIEW',
    'SUBMITTED',
    'CONFIRMED',
    'FAILED'
  )),
  idempotency_key TEXT NOT NULL UNIQUE,
  tx_hash TEXT UNIQUE,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_payouts_order
  ON payouts(order_id);

CREATE TABLE IF NOT EXISTS audit_log (
  id TEXT PRIMARY KEY,
  order_id TEXT,
  event_type TEXT NOT NULL,
  details_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_audit_order_time
  ON audit_log(order_id, created_at);
