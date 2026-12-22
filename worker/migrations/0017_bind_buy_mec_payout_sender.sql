-- Bind each Buy MEC order to the dedicated ME wallet authorized to deliver its MEC.
-- Existing payout evidence is preserved; unpaid legacy rows use the dedicated payout wallet.
-- This migration does not broadcast, sign, or enable any payout.

ALTER TABLE mec_buy_orders ADD COLUMN expected_me_payout_sender_address TEXT;

-- Preserve the sender already proven by a historical payout. Only orders without
-- payout evidence inherit the dedicated wallet for future manual delivery.
UPDATE mec_buy_orders
SET expected_me_payout_sender_address = COALESCE(
  NULLIF(lower(payout_me_sender), ''),
  'me1penezqay9fp9fl2y2we02za79jvz97lynscn6y'
)
WHERE expected_me_payout_sender_address IS NULL;

CREATE TRIGGER mec_buy_orders_payout_sender_required_on_insert
BEFORE INSERT ON mec_buy_orders
WHEN NEW.expected_me_payout_sender_address IS NULL
  OR lower(substr(NEW.expected_me_payout_sender_address, 1, 3)) != 'me1'
BEGIN
  SELECT RAISE(ABORT, 'BUY_ORDER_ME_PAYOUT_SENDER_REQUIRED');
END;

DROP TRIGGER mec_buy_orders_status_requires_evidence;
CREATE TRIGGER mec_buy_orders_status_requires_evidence
BEFORE UPDATE OF status ON mec_buy_orders
BEGIN
  SELECT CASE WHEN OLD.incoming_bsc_tx_hash IS NULL
    AND NEW.incoming_bsc_tx_hash IS NOT NULL
    AND NEW.incoming_bsc_block_hash IS NULL
    THEN RAISE(ABORT, 'BSC_BUY_PAYMENT_BLOCK_HASH_REQUIRED') END;

  SELECT CASE WHEN NEW.status IN ('PEMBAYARAN_TERVERIFIKASI','PAYOUT_MEC_DIPROSES','SELESAI') AND (
    NEW.incoming_bsc_tx_hash IS NULL
    OR NEW.incoming_bsc_sender IS NULL
    OR lower(NEW.incoming_bsc_sender) != lower(NEW.expected_bsc_sender_address)
    OR NEW.incoming_bsc_recipient IS NULL
    OR lower(NEW.incoming_bsc_recipient) != lower(NEW.expected_bsc_recipient_address)
    OR NEW.incoming_bsc_amount_base_units IS NULL
    OR NEW.incoming_bsc_amount_base_units != NEW.expected_stablecoin_base_units
    OR NEW.incoming_bsc_block_number IS NULL
    OR NEW.incoming_bsc_confirmations IS NULL
    OR NEW.incoming_bsc_verified_at IS NULL
  ) THEN RAISE(ABORT, 'BSC_BUY_PAYMENT_EVIDENCE_REQUIRED') END;

  SELECT CASE WHEN NEW.status IN ('PAYOUT_MEC_DIPROSES','SELESAI','PAYOUT_GAGAL') AND (
    NEW.expected_me_payout_sender_address IS NULL
    OR NEW.payout_me_tx_hash IS NULL
    OR NEW.payout_me_sender IS NULL
    OR NEW.payout_me_recipient IS NULL
    OR lower(NEW.payout_me_sender) != lower(NEW.expected_me_payout_sender_address)
    OR lower(NEW.payout_me_recipient) != lower(NEW.expected_me_recipient_address)
    OR NEW.payout_me_amount_base_units IS NULL
    OR NEW.payout_me_amount_base_units != NEW.requested_mec_base_units
    OR NEW.payout_me_height IS NULL
  ) THEN RAISE(ABORT, 'ME_MEC_PAYOUT_EVIDENCE_REQUIRED') END;

  SELECT CASE WHEN NEW.status = 'SELESAI' AND NEW.payout_me_confirmed_at IS NULL
    THEN RAISE(ABORT, 'ME_MEC_PAYOUT_CONFIRMATION_REQUIRED') END;
END;

DROP TRIGGER mec_buy_orders_quote_immutable;
CREATE TRIGGER mec_buy_orders_quote_immutable
BEFORE UPDATE ON mec_buy_orders
WHEN NEW.idempotency_key IS NOT OLD.idempotency_key
  OR NEW.stablecoin_symbol IS NOT OLD.stablecoin_symbol
  OR NEW.stablecoin_contract_address IS NOT OLD.stablecoin_contract_address
  OR NEW.expected_stablecoin_base_units IS NOT OLD.expected_stablecoin_base_units
  OR NEW.requested_mec_base_units IS NOT OLD.requested_mec_base_units
  OR NEW.locked_rate_cents IS NOT OLD.locked_rate_cents
  OR NEW.expected_bsc_sender_address IS NOT OLD.expected_bsc_sender_address
  OR NEW.expected_bsc_recipient_address IS NOT OLD.expected_bsc_recipient_address
  OR NEW.expected_me_recipient_address IS NOT OLD.expected_me_recipient_address
  OR NEW.expected_me_payout_sender_address IS NOT OLD.expected_me_payout_sender_address
BEGIN
  SELECT RAISE(ABORT, 'BUY_ORDER_QUOTE_IS_IMMUTABLE');
END;
