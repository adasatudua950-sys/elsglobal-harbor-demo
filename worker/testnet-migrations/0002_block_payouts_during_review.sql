-- REVIEW means the payout outcome is ambiguous and requires reconciliation.
-- Keep it inside the single-unresolved-payout invariant so a second payout
-- cannot duplicate a transfer that may already have reached the chain.
-- If multiple historical REVIEW rows exist, this CREATE UNIQUE INDEX fails
-- safely before the old index is dropped. Reconcile those rows manually first.
CREATE UNIQUE INDEX IF NOT EXISTS idx_one_unresolved_testnet_payout
  ON testnet_payout_requests((1))
  WHERE status IN ('PREPARING', 'SIGNED', 'SUBMITTED', 'REVIEW');

DROP INDEX IF EXISTS idx_one_active_testnet_payout;
