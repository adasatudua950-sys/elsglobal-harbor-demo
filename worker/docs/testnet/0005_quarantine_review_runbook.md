# Testnet migration 0005 — review and apply runbook

Scope: the dedicated ME Hub Testnet / BSC Testnet database only:
`elsglobal-bsc-testnet-payout-db` (database ID `0ba8eb7e-1228-46db-851a-270ad43001b0`).

Do not run these statements against `elsglobal-mec-usdt-db`, a PPOB database, or any Mainnet database. This runbook does not enable payouts, configure a signer, or move tokens.

## Purpose and effect

Migration `0005_quarantine_reviewed_me_intents.sql` creates two SQLite triggers:

1. When a linked ME Testnet order transitions into `REVIEW`, its matching `QUEUED` payout intent is also changed to `REVIEW`.
2. When an intent is inserted for an order already in `REVIEW`, the new intent is immediately changed to `REVIEW`.

The triggers match both `order_id` and `source_tx_hash`. They only change the intent's review status; they do not create payout requests, sign, or broadcast transactions. The migration contains no table rebuild, row deletion, or bulk update.

## 1. Confirm the target database

In Cloudflare Dashboard, open D1 and select the database whose exact name is `elsglobal-bsc-testnet-payout-db` and whose ID is shown above. Stop if either value differs.

## 2. Read-only preflight

Run each query against that database. These queries do not modify data.

```sql
-- Required tables must exist.
SELECT name, type
FROM sqlite_master
WHERE type = 'table'
  AND name IN ('me_testnet_orders', 'me_testnet_payout_intents')
ORDER BY name;

-- Record current row counts; expected to be zero based on the last verified audit,
-- but do not assume that remains true. Investigate any nonzero result.
SELECT 'me_testnet_orders' AS table_name, COUNT(*) AS row_count FROM me_testnet_orders
UNION ALL
SELECT 'me_testnet_payout_intents', COUNT(*) FROM me_testnet_payout_intents;

-- Any queued intent whose linked order is already REVIEW is a pre-existing
-- inconsistency. Stop and investigate before applying the migration.
SELECT i.order_id, i.source_tx_hash, i.status AS intent_status,
       o.status AS order_status, o.source_tx_hash AS order_tx_hash
FROM me_testnet_payout_intents AS i
LEFT JOIN me_testnet_orders AS o
  ON o.order_id = i.order_id
WHERE i.status = 'QUEUED'
  AND (o.order_id IS NULL OR o.status = 'REVIEW'
       OR o.source_tx_hash IS NULL
       OR o.source_tx_hash <> i.source_tx_hash);

-- Check whether either trigger name already exists. If it does, inspect its
-- SQL and confirm it matches migration 0005 exactly before proceeding.
SELECT name, sql
FROM sqlite_master
WHERE type = 'trigger'
  AND name IN (
    'trg_me_testnet_order_review_quarantines_intent',
    'trg_me_testnet_intent_insert_respects_review'
  )
ORDER BY name;
```

Stop if a required table is missing, the queued-intent consistency query returns rows, or an existing trigger has different SQL. Do not delete or manually repair records to make the preflight pass.

## 3. Apply the reviewed migration

Only after confirming the database identity and clean preflight, apply the exact contents of:

`worker/testnet-migrations/0005_quarantine_reviewed_me_intents.sql`

Use the dedicated Testnet D1 migration path or paste that exact migration into the selected D1 database's SQL console. Do not copy or adapt it for another database. Keep a record of the execution result.

## 4. Verify after application

Run:

```sql
SELECT name, sql
FROM sqlite_master
WHERE type = 'trigger'
  AND name IN (
    'trg_me_testnet_order_review_quarantines_intent',
    'trg_me_testnet_intent_insert_respects_review'
  )
ORDER BY name;

SELECT 'me_testnet_orders' AS table_name, COUNT(*) AS row_count FROM me_testnet_orders
UNION ALL
SELECT 'me_testnet_payout_intents', COUNT(*) FROM me_testnet_payout_intents;
```

Both trigger names must exist and their SQL must match migration 0005. Compare row counts with the preflight record; applying this migration should not change either count. If verification differs, stop and investigate; do not enable any payout feature.

## 5. Post-migration test boundary

The migration is only a database quarantine safeguard. It does not prove a valid live ME Testnet deposit or the complete authenticated Gateway-to-BSC handoff. Keep all of these unchanged:

- `TESTNET_PAYOUT_ENABLED=false`
- no signer key configured
- no signing or broadcast
- no Mainnet changes

The positive handoff test still requires a dedicated, valid ME Testnet order and a real verified Testnet bank-send transaction. Never substitute a public sample transaction or fabricated transaction hash.
