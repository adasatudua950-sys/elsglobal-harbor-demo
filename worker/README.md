# ElsGlobal MEC → USDT Worker

This Worker is isolated from the static PPOB website and its reports. Changes in
this directory do not modify `app.js`, PPOB product flows, or Google Sheets.

## Current implementation state

- ME Mainnet `umec` amounts are handled as 8-decimal MEC base units (100,000,000 `umec` per MEC). This precision must remain aligned with the Google Sheets monitoring script and verified Mainnet transaction data.

- `GET /health` is a public liveness-only endpoint and returns `{ "status": "ok" }` without D1 or outbound network access.
- `GET /v1/admin/diagnostics` performs detailed read-only checks of D1, ME Hub Mainnet, and (when configured) the pinned BSC token and treasury balance. It requires the dedicated `HEALTH_DIAGNOSTICS_TOKEN` Worker secret.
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
- **No BSC signer or signing secret is configured.** The payout operation is
  manual through MetaMask. The authenticated confirmation endpoint accepts only
  an already-broadcast transaction hash, independently verifies the BSC receipt,
  treasury sender, pinned token contract, exact recipient and amount, chain ID,
  canonical block, and minimum confirmations, then records the result. It never
  signs or broadcasts a transaction. Order creation and MEC verification never
  initiate a USDT transfer.

## Order creation API

The endpoint is intended for a trusted ElsGlobal backend only. Do not put
`ORDER_CREATE_TOKEN` in browser JavaScript, HTML, a public repository, or an
Olshop client-side page. Configure it as a Cloudflare Worker secret. The secret
must be at least 32 characters.

Example request body (all amount values are integer base-unit strings; ME MEC uses 8 decimals and BEP-20 USDT uses 18 decimals):

```json
{
  "idempotencyKey": "checkout-session-unique-0001",
  "requestedMecBaseUnits": "100000000",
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

## Browser checkout gateway (not yet production-ready)

The browser-facing routes are deliberately separate from the private order API:

- `POST /v1/public/orders` creates a quote after an exact allowlisted Origin check and Cloudflare Turnstile verification with action `create_order`.
- `POST /v1/public/orders/{orderId}/verify-mec` checks Turnstile with action `verify_mec`, then forwards the request to the private verification route.
- The gateway removes `turnstileToken` before forwarding and adds the corresponding server-side `ORDER_CREATE_TOKEN` or `ORDER_VERIFY_TOKEN`. Never place either private token in browser code.
- Browser requests must include the matching Turnstile token in `turnstileToken`. The Turnstile widget/site key must be configured for the exact storefront hostname and use the matching action name.
- Configure `TURNSTILE_SECRET_KEY`, `ORDER_CREATE_TOKEN`, and `ORDER_VERIFY_TOKEN` as Cloudflare Worker secrets, not in `[vars]`, HTML, JavaScript, or Git. The gateway fails closed with HTTP 503 until these secrets are present.
- The MEC-USDT checkout origin has been confirmed by the operator as `https://elsglobal.my.id` (separate from the PPOB storefront `https://elsglobal.asia`). The dedicated staging config and existing Worker/Preview allowlists use only this exact origin. Do not add the PPOB domain or broad wildcards to the MEC-USDT gateway.
- The public gateway does not enable live MEC verification by itself. Keep `LIVE_VERIFICATION_ENABLED` unset or false until the live verification integration has been reviewed and approved.

No browser checkout or live payment should be treated as operational until the exact storefront origin, Turnstile widget, Worker secrets, and deployed Worker version have all been configured and tested in staging.

The current browser bridge creates a quote-only order but does not collect or submit an order-specific ME TxHash. It intentionally does not display or copy the real ME Mainnet deposit address, and it does not enable transfer verification. Do not send MEC or USDT from this staging page. The order-specific verification UI remains incomplete; the checkout origin is confirmed, but the Turnstile widget hostname and staging verification path still require validation; keep `LIVE_VERIFICATION_ENABLED=false` meanwhile.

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

The previous Production D1 database ID could not be located, so a new
Production database `elsglobal-mec-usdt-db` was created and bound in
`wrangler.toml`. A separate staging database
`elsglobal-mec-usdt-staging-db` was also recreated for Preview. Both databases
are new resources; do not assume the previous database contents or order
records were restored. The migration files 0001–0012 are the schema source of
truth. All 12 migrations were successfully applied to the recreated staging D1
(`elsglobal-mec-usdt-staging-db`) by the guarded GitHub Actions workflow; the
workflow checked the remote migration history and confirmed the staging-only
configuration. Production D1 (`elsglobal-mec-usdt-db`) has not had these
migrations applied and remains untouched. Migration 0012 explicitly marks the
placeholder height used for any legacy receipt backfill as unknown; it must not
be presented as a verified chain height. Before any Production migration, the
staging schema and application behavior must be validated and the exact
Production migration plan must be reviewed and explicitly approved.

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
6. Before enabling manual payouts, verify the MetaMask operator is using the
   pinned treasury account and BNB Smart Chain mainnet (chain ID 56). Confirm
   the order amount and recipient on the wallet screen before sending. After
   broadcasting, submit only the TxHash to the authenticated confirmation
   endpoint; do not mark an order complete from a screenshot or explorer link.
7. Test with a controlled small transfer to an ElsGlobal-controlled wallet,
   then verify the exact Binance-Peg contract, recipient, amount, and receipt
   confirmations. Keep manual human approval in the payout loop.

## Deployment and tests

The Cloudflare Workers Builds configuration currently observed in Build History is
**not safe to use for this MEC-USDT Worker**: it runs
`npx wrangler deploy --config worker/wrangler.testnet.example.toml`, whose
configuration names the unrelated `elsglobal-bsc-testnet-payout` Worker. The
connected Cloudflare service expects `elsglobal-harbor-demo` and Wrangler
warns that it will override the configured Worker name. That can direct the
wrong Testnet example code at the connected service. The same build also fails
to resolve `ethers` from the Testnet example source; this is separate from the
MEC-USDT staging Worker, whose `worker/package.json` has no runtime dependency
on `ethers`.

**Do not rerun or repair that build by changing the Worker name.** Do not use
the Testnet example config to deploy MEC-USDT code, and do not point the
MEC-USDT staging config at `elsglobal-harbor-demo`. First create/confirm a
dedicated Cloudflare service named `elsglobal-mec-usdt-staging`, then configure
its build root and deploy command to use `worker/wrangler.staging.toml` only.
The dedicated staging workflow in `.github/workflows/deploy-mec-usdt-staging.yml`
remains manual-dispatch-only, validates the staging D1 ID, performs a dry run,
and applies no migrations. A successful GitHub Actions test run does not prove
deployment. After an explicitly approved staging deployment, check the
read-only `/health` endpoint. Never treat the unrelated Testnet example build
as evidence of MEC-USDT deployment.

The isolated Node.js test suite covers order arithmetic, server-priced order
creation, idempotent replay retaining the first locked quote, ME Mainnet
verification, D1 state/evidence rules, BSC token inspection, and payout receipt
verification. Tests use mocks and do not prove live chain behavior, production
secrets, wallet signing, or real token transfers.

## Scope protection

All changes remain confined to `worker/`. Existing storefront, PPOB logic, and
report layouts are not modified.


## Private diagnostics access

The public `/health` route is intentionally limited to a static liveness response.
Detailed readiness checks are available only at `GET /v1/admin/diagnostics`,
protected by the dedicated `HEALTH_DIAGNOSTICS_TOKEN` Worker secret (minimum
32 characters). Do not put this token in HTML, browser JavaScript, storefront
configuration, or Git. The diagnostics route does not grant permissive CORS and
checks authorization before D1 or outbound network access. Query flags such as
`probe_outbound` and `probe_me_tx` are honored only after successful
authentication. Configure the secret only in the Cloudflare Worker secret
store; never paste its value into chat or commit it.
