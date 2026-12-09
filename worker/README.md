# ElsGlobal MEC → USDT Worker

This directory is isolated from the static PPOB website. It does not modify
`app.js`, PPOB product flows, or the Google Sheets report format.

## Treasury configuration

The permanent payout wallet on BNB Smart Chain (BEP-20) is
`0x29A6463B7B5c2865568714Efa0aB394CcE49C3F4`, chain ID `56`.
The public address alone cannot sign transactions.

## Current state

This is **not production-ready**:
- `GET /health` performs read-only checks for the D1 binding, official ME Hub Mainnet REST node identity, and (when `BSC_RPC_URL` is configured) the pinned BSC payout token and treasury balance.
- BSC health inspection is strictly read-only. It verifies chain ID 56, contract bytecode, exact expected symbol `USDT`, exact expected decimals `18`, and reads the configured treasury's token balance. The exact contract address is pinned in Worker code. A symbol/decimals match alone is not proof of issuer or redemption.
- `BSC_RPC_URL` is configured to BNB Chain's documented public BSC Mainnet JSON-RPC endpoint `https://bsc-dataseed.bnbchain.org` for read-only `eth_chainId`, `eth_getCode`, and `eth_call` checks. BNB Chain documents a 10,000 requests / 5-minute limit for public endpoints and notes `eth_getLogs` is disabled there; this Worker does not use `eth_getLogs`. A dedicated provider may be preferable for production reliability.
- `POST /v1/orders` intentionally returns HTTP 503.
- Dedicated D1 binding is configured in `wrangler.toml`.
- The base `mec_usdt_orders` table was created in the dedicated Cloudflare D1 database.
- The two validation triggers were manually applied in Cloudflare D1 Console and verified in `sqlite_master`: `mec_usdt_orders_validate_insert` and `mec_usdt_orders_validate_update`.
- The Cloudflare Wrangler migration-history table has not yet been checked; manual SQL execution does not itself prove Wrangler migration bookkeeping is complete.
- The official Meta Earth Developer Support team supplied HTTPS Mainnet endpoints: ME Hub REST `https://hub-api.me-network.me` and RPC `https://hub-rpc.me-network.me`. Both are configured as non-secret Worker vars in `wrangler.toml`. The transaction-hash verifier uses the REST API; RPC is available for a future block-subscription scanner.
- `src/me-verifier.js` validates the REST endpoint over HTTPS, checks node network ID `me-chain`, queries `/cosmos/tx/v1beta1/txs/{hash}`, requires successful inclusion and a valid block height, validates ME Hub Bech32 sender/recipient addresses including checksum validation, and verifies a single matching `MsgSend` of `umec` to the configured receiving address **from the exact ME sender address registered on that order**. This sender binding prevents a seller from claiming another wallet’s deposit TxHash. Per Meta Earth Developer Support, a successful transaction included in a block is final; the verifier therefore does not impose extra confirmation blocks.
- Live endpoint connectivity and exact live response compatibility still need to be tested from the deployed Worker environment. The mocked tests verify request construction and validation behavior only.
- No signer or token transfer is configured.
- `src/bsc-receipt-verifier.js` adds a read-only receipt checker for an already broadcast payout: BSC chain ID, matching transaction hash, treasury transaction sender, exact treasury-to-recipient `Transfer` event, token contract, amount, successful receipt, and minimum confirmations. `confirmPayout` now invokes this verifier itself using the stored order hash, recipient, and amount; it does not trust a caller-supplied `verified` flag or receipt object. This is still not connected to a payout route.
- It cannot accept a live order or send USDT.

## Dedicated D1 order ledger

A new, dedicated Cloudflare D1 database named `elsglobal-mec-usdt-db` is
bound as `DB`. It is separate from all PPOB databases.

The base ledger stores immutable quote fields, the seller’s registered ME sender address and BEP-20 payout recipient, incoming MEC TxID/actual amount, and outgoing BSC payout TxID/amount separately. The order constructor and D1 persistence boundary independently recompute the exact quote from requested MEC base units, explicit fee, and the locked two-decimal USD rate; inconsistent or zero-value quote snapshots are rejected. Unique constraints protect the idempotency key and both transaction hashes. The manually verified triggers validate allowed statuses and integer base-unit amounts, and reject changes to the locked quote snapshot. Migrations 0003–0005 add the manual price schedule, immutable payout recipient, and immutable expected ME sender. Migration 0006 adds a strict order state machine, requires ME-chain evidence for exact/under/over-payment outcomes, requires BSC payout evidence before payout states, and makes incoming/outgoing chain evidence immutable. Migrations 0003–0005 were tested locally with SQLite; migration 0006's trigger logic was tested locally against a representative SQLite schema. None of migrations 0003–0006 has been applied to Cloudflare D1; inspect Wrangler migration history and the live schema first.

`src/order-store.js` provides tested D1 persistence primitives:
- create-once immutable order snapshots and idempotency conflict detection;
- one-time recording of incoming MEC transfers;
- one-time recording of BSC payout submission;
- completion only after `confirmPayout` independently queries BSC and verifies the stored TxHash, exact recipient, exact amount, treasury sender, token contract, successful receipt, and confirmation threshold.

These primitives are not wired to public order-creation routes. The Worker
health endpoint only checks whether the bound D1 database contains the table.

## Critical blockers before real orders

1. Test the support-provided HTTPS Mainnet endpoints from the deployed
   Worker environment. Confirm the live node ID, transaction JSON shape,
   native denom, and exact address/amount decoding against a known successful
   MEC transaction. The official JS SDK previously exposed legacy HTTP
   endpoints; do not use those when the support-provided HTTPS endpoints are
   available.
2. Add a trusted server-side quote source; the browser must never choose or
   overwrite the locked rate or payout amount.
3. The selected payout asset for the requested BEP-20 route is Binance-Peg BSC-USD, contract `0x55d398326f99059fF775485246999027B3197955`, 18 decimals. This is the Binance-Peg representation commonly labelled USDT on BNB Smart Chain, not native Tether-issued USD₮. Tether's official supported-protocol page lists XAU₮, but no USD₮ contract for BNB Smart Chain. This choice fits the existing BSC treasury and MetaMask BEP-20 workflow, but recipient wallets/exchanges must accept this exact contract. Clearly label it `USDT (BEP-20, Binance-Peg)` in user-facing instructions; never promise it is Tether-issued USD₮. Before payout, verify the live contract metadata and treasury balance, and test a small transfer to an ElsGlobal-controlled wallet.
4. Implement a secure BSC signer, balance/gas checks, payout limits, and
   duplicate-send protection. Verify its derived address equals the treasury.
   Store signing material only as a Cloudflare Worker secret, never GitHub,
   browser code, reports, or chat. Never request a seed phrase.
5. Confirm BSC receipts before marking orders complete, and integrate report
   fields only after end-to-end tests.

## Scope protection

All changes are confined to `worker/`; existing website, PPOB logic, and
report layout remain untouched.

## Bridge and SDK research

The official Meta Earth Bridge UI shows historical ME Network → BSC USDT
transactions, alongside BSC/TRON deposits into ME. This confirms an ME-to-BSC
USDT bridge direction has been used, but it is not a MEC-to-USDT conversion
API and does not document a public programmable withdrawal endpoint.
Meta Earth Developer Support has now directly supplied the HTTPS ME Hub
Mainnet endpoints: REST `https://hub-api.me-network.me` and RPC
`https://hub-rpc.me-network.me`. For transaction-hash checks, the REST API
uses the standard Cosmos path `/cosmos/tx/v1beta1/txs/{hash}`; the RPC endpoint
can support future block subscriptions to detect incoming transfers without
known hashes. Support states a successful transaction included in a block is
final, so no extra block confirmations are required. The legacy HTTP endpoints
found in the SDK are not used by this Worker.

## Test status

The Node.js built-in test suite covers pure order rules, checksum-valid order-bound ME sender verification, read-only BSC token inspection and payout-receipt verification, D1 idempotency, separate incoming/outgoing transaction records, and the successful-receipt gate. Latest GitHub Actions run `48421079194` completed successfully: **82 tests passed, 0 failed**. These are isolated/mock tests; they do not prove live mainnet connectivity, real D1 deployment, wallet signing, or token transfers. No live order creation or payout is enabled.


## Cloudflare build trigger

The isolated `feature/mec-usdt-worker` branch is configured for Cloudflare Workers Builds. A successful GitHub test run does not by itself prove that the latest Worker version has deployed. Confirm the Cloudflare build/deployment and run the live read-only `/health` check before treating the runtime as current.
