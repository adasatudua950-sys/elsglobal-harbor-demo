# ElsGlobal MEC / USDT Mainnet Worker — isolated development

This directory is a backend-only workstream. It is intentionally separate from the GitHub Pages storefront files at the repository root. Do not merge this branch into `main` until the backend has passed review and the operator has approved the release. Do not change the PPOB site or its flows.

## Scope implemented in this branch

- ME Mainnet incoming MEC transfer verification and block scanning.
- BNB Smart Chain Mainnet (chain ID 56) BEP-20 stablecoin receipt verification for Buy MEC.
- Server-side quote calculation and immutable order records.
- Duplicate TxHash protection, exact integer base-unit accounting, confirmations, and review queues.
- Manual human payout confirmation only; the Worker contains no wallet signer or private-key capability.
- Automated block scanners are feature-flagged and remain disabled by default.

## Mandatory safety state

Keep all of these unset or false until the corresponding staging tests and production approval are complete:

- `ME_BLOCK_SCAN_ENABLED=false`
- `LIVE_VERIFICATION_ENABLED=false`
- `BUY_MEC_ENABLED=false`
- `BSC_BUY_BLOCK_SCAN_ENABLED=false`
- `ME_BLOCK_SCAN_DRY_RUN_ENABLED=false`
- `BSC_BUY_SCAN_DRY_RUN_ENABLED=false`

No Production D1 migration, Worker deployment, real MEC deposit, or USDT/MEC payout is authorized by this branch. Never add wallet private keys, seed phrases, bearer tokens, Turnstile secrets, or other credentials to Git. Store secrets only in the appropriate Cloudflare Worker secret store after review.

## Network configuration

- ME Hub Mainnet chain ID: `me-chain`; explorer: `https://explorer.mec.me/`.
- The official Meta Earth JavaScript SDK network configuration at commit `29e674d4e865a75817b168d5fae9a3c4ca22879d` (15 December 2026) publishes these Hub endpoints:
  - REST: `https://hub-api.me-network.me`
  - RPC: `https://hub-rpc.me-network.me`
  - EVM JSON-RPC: `https://hub-json-rpc.me-network.me` (chain ID `2404`; not used by this Cosmos HUB Worker flow).
- The staging Wrangler template now uses the official REST/RPC Hub URLs and exact allowed-host values. This is source-level endpoint confirmation only: verify live HTTPS reachability, REST network ID `me-chain`, RPC network ID `me-chain`, and transaction-query compatibility before staging is treated as ready.
- The official SDK's public configuration is not a substitute for an end-to-end live connectivity test. If either endpoint is unavailable or returns a different chain ID, keep live verification and scanners disabled and request confirmation from Meta Earth Developer Support.
- BNB Smart Chain Mainnet chain ID is `56`; the configured BSC RPC is `https://bsc-dataseed.bnbchain.org`.
- BSC token constants currently refer to the commonly listed BSC USDT and USDC contracts, each with 18 decimals. Confirm these are the exact assets ElsGlobal intends to accept.
- The ME deposit address and BSC treasury address are pinned in source. Their ownership/control and suitability for ElsGlobal must be confirmed by the operator before any customer-facing activation.

## Local tests

From this directory, run:

```sh
npm test
```

These tests use mocks/fixtures. Passing tests do not prove live RPC compatibility, Cloudflare deployment, secret configuration, production D1 schema, wallet signing, or real asset transfer.

## Next gates

1. Run the complete test suite in GitHub Actions and resolve all failures.
2. Review the Worker routes and migrations, especially order matching, concurrency, replay protection, scanner cursor initialization, and manual payout confirmation.
3. Test the official ME Mainnet REST/RPC endpoints read-only and verify network ID, block height, and a known transaction query.
4. Confirm the ME deposit and BSC treasury addresses, and confirm the exact BSC stablecoin contract(s) ElsGlobal intends to accept.
5. Create or verify a dedicated staging Worker and staging-only D1 database. Never point staging at Production D1.
6. Apply migrations only to staging after inspecting its database ID and migration history.
7. Validate read-only health/diagnostics and quote behavior; then perform controlled read-only scanner dry-runs against known Mainnet blocks.
8. Only after explicit approval, test live incoming-transfer verification with a controlled wallet. Keep outgoing transfers manual and human-approved.

## Operator runbooks

- `MAINNET_STAGING_DEPLOY_RUNBOOK.md` — isolated staging deployment, staging-only secrets, and authenticated read-only diagnostics.
- `PUBLIC_CHECKOUT_SETUP.md` — public MEC-to-USDT and Buy MEC API contracts, Turnstile actions, and frontend sequence.
- `MANUAL_METAMASK_PAYOUT_RUNBOOK.md` — manual BEP-20 USDT payout verification for MEC-to-USDT orders.
- `BUY_MEC_MANUAL_DELIVERY_RUNBOOK.md` — manual ME Mainnet MEC delivery and transaction-hash confirmation for Buy MEC orders.

The private `/v1/admin/diagnostics` endpoint now reports the Buy MEC ledger schema, BSC scanner schema/cursor state, and separate BSC USDT/USDC contract inspections. Diagnostics are read-only; they do not initialize cursors, enable flags, or submit transactions.

## Storefront separation

The live manual customer flow on `main` remains untouched. This branch is not connected to the public storefront and does not replace the current manual transaction process.
