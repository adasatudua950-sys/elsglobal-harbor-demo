# ElsGlobal MEC → USDT Worker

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
- **No BSC signer, signing secret, or payout route is configured.**
  `payout_enabled` remains false. No token transfer is initiated by order
  creation or MEC verification.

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
integer arithmetic. **Migration 0009 is not yet applied to the remote D1 database.**
The Worker deliberately fails closed for order creation until the exact 0009
trigger is present; do not enable execution or deploy a production workflow on
the assumption that the remote database is ready. These
include the manual price schedule, immutable payout recipient and expected ME
sender, strict order state transitions, immutable incoming/outgoing chain
evidence, and canonical integer base-unit amount checks. The D1 unique
constraints protect the idempotency key and incoming/outgoing transaction
hashes. Manual SQL application does not itself establish Wrangler migration
history; do not rerun these migrations blindly through Wrangler.

## Remaining production blockers

1. Take and verify a fresh remote D1 backup, then review and explicitly approve
   migration 0009 before applying it manually in D1 Console. It has not been
   applied to remote D1; do not apply it through Wrangler without reconciling
   the manually maintained migration history.
2. Deploy the latest branch only after the database migration is reviewed and
   applied, then confirm the live `/health` response reflects the latest code
   and D1 schema.
3. Configure `ORDER_CREATE_TOKEN` and `ORDER_VERIFY_TOKEN` as Cloudflare
   Worker secrets only when the trusted backend is ready. Keep
   `LIVE_VERIFICATION_ENABLED` unset or false until live MEC verification has
   been separately reviewed and explicitly approved. Never share secret values
   in chat or commit them to GitHub.
4. Test the quote-only endpoint through a trusted backend, including idempotent
   retries, duplicate keys, invalid addresses, and price roll-forward.
5. Confirm live ME Hub transaction response compatibility against a known
   successful Mainnet MEC transfer before accepting real deposits.
6. After migration 0009 is applied and verified, test real ME Mainnet partial
   payments, cumulative exact payment, duplicate TxHash rejection, concurrent
   verification, and overpayment review. Underpayment and overpayment remain
   non-payout states.
7. Implement a secure BSC signer, balance/gas checks, limits, duplicate-send
   protection, and independent receipt confirmation. Verify the derived signer
   address equals the treasury. Keep signing material only in Cloudflare
   secrets; never request or share a seed phrase.
8. Test a small transfer to an ElsGlobal-controlled wallet and verify the exact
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
