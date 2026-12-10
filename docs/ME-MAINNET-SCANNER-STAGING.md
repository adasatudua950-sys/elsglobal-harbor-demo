# ME Mainnet scanner: staging and activation runbook

This runbook is for the isolated `feature/mec-mainnet-block-monitor` branch.
It is not authorization to activate production.

## Current safety defaults

- `ME_BLOCK_SCAN_ENABLED = "false"`
- Existing daily Cron remains unchanged.
- Scanner cursor is not initialized.
- Migration `0010_me_block_scanner_state.sql` is not applied to production D1.
- No signer, private key, or payout broadcaster is part of this scanner.
- BEP-20 USDT payout remains disabled.

## Fixed network identity

- ME chain ID: `me-chain`
- ME Hub REST: `https://hub-api.me-network.me`
- ME deposit address: `me1nrnq23purh95la5yfs9ghm5d9yxc0u5qzul4hc`
- Incoming denom: `umec`
- Required evidence: block inclusion plus successful TxHash lookup (`tx_response.code === 0`).


## Staging Worker configuration

- Use `worker/wrangler.staging.example.toml` as the starting template.
- Copy it locally to `worker/wrangler.staging.toml`; this local file is not committed.
- Create a brand-new Cloudflare D1 database named `elsglobal-mec-usdt-staging-db`.
- Replace the template's `REPLACE_WITH_NEW_STAGING_D1_DATABASE_ID` with that staging database ID only.
- Before any migration or deployment, compare the staging database ID with production ID `e226185e-162e-423e-8036-929385e659a7`; they must differ.
- Apply migrations to the staging database only. Keep `ME_BLOCK_SCAN_ENABLED=false` until schema, cursor, and controlled test fixtures are ready.
- The staging template uses a one-minute Cron but leaves the scanner disabled. This allows controlled activation in the isolated staging Worker without changing production Cron.
- Do not deploy using the production `wrangler.toml` as part of staging validation.
- The template deliberately contains a placeholder database ID. Wrangler commands must not be run against it until the placeholder is replaced with the verified staging ID.

## Staging sequence

1. Create an isolated staging D1 database. Do not point this branch at the production D1 database.
2. Export and retain a backup of the staging database before schema changes.
3. Inspect the complete staging schema and migration history. Migration 0009 was historically applied manually in production; do not replay it blindly.
4. Apply migrations 0001 through 0010 in order to a fresh staging database, or reconcile the existing staging schema carefully before applying only missing migrations.
5. Run the complete worker test suite and verify the scanner tables, cursor trigger, and review queue triggers.
6. Confirm `/health` reports the scanner disabled before any scanner testing.
7. Choose a staging cursor height only after recording the intended meaning: `last_processed_height` is the last block already fully accounted for; the scanner starts at the next block. Never initialize it to the current latest height until all earlier outstanding orders and payments have been reconciled.
8. Initialize the cursor once in staging. Do not update or delete it to retry a block; failures intentionally leave it unchanged.
9. Use a controlled, known incoming MEC transfer to a staging receive address only if the network and order fixture are explicitly configured for that test. Confirm the block candidate, TxHash query, sender, recipient, denom, exact amount, and height all agree before checking the D1 ledger result.
10. Test partial payments, cumulative exact payments, overpayments, duplicate TxHash replay, unmatched senders, multiple eligible orders for one sender, failed Cosmos transactions, malformed block data, endpoint timeouts, and overlapping scheduled invocations.
11. Confirm every unmatched/ambiguous transfer is present in the review queue and no cursor advancement occurs after transient API/database failures.
12. Keep payout disabled throughout staging. Do not configure signing credentials.

## Production activation gates

Production activation requires separate explicit approval after staging evidence is reviewed:

- Confirm the production D1 backup and schema/migration history.
- Reconcile all open orders and historical incoming MEC transfers.
- Choose the production cursor start height from that reconciliation; record the evidence and approval.
- Apply migration 0010 only after the production migration plan is reviewed.
- Approve the one-minute Cron expression `* * * * *`.
- Approve setting `ME_BLOCK_SCAN_ENABLED=true`.
- Verify health readiness and observe read-only diagnostics before accepting automated ledger writes.
- Confirm rollback by setting the scanner flag to false. Never roll the cursor backwards or delete review evidence.

## Operational interpretation

- A failed transaction (`tx_response.code != 0`) is not credited.
- A successful transfer with no unique eligible order is held for manual review.
- A transient transaction lookup failure, malformed block, or D1 write failure stops the scan and leaves the cursor at the prior block.
- A block cursor means every candidate in all preceding blocks was either recorded idempotently or durably queued for review.
- A zero-candidate block is still processed and advances the cursor after successful decoding.

## Explicitly out of scope

This scanner does not send USDT, sign transactions, manage private keys, decide payout eligibility, or enable automatic production execution.
