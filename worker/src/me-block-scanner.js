import { fetchLatestMeHubBlock, fetchMeHubBlock } from "./me-block-client.js";
import { extractIncomingMeBlockCandidates } from "./me-block-decoder.js";
import { verifyMeHubTransfer } from "./me-verifier.js";
import { recordIncomingTransfer } from "./order-store.js";

export const ME_MAINNET_RECEIVE_ADDRESS = "me1nrnq23purh95la5yfs9ghm5d9yxc0u5qzul4hc";
const ELIGIBLE_ORDER_STATUSES = ["MENUNGGU_PEMBAYARAN", "MENUNGGU_VERIFIKASI", "JUMLAH_KURANG"];
const POSITIVE_HEIGHT = /^[1-9][0-9]*$/;

function requireDb(db) {
  if (!db || typeof db.prepare !== "function") throw new TypeError("D1 database binding is required");
}

function parseHeight(value, label) {
  const height = String(value ?? "");
  if (!POSITIVE_HEIGHT.test(height)) throw new TypeError(label + "_INVALID");
  return BigInt(height);
}

/** Read the explicit operator-initialized scan cursor. Never guesses a start height. */
export async function getMeBlockScanCursor(db) {
  requireDb(db);
  return db.prepare(
    "SELECT chain_id, last_processed_height, updated_at FROM mec_me_block_scan_cursor WHERE singleton_id = 1"
  ).first();
}

/**
 * Initialize once from an operator-reviewed height. Repeated calls never reset
 * or move an existing cursor backwards.
 */
export async function initializeMeBlockScanCursor(db, { startHeight, initializedAt }) {
  requireDb(db);
  const height = parseHeight(startHeight, "ME_BLOCK_SCAN_START_HEIGHT");
  if (height > 9_223_372_036_854_775_807n) throw new RangeError("ME_BLOCK_SCAN_START_HEIGHT_TOO_LARGE");
  if (typeof initializedAt !== "string" || !initializedAt) throw new TypeError("ME_BLOCK_SCAN_INITIALIZED_AT_REQUIRED");
  await db.prepare(`
    INSERT INTO mec_me_block_scan_cursor (singleton_id, chain_id, last_processed_height, updated_at)
    VALUES (1, 'me-chain', ?, ?)
    ON CONFLICT(singleton_id) DO NOTHING
  `).bind(height.toString(), initializedAt).run();
  const cursor = await getMeBlockScanCursor(db);
  if (!cursor) throw new Error("ME_BLOCK_SCAN_CURSOR_INITIALIZATION_FAILED");
  return cursor;
}

async function queueForReview(db, candidate, reason, now) {
  const result = await db.prepare(`
    INSERT INTO mec_me_block_review_queue (
      tx_hash, chain_id, block_height, tx_index, sender, recipient,
      amount_mec_base_units, denom, review_reason, status, first_seen_at
    ) VALUES (?, 'me-chain', ?, ?, ?, ?, ?, ?, ?, 'PENDING', ?)
    ON CONFLICT(tx_hash) DO NOTHING
  `).bind(
    String(candidate.txHash).toUpperCase(),
    String(candidate.height),
    Number(candidate.txIndex),
    candidate.sender || null,
    candidate.recipient ? ME_MAINNET_RECEIVE_ADDRESS : null,
    candidate.amountBaseUnits || null,
    candidate.denom || null,
    reason,
    now
  ).run();
  return Number(result.meta?.changes ?? 0) === 1;
}

async function advanceCursorOneHeight(db, previousHeight, nextHeight, now) {
  const previous = parseHeight(previousHeight, "ME_BLOCK_CURSOR_PREVIOUS_HEIGHT");
  const next = parseHeight(nextHeight, "ME_BLOCK_CURSOR_NEXT_HEIGHT");
  if (next !== previous + 1n) throw new Error("ME_BLOCK_CURSOR_MUST_ADVANCE_ONE_HEIGHT");
  const result = await db.prepare(`
    UPDATE mec_me_block_scan_cursor
    SET last_processed_height = ?, updated_at = ?
    WHERE singleton_id = 1 AND chain_id = 'me-chain' AND last_processed_height = ?
  `).bind(next.toString(), now, previous.toString()).run();
  if (Number(result.meta?.changes ?? 0) === 1) return true;

  // Another overlapping invocation may already have committed this block.
  const current = await getMeBlockScanCursor(db);
  if (current && current.chain_id === "me-chain" &&
      parseHeight(current.last_processed_height, "ME_BLOCK_CURSOR_CURRENT_HEIGHT") >= next) {
    return false;
  }
  throw new Error("ME_BLOCK_CURSOR_ADVANCE_CONFLICT");
}

function reviewReasonForVerification(reason) {
  if (reason === "TRANSACTION_FAILED") return null;
  if (reason === "TRANSACTION_NOT_FOUND" || reason === "MALFORMED_TRANSACTION_RESPONSE" ||
      reason === "TRANSACTION_MESSAGES_UNAVAILABLE") {
    // These may be transient endpoint/indexer conditions. Keep the cursor
    // unchanged so the same block is retried rather than prematurely queued.
    throw new Error("ME_BLOCK_TX_VERIFICATION_RETRY:" + reason);
  }
  return "TRANSACTION_FAILED_OR_MALFORMED";
}

/**
 * Scan a bounded sequential window of ME Mainnet blocks.
 *
 * The cursor must already exist. Each transaction is independently verified
 * by hash and successful execution before the ledger is touched. Unmatched or
 * ambiguous sender-to-order mappings are durably queued for review. The cursor
 * advances only after all candidates in the block have been recorded or queued.
 */
export async function scanMeMainnetBlocks({
  db,
  restUrl,
  allowedRestHost,
  maxBlocks = 10,
  now = () => new Date().toISOString(),
  fetchImpl = fetch,
  verifyTransfer = verifyMeHubTransfer,
  recordTransfer = recordIncomingTransfer,
  dryRun = false
}) {
  requireDb(db);
  if (!Number.isInteger(maxBlocks) || maxBlocks < 1 || maxBlocks > 100) {
    throw new RangeError("ME_BLOCK_SCAN_MAX_BLOCKS_MUST_BE_1_TO_100");
  }

  const initialCursor = await getMeBlockScanCursor(db);
  if (!initialCursor) return { ready: false, reason: "cursor_not_initialized", processedBlocks: 0, recordedTransfers: 0, queuedForReview: 0 };
  if (initialCursor.chain_id !== "me-chain") throw new Error("ME_BLOCK_CURSOR_CHAIN_ID_MISMATCH");

  const start = parseHeight(initialCursor.last_processed_height, "ME_BLOCK_CURSOR_HEIGHT");
  const latestPayload = await fetchLatestMeHubBlock({ restUrl, allowedRestHost, fetchImpl });
  const latest = parseHeight(latestPayload.block.header.height, "ME_BLOCK_LATEST_HEIGHT");
  if (latest < start) throw new Error("ME_BLOCK_LATEST_BEHIND_CURSOR");
  const stop = latest < start + BigInt(maxBlocks) ? latest : start + BigInt(maxBlocks);

  let processedBlocks = 0;
  let recordedTransfers = 0;
  let queuedForReview = 0;
  let eligibleTransfers = 0;
  let lastProcessedHeight = start.toString();

  if (typeof dryRun !== "boolean") throw new TypeError("ME_BLOCK_SCAN_DRY_RUN_MUST_BE_BOOLEAN");
  const noteForReview = async (candidate, reason) => {
    if (dryRun) { queuedForReview++; return; }
    if (await queueForReview(db, candidate, reason, now())) queuedForReview++;
  };

  for (let height = start + 1n; height <= stop; height += 1n) {
    const heightText = height.toString();
    const blockPayload = await fetchMeHubBlock({ restUrl, allowedRestHost, height: heightText, fetchImpl });
    const extracted = await extractIncomingMeBlockCandidates(blockPayload, {
      expectedHeight: heightText,
      expectedChainId: "me-chain",
      expectedRecipient: ME_MAINNET_RECEIVE_ADDRESS,
      expectedDenom: "umec"
    });
    for (const item of extracted.reviewItems) {
      await noteForReview(item, item.reviewReason);
    }

    for (const candidate of extracted.candidates) {
      const verification = await verifyTransfer({
        restUrl,
        allowedRestHost,
        txHash: candidate.txHash,
        expectedRecipient: ME_MAINNET_RECEIVE_ADDRESS,
        expectedSender: candidate.sender,
        expectedAmountBaseUnits: candidate.amountBaseUnits,
        expectedDenom: "umec",
        allowAnyPositiveAmount: false,
        fetchImpl
      });

      if (!verification.verified) {
        const reason = reviewReasonForVerification(verification.reason);
        if (reason === null) continue; // A failed Cosmos transaction moved no MEC.
        await noteForReview(candidate, reason);
        continue;
      }

      if (String(verification.height) !== heightText) {
        await noteForReview(candidate, "TRANSACTION_FAILED_OR_MALFORMED");
        continue;
      }

      const prior = await db.prepare(
        "SELECT order_id FROM mec_usdt_incoming_transfers WHERE tx_hash = ?"
      ).bind(String(verification.txHash).toUpperCase()).first();

      let orderId = prior?.order_id || null;
      if (!orderId) {
        const matches = await db.prepare(`
          SELECT order_id FROM mec_usdt_orders
          WHERE lower(expected_me_sender_address) = lower(?)
            AND status IN (?, ?, ?)
          ORDER BY order_id
          LIMIT 2
        `).bind(verification.sender, ...ELIGIBLE_ORDER_STATUSES).all();
        const orders = matches.results || [];
        if (orders.length === 0) {
          await noteForReview(candidate, "NO_MATCHING_ORDER");
          continue;
        }
        if (orders.length > 1) {
          await noteForReview(candidate, "MULTIPLE_MATCHING_ORDERS");
          continue;
        }
        orderId = orders[0].order_id;
      }

      if (dryRun) { eligibleTransfers++; continue; }

      // Deliberately let ledger/database errors abort this run. The cursor stays
      // put and a replay is safe because recordIncomingTransfer is TxHash-idempotent.
      const receipt = await recordTransfer(db, {
        orderId,
        txHash: verification.txHash,
        sender: verification.sender,
        recipient: verification.recipient,
        actualMecBaseUnits: verification.amountBaseUnits,
        denom: verification.denom,
        networkId: "me-chain",
        height: verification.height,
        verifiedAt: now()
      });
      if (receipt.recorded) recordedTransfers++;
    }

    // This is intentionally the last write for a block. A crash before it
    // causes a replay; prior ledger rows and review rows are idempotent.
    if (!dryRun) await advanceCursorOneHeight(db, lastProcessedHeight, heightText, now());
    lastProcessedHeight = heightText;
    processedBlocks++;
  }

  return {
    ready: true,
    dryRun,
    latestHeight: latest.toString(),
    lastProcessedHeight,
    processedBlocks,
    recordedTransfers,
    eligibleTransfers,
    queuedForReview
  };
}
