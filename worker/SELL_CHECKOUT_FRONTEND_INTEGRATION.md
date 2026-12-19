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
- `lookupOrderById()` currently checks local order history and then the legacy Google Sheets webhook. It does not yet route `MEC-...` status lookups to the Worker; add that read-only integration as a separate frontend task while preserving legacy `ORD-...` lookups.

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
- The isolated helper `worker/src/sell-order-input.js` is the server-side validation reference. A separate browser-safe helper now exists at repository root (`sell-checkout-input.js`), is loaded by `index.html` with a versioned URL, and is covered by Node tests that read the actual served file. It uses exact decimal-string conversion, minimum-amount checks, BSC address format checks, ME Bech32 checksum validation, and cryptographic idempotency-key generation.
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

- [x] Browser-safe sell checkout validation helper added at repository root and loaded by `index.html`.
- [x] Browser helper tests target the exact root file served to customers; local suite previously reported 297 passed, 0 failed before the additional UUID-variant regression test. GitHub Actions test checks completed successfully for commit `80603f7`.
- [x] Browser helper now builds only the five documented public-order fields and validates idempotency/Turnstile input without making a network request.
- [x] Browser helper exposes a fail-closed deposit-instruction gate: instructions are eligible only when `verificationEnabled === true` and a non-empty `depositAddress` is present; otherwise the address is withheld.
- [x] Browser helper classifies public checkout responses with Indonesian/English safe messages, validates the MEC order ID and payout-disabled invariant, and never exposes a deposit address unless verification is explicitly ready.
- [x] Checkout response order-ID validation uses the same RFC 4122 version/variant constraints as the read-only status lookup, with regression coverage for invalid UUID variants.
- [x] `index.html` cache version bumped to `sell-checkout-input.js?v=3` for the updated helper.
- [x] Existing manual Google Sheets flow and shared Buy MEC form remain separate and unchanged by this helper.
- [x] Audited the public sell-order gateway guard: it rejects checkout unless both `PUBLIC_SELL_ORDER_CREATION_ENABLED` and `LIVE_VERIFICATION_ENABLED` are true and `ORDER_VERIFY_TOKEN` is configured; the existing regression test asserts the disabled path stops before Turnstile and D1 access.
- [x] Added a separate bilingual order-first checkout preview in `index.html`; all fields and the create-order button are disabled, and the notice explicitly says not to send MEC.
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
