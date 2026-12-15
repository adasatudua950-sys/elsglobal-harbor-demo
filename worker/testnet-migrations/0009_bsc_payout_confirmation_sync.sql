-- Persist the BSC Testnet settlement against the immutable ME order and intent.
-- The order status remains PAYOUT_QUEUED in storage for backwards compatibility;
-- the public status projection reports SELESAI only when both records are confirmed.

ALTER TABLE me_testnet_orders ADD COLUMN payout_request_id TEXT;
ALTER TABLE me_testnet_orders ADD COLUMN payout_tx_hash TEXT;
ALTER TABLE me_testnet_orders ADD COLUMN payout_confirmed_at TEXT;

CREATE TABLE me_testnet_payout_intents_v2 (
  order_id TEXT PRIMARY KEY,
  source_tx_hash TEXT NOT NULL UNIQUE,
  source_network_id TEXT NOT NULL CHECK (source_network_id = 'mechain_400-1'),
  source_sender TEXT NOT NULL,
  source_deposit_address TEXT NOT NULL,
  source_amount_base_units TEXT NOT NULL,
  recipient TEXT NOT NULL,
  amount_base_units TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('QUEUED', 'REVIEW', 'CONFIRMED')),
  payout_request_id TEXT UNIQUE,
  bsc_tx_hash TEXT UNIQUE,
  confirmed_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

INSERT INTO me_testnet_payout_intents_v2 (
  order_id, source_tx_hash, source_network_id, source_sender,
  source_deposit_address, source_amount_base_units, recipient,
  amount_base_units, status, created_at, updated_at
)
SELECT order_id, source_tx_hash, source_network_id, source_sender,
  source_deposit_address, source_amount_base_units, recipient,
  amount_base_units, status, created_at, updated_at
FROM me_testnet_payout_intents;

DROP TABLE me_testnet_payout_intents;
ALTER TABLE me_testnet_payout_intents_v2 RENAME TO me_testnet_payout_intents;

CREATE INDEX IF NOT EXISTS idx_me_testnet_payout_intents_status
  ON me_testnet_payout_intents(status, updated_at);

-- Recreate the insert-side quarantine trigger after replacing the intents table.
CREATE TRIGGER IF NOT EXISTS trg_me_testnet_intent_insert_respects_review
AFTER INSERT ON me_testnet_payout_intents
WHEN EXISTS (
  SELECT 1 FROM me_testnet_orders
  WHERE order_id = NEW.order_id
    AND source_tx_hash = NEW.source_tx_hash
    AND status = 'REVIEW'
)
BEGIN
  UPDATE me_testnet_payout_intents
  SET status = 'REVIEW', updated_at = NEW.updated_at
  WHERE order_id = NEW.order_id
    AND source_tx_hash = NEW.source_tx_hash
    AND status = 'QUEUED';
END;
