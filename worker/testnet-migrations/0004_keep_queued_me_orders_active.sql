-- A queued BSC intent is not a completed payout. Keep the sender locked
-- until a separate payout settlement process explicitly closes the order.
-- Create the stricter index first: if legacy duplicate queued rows exist, this
-- statement fails while the original active-order index remains intact.
CREATE UNIQUE INDEX IF NOT EXISTS idx_one_active_me_testnet_order_per_sender_v2
  ON me_testnet_orders(lower(expected_sender))
  WHERE status IN ('AWAITING_MEC', 'MEC_VERIFIED', 'PAYOUT_QUEUED', 'REVIEW');

DROP INDEX IF EXISTS idx_one_active_me_testnet_order_per_sender;
