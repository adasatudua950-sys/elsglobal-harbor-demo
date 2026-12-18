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

## Network assumptions to re-verify before staging

- ME Mainnet REST: `https://hub-api.me-network.me`
- ME Mainnet RPC: `https://hub-rpc.me-network.me`
- BNB Smart Chain Mainnet chain ID: `56`
- BEP-20 token and treasury constants are pinned in source. Confirm the exact token contract, decimals, treasury ownership, and current chain endpoints independently before any live use.

## Local tests

From this directory, run:

```sh
npm test
```

These tests use mocks/fixtures. Passing tests do not prove live RPC compatibility, Cloudflare deployment, secret configuration, production D1 schema, wallet signing, or real asset transfer.

## Next gates

1. Run the complete test suite in GitHub Actions and resolve all failures.
2. Review the Worker routes and migrations, especially order matching, concurrency, replay protection, scanner cursor initialization, and manual payout confirmation.
3. Create or verify a dedicated staging Worker and staging-only D1 database. Never point staging at Production D1.
4. Apply migrations only to staging after inspecting its database ID and migration history.
5. Validate read-only health/diagnostics and quote behavior; then perform controlled read-only scanner dry-runs against known Mainnet blocks.
6. Only after explicit approval, test live incoming-transfer verification with a controlled wallet. Keep outgoing transfers manual and human-approved.

## Storefront separation

The live manual customer flow on `main` remains untouched. This branch is not connected to the public storefront and does not replace the current manual transaction process.
