# Mainnet staging Worker deployment and validation

This runbook is for the dedicated Worker `elsglobal-mec-usdt-mainnet-staging` only. It must never be used with the Production database or Production Worker.

## Current isolated staging state (2026-12-20)

The dedicated staging Worker was deployed and validated on 2026-12-20. This status section takes precedence over the initial-deployment checklist below when operating the existing staging environment.

- Worker: `elsglobal-mec-usdt-mainnet-staging`.
- Staging D1: `elsglobal-mec-usdt-staging-db` (dedicated staging database only).
- Latest staging deployment verified on 2026-12-21: version `453a1ca5-49c7-4562-8305-1f572c59c667`. This deployment was made before the later Buy MEC diagnostics correction described below.
- Staging URL: `https://elsglobal-mec-usdt-mainnet-staging.ekaslhantue.workers.dev`.
- Read-only checks after deployment: `/health` returned `ok`; `/v1/price` returned MEC/USDT `$10.17`, version `11`, with `catchUpPending=false`.
- Authenticated diagnostics confirmed D1 order and Buy MEC schemas ready; ME Mainnet REST/RPC reachable; BSC USDT/USDC contract inspections ready. Payout and all execution flags remained disabled. A follow-up review found that the pre-correction diagnostics omitted the migration-0017 sender column and insert trigger from its required-schema lists; this was corrected in commit `ab2c2d4` and regression tests were added in commit `0e590fc`. GitHub Actions run `50740948431` passed unit/migration tests and Wrangler dry-run for the updated branch. Redeploy the updated Worker to staging before relying on its corrected diagnostic counts.
- The BSC Buy scanner cursor is not initialized. This is expected while the scanner is disabled; do not initialize it during the current validation stage.
- Migration `0016_public_gateway_rate_limits.sql` has been applied to staging; Production D1 was not changed.
- Migration `0017_bind_buy_mec_payout_sender.sql` was applied to the dedicated staging D1 on 2026-12-21 and verified read-only: the new `expected_me_payout_sender_address` column and the three updated/added payout-sender triggers are present. Historical rows with an existing `payout_me_sender` retain that proven sender; legacy rows without payout evidence inherit the dedicated payout wallet. The Worker code deployed as version `453a1ca5-49c7-4562-8305-1f572c59c667` predates the subsequent diagnostics correction and must be redeployed to staging before treating the new diagnostics as authoritative. Buy MEC remains disabled.
- ME scanner cursor was initialized once at height `16623574`; do not initialize or reset it again.
- A bounded ME dry-run successfully inspected 10 blocks through height `16623584`. It found no eligible transfers in that window and confirmed no ledger writes, review-queue writes, or cursor advancement.
- Runtime flags: `ME_BLOCK_SCAN_DRY_RUN_ENABLED=true`; `ME_BLOCK_SCAN_ENABLED=false`; `LIVE_VERIFICATION_ENABLED=false`; `BUY_MEC_ENABLED=false`; `BSC_BUY_BLOCK_SCAN_ENABLED=false`; `BSC_BUY_SCAN_DRY_RUN_ENABLED=false`.
- The only scheduled cron remains the daily price roll-forward: `0 0 * * *`.
- **Configuration drift to resolve before further scanner diagnostics:** the recorded deployed-state check above says `ME_BLOCK_SCAN_DRY_RUN_ENABLED=true`, but the current committed `worker/wrangler.mainnet-staging.toml` sets it to `false`. The example config also sets it to `false`. Do not change the committed flag or invoke the dry-run endpoint based on this historical note alone. First read the deployed Worker diagnostics and reconcile the effective runtime value with the reviewed config; all live scanner flags remain disabled.

- Staging-only secrets are installed for health diagnostics, ME scanner administration/dry-run, and public rate-limit hashing. Secret values must never be committed or shared.

Do not repeat cursor initialization or assume that a dry-run advances the cursor. The dry-run intentionally scans the same bounded window until a separately approved live scanner operation advances it. No real customer order or asset transfer is part of this validation.


## Public sell-order status API (deployed and smoke-tested on staging)

The branch now includes a read-only customer status route:

`GET /v1/public/orders/{orderId}/status`

- Accepts the Worker-generated `MEC-{UUID}` order ID.
- Requires an allowed `Origin` listed in `PUBLIC_APP_ORIGINS`.
- Applies a separate per-client rate limit (30 requests per minute).
- Returns only the order ID, current status, requested/required/received/remaining MEC base units, and `payoutEnabled: false`.
- Does not return sender or payout wallet addresses, idempotency keys, transaction evidence, or admin notes.
- Supports `GET` and CORS `OPTIONS`; mutation methods are rejected.
- Reads D1 only. It does not verify a transaction, change an order, advance a scanner cursor, or initiate payout.

The operator's read-only smoke test on 2026-12-20 called this route on the deployed staging URL with an allowed `Origin` and a deliberately nonexistent UUID. The Worker returned HTTP 404 with `order_not_found`, confirming that the status route is present and reachable on the deployed staging Worker. This does not prove that a real order can be retrieved, nor does it enable order creation, transaction verification, scanning, or payout.


The backend-only PR does not modify `app.js` or `index.html`. The current storefront still uses its legacy Google Sheets flow for exchange records; no Worker-issued sell-order lookup or checkout integration is included in this branch. The frontend integration gap is described below. Legacy `ORD-...` and PPOB flows remain untouched.

## Frontend integration gap

The current `app.js` still submits exchange records to the legacy Google Sheets webhook and uses browser-side chain lookups. It does not yet call the Worker public gateway. The public create-order endpoint requires a valid Cloudflare Turnstile token, and the current page does not yet provide that challenge integration. Therefore, do not simply replace the Sheets URL with the Worker URL.

Before enabling customer-facing Worker orders, the frontend work must:
1. Add Turnstile using the public site key (never expose the secret key).
2. Map the existing MEC-to-USDT quote inputs to the Worker create-order contract using integer MEC base units and the customer-supplied sender and BEP-20 payout address.
3. Use the Worker-returned `orderId` rather than generating a separate browser-only ID.
4. Poll the new public status route and display cumulative received/remaining MEC without claiming completion or payout.
5. Keep Google Sheets as monitoring/admin review only; do not treat a Sheets write as authoritative ledger completion.

Until those steps are implemented, the legacy frontend remains separate from the staging Worker. Live verification, scanner activation, payout, and Production changes remain disabled and require separate explicit approval.


## Public sell-order minimum amount guard

The public `POST /v1/public/orders` gateway now enforces the existing customer minimum of **0.1 MEC** (10,000,000 base units at 8 decimals) before invoking Turnstile Siteverify or accessing D1. Non-canonical, zero, undersized, or overlong amount strings are rejected with `minimum_mec_amount_not_met`. This is a server-side guard; the browser's HTML `min` attribute is not treated as security validation.

## Remaining customer checkout prerequisites

The staging configuration also sets `PUBLIC_SELL_ORDER_CREATION_ENABLED=false`. The public `POST /v1/public/orders` route fails closed with `sell_order_creation_disabled` before Turnstile or D1 unless that explicit flag, `LIVE_VERIFICATION_ENABLED=true`, and a valid `ORDER_VERIFY_TOKEN` are all present. This is intentionally stricter than internal quote creation. The readiness diagnostic reports `public_sell_order_creation_enabled` separately from `quote_order_creation_enabled`.

The feature branch does not contain a configured public Turnstile site key (a repository search found no `TURNSTILE_SITE_KEY`). Do not invent or expose a site key or the secret. The Worker also intentionally returns `depositAddress: null` and `verificationEnabled: false` while live verification is disabled. Therefore, a frontend create-order button must remain unavailable until:
- The correct Turnstile public site key for `elsglobal.my.id` is provided and configured in the website.
- The Worker staging secret and Siteverify hostname/action checks are verified.
- A separately approved decision is made about enabling the matching verification route and revealing the ME deposit address.

Creating a quote order without a usable deposit address would strand a customer with an order they cannot fund. The frontend status lookup is safe to use for existing Worker order IDs, but it must not imply that customer checkout is open.

## Buy MEC BSC payment treasury alignment

The operator explicitly designated the following BSC BEP-20 address for incoming USDT/USDC payments on Buy MEC:

`0xa5fc9ea5cc40d5c1f728a622a61166701b143aae`

This branch aligns the Buy MEC Worker verifier, scanner, and order store with that same address already used by the storefront. The Worker constant is named `BUY_MEC_PAYMENT_TREASURY_ADDRESS` to distinguish incoming Buy MEC payments from the separate outgoing USDT payout treasury used by Sell MEC. The outgoing Sell MEC payout treasury remains unchanged at `0x29A6463B7B5c2865568714Efa0aB394CcE49C3F4`.

A regression test asserts that the storefront and Buy MEC Worker use the operator-designated address while the Sell MEC payout treasury remains separate. This is a branch-only configuration correction. The currently deployed staging Worker has not yet received this branch update and must be treated as still using its previously deployed Buy MEC address until a separately approved staging redeployment is completed. **Buy MEC remains disabled**; do not accept customer payments or enable checkout until the designated address's control is independently verified, the revised Worker is deployed to the dedicated staging environment, and read-only diagnostics confirm the new address and verifier/scanner alignment. No customer-facing payment instruction is authorized by this code change.

## Safety checks before deployment

From the `worker` directory:

```powershell
git branch --show-current
git rev-parse --short HEAD
npx wrangler d1 list
npx wrangler d1 migrations list elsglobal-mec-usdt-staging-db --remote --config wrangler.mainnet-staging.toml
```

Confirm all of the following before proceeding:

- Branch is `feature/mainnet-worker-backend-isolated` (or the exact reviewed release branch containing this runbook and staging config).
- The staging D1 ID in `wrangler.mainnet-staging.toml` is `50f4bede-5d63-4f64-85b5-97f6510552d7`.
- Production D1 `elsglobal-mec-usdt-db` is not referenced by the staging config.
- Migrations `0001–0016` are already applied to staging.
- `workers_dev=true` exposes only the isolated staging Worker endpoint.
- Execution flags remain disabled: `PUBLIC_SELL_ORDER_CREATION_ENABLED=false`, `LIVE_VERIFICATION_ENABLED=false`, `BUY_MEC_ENABLED=false`, `ME_BLOCK_SCAN_ENABLED=false`, and `BSC_BUY_BLOCK_SCAN_ENABLED=false`.
- The reviewed staging TOML sets `ME_BLOCK_SCAN_DRY_RUN_ENABLED=false` and `BSC_BUY_SCAN_DRY_RUN_ENABLED=false`. Keep both false until the deployed runtime value has been read through authenticated diagnostics and any proposed dry-run is separately reviewed. Do not invoke a dry-run merely because an earlier deployment note recorded the ME dry-run flag as true.
- The Cron remains daily only: `0 0 * * *`.

Do not run this procedure until the operator has separately approved staging Worker deployment.

## Deploy the staging Worker only

After explicit approval, deploy the isolated Worker with all execution flags still false:

```powershell
npx wrangler deploy --config wrangler.mainnet-staging.toml
```

Record the staging `workers.dev` URL returned by Wrangler. Do not add a Production custom domain or route.

## Required staging-only secrets

After the first staging deployment, create unique staging-only secrets; never reuse Production secrets:

- `HEALTH_DIAGNOSTICS_TOKEN` — required to access private diagnostics.
- `ORDER_CREATE_TOKEN` — private internal order-creation authorization.
- `ORDER_VERIFY_TOKEN` — private internal order-verification authorization.
- `TURNSTILE_SECRET_KEY` — Cloudflare Turnstile server-side secret for `elsglobal.my.id`.

The staging ME scanner dry-run token and public rate-limit hashing secret are already installed. Do not expose or replace them. `PAYOUT_ADMIN_TOKEN`, `PRICE_ADMIN_TOKEN`, and BSC scanner credentials are not required for the current disabled-feature stage.

Set each secret interactively with Wrangler. Do not paste secret values into Git, browser code, terminal transcripts shared publicly, or ChatGPT. Secret updates are Worker environment changes; verify they are applied only to the staging Worker.

## Read-only diagnostics

Set the diagnostics token in the local PowerShell session without printing it:

```powershell
$env:HEALTH_DIAGNOSTICS_TOKEN = Read-Host "Staging HEALTH_DIAGNOSTICS_TOKEN"
$stagingUrl = Read-Host "Staging workers.dev URL"
$headers = @{ Authorization = "Bearer $env:HEALTH_DIAGNOSTICS_TOKEN" }
Invoke-RestMethod -Method Get -Uri "$stagingUrl/v1/admin/diagnostics" -Headers $headers
```

The response should report the Buy MEC database schema ready, scanner tables ready, and the previously initialized ME scanner cursor at height `16623574` (do not initialize or reset it again), with all execution flags disabled. The BSC token inspection separately checks the pinned USDT and USDC contracts against the fixed treasury.

A public `/health` response only proves Worker liveness; it does not prove D1 or RPC readiness.

## Do not do during this stage

- Do not apply migrations to `elsglobal-mec-usdt-db`.
- Do not change the Production Worker.
- Do not enable `LIVE_VERIFICATION_ENABLED`, `BUY_MEC_ENABLED`, `ME_BLOCK_SCAN_ENABLED`, or `BSC_BUY_BLOCK_SCAN_ENABLED`.
- Do not initialize either scanner cursor.
- Do not invoke scanner dry-run endpoints again until the current endpoint, token, and RPC diagnostics have been rechecked; the existing ME dry-run was previously validated as read-only.
- Do not submit real customer orders or transfer MEC, USDT, or USDC.

The staging deployment is only for authenticated diagnostics and controlled read-only validation. Production release and any real-asset test require separate explicit approval.
