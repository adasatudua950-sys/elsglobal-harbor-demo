# ElsGlobal MEC → USDT Worker

This directory is isolated from the static PPOB website. It does not modify
`app.js`, PPOB product flows, or the Google Sheets report format.

## Treasury configuration

The permanent USDT payout treasury on BNB Smart Chain (BEP-20) is:

`0x29A6463B7B5c2865568714Efa0aB394CcE49c3F4`

Network: BNB Smart Chain mainnet, chain ID `56`.

This is the public treasury address that will send USDT to customers. The
wallet must hold sufficient BSC USDT and BNB for gas. The public address alone
cannot sign transactions.

## Current state

This is **not production-ready yet**:
- `GET /health` reports the permanent treasury address and BSC chain ID.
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
4. Implement a BSC USDT payout adapter using the treasury above, chain ID 56,
   verified USDT contract, balance/gas checks, payout limits, and duplicate-send
   protection.
5. Verify that the configured signing key derives exactly the treasury address
   above. Store the key only as a Cloudflare Worker secret; never put it in
   GitHub, browser JavaScript, reports, or chat. Never request a seed phrase.
6. Record the BSC payout TxID separately from the incoming MEC TxID, and only
   mark an order complete after the BSC receipt confirms success.
7. Test with a tightly limited test order and review the exact order/report
   mapping before connecting the website.

## Scope protection

All work in this branch is confined to the new `worker/` directory. The
existing website, PPOB logic, and report layout remain untouched.
