# ElsGlobal MEC → USDT Worker

This directory is isolated from the static PPOB website. It does not modify
`app.js`, PPOB product flows, or the Google Sheets report format.

## Treasury configuration

The permanent payout wallet on BNB Smart Chain (BEP-20) is
`0x29A6463B7B5c2865568714Efa0aB394CcE49c3F4`, chain ID `56`.
The public address alone cannot sign transactions.

## Current state

This is **not production-ready**:
- `GET /health` performs a read-only check for the D1 binding and order table.
- `POST /v1/orders` intentionally returns HTTP 503.
- Dedicated D1 binding is configured in `wrangler.toml`.
- The base `mec_usdt_orders` table was created in the dedicated Cloudflare D1 database.
- The two validation triggers were manually applied in Cloudflare D1 Console and verified in `sqlite_master`: `mec_usdt_orders_validate_insert` and `mec_usdt_orders_validate_update`.
- The Cloudflare Wrangler migration-history table has not yet been checked; manual SQL execution does not itself prove Wrangler migration bookkeeping is complete.
- No signer, live MEC verifier, or token transfer is configured.
- It cannot accept a live order or send USDT.

## Dedicated D1 order ledger

A new, dedicated Cloudflare D1 database named `elsglobal-mec-usdt-db` is
bound as `DB`. It is separate from all PPOB databases.

The base ledger stores immutable quote fields, incoming MEC TxID/actual amount,
and outgoing BSC payout TxID/amount separately. Unique constraints protect the
idempotency key and both transaction hashes. The manually verified triggers
validate allowed statuses and integer base-unit amounts, and reject changes to
the locked quote snapshot.

`src/order-store.js` provides tested D1 persistence primitives:
- create-once immutable order snapshots and idempotency conflict detection;
- one-time recording of incoming MEC transfers;
- one-time recording of BSC payout submission;
- completion only after a successful BSC receipt is confirmed.

These primitives are not wired to public order-creation routes. The Worker
health endpoint only checks whether the bound D1 database contains the table.

## Critical blockers before real orders

1. Confirm the official Meta Earth mainnet HTTPS REST endpoint and verify its
   live network response before authorizing deposits. The official SDK
   documents the standard Cosmos transaction query path
   `/cosmos/tx/v1beta1/txs/{hash}`, but the currently published developer
   documentation identifies the mainnet chain ID (`me-chain`) and explorer
   without publishing a confirmed mainnet REST HTTPS host. A previously found
   legacy source-code address, `http://118.175.0.247:11317`, is plain HTTP and
   is deliberately rejected by the Worker; it is not approved for production.
2. Add a trusted server-side quote source; the browser must never choose or
   overwrite the locked rate or payout amount.
3. Independently verify the exact BEP-20 stablecoin contract in the treasury
   and accepted by intended recipients. A token symbol is not issuer proof.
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
The official network upgrade announcement dated 2026-11-25 says V2.0.18
completed and RPC/REST APIs were optimized. This does not, by itself, publish
or validate a new Mainnet REST host. The Worker therefore continues to fail
closed until an official HTTPS endpoint is confirmed.

## Test status

The Node.js built-in test suite covers pure order rules, mocked ME verification,
read-only BSC token inspection, D1 idempotency, separate incoming/outgoing
transaction records, and the successful-receipt gate. These tests do not prove
live mainnet connectivity, real D1 deployment, wallet signing, or token
transfers. No deployment or live payout is enabled.
