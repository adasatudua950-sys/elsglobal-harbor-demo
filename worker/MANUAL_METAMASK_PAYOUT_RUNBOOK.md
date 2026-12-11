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

## Operator procedure

1. Confirm the order is `TERVERIFIKASI`.
2. Review the immutable recipient address and locked USDT amount shown by the trusted admin backend.
3. In MetaMask, select the treasury account and BNB Smart Chain.
4. Send the exact Binance-Peg USDT BEP-20 token amount to the stored recipient. Verify the recipient, token, amount, and network in MetaMask before confirming.
5. Wait until the transaction has at least 12 confirmations.
6. Copy the transaction hash from MetaMask/BscScan and submit it to the authenticated endpoint.
7. Confirm the Worker response reports `confirmed: true` and order status `SELESAI`.

MetaMask requires a sufficient token balance and a way to pay the network fee. BNB Smart Chain may support gas-included transactions for eligible tokens and accounts, but do not assume that option is available in every wallet configuration. Keep gas funds available unless MetaMask explicitly shows a supported alternative.

## Important limitations

- This is a manual payout workflow, not automatic signing.
- No private key or seed phrase is imported, copied, or sent to the Worker.
- This endpoint does not create an operator dashboard or payout queue UI; the trusted backend must display the order's stored recipient and amount.
- The token contract configured by the Worker is Binance-Peg BSC-USD (commonly displayed as USDT), not native Tether USDt. The recipient must support this exact BSC contract.
- This code change alone does not deploy the Worker, configure secrets, enable live MEC verification, or authorize a real transfer.
- Do not use the endpoint until the new tests pass, staging deployment is reviewed, and the operator has completed a controlled small-value transaction to an ElsGlobal-controlled address.
