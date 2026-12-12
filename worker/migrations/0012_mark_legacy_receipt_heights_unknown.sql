-- Make the synthetic height used when migration 0008 backfills legacy
-- order-level receipts explicitly distinguishable from chain-verified heights.
-- Migration 0008 had no block-height field available on the legacy order row,
-- so its literal height "1" is a placeholder, not an asserted chain fact.

ALTER TABLE mec_usdt_incoming_transfers
ADD COLUMN height_is_known INTEGER NOT NULL DEFAULT 1
CHECK (height_is_known IN (0, 1));

DROP TRIGGER IF EXISTS mec_usdt_incoming_transfers_immutable_update;

UPDATE mec_usdt_incoming_transfers
SET height_is_known = 0
WHERE height = '1'
  AND expected_version = 0
  AND EXISTS (
    SELECT 1
    FROM mec_usdt_orders o
    WHERE o.order_id = mec_usdt_incoming_transfers.order_id
      AND upper(o.incoming_mec_tx_hash) = mec_usdt_incoming_transfers.tx_hash
      AND o.incoming_sender = mec_usdt_incoming_transfers.sender
      AND o.actual_mec_base_units = mec_usdt_incoming_transfers.amount_mec_base_units
      AND o.incoming_verified_at = mec_usdt_incoming_transfers.verified_at
      AND o.actual_mec_base_units = mec_usdt_incoming_transfers.total_after_base_units
  );

CREATE TRIGGER mec_usdt_incoming_transfers_immutable_update
BEFORE UPDATE ON mec_usdt_incoming_transfers
BEGIN
  SELECT RAISE(ABORT, 'INCOMING_MEC_TRANSFER_EVIDENCE_IS_IMMUTABLE');
END;
