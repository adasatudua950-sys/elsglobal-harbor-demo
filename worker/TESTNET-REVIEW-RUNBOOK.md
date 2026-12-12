# BSC Testnet payout REVIEW reconciliation runbook

This runbook applies only to `elsglobal-bsc-testnet-payout`, chain ID 97,
and its dedicated Testnet D1 database. It is not a procedure for Mainnet funds.

## Safety rule

`REVIEW` means the Worker cannot prove the payout outcome. It is a deliberate
stop state. It blocks every new payout through the Worker and the migration
0002 unique index. Never delete the row, change its status to `FAILED`, clear
its transaction fields, or drop the unique index just to resume testing.

Do not paste private keys, raw signed transactions, admin tokens, or other
secrets into tickets, chat, logs, or this repository.

## Preserve evidence first

1. Stop sending new payout requests. Do not retry with a new request ID.
2. Record the request ID, status, error code, recipient, amount base units,
   transaction hash (if present), and timestamps from the Testnet D1 row.
   Do not export or share `raw_signed_tx`.
3. Preserve a read-only copy/export of the relevant D1 row and current schema.
   Do not modify the row during evidence collection.
4. Confirm the configured network is BNB Smart Chain Testnet (chain ID 97)
   and the configured token contract is the pinned Testnet USDT address in
   `wrangler.testnet.toml`. Do not use Mainnet explorers or token addresses.

## Independently establish the chain outcome

Use an independent, trusted BSC Testnet RPC/explorer in addition to the
Worker's configured RPC. Check the exact transaction hash when one exists.
Do not treat a missing receipt from one RPC, a timeout, a nonce error, or an
explorer indexing delay as proof that no transfer occurred.

For a transaction to qualify as a successful payout, independently verify
all of the following against the same canonical transaction and receipt:

- chain ID is 97;
- transaction hash equals the hash recorded for the request;
- sender equals the dedicated Testnet signer address;
- destination is the pinned Testnet USDT contract;
- transaction value is zero and calldata is the ERC-20 `transfer` call;
- decoded recipient and integer token amount exactly match the D1 request;
- receipt status is explicitly successful;
- the receipt contains the matching `Transfer` event emitted by the pinned
  token contract, with the expected sender, recipient, and amount;
- the receipt block is canonical and has at least the Worker's required
  three confirmations.

If the transaction reverted, verify the canonical receipt explicitly reports
failure. If the transaction hash is absent, do not infer that it was never
broadcast unless the preserved row proves both `tx_hash` and
`raw_signed_tx` are absent and the request never passed the pre-broadcast
persistence step. A PREPARING timeout with neither field is different from a
SIGNED/SUBMITTED or inconsistent row.

## Resolution decision

- **Proven successful transfer:** record the independent evidence and have an
  authorized operator reconcile the row to `CONFIRMED`, retaining the exact
  transaction hash and clearing stored signed bytes. Verify the update is
  compare-and-set against the original `REVIEW` status. Do not alter the
  recipient, amount, or transaction hash.
- **Proven canonical revert:** record the canonical failed receipt and have an
  authorized operator reconcile the row to `FAILED`, retaining the transaction
  hash and clearing stored signed bytes. Use a compare-and-set against
  `REVIEW`.
- **Proven never broadcast:** this conclusion is allowed only when the
  persisted evidence shows no transaction hash and no signed bytes, and the
  request could not have reached broadcast. Record why this is established
  before resolving the row as `FAILED`.
- **Anything ambiguous or contradictory:** leave the row in `REVIEW`, keep
  the payout lock, and escalate for independent technical review. Do not
  guess, retry with a fresh ID, or manually free the lock.

The current Worker intentionally has no API that changes a `REVIEW` row back
to an active state or silently releases the lock. Any database reconciliation
must be performed by an authorized operator only after the evidence above is
preserved and independently reviewed. Use a guarded update that matches the
request ID and current `REVIEW` status; inspect the affected-row count and
re-read the row afterward. Never issue a blanket update or delete.

## Resume testing

Resume only after the row has a justified terminal outcome, the evidence and
operator decision are recorded, and the D1 unique index from migration 0002
remains present. Start with a new request ID only after confirming there is no
unresolved payout. A CI pass is not evidence of a live deployment or transfer.
