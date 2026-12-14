# MEC → USDT Testnet integration plan

Status: design and isolated test planning only. This document does not authorize deployment, secret creation, wallet changes, or any transfer.

## 1. What exists today

The repository currently contains two separate services:

- The MEC escrow Worker in `src/index.js` creates quote-only orders, uses the ME Hub Mainnet verifier, records incoming MEC evidence in its MEC order ledger, and explicitly reports `payout_enabled: false`.
- The dedicated BSC Testnet payout Worker in `src/testnet/index.js` accepts a standalone payout request, signs and broadcasts a BEP-20 test-token transfer on chain ID 97, and tracks it in the separate `elsglobal-bsc-testnet-payout-db`.

They are not connected. The Testnet payout Worker does not read MEC orders or their verified deposit ledger. The MEC Worker does not submit payouts to the Testnet Worker. Passing either service's existing tests does not prove an end-to-end exchange.

The MEC verifier is deliberately pinned to the approved ME Hub Mainnet REST host and the `me-chain` network. The checkout currently returns an ME Mainnet deposit address. Therefore, a real MEC deposit would be a Mainnet transaction and must not be used as a Testnet experiment.

## 2. ME Testnet source network (official developer configuration)

The official Meta Earth developer documentation publishes a separate ME Hub Testnet:
- Chain ID: `mechain_400-1`
- Native denomination: `umec` (1 MEC = 1,000,000 umec)
- RPC: `https://beta-hub-26657.explorer-testnet.me`
- REST API: `https://beta-hub-1317.explorer-testnet.me`
- Explorer: `https://www.explorer-testnet.me`
- Faucet: `https://www.mec.me/en-US/faucet`

This is a documented route to remove the Mainnet-only source blocker, but the endpoints, REST transaction-query behavior, and address/receipt format still need independent read-only verification before implementing a live verifier. The testnet order must use a dedicated ME Testnet deposit address; it must never reuse the current Mainnet checkout address.

The isolated adapter now requires an order-bound `expected_me_deposit_address` and `source_network_id = mechain_400-1`, checks each transfer's `network_id = mechain_400-1`, and rejects Mainnet network/address evidence. Its fixture uses only a testnet-shaped address and does not query the public endpoints.

A separate read-only network smoke check, `scripts/verify-me-testnet-rpc.js`, queries the published RPC `/status` and REST `node_info` endpoints and checks both report `mechain_400-1`. It is included in CI as a non-blocking diagnostic so a temporary public endpoint outage does not hide code-test results.

A separate read-only verifier, `src/testnet/me-testnet-verifier.js`, now queries the documented ME Testnet REST transaction endpoint and RPC `/status` endpoint. It checks the chain ID, transaction hash, successful result code, exactly one `MsgSend`, sender, recipient, `umec` amount, and three-block confirmation depth. Its tests use mocked HTTP responses only. The read-only GitHub Actions smoke check successfully reached both endpoints and confirmed chain ID `mechain_400-1` at latest block height `5831676` on 2026-12-13. The transaction-specific verifier has not yet been exercised against a real ME Testnet transaction, so its live transaction response compatibility remains unverified; this module is not wired to a Worker.

Official references:
- Meta Earth developer network setup: `openmetaearth/me-docs`, “For Developers” and “Testnet Node Setup Guide”.
- Official Meta Earth JS SDK documentation: `docs.mec.me`, network selection and Testnet EVM configuration.

## 3. Clarify the product behavior

The current MEC/USDT flow is a custodial quote-and-payout workflow, not an on-chain swap:

1. ElsGlobal sets a manual MEC/USDT reference price.
2. The order locks a quote and calculates the USDT amount.
3. MEC is received and verified on ME Chain.
4. A separate treasury process would send USDT on BNB Smart Chain.

There is no DEX route, liquidity pool, bridge, or atomic cross-chain swap in the current code. BSC Testnet USDT is a test token and has no redeemable market value.

## 4. Safe test strategy

Use two distinct test modes and label their evidence accurately.

### Mode A — deterministic integration simulation (first)

- Use a test-only ME deposit-verification adapter that returns a fixed, locally generated fixture. It must never call the live ME Mainnet verifier and must never accept a user-supplied `verified: true` flag as proof.
- Keep fixtures, test database, and test payout configuration isolated from all production/staging bindings.
- Feed the verified fixture through the same order-state and idempotency rules used by the application.
- Submit a derived payout request to a test-only BSC payout adapter.
- For automated CI, use mocked RPC/DB implementations and assert all state transitions without signing or broadcasting.
- This mode proves orchestration, replay protection, amount/recipient binding, failure handling, and recovery logic. It does not prove that a real ME-chain deposit occurred.

#### Implemented orchestration state-machine simulation (isolated; not wired into a Worker)

- `src/testnet/mec-payout-orchestrator-sim.js` is an in-memory state-machine model for CI only. It has no D1, RPC, fetch, signer, or Worker dependency.
- It binds a deterministic payout request ID to the order, recipient, exact amount, source transfer hashes, verified MEC amount, and locked USDT amount. The simulation enforces 18-decimal integer conversion, exact equality with locked USDT base units, and the configured 100 USDT Testnet cap.
- Identical retries return the original simulated request even after a terminal outcome (`CONFIRMED` or `FAILED`). Reuse of the request ID with changed evidence, amount, or recipient is rejected; terminal orders are never silently reopened.
- A single unresolved payout lock is modeled. `REVIEW` remains locked and blocks a new payout. In the simulator, a REVIEW request with a persisted transaction hash can move to `CONFIRMED` only through a separate receipt-reconciliation method with a fully matching finalized receipt fixture; this is not a real chain lookup.
- Pre-broadcast failures can become terminal `FAILED`; a request that has a signed transaction cannot be marked failed merely because broadcast/receipt status is uncertain.
- BSC transaction hashes cannot be reused across payout requests, and ME source transfer hashes cannot be replayed against a different order.
- Simulated confirmation requires chain ID 97, the configured Testnet token contract, exact transaction hash, recipient and amount, successful receipt, canonical evidence, and at least three confirmations. A REVIEW item without a persisted transaction hash cannot be cleared through receipt reconciliation.
- The simulator never signs, broadcasts, reads a real receipt, or writes to D1. Its receipt objects are test fixtures, not chain evidence.

### Implemented simulation component (isolated; not wired into a Worker)

- `src/testnet/mec-order-adapter.js` builds a deterministic payout intent from a server-side order row and its already-verified incoming-transfer ledger rows.
- It independently checks the order's terminal verification status and explicit `source_network_id = mechain_400-1`, the test-order-specific ME deposit address, locked MEC total, cumulative ledger total, each transfer's sender/deposit recipient/network/denom/height/timestamp, duplicate transaction hashes, payout recipient, and locked USDT amount.
- It emits only the existing Testnet payout API fields (`requestId`, `recipient`, `amount`) plus a separate evidence summary. The request ID is deterministically bound to the order ID.
- Unit tests use local fixtures only. The adapter does not call ME Hub, read D1, contact BSC RPC, sign, broadcast, or mutate any order/payout row.
- This component is a pure mapping/validation layer, not a live service-to-service integration. It must not be exposed as an endpoint or wired to production/Mainnet data without a separate review.

### Mode B — BSC Testnet token transfer (only after a separate deployment review)

- Use only the dedicated BSC Testnet Worker, chain ID 97, its dedicated Testnet D1, and the pinned Testnet token contract.
- Fund only a newly created, disposable Testnet signer with faucet assets. Never reuse a Mainnet wallet or key.
- Test payout requests must be created from a server-side verified test order; the browser must not choose the payout amount or override the recipient.
- Verify the transaction, token contract, sender, recipient, amount, receipt status, canonical block, Transfer log, and required confirmations.
- Record the Testnet transaction hash against the test order in a dedicated test ledger.
- Clearly label all balances and transaction receipts as Testnet-only.

Mode B is not authorized or deployed by this plan. It requires a separately reviewed deployment and isolated Testnet secret setup.

### Implemented ME Testnet order gateway and BSC authenticated intent inbox (gateway deployed; BSC Worker not deployed)

- `src/testnet/me-order-gateway.js` is a separate Worker entrypoint configured by `wrangler.me-testnet.toml`. It is not part of the current Mainnet MEC checkout Worker.
- Admin-only `POST /admin/me-testnet/orders` creates an immutable Testnet order with a fixed ME Testnet deposit address, expected sender, exact `umec` amount, EVM recipient, and locked USDT base units. It is idempotent by order ID + idempotency key, enforces a 100 USDT Testnet cap, and allows only one unresolved active order per sender to avoid deposit ambiguity, including after the payout intent is queued.
- Admin-only `POST /admin/me-testnet/orders/{orderId}/verify` accepts only a transaction hash. The gateway independently reads the ME Testnet REST transaction and RPC status, requiring a successful single `MsgSend`, exact sender, deposit address, `umec` amount, ME Testnet chain ID, and minimum three-block confirmation depth.
- Successful deposits move the order to `MEC_VERIFIED`. The gateway then signs a narrow service-to-service payout-intent payload using HMAC-SHA256, timestamp, and a unique nonce. If the downstream service is not configured or unavailable, the order remains `MEC_VERIFIED` and can retry delivery; no payout is lost or silently repeated.
- The BSC Testnet Worker exposes `POST /internal/testnet/mec-payout-intents`. It verifies the HMAC signature (five-minute timestamp window), binds every field to the immutable `MEC_VERIFIED` order row in the shared Testnet D1, consumes the nonce in D1 to prevent replay, independently re-verifies the ME Testnet transaction, and persists a unique `QUEUED` intent.
- The internal inbox does **not** create a row in `testnet_payout_requests`, does not call the signer, and does not sign or broadcast BSC transactions. A queued intent is evidence for a later, separate review—not an executable payout.
- Migration `0003_me_testnet_order_intents.sql` creates isolated order, queued-intent, and replay-nonce tables in the dedicated Testnet D1 and has been applied remotely. Migration `0004_keep_queued_me_orders_active.sql` subsequently extended the unique sender lock through `PAYOUT_QUEUED` and `REVIEW`; its remote application is recorded in Section 10 below.
- `wrangler.me-testnet.toml` points only to the dedicated Testnet D1 and official ME Testnet endpoints. The dedicated ME Testnet deposit address and gateway admin/HMAC secrets are configured on the deployed ME gateway. `TESTNET_PAYOUT_INTENT_URL` remains intentionally unset until the separate BSC inbox Worker is deployed and reviewed.
- Tests cover order idempotency, exact deposit matching, source-network isolation, HMAC signature and timestamp checks, nonce replay rejection, cross-service idempotency, payload mutation rejection, payout cap, and the fact that the inbox only queues.

### Read-only live transaction smoke check

The CI smoke script successfully discovered a recent indexed ME Testnet `MsgSend` and passed its public transaction data through the same verifier used by the gateway. The live transaction format check reported `transactionFormatVerified: true` on 2026-12-13. This is read-only and sends no transaction; it validates parser compatibility with a public sample, not a deposit into the ElsGlobal test address.

## 5. Required integration boundary

The eventual integration must not give the payout Worker direct access to the MEC Worker's production D1 or its secrets.

A narrow service-to-service request should carry only:
- stable test order ID;
- verified ME transaction hash and network identifier;
- exact integer MEC amount in base units;
- locked USDT amount in base units;
- pre-validated BEP-20 recipient;
- a unique idempotency key and issuance timestamp;
- an authenticated signature or equivalent service credential.

The payout Worker must independently:
- authenticate the calling service;
- reject expired/replayed requests;
- require an explicit test environment marker and chain ID 97;
- derive or validate the payout amount against the immutable order quote, never accept a browser-calculated amount;
- bind the order ID, ME transaction hash, recipient, and amount to one immutable payout request;
- enforce a single unresolved payout lock;
- persist the exact signed transaction and hash before broadcast;
- require independently verifiable on-chain receipt evidence before marking the test payout confirmed.

A duplicate request with identical evidence must return the original request/result. Reuse of an order ID or ME transaction hash with different evidence must be rejected and sent to review.

## 6. Required order state sequence

Recommended explicit states for the test orchestration:

`QUOTE_CREATED → AWAITING_MEC → MEC_VERIFIED → TEST_PAYOUT_QUEUED → TEST_PAYOUT_SUBMITTED → TEST_PAYOUT_CONFIRMED`

Exceptional states:
- `UNDERPAID`: verified incoming amount is below the locked required amount;
- `OVERPAID_REVIEW`: amount exceeds the order rule and needs a defined policy;
- `PAYOUT_REVIEW`: signer/RPC/receipt evidence is ambiguous;
- `PAYOUT_FAILED`: canonical on-chain revert or proven pre-broadcast failure.

Never transition an ambiguous payout to failed merely because an RPC times out. Never release an unresolved payout lock automatically.

## 7. Tests required before calling the flow ready

### Unit and integration tests (no network writes)

Implemented in local/CI-only fixtures:
- deterministic adapter output and exact token amount validation;
- same-order idempotency and concurrent duplicate claim simulation;
- payload/evidence mutation rejection;
- one-unresolved-payout lock and `REVIEW` lock retention;
- pre-broadcast failure handling and prohibition on auto-failing signed requests;
- BSC transaction-hash reuse and cross-order ME source-transfer replay rejection;
- strict mocked receipt checks for chain, token, tx hash, recipient, amount, success, canonical status, and confirmations.

- valid test fixture produces one payout intent;
- invalid signature, wrong environment, wrong chain, wrong recipient, wrong order, wrong amount, expired timestamp, and unknown order are rejected;
- same idempotency key and same evidence returns the same payout request;
- same ME transaction hash cannot be attached to two orders;
- concurrent duplicate submissions create at most one payout request;
- underpayment cannot trigger a payout;
- a quote change after order creation cannot alter the locked payout amount;
- a failed or ambiguous RPC call cannot cause a second independent payout;
- persisted signed transaction bytes must match the request before recovery rebroadcast;
- confirmed status requires canonical receipt, correct Transfer event, and sufficient confirmations;
- Testnet Worker has no Mainnet RPC, Mainnet token, production D1, or production Worker binding.

### Testnet-chain checks (no real MEC)
- read-only chain ID and token metadata check;
- inspect test signer address and test-token balance without exposing key material;
- after separate approval, send one small test-token payout to a designated test recipient;
- verify the transaction independently in a second Testnet RPC/explorer;
- verify replay prevention and failure/recovery behavior using new test order IDs.

## 8. Explicit blockers

1. The ME Testnet gateway is deployed and migrations 0003 and 0004 are applied to the dedicated Testnet D1. The BSC inbox code is implemented but its dedicated Worker is not deployed. The public indexed MsgSend sample confirms parser compatibility only; no ElsGlobal deposit has been tested.
2. The current public checkout remains Mainnet-only. The new gateway requires a separate ME Testnet deposit address and does not alter the checkout.
3. The HMAC-authenticated handoff code is implemented, but `TESTNET_PAYOUT_INTENT_URL` is not configured and the BSC inbox Worker is not deployed. No live handoff has been tested.
4. The BSC inbox is designed to share the dedicated Testnet D1 and bind intents to immutable ME Testnet orders, but this route has not yet been deployed or exercised against a live request.
5. No disposable Testnet signer/secret has been configured; none should be requested in chat or committed to the repository.
6. No dedicated payout Worker deployment has been performed.

This was the blocker snapshot when the original plan was drafted. The implementation and current deployment state have since changed; see Section 10 for the authoritative operational update. The MEC → USDT end-to-end flow remains **NOT READY** until the live BSC inbox handoff is deployed and verified. A successful RPC check, CI run, or isolated token payout alone is not sufficient evidence.

## 9. Non-goals and safety boundaries

- Do not change the production MEC Worker, production D1, production treasury, or Mainnet token configuration.
- Do not enable `LIVE_VERIFICATION_ENABLED`, `payout_enabled`, or any Mainnet signing path.
- Do not add private keys, admin tokens, API keys, raw signed transactions, or other secrets to source control, logs, or chat.
- Do not deploy or broadcast a transaction as part of this planning work.
- Do not describe the test token as redeemable USDT or this workflow as a DEX swap.


## 10. Operational status update — 2026-12-14

This section supersedes earlier deployment/configuration statements in Sections 2, 4, and 8 where those statements conflict with the verified operational state below.

### Completed since the original plan was written

- The dedicated ME Testnet gateway Worker `elsglobal-me-testnet-order-gateway` has been deployed at `https://elsglobal-me-testnet-order-gateway.ekaslhantue.workers.dev`.
- Its health endpoint reports chain ID `mechain_400-1`, mode `testnet-only`, and `payoutBroadcastEnabled: false`.
- Dedicated D1 `elsglobal-bsc-testnet-payout-db` has migrations `0003_me_testnet_order_intents.sql` and `0004_keep_queued_me_orders_active.sql` applied remotely. Migration 0004 was preceded by read-only checks showing zero duplicate active senders and no active orders. Post-apply verification confirmed no pending migrations, absence of the old index, and presence of the new unique index covering `AWAITING_MEC`, `MEC_VERIFIED`, `PAYOUT_QUEUED`, and `REVIEW`.
- The gateway admin token and ME Testnet payout HMAC secret have been set as Worker secrets on the ME gateway. Secret values are not stored in this repository.
- The deployed admin route was reached with authentication; an intentionally invalid order ID was rejected with HTTP 400 (`order_id_invalid`). No order was created.
- GitHub Actions completed the isolated Worker test suite with 253 passing tests and zero failures. The Testnet isolation workflow also succeeded with 253 passing tests and zero failures; its dependency audit reported zero vulnerabilities. The latest code/test commit passed both workflows on 2026-12-14 (run #688 and run #277). The subsequent `c137ab4` change is documentation-only.
- The read-only ME Testnet smoke check reached both official endpoints and verified chain ID `mechain_400-1`. A public indexed `MsgSend` sample passed the transaction-format verifier. This is parser compatibility evidence only, not an ElsGlobal deposit.
- Additional inbox hardening requires `sourceAmountBaseUnits`, `sourceHeight`, and `amountBaseUnits` to arrive as decimal strings; numeric JSON values are rejected to prevent precision loss or ambiguous canonicalization. CI covers these rejections.
- ME Testnet admin order creation now applies the same strict decimal-string rule to expected MEC and locked USDT base units before storing values, preventing numeric JSON inputs from being silently rounded. The shared verifier comment was also corrected to reflect its actual use by both Testnet services.
- The full HMAC helper was inspected. Sender and receiver use HMAC-SHA256 over timestamp, nonce, and exact raw request body. The receiver enforces a five-minute timestamp window and persists consumed nonces in D1.

### Remaining blockers

- The dedicated BSC Testnet payout Worker `elsglobal-bsc-testnet-payout` has **not** been deployed.
- `TESTNET_PAYOUT_INTENT_URL` is not configured on the ME gateway, so it cannot yet deliver a payout intent.
- The same HMAC secret has not been confirmed/configured on a BSC Worker. The secret value must never be copied into source control or chat.
- No BSC Testnet signer key has been configured, and no payout has been authorized.
- Cloudflare Git integration reported a failed preview build for `elsglobal-harbor-demo` on documentation commit `c137ab4` (build `48058fa1-a1f3-4e71-a6f6-cb14b8bfee9c`); no deployment occurred. This is separate from the passing GitHub Actions workflows and the deployed ME Testnet gateway. The failure log has not yet been reviewed, so its cause is unknown.
- No real ME Testnet order or deposit has been created. No MEC or BSC token transaction has been sent.
- The public ElsGlobal checkout remains on its existing Mainnet path and is not connected to this Testnet gateway.

### Safe next stage

The BSC internal inbox route is separate from the administrative payout route. It validates the HMAC request, binds every field to the immutable ME Testnet order in the shared dedicated D1, independently re-verifies the ME Testnet transfer, and writes only a `QUEUED` intent. It does not create an executable payout request, sign, or broadcast.

A future inbox-only deployment could be considered without configuring the BSC signer, but it still requires a dedicated BSC Worker deployment, the matching HMAC secret, the ME Testnet deposit-address binding, and the internal intent URL. Those deployment and secret changes are not performed by this plan.

**Readiness remains NOT READY for end-to-end MEC → USDT payout.** A deployed ME gateway, successful CI, an applied D1 migration, or a queued intent is not proof that BSC payout is connected or operational. Keep this PR in draft; do not merge or deploy the BSC payout Worker as part of this documentation update.


## 11. Superseding deployment status — 2026-12-14

This section supersedes any earlier statements in this plan that the dedicated BSC Testnet Worker was not deployed or that the ME-to-BSC intent URL/HMAC configuration was absent.

- Dedicated ME Hub Testnet gateway Worker `elsglobal-me-testnet-order-gateway` is deployed.
- Dedicated BSC Testnet inbox/payout Worker `elsglobal-bsc-testnet-payout` is deployed to its isolated Worker URL.
- The dedicated D1 database is `elsglobal-bsc-testnet-payout-db`; migrations 0003 and 0004 are applied and were verified remotely.
- The ME gateway's `TESTNET_PAYOUT_INTENT_URL` secret is configured to the dedicated BSC Testnet inbox endpoint.
- The same freshly generated HMAC secret is configured on both Workers. Secret values are never stored in this repository or shared in logs/chat.
- The dedicated ME Testnet deposit address and gateway admin token are configured as Worker secrets/values; the BSC inbox's ME deposit address is configured.
- The inbox only authenticates and queues a verified intent. `TESTNET_PAYOUT_ENABLED=false`; no BSC signer key is configured; no signing or broadcast is enabled.
- CI for the current PR head completed successfully: MEC-USDT isolated Worker tests run #690 and Testnet isolation checks run #279.
- The unauthenticated POST rejection check and a fresh post-deployment D1 row-count check remain outstanding. No valid signed handoff, real ME deposit, or BSC transfer has been performed. Public sample transaction parsing is not an ElsGlobal deposit.
- This deployment status does not authorize payout activation, signer setup, real transfers, Mainnet changes, or merging this draft PR.
