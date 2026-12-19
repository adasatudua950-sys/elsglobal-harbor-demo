-- Preserve the canonical BSC block identity with each incoming Buy MEC payment.
-- Existing rows remain readable; new payment evidence must include a valid block hash.
ALTER TABLE mec_buy_orders ADD COLUMN incoming_bsc_block_hash TEXT
  CHECK (incoming_bsc_block_hash IS NULL OR (
    length(incoming_bsc_block_hash) = 66
    AND lower(substr(incoming_bsc_block_hash,1,2)) = '0x'
    AND lower(substr(incoming_bsc_block_hash,3)) NOT GLOB '*[^0-9a-f]*'
  ));

CREATE TRIGGER mec_buy_orders_new_payment_requires_block_hash
BEFORE UPDATE OF incoming_bsc_tx_hash ON mec_buy_orders
WHEN OLD.incoming_bsc_tx_hash IS NULL AND NEW.incoming_bsc_tx_hash IS NOT NULL
  AND NEW.incoming_bsc_block_hash IS NULL
BEGIN
  SELECT RAISE(ABORT, 'BSC_BUY_PAYMENT_BLOCK_HASH_REQUIRED');
END;

CREATE TRIGGER mec_buy_orders_incoming_block_hash_immutable
BEFORE UPDATE ON mec_buy_orders
WHEN OLD.incoming_bsc_tx_hash IS NOT NULL
  AND NEW.incoming_bsc_block_hash IS NOT OLD.incoming_bsc_block_hash
BEGIN
  SELECT RAISE(ABORT, 'BSC_BUY_PAYMENT_BLOCK_HASH_IS_IMMUTABLE');
END;
