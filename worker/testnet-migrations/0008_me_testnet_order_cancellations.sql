-- Preserve cancelled unpaid ME Testnet orders while releasing their sender lock.
-- Cancellation is represented separately so the original immutable quote and order
-- record remain intact. The gateway only inserts a cancellation for AWAITING_MEC
-- orders with no source transaction, payout intent, or GitHub verification evidence.

CREATE TABLE IF NOT EXISTS me_testnet_order_cancellations (
  order_id TEXT PRIMARY KEY REFERENCES me_testnet_orders(order_id),
  cancelled_at TEXT NOT NULL,
  reason TEXT NOT NULL CHECK (reason = 'ADMIN_CANCELLED_AWAITING_MEC')
);

CREATE INDEX IF NOT EXISTS idx_me_testnet_order_cancellations_time
  ON me_testnet_order_cancellations(cancelled_at);

-- Replace the original partial unique index with equivalent trigger enforcement
-- that ignores an order only after a durable cancellation record exists.
DROP INDEX IF EXISTS idx_one_active_me_testnet_order_per_sender_v2;
DROP INDEX IF EXISTS idx_one_active_me_testnet_order_per_sender;

CREATE TRIGGER IF NOT EXISTS trg_me_testnet_one_active_order_per_sender_insert
BEFORE INSERT ON me_testnet_orders
WHEN NEW.status IN ('AWAITING_MEC', 'MEC_VERIFIED', 'PAYOUT_QUEUED', 'REVIEW')
 AND EXISTS (
   SELECT 1
   FROM me_testnet_orders o
   WHERE lower(o.expected_sender) = lower(NEW.expected_sender)
     AND o.status IN ('AWAITING_MEC', 'MEC_VERIFIED', 'PAYOUT_QUEUED', 'REVIEW')
     AND NOT EXISTS (
       SELECT 1 FROM me_testnet_order_cancellations c WHERE c.order_id = o.order_id
     )
 )
BEGIN
  SELECT RAISE(ABORT, 'sender_has_active_me_testnet_order');
END;

CREATE TRIGGER IF NOT EXISTS trg_me_testnet_one_active_order_per_sender_update
BEFORE UPDATE OF status, expected_sender ON me_testnet_orders
WHEN NEW.status IN ('AWAITING_MEC', 'MEC_VERIFIED', 'PAYOUT_QUEUED', 'REVIEW')
 AND EXISTS (
   SELECT 1
   FROM me_testnet_orders o
   WHERE o.order_id <> NEW.order_id
     AND lower(o.expected_sender) = lower(NEW.expected_sender)
     AND o.status IN ('AWAITING_MEC', 'MEC_VERIFIED', 'PAYOUT_QUEUED', 'REVIEW')
     AND NOT EXISTS (
       SELECT 1 FROM me_testnet_order_cancellations c WHERE c.order_id = o.order_id
     )
 )
BEGIN
  SELECT RAISE(ABORT, 'sender_has_active_me_testnet_order');
END;
