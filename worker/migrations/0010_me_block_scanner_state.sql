-- Durable state for the read-only ME Mainnet block monitor.
-- This migration is intentionally not applied to the production D1 database.
-- The cursor is initialized explicitly only after an operator reviews the start height.

CREATE TABLE mec_me_block_scan_cursor (
  singleton_id INTEGER PRIMARY KEY CHECK (singleton_id = 1),
  chain_id TEXT NOT NULL CHECK (chain_id = 'me-chain'),
  last_processed_height TEXT NOT NULL
    CHECK (last_processed_height <> '' AND last_processed_height NOT GLOB '*[^0-9]*'
      AND last_processed_height != '0'
      AND (length(last_processed_height) = 1 OR substr(last_processed_height, 1, 1) != '0')
      AND length(last_processed_height) <= 19
      AND (length(last_processed_height) < 19 OR last_processed_height <= '9223372036854775807')),
  updated_at TEXT NOT NULL
);

CREATE TRIGGER mec_me_block_scan_cursor_monotonic
BEFORE UPDATE ON mec_me_block_scan_cursor
WHEN NEW.singleton_id != OLD.singleton_id
  OR NEW.chain_id != OLD.chain_id
  OR length(NEW.last_processed_height) > 19
  OR length(OLD.last_processed_height) > 19
  OR CAST(NEW.last_processed_height AS INTEGER) > 9223372036854775807
  OR CAST(NEW.last_processed_height AS INTEGER) != CAST(OLD.last_processed_height AS INTEGER) + 1
BEGIN
  SELECT RAISE(ABORT, 'ME_BLOCK_CURSOR_MUST_ADVANCE_EXACTLY_ONE_HEIGHT');
END;

CREATE TRIGGER mec_me_block_scan_cursor_no_delete
BEFORE DELETE ON mec_me_block_scan_cursor
BEGIN
  SELECT RAISE(ABORT, 'ME_BLOCK_CURSOR_CANNOT_BE_DELETED');
END;

CREATE TABLE mec_me_block_review_queue (
  tx_hash TEXT PRIMARY KEY
    CHECK (length(tx_hash) = 64 AND tx_hash NOT GLOB '*[^A-Fa-f0-9]*'),
  chain_id TEXT NOT NULL CHECK (chain_id = 'me-chain'),
  block_height TEXT NOT NULL
    CHECK (block_height <> '' AND block_height NOT GLOB '*[^0-9]*' AND block_height != '0'
      AND (length(block_height) = 1 OR substr(block_height, 1, 1) != '0')
      AND length(block_height) <= 19
      AND (length(block_height) < 19 OR block_height <= '9223372036854775807')),
  tx_index INTEGER NOT NULL CHECK (tx_index >= 0),
  sender TEXT,
  recipient TEXT CHECK (recipient IS NULL OR recipient = 'me1nrnq23purh95la5yfs9ghm5d9yxc0u5qzul4hc'),
  amount_mec_base_units TEXT
    CHECK (amount_mec_base_units IS NULL OR (amount_mec_base_units <> '' AND amount_mec_base_units NOT GLOB '*[^0-9]*'
      AND amount_mec_base_units != '0'
      AND (length(amount_mec_base_units) = 1 OR substr(amount_mec_base_units, 1, 1) != '0'))),
  denom TEXT CHECK (denom IS NULL OR denom = 'umec'),
  review_reason TEXT NOT NULL CHECK (review_reason IN (
    'NO_MATCHING_ORDER',
    'MULTIPLE_MATCHING_ORDERS',
    'TRANSACTION_VERIFICATION_UNAVAILABLE',
    'TRANSACTION_FAILED_OR_MALFORMED',
    'AMBIGUOUS_INCOMING_SENDS',
    'ORDER_NOT_ELIGIBLE',
    'LEDGER_RECORD_FAILED',
    'BLOCK_DECODE_FAILED'
  )),
  status TEXT NOT NULL DEFAULT 'PENDING'
    CHECK (status IN ('PENDING', 'RESOLVED', 'REJECTED')),
  resolution_note TEXT,
  first_seen_at TEXT NOT NULL,
  resolved_at TEXT
);

CREATE INDEX idx_mec_me_block_review_status_height
  ON mec_me_block_review_queue(status, block_height, tx_index);

CREATE TRIGGER mec_me_block_review_queue_no_delete
BEFORE DELETE ON mec_me_block_review_queue
BEGIN
  SELECT RAISE(ABORT, 'ME_BLOCK_REVIEW_EVIDENCE_CANNOT_BE_DELETED');
END;

CREATE TRIGGER mec_me_block_review_queue_resolution_guard
BEFORE UPDATE ON mec_me_block_review_queue
WHEN NEW.tx_hash != OLD.tx_hash
  OR NEW.chain_id != OLD.chain_id
  OR NEW.block_height != OLD.block_height
  OR NEW.tx_index != OLD.tx_index
  OR NEW.sender IS NOT OLD.sender
  OR NEW.recipient IS NOT OLD.recipient
  OR NEW.amount_mec_base_units IS NOT OLD.amount_mec_base_units
  OR NEW.denom IS NOT OLD.denom
  OR NEW.review_reason != OLD.review_reason
  OR NEW.first_seen_at != OLD.first_seen_at
  OR NEW.status = OLD.status
  OR NOT (
    (OLD.status = 'PENDING' AND NEW.status IN ('RESOLVED', 'REJECTED'))
  )
  OR (NEW.status = 'RESOLVED' AND (NEW.resolution_note IS NULL OR length(trim(NEW.resolution_note)) = 0 OR NEW.resolved_at IS NULL))
  OR (NEW.status = 'REJECTED' AND (NEW.resolution_note IS NULL OR length(trim(NEW.resolution_note)) = 0 OR NEW.resolved_at IS NULL))
BEGIN
  SELECT RAISE(ABORT, 'ME_BLOCK_REVIEW_RESOLUTION_MUST_BE_EXPLICIT_AND_IMMUTABLE');
END;
