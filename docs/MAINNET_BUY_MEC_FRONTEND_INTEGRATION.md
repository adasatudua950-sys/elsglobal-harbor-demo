# Mainnet Buy MEC storefront integration

## Scope and safety

This work is isolated on `feature/mainnet-buy-mec-checkout-ui`, based on the read-only order-status branch `feature/onchain-public-order-status-lookup`.

- Frontend scope is the existing Buy MEC direction in the stablecoin exchange UI.
- Sell MEC, PPOB, saved wallet addresses, and existing Testnet flows must remain unchanged.
- The new checkout must remain disabled by default until staging configuration and browser-side Turnstile are ready.
- No secret, bearer token, signer key, or private key may be placed in browser code.
- No production deployment, feature-flag activation, scanner initialization, or real transfer is part of this work.

## Existing backend contract

The Worker exposes these public routes:

- `POST /v1/public/buy-orders` — create and lock a quote.
- `GET /v1/public/buy-orders/{BUY-MEC-UUID}/status` — read order status. The actual ID format is `BUY-MEC-{UUID}`.
- `POST /v1/public/buy-orders/{BUY-MEC-UUID}/verify-bsc` — verify a submitted BSC payment.

Order creation accepts exactly:

- `idempotencyKey`
- `requestedMecBaseUnits` (positive decimal string; MEC uses 8 decimals)
- `stablecoinSymbol` (`USDT` or `USDC`)
- `expectedBscSenderAddress`
- `expectedMeRecipientAddress`
- `turnstileToken`

The public gateway validates the configured storefront origin, rate-limits requests, verifies Turnstile with action `create_buy_order`, strips the Turnstile token, and forwards to the private Worker route using the server-side `ORDER_CREATE_TOKEN`. The browser must never send that private token.

### Authoritative create response

The browser must render the returned quote, not calculate or substitute its own payment amount:

```json
{
  "created": true,
  "idempotentReplay": false,
  "side": "BUY_MEC",
  "paymentNetwork": "BSC BEP-20",
  "paymentChainId": 56,
  "paymentToken": "USDT",
  "paymentTokenContract": "0x...",
  "paymentDecimals": 18,
  "paymentAddress": "0x...",
  "expectedStablecoinBaseUnits": "…",
  "requestedMecBaseUnits": "…",
  "mecDecimals": 8,
  "lockedRate": "…",
  "receiveNetwork": "ME Network Mainnet",
  "receiveAddress": "me1…",
  "status": "…",
  "orderId": "BUY-MEC-{UUID}",
  "payoutEnabled": false
}
```

The response values above describe the field names and types; ellipses are illustrative, not literal values. Stablecoin base units use 18 decimals for the configured BSC tokens. Format base-unit integers as decimal strings without floating-point arithmetic.

### Verification and status

BSC verification requires a fresh Turnstile token with action `verify_buy_bsc` and accepts `txHash` plus `turnstileToken`. The public gateway removes the token before forwarding the request.

The read-only status response contains:

- `orderId`
- `status`
- `txHash` (nullable)
- `confirmations` (nullable)
- `verifiedAt` (nullable)

Status lookup uses the server-side `ORDER_VERIFY_TOKEN`; no browser bearer token is needed. Polling must be rate-conscious and stop when the order reaches a terminal state.

## Required storefront sequence

1. Customer selects Buy MEC, stablecoin, MEC amount, BSC sender address, and ME recipient address.
2. Browser requests a fresh Turnstile token for action `create_buy_order`.
3. Browser posts the exact public create-order payload. It must not calculate or submit the authoritative quote, payment amount, payment treasury, or order ID.
4. UI displays only the Worker response: order ID, locked rate, exact stablecoin amount, token contract/network, payment address, ME recipient, and status. Payment instructions must identify BSC chain ID 56.
5. After customer submits the BSC transaction hash, browser requests a fresh Turnstile token for `verify_buy_bsc` and posts `txHash` plus `turnstileToken` to the public verify route.
6. UI polls the public status route and reports that MEC delivery is manual. No automatic payout is implied.

## Current blockers before enabling checkout

- Staging diagnostics previously reported `ORDER_CREATE_TOKEN`, `ORDER_VERIFY_TOKEN`, and `TURNSTILE_SECRET_KEY` absent. These are server-side staging secrets and must be configured separately by the operator.
- The Cloudflare Turnstile staging widget is confirmed: `ElsGlobal MEC USDT Staging`. Its public site key is `0x4AAAAAAGtkDxNF1HBFJaHc` and is embedded only in the staging checkout module. The corresponding secret must remain in Worker secrets.
- The current staging feature flags `BUY_MEC_ENABLED` and `LIVE_VERIFICATION_ENABLED` must remain false until the operator explicitly approves a controlled staging test.
- The public API endpoint must be the staging Worker URL only.

## Acceptance tests (no real payment)

- Feature gate off: Buy MEC checkout remains visibly locked and makes no staging API request; Sell MEC, PPOB, and Testnet flows remain unchanged.
- Invalid amount/address/symbol: rejected client-side without creating an order.
- Missing or invalid Turnstile token: Worker rejects request; no order is created.
- Valid mocked create response: UI renders the exact Worker quote and payment instructions without client-side repricing.
- Duplicate idempotency key: UI recovers the existing order rather than creating a duplicate.
- Verify request with malformed hash: rejected; valid mock response displays verification state.
- Status polling: read-only and uses the public status route.
- Sell MEC, PPOB, and Testnet regression tests remain unchanged.

## Explicit exclusions

Do not enable production or staging feature flags, configure or rotate secrets, run D1 migrations, initialize scanner cursors, broadcast transactions, or confirm MEC payouts as part of this frontend patch.


## Frontend implementation status

- `buy-mec-checkout.js` is loaded after the existing `app.js` and isolates the new Buy MEC path from the legacy Sell MEC path.
- The module points only to `https://elsglobal-mec-usdt-mainnet-staging.ekaslhantue.workers.dev` and uses the confirmed staging Site Key above.
- `BUY_MEC_CHECKOUT_ENABLED` is hard-coded to `false` for this review patch. No public Buy MEC order can be created from the storefront until a separately reviewed change enables it.
- The module does not contain `ORDER_CREATE_TOKEN`, `ORDER_VERIFY_TOKEN`, a Turnstile secret, signer material, or any transaction-broadcast capability.
- The checkout expects a Worker-authoritative quote, then a separate BSC transaction-hash verification. MEC delivery remains manual.
