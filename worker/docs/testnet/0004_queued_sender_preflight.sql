-- READ-ONLY preflight for migration 0004_keep_queued_me_orders_active.sql.
-- Run against the dedicated database elsglobal-bsc-testnet-payout-db only.
-- Do not run this file against production/Mainnet databases.
--
-- Migration 0004 creates a unique sender index covering AWAITING_MEC,
-- MEC_VERIFIED, PAYOUT_QUEUED, and REVIEW. Any duplicate sender across those
-- states must be investigated before applying the migration.
--
-- 1) This query must return ZERO rows before migration 0004 is applied.
SELECT
  lower(expected_sender) AS sender_key,
  COUNT(*) AS active_order_count,
  GROUP_CONCAT(order_id, ', ') AS order_ids,
  GROUP_CONCAT(status, ', ') AS statuses
FROM me_testnet_orders
WHERE status IN ('AWAITING_MEC', 'MEC_VERIFIED', 'PAYOUT_QUEUED', 'REVIEW')
GROUP BY lower(expected_sender)
HAVING COUNT(*) > 1;

-- 2) Review all active rows, even when the duplicate query above is empty.
SELECT
  order_id,
  expected_sender,
  status,
  source_tx_hash,
  payout_intent_status,
  created_at,
  updated_at
FROM me_testnet_orders
WHERE status IN ('AWAITING_MEC', 'MEC_VERIFIED', 'PAYOUT_QUEUED', 'REVIEW')
ORDER BY lower(expected_sender), created_at;

-- 3) Confirm the currently installed sender-lock index before migration.
SELECT name, sql
FROM sqlite_master
WHERE type = 'index'
  AND tbl_name = 'me_testnet_orders'
  AND name IN (
    'idx_one_active_me_testnet_order_per_sender',
    'idx_one_active_me_testnet_order_per_sender_v2'
  )
ORDER BY name;

-- STOP if query 1 returns any row, if active rows need manual reconciliation,
-- or if the original index is missing. This file performs no writes.
