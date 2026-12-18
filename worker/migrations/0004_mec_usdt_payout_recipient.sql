-- Persist and lock the seller's BEP-20 destination for every MEC -> USDT order.
-- Existing rows remain nullable for migration compatibility; all new orders require a valid address.
ALTER TABLE mec_usdt_orders
ADD COLUMN payout_recipient_address TEXT
CHECK (
  payout_recipient_address IS NULL OR (
    length(payout_recipient_address) = 42
    AND substr(payout_recipient_address, 1, 2) = '0x'
    AND substr(payout_recipient_address, 3) NOT GLOB '*[^0-9A-Fa-f]*'
  )
);

CREATE TRIGGER IF NOT EXISTS mec_usdt_orders_require_payout_recipient
BEFORE INSERT ON mec_usdt_orders
WHEN NEW.payout_recipient_address IS NULL
  OR length(NEW.payout_recipient_address) != 42
  OR substr(NEW.payout_recipient_address, 1, 2) != '0x'
  OR substr(NEW.payout_recipient_address, 3) GLOB '*[^0-9A-Fa-f]*'
BEGIN
  SELECT RAISE(ABORT, 'INVALID_BEP20_PAYOUT_RECIPIENT');
END;

CREATE TRIGGER IF NOT EXISTS mec_usdt_orders_payout_recipient_immutable
BEFORE UPDATE OF payout_recipient_address ON mec_usdt_orders
WHEN NEW.payout_recipient_address IS NOT OLD.payout_recipient_address
BEGIN
  SELECT RAISE(ABORT, 'PAYOUT_RECIPIENT_IS_IMMUTABLE');
END;
