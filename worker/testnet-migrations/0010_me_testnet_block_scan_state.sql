-- Durable cursor for the isolated ME Hub Testnet block scanner.
CREATE TABLE me_testnet_block_scan_state (
  singleton_id INTEGER PRIMARY KEY CHECK (singleton_id = 1),
  chain_id TEXT NOT NULL CHECK (chain_id = 'mechain_400-1'),
  last_processed_height TEXT NOT NULL
    CHECK (last_processed_height <> '' AND last_processed_height NOT GLOB '*[^0-9]*'
      AND last_processed_height != '0'
      AND (length(last_processed_height) = 1 OR substr(last_processed_height, 1, 1) != '0')
      AND length(last_processed_height) <= 19
      AND (length(last_processed_height) < 19 OR last_processed_height <= '9223372036854775807')),
  updated_at TEXT NOT NULL
);

CREATE TRIGGER me_testnet_block_scan_state_monotonic
BEFORE UPDATE ON me_testnet_block_scan_state
WHEN NEW.singleton_id != OLD.singleton_id
  OR NEW.chain_id != OLD.chain_id
  OR length(NEW.last_processed_height) > 19
  OR CAST(NEW.last_processed_height AS INTEGER) != CAST(OLD.last_processed_height AS INTEGER) + 1
BEGIN
  SELECT RAISE(ABORT, 'ME_TESTNET_BLOCK_CURSOR_MUST_ADVANCE_ONE_HEIGHT');
END;

CREATE TRIGGER me_testnet_block_scan_state_no_delete
BEFORE DELETE ON me_testnet_block_scan_state
BEGIN
  SELECT RAISE(ABORT, 'ME_TESTNET_BLOCK_CURSOR_CANNOT_BE_DELETED');
END;
