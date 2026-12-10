import { createLockedOrder } from "./order-logic.js";
import { isValidMeBech32Address } from "./me-address.js";
import { verifyBep20PayoutReceipt } from "./bsc-receipt-verifier.js";

// D1 persistence primitives for the isolated MEC -> USDT flow.
// The HTTP API may call quote persistence only behind ORDER_CREATE_TOKEN and
// a server-derived price. Live chain signing and payouts are separate and disabled.
// Never store secrets or private keys here.

const FIELD_COLUMNS = {
  orderId: "order_id",
  payoutRecipientAddress: "payout_recipient_address",
  expectedMeSenderAddress: "expected_me_sender_address",
  requestedMecBaseUnits: "requested_mec_base_units",
  feeMecBaseUnits: "fee_mec_base_units",
  expectedTotalMecBaseUnits: "expected_total_mec_base_units",
  lockedUsdtBaseUnits: "locked_usdt_base_units",
  lockedRate: "locked_rate",
  quoteCreatedAt: "quote_created_at"
};
const IMMUTABLE_FIELDS = Object.keys(FIELD_COLUMNS);

function requireDb(db) {
  if (!db || typeof db.prepare !== "function") throw new TypeError("A Cloudflare D1 database binding is required");
}

function rowMatchesOrder(row, order) {
  // A retry is identified by the idempotency key plus seller-supplied intent.
  // Generated IDs, timestamps, and the server's locked rate must remain those
  // of the first insert, even if the daily price changes before a retry.
  const retryStableFields = [
    "payoutRecipientAddress",
    "expectedMeSenderAddress",
    "requestedMecBaseUnits",
    "feeMecBaseUnits"
  ];
  return retryStableFields.every((field) =>
    String(row[FIELD_COLUMNS[field]]) === String(order[field])
  );
}

/** Insert a quote snapshot once; identical retries return the original row. */
export async function createOrderOnce(db, order, idempotencyKey, now = new Date().toISOString()) {
  requireDb(db);
  order = createLockedOrder(order);
  if (typeof idempotencyKey !== "string" || idempotencyKey.trim().length < 12 || idempotencyKey.length > 128) {
    throw new TypeError("idempotencyKey must contain 12 to 128 characters");
  }
  if (!isValidMeBech32Address(order?.expectedMeSenderAddress)) {
    throw new TypeError("expectedMeSenderAddress must be a valid ME Hub address");
  }
  if (!/^0x[a-fA-F0-9]{40}$/.test(String(order?.payoutRecipientAddress || ""))) {
    throw new TypeError("payoutRecipientAddress must be a valid BEP-20 address");
  }

  // One active order per ME sender prevents a later MsgSend from being
  // ambiguously attributed to multiple concurrent checkouts. A matching
  // idempotency retry is excluded; the database unique index closes races.
  const activeSenderOrder = await db.prepare(`
    SELECT order_id FROM mec_usdt_orders
    WHERE lower(expected_me_sender_address) = lower(?)
      AND status IN ('MENUNGGU_PEMBAYARAN', 'MENUNGGU_VERIFIKASI', 'JUMLAH_KURANG')
      AND idempotency_key != ?
    LIMIT 1
  `).bind(order.expectedMeSenderAddress, idempotencyKey).first();
  if (activeSenderOrder) throw new Error("ME_SENDER_HAS_ACTIVE_ORDER");

  let inserted;
  try {
    inserted = await db.prepare(`
    INSERT INTO mec_usdt_orders (
      order_id, idempotency_key, payout_recipient_address, expected_me_sender_address, requested_mec_base_units, fee_mec_base_units,
      expected_total_mec_base_units, locked_usdt_base_units, locked_rate,
      quote_created_at, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(idempotency_key) DO NOTHING
  `).bind(
    order.orderId, idempotencyKey, order.payoutRecipientAddress, order.expectedMeSenderAddress, order.requestedMecBaseUnits,
    order.feeMecBaseUnits, order.expectedTotalMecBaseUnits,
    order.lockedUsdtBaseUnits, order.lockedRate, order.quoteCreatedAt, now, now
    ).run();
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (message.includes("idx_mec_usdt_one_active_order_per_sender")) {
      throw new Error("ME_SENDER_HAS_ACTIVE_ORDER");
    }
    throw error;
  }

  const row = await db.prepare(
    "SELECT * FROM mec_usdt_orders WHERE idempotency_key = ?"
  ).bind(idempotencyKey).first();

  if (!row) throw new Error("Order persistence failed");
  if (!rowMatchesOrder(row, order)) {
    const sameId = row.order_id === order.orderId;
    throw new Error(sameId ? "IDEMPOTENCY_KEY_REUSED_WITH_DIFFERENT_QUOTE" : "IDEMPOTENCY_KEY_ALREADY_USED");
  }
  return { created: Number(inserted.meta?.changes ?? 0) === 1, order: row };
}

/**
 * Record one verified ME Mainnet transfer in the cumulative receipt ledger.
 * A D1 trigger applies the transfer, increments the receipt version and derives
 * the order status atomically. BigInt is used for all base-unit arithmetic.
 */
export async function recordIncomingTransfer(db, {
  orderId, txHash, sender, recipient = "me1nrnq23purh95la5yfs9ghm5d9yxc0u5qzul4hc",
  actualMecBaseUnits, denom = "umec", networkId = "me-chain", height = "1", verifiedAt
}) {
  requireDb(db);
  if (!/^[A-Fa-f0-9]{64}$/.test(String(txHash || ""))) throw new TypeError("Invalid incoming MEC transaction hash");
  if (!isValidMeBech32Address(sender)) throw new TypeError("Incoming MEC sender must be a checksum-valid ME Hub address");
  const normalizedRecipient = typeof recipient === "string" ? recipient.trim().toLowerCase() : "";
  if (normalizedRecipient !== "me1nrnq23purh95la5yfs9ghm5d9yxc0u5qzul4hc") {
    throw new Error("INCOMING_MEC_RECIPIENT_DOES_NOT_MATCH_MAINNET_DEPOSIT");
  }
  if (denom !== "umec" || networkId !== "me-chain") throw new Error("INCOMING_MEC_NETWORK_OR_DENOM_MISMATCH");
  if (!/^[1-9][0-9]*$/.test(String(height))) throw new TypeError("ME transaction height must be a positive integer string");
  if (!/^[1-9][0-9]*$/.test(String(actualMecBaseUnits))) {
    throw new TypeError("actualMecBaseUnits must be a positive integer string");
  }
  if (typeof verifiedAt !== "string" || !verifiedAt) throw new TypeError("verifiedAt is required");

  const normalizedHash = String(txHash).toUpperCase();
  const normalizedSender = sender.trim().toLowerCase();
  const amount = BigInt(String(actualMecBaseUnits));

  // A replay is idempotent only when every immutable chain-evidence field
  // matches the originally stored row. A hash found under another order or
  // with altered evidence is a hard conflict.
  const replayMatches = (prior) =>
    prior?.order_id === orderId &&
    String(prior.sender || "").trim().toLowerCase() === normalizedSender &&
    String(prior.recipient || "").trim().toLowerCase() === normalizedRecipient &&
    String(prior.amount_mec_base_units) === amount.toString() &&
    prior.denom === denom &&
    prior.network_id === networkId &&
    String(prior.height) === String(height);
  const replayReceipt = (current) => {
    const cumulative = BigInt(String(current.total_mec_base_units));
    const required = BigInt(String(current.expected_total_mec_base_units));
    return {
      recorded: false,
      idempotentReplay: true,
      status: current.status,
      cumulativeMecBaseUnits: cumulative.toString(),
      requiredMecBaseUnits: required.toString(),
      remainingMecBaseUnits: (required > cumulative ? required - cumulative : 0n).toString()
    };
  };
  const prior = await db.prepare(
    "SELECT order_id, sender, recipient, amount_mec_base_units, denom, network_id, height FROM mec_usdt_incoming_transfers WHERE tx_hash = ?"
  ).bind(normalizedHash).first();
  if (prior) {
    if (prior.order_id !== orderId) throw new Error("INCOMING_MEC_TX_HASH_ALREADY_USED");
    if (!replayMatches(prior)) throw new Error("INCOMING_MEC_TX_HASH_REPLAY_EVIDENCE_MISMATCH");
    const current = await db.prepare(
      "SELECT o.status, o.expected_total_mec_base_units, r.total_mec_base_units FROM mec_usdt_orders o JOIN mec_usdt_receipt_totals r ON r.order_id = o.order_id WHERE o.order_id = ?"
    ).bind(orderId).first();
    if (!current) throw new Error("ORDER_NOT_FOUND");
    return replayReceipt(current);
  }

  for (let attempt = 0; attempt < 4; attempt++) {
    // Recheck the immutable ledger on every optimistic retry. Another request
    // may have committed this same TxHash after the initial lookup but before
    // our insert; the order status/version can then change before our retry.
    const racedTransfer = await db.prepare(
      "SELECT order_id, sender, recipient, amount_mec_base_units, denom, network_id, height FROM mec_usdt_incoming_transfers WHERE tx_hash = ?"
    ).bind(normalizedHash).first();
    if (racedTransfer) {
      if (racedTransfer.order_id !== orderId) throw new Error("INCOMING_MEC_TX_HASH_ALREADY_USED");
      if (!replayMatches(racedTransfer)) throw new Error("INCOMING_MEC_TX_HASH_REPLAY_EVIDENCE_MISMATCH");
      const current = await db.prepare(
        "SELECT o.status, o.expected_total_mec_base_units, r.total_mec_base_units FROM mec_usdt_orders o JOIN mec_usdt_receipt_totals r ON r.order_id = o.order_id WHERE o.order_id = ?"
      ).bind(orderId).first();
      if (!current) throw new Error("ORDER_NOT_FOUND");
      return replayReceipt(current);
    }

    const order = await db.prepare(
      "SELECT expected_total_mec_base_units, expected_me_sender_address, status FROM mec_usdt_orders WHERE order_id = ?"
    ).bind(orderId).first();
    if (!order) throw new Error("ORDER_NOT_FOUND");
    if (!["MENUNGGU_PEMBAYARAN", "MENUNGGU_VERIFIKASI", "JUMLAH_KURANG"].includes(order.status)) {
      throw new Error("ORDER_NOT_ELIGIBLE_FOR_ADDITIONAL_MEC_TRANSFER");
    }
    if (String(order.expected_me_sender_address || "").toLowerCase() !== normalizedSender) {
      throw new Error("INCOMING_MEC_SENDER_DOES_NOT_MATCH_ORDER");
    }

    const totals = await db.prepare(
      "SELECT total_mec_base_units, version FROM mec_usdt_receipt_totals WHERE order_id = ?"
    ).bind(orderId).first();
    if (!totals) throw new Error("CUMULATIVE_RECEIPT_LEDGER_NOT_READY");
    const currentTotal = BigInt(String(totals.total_mec_base_units));
    const totalAfter = currentTotal + amount;

    try {
      const result = await db.prepare(`
        INSERT INTO mec_usdt_incoming_transfers (
          tx_hash, order_id, sender, recipient, amount_mec_base_units,
          denom, network_id, height, verified_at, expected_version,
          total_after_base_units
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).bind(
        normalizedHash, orderId, normalizedSender, normalizedRecipient, amount.toString(),
        denom, networkId, String(height), verifiedAt, Number(totals.version),
        totalAfter.toString()
      ).run();

      if (Number(result.meta?.changes ?? 0) !== 1) {
        throw new Error("INCOMING_MEC_TRANSFER_NOT_RECORDED");
      }
      const updated = await db.prepare(
        "SELECT o.status, o.expected_total_mec_base_units, r.total_mec_base_units FROM mec_usdt_orders o JOIN mec_usdt_receipt_totals r ON r.order_id = o.order_id WHERE o.order_id = ?"
      ).bind(orderId).first();
      if (!updated) throw new Error("ORDER_NOT_FOUND_AFTER_TRANSFER_RECORD");
      return {
        recorded: true, idempotentReplay: false, status: updated.status,
        cumulativeMecBaseUnits: String(updated.total_mec_base_units),
        requiredMecBaseUnits: String(order.expected_total_mec_base_units),
        remainingMecBaseUnits: (BigInt(String(order.expected_total_mec_base_units)) > BigInt(String(updated.total_mec_base_units))
          ? BigInt(String(order.expected_total_mec_base_units)) - BigInt(String(updated.total_mec_base_units))
          : 0n).toString()
      };
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      if (/RECEIPT_TOTAL_VERSION_CONFLICT_OR_ORDER_NOT_ELIGIBLE/.test(message) && attempt < 3) continue;
      if (/UNIQUE constraint failed: mec_usdt_incoming_transfers\.tx_hash/i.test(message)) {
        const duplicate = await db.prepare(
          "SELECT order_id, sender, recipient, amount_mec_base_units, denom, network_id, height FROM mec_usdt_incoming_transfers WHERE tx_hash = ?"
        ).bind(normalizedHash).first();
        if (duplicate?.order_id === orderId) {
          if (!replayMatches(duplicate)) throw new Error("INCOMING_MEC_TX_HASH_REPLAY_EVIDENCE_MISMATCH");
          const current = await db.prepare(
            "SELECT o.status, o.expected_total_mec_base_units, r.total_mec_base_units FROM mec_usdt_orders o JOIN mec_usdt_receipt_totals r ON r.order_id = o.order_id WHERE o.order_id = ?"
          ).bind(orderId).first();
          if (!current) throw new Error("ORDER_NOT_FOUND");
          return replayReceipt(current);
        }
        throw new Error("INCOMING_MEC_TX_HASH_ALREADY_USED");
      }
      if (/UNIQUE constraint failed: mec_usdt_orders\.incoming_mec_tx_hash/i.test(message)) {
        throw new Error("INCOMING_MEC_TX_HASH_ALREADY_USED");
      }
      throw error;
    }
  }
  throw new Error("RECEIPT_TOTAL_VERSION_CONFLICT_RETRY_LIMIT");
}

/** Store the broadcast hash once; payout confirmation is a separate operation. */
export async function recordPayoutSubmitted(db, { orderId, txHash, amountBaseUnits, submittedAt }) {
  requireDb(db);
  if (!/^0x[a-fA-F0-9]{64}$/.test(String(txHash || ""))) throw new TypeError("Invalid BSC payout transaction hash");
  if (!/^[1-9][0-9]*$/.test(String(amountBaseUnits))) throw new TypeError("Invalid payout amount");
  const result = await db.prepare(`
    UPDATE mec_usdt_orders
    SET payout_usdt_tx_hash = ?, payout_usdt_base_units = ?,
        payout_submitted_at = ?, status = 'PAYOUT_DIPROSES', updated_at = ?
    WHERE order_id = ? AND status = 'TERVERIFIKASI' AND payout_usdt_tx_hash IS NULL
      AND locked_usdt_base_units = ?
  `).bind(txHash.toLowerCase(), String(amountBaseUnits), submittedAt, submittedAt, orderId, String(amountBaseUnits)).run();
  if (Number(result.meta?.changes ?? 0) !== 1) {
    throw new Error("ORDER_NOT_ELIGIBLE_OR_PAYOUT_ALREADY_RECORDED");
  }
  return { recorded: true };
}

/**
 * Complete only from the structured result of verifyBep20PayoutReceipt.
 * A caller-supplied boolean is not sufficient proof of an on-chain transfer.
 */
/**
 * Complete a payout only after this function independently queries BSC using
 * the stored transaction hash, amount, and recipient. Caller-supplied "verified"
 * booleans or receipt objects are never accepted as proof.
 */
export async function confirmPayout(db, {
  orderId, txHash, confirmedAt, rpcUrl, tokenAddress, treasuryAddress,
  minConfirmations = 12, fetchImpl = fetch
}) {
  requireDb(db);
  if (typeof txHash !== "string" || !/^0x[a-fA-F0-9]{64}$/.test(txHash)) {
    throw new TypeError("Invalid BSC payout transaction hash");
  }
  const order = await db.prepare(`
    SELECT payout_usdt_tx_hash, payout_usdt_base_units, payout_recipient_address, status
    FROM mec_usdt_orders WHERE order_id = ?
  `).bind(orderId).first();
  if (!order || order.status !== "PAYOUT_DIPROSES" || !order.payout_usdt_tx_hash) {
    throw new Error("PAYOUT_NOT_FOUND_OR_NOT_PENDING");
  }
  if (String(order.payout_usdt_tx_hash).toLowerCase() !== txHash.toLowerCase()) {
    throw new Error("VERIFIED_PAYOUT_TX_HASH_MISMATCH");
  }

  const verification = await verifyBep20PayoutReceipt({
    rpcUrl, txHash,
    tokenAddress, treasuryAddress,
    expectedRecipient: order.payout_recipient_address,
    expectedAmountBaseUnits: String(order.payout_usdt_base_units || ""),
    minConfirmations, fetchImpl
  });
  if (!verification.verified) {
    throw new Error(`BSC_PAYOUT_NOT_CONFIRMED:${verification.reason}`);
  }
  const result = await db.prepare(`
    UPDATE mec_usdt_orders
    SET payout_confirmed_at = ?, status = 'SELESAI', updated_at = ?
    WHERE order_id = ? AND payout_usdt_tx_hash = ? AND status = 'PAYOUT_DIPROSES'
  `).bind(confirmedAt, confirmedAt, orderId, txHash.toLowerCase()).run();
  if (Number(result.meta?.changes ?? 0) !== 1) throw new Error("PAYOUT_NOT_FOUND_OR_NOT_PENDING");
  return { confirmed: true, status: "SELESAI", verification };
}
