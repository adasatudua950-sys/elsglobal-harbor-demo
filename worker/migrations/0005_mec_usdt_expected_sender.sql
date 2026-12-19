-- Bind each order to the seller's ME Network sending address.
-- Existing rows remain nullable for compatibility; new orders must provide a valid address.
ALTER TABLE mec_usdt_orders
ADD COLUMN expected_me_sender_address TEXT
CHECK (
  expected_me_sender_address IS NULL OR (
    length(expected_me_sender_address) >= 13
    AND substr(expected_me_sender_address, 1, 3) = 'me1'
    AND expected_me_sender_address NOT GLOB '*[^a-z0-9]*'
  )
);

CREATE TRIGGER IF NOT EXISTS mec_usdt_orders_require_me_sender
BEFORE INSERT ON mec_usdt_orders
WHEN NEW.expected_me_sender_address IS NULL
  OR length(NEW.expected_me_sender_address) < 13
  OR substr(NEW.expected_me_sender_address, 1, 3) != 'me1'
  OR NEW.expected_me_sender_address GLOB '*[^a-z0-9]*'
BEGIN
  SELECT RAISE(ABORT, 'INVALID_ME_SENDER_ADDRESS');
END;

CREATE TRIGGER IF NOT EXISTS mec_usdt_orders_me_sender_immutable
BEFORE UPDATE OF expected_me_sender_address ON mec_usdt_orders
WHEN NEW.expected_me_sender_address IS NOT OLD.expected_me_sender_address
BEGIN
  SELECT RAISE(ABORT, 'ME_SENDER_ADDRESS_IS_IMMUTABLE');
END;
