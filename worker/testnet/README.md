# ElsGlobal BSC Testnet On-chain Payout

This is a separate Worker entry point and configuration. It does not import
or modify the existing MEC/Mainnet Worker. It only supports BNB Smart Chain
Testnet (chain ID 97).

## What it does

- Checks the configured RPC reports chain ID 97 before signing.
- Checks that the configured BEP-20 contract has bytecode and that its symbol
  and decimals match the configured values.
- Uses a dedicated Testnet private key stored as a Cloudflare Worker secret.
- Validates the private key as a real secp256k1 wallet scalar at startup, not merely as 32 bytes of hexadecimal; invalid keys are rejected before payout request processing.
- Requires tBNB for gas and a balance of the configured Testnet token.
- Enforces a configurable per-transfer maximum; the current Testnet cap is 100 USDT.
- Signs a transfer to the supplied recipient and broadcasts it to BSC Testnet.
- Stores a unique request ID and signed raw transaction in an isolated
  Testnet-only D1 ledger. Reusing a request ID never creates a second payout.
- Waits for at least three block confirmations and verifies the receipt's block hash
  still matches the canonical block at that height, then checks the actual transaction
  receipt, decoded `transfer` calldata, and exact BEP-20 Transfer event before returning
  CONFIRMED. The mined transaction's sender, contract, recipient, and amount must all
  match the stored request.
- Returns a BSC Testnet Explorer URL for the actual transaction hash.

The token contract must be independently verified before it is configured.
BNB Chain's official Testnet faucet lists USDT among the BEP-20 test assets.
The token address must be copied from the faucet or its Testnet Explorer record
and checked against the expected symbol and decimals. Test tokens have no
monetary value.

## Required setup

1. Create a wallet used only on BSC Testnet. Never import or reuse a Mainnet
   wallet or its private key.
2. Obtain tBNB from the official BNB Chain Testnet faucet and obtain the faucet's
   USDT test token (or deploy a separately audited mock BEP-20).
3. Record the Testnet wallet address and verified token contract address.
4. Create a NEW Cloudflare D1 database for this Testnet Worker. Do not reuse
   the existing production or staging database.
5. Use the dedicated worker/wrangler.testnet.toml configuration. Its D1 ID
   is already populated for the isolated Testnet database. Verify the token
   contract against the faucet or Testnet Explorer before deployment.
6. Apply the migration from the repository root:
   npx wrangler d1 migrations apply elsglobal-bsc-testnet-payout-db --remote --config worker/wrangler.testnet.toml
7. Set Worker secrets with Wrangler:
   - TESTNET_ADMIN_TOKEN: random secret, at least 32 characters.
   - TESTNET_PAYOUT_PRIVATE_KEY: private key of the Testnet-only wallet.
8. Install dependencies from worker/package.json and deploy only this
   configuration, from the repository root:
   npx wrangler deploy --config worker/wrangler.testnet.toml.

Do not send private keys, seed phrases, or admin tokens in chat or commit them
to GitHub. Do not configure chain ID 56, Mainnet RPC, Mainnet USDT contract,
or the production treasury in this Worker.

## Deployment approval gate

The commands above are reference instructions for a separately approved future
setup; they are not permission to execute them. The current project work is
limited to GitHub branch review and CI checks. Cloudflare Workers Builds is
configured with deploy command `none`, so this workflow does not automatically
deploy this Worker. Do not run the Wrangler migration, set Worker secrets, create or change
Cloudflare resources, or run `wrangler deploy` unless the owner explicitly
approves that specific operational step. No deployment or
on-chain payout is implied by a passing GitHub Actions run.

## Operational safety and recovery

- Keep this Testnet signer wallet dedicated to this Worker. Do not use the same
  wallet for manual transfers or another automated service; concurrent use can
  create nonce conflicts.
- The status GET endpoint is authenticated and may rebroadcast the exact same
  previously signed transaction when no receipt is visible. It never creates
  or signs a second payout. Do not expose the admin token or this endpoint to
  public clients.
- The Worker persists the signed transaction and its hash in D1 before the
  first broadcast. If that persistence step fails, broadcast is not attempted.
- A request left in PREPARING without a transaction hash is not proof that
  funds were sent. Inspect the D1 row and Worker logs before taking action.
  Do not delete the row or reuse its request ID. Do not manually create a
  replacement payout until confirming there is no signed transaction/hash
  associated with the original request.
- Protect access to the Testnet D1 database and Worker secrets. The stored raw
  signed transaction is not a private key, but anyone who obtains it may
  broadcast that exact signed transfer if it has not already been mined.
- A CONFIRMED response is based on the configured RPC's receipt, transaction
  payload, Transfer event, and three-block confirmation check. For independent
  proof, open the returned transaction hash in BSC Testnet Explorer.

## API

POST /admin/testnet/payout

Authorization: Bearer TESTNET_ADMIN_TOKEN

Body:

{
  "requestId": "test-payout-000001",
  "recipient": "0x1111111111111111111111111111111111111111",
  "amount": "1.25"
}

A successful broadcast returns status SUBMITTED, the real transaction hash,
and its BSC Testnet Explorer URL. It is not yet a confirmed payout. The status
endpoint waits for at least three block confirmations before it returns
CONFIRMED or FAILED.

GET /admin/testnet/payout/REQUEST_ID

The status endpoint checks the receipt and exact Transfer event independently.
It returns CONFIRMED only when the transaction succeeded and the token
contract, sender, recipient, and exact amount match the stored request.

A request ID is one-use, including after failure. Use a new request ID only
after reviewing the previous attempt. If a transaction was signed but the
broadcast response was lost, the status endpoint safely rebroadcasts the same
signed transaction rather than creating a new transfer.

## Network

- Chain ID: 97
- Maximum per payout: 100 test USDT (configurable in `TESTNET_MAX_PAYOUT_AMOUNT`)
- Native gas asset: tBNB
- RPC: https://data-seed-prebsc-1-s1.bnbchain.org:8545
- Explorer: https://testnet.bscscan.com
- Faucet: https://www.bnbchain.org/en/testnet-faucet

## Automated checks

The GitHub Actions workflow at `.github/workflows/testnet-isolation-check.yml`
checks Testnet isolation, runs the Worker test suite (including runtime unit tests
for request-ID and exact token-unit amount validation), verifies the live Testnet
RPC/token contract read-only, and fails on high-severity npm audit findings. It
does not deploy the Worker or send transactions.

This Worker is a Testnet proof-of-transfer harness. It does not yet connect to
the existing MEC order ledger or automatically pay out verified MEC orders.
That integration is a separate step after this isolated on-chain transfer is
proven. No Mainnet code or configuration is changed by this directory.
