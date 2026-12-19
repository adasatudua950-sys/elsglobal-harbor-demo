-- Isolated BUY MEC ledger: BSC BEP-20 stablecoin payment, manual ME Mainnet MEC delivery.
-- This migration is schema-only. It does not enable routes, scanning, signing or payouts.

CREATE TABLE mec_buy_orders (
  order_id TEXT PRIMARY KEY,
  idempotency_key TEXT NOT NULL UNIQUE,
  stablecoin_symbol TEXT NOT NULL CHECK (stablecoin_symbol IN ('USDT','USDC')),
  stablecoin_contract_address TEXT NOT NULL CHECK (
    (stablecoin_symbol = 'USDT' AND lower(stablecoin_contract_address) = '0x55d398326f99059ff775485246999027b3197955')
    OR
    (stablecoin_symbol = 'USDC' AND lower(stablecoin_contract_address) = '0x8ac76a51cc950d9822d68b83fe1ad97b32cd580d')
  ),
  expected_stablecoin_base_units TEXT NOT NULL CHECK (
    expected_stablecoin_base_units <> '' AND expected_stablecoin_base_units NOT GLOB '*[^0-9]*'
    AND expected_stablecoin_base_units != '0'
    AND (length(expected_stablecoin_base_units) = 1 OR substr(expected_stablecoin_base_units,1,1) != '0')
  ),
  requested_mec_base_units TEXT NOT NULL CHECK (
    requested_mec_base_units <> '' AND requested_mec_base_units NOT GLOB '*[^0-9]*'
    AND requested_mec_base_units != '0'
    AND (length(requested_mec_base_units) = 1 OR substr(requested_mec_base_units,1,1) != '0')
  ),
  locked_rate_cents INTEGER NOT NULL CHECK (locked_rate_cents > 0),
  expected_bsc_sender_address TEXT NOT NULL CHECK (
    length(expected_bsc_sender_address) = 42 AND lower(substr(expected_bsc_sender_address,1,2)) = '0x'
    AND substr(expected_bsc_sender_address,3) NOT GLOB '*[^0-9a-fA-F]*'
  ),
  expected_bsc_recipient_address TEXT NOT NULL CHECK (
    lower(expected_bsc_recipient_address) = '0x29a6463b7b5c2865568714efa0ab394cce49c3f4'
  ),
  expected_me_recipient_address TEXT NOT NULL CHECK (
    lower(substr(expected_me_recipient_address,1,3)) = 'me1'
  ),
  status TEXT NOT NULL DEFAULT 'MENUNGGU_PEMBAYARAN'
    CHECK (status IN ('MENUNGGU_PEMBAYARAN','PEMBAYARAN_TERVERIFIKASI','PERLU_PENINJAUAN',
      'PAYOUT_MEC_DIPROSES','SELESAI','DIBATALKAN','PAYOUT_GAGAL')),
  incoming_bsc_tx_hash TEXT UNIQUE,
  incoming_bsc_sender TEXT,
  incoming_bsc_recipient TEXT,
  incoming_bsc_amount_base_units TEXT,
  incoming_bsc_block_number TEXT,
  incoming_bsc_confirmations TEXT,
  incoming_bsc_verified_at TEXT,
  payout_me_tx_hash TEXT UNIQUE,
  payout_me_sender TEXT,
  payout_me_recipient TEXT,
  payout_me_amount_base_units TEXT,
  payout_me_height TEXT,
  payout_me_confirmed_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  CHECK (incoming_bsc_tx_hash IS NULL OR (
    length(incoming_bsc_tx_hash) = 66 AND substr(incoming_bsc_tx_hash,1,2) = '0x'
    AND substr(incoming_bsc_tx_hash,3) NOT GLOB '*[^0-9a-f]*'
  )),
  CHECK (payout_me_tx_hash IS NULL OR (
    length(payout_me_tx_hash) = 64 AND payout_me_tx_hash NOT GLOB '*[^A-Fa-f0-9]*'
  ))
);

CREATE UNIQUE INDEX idx_mec_buy_one_active_order_per_bsc_sender
  ON mec_buy_orders(lower(expected_bsc_sender_address))
  WHERE status IN ('MENUNGGU_PEMBAYARAN','PEMBAYARAN_TERVERIFIKASI','PAYOUT_MEC_DIPROSES');

CREATE INDEX idx_mec_buy_orders_created_at
  ON mec_buy_orders(created_at DESC, order_id DESC);

CREATE TRIGGER mec_buy_orders_initial_state_only
BEFORE INSERT ON mec_buy_orders
WHEN NEW.status != 'MENUNGGU_PEMBAYARAN'
  OR NEW.incoming_bsc_tx_hash IS NOT NULL
  OR NEW.incoming_bsc_sender IS NOT NULL
  OR NEW.incoming_bsc_recipient IS NOT NULL
  OR NEW.incoming_bsc_amount_base_units IS NOT NULL
  OR NEW.incoming_bsc_block_number IS NOT NULL
  OR NEW.incoming_bsc_confirmations IS NOT NULL
  OR NEW.incoming_bsc_verified_at IS NOT NULL
  OR NEW.payout_me_tx_hash IS NOT NULL
  OR NEW.payout_me_sender IS NOT NULL
  OR NEW.payout_me_recipient IS NOT NULL
  OR NEW.payout_me_amount_base_units IS NOT NULL
  OR NEW.payout_me_height IS NOT NULL
  OR NEW.payout_me_confirmed_at IS NOT NULL
BEGIN
  SELECT RAISE(ABORT, 'INVALID_INITIAL_BUY_ORDER_STATE');
END;

CREATE TRIGGER mec_buy_orders_valid_status_transition
BEFORE UPDATE OF status ON mec_buy_orders
WHEN NEW.status != OLD.status
  AND NOT (
    (OLD.status = 'MENUNGGU_PEMBAYARAN' AND NEW.status IN ('PEMBAYARAN_TERVERIFIKASI','PERLU_PENINJAUAN','DIBATALKAN'))
    OR (OLD.status = 'PEMBAYARAN_TERVERIFIKASI' AND NEW.status = 'PAYOUT_MEC_DIPROSES')
    OR (OLD.status = 'PAYOUT_MEC_DIPROSES' AND NEW.status IN ('SELESAI','PAYOUT_GAGAL'))
  )
BEGIN
  SELECT RAISE(ABORT, 'INVALID_BUY_ORDER_STATUS_TRANSITION');
END;

CREATE TRIGGER mec_buy_orders_status_requires_evidence
BEFORE UPDATE OF status ON mec_buy_orders
BEGIN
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
    NEW.payout_me_tx_hash IS NULL
    OR NEW.payout_me_sender IS NULL
    OR NEW.payout_me_recipient IS NULL
    OR lower(NEW.payout_me_sender) != 'me1nrnq23purh95la5yfs9ghm5d9yxc0u5qzul4hc'
    OR lower(NEW.payout_me_recipient) != lower(NEW.expected_me_recipient_address)
    OR NEW.payout_me_amount_base_units IS NULL
    OR NEW.payout_me_amount_base_units != NEW.requested_mec_base_units
    OR NEW.payout_me_height IS NULL
  ) THEN RAISE(ABORT, 'ME_MEC_PAYOUT_EVIDENCE_REQUIRED') END;

  SELECT CASE WHEN NEW.status = 'SELESAI' AND NEW.payout_me_confirmed_at IS NULL
    THEN RAISE(ABORT, 'ME_MEC_PAYOUT_CONFIRMATION_REQUIRED') END;
END;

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
BEGIN
  SELECT RAISE(ABORT, 'BUY_ORDER_QUOTE_IS_IMMUTABLE');
END;

CREATE TRIGGER mec_buy_orders_incoming_evidence_immutable
BEFORE UPDATE ON mec_buy_orders
WHEN OLD.incoming_bsc_tx_hash IS NOT NULL AND (
  NEW.incoming_bsc_tx_hash IS NOT OLD.incoming_bsc_tx_hash
  OR NEW.incoming_bsc_sender IS NOT OLD.incoming_bsc_sender
  OR NEW.incoming_bsc_recipient IS NOT OLD.incoming_bsc_recipient
  OR NEW.incoming_bsc_amount_base_units IS NOT OLD.incoming_bsc_amount_base_units
  OR NEW.incoming_bsc_block_number IS NOT OLD.incoming_bsc_block_number
  OR NEW.incoming_bsc_confirmations IS NOT OLD.incoming_bsc_confirmations
  OR NEW.incoming_bsc_verified_at IS NOT OLD.incoming_bsc_verified_at
)
BEGIN
  SELECT RAISE(ABORT, 'BSC_BUY_PAYMENT_EVIDENCE_IS_IMMUTABLE');
END;

CREATE TRIGGER mec_buy_orders_payout_evidence_immutable
BEFORE UPDATE ON mec_buy_orders
WHEN OLD.payout_me_tx_hash IS NOT NULL AND (
  NEW.payout_me_tx_hash IS NOT OLD.payout_me_tx_hash
  OR NEW.payout_me_sender IS NOT OLD.payout_me_sender
  OR NEW.payout_me_recipient IS NOT OLD.payout_me_recipient
  OR NEW.payout_me_amount_base_units IS NOT OLD.payout_me_amount_base_units
  OR NEW.payout_me_height IS NOT OLD.payout_me_height
  OR NEW.payout_me_confirmed_at IS NOT OLD.payout_me_confirmed_at
)
BEGIN
  SELECT RAISE(ABORT, 'ME_MEC_PAYOUT_EVIDENCE_IS_IMMUTABLE');
END;

CREATE TRIGGER mec_buy_orders_no_delete
BEFORE DELETE ON mec_buy_orders
BEGIN
  SELECT RAISE(ABORT, 'BUY_ORDER_EVIDENCE_CANNOT_BE_DELETED');
END;
