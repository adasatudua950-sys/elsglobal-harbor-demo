import { createLockedBuyMecQuote } from "./buy-mec-quote.js";
import { isValidMeBech32Address } from "./me-address.js";
import { verifyBep20IncomingReceipt } from "./bsc-incoming-receipt-verifier.js";
import { verifyMeHubTransfer } from "./me-verifier.js";

const BSC_TREASURY = "0x29A6463B7B5c2865568714Efa0aB394CcE49C3F4";
const ADDRESS = /^0x[a-fA-F0-9]{40}$/;

function requireDb(db) {
  if (!db || typeof db.prepare !== "function") throw new TypeError("A Cloudflare D1 database binding is required");
}

function normalizeBscAddress(value, field) {
  if (typeof value !== "string" || !ADDRESS.test(value.trim())) {
    throw new TypeError(`${field} must be a valid BSC address`);
  }
  return value.trim().toLowerCase();
}

function stableInputMatches(row, input) {
  return String(row.stablecoin_symbol) === input.stablecoinSymbol &&
    String(row.expected_bsc_sender_address).toLowerCase() === input.expectedBscSenderAddress &&
    String(row.expected_me_recipient_address).toLowerCase() === input.expectedMeRecipientAddress &&
    String(row.expected_me_payout_sender_address).toLowerCase() === input.expectedMePayoutSenderAddress &&
    String(row.requested_mec_base_units) === input.requestedMecBaseUnits;
}

/** Persist one immutable Buy MEC quote. Price changes do not alter an idempotent replay. */
export async function createBuyMecOrderOnce(db, input, idempotencyKey, now = new Date().toISOString()) {
  requireDb(db);
  if (typeof idempotencyKey !== "string" || idempotencyKey.trim().length < 12 || idempotencyKey.length > 128) {
    throw new TypeError("idempotencyKey must contain 12 to 128 characters");
  }
  const expectedBscSenderAddress = normalizeBscAddress(input.expectedBscSenderAddress, "expectedBscSenderAddress");
  if (!isValidMeBech32Address(input.expectedMeRecipientAddress)) {
    throw new TypeError("expectedMeRecipientAddress must be a checksum-valid ME Hub address");
  }
  if (!isValidMeBech32Address(input.expectedMePayoutSenderAddress)) {
    throw new TypeError("expectedMePayoutSenderAddress must be a checksum-valid ME Hub address");
  }
  const expectedMePayoutSenderAddress = input.expectedMePayoutSenderAddress;
  const quote = createLockedBuyMecQuote({
    orderId: input.orderId,
    requestedMecBaseUnits: input.requestedMecBaseUnits,
    stablecoinSymbol: input.stablecoinSymbol,
    priceCents: input.priceCents,
    meRecipientAddress: input.expectedMeRecipientAddress,
    quoteCreatedAt: now
  });

  const active = await db.prepare(`
    SELECT order_id FROM mec_buy_orders
    WHERE lower(expected_bsc_sender_address) = lower(?)
      AND status IN ('MENUNGGU_PEMBAYARAN','PEMBAYARAN_TERVERIFIKASI','PAYOUT_MEC_DIPROSES')
      AND idempotency_key != ?
    LIMIT 1
  `).bind(expectedBscSenderAddress, idempotencyKey).first();
  if (active) throw new Error("BSC_SENDER_HAS_ACTIVE_BUY_ORDER");

  const existing = await db.prepare(
    "SELECT * FROM mec_buy_orders WHERE idempotency_key = ?"
  ).bind(idempotencyKey).first();
  if (existing) {
    if (!stableInputMatches(existing, {
      stablecoinSymbol: quote.stablecoinSymbol,
      expectedBscSenderAddress,
      expectedMeRecipientAddress: quote.meRecipientAddress,
      expectedMePayoutSenderAddress,
      requestedMecBaseUnits: quote.requestedMecBaseUnits
    })) throw new Error("BUY_ORDER_IDEMPOTENCY_KEY_REUSED_WITH_DIFFERENT_INTENT");
    return { created: false, order: existing };
  }

  let inserted;
  try {
    inserted = await db.prepare(`
      INSERT INTO mec_buy_orders (
        order_id, idempotency_key, stablecoin_symbol, stablecoin_contract_address,
        expected_stablecoin_base_units, requested_mec_base_units, locked_rate_cents,
        expected_bsc_sender_address, expected_bsc_recipient_address,
        expected_me_recipient_address, expected_me_payout_sender_address, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(idempotency_key) DO NOTHING
    `).bind(
      quote.orderId, idempotencyKey, quote.stablecoinSymbol,
      quote.stablecoinContractAddress, quote.expectedStablecoinBaseUnits,
      quote.requestedMecBaseUnits, quote.lockedRateCents,
      expectedBscSenderAddress, BSC_TREASURY.toLowerCase(),
      quote.meRecipientAddress, expectedMePayoutSenderAddress, now, now
    ).run();
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (message.includes("idx_mec_buy_one_active_order_per_bsc_sender")) {
      throw new Error("BSC_SENDER_HAS_ACTIVE_BUY_ORDER");
    }
    throw error;
  }

  const row = await db.prepare(
    "SELECT * FROM mec_buy_orders WHERE idempotency_key = ?"
  ).bind(idempotencyKey).first();
  if (!row) throw new Error("BUY_ORDER_PERSISTENCE_FAILED");
  if (!stableInputMatches(row, {
    stablecoinSymbol: quote.stablecoinSymbol,
    expectedBscSenderAddress,
    expectedMeRecipientAddress: quote.meRecipientAddress,
    expectedMePayoutSenderAddress,
    requestedMecBaseUnits: quote.requestedMecBaseUnits
  })) throw new Error("BUY_ORDER_IDEMPOTENCY_KEY_REUSED_WITH_DIFFERENT_INTENT");
  return { created: Number(inserted?.meta?.changes ?? 0) === 1, order: row };
}

/** Verify an already-broadcast BSC stablecoin payment, then append immutable proof. */
export async function verifyAndRecordBscBuyPayment(db, {
  orderId, txHash, rpcUrl, minConfirmations = 12, expectedBlockHash,
  fetchImpl = fetch, verifiedAt = new Date().toISOString()
}) {
  requireDb(db);
  const order = await db.prepare(
    "SELECT * FROM mec_buy_orders WHERE order_id = ?"
  ).bind(orderId).first();
  if (!order) throw new Error("BUY_ORDER_NOT_FOUND");

  const normalizedHash = String(txHash || "").toLowerCase();
  if (order.incoming_bsc_tx_hash) {
    if (String(order.incoming_bsc_tx_hash).toLowerCase() !== normalizedHash) {
      throw new Error("BUY_ORDER_PAYMENT_TX_HASH_CONFLICT");
    }
    return { verified: true, idempotentReplay: true, orderId, status: order.status };
  }
  if (order.status !== "MENUNGGU_PEMBAYARAN") throw new Error("BUY_ORDER_NOT_ELIGIBLE_FOR_PAYMENT");

  const verification = await verifyBep20IncomingReceipt({
    rpcUrl, txHash: normalizedHash,
    tokenAddress: order.stablecoin_contract_address,
    expectedSender: order.expected_bsc_sender_address,
    treasuryAddress: order.expected_bsc_recipient_address,
    expectedAmountBaseUnits: order.expected_stablecoin_base_units,
    expectedBlockHash, minConfirmations, fetchImpl
  });
  if (!verification.verified) return { verified: false, verification };

  let result;
  try {
    result = await db.prepare(`
      UPDATE mec_buy_orders
      SET incoming_bsc_tx_hash = ?, incoming_bsc_sender = ?, incoming_bsc_recipient = ?,
          incoming_bsc_amount_base_units = ?, incoming_bsc_block_number = ?, incoming_bsc_block_hash = ?,
          incoming_bsc_confirmations = ?, incoming_bsc_verified_at = ?,
          status = 'PEMBAYARAN_TERVERIFIKASI', updated_at = ?
      WHERE order_id = ? AND status = 'MENUNGGU_PEMBAYARAN'
        AND incoming_bsc_tx_hash IS NULL
    `).bind(
      verification.txHash, verification.sender, verification.recipient,
      verification.amountBaseUnits, verification.blockNumber, verification.blockHash,
      verification.confirmations, verifiedAt, verifiedAt, orderId
    ).run();
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (/UNIQUE constraint failed: mec_buy_orders\.incoming_bsc_tx_hash/i.test(message)) {
      throw new Error("BUY_PAYMENT_TX_HASH_ALREADY_USED");
    }
    throw error;
  }

  if (Number(result.meta?.changes ?? 0) !== 1) {
    const current = await db.prepare(
      "SELECT incoming_bsc_tx_hash, status FROM mec_buy_orders WHERE order_id = ?"
    ).bind(orderId).first();
    if (String(current?.incoming_bsc_tx_hash || "").toLowerCase() === normalizedHash) {
      return { verified: true, idempotentReplay: true, orderId, status: current.status };
    }
    throw new Error("BUY_ORDER_PAYMENT_STATE_CONFLICT");
  }
  return { verified: true, idempotentReplay: false, orderId, status: "PEMBAYARAN_TERVERIFIKASI", verification };
}

/**
 * Confirm a manual MEC transfer already sent from the ME treasury.
 * Verification is read-only; this function cannot sign or broadcast tokens.
 */
export async function verifyAndRecordManualMecBuyPayout(db, {
  orderId, txHash, restUrl, allowedRestHost, expectedSender,
  fetchImpl = fetch, confirmedAt = new Date().toISOString()
}) {
  requireDb(db);
  const order = await db.prepare(
    "SELECT * FROM mec_buy_orders WHERE order_id = ?"
  ).bind(orderId).first();
  if (!order) throw new Error("BUY_ORDER_NOT_FOUND");

  const normalizedHash = String(txHash || "").toUpperCase();
  if (order.payout_me_tx_hash) {
    if (String(order.payout_me_tx_hash).toUpperCase() !== normalizedHash) {
      throw new Error("BUY_ORDER_MEC_PAYOUT_TX_HASH_CONFLICT");
    }
    return { confirmed: order.status === "SELESAI", idempotentReplay: true, orderId, status: order.status };
  }
  if (order.status !== "PEMBAYARAN_TERVERIFIKASI") {
    throw new Error("BUY_ORDER_NOT_READY_FOR_MEC_PAYOUT");
  }

  const verification = await verifyMeHubTransfer({
    restUrl, allowedRestHost, txHash: normalizedHash,
    expectedRecipient: order.expected_me_recipient_address,
    expectedSender: order.expected_me_payout_sender_address,
    expectedAmountBaseUnits: order.requested_mec_base_units,
    expectedDenom: "umec",
    fetchImpl
  });
  if (!verification.verified) return { confirmed: false, verification };

  if (typeof db.batch !== "function") throw new Error("D1_BATCH_REQUIRED_FOR_ATOMIC_MEC_PAYOUT_CONFIRMATION");
  const first = db.prepare(`
    UPDATE mec_buy_orders
    SET payout_me_tx_hash = ?, payout_me_sender = ?, payout_me_recipient = ?,
        payout_me_amount_base_units = ?, payout_me_height = ?,
        status = 'PAYOUT_MEC_DIPROSES', updated_at = ?
    WHERE order_id = ? AND status = 'PEMBAYARAN_TERVERIFIKASI'
      AND payout_me_tx_hash IS NULL
  `).bind(
    verification.txHash, verification.sender, verification.recipient,
    verification.amountBaseUnits, verification.height, confirmedAt, orderId
  );
  const second = db.prepare(`
    UPDATE mec_buy_orders
    SET payout_me_confirmed_at = ?, status = 'SELESAI', updated_at = ?
    WHERE order_id = ? AND status = 'PAYOUT_MEC_DIPROSES' AND payout_me_tx_hash = ?
  `).bind(confirmedAt, confirmedAt, orderId, verification.txHash);
  let results;
  try {
    results = await db.batch([first, second]);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (/UNIQUE constraint failed: mec_buy_orders\.payout_me_tx_hash/i.test(message)) {
      throw new Error("BUY_MEC_PAYOUT_TX_HASH_ALREADY_USED");
    }
    throw error;
  }
  if (Number(results?.[0]?.meta?.changes ?? 0) !== 1 ||
      Number(results?.[1]?.meta?.changes ?? 0) !== 1) {
    throw new Error("BUY_ORDER_MEC_PAYOUT_STATE_CONFLICT");
  }
  return { confirmed: true, idempotentReplay: false, orderId, status: "SELESAI", verification };
}
