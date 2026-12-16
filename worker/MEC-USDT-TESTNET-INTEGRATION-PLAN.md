# MEC → USDT Testnet integration plan

> **Superseded:** this is a historical integration design. The current customer Testnet deployment is consolidated into one Worker. Follow [TESTNET-ONE-WORKER-ARCHITECTURE.md](./TESTNET-ONE-WORKER-ARCHITECTURE.md) instead. Do not follow the older two-Worker deployment steps below.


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

The dedicated BSC Testnet Worker is now deployed as a queue-only inbox. Actual token payout execution remains unauthorized and disabled; it requires a separate security review, signer provisioning, and explicit activation approval.

### Implemented ME Testnet order gateway and BSC authenticated intent inbox (both Workers deployed; payout execution disabled)

- `src/testnet/me-order-gateway.js` is a separate Worker entrypoint configured by `wrangler.me-testnet.toml`. It is not part of the current Mainnet MEC checkout Worker.
- Admin-only `POST /admin/me-testnet/orders` creates an immutable Testnet order with a fixed ME Testnet deposit address, expected sender, exact `umec` amount, EVM recipient, and locked USDT base units. It is idempotent by order ID + idempotency key, enforces a 100 USDT Testnet cap, and allows only one unresolved active order per sender to avoid deposit ambiguity, including after the payout intent is queued.
- Admin-only `POST /admin/me-testnet/orders/{orderId}/verify` accepts only a transaction hash. The gateway independently reads the ME Testnet REST transaction and RPC status, requiring a successful single `MsgSend`, exact sender, deposit address, `umec` amount, ME Testnet chain ID, and minimum three-block confirmation depth.
- Successful deposits move the order to `MEC_VERIFIED`. The gateway then signs a narrow service-to-service payout-intent payload using HMAC-SHA256, timestamp, and a unique nonce. If the downstream service is not configured or unavailable, the order remains `MEC_VERIFIED` and can retry delivery; no payout is lost or silently repeated.
- The BSC Testnet Worker exposes `POST /internal/testnet/mec-payout-intents`. It verifies the HMAC signature (five-minute timestamp window), binds every field to the immutable `MEC_VERIFIED` order row in the shared Testnet D1, consumes the nonce in D1 to prevent replay, independently re-verifies the ME Testnet transaction, and persists a unique `QUEUED` intent.
- The internal inbox does **not** create a row in `testnet_payout_requests`, does not call the signer, and does not sign or broadcast BSC transactions. A queued intent is evidence for a later, separate review—not an executable payout.

#### Live HMAC connectivity probe (no order or funds)

- The gateway exposes an admin-authenticated `POST /admin/me-testnet/hmac-probe` diagnostic. It signs a random one-time probe challenge with the configured HMAC secret and sends it only to the pinned BSC Testnet inbox host/path.
- The inbox exposes `POST /internal/testnet/hmac-probe`. It verifies the same HMAC format and five-minute timestamp window, consumes the nonce in the shared Testnet D1, and returns the matching challenge ID.
- The probe creates no ME order, no payout intent, no payout request, and no token transaction. Replaying the same signed probe is rejected by the nonce table.
- The gateway rejects any configured handoff URL whose scheme, host, port, path, query, or fragment differs from the dedicated BSC Testnet inbox endpoint. This prevents a configuration error from sending signed order payloads and the shared HMAC credential to an arbitrary HTTPS destination.
- Automated tests cover both Workers' probe handlers, matching challenge response, invalid signatures, replay rejection, admin authentication, and zero business-record creation. A live probe can be run only after both dedicated Workers are updated; its successful response proves the deployed shared HMAC secret matches and the service route is reachable, but it does not prove a real ME deposit or payout.
- Migration `0003_me_testnet_order_intents.sql` creates isolated order, queued-intent, and replay-nonce tables in the dedicated Testnet D1 and has been applied remotely. Migration `0004_keep_queued_me_orders_active.sql` subsequently extended the unique sender lock through `PAYOUT_QUEUED` and `REVIEW`; its remote application is recorded in Section 10 below.
- `wrangler.me-testnet.toml` points only to the dedicated Testnet D1 and official ME Testnet endpoints. The dedicated ME Testnet deposit address and gateway admin/HMAC secrets are configured on the deployed ME gateway. `TESTNET_PAYOUT_INTENT_URL` is configured as a Worker secret pointing to the dedicated BSC Testnet inbox. The matching HMAC secret is configured on both Workers; values are never committed.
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

## 8. Remaining operational blockers (verified 2026-12-14)

1. A successful signed service-to-service handoff has not been exercised because no valid ME Testnet order or deposit exists. Do not create a valid order or send MEC solely to test this without separate explicit approval.
2. The BSC inbox is queue-only. No signer key is configured, `TESTNET_PAYOUT_ENABLED=false`, and no signing or broadcast has been enabled. Actual token payout execution requires a separate security review and explicit authorization.
3. The public checkout remains Mainnet-only and is not connected to this Testnet gateway. No production/Mainnet changes are part of this work.

### Completed operational checks

- HMAC secret was freshly configured on both dedicated Workers; secret values are not stored in source control or chat.
- An unauthenticated POST to the deployed BSC inbox returned HTTP 401.
- A post-check D1 query returned zero rows in `me_testnet_orders`, `me_testnet_payout_intents`, and `me_testnet_service_nonces`.
- These checks prove unauthenticated rejection and a clean database only. They do not prove a valid signed handoff, a real ME deposit, or a BSC transfer.

The MEC → USDT flow remains **NOT READY FOR REAL PAYOUTS**. Successful CI, RPC checks, deployed Workers, or a queued intent do not establish a completed end-to-end payout. No real MEC deposit or BSC transfer has been made.

## 9. Non-goals and safety boundaries

- Do not change the production MEC Worker, production D1, production treasury, or Mainnet token configuration.
- Do not enable `LIVE_VERIFICATION_ENABLED`, `payout_enabled`, or any Mainnet signing path.
- Do not add private keys, admin tokens, API keys, raw signed transactions, or other secrets to source control, logs, or chat.
- Do not deploy or broadcast a transaction as part of this planning work.
- Do not describe the test token as redeemable USDT or this workflow as a DEX swap.


## 10. Historical operational status — superseded

This section records the earlier 2026-12-14 deployment checkpoint and is retained only for audit history. Its statements that the BSC inbox was not deployed, the intent URL/HMAC were not configured, and the unauthenticated/D1 checks were still pending are superseded by Section 11 and the completed operational checks in Section 8. Do not use this historical checkpoint as the current deployment status.

## 11. Current deployment and operational status — 2026-12-14

- Dedicated ME Hub Testnet gateway Worker `elsglobal-me-testnet-order-gateway` is deployed.
- Dedicated BSC Testnet inbox Worker `elsglobal-bsc-testnet-payout` is deployed to its isolated Worker URL.
- Dedicated D1 `elsglobal-bsc-testnet-payout-db` has migrations 0003 and 0004 applied and verified remotely.
- The ME gateway's `TESTNET_PAYOUT_INTENT_URL` points to the dedicated BSC Testnet inbox.
- The same freshly generated HMAC secret is configured on both Workers. Secret values are never stored in this repository, logs, or chat.
- The dedicated ME Testnet deposit address, gateway admin token, and BSC inbox ME deposit-address binding are configured.
- The BSC inbox authenticates and queues verified intents only. `TESTNET_PAYOUT_ENABLED=false`; no signer key is configured; no signing or broadcast is enabled.
- Current PR-head CI passed: MEC-USDT isolated Worker tests run #699 and Testnet isolation checks run #288.
- The deployed inbox rejected an unauthenticated POST with HTTP 401.
- The post-check D1 query returned zero rows in `me_testnet_orders`, `me_testnet_payout_intents`, and `me_testnet_service_nonces`.
- No valid signed handoff, real ME Testnet deposit, or BSC transfer has been performed. Public sample transaction parsing is not an ElsGlobal deposit.
- Additional fail-closed hardening: the ME Testnet verifier accepts only transaction result code `0` (number or canonical string); missing, null, empty, boolean, and non-zero values are rejected. Regression tests cover malformed result codes; both CI workflows passed on commit `984d127152ee304007d791875a9c4c54f4961396`.
- Retry-path regression coverage: if the ME gateway verifies a deposit but the BSC inbox is temporarily unavailable, the order remains `MEC_VERIFIED` and can retry delivery; after a valid `QUEUED` response it transitions to `PAYOUT_QUEUED`. The test verifies a fresh HMAC nonce/signature on retry. MEC-USDT isolated Worker tests and Testnet isolation checks both passed on commit `faeea158a0552ab264d3d8d18c91903c25a6eb08`.
- Queue-state race hardening: after the inbox acknowledges `QUEUED`, the ME gateway now checks the conditional D1 update result and rereads the authoritative order row before reporting `PAYOUT_QUEUED`. If a concurrent review/state change prevents the transition, it returns `409 order_payout_queue_state_conflict` instead of falsely reporting success. A regression test simulates a concurrent `REVIEW` decision during handoff.
- Cross-service queue quarantine: both Workers share the isolated Testnet D1. If the ME order changes to `REVIEW` during the handoff race after the inbox has inserted a `QUEUED` intent, the ME gateway now conditionally changes that matching intent to `REVIEW` as well. This avoids leaving a queued intent detached from an order under manual review. A regression test asserts both records enter `REVIEW`.
- Downstream review reconciliation: if the inbox returns a matching `REVIEW` status, the ME gateway now transitions the matching `MEC_VERIFIED` order to `REVIEW` and returns HTTP 409 for manual handling. A repeat verification of an already `PAYOUT_QUEUED` order now checks the shared inbox intent first; if that intent has since moved to `REVIEW`, the ME order is also moved to `REVIEW`. Missing or mismatched intent state fails closed instead of returning a stale queued success. Regression coverage includes explicit review propagation and later queued-to-review reconciliation.
- Lost-response recovery integration test: the BSC inbox is allowed to persist a `QUEUED` intent while the gateway's HTTP response is deliberately dropped. The ME order remains `MEC_VERIFIED`; a subsequent verification sends a fresh HMAC nonce, receives the existing intent idempotently, and advances the order to `PAYOUT_QUEUED` without creating a duplicate intent. This is a mocked cross-Worker/D1 integration test; it does not use a live order or deposit.
- This status does not authorize payout activation, signer setup, real transfers, Mainnet changes, or merging this draft PR.

**Readiness: NOT READY FOR REAL PAYOUTS.**


## Review quarantine hardening — repository update (2026-12-14)

- The ME gateway now confirms the authoritative order row has the matching source transaction hash, status REVIEW, and payout_intent_status REVIEW before claiming downstream review reconciliation succeeded. A partial or conflicting update returns HTTP 409.
- Added isolated regression coverage for a failed downstream-review order update.
- Added Testnet migration 0005_quarantine_reviewed_me_intents.sql with two D1 triggers. One quarantines an existing QUEUED intent when its ME order enters REVIEW; the other prevents a late intent insert from remaining QUEUED if the matching order is already in REVIEW. Both race orderings are covered by SQLite migration tests.
- Deployment status: migration 0005 is committed to the PR branch only and has NOT been applied to the remote D1. The existing Testnet Workers were not deployed or changed by this repository update. Do not treat the trigger protection as active in the deployed database until a separately authorized migration application is performed.
- Payout execution remains disabled; no signer setup, token transfer, or Mainnet change was performed.
- Read-only payout status access is now separated from signer validation. An unsigned or terminal request can be inspected without a signer; a signed request reports its persisted status/hash but is not cryptographically inspected or finalized until the dedicated Testnet signer is configured. Create and rebroadcast paths still require a valid signer and remain blocked while `TESTNET_PAYOUT_ENABLED=false`.
- Regression tests cover unsigned status lookup without a signer, safe visibility of signed-request state without attempting receipt inspection, and rejection of invalid signer material before payout creation can claim a request.

## 12. Live Worker smoke checkpoint — 2026-12-14

- Added `.github/workflows/testnet-live-worker-smoke.yml` to perform read-only/negative checks against the deployed dedicated Workers from GitHub-hosted runners.
- On branch commit `dd2023612bb3b1029de09431574180a98abbc61b`, the push run and pull-request run both passed:
  - Push run: [49237762269](https://github.com/adasatudua950-sys/elsglobal-harbor-demo/actions/runs/49237762269).
  - Pull-request run: [49237768713](https://github.com/adasatudua950-sys/elsglobal-harbor-demo/actions/runs/49237768713).
  - Testnet isolation run: [49237768693](https://github.com/adasatudua950-sys/elsglobal-harbor-demo/actions/runs/49237768693).
  - MEC-USDT isolated Worker test run: [49237768643](https://github.com/adasatudua950-sys/elsglobal-harbor-demo/actions/runs/49237768643).
- The live workflow verified the ME gateway health response (`mechain_400-1`, `testnet-only`, `payoutBroadcastEnabled=false`), confirmed unauthenticated ME order creation returns HTTP 401, and confirmed an unauthenticated BSC inbox request returns HTTP 401. No order or intent was created by these requests.
- Source/test audit confirms local mocked coverage for valid HMAC verification, timestamp validation, nonce replay rejection, immutable-order matching, independent ME transaction verification, queue idempotency, and no-sign/no-broadcast behavior. These are CI fixture tests, not proof of a successful authenticated request between the deployed Workers.
- **Next live integration gate remains blocked by the absence of an authorized valid ME Testnet order and matching real deposit.** A valid signed handoff cannot be demonstrated merely by sending an arbitrary HMAC payload: the inbox requires an immutable verified source-order row and independently verifies the ME transaction against the chain. Do not create a valid order or send MEC solely to make this test pass without separate explicit approval.
- The live smoke checks do not prove the deployed HMAC secret pair, authenticated gateway-to-inbox delivery, remote D1 state transitions under a real order, or a BSC payout. Payout execution remains disabled, no signer is configured, and no transfer was made.
- PR #25 remains draft and unmerged. Migration 0005 remains committed to this branch but is not applied to remote D1; no production/Mainnet resources were changed.

### HMAC boundary regression coverage — 2026-12-14

- Extended the inbox test helper so test fixtures can vary the signed timestamp and the exact body used to calculate the signature.
- Added regression tests proving that expired and future-dated requests outside the five-minute acceptance window are rejected before nonce consumption.
- Added a body-tampering test proving that a request body different from the signed bytes is rejected before any nonce or intent row is written.
- The first CI run exposed a boundary-test fixture issue: a timestamp only 1 ms beyond the allowed skew could become exactly 300,000 ms old while the test was executing. The future-dated fixture was moved 10 seconds outside the boundary; no production authentication policy was weakened.
- Final commit: `a4380ca1d92704b4c97cde5fd1e86e0fad2026af`.
- Push workflows passed: MEC-USDT isolated Worker tests [49238647672](https://github.com/adasatudua950-sys/elsglobal-harbor-demo/actions/runs/49238647672) and Testnet isolation [49238647693](https://github.com/adasatudua950-sys/elsglobal-harbor-demo/actions/runs/49238647693).
- Pull-request workflows passed: MEC-USDT isolated Worker tests [49238654571](https://github.com/adasatudua950-sys/elsglobal-harbor-demo/actions/runs/49238654571), live Worker smoke [49238654551](https://github.com/adasatudua950-sys/elsglobal-harbor-demo/actions/runs/49238654551), and Testnet isolation [49238654480](https://github.com/adasatudua950-sys/elsglobal-harbor-demo/actions/runs/49238654480).
- These are automated tests using test-only secrets and mocked D1/ME responses. They do not prove that the deployed Workers share the same live HMAC secret or that a real authenticated order/deposit has been processed.
