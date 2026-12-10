-- Require the cumulative receipt total to equal the previous total plus
-- the exact incoming transfer amount. Bound values to SQLite's signed 64-bit
-- integer range before CAST so the arithmetic remains exact (not REAL).
DROP TRIGGER IF EXISTS mec_usdt_incoming_transfers_validate_insert;

CREATE TRIGGER mec_usdt_incoming_transfers_validate_insert
BEFORE INSERT ON mec_usdt_incoming_transfers
BEGIN
  SELECT CASE WHEN NOT EXISTS (
    SELECT 1
    FROM mec_usdt_orders o
    JOIN mec_usdt_receipt_totals r ON r.order_id = o.order_id
    WHERE o.order_id = NEW.order_id
      AND o.status IN ('MENUNGGU_PEMBAYARAN','MENUNGGU_VERIFIKASI','JUMLAH_KURANG')
      AND lower(o.expected_me_sender_address) = lower(NEW.sender)
      AND NEW.recipient = 'me1nrnq23purh95la5yfs9ghm5d9yxc0u5qzul4hc'
      AND r.version = NEW.expected_version
      AND length(r.total_mec_base_units) <= 19
      AND (length(r.total_mec_base_units) < 19
        OR r.total_mec_base_units <= '9223372036854775807')
      AND length(NEW.amount_mec_base_units) <= 19
      AND (length(NEW.amount_mec_base_units) < 19
        OR NEW.amount_mec_base_units <= '9223372036854775807')
      AND length(NEW.total_after_base_units) <= 19
      AND (length(NEW.total_after_base_units) < 19
        OR NEW.total_after_base_units <= '9223372036854775807')
      AND CAST(NEW.amount_mec_base_units AS INTEGER) <=
          9223372036854775807 - CAST(r.total_mec_base_units AS INTEGER)
      AND CAST(NEW.total_after_base_units AS INTEGER) =
          CAST(r.total_mec_base_units AS INTEGER) +
          CAST(NEW.amount_mec_base_units AS INTEGER)
  ) THEN RAISE(ABORT, 'RECEIPT_TOTAL_VERSION_CONFLICT_OR_ORDER_NOT_ELIGIBLE') END;
END;
