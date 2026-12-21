-- Support multiple verified ME Mainnet transfers per MEC -> USDT order.
-- Preserve the first-transfer evidence in mec_usdt_orders for compatibility;
-- all transfers and cumulative receipt totals are stored in dedicated tables.

CREATE TABLE mec_usdt_receipt_totals (
  order_id TEXT PRIMARY KEY REFERENCES mec_usdt_orders(order_id),
  total_mec_base_units TEXT NOT NULL DEFAULT '0'
    CHECK (total_mec_base_units <> '' AND total_mec_base_units NOT GLOB '*[^0-9]*'
      AND (total_mec_base_units = '0' OR substr(total_mec_base_units, 1, 1) != '0')),
  version INTEGER NOT NULL DEFAULT 0 CHECK (version >= 0),
  updated_at TEXT NOT NULL
);

CREATE TABLE mec_usdt_incoming_transfers (
  tx_hash TEXT PRIMARY KEY CHECK (length(tx_hash) = 64 AND tx_hash NOT GLOB '*[^A-Fa-f0-9]*'),
  order_id TEXT NOT NULL REFERENCES mec_usdt_orders(order_id),
  sender TEXT NOT NULL,
  recipient TEXT NOT NULL,
  amount_mec_base_units TEXT NOT NULL
    CHECK (amount_mec_base_units <> '' AND amount_mec_base_units NOT GLOB '*[^0-9]*'
      AND amount_mec_base_units != '0'
      AND (length(amount_mec_base_units) = 1 OR substr(amount_mec_base_units, 1, 1) != '0')),
  denom TEXT NOT NULL CHECK (denom = 'umec'),
  network_id TEXT NOT NULL CHECK (network_id = 'me-chain'),
  height TEXT NOT NULL CHECK (height <> '' AND height NOT GLOB '*[^0-9]*' AND height != '0'),
  verified_at TEXT NOT NULL,
  expected_version INTEGER NOT NULL CHECK (expected_version >= 0),
  total_after_base_units TEXT NOT NULL
    CHECK (total_after_base_units <> '' AND total_after_base_units NOT GLOB '*[^0-9]*'
      AND (total_after_base_units = '0' OR substr(total_after_base_units, 1, 1) != '0')),
  UNIQUE(order_id, tx_hash)
);

CREATE INDEX idx_mec_usdt_incoming_order_verified
  ON mec_usdt_incoming_transfers(order_id, verified_at);

-- Seed cumulative totals and the legacy first transfer without firing new triggers.
INSERT INTO mec_usdt_receipt_totals (order_id, total_mec_base_units, version, updated_at)
SELECT order_id,
       CASE WHEN incoming_mec_tx_hash IS NOT NULL THEN actual_mec_base_units ELSE '0' END,
       CASE WHEN incoming_mec_tx_hash IS NOT NULL THEN 1 ELSE 0 END,
       updated_at
FROM mec_usdt_orders;

INSERT INTO mec_usdt_incoming_transfers (
  tx_hash, order_id, sender, recipient, amount_mec_base_units, denom,
  network_id, height, verified_at, expected_version, total_after_base_units
)
SELECT upper(o.incoming_mec_tx_hash), o.order_id, o.incoming_sender,
       'me1nrnq23purh95la5yfs9ghm5d9yxc0u5qzul4hc',
       o.actual_mec_base_units, 'umec', 'me-chain', '1',
       o.incoming_verified_at, 0, o.actual_mec_base_units
FROM mec_usdt_orders AS o
WHERE o.incoming_mec_tx_hash IS NOT NULL;

CREATE TRIGGER mec_usdt_orders_create_receipt_total
AFTER INSERT ON mec_usdt_orders
BEGIN
  INSERT INTO mec_usdt_receipt_totals (order_id, total_mec_base_units, version, updated_at)
  VALUES (NEW.order_id, '0', 0, NEW.created_at);
END;

-- Version is a compare-and-swap guard. A stale concurrent verifier must retry
-- with the latest cumulative total; duplicate hashes are rejected by the PK.
CREATE TRIGGER mec_usdt_incoming_transfers_validate_insert
BEFORE INSERT ON mec_usdt_incoming_transfers
BEGIN
  SELECT CASE WHEN NOT EXISTS (
    SELECT 1 FROM mec_usdt_orders o
    JOIN mec_usdt_receipt_totals r ON r.order_id = o.order_id
    WHERE o.order_id = NEW.order_id
      AND o.status IN ('MENUNGGU_PEMBAYARAN','MENUNGGU_VERIFIKASI','JUMLAH_KURANG')
      AND lower(o.expected_me_sender_address) = lower(NEW.sender)
      AND NEW.recipient = 'me1nrnq23purh95la5yfs9ghm5d9yxc0u5qzul4hc'
      AND r.version = NEW.expected_version
      AND (
        length(NEW.total_after_base_units) > length(r.total_mec_base_units)
        OR (length(NEW.total_after_base_units) = length(r.total_mec_base_units)
          AND NEW.total_after_base_units > r.total_mec_base_units)
      )
  ) THEN RAISE(ABORT, 'RECEIPT_TOTAL_VERSION_CONFLICT_OR_ORDER_NOT_ELIGIBLE') END;
END;

-- The insert, total update and order-state update execute in the same SQLite
-- statement transaction. BigInt arithmetic is done by the trusted Worker;
-- this trigger applies the precomputed canonical total only for the matched
-- receipt version and then derives the order state from that aggregate.
CREATE TRIGGER mec_usdt_incoming_transfers_apply_insert
AFTER INSERT ON mec_usdt_incoming_transfers
BEGIN
  UPDATE mec_usdt_receipt_totals
  SET total_mec_base_units = NEW.total_after_base_units,
      version = version + 1,
      updated_at = NEW.verified_at
  WHERE order_id = NEW.order_id AND version = NEW.expected_version;

  UPDATE mec_usdt_orders
  SET incoming_mec_tx_hash = COALESCE(incoming_mec_tx_hash, NEW.tx_hash),
      incoming_sender = COALESCE(incoming_sender, NEW.sender),
      actual_mec_base_units = COALESCE(actual_mec_base_units, NEW.amount_mec_base_units),
      incoming_verified_at = COALESCE(incoming_verified_at, NEW.verified_at),
      status = CASE
        WHEN length((SELECT total_mec_base_units FROM mec_usdt_receipt_totals WHERE order_id = NEW.order_id))
             < length(expected_total_mec_base_units)
          OR (length((SELECT total_mec_base_units FROM mec_usdt_receipt_totals WHERE order_id = NEW.order_id))
             = length(expected_total_mec_base_units)
             AND (SELECT total_mec_base_units FROM mec_usdt_receipt_totals WHERE order_id = NEW.order_id)
                 < expected_total_mec_base_units)
          THEN 'JUMLAH_KURANG'
        WHEN (SELECT total_mec_base_units FROM mec_usdt_receipt_totals WHERE order_id = NEW.order_id)
             = expected_total_mec_base_units
          THEN 'TERVERIFIKASI'
        ELSE 'PERLU_PENINJAUAN'
      END,
      updated_at = NEW.verified_at
  WHERE order_id = NEW.order_id;
END;

DROP TRIGGER IF EXISTS mec_usdt_orders_valid_status_transition;
CREATE TRIGGER mec_usdt_orders_valid_status_transition
BEFORE UPDATE OF status ON mec_usdt_orders
WHEN NEW.status != OLD.status
  AND NOT (
    (OLD.status IN ('MENUNGGU_PEMBAYARAN','MENUNGGU_VERIFIKASI')
      AND NEW.status IN ('MENUNGGU_VERIFIKASI','JUMLAH_KURANG','PERLU_PENINJAUAN','TERVERIFIKASI'))
    OR (OLD.status = 'JUMLAH_KURANG'
      AND NEW.status IN ('TERVERIFIKASI','PERLU_PENINJAUAN'))
    OR (OLD.status = 'TERVERIFIKASI' AND NEW.status = 'PAYOUT_DIPROSES')
    OR (OLD.status = 'PAYOUT_DIPROSES' AND NEW.status IN ('SELESAI','PAYOUT_GAGAL'))
  )
BEGIN
  SELECT RAISE(ABORT, 'INVALID_ORDER_STATUS_TRANSITION');
END;

DROP TRIGGER IF EXISTS mec_usdt_orders_status_requires_evidence;
CREATE TRIGGER mec_usdt_orders_status_requires_evidence
BEFORE UPDATE OF status ON mec_usdt_orders
BEGIN
  SELECT CASE WHEN NEW.status IN ('JUMLAH_KURANG','PERLU_PENINJAUAN','TERVERIFIKASI') AND (
    NEW.incoming_mec_tx_hash IS NULL
    OR NEW.incoming_sender IS NULL
    OR lower(NEW.incoming_sender) != lower(NEW.expected_me_sender_address)
    OR NEW.actual_mec_base_units IS NULL
    OR NEW.incoming_verified_at IS NULL
    OR NOT EXISTS (SELECT 1 FROM mec_usdt_receipt_totals r WHERE r.order_id = NEW.order_id)
    OR NOT EXISTS (
      SELECT 1 FROM mec_usdt_incoming_transfers t
      WHERE t.order_id = NEW.order_id
        AND t.tx_hash = upper(NEW.incoming_mec_tx_hash)
        AND lower(t.sender) = lower(NEW.incoming_sender)
        AND t.amount_mec_base_units = NEW.actual_mec_base_units
    )
  ) THEN RAISE(ABORT, 'MEC_VERIFICATION_EVIDENCE_REQUIRED') END;

  SELECT CASE WHEN NEW.status IN ('JUMLAH_KURANG','PERLU_PENINJAUAN','TERVERIFIKASI') AND (
    (SELECT total_mec_base_units FROM mec_usdt_receipt_totals WHERE order_id = NEW.order_id) = ''
    OR (SELECT total_mec_base_units FROM mec_usdt_receipt_totals WHERE order_id = NEW.order_id) GLOB '*[^0-9]*'
    OR (length((SELECT total_mec_base_units FROM mec_usdt_receipt_totals WHERE order_id = NEW.order_id)) > 1
      AND substr((SELECT total_mec_base_units FROM mec_usdt_receipt_totals WHERE order_id = NEW.order_id), 1, 1) = '0')
  ) THEN RAISE(ABORT, 'CUMULATIVE_MEC_AMOUNT_MUST_BE_CANONICAL') END;

  SELECT CASE WHEN NEW.status = 'JUMLAH_KURANG' AND (
    length((SELECT total_mec_base_units FROM mec_usdt_receipt_totals WHERE order_id = NEW.order_id)) > length(NEW.expected_total_mec_base_units)
    OR (length((SELECT total_mec_base_units FROM mec_usdt_receipt_totals WHERE order_id = NEW.order_id)) = length(NEW.expected_total_mec_base_units)
      AND (SELECT total_mec_base_units FROM mec_usdt_receipt_totals WHERE order_id = NEW.order_id) >= NEW.expected_total_mec_base_units)
  ) THEN RAISE(ABORT, 'UNDERPAYMENT_STATUS_REQUIRES_SHORT_CUMULATIVE_AMOUNT') END;

  SELECT CASE WHEN NEW.status = 'PERLU_PENINJAUAN' AND (
    length((SELECT total_mec_base_units FROM mec_usdt_receipt_totals WHERE order_id = NEW.order_id)) < length(NEW.expected_total_mec_base_units)
    OR (length((SELECT total_mec_base_units FROM mec_usdt_receipt_totals WHERE order_id = NEW.order_id)) = length(NEW.expected_total_mec_base_units)
      AND (SELECT total_mec_base_units FROM mec_usdt_receipt_totals WHERE order_id = NEW.order_id) <= NEW.expected_total_mec_base_units)
  ) THEN RAISE(ABORT, 'REVIEW_STATUS_REQUIRES_OVERPAYMENT') END;

  SELECT CASE WHEN NEW.status = 'TERVERIFIKASI'
    AND (SELECT total_mec_base_units FROM mec_usdt_receipt_totals WHERE order_id = NEW.order_id) != NEW.expected_total_mec_base_units
    THEN RAISE(ABORT, 'VERIFIED_STATUS_REQUIRES_EXACT_CUMULATIVE_AMOUNT') END;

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

-- Keep on-chain transfer evidence append-only.
CREATE TRIGGER mec_usdt_incoming_transfers_immutable_update
BEFORE UPDATE ON mec_usdt_incoming_transfers
BEGIN
  SELECT RAISE(ABORT, 'INCOMING_MEC_TRANSFER_EVIDENCE_IS_IMMUTABLE');
END;

CREATE TRIGGER mec_usdt_incoming_transfers_immutable_delete
BEFORE DELETE ON mec_usdt_incoming_transfers
BEGIN
  SELECT RAISE(ABORT, 'INCOMING_MEC_TRANSFER_EVIDENCE_IS_IMMUTABLE');
END;

-- Receipt totals may only advance by one version as the result of an inserted
-- transfer row carrying the same expected version and precomputed total.
CREATE TRIGGER mec_usdt_receipt_totals_update_guard
BEFORE UPDATE ON mec_usdt_receipt_totals
WHEN NEW.version != OLD.version + 1
  OR NOT EXISTS (
    SELECT 1 FROM mec_usdt_incoming_transfers t
    WHERE t.order_id = OLD.order_id
      AND t.expected_version = OLD.version
      AND t.total_after_base_units = NEW.total_mec_base_units
      AND t.verified_at = NEW.updated_at
  )
BEGIN
  SELECT RAISE(ABORT, 'CUMULATIVE_RECEIPT_TOTAL_UPDATE_REQUIRES_VERIFIED_TRANSFER');
END;

CREATE TRIGGER mec_usdt_receipt_totals_immutable_delete
BEFORE DELETE ON mec_usdt_receipt_totals
BEGIN
  SELECT RAISE(ABORT, 'CUMULATIVE_RECEIPT_TOTAL_CANNOT_BE_DELETED');
END;
