# ElsGlobal MEC → USDT Worker

This directory is isolated from the static PPOB website. It does not modify
`app.js`, PPOB product flows, or the Google Sheets report format.

## Current state

This is a **non-production scaffold**:
- `GET /health` reports that the service is scaffold-only.
- `POST /v1/orders` intentionally returns HTTP 503.
- No wallet private key, seed phrase, API credential, database, or token
  transfer is configured.
- It cannot claim an order is paid or send USDT.

## Required before enabling real orders

1. Implement authoritative ME Network transaction lookup and validate chain,
   recipient, sender, transaction success, asset, and actual MEC amount.
2. Persist immutable order snapshots and transaction hashes with uniqueness /
   idempotency protection. Never derive the quoted MEC amount from the actual
   transfer amount.
3. Route underpaid orders to `JUMLAH_KURANG`; do not pay them out.
4. Implement a BSC USDT payout adapter with an explicitly funded treasury,
   chain ID 56, verified USDT contract, balance/gas checks, payout limits,
   and duplicate-send protection.
5. Keep all signing credentials in Cloudflare Worker secrets, never GitHub or
   browser JavaScript.
6. Record the BSC payout TxID separately from the incoming MEC TxID, and only
   mark an order complete after the BSC receipt confirms success.
7. Test on a test environment and review the exact order/report mapping before
   connecting the website.

## Address handling

The BEP-20 address supplied for testing is treated only as a public address.
It is not assumed to be the treasury or authorized as a signing wallet.
A public address cannot authorize transfers; a private key must never be
requested in chat or committed to this repository.
