# ElsGlobal MEC → USDT Worker

> **Current Testnet deployment:** the customer-facing ME → BSC Testnet flow now uses one Worker. Follow [TESTNET-ONE-WORKER-ARCHITECTURE.md](./TESTNET-ONE-WORKER-ARCHITECTURE.md) and deploy only with `wrangler.me-testnet.toml`. The older standalone BSC Worker notes below are historical/rollback reference; they are not the customer deployment path.


This Worker is isolated from the static PPOB website and its reports. Changes in
this directory do not modify `app.js`, PPOB product flows, or Google Sheets.

## Current implementation state

- `GET /health` performs read-only checks of D1, the official ME Hub Mainnet
  node identity, and (when configured) the pinned BSC token and treasury balance.
- `GET /v1/price` returns the current ElsGlobal manual MEC/USDT reference price.
  The price schedule advances by US$0.01 at 00:00 UTC and is stored in D1.
- `POST /v1/orders` now creates a **quote-only order** behind the
  `ORDER_CREATE_TOKEN` Worker secret. It reads the rate from D1 on the server;
  clients cannot submit a rate, payout amount, order ID, or deposit address.
  The Worker calculates the 4% service fee from the requested MEC amount;
  clients cannot submit or override the fee.
- The Worker calculates the ElsGlobal service fee as 4% of requested MEC using
  integer base units (rounding up any fractional base unit). The quote records
  the requested MEC amount, calculated fee, exact total MEC deposit requirement,
  locked rate, exact USDT base-unit payout amount, seller's registered ME sender
  address, and BEP-20 payout recipient.
- Verified ME Mainnet transfers are recorded in a separate unique-TxHash ledger.
  Multiple transfers for one order are accumulated with BigInt arithmetic and
  the database trigger enforces exact signed-64-bit cumulative addition (migration
  0009);
  underpayment remains open for another transfer, exact cumulative payment
  becomes TERVERIFIKASI, and overpayment is held for manual review.
- Repeated requests with the same idempotency key and same seller intent return
  the first persisted quote, including its original locked rate, even if the
  daily reference price has since changed. Reusing the key with different
  seller intent returns HTTP 409.
- `POST /v1/orders/{orderId}/verify-mec` requires both the explicit
  `LIVE_VERIFICATION_ENABLED=true` Worker variable and the
  `ORDER_VERIFY_TOKEN` Worker secret. A bearer token alone cannot activate
  chain verification. It verifies each supplied transaction hash against ME
  Hub Mainnet and records it once in the incoming-transfer ledger. The ledger
  accumulates all verified transfers; it does not send USDT. Keep the feature
  flag unset or false until live verification has been separately approved.
- **No Mainnet BSC signer, signing secret, or Mainnet payout route is configured.**
  `payout_enabled` remains false. No token transfer is initiated by order
  creation or MEC verification. The separate BSC Testnet payout Worker under
  `src/testnet/index.js` is an isolated test-only component: it uses chain ID
  97, a dedicated Testnet D1 binding and Testnet-only secrets, and is not part
  of this Mainnet MEC order flow. Its code is not operational until separately
  deployed and configured; no Mainnet payout is enabled by it.

## Isolated BSC Testnet payout Worker

The optional Testnet payout proof is configured separately in
`wrangler.testnet.toml` and uses the dedicated `testnet-migrations` directory.
It must never be merged into the Mainnet payout path or supplied with Mainnet
credentials.

- Chain: BNB Smart Chain Testnet (chain ID 97).
- Token: pinned Testnet USDT contract in the Testnet Worker config.
- Maximum single payout: 100 Testnet USDT.
- Authentication: separate `TESTNET_ADMIN_TOKEN` secret.
- Signing: separate `TESTNET_PAYOUT_PRIVATE_KEY` secret, only after explicit
  security approval; never use a Mainnet key.
- The Testnet D1 schema begins with migration 0001. Migration 0002 adds
  `REVIEW` to the single-unresolved-payout lock. Before using the Worker, inspect all unresolved Testnet rows: a REVIEW row
  may coexist with a legacy active row because migration 0001 excluded REVIEW.
  Reconcile any conflict before migration 0002; it intentionally fails before
  replacing the original index if the new invariant would be violated.
- Apply and verify migration 0002 on the dedicated Testnet D1 **before deploying
  or enabling the Testnet Worker**. The code-level REVIEW check is an additional
  guard, not a substitute for the database unique index under concurrent requests.
- A payout in `REVIEW` blocks every new payout until its on-chain outcome is
  independently reconciled. Follow `TESTNET-REVIEW-RUNBOOK.md`; do not clear
  REVIEW or release the lock merely to resume testing.
- **Status checks are read-only:** `GET /admin/testnet/payout/{requestId}`
  inspects chain evidence but never broadcasts or writes payout state. To
  persist a verified `CONFIRMED`, `FAILED`, or `REVIEW` transition, use the
  separate authenticated `POST /admin/testnet/payout/{requestId}/reconcile`.
  If an already-signed transaction genuinely needs recovery, the separate
  authenticated `POST /admin/testnet/payout/{requestId}/rebroadcast` endpoint
  may resubmit only the exact persisted signed bytes after validating their
  signer, chain, token, recipient, amount, and hash. It does not sign a new
  transaction. Treat nonce-consumed or already-known responses as requiring
  reconciliation; do not create a replacement payout automatically.
- Confirmation requires the receipt, mined transaction calldata, canonical
  block, required confirmations, and an exact ERC-20 `Transfer` event. The
  event must match the configured token, dedicated signer, recipient, amount,
  transaction hash, receipt block hash, and block number; removed or
  contradictory event metadata cannot confirm a payout. Malformed transaction/
  block hashes and invalid block heights are treated as unavailable proof.
  Missing event metadata remains pending (HTTP 202), not successful.
- Follow `TESTNET-DEPLOY-CHECKLIST.md` for read-only D1 preflight, migration
  verification, and deployment stop conditions.
- GitHub Actions tests and the read-only RPC check do not deploy the Worker or
  prove that a payout has been broadcast or confirmed. Deployment, D1
  migration, secrets, and any transaction require separate explicit approval.

## Isolated ME Hub Testnet order gateway

The separate `wrangler.me-testnet.toml` Worker accepts admin-created ME Hub
Testnet orders and verifies exact bank-send evidence. It has no BSC signer or
broadcast capability. Its HMAC-authenticated handoff reaches only the BSC
Testnet intent inbox, which stores a `QUEUED` review record and does not create
an executable payout.

- ME chain: `mechain_400-1`; denomination: `umec`; minimum verification depth:
  three blocks.
- The registered sender, deposit address, exact MEC base units, payout
  recipient, and locked USDT base units are bound to the immutable order row.
- A sender lock remains active through `AWAITING_MEC`, `MEC_VERIFIED`,
  `PAYOUT_QUEUED`, and `REVIEW`. A queued intent is not a completed payout.
- Migration `0004_keep_queued_me_orders_active.sql` was applied remotely
  to the dedicated `elsglobal-bsc-testnet-payout-db` on 2026-12-14 and
  verified with Wrangler: no migrations remain pending, the old sender index
  is absent, and `idx_one_active_me_testnet_order_per_sender_v2` exists.
  The new unique index covers `AWAITING_MEC`, `MEC_VERIFIED`,
  `PAYOUT_QUEUED`, and `REVIEW`. Before applying it, the read-only preflight
  returned no duplicate active senders and no active orders. The preflight SQL
  remains at `docs/testnet/0004_queued_sender_preflight.sql`; it performs
  SELECTs only and is not a migration.
- The BSC Testnet payout executor has a fail-closed feature gate:
  `TESTNET_PAYOUT_ENABLED = "false"` in the dedicated Worker config and
  example config. Both new payout creation and explicit rebroadcast return
  HTTP 403 unless this variable is deliberately changed to `"true"`.
  Keep it false until a separate security review and explicit activation
  approval. Read-only status and reconciliation are separate routes.

Both dedicated Testnet Workers are deployed and the gateway's intent URL and matching HMAC secret are configured. The BSC inbox only authenticates and queues intents; it does not sign or broadcast. `TESTNET_PAYOUT_ENABLED=false`, no signer key is configured, and no real ME deposit or BSC payout has been tested. On 2026-12-14, an unauthenticated inbox POST returned HTTP 401 and the dedicated D1 query returned zero rows in the ME Testnet orders, payout intents, and service nonce tables. A valid signed handoff has not yet been exercised.

## Order creation API

The endpoint is intended for a trusted ElsGlobal backend only. Do not put
`ORDER_CREATE_TOKEN` in browser JavaScript, HTML, a public repository, or an
Olshop client-side page. Configure it as a Cloudflare Worker secret. The secret
must be at least 32 characters.

Example request body (all amount values are integer base-unit strings):

```json
{
  "idempotencyKey": "checkout-session-unique-0001",
  "requestedMecBaseUnits": "1000000",
  "payoutRecipientAddress": "0x1111111111111111111111111111111111111111",
  "expectedMeSenderAddress": "me1..."
}
```

The 4% fee is calculated by the Worker; clients cannot supply or override the
fee or the price. The fee is added to the requested MEC amount, while the USDT
payout remains calculated from requested MEC only.

Successful response includes the generated order ID, locked rate, exact
required MEC amount, exact USDT amount in 18-decimal base units, and the
official ME Mainnet deposit address. A successful response is an order quote,
not confirmation that MEC has been received or that USDT will be paid.

## Networks and wallet details

- ME Mainnet REST: `https://hub-api.me-network.me`
- ME Mainnet RPC: `https://hub-rpc.me-network.me`
- ME receiving address:
  `me1nrnq23purh95la5yfs9ghm5d9yxc0u5qzul4hc`
- BNB Smart Chain: chain ID `56`
- Payout treasury:
  `0x29A6463B7B5c2865568714Efa0aB394CcE49C3F4`
- Pinned BEP-20 token contract:
  `0x55d398326f99059fF775485246999027B3197955`, 18 decimals.

The selected token is Binance-Peg BSC-USD, commonly labelled USDT on BNB Smart
Chain. It is **not native Tether-issued USD₮**. User-facing instructions must
identify it as `USDT (BEP-20, Binance-Peg)`; recipient wallets and exchanges
must support this exact contract. A read-only symbol/decimals check is not proof
of issuer redemption.

## D1 ledger and migrations

The dedicated Cloudflare D1 database is `elsglobal-mec-usdt-db`, bound as
`DB`. It is separate from PPOB databases.

The base order table and migrations 0002–0008 have been applied manually in
Cloudflare D1 Console and verified by inspecting the schema/triggers. Migration
0008 added the cumulative incoming-transfer ledger and its state/evidence guards.
Migration 0009 tightens the insert guard so each cumulative total must equal the
previous total plus the exact transfer amount, using bounded signed-64-bit
integer arithmetic. **Migration 0009 has now been applied manually to the remote
D1 database and verified by inspecting the exact trigger SQL in
`sqlite_master`.** A read-only audit also confirmed both existing orders remain
in `MENUNGGU_PEMBAYARAN`, with zero cumulative receipts, version 0, and no
incoming-transfer ledger rows. Do not rerun migration 0009. Manual SQL
application does not itself establish Wrangler migration history; do not run
Wrangler migrations blindly without reconciling that manually maintained
history. These safeguards include the manual price schedule, immutable payout
recipient and expected ME sender, strict order state transitions, immutable
incoming/outgoing chain evidence, and canonical integer base-unit amount
checks. The D1 unique constraints protect the idempotency key and
incoming/outgoing transaction hashes.

## Remaining production blockers

1. Confirm the latest `feature/mec-usdt-worker` commit has a successful
   Cloudflare Workers Builds deployment, then inspect the deployed read-only
   `/health` response. GitHub Actions success alone does not prove deployment.
2. Configure `ORDER_CREATE_TOKEN` and `ORDER_VERIFY_TOKEN` as Cloudflare
   Worker secrets only when the trusted backend is ready. Keep
   `LIVE_VERIFICATION_ENABLED` unset or false until live MEC verification has
   been separately reviewed and explicitly approved. Never share secret values
   in chat or commit them to GitHub.
3. Test the quote-only endpoint through a trusted backend, including idempotent
   retries, duplicate keys, invalid addresses, and price roll-forward.
4. Confirm live ME Hub transaction response compatibility against a known
   successful Mainnet MEC transfer before accepting real deposits.
5. Test ME Mainnet partial payments, cumulative exact payment, duplicate TxHash
   rejection, concurrent verification, and overpayment review. Underpayment
   and overpayment remain non-payout states. Begin with controlled test cases
   and keep payout disabled.
6. Implement a secure BSC signer, balance/gas checks, limits, duplicate-send
   protection, and independent receipt confirmation. Verify the derived signer
   address equals the treasury. Keep signing material only in Cloudflare
   secrets; never request or share a seed phrase.
7. Test a small transfer to an ElsGlobal-controlled wallet and verify the exact
   Binance-Peg contract before considering production payouts.

## Deployment and tests

Cloudflare Workers Builds watches branch `feature/mec-usdt-worker` with root
directory `worker` and deploy command `npx wrangler deploy`. A successful
GitHub Actions run does not prove Cloudflare deployment. Confirm the Cloudflare
build and then run the deployed read-only `/health` endpoint.

The isolated Node.js test suite covers order arithmetic, server-priced order
creation, idempotent replay retaining the first locked quote, ME Mainnet
verification, D1 state/evidence rules, BSC token inspection, and payout receipt
verification. Tests use mocks and do not prove live chain behavior, production
secrets, wallet signing, or real token transfers.

## Scope protection

All changes remain confined to `worker/`. Existing storefront, PPOB logic, and
report layouts are not modified.


## Deployment status correction — 2026-12-14

This note supersedes earlier statements in this README that the dedicated BSC Testnet Worker is not deployed or that the ME-to-BSC intent handoff is not configured. Both dedicated Testnet Workers are deployed; the gateway's intent URL and matching HMAC secret are configured on the two Workers. The isolated D1 migrations 0003 and 0004 are applied. The BSC inbox remains queue-only: `TESTNET_PAYOUT_ENABLED=false`, no signer key is configured, and no signing/broadcast or real transfer has occurred. Unauthenticated inbox rejection and a fresh post-deployment D1 row-count check remain outstanding. This does not enable Mainnet or authorize a real deposit/payout.
