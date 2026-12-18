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

## Network facts and unresolved configuration

- Official ME developer documentation identifies ME Hub Mainnet chain ID as `me-chain` and points to the ME Hub explorer at `https://explorer.mec.me/`. It does **not** publish the Mainnet REST or RPC endpoint in the reviewed developer guide.
- Therefore, `ME_MAINNET_REST_URL` and `ME_MAINNET_RPC_URL` are deliberately placeholders in the staging template. Do not replace them with guessed endpoints. Obtain the current official endpoint from Meta Earth documentation/support and verify it read-only before staging.
- Staging must also set `ME_MAINNET_REST_ALLOWED_HOST` and `ME_MAINNET_RPC_ALLOWED_HOST` to the exact hostnames of those official URLs. The Worker rejects mismatched hosts, URL credentials, custom ports, and non-HTTPS endpoints. Keep all four values blank/placeholders until Meta Earth confirms them.
- BNB Smart Chain Mainnet chain ID is `56`; the configured BSC RPC is the public endpoint `https://bsc-dataseed.bnbchain.org`.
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
3. Obtain and independently verify the official ME Mainnet REST/RPC endpoints and confirm the ME deposit and BSC treasury addresses.
4. Create or verify a dedicated staging Worker and staging-only D1 database. Never point staging at Production D1.
5. Apply migrations only to staging after inspecting its database ID and migration history.
6. Validate read-only health/diagnostics and quote behavior; then perform controlled read-only scanner dry-runs against known Mainnet blocks.
7. Only after explicit approval, test live incoming-transfer verification with a controlled wallet. Keep outgoing transfers manual and human-approved.

## Storefront separation

The live manual customer flow on `main` remains untouched. This branch is not connected to the public storefront and does not replace the current manual transaction process.
