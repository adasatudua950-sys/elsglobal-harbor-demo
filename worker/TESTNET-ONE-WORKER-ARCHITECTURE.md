# ElsGlobal ME → BSC Testnet: single-Worker architecture

## Operating model

The Testnet customer flow is served by one Cloudflare Worker:

- Worker name: `elsglobal-me-testnet-order-gateway`
- Wrangler config: `wrangler.me-testnet.toml`
- Entrypoint: `src/testnet/unified-worker.js`
- D1 binding: `DB`
- D1 database: `elsglobal-bsc-testnet-payout-db`
- Scheduled scanner: every minute

The unified entrypoint routes the public order API and scheduled ME block scanner to
`me-order-gateway.js`. It routes authenticated internal BSC Testnet intent and
payout-management requests to the BSC module in `index.js`, in-process. It does
not use a Cloudflare service binding or call a second Worker for the normal
customer flow.

The legacy `wrangler.testnet.toml` and `elsglobal-bsc-testnet-payout` Worker
are retained as rollback/reference assets during the transition. Do not deploy
or delete them as part of routine Testnet deployment. Retire the legacy Worker
only after the unified Worker has passed repeated live end-to-end tests and
the user explicitly approves cleanup.

## Customer flow

1. The website creates a quote and order through
   `/api/testnet/orders`.
2. The customer sends the exact quoted MEC amount from the registered ME
   Testnet sender to the fixed Testnet deposit address.
3. The Worker scans ME Testnet blocks every minute. It matches sender,
   recipient, amount, denomination, creation time, successful execution,
   unique transaction hash, and order state.
4. The Worker validates the block header, transaction bytes, matching
   `block_results` success code, exact single MsgSend, sender, recipient,
   denomination, amount, and three-confirmation depth. It persists that
   order-bound evidence before queuing a BSC Testnet intent. The in-process
   payout module validates the persisted evidence instead of making a second
   upstream `/tx` lookup.
5. The website polls the order status every 15 seconds. Customers do not enter
   a TxHash and do not run GitHub Actions.
6. Payout signing and broadcast remain disabled. A queued intent is not a
   completed payout. Status must never be presented as `SELESAI` until an
   actual BSC Testnet receipt has been independently confirmed and synced.

## Configuration and secrets

The unified config keeps the existing ME gateway Worker name and D1 ID so the
public workers.dev hostname, existing D1 data, and already-configured gateway
secrets remain associated with the same Worker.

Required non-secret settings include the ME Testnet endpoints and deposit
address, BSC Testnet chain ID 97, token contract and decimals, and the 100 USDT
Testnet cap. The following flags must remain false:

- `TESTNET_PAYOUT_ENABLED = "false"`
- `TESTNET_AUTO_PAYOUT_ENABLED = "false"`

The existing gateway secrets `ME_TESTNET_ADMIN_TOKEN` and
`ME_TESTNET_PAYOUT_HMAC_SECRET` must remain configured on this same Worker.
The unified in-process dispatcher provides the payout module directly, so no
external payout URL or Cloudflare service binding is needed. Do not add a
private key or enable signing/broadcast as part of this architecture change.

## Deployment boundaries

- Deploy only with `wrangler.me-testnet.toml` for the unified Testnet Worker.
- Do not modify or deploy `wrangler.toml`; it belongs to the separate primary
  MEC Worker and its Mainnet configuration.
- If Cloudflare Workers Builds suggests synchronizing the Testnet worker name
  into `wrangler.toml`, do not accept that generated change. The Testnet deploy
  command must explicitly use `wrangler.me-testnet.toml` so the primary Worker
  configuration remains untouched.
- Do not use `wrangler.testnet.toml` for the customer flow after the unified
  Worker has been adopted.
- GitHub remains the source-code repository and CI test runner. Customers never
  need GitHub access.
- GitHub Pages remains the frontend host for `elsglobal.my.id`, deployed from
  `feature/mec-bsc-testnet-integration-plan` at the repository root. Cloudflare
  Pages is not part of this architecture.
- Do not modify `elsglobal.asia`; it is the separate PPOB site.

## Live read-only diagnostic

The CI diagnostic has successfully reached ME Testnet RPC `/status`,
`/block`, and `/block_results`, verified the chain ID and block height, and
confirmed that transaction results align with the block transaction list. The
sample block contained no successful MsgSend candidate, so this is evidence
that the scanner's read endpoints are reachable—not proof that a real customer
deposit has been detected automatically.

## Acceptance criteria before calling this production-ready

1. The unified Worker is deployed and its `/health` endpoint reports
   `mechain_400-1` and `payoutBroadcastEnabled: false`.
2. The scheduled scanner is observed processing fresh block heights and
   persisting its cursor.
3. A fresh Testnet order is detected without a user-supplied TxHash or a
   manually started GitHub workflow.
4. The order status updates on the website from automatic polling.
5. Repeated tests confirm duplicate protection, exact amount/sender matching,
   safe retries, and correct handling of ME RPC/REST failures.
6. Any BSC Testnet payout test is separately authorized; payout broadcast
   remains disabled until explicit approval.
