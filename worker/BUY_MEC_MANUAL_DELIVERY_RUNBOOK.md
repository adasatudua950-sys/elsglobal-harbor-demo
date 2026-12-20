# Buy MEC — manual ME Mainnet delivery runbook

This is an operator-only procedure for an already verified Buy MEC order. The Worker never holds a wallet key and cannot sign or broadcast MEC. The configured `ME_BUY_PAYOUT_TREASURY_ADDRESS` identifies the dedicated sender wallet; it is separate from the receive wallet.

## Preconditions

Do not use this procedure until all of the following are true:

- The dedicated staging Worker has passed read-only diagnostics and integration tests.
- The production Worker release and live-verification activation have been separately approved.
- `BUY_MEC_ENABLED=true` and `LIVE_VERIFICATION_ENABLED=true` are intentionally enabled in the correct Worker environment.
- `PAYOUT_ADMIN_TOKEN` is configured as a server-side Worker secret and held only by a trusted operator backend.
- The order is in `PEMBAYARAN_TERVERIFIKASI`.
- The configured `ME_BUY_PAYOUT_TREASURY_ADDRESS`, recipient, exact MEC amount, and Mainnet network have been independently confirmed.

Never send a customer payment or MEC payout while the order is still pending or under review.

## Confirm the order before sending

Use the authenticated Buy MEC order history/admin backend to retrieve the immutable order record. Check:

- Order ID and status.
- Customer's immutable ME recipient address.
- Exact `requested_mec_base_units` amount. MEC uses 8 decimal places in this flow.
- Verified BSC payment TxHash and confirmation evidence.

Do not accept a replacement recipient address or amount from a chat message after the order is created. If any field is unclear or inconsistent, stop and place the order under manual review.

## Send MEC manually

1. Open the approved ME Mainnet wallet matching `ME_BUY_PAYOUT_TREASURY_ADDRESS` and holding the ElsGlobal MEC inventory.
2. Confirm the wallet is on ME Network Mainnet.
3. Enter the exact immutable ME recipient from the order.
4. Enter the exact requested MEC amount from the order, converted from 8-decimal base units without rounding.
5. Independently compare the recipient and amount before confirming the wallet transaction.
6. Submit the transfer manually and wait for the ME Mainnet transaction to be queryable.

The Worker does not provide a send button, wallet signer, private-key storage, or automated payout. Never send seed phrases, private keys, wallet passwords, or OTP codes to the Worker or to ChatGPT.

## Verify and record the completed transfer

The trusted operator backend submits the already-broadcast ME transaction hash to:

`POST /v1/admin/buy-orders/{orderId}/confirm-mec-payout`

Authenticate with:

`Authorization: Bearer <PAYOUT_ADMIN_TOKEN>`

JSON body:

```json
{ "txHash": "<64-character ME Mainnet transaction hash>" }
```

The endpoint independently verifies the transaction against the pinned ME Mainnet REST host and checks:

- The ME transaction hash and successful execution.
- The sender matches the configured dedicated ElsGlobal ME payout wallet (`ME_BUY_PAYOUT_TREASURY_ADDRESS`).
- The recipient matches the immutable order recipient.
- The denomination is `umec`.
- The transferred amount equals the exact requested MEC base units.

Only after verification does the Worker atomically record payout evidence and mark the order `SELESAI`. If the endpoint returns a pending or verification error, do not resend MEC automatically. Check the existing transaction and order record first.

## Safety rules

- This endpoint records and verifies a transfer that an operator has already sent; it does not create or broadcast transactions.
- A recorded payout TxHash is immutable and cannot be replaced.
- A repeated request with the same TxHash is idempotent.
- A different TxHash for an order with existing payout evidence is rejected.
- Never use the customer's BSC payment TxHash as the ME payout TxHash.
- Never claim completion to the customer until the Worker reports `confirmed: true` and status `SELESAI`.
- This runbook does not authorize production deployment, feature-flag activation, or any real asset transfer.
