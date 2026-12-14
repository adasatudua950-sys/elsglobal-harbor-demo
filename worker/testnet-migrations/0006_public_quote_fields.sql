-- Immutable public Testnet quote fields and durable request throttling.
-- Existing admin-created rows retain harmless defaults; new public rows must set
-- all quote fields explicitly in the gateway before being returned to a browser.

ALTER TABLE me_testnet_orders ADD COLUMN requested_mec_base_units TEXT NOT NULL DEFAULT '0';
ALTER TABLE me_testnet_orders ADD COLUMN fee_mec_base_units TEXT NOT NULL DEFAULT '0';
ALTER TABLE me_testnet_orders ADD COLUMN locked_rate TEXT NOT NULL DEFAULT '0.00';
ALTER TABLE me_testnet_orders ADD COLUMN quote_created_at TEXT NOT NULL DEFAULT '';

CREATE TRIGGER IF NOT EXISTS trg_me_testnet_quote_immutable
BEFORE UPDATE ON me_testnet_orders
WHEN OLD.expected_sender IS NOT NEW.expected_sender
  OR OLD.deposit_address IS NOT NEW.deposit_address
  OR OLD.expected_mec_base_units IS NOT NEW.expected_mec_base_units
  OR OLD.payout_recipient IS NOT NEW.payout_recipient
  OR OLD.locked_usdt_base_units IS NOT NEW.locked_usdt_base_units
  OR OLD.requested_mec_base_units IS NOT NEW.requested_mec_base_units
  OR OLD.fee_mec_base_units IS NOT NEW.fee_mec_base_units
  OR OLD.locked_rate IS NOT NEW.locked_rate
  OR OLD.quote_created_at IS NOT NEW.quote_created_at
BEGIN
  SELECT RAISE(ABORT, 'me_testnet_locked_quote_is_immutable');
END;

CREATE TABLE IF NOT EXISTS me_testnet_public_rate_limits (
  scope_key TEXT PRIMARY KEY,
  window_started_at INTEGER NOT NULL,
  request_count INTEGER NOT NULL CHECK (request_count >= 0)
);
