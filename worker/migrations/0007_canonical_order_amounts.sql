-- Require canonical unsigned integer strings for every persisted MEC/USDT amount.
-- The application independently verifies requested + fee and the exact USDT quote
-- with BigInt; this trigger protects the D1 representation from leading-zero or
-- non-canonical values even if a future writer bypasses the application helper.

CREATE TRIGGER IF NOT EXISTS mec_usdt_orders_amounts_canonical_insert
BEFORE INSERT ON mec_usdt_orders
WHEN
  NEW.requested_mec_base_units = ''
  OR NEW.requested_mec_base_units GLOB '*[^0-9]*'
  OR (length(NEW.requested_mec_base_units) > 1 AND substr(NEW.requested_mec_base_units, 1, 1) = '0')
  OR NEW.requested_mec_base_units = '0'
  OR NEW.fee_mec_base_units = ''
  OR NEW.fee_mec_base_units GLOB '*[^0-9]*'
  OR (length(NEW.fee_mec_base_units) > 1 AND substr(NEW.fee_mec_base_units, 1, 1) = '0')
  OR NEW.expected_total_mec_base_units = ''
  OR NEW.expected_total_mec_base_units GLOB '*[^0-9]*'
  OR (length(NEW.expected_total_mec_base_units) > 1 AND substr(NEW.expected_total_mec_base_units, 1, 1) = '0')
  OR NEW.locked_usdt_base_units = ''
  OR NEW.locked_usdt_base_units GLOB '*[^0-9]*'
  OR (length(NEW.locked_usdt_base_units) > 1 AND substr(NEW.locked_usdt_base_units, 1, 1) = '0')
BEGIN
  SELECT RAISE(ABORT, 'ORDER_AMOUNTS_MUST_BE_CANONICAL_INTEGER_STRINGS');
END;

CREATE TRIGGER IF NOT EXISTS mec_usdt_orders_amounts_canonical_update
BEFORE UPDATE ON mec_usdt_orders
WHEN
  NEW.requested_mec_base_units = ''
  OR NEW.requested_mec_base_units GLOB '*[^0-9]*'
  OR (length(NEW.requested_mec_base_units) > 1 AND substr(NEW.requested_mec_base_units, 1, 1) = '0')
  OR NEW.requested_mec_base_units = '0'
  OR NEW.fee_mec_base_units = ''
  OR NEW.fee_mec_base_units GLOB '*[^0-9]*'
  OR (length(NEW.fee_mec_base_units) > 1 AND substr(NEW.fee_mec_base_units, 1, 1) = '0')
  OR NEW.expected_total_mec_base_units = ''
  OR NEW.expected_total_mec_base_units GLOB '*[^0-9]*'
  OR (length(NEW.expected_total_mec_base_units) > 1 AND substr(NEW.expected_total_mec_base_units, 1, 1) = '0')
  OR NEW.locked_usdt_base_units = ''
  OR NEW.locked_usdt_base_units GLOB '*[^0-9]*'
  OR (length(NEW.locked_usdt_base_units) > 1 AND substr(NEW.locked_usdt_base_units, 1, 1) = '0')
BEGIN
  SELECT RAISE(ABORT, 'ORDER_AMOUNTS_MUST_BE_CANONICAL_INTEGER_STRINGS');
END;
