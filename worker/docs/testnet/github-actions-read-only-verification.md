# ME Testnet GitHub verification callback

This is an isolated, manual, read-only verification path. It is not deployed by this change.

## Flow

1. An operator starts **ME Testnet order verification (read-only)** from GitHub Actions with an existing order ID and its real ME Testnet transaction hash.
2. The workflow retrieves trusted sender, merchant deposit address, and exact expected MEC base units from the gateway's admin-only `github-input` endpoint. Browser-supplied expected values are never used.
3. The runner queries the official configured ME Testnet REST endpoints with the shared verifier and checks chain ID, transaction hash, successful MsgSend, sender, recipient, exact `umec` amount, and at least three confirmations.
4. The runner signs the exact callback body using HMAC-SHA256 over `timestamp.nonce.rawBody`.
5. The gateway validates the signature, five-minute timestamp window, nonce uniqueness, evidence shape, confirmation arithmetic, and exact match against the immutable D1 order.
6. The gateway stores the evidence in a separate evidence table. It does **not** update order status, set `source_tx_hash`, create or deliver a payout intent, call the BSC inbox, sign, or broadcast.

## Required configuration before this workflow can run

Create a dedicated GitHub Actions environment named `me-testnet-verification`. Restrict its deployment branches to `feature/mec-bsc-testnet-integration-plan`; configure at least one required reviewer so secret access is approved for each run. Store the callback and admin credentials as environment secrets, not repository-wide secrets. Configure these values only in their designated secret/variable stores; never commit them:

- Cloudflare Worker secret `ME_TESTNET_GITHUB_CALLBACK_SECRET`: a new random secret of at least 32 characters. The exact same value must be stored as GitHub Actions secret `ME_TESTNET_GITHUB_CALLBACK_SECRET`.
- Environment secret `ME_TESTNET_ADMIN_TOKEN`: the existing dedicated ME Testnet admin token. It must match Cloudflare's `ME_TESTNET_ADMIN_TOKEN`.
- GitHub Actions repository variable `ME_TESTNET_GATEWAY_URL`: the exact HTTPS URL of the dedicated ME Testnet gateway Worker, without credentials, query, or fragment.

Do not reuse `ME_TESTNET_PAYOUT_HMAC_SECRET`; the callback has its own independent secret.

## Database and deployment prerequisites

The isolated gateway needs migration `0007_github_verification_callback.sql` applied to its dedicated Testnet D1 database before callback use. The new Worker code and migration must be reviewed and deployed together. This PR does not apply the migration, deploy the Worker, or change any active Cloudflare configuration.

## Manual test procedure after deployment and secret setup

1. Confirm the dedicated gateway health endpoint still reports `payoutBroadcastEnabled: false`.
2. Confirm the new admin-only `GET /admin/me-testnet/orders/{orderId}/github-input` route returns only the trusted order fields and rejects missing/incorrect admin authentication.
3. Use a genuine Testnet order and real transaction hash. Never use the old all-zero dummy hash as a positive test.
4. Run the workflow manually with that order ID and transaction hash.
5. Confirm the workflow reports `evidenceStatus: RECORDED`, `payoutTriggered: false`, and `transactionsBroadcast: 0`.
6. Confirm the order remains `AWAITING_MEC`, the evidence row exists, and no payout-intent or payout-request row was created.
7. Re-submit the exact callback nonce to confirm replay rejection. A fresh valid callback may be used only to verify idempotent evidence handling.

A failed network query, signature check, order match, or database write must fail closed. The existing public `/verify` endpoint remains unchanged and must not be used as this callback.
