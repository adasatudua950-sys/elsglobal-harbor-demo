-- Persist the BSC Testnet settlement against the immutable ME order and intent.
-- The order status remains PAYOUT_QUEUED in storage for backwards compatibility;
-- the public status projection reports SELESAI only when both records are confirmed.

ALTER TABLE me_testnet_orders ADD COLUMN payout_request_id TEXT;
ALTER TABLE me_testnet_orders ADD COLUMN payout_tx_hash TEXT;
ALTER TABLE me_testnet_orders ADD COLUMN payout_confirmed_at TEXT;

-- The order-side quarantine trigger references the intent table; temporarily drop
-- it while replacing that table, then restore it below.
DROP TRIGGER IF EXISTS trg_me_testnet_order_review_quarantines_intent;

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

-- Restore the order-side quarantine trigger after replacing the intent table.
CREATE TRIGGER IF NOT EXISTS trg_me_testnet_order_review_quarantines_intent
AFTER UPDATE OF status ON me_testnet_orders
WHEN NEW.status = 'REVIEW' AND OLD.status <> 'REVIEW'
BEGIN
  UPDATE me_testnet_payout_intents
  SET status = 'REVIEW', updated_at = NEW.updated_at
  WHERE order_id = NEW.order_id
    AND source_tx_hash = NEW.source_tx_hash
    AND status = 'QUEUED';
END;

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

-- A confirmed payout completes the order and releases the sender's active-order lock.
DROP TRIGGER IF EXISTS trg_me_testnet_one_active_order_per_sender_insert;
DROP TRIGGER IF EXISTS trg_me_testnet_one_active_order_per_sender_update;

CREATE TRIGGER trg_me_testnet_one_active_order_per_sender_insert
BEFORE INSERT ON me_testnet_orders
WHEN NEW.status IN ('AWAITING_MEC', 'MEC_VERIFIED', 'PAYOUT_QUEUED', 'REVIEW')
 AND COALESCE(NEW.payout_intent_status, '') <> 'CONFIRMED'
 AND EXISTS (
   SELECT 1 FROM me_testnet_orders o
   WHERE lower(o.expected_sender) = lower(NEW.expected_sender)
     AND o.status IN ('AWAITING_MEC', 'MEC_VERIFIED', 'PAYOUT_QUEUED', 'REVIEW')
     AND COALESCE(o.payout_intent_status, '') <> 'CONFIRMED'
     AND NOT EXISTS (
       SELECT 1 FROM me_testnet_order_cancellations c WHERE c.order_id = o.order_id
     )
 )
BEGIN
  SELECT RAISE(ABORT, 'sender_has_active_me_testnet_order');
END;

CREATE TRIGGER trg_me_testnet_one_active_order_per_sender_update
BEFORE UPDATE OF status, expected_sender, payout_intent_status ON me_testnet_orders
WHEN NEW.status IN ('AWAITING_MEC', 'MEC_VERIFIED', 'PAYOUT_QUEUED', 'REVIEW')
 AND COALESCE(NEW.payout_intent_status, '') <> 'CONFIRMED'
 AND EXISTS (
   SELECT 1 FROM me_testnet_orders o
   WHERE o.order_id <> NEW.order_id
     AND lower(o.expected_sender) = lower(NEW.expected_sender)
     AND o.status IN ('AWAITING_MEC', 'MEC_VERIFIED', 'PAYOUT_QUEUED', 'REVIEW')
     AND COALESCE(o.payout_intent_status, '') <> 'CONFIRMED'
     AND NOT EXISTS (
       SELECT 1 FROM me_testnet_order_cancellations c WHERE c.order_id = o.order_id
     )
 )
BEGIN
  SELECT RAISE(ABORT, 'sender_has_active_me_testnet_order');
END;
