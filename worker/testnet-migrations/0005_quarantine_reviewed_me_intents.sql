-- Keep the ME order and its shared BSC Testnet intent quarantined together.
-- The two triggers cover both race orderings: review before intent insert, and
-- intent insert before the order is moved to REVIEW. They never create payouts.
CREATE TRIGGER IF NOT EXISTS trg_me_testnet_order_review_quarantines_intent
AFTER UPDATE OF status ON me_testnet_orders
WHEN NEW.status = 'REVIEW' AND OLD.status <> 'REVIEW'
BEGIN
  UPDATE me_testnet_payout_intents
  SET status = 'REVIEW', updated_at = NEW.updated_at
  WHERE order_id = NEW.order_id
    AND source_tx_hash = NEW.source_tx_hash
    AND status = 'QUEUED';
END;

CREATE TRIGGER IF NOT EXISTS trg_me_testnet_intent_insert_respects_review
AFTER INSERT ON me_testnet_payout_intents
WHEN EXISTS (
  SELECT 1 FROM me_testnet_orders
  WHERE order_id = NEW.order_id
    AND source_tx_hash = NEW.source_tx_hash
    AND status = 'REVIEW'
)
BEGIN
  UPDATE me_testnet_payout_intents
  SET status = 'REVIEW', updated_at = NEW.updated_at
  WHERE order_id = NEW.order_id
    AND source_tx_hash = NEW.source_tx_hash
    AND status = 'QUEUED';
END;
