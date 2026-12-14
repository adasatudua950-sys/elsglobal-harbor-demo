-- GitHub Actions callback replay protection and evidence-only verification records.
-- This migration deliberately does not alter order status or payout intent tables.

CREATE TABLE IF NOT EXISTS me_testnet_github_callback_nonces (
  nonce TEXT PRIMARY KEY,
  issued_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  consumed_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_me_testnet_github_callback_nonces_expiry
  ON me_testnet_github_callback_nonces(expires_at);

CREATE TABLE IF NOT EXISTS me_testnet_github_verification_evidence (
  order_id TEXT PRIMARY KEY REFERENCES me_testnet_orders(order_id),
  tx_hash TEXT NOT NULL UNIQUE,
  evidence_json TEXT NOT NULL,
  received_at TEXT NOT NULL
);
