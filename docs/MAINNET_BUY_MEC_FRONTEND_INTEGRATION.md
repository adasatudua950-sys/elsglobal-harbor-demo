# Mainnet Buy MEC storefront integration

## Scope and safety

This work is isolated on `feature/mainnet-buy-mec-checkout-ui`, based on the read-only order-status branch `feature/onchain-public-order-status-lookup`.

- Frontend scope is the existing Buy MEC direction in the stablecoin exchange UI.
- Sell MEC, PPOB, saved wallet addresses, and existing Testnet flows must remain unchanged.
- The new checkout must remain disabled by default until staging configuration and browser-side Turnstile are ready.
- No secret, bearer token, signer key, or private key may be placed in browser code.
- No production deployment, feature-flag activation, scanner initialization, or real transfer is part of this work.

## Existing backend contract

The Worker already exposes these public routes:

- `POST /v1/public/buy-orders` — create and lock a quote.
- `GET /v1/public/buy-orders/{BUY-MEC-UUID}/status` — read order status.
- `POST /v1/public/buy-orders/{BUY-MEC-UUID}/verify-bsc` — verify a submitted BSC payment.

Order creation accepts exactly:

- `idempotencyKey`
- `requestedMecBaseUnits` (decimal string, 8 MEC decimals)
- `stablecoinSymbol` (`USDT` or `USDC`)
- `expectedBscSenderAddress`
- `expectedMeRecipientAddress`
- `turnstileToken`

The public gateway validates the configured storefront origin, rate-limits requests, verifies Turnstile with action `create_buy_order`, and forwards to the private Worker route using the server-side `ORDER_CREATE_TOKEN`. The browser must never send that private token.

BSC verification uses Turnstile action `verify_buy_bsc`. The public status route uses the server-side `ORDER_VERIFY_TOKEN`; no browser bearer token is needed for status lookup.

## Required storefront sequence

1. Customer selects Buy MEC, stablecoin, amount, BSC sender address, and ME recipient address.
2. Browser requests a fresh Turnstile token for action `create_buy_order`.
3. Browser posts the exact public create-order payload. It must not calculate or submit the authoritative quote, payment amount, payment treasury, or order ID.
4. UI displays only the Worker response: order ID, locked rate, exact stablecoin amount, token contract/network, payment address, ME recipient, and status. Payment instructions must identify BSC chain ID 56.
5. After customer submits the BSC transaction hash, browser requests a fresh Turnstile token for `verify_buy_bsc` and posts `txHash` plus `turnstileToken` to the public verify route.
6. UI polls the public status route and reports that MEC delivery is manual. No automatic payout is implied.

## Current blockers before enabling checkout

- The staging diagnostics previously reported `ORDER_CREATE_TOKEN`, `ORDER_VERIFY_TOKEN`, and `TURNSTILE_SECRET_KEY` absent. These are server-side staging secrets and must be configured separately by the operator.
- A Cloudflare Turnstile **site key** for `elsglobal.my.id` has not been supplied or confirmed. It is public and may be used by browser code; the corresponding secret must remain in Worker secrets.
- The current staging feature flags `BUY_MEC_ENABLED` and `LIVE_VERIFICATION_ENABLED` must remain false until the operator explicitly approves a controlled staging test.
- The public API endpoint must be the staging Worker URL only.

## Acceptance tests (no real payment)

- Feature gate off: legacy storefront behavior is unchanged and no staging Buy MEC API request is made.
- Invalid amount/address/symbol: rejected client-side without creating an order.
- Missing or invalid Turnstile token: Worker rejects request; no order is created.
- Valid mocked create response: UI renders the exact Worker quote and payment instructions without client-side repricing.
- Duplicate idempotency key: UI recovers the existing order rather than creating a duplicate.
- Verify request with malformed hash: rejected; valid mock response displays verification state.
- Status polling: read-only and uses the public status route.
- Sell MEC, PPOB, and Testnet regression tests remain unchanged.

## Explicit exclusions

Do not enable production or staging feature flags, configure or rotate secrets, run D1 migrations, initialize scanner cursors, broadcast transactions, or confirm MEC payouts as part of this frontend patch.
