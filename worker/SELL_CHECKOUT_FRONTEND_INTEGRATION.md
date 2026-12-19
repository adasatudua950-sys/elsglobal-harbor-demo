# MEC Sell Checkout Frontend Integration

Status: implementation plan only; no customer checkout is activated.

Scope:
- ElsGlobal site: `https://elsglobal.my.id/`
- Isolated staging Worker: `elsglobal-mec-usdt-mainnet-staging`
- Keep the existing manual exchange flow and Google Sheets path unchanged.
- Do not modify PPOB, Buy MEC, Production Worker, scanner flags, live verification, or payout controls as part of frontend preparation.

## Current verified frontend/backend contract

### Existing frontend
- The current shared MEC amount field is `#swapMecAmountInput`, currently `type="number"` with `step="0.01"`.
- `processManualExchangeOrder()` handles both Sell MEC and Buy MEC and records the legacy manual flow as `ORD-...` through Google Sheets.
- Do not route this shared handler to the new Worker endpoint. Its sequence expects a Tx Hash before recording an order; the Worker checkout sequence must create an order before the customer sends MEC.
- `lookupOrderById()` on the current `main` branch still checks local order history and the legacy Google Sheets webhook. A separate proposal in PR #59 adds read-only `MEC-...` and `BUY-MEC-...` status lookup/polling against the public Worker endpoints while preserving legacy `ORD-...` lookups. PR #59 is still draft and not merged, so this integration is not yet present on `main`.

### Worker public sell-order creation
- Public route: `POST /v1/public/orders`.
- Exact accepted JSON fields:
  - `idempotencyKey`
  - `requestedMecBaseUnits` (positive integer encoded as a decimal string; minimum `10000000`, equal to 0.1 MEC)
  - `payoutRecipientAddress` (BSC BEP-20 recipient)
  - `expectedMeSenderAddress` (ME Network sender)
  - `turnstileToken`
- The public gateway validates the browser Origin, Turnstile action `create_order`, rate limits, and feature gates before forwarding to the private order-creation route.
- Never send the private `ORDER_CREATE_TOKEN` or `ORDER_VERIFY_TOKEN` to browser code.
- Public creation currently returns `sell_order_creation_disabled` while the staging feature gates remain false.
- Even after an order is created in the current backend design, `depositAddress` remains null unless live verification is enabled and its required server-side credentials are configured. The frontend must not display a deposit address or tell a customer to send MEC while `verificationEnabled !== true` or `depositAddress` is absent.
- Payout remains disabled.

### Exact amount handling
- Customer amount must remain a string from input through conversion; do not call `Number()`, `parseFloat()`, or use floating-point multiplication to build base units.
- Convert at most 8 fractional decimal places to base units using integer arithmetic.
- `worker/src/sell-order-input.js` is the server-side validation reference. `worker/sell-checkout-input.js` is present in this PR, but it is under the Worker directory and is not loaded by the website's `index.html`; there is no browser-root helper at `sell-checkout-input.js` in this branch.
- The current `type="number"`/two-decimal shared input is not suitable as the new checkout's input contract. Build a separate text/decimal-string field so Buy MEC and the existing manual handler are not affected.

## Required frontend sequence (not yet implemented)

1. Add a separate Sell MEC checkout component/section. It must not call `processManualExchangeOrder()` or reuse the shared Buy/Sell submit button.
2. Collect:
   - MEC amount as a decimal string;
   - BSC BEP-20 payout recipient;
   - ME Network sender address.
3. Validate locally for usability only. Server-side validation remains authoritative.
4. Obtain a fresh Cloudflare Turnstile token for action `create_order`; never persist it.
5. Generate a cryptographically random idempotency key with at least 12 safe characters. Reuse the same key only for retrying the exact same payload; generate a new key when any order field changes.
6. Convert amount to an exact base-unit decimal string, then POST only the exact public fields to `/v1/public/orders`.
7. Handle `sell_order_creation_disabled`, Turnstile failure, rate limiting, network timeout, duplicate-key conflict, and validation errors without falling back to Google Sheets or silently creating a legacy order.
8. Show an order ID and deposit instructions only if the response explicitly contains both `verificationEnabled: true` and a non-empty `depositAddress`. Otherwise show a clear not-ready state and instruct the customer not to send MEC.
9. After an eligible order exists, accept a Tx Hash only in the later verification stage. Do not submit it until the dedicated public verification route, Turnstile action `verify_mec`, and live verification gates are separately reviewed and deliberately enabled.
10. Status refresh remains read-only through `GET /v1/public/orders/{MEC-UUID}/status`; preserve the existing `ORD-...` Google Sheets lookup.

## Preparation progress (branch-only)

- [x] Server-side sell checkout input validation exists in `worker/src/sell-order-input.js`.
- [ ] Move or adapt the browser-safe validation helper into a root-level asset, load it from `index.html` with a versioned URL, and add tests against the exact served file.
- [ ] Add the separate bilingual order-first checkout UI in the website root `index.html`. The current PR intentionally excludes `index.html` and `app.js`, so no Worker checkout UI is present in this branch; do not treat the existing shared manual exchange form as the Worker checkout.
- [ ] Keep the existing manual Google Sheets flow and shared Buy MEC form separate and unchanged.
- [x] Audited the public sell-order gateway guard: it rejects checkout unless both `PUBLIC_SELL_ORDER_CREATION_ENABLED` and `LIVE_VERIFICATION_ENABLED` are true and `ORDER_VERIFY_TOKEN` is configured; the existing regression test asserts the disabled path stops before Turnstile and D1 access.
- [ ] Connect the separate checkout UI to the public order API only after Turnstile, gateway readiness, and explicit activation approval.
- [x] Proposed read-only `MEC-...` and `BUY-MEC-...` status lookup/polling in separate PR #59; it preserves legacy `ORD-...` Google Sheets lookup. It remains draft and is not yet part of `main`.
- [ ] Public order creation and live verification remain disabled in staging; no deposit address is available and customers must not be instructed to send MEC.
- [x] Audited the public sell-order gateway guard: it rejects checkout unless both `PUBLIC_SELL_ORDER_CREATION_ENABLED` and `LIVE_VERIFICATION_ENABLED` are true and `ORDER_VERIFY_TOKEN` is configured; the existing regression test asserts the disabled path stops before Turnstile and D1 access.
- [ ] Connect the separate checkout UI to the public order API only after Turnstile, gateway readiness, and explicit activation approval.
- [ ] Public order creation and live verification remain disabled in staging; no deposit address is available and customers must not be instructed to send MEC.

## Readiness checklist before customer-facing activation

- [ ] Confirm staging D1 schema and order ledger readiness from authenticated diagnostics.
- [ ] Configure a Cloudflare Turnstile site key for the exact production hostname `elsglobal.my.id`; keep the secret server-side only.
- [ ] Implement and test the separate frontend checkout UI and localization (Indonesian/English).
- [ ] Verify browser Origin and CORS behavior on the staging Worker.
- [ ] Verify exact amount conversion, address validation, idempotency retry semantics, and all failure states.
- [ ] Confirm the configured ME receive address, network identity, and the live verification path end-to-end using an explicitly approved test procedure.
- [ ] Review deposit-address disclosure and customer instructions before enabling any public order creation.
- [ ] Obtain explicit operator approval before changing `PUBLIC_SELL_ORDER_CREATION_ENABLED` or `LIVE_VERIFICATION_ENABLED`.
- [ ] Keep payout disabled unless separately designed, reviewed, and explicitly approved.

## Safety invariants

- No login, ME password, seed phrase, private key, email, or OTP collection.
- Never expose private Worker tokens or Turnstile secret in frontend code.
- Never show a send-to address when verification is not ready.
- Never convert a failed Worker checkout into a legacy `ORD-...` order.
- Do not change Production, PPOB, Buy MEC, price/fee math, scanner cursors, scanner flags, or payout settings in this workstream.
