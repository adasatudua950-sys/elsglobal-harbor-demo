-- Enforce critical invariants on the D1 table initially created via Dashboard SQL Console.
-- This is safe to apply whether the base table came from migration 0001 or was created manually.
CREATE TRIGGER IF NOT EXISTS mec_usdt_orders_validate_insert
BEFORE INSERT ON mec_usdt_orders
BEGIN
  SELECT CASE WHEN NEW.order_id IS NULL OR TRIM(NEW.order_id) = ''
    OR NEW.idempotency_key IS NULL OR TRIM(NEW.idempotency_key) = ''
  THEN RAISE(ABORT, 'INVALID_ORDER_ID_OR_IDEMPOTENCY_KEY') END;
  SELECT CASE WHEN NEW.status NOT IN (
    'MENUNGGU_PEMBAYARAN','MENUNGGU_VERIFIKASI','JUMLAH_KURANG',
    'PERLU_PENINJAUAN','TERVERIFIKASI','PAYOUT_DIPROSES','SELESAI','PAYOUT_GAGAL'
  ) THEN RAISE(ABORT, 'INVALID_ORDER_STATUS') END;
  SELECT CASE WHEN
    NEW.requested_mec_base_units = '' OR NEW.requested_mec_base_units GLOB '*[^0-9]*' OR
    NEW.fee_mec_base_units = '' OR NEW.fee_mec_base_units GLOB '*[^0-9]*' OR
    NEW.expected_total_mec_base_units = '' OR NEW.expected_total_mec_base_units GLOB '*[^0-9]*' OR
    NEW.locked_usdt_base_units = '' OR NEW.locked_usdt_base_units GLOB '*[^0-9]*'
  THEN RAISE(ABORT, 'INVALID_BASE_UNIT_AMOUNT') END;
END;

CREATE TRIGGER IF NOT EXISTS mec_usdt_orders_validate_update
BEFORE UPDATE ON mec_usdt_orders
BEGIN
  SELECT CASE WHEN NEW.order_id IS NULL OR TRIM(NEW.order_id) = ''
    OR NEW.idempotency_key IS NULL OR TRIM(NEW.idempotency_key) = ''
  THEN RAISE(ABORT, 'INVALID_ORDER_ID_OR_IDEMPOTENCY_KEY') END;
  SELECT CASE WHEN NEW.status NOT IN (
    'MENUNGGU_PEMBAYARAN','MENUNGGU_VERIFIKASI','JUMLAH_KURANG',
    'PERLU_PENINJAUAN','TERVERIFIKASI','PAYOUT_DIPROSES','SELESAI','PAYOUT_GAGAL'
  ) THEN RAISE(ABORT, 'INVALID_ORDER_STATUS') END;
  SELECT CASE WHEN
    NEW.requested_mec_base_units = '' OR NEW.requested_mec_base_units GLOB '*[^0-9]*' OR
    NEW.fee_mec_base_units = '' OR NEW.fee_mec_base_units GLOB '*[^0-9]*' OR
    NEW.expected_total_mec_base_units = '' OR NEW.expected_total_mec_base_units GLOB '*[^0-9]*' OR
    NEW.locked_usdt_base_units = '' OR NEW.locked_usdt_base_units GLOB '*[^0-9]*'
  THEN RAISE(ABORT, 'INVALID_BASE_UNIT_AMOUNT') END;
  SELECT CASE WHEN
    NEW.order_id != OLD.order_id OR
    NEW.idempotency_key != OLD.idempotency_key OR
    NEW.requested_mec_base_units != OLD.requested_mec_base_units OR
    NEW.fee_mec_base_units != OLD.fee_mec_base_units OR
    NEW.expected_total_mec_base_units != OLD.expected_total_mec_base_units OR
    NEW.locked_usdt_base_units != OLD.locked_usdt_base_units OR
    NEW.locked_rate != OLD.locked_rate OR
    NEW.quote_created_at != OLD.quote_created_at
  THEN RAISE(ABORT, 'LOCKED_QUOTE_IS_IMMUTABLE') END;
END;
