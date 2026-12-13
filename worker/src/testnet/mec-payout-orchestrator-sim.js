// Deterministic orchestration model for local/CI tests only.
// This module deliberately has no D1, RPC, signer, fetch, or Worker dependency.
// It models the payout state machine; it never creates or broadcasts a transaction.

const ACTIVE = new Set(["PREPARING", "SIGNED", "SUBMITTED", "REVIEW"]);
const TX_HASH = /^0x[a-fA-F0-9]{64}$/;
const EVM_ADDRESS = /^0x[a-fA-F0-9]{40}$/;
const TESTNET_CHAIN_ID = 97;
const MIN_CONFIRMATIONS = 3;
const TESTNET_TOKEN = "0x337610d27c682E347C9cD60BD4b3b107C9d34dDd";

function sameAddress(a, b) {
  return typeof a === "string" && typeof b === "string" && a.toLowerCase() === b.toLowerCase();
}

function clone(value) {
  return structuredClone(value);
}

function amountToBaseUnits(amount) {
  if (typeof amount !== "string" || !/^(0|[1-9][0-9]*)(\.[0-9]{1,18})?$/.test(amount)) {
    throw new TypeError("payout_amount_invalid");
  }
  const [whole, fraction = ""] = amount.split(".");
  return BigInt(whole) * 10n ** 18n + BigInt((fraction + "0".repeat(18)).slice(0, 18));
}

function fingerprint(intent) {
  const payload = intent?.payload;
  const evidence = intent?.evidence;
  if (!payload || !evidence ||
      typeof payload.requestId !== "string" ||
      !/^mec-order-[A-Za-z0-9_-]{1,80}$/.test(payload.requestId) ||
      !EVM_ADDRESS.test(payload.recipient || "") ||
      typeof payload.amount !== "string" ||
      !/^(0|[1-9][0-9]*)(\.[0-9]+)?$/.test(payload.amount) ||
      !/[1-9]/.test(payload.amount) ||
      typeof evidence.sourceOrderId !== "string" ||
      evidence.sourceNetwork !== "mechain_400-1" ||
      !/^[1-9][0-9]*$/.test(String(evidence.verifiedMecBaseUnits || "")) ||
      !/^[1-9][0-9]*$/.test(String(evidence.lockedUsdtBaseUnits || "")) ||
      intent.destination?.chainId !== TESTNET_CHAIN_ID ||
      intent.destination?.tokenSymbol !== "USDT" ||
      intent.destination?.simulationOnly !== true ||
      !Array.isArray(evidence.sourceTransferHashes) ||
      evidence.sourceTransferHashes.length === 0 ||
      evidence.sourceTransferHashes.some((hash) => !/^[A-Fa-f0-9]{64}$/.test(hash))) {
    throw new TypeError("payout_intent_invalid");
  }
  const amountBaseUnits = amountToBaseUnits(payload.amount);
  if (amountBaseUnits <= 0n || amountBaseUnits > 100n * 10n ** 18n) {
    throw new RangeError("payout_amount_exceeds_testnet_limit");
  }
  if (amountBaseUnits !== BigInt(evidence.lockedUsdtBaseUnits)) {
    throw new Error("payout_amount_locked_quote_mismatch");
  }
  if (payload.requestId !== "mec-order-" + evidence.sourceOrderId) {
    throw new Error("payout_intent_order_binding_mismatch");
  }
  const hashes = evidence.sourceTransferHashes.map((hash) => hash.toUpperCase()).sort();
  if (new Set(hashes).size !== hashes.length) throw new Error("payout_intent_duplicate_source_hash");
  return JSON.stringify({
    requestId: payload.requestId,
    recipient: payload.recipient.toLowerCase(),
    amount: payload.amount,
    sourceOrderId: evidence.sourceOrderId,
    sourceTransferHashes: hashes,
    verifiedMecBaseUnits: String(evidence.verifiedMecBaseUnits),
    lockedUsdtBaseUnits: String(evidence.lockedUsdtBaseUnits),
    chainId: intent.destination?.chainId,
    tokenSymbol: intent.destination?.tokenSymbol
  });
}

/**
 * In-memory state-machine simulator. Do not import this into a deployed Worker.
 * All inputs/results are fixtures; no transaction is signed or sent.
 */
export class TestnetPayoutOrchestratorSimulation {
  #requests = new Map();
  #txHashes = new Map();
  #sourceHashes = new Map();

  createOrGet(intent) {
    const requestId = intent?.payload?.requestId;
    if (typeof requestId !== "string" || !/^mec-order-[A-Za-z0-9_-]{1,80}$/.test(requestId)) {
      throw new TypeError("payout_intent_invalid");
    }
    const prior = this.#requests.get(requestId);
    if (prior) {
      let retryFingerprint;
      try {
        retryFingerprint = fingerprint(intent);
      } catch {
        throw new Error("request_id_payload_conflict");
      }
      if (prior.fingerprint !== retryFingerprint) throw new Error("request_id_payload_conflict");
      return { created: false, request: clone(prior) };
    }
    const key = fingerprint(intent);
    const normalizedSourceHashes = intent.evidence.sourceTransferHashes.map((hash) => hash.toUpperCase()).sort();
    for (const hash of normalizedSourceHashes) {
      const priorOrder = this.#sourceHashes.get(hash);
      if (priorOrder && priorOrder !== requestId) {
        throw new Error("source_transfer_hash_already_used");
      }
    }
    const active = [...this.#requests.values()].find((row) => ACTIVE.has(row.status));
    if (active) {
      throw new Error(active.status === "REVIEW"
        ? "previous_testnet_payout_requires_reconciliation"
        : "another_testnet_payout_is_in_progress");
    }
    const row = {
      requestId,
      sourceOrderId: intent.evidence.sourceOrderId,
      recipient: intent.payload.recipient,
      amount: intent.payload.amount,
      sourceTransferHashes: normalizedSourceHashes,
      fingerprint: key,
      status: "PREPARING",
      txHash: null,
      errorCode: null
    };
    this.#requests.set(requestId, row);
    for (const hash of normalizedSourceHashes) this.#sourceHashes.set(hash, requestId);
    return { created: true, request: clone(row) };
  }

  markSigned(requestId, txHash) {
    const row = this.#require(requestId);
    if (row.status !== "PREPARING") throw new Error("invalid_transition_to_SIGNED");
    if (!TX_HASH.test(String(txHash || ""))) throw new TypeError("transaction_hash_invalid");
    const normalized = txHash.toLowerCase();
    const usedBy = this.#txHashes.get(normalized);
    if (usedBy && usedBy !== requestId) throw new Error("transaction_hash_already_used");
    row.txHash = normalized;
    row.status = "SIGNED";
    this.#txHashes.set(normalized, requestId);
    return clone(row);
  }

  markSubmitted(requestId, txHash) {
    const row = this.#require(requestId);
    if (row.status !== "SIGNED") throw new Error("invalid_transition_to_SUBMITTED");
    if (!TX_HASH.test(String(txHash || "")) || row.txHash !== txHash.toLowerCase()) {
      throw new Error("submitted_transaction_hash_mismatch");
    }
    row.status = "SUBMITTED";
    return clone(row);
  }

  markReview(requestId, reason = "ambiguous_testnet_result") {
    const row = this.#require(requestId);
    if (!["PREPARING", "SIGNED", "SUBMITTED"].includes(row.status)) {
      throw new Error("invalid_transition_to_REVIEW");
    }
    row.status = "REVIEW";
    row.errorCode = String(reason).replace(/[^A-Za-z0-9_-]/g, "_").slice(0, 80);
    return clone(row);
  }

  markPreBroadcastFailure(requestId, reason = "simulated_prebroadcast_failure") {
    const row = this.#require(requestId);
    // Once a signed transaction exists, failure is ambiguous until reconciled.
    if (row.status !== "PREPARING" || row.txHash) {
      throw new Error("signed_or_submitted_payout_cannot_be_failed_automatically");
    }
    row.status = "FAILED";
    row.errorCode = String(reason).replace(/[^A-Za-z0-9_-]/g, "_").slice(0, 80);
    return clone(row);
  }

  confirm(requestId, receipt) {
    const row = this.#require(requestId);
    if (!["SIGNED", "SUBMITTED"].includes(row.status) || !row.txHash) {
      throw new Error("payout_not_pending_confirmation");
    }
    return this.#confirmRow(row, receipt);
  }

  // REVIEW is never cleared by retrying submission. It can only be reconciled
  // against a matching, independently supplied receipt fixture in this model.
  reconcileReviewWithReceipt(requestId, receipt) {
    const row = this.#require(requestId);
    if (row.status !== "REVIEW" || !row.txHash) {
      throw new Error("review_requires_existing_signed_transaction");
    }
    return this.#confirmRow(row, receipt);
  }

  #confirmRow(row, receipt) {
    if (!receipt || typeof receipt !== "object") throw new TypeError("receipt_required");
    if (Number(receipt.chainId) !== TESTNET_CHAIN_ID) throw new Error("receipt_chain_id_mismatch");
    if (String(receipt.txHash || "").toLowerCase() !== row.txHash) throw new Error("receipt_tx_hash_mismatch");
    if (!sameAddress(receipt.tokenAddress, TESTNET_TOKEN)) throw new Error("receipt_token_contract_mismatch");
    if (!sameAddress(receipt.recipient, row.recipient)) throw new Error("receipt_recipient_mismatch");
    if (receipt.amount !== row.amount) throw new Error("receipt_amount_mismatch");
    if (receipt.status !== 1 || receipt.canonical !== true ||
        !Number.isInteger(receipt.confirmations) || receipt.confirmations < MIN_CONFIRMATIONS) {
      throw new Error("receipt_not_finalized");
    }
    row.status = "CONFIRMED";
    row.errorCode = null;
    return clone(row);
  }

  get(requestId) {
    const row = this.#requests.get(requestId);
    return row ? clone(row) : null;
  }

  #require(requestId) {
    const row = this.#requests.get(requestId);
    if (!row) throw new Error("payout_request_not_found");
    return row;
  }
}

export const TESTNET_SIMULATION_POLICY = Object.freeze({
  chainId: TESTNET_CHAIN_ID,
  tokenAddress: TESTNET_TOKEN,
  minimumConfirmations: MIN_CONFIRMATIONS,
  broadcastsTransactions: false,
  signsTransactions: false,
  persistsToD1: false
});
