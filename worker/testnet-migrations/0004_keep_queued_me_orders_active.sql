-- A queued BSC intent is not a completed payout. Keep the sender locked
-- until a separate payout settlement process explicitly closes the order.
DROP INDEX IF EXISTS idx_one_active_me_testnet_order_per_sender;

CREATE UNIQUE INDEX IF NOT EXISTS idx_one_active_me_testnet_order_per_sender
  ON me_testnet_orders(lower(expected_sender))
  WHERE status IN ('AWAITING_MEC', 'MEC_VERIFIED', 'PAYOUT_QUEUED', 'REVIEW');
