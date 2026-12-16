# BSC Testnet payout deployment and migration checklist

> **LEGACY CHECKLIST:** this checklist applies only to the retired standalone BSC payout Worker. The customer-facing Testnet flow now uses one unified Worker. Follow [TESTNET-ONE-WORKER-ARCHITECTURE.md](./TESTNET-ONE-WORKER-ARCHITECTURE.md) and use `wrangler.me-testnet.toml`. Do not use this checklist for the unified deployment.


This checklist is for the isolated `elsglobal-bsc-testnet-payout` Worker only.
It does not authorize deployment, secret configuration, D1 mutation, or a payout.
Do not use it for Mainnet.

## 1. Confirm the target before any change

- Worker: `elsglobal-bsc-testnet-payout`
- Config: `worker/wrangler.testnet.toml`
- D1: `elsglobal-bsc-testnet-payout-db`
- Chain ID: `97`
- Token contract: the address pinned in the Testnet config
- Migration directory: `worker/testnet-migrations`
- Branch: `feature/bsc-testnet-onchain-payout`

Stop if the Cloudflare dashboard or Wrangler output identifies any other
Worker, database, account, network, or config file. Never substitute the
Mainnet Worker or database.

## 2. Read-only D1 preflight

Before applying migration 0002, inspect the remote Testnet D1 database and
preserve the output. These statements are read-only:

```sql
SELECT request_id, status, recipient, amount_base_units, tx_hash,
       error_code, created_at, updated_at
FROM testnet_payout_requests
WHERE status IN ('PREPARING', 'SIGNED', 'SUBMITTED', 'REVIEW')
ORDER BY created_at;

SELECT status, COUNT(*) AS row_count
FROM testnet_payout_requests
GROUP BY status
ORDER BY status;

SELECT name, sql
FROM sqlite_master
WHERE type = 'index'
  AND name IN (
    'idx_one_active_testnet_payout',
    'idx_one_unresolved_testnet_payout'
  );
```

The legacy index `idx_one_active_testnet_payout` should exist before migration
0002. Migration 0002 creates `idx_one_unresolved_testnet_payout` over
PREPARING, SIGNED, SUBMITTED, and REVIEW, then drops the legacy index.

**Do not apply migration 0002** if the preflight shows more than one row across
those four unresolved statuses. In particular, one REVIEW row can coexist with
one legacy active row because migration 0001 did not include REVIEW in its
unique index. Resolve and independently document each ambiguous payout first.
Do not delete rows or force their statuses to make the migration pass.

If the new index already exists, verify its exact SQL and do not blindly rerun
or manually recreate indexes.

## 3. Apply migration only after explicit authorization

The migration is intentionally ordered so creation of the new unique index
happens before the old index is dropped. If the new index cannot be created,
the migration should fail while leaving the old index intact.

A qualified operator must confirm the exact D1 target and migration history
before applying migration 0002. The original table and index were created
manually; therefore reconcile the remote schema with Wrangler's migration
history before running Wrangler migrations. Do not run migrations blindly.

After an authorized application, repeat the read-only index query above.
Verify:

- `idx_one_unresolved_testnet_payout` exists with the exact four-status
  predicate;
- `idx_one_active_testnet_payout` is absent;
- the payout table and existing rows remain intact;
- no more than one unresolved row exists.

## 4. Secret and deployment gates

Secrets must be configured only in the dedicated Testnet Worker secret store:

- `TESTNET_ADMIN_TOKEN`: unique random secret, at least 32 characters;
- `TESTNET_PAYOUT_PRIVATE_KEY`: dedicated Testnet-only key, never a Mainnet
  key or a wallet holding real funds.

Never put secret values in GitHub, this repository, browser code, chat, logs,
or screenshots. Do not enable public browser access to the admin endpoints.

Deployment is a separate operation requiring explicit approval after code
review, migration verification, and secret review. A successful GitHub Actions
run is not a deployment and does not prove a payout.

## 5. Post-deployment checks (read-only first)

If deployment is separately authorized:

1. Confirm the deployed Worker name and route match the dedicated Testnet
   configuration.
2. Confirm the RPC reports chain ID 97 and the configured token has bytecode,
   expected symbol, and expected decimals.
3. Confirm unauthorized requests receive HTTP 401.
4. Confirm unknown paths do not expose data.
5. Confirm no public client contains the admin token.
6. Do not submit a payout until the signer address, Testnet token balance,
   tBNB gas, recipient, amount, and operator-controlled test plan are verified.
7. Any first payout is a separate explicit transaction approval. Use only
   Testnet assets and a controlled recipient.

## Stop conditions

Stop immediately if the D1 target, migration history, unique-index SQL, signer
address, token contract, chain ID, secret scope, or Worker deployment identity
does not match this checklist. Keep payout disabled and preserve evidence.
