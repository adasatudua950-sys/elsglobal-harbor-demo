CREATE TABLE IF NOT EXISTS testnet_payout_requests (
  request_id TEXT PRIMARY KEY,
  recipient TEXT NOT NULL,
  amount_base_units TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('PREPARING', 'SIGNED', 'SUBMITTED', 'CONFIRMED', 'FAILED', 'REVIEW')),
  tx_hash TEXT UNIQUE,
  raw_signed_tx TEXT,
  error_code TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_testnet_payout_status
  ON testnet_payout_requests(status, updated_at);

CREATE UNIQUE INDEX IF NOT EXISTS idx_one_active_testnet_payout
  ON testnet_payout_requests((1))
  WHERE status IN ('PREPARING', 'SIGNED', 'SUBMITTED');
