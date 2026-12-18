# Mainnet staging Worker deployment and validation

This runbook is for the dedicated Worker `elsglobal-mec-usdt-mainnet-staging` only. It must never be used with the Production database or Production Worker.

## Safety checks before deployment

From the `worker` directory:

```powershell
git branch --show-current
git rev-parse --short HEAD
npx wrangler d1 list
npx wrangler d1 migrations list elsglobal-mec-usdt-staging-db --remote --config wrangler.mainnet-staging.toml
```

Confirm all of the following before proceeding:

- Branch is `feature/mainnet-onchain-integration`.
- The staging D1 ID in `wrangler.mainnet-staging.toml` is `50f4bede-5d63-4f64-85b5-97f6510552d7`.
- Production D1 `elsglobal-mec-usdt-db` is not referenced by the staging config.
- Migrations `0001–0015` are already applied to staging.
- `workers_dev=true` exposes only the isolated staging Worker endpoint.
- All live verification, Buy MEC, scanner, and dry-run flags remain `false`.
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

Optional secrets are not needed for the initial disabled-feature deployment. Add `PAYOUT_ADMIN_TOKEN`, `PRICE_ADMIN_TOKEN`, and scanner admin/dry-run tokens only when the corresponding separately reviewed test is scheduled.

Set each secret interactively with Wrangler. Do not paste secret values into Git, browser code, terminal transcripts shared publicly, or ChatGPT. Secret updates are Worker environment changes; verify they are applied only to the staging Worker.

## Read-only diagnostics

Set the diagnostics token in the local PowerShell session without printing it:

```powershell
$env:HEALTH_DIAGNOSTICS_TOKEN = Read-Host "Staging HEALTH_DIAGNOSTICS_TOKEN"
$stagingUrl = Read-Host "Staging workers.dev URL"
$headers = @{ Authorization = "Bearer $env:HEALTH_DIAGNOSTICS_TOKEN" }
Invoke-RestMethod -Method Get -Uri "$stagingUrl/v1/admin/diagnostics" -Headers $headers
```

The response should report the Buy MEC database schema ready, scanner tables ready, scanner cursor not initialized, and all execution flags disabled. The BSC token inspection separately checks the pinned USDT and USDC contracts against the fixed treasury.

A public `/health` response only proves Worker liveness; it does not prove D1 or RPC readiness.

## Do not do during this stage

- Do not apply migrations to `elsglobal-mec-usdt-db`.
- Do not change the Production Worker.
- Do not enable `LIVE_VERIFICATION_ENABLED`, `BUY_MEC_ENABLED`, `ME_BLOCK_SCAN_ENABLED`, or `BSC_BUY_BLOCK_SCAN_ENABLED`.
- Do not initialize either scanner cursor.
- Do not enable scanner dry-runs until the endpoint and token inspection diagnostics are reviewed.
- Do not submit real customer orders or transfer MEC, USDT, or USDC.

The staging deployment is only for authenticated diagnostics and controlled read-only validation. Production release and any real-asset test require separate explicit approval.
