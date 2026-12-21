# Public checkout gateway setup

This setup is for the ElsGlobal MEC-to-USDT checkout only. It does not enable transaction signing or USDT payouts.

## Allowed browser origin

The Worker allows exactly:

`https://elsglobal.my.id`

This is the confirmed MEC-USDT transaction page. The PPOB storefront `https://elsglobal.asia` is a separate service and must not be added to this gateway. Do not add wildcard origins. If the MEC-USDT checkout is later embedded on another host, verify that host first and add it explicitly.

## Cloudflare Turnstile

1. In Cloudflare Turnstile, create a widget and allow the hostname `elsglobal.my.id` only.
2. Keep the **site key** public; it belongs in the checkout page when the frontend integration is added.
3. Store the **secret key** only as a Worker secret. Never put it in `app.js`, HTML, Git, or a query string.
4. Set the Worker variable `PUBLIC_APP_ORIGINS=https://elsglobal.my.id`.
5. Set the secret separately for each environment, for example:

```powershell
npx wrangler secret put TURNSTILE_SECRET_KEY --config .\wrangler.staging.toml
```

The public gateway requires a Turnstile token with an action matching the endpoint:
- `create_order` for MEC-to-USDT order creation.
- `verify_mec` for MEC-to-USDT transaction verification.
- `create_buy_order` for USDT/USDC-to-MEC order creation.
- `verify_buy_bsc` for Buy MEC BSC payment verification.

The Worker checks the one-time token with Cloudflare, and checks both the returned hostname and action. It then injects the existing private bearer token internally. The private order/verification tokens must never be sent by the browser.

## Public API contracts

### Create the locked order before the customer sends MEC

`POST /v1/public/orders`

JSON fields:
- `idempotencyKey`: unique checkout-session key (12–128 characters).
- `requestedMecBaseUnits`: requested MEC amount in 8-decimal base units, as a positive integer string (1 MEC = 100000000 base units).
- `payoutRecipientAddress`: customer's BEP-20 USDT destination address.
- `expectedMeSenderAddress`: customer's ME Mainnet sender address.
- `turnstileToken`: fresh token from the Turnstile widget using action `create_order`.

The server calculates the 4% MEC fee, reads the current server-side price, and locks the quote. It returns the ME Mainnet deposit address only when `LIVE_VERIFICATION_ENABLED=true` and a valid `ORDER_VERIFY_TOKEN` is configured. Otherwise `depositAddress` is `null`, `verificationEnabled` is `false`, and the browser must not invite the customer to send MEC. Client-supplied prices, fees, USDT payout values, order IDs, and deposit addresses are not accepted.

### Verify the transfer after the order exists

`POST /v1/public/orders/{orderId}/verify-mec`

JSON fields:
- `txHash`: 64-character ME Mainnet transaction hash.
- `turnstileToken`: fresh token using action `verify_mec`.

This route forwards to the existing Mainnet verifier. It does not accept a client-selected network. Menu 2/Testnet must not call this route.

## Required frontend sequence

The existing checkout code currently verifies a submitted hash before it creates its legacy order/report. The new escrow sequence must be changed to:

1. Validate the customer's BEP-20 destination and ME Mainnet sender address.
2. Obtain a fresh Turnstile token.
3. Create the server-side order and display its locked quote. Display the Mainnet deposit address only if the server explicitly returns `verificationEnabled=true` and a non-null `depositAddress`.
4. Only after the live-verification gate is enabled and tested, the customer sends the exact MEC total to the displayed Mainnet address.
5. Customer submits the transaction hash and obtains a fresh Turnstile token.
6. Call the order-specific verification endpoint and display the server's cumulative receipt status. If the endpoint returns `live_verification_disabled`, tell the customer not to send MEC.

Do not treat a browser-side chain lookup or Google Sheets webhook as proof of payment. The D1 ledger and Worker verifier are authoritative for this escrow route.

## Buy MEC checkout (BSC USDT/USDC → ME MEC)

Buy MEC is a separate flow from MEC-to-USDT. It does not apply the 4% sell-MEC service fee. The Worker locks the current server-side price and exact integer token amount before the customer pays.

### Create a Buy MEC order

`POST /v1/public/buy-orders`

JSON fields:
- `idempotencyKey`: unique checkout-session key (12–128 characters).
- `requestedMecBaseUnits`: MEC amount in 8-decimal base units, as a positive integer string.
- `stablecoinSymbol`: exactly `USDT` or `USDC`.
- `expectedBscSenderAddress`: customer's BSC wallet address.
- `expectedMeRecipientAddress`: customer's ME Mainnet MEC destination.
- `turnstileToken`: fresh token using action `create_buy_order`.

The Worker pins the accepted Binance-Peg BSC token contract, fixed BSC treasury, exact stablecoin base-unit amount, requested MEC amount, sender, and ME recipient. The accepted stablecoin contracts use 18 decimals. Client-supplied prices, token contracts, treasury addresses, and payout amounts are not accepted.

### Check order status

`GET /v1/public/buy-orders/{orderId}/status`

This endpoint is restricted to the configured public origin and returns the order status, verified payment TxHash, and confirmation count. It does not reveal private credentials or permit order changes.

The public status wrapper also requires the server-side `ORDER_VERIFY_TOKEN` secret to be installed on the Worker (minimum 32 characters). The Worker uses it internally to read the private order-status route; **the browser must never send or receive this token**. If the secret is missing, the public status request returns `public_gateway_not_configured` (HTTP 503). This requirement does not enable Buy MEC order creation, payment verification, or MEC delivery.

### Verify BSC payment

`POST /v1/public/buy-orders/{orderId}/verify-bsc`

JSON fields:
- `txHash`: 32-byte BSC transaction hash with `0x` prefix.
- `turnstileToken`: fresh token using action `verify_buy_bsc`.

The Worker independently checks BSC chain ID 56, token contract, transaction sender, fixed treasury recipient, exact token amount, successful receipt, canonical block hash, and at least 12 confirmations. A browser-side transaction lookup is never proof of payment.

### MEC delivery

MEC delivery is manual only. After the BSC payment is verified, the operator sends the exact requested MEC amount from the pinned ME treasury to the immutable ME recipient and submits the transaction hash to the authenticated admin confirmation endpoint. The Worker verifies the ME Mainnet transfer; it does not sign or broadcast the transfer.

Do not tell the customer that MEC is delivered until the server reports the Buy MEC order as `SELESAI`. Never ask customers for seed phrases, private keys, wallet passwords, email passwords, or OTP codes.

## Rate limiting before public release

Turnstile is bot friction, not a complete request-rate limiter. Before enabling the public checkout, add Cloudflare WAF rate-limiting rules for both `/v1/public/orders` and `/v1/public/orders/*/verify-mec`. Use a conservative per-IP threshold and monitor false positives; do not rely on the Origin header as authentication.

## Safety state

- `payout_enabled` remains false.
- `LIVE_VERIFICATION_ENABLED` remains false until the ME Mainnet REST connectivity and live verification tests pass.
- Do not enable block scanning or initialize its cursor as part of this setup.
- Testnet orders must remain separate and cannot enter the real USDT payout path.
