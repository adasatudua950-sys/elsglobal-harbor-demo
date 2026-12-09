-- Harden order state transitions and make on-chain evidence immutable.
-- This migration affects only the isolated MEC -> USDT order ledger.

CREATE TRIGGER IF NOT EXISTS mec_usdt_orders_initial_state_only
BEFORE INSERT ON mec_usdt_orders
WHEN NEW.status != 'MENUNGGU_PEMBAYARAN'
  OR NEW.incoming_mec_tx_hash IS NOT NULL
  OR NEW.incoming_sender IS NOT NULL
  OR NEW.actual_mec_base_units IS NOT NULL
  OR NEW.incoming_verified_at IS NOT NULL
  OR NEW.payout_usdt_tx_hash IS NOT NULL
  OR NEW.payout_usdt_base_units IS NOT NULL
  OR NEW.payout_submitted_at IS NOT NULL
  OR NEW.payout_confirmed_at IS NOT NULL
BEGIN
  SELECT RAISE(ABORT, 'INVALID_INITIAL_ORDER_STATE');
END;

CREATE TRIGGER IF NOT EXISTS mec_usdt_orders_valid_status_transition
BEFORE UPDATE OF status ON mec_usdt_orders
WHEN NEW.status != OLD.status
  AND NOT (
    (OLD.status IN ('MENUNGGU_PEMBAYARAN','MENUNGGU_VERIFIKASI')
      AND NEW.status IN ('MENUNGGU_VERIFIKASI','JUMLAH_KURANG','PERLU_PENINJAUAN','TERVERIFIKASI'))
    OR (OLD.status = 'TERVERIFIKASI' AND NEW.status = 'PAYOUT_DIPROSES')
    OR (OLD.status = 'PAYOUT_DIPROSES' AND NEW.status IN ('SELESAI','PAYOUT_GAGAL'))
  )
BEGIN
  SELECT RAISE(ABORT, 'INVALID_ORDER_STATUS_TRANSITION');
END;

CREATE TRIGGER IF NOT EXISTS mec_usdt_orders_status_requires_evidence
BEFORE UPDATE OF status ON mec_usdt_orders
BEGIN
  SELECT CASE WHEN NEW.status IN ('JUMLAH_KURANG','PERLU_PENINJAUAN','TERVERIFIKASI') AND (
    NEW.incoming_mec_tx_hash IS NULL
    OR NEW.incoming_sender IS NULL
    OR lower(NEW.incoming_sender) != lower(NEW.expected_me_sender_address)
    OR NEW.actual_mec_base_units IS NULL
    OR NEW.incoming_verified_at IS NULL
  ) THEN RAISE(ABORT, 'MEC_VERIFICATION_EVIDENCE_REQUIRED') END;

  -- Lexical length/value comparisons are safe only for canonical unsigned
  -- decimal strings (no leading zeroes except the value "0").
  SELECT CASE WHEN NEW.status IN ('JUMLAH_KURANG','PERLU_PENINJAUAN','TERVERIFIKASI') AND (
    NEW.expected_total_mec_base_units = ''
    OR NEW.expected_total_mec_base_units GLOB '*[^0-9]*'
    OR (length(NEW.expected_total_mec_base_units) > 1 AND substr(NEW.expected_total_mec_base_units, 1, 1) = '0')
    OR NEW.actual_mec_base_units = ''
    OR NEW.actual_mec_base_units GLOB '*[^0-9]*'
    OR (length(NEW.actual_mec_base_units) > 1 AND substr(NEW.actual_mec_base_units, 1, 1) = '0')
  ) THEN RAISE(ABORT, 'MEC_BASE_UNITS_MUST_BE_CANONICAL_INTEGER_STRINGS') END;

  SELECT CASE WHEN NEW.status = 'JUMLAH_KURANG'
    AND (length(NEW.actual_mec_base_units) > length(NEW.expected_total_mec_base_units)
      OR (length(NEW.actual_mec_base_units) = length(NEW.expected_total_mec_base_units)
        AND NEW.actual_mec_base_units >= NEW.expected_total_mec_base_units))
    THEN RAISE(ABORT, 'UNDERPAYMENT_STATUS_REQUIRES_SHORT_MEC_AMOUNT') END;

  SELECT CASE WHEN NEW.status = 'PERLU_PENINJAUAN'
    AND (length(NEW.actual_mec_base_units) < length(NEW.expected_total_mec_base_units)
      OR (length(NEW.actual_mec_base_units) = length(NEW.expected_total_mec_base_units)
        AND NEW.actual_mec_base_units <= NEW.expected_total_mec_base_units))
    THEN RAISE(ABORT, 'REVIEW_STATUS_REQUIRES_OVERPAYMENT') END;

  SELECT CASE WHEN NEW.status = 'TERVERIFIKASI'
    AND NEW.actual_mec_base_units != NEW.expected_total_mec_base_units
    THEN RAISE(ABORT, 'VERIFIED_STATUS_REQUIRES_EXACT_MEC_AMOUNT') END;

  SELECT CASE WHEN NEW.status IN ('PAYOUT_DIPROSES','PAYOUT_GAGAL','SELESAI') AND (
    NEW.payout_usdt_tx_hash IS NULL
    OR length(NEW.payout_usdt_tx_hash) != 66
    OR substr(NEW.payout_usdt_tx_hash, 1, 2) != '0x'
    OR substr(NEW.payout_usdt_tx_hash, 3) GLOB '*[^0-9a-f]*'
    OR NEW.payout_usdt_base_units IS NULL
    OR NEW.payout_usdt_base_units != NEW.locked_usdt_base_units
    OR NEW.payout_submitted_at IS NULL
  ) THEN RAISE(ABORT, 'BSC_PAYOUT_SUBMISSION_EVIDENCE_REQUIRED') END;

  SELECT CASE WHEN NEW.status = 'SELESAI' AND NEW.payout_confirmed_at IS NULL
    THEN RAISE(ABORT, 'BSC_PAYOUT_CONFIRMATION_REQUIRED') END;
END;

CREATE TRIGGER IF NOT EXISTS mec_usdt_orders_incoming_evidence_immutable
BEFORE UPDATE ON mec_usdt_orders
WHEN OLD.incoming_mec_tx_hash IS NOT NULL AND (
  NEW.incoming_mec_tx_hash IS NOT OLD.incoming_mec_tx_hash
  OR NEW.incoming_sender IS NOT OLD.incoming_sender
  OR NEW.actual_mec_base_units IS NOT OLD.actual_mec_base_units
  OR NEW.incoming_verified_at IS NOT OLD.incoming_verified_at
)
BEGIN
  SELECT RAISE(ABORT, 'INCOMING_MEC_EVIDENCE_IS_IMMUTABLE');
END;

CREATE TRIGGER IF NOT EXISTS mec_usdt_orders_payout_evidence_immutable
BEFORE UPDATE ON mec_usdt_orders
WHEN OLD.payout_usdt_tx_hash IS NOT NULL AND (
  NEW.payout_usdt_tx_hash IS NOT OLD.payout_usdt_tx_hash
  OR NEW.payout_usdt_base_units IS NOT OLD.payout_usdt_base_units
  OR NEW.payout_submitted_at IS NOT OLD.payout_submitted_at
)
BEGIN
  SELECT RAISE(ABORT, 'BSC_PAYOUT_EVIDENCE_IS_IMMUTABLE');
END;
