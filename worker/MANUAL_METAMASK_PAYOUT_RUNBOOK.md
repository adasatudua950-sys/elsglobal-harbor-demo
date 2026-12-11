# Manual MetaMask USDT payout runbook

This flow preserves the existing MetaMask treasury address and does not use a third-party signer.

## What the endpoint does

`POST /v1/admin/orders/{orderId}/confirm-payout` accepts exactly one field:

```json
{ "txHash": "0x..." }
```

The endpoint is an authenticated **record-and-verify** operation. It does not create, sign, or broadcast a transaction. The operator must first send the exact payout manually from the MetaMask treasury.

Before storing the TxHash, the Worker independently checks the BNB Smart Chain transaction and receipt:
- BSC chain ID is 56.
- Transaction sender is the pinned ElsGlobal treasury.
- Transaction target is the pinned Binance-Peg USDT BEP-20 contract.
- A successful token Transfer log shows the treasury as sender.
- The recipient equals the immutable recipient stored on the order.
- The token amount equals the locked USDT amount stored on the order.
- At least 12 BSC confirmations exist.

Only then does the Worker record the immutable TxHash and transition the order to `PAYOUT_DIPROSES`, recheck the chain evidence, and mark it `SELESAI`. A repeated request with the same TxHash is idempotent. A different TxHash cannot replace a recorded payout.

## Required Worker configuration

Configure these only in Cloudflare Worker secrets/settings, never in source code:
- `PAYOUT_ADMIN_TOKEN`: a random secret of at least 32 characters, used only by a trusted ElsGlobal backend.
- `BSC_RPC_URL`: HTTPS BNB Smart Chain mainnet RPC endpoint.

The endpoint must not be called from public browser JavaScript or an Olshop page. Keep the token on the trusted server only. Do not expose it in HTML, app.js, GitHub, logs, or chat.

## Preview/staging secrets are separate

Cloudflare Worker Previews do not inherit production variables, bindings, or secrets. Configure the Preview environment explicitly before testing the admin console:
- Use a dedicated staging-only `PAYOUT_ADMIN_TOKEN` (at least 32 random characters); do not reuse the production token.
- Configure `ADMIN_ACCESS_TEAM_DOMAIN` and the exact `ADMIN_ACCESS_AUD` for the Cloudflare Access application protecting the Preview hostname.
- Keep the Preview D1 binding pointed at the staging database ID in `wrangler.toml` under `[previews.d1_databases]`.
- Keep `BSC_RPC_URL` set to an HTTPS BSC mainnet RPC endpoint. The verifier is read-only; it does not broadcast transactions.
- If Google Sheets is tested against Preview, configure a separate staging-only `SHEETS_PAYOUT_ADMIN_TOKEN` in Preview secrets. Never place either token in browser code, HTML, GitHub, or chat.

Do not copy production secrets into Preview just to make a test pass. If Preview credentials or Access settings are not configured, the admin console must remain unavailable (fail closed).

## Operator procedure

1. Confirm the order is `TERVERIFIKASI`.
2. Review the immutable recipient address and locked USDT amount shown by the trusted admin backend.
3. In MetaMask, select the treasury account and BNB Smart Chain.
4. Send the exact Binance-Peg USDT BEP-20 token amount to the stored recipient. Verify the recipient, token, amount, and network in MetaMask before confirming.
5. Wait until the transaction has at least 12 confirmations.
6. Copy the transaction hash from MetaMask/BscScan and submit it to the authenticated endpoint.
7. Confirm the Worker response reports `confirmed: true` and order status `SELESAI`.

MetaMask requires a sufficient token balance and a way to pay the network fee. BNB Smart Chain may support gas-included transactions for eligible tokens and accounts, but do not assume that option is available in every wallet configuration. Keep gas funds available unless MetaMask explicitly shows a supported alternative.


## Read-only admin payout queue

The trusted operator backend can retrieve orders ready for manual payout, plus payouts already submitted but awaiting reconciliation:

`GET /v1/admin/payout-queue?limit=25`

Authenticate with `Authorization: Bearer <PAYOUT_ADMIN_TOKEN>`. The endpoint is read-only, returns at most 50 oldest eligible orders, and includes the immutable recipient, exact USDT base-unit amount, locked rate, status, and any already-recorded payout TxHash. It returns only `TERVERIFIKASI` and `PAYOUT_DIPROSES` orders. It does not expose the token or any wallet credentials.

`payoutUsdtBaseUnits` is an integer string in the token's 18-decimal base units. Convert for display by dividing by `10^18`; do not round or edit the stored value. The operator must compare the exact displayed decimal amount and recipient against MetaMask before sending.

Example response shape:

```json
{
  "count": 1,
  "limit": 25,
  "orders": [{
    "orderId": "MEC-...",
    "status": "TERVERIFIKASI",
    "payoutUsdtBaseUnits": "1250000000000000000",
    "payoutRecipientAddress": "0x...",
    "lockedRate": "1.25",
    "quoteCreatedAt": "2026-12-11T10:00:00.000Z",
    "createdAt": "2026-12-11T10:00:00.000Z",
    "payoutTxHash": null
  }]
}
```

## Important limitations

- This is a manual payout workflow, not automatic signing.
- No private key or seed phrase is imported, copied, or sent to the Worker.
- The read-only queue endpoint supplies order details to a trusted operator backend; it is not a public dashboard and must remain behind server-side authentication.
- The token contract configured by the Worker is Binance-Peg BSC-USD (commonly displayed as USDT), not native Tether USDt. The recipient must support this exact BSC contract.
- This code change alone does not deploy the Worker, configure secrets, enable live MEC verification, or authorize a real transfer.
- Do not use the endpoint until the new tests pass, staging deployment is reviewed, and the operator has completed a controlled small-value transaction to an ElsGlobal-controlled address.


## Cloudflare Access admin console

The visual operator page is served at `/admin/payouts`. It is deliberately fail-closed: the Worker requires a valid Cloudflare Access JWT before serving the page or proxying either admin action. The browser never receives `PAYOUT_ADMIN_TOKEN`; the Worker adds that secret only to its internal request to the existing payout handlers.

Before deploying this console:

1. Attach the Worker to a dedicated HTTPS hostname in Cloudflare Workers & Pages (a custom domain or route). Do not publish the console on the public Olshop storefront path.
2. In Cloudflare Zero Trust, create a **Self-hosted** Access application for that exact hostname and the path `/admin/*` plus `/v1/admin/console/*`. Add an Allow policy for only the intended ElsGlobal operator identity (for example, the operator's exact email). Do not use an Everyone policy.
3. From the Access application, copy its **Application Audience (AUD) Tag**. Set Worker variable `ADMIN_ACCESS_AUD` to that exact value.
4. Set Worker variable `ADMIN_ACCESS_TEAM_DOMAIN` to the Access team domain only, for example `your-team.cloudflareaccess.com` (no scheme and no path).
5. Keep `PAYOUT_ADMIN_TOKEN` configured as a Worker secret. Never put it in the Access app, page HTML, browser storage, or a client-side request.
6. Test the page while signed out (must be denied), then signed in with the allowed operator (page and queue should load). Test with a non-allowed identity (must be denied).

The Access application must cover both page and console API paths on the same hostname. The Worker independently verifies the JWT signature, issuer, audience, and time claims; merely knowing the page URL is not sufficient. If the Access variables are absent or invalid, the console remains unavailable.

The console displays up to 50 oldest eligible orders. It formats the 18-decimal USDT base-unit integer exactly (without floating-point rounding). For an order in `PAYOUT_DIPROSES`, it displays the already-recorded TxHash and does not offer a second payout submission button. The page itself never initiates a blockchain transfer.

This implementation does not create the Cloudflare Access application, bind a custom hostname, set the two Access variables, deploy the Worker, or enable payouts. Those are separate operator-controlled configuration/deployment steps.
