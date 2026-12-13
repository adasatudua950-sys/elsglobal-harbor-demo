import test from "node:test";
import assert from "node:assert/strict";
import {
  TestnetPayoutOrchestratorSimulation,
  TESTNET_SIMULATION_POLICY
} from "../src/testnet/mec-payout-orchestrator-sim.js";

const intent = {
  payload: {
    requestId: "mec-order-ORD-SIM-1001",
    recipient: "0x1111111111111111111111111111111111111111",
    amount: "10.07"
  },
  evidence: {
    sourceOrderId: "ORD-SIM-1001",
    sourceNetwork: "mechain_400-1",
    sourceTransferHashes: ["a".repeat(64), "b".repeat(64)],
    verifiedMecBaseUnits: "1040000",
    lockedUsdtBaseUnits: "10070000000000000000"
  },
  destination: { chainId: 97, tokenSymbol: "USDT", simulationOnly: true }
};

const txHash = "0x" + "c".repeat(64);
const receipt = (overrides = {}) => ({
  chainId: 97,
  txHash,
  tokenAddress: TESTNET_SIMULATION_POLICY.tokenAddress,
  recipient: intent.payload.recipient,
  amount: intent.payload.amount,
  status: 1,
  canonical: true,
  confirmations: 3,
  ...overrides
});

test("simulation policy is explicitly non-signing, non-broadcasting, and non-persistent", () => {
  assert.deepEqual(TESTNET_SIMULATION_POLICY, {
    chainId: 97,
    tokenAddress: "0x337610d27c682E347C9cD60BD4b3b107C9d34dDd",
    minimumConfirmations: 3,
    broadcastsTransactions: false,
    signsTransactions: false,
    persistsToD1: false
  });
});

test("same order submitted twice returns the original single payout claim", () => {
  const sim = new TestnetPayoutOrchestratorSimulation();
  const first = sim.createOrGet(intent);
  const second = sim.createOrGet(intent);
  assert.equal(first.created, true);
  assert.equal(second.created, false);
  assert.equal(first.request.requestId, second.request.requestId);
  assert.equal(second.request.status, "PREPARING");
});

test("concurrent duplicate submissions create only one in-memory payout claim", async () => {
  const sim = new TestnetPayoutOrchestratorSimulation();
  const results = await Promise.all([
    Promise.resolve().then(() => sim.createOrGet(intent)),
    Promise.resolve().then(() => sim.createOrGet(intent))
  ]);
  assert.equal(results.filter((item) => item.created).length, 1);
  assert.equal(results.filter((item) => !item.created).length, 1);
});

test("reusing an order request ID with changed recipient, amount, or evidence is rejected", () => {
  const sim = new TestnetPayoutOrchestratorSimulation();
  sim.createOrGet(intent);
  for (const changed of [
    { ...intent, payload: { ...intent.payload, recipient: "0x2222222222222222222222222222222222222222" } },
    { ...intent, payload: { ...intent.payload, amount: "10.08" } },
    { ...intent, evidence: { ...intent.evidence, sourceTransferHashes: ["d".repeat(64)] } }
  ]) {
    assert.throws(() => sim.createOrGet(changed), /request_id_payload_conflict/);
  }
});

test("a second distinct payout is blocked while the first request is unresolved", () => {
  const sim = new TestnetPayoutOrchestratorSimulation();
  sim.createOrGet(intent);
  const other = {
    ...intent,
    payload: { ...intent.payload, requestId: "mec-order-ORD-SIM-1002" },
    evidence: { ...intent.evidence, sourceOrderId: "ORD-SIM-1002", sourceTransferHashes: ["e".repeat(64)] }
  };
  assert.throws(() => sim.createOrGet(other), /another_testnet_payout_is_in_progress/);
});

test("pre-broadcast failure is terminal and a new order can proceed", () => {
  const sim = new TestnetPayoutOrchestratorSimulation();
  sim.createOrGet(intent);
  const failed = sim.markPreBroadcastFailure(intent.payload.requestId);
  assert.equal(failed.status, "FAILED");
  const other = {
    ...intent,
    payload: { ...intent.payload, requestId: "mec-order-ORD-SIM-1002" },
    evidence: { ...intent.evidence, sourceOrderId: "ORD-SIM-1002", sourceTransferHashes: ["e".repeat(64)] }
  };
  assert.equal(sim.createOrGet(other).created, true);
});

test("signed transaction cannot be marked failed merely because broadcast status is uncertain", () => {
  const sim = new TestnetPayoutOrchestratorSimulation();
  sim.createOrGet(intent);
  sim.markSigned(intent.payload.requestId, txHash);
  assert.throws(
    () => sim.markPreBroadcastFailure(intent.payload.requestId),
    /signed_or_submitted_payout_cannot_be_failed_automatically/
  );
});

test("ambiguous submitted result remains REVIEW and blocks another payout", () => {
  const sim = new TestnetPayoutOrchestratorSimulation();
  sim.createOrGet(intent);
  sim.markSigned(intent.payload.requestId, txHash);
  sim.markSubmitted(intent.payload.requestId, txHash);
  const review = sim.markReview(intent.payload.requestId, "rpc_timeout_after_broadcast");
  assert.equal(review.status, "REVIEW");
  assert.equal(sim.createOrGet(intent).request.status, "REVIEW");
  const other = {
    ...intent,
    payload: { ...intent.payload, requestId: "mec-order-ORD-SIM-1002" },
    evidence: { ...intent.evidence, sourceOrderId: "ORD-SIM-1002", sourceTransferHashes: ["e".repeat(64)] }
  };
  assert.throws(
    () => sim.createOrGet(other),
    /previous_testnet_payout_requires_reconciliation/
  );
});

test("transaction hash cannot be reused by a different payout request", () => {
  const sim = new TestnetPayoutOrchestratorSimulation();
  sim.createOrGet(intent);
  sim.markSigned(intent.payload.requestId, txHash);
  sim.markSubmitted(intent.payload.requestId, txHash);
  sim.confirm(intent.payload.requestId, receipt());
  const other = {
    ...intent,
    payload: { ...intent.payload, requestId: "mec-order-ORD-SIM-1002" },
    evidence: { ...intent.evidence, sourceOrderId: "ORD-SIM-1002", sourceTransferHashes: ["e".repeat(64)] }
  };
  sim.createOrGet(other);
  assert.throws(
    () => sim.markSigned(other.payload.requestId, txHash),
    /transaction_hash_already_used/
  );
});

test("confirmation requires matching chain, token, transaction, recipient, amount, and finality", () => {
  const sim = new TestnetPayoutOrchestratorSimulation();
  sim.createOrGet(intent);
  sim.markSigned(intent.payload.requestId, txHash);
  sim.markSubmitted(intent.payload.requestId, txHash);
  const invalidReceipts = [
    receipt({ chainId: 56 }),
    receipt({ txHash: "0x" + "d".repeat(64) }),
    receipt({ tokenAddress: "0x2222222222222222222222222222222222222222" }),
    receipt({ recipient: "0x2222222222222222222222222222222222222222" }),
    receipt({ amount: "10.08" }),
    receipt({ status: 0 }),
    receipt({ canonical: false }),
    receipt({ confirmations: 2 })
  ];
  for (const invalid of invalidReceipts) {
    assert.throws(() => sim.confirm(intent.payload.requestId, invalid));
    assert.equal(sim.get(intent.payload.requestId).status, "SUBMITTED");
  }
  const confirmed = sim.confirm(intent.payload.requestId, receipt());
  assert.equal(confirmed.status, "CONFIRMED");
  assert.equal(sim.get(intent.payload.requestId).status, "CONFIRMED");
});

test("confirmation cannot be repeated from a terminal state", () => {
  const sim = new TestnetPayoutOrchestratorSimulation();
  sim.createOrGet(intent);
  sim.markSigned(intent.payload.requestId, txHash);
  sim.confirm(intent.payload.requestId, receipt());
  assert.throws(
    () => sim.confirm(intent.payload.requestId, receipt()),
    /payout_not_pending_confirmation/
  );
});


test("payout intent requires the expected BSC Testnet destination and complete MEC evidence", () => {
  const sim = new TestnetPayoutOrchestratorSimulation();
  const badChain = { ...intent, destination: { ...intent.destination, chainId: 56 } };
  const badNetwork = { ...intent, evidence: { ...intent.evidence, sourceNetwork: "me-chain" } };
  const missingSimulationMarker = { ...intent, destination: { ...intent.destination, simulationOnly: false } };
  const missingAmountEvidence = { ...intent, evidence: { ...intent.evidence, lockedUsdtBaseUnits: "0" } };
  for (const candidate of [badChain, badNetwork, missingSimulationMarker, missingAmountEvidence]) {
    assert.throws(() => sim.createOrGet(candidate), /payout_intent_invalid/);
  }
});


test("REVIEW can only reconcile to CONFIRMED with matching finalized receipt evidence", () => {
  const sim = new TestnetPayoutOrchestratorSimulation();
  sim.createOrGet(intent);
  sim.markSigned(intent.payload.requestId, txHash);
  sim.markSubmitted(intent.payload.requestId, txHash);
  sim.markReview(intent.payload.requestId, "rpc_timeout_after_broadcast");
  assert.throws(
    () => sim.reconcileReviewWithReceipt(intent.payload.requestId, receipt({ recipient: "0x2222222222222222222222222222222222222222" })),
    /receipt_recipient_mismatch/
  );
  assert.equal(sim.get(intent.payload.requestId).status, "REVIEW");
  const resolved = sim.reconcileReviewWithReceipt(intent.payload.requestId, receipt());
  assert.equal(resolved.status, "CONFIRMED");
  assert.equal(sim.get(intent.payload.requestId).status, "CONFIRMED");
});

test("REVIEW without a persisted signed transaction cannot be cleared by receipt reconciliation", () => {
  const sim = new TestnetPayoutOrchestratorSimulation();
  sim.createOrGet(intent);
  sim.markReview(intent.payload.requestId, "preparation_ambiguous");
  assert.throws(
    () => sim.reconcileReviewWithReceipt(intent.payload.requestId, receipt()),
    /review_requires_existing_signed_transaction/
  );
  assert.equal(sim.get(intent.payload.requestId).status, "REVIEW");
});


test("ME source transfer hashes cannot be replayed against a different order", () => {
  const sim = new TestnetPayoutOrchestratorSimulation();
  sim.createOrGet(intent);
  sim.markSigned(intent.payload.requestId, txHash);
  sim.confirm(intent.payload.requestId, receipt());
  const other = {
    ...intent,
    payload: { ...intent.payload, requestId: "mec-order-ORD-SIM-1002" },
    evidence: { ...intent.evidence, sourceOrderId: "ORD-SIM-1002" }
  };
  assert.throws(
    () => sim.createOrGet(other),
    /source_transfer_hash_already_used/
  );
});


test("simulated USDT amount must exactly match locked 18-decimal base units", () => {
  const sim = new TestnetPayoutOrchestratorSimulation();
  const mismatchedQuote = { ...intent, payload: { ...intent.payload, amount: "10.08" } };
  const excessPrecision = { ...intent, payload: { ...intent.payload, amount: "10.0700000000000000001" } };
  const aboveCap = {
    ...intent,
    payload: { ...intent.payload, amount: "100.000000000000000001" },
    evidence: { ...intent.evidence, lockedUsdtBaseUnits: "100000000000000000001" }
  };
  assert.throws(() => sim.createOrGet(mismatchedQuote), /payout_amount_locked_quote_mismatch/);
  assert.throws(() => sim.createOrGet(excessPrecision), /payout_amount_invalid/);
  assert.throws(() => sim.createOrGet(aboveCap), /payout_amount_exceeds_testnet_limit/);
});


test("replaying a confirmed order returns the same terminal result and never creates a second payout", () => {
  const sim = new TestnetPayoutOrchestratorSimulation();
  sim.createOrGet(intent);
  sim.markSigned(intent.payload.requestId, txHash);
  sim.confirm(intent.payload.requestId, receipt());
  const replay = sim.createOrGet(intent);
  assert.equal(replay.created, false);
  assert.equal(replay.request.status, "CONFIRMED");
  assert.equal(replay.request.txHash, txHash);
});

test("replaying a failed order returns FAILED and does not silently reopen payout", () => {
  const sim = new TestnetPayoutOrchestratorSimulation();
  sim.createOrGet(intent);
  sim.markPreBroadcastFailure(intent.payload.requestId);
  const replay = sim.createOrGet(intent);
  assert.equal(replay.created, false);
  assert.equal(replay.request.status, "FAILED");
});
