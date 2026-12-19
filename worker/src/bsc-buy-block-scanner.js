import { verifyAndRecordBscBuyPayment } from "./buy-order-store.js";
import { verifyBep20IncomingReceipt } from "./bsc-incoming-receipt-verifier.js";

const TRANSFER_TOPIC = "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef";
const TREASURY = "0x29a6463b7b5c2865568714efa0ab394cce49c3f4".toLowerCase();
const TOKENS = new Map([
  ["0x55d398326f99059ff775485246999027b3197955", "USDT"],
  ["0x8ac76a51cc950d9822d68b83fe1ad97b32cd580d", "USDC"]
]);
const UINT = /^(0|[1-9][0-9]*)$/;
const HASH = /^0x[a-fA-F0-9]{64}$/;

function requireDb(db) {
  if (!db || typeof db.prepare !== "function") throw new TypeError("D1 database binding is required");
}
function parseBlock(value, label) {
  const text = String(value ?? "");
  if (!UINT.test(text)) throw new TypeError(label + "_INVALID");
  return BigInt(text);
}
function addressTopic(address) {
  return "0x" + address.toLowerCase().replace(/^0x/, "").padStart(64, "0");
}
function topicAddress(topic) {
  if (typeof topic !== "string" || !/^0x[0-9a-fA-F]{64}$/.test(topic)) return null;
  return "0x" + topic.slice(-40).toLowerCase();
}
async function rpc(fetchImpl, rpcUrl, method, params) {
  const response = await fetchImpl(rpcUrl, {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
    redirect: "manual",
    signal: AbortSignal.timeout(12_000)
  });
  if (!response.ok) throw new Error("BSC_SCAN_RPC_HTTP_" + response.status);
  const payload = await response.json();
  if (payload?.error || !Object.prototype.hasOwnProperty.call(payload || {}, "result")) {
    throw new Error("BSC_SCAN_RPC_" + method + "_FAILED");
  }
  return payload.result;
}

/** Confirm the configured RPC is BSC Mainnet and return its current block height. */
export async function fetchLatestBscMainnetBlock({ rpcUrl, fetchImpl = fetch }) {
  const endpoint = new URL(rpcUrl);
  if (endpoint.protocol !== "https:" || endpoint.username || endpoint.password || endpoint.port || endpoint.search || endpoint.hash) {
    throw new Error("BSC_BUY_SCAN_HTTPS_RPC_REQUIRED");
  }
  const chainId = await rpc(fetchImpl, rpcUrl, "eth_chainId", []);
  if (String(chainId).toLowerCase() !== "0x38") throw new Error("BSC_BUY_SCAN_WRONG_CHAIN");
  const latestHex = await rpc(fetchImpl, rpcUrl, "eth_blockNumber", []);
  if (typeof latestHex !== "string" || !/^0x[0-9a-fA-F]+$/.test(latestHex)) {
    throw new Error("BSC_BUY_SCAN_LATEST_BLOCK_INVALID");
  }
  return BigInt(latestHex);
}
/** Initialize the BSC scan cursor exactly once from an operator-reviewed block. */
export async function initializeBscBuyScanCursor(db, { startBlock, initializedAt }) {
  requireDb(db);
  const height = parseBlock(startBlock, "BSC_BUY_SCAN_START_BLOCK");
  if (height > 9_223_372_036_854_775_807n) throw new RangeError("BSC_BUY_SCAN_START_BLOCK_TOO_LARGE");
  if (typeof initializedAt !== "string" || !initializedAt) throw new TypeError("BSC_BUY_SCAN_INITIALIZED_AT_REQUIRED");
  await db.prepare("INSERT INTO mec_bsc_buy_scan_cursor (singleton_id, chain_id, last_processed_block, updated_at) VALUES (1, 'bsc-mainnet', ?, ?) ON CONFLICT(singleton_id) DO NOTHING").bind(height.toString(), initializedAt).run();
  const cursor = await getCursor(db);
  if (!cursor || cursor.chain_id !== "bsc-mainnet") throw new Error("BSC_BUY_SCAN_CURSOR_INITIALIZATION_FAILED");
  return cursor;
}
async function getCursor(db) {
  return db.prepare("SELECT chain_id, last_processed_block, updated_at FROM mec_bsc_buy_scan_cursor WHERE singleton_id = 1").first();
}
async function queueReview(db, item, reason, now, dryRun) {
  if (dryRun) return;
  await db.prepare(`
    INSERT INTO mec_bsc_buy_review_queue
      (tx_hash, token_contract, token_symbol, sender, recipient, amount_base_units,
       block_number, review_reason, first_seen_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(tx_hash) DO NOTHING
  `).bind(
    item.txHash.toLowerCase(), item.tokenContract, item.tokenSymbol,
    item.sender, item.recipient, item.amountBaseUnits,
    item.blockNumber, reason, now
  ).run();
}
function isRetryableReceiptFailure(reason) {
  return [
    "PAYMENT_TRANSACTION_NOT_FOUND",
    "PAYMENT_BLOCK_NOT_FINAL",
    "PAYMENT_CONFIRMATIONS_PENDING",
    "PAYMENT_BLOCK_REFERENCE_INVALID",
    "PAYMENT_BLOCK_REFERENCE_MISMATCH",
    "PAYMENT_BLOCK_REORGED_OR_NOT_CANONICAL"
  ].includes(String(reason || ""));
}

async function advanceCursor(db, previous, next, now) {
  const result = await db.prepare(`
    UPDATE mec_bsc_buy_scan_cursor
    SET last_processed_block = ?, updated_at = ?
    WHERE singleton_id = 1 AND chain_id = 'bsc-mainnet' AND last_processed_block = ?
  `).bind(next, now, previous).run();
  if (Number(result.meta?.changes ?? 0) !== 1) {
    const current = await getCursor(db);
    if (!current || current.chain_id !== "bsc-mainnet" ||
        parseBlock(current.last_processed_block, "BSC_BUY_CURSOR") < BigInt(next)) {
      throw new Error("BSC_BUY_SCAN_CURSOR_CONFLICT");
    }
  }
}

/**
 * Read-only BSC Transfer-log scanner. It only verifies and records payments
 * against an existing immutable Buy MEC order; it never signs or broadcasts.
 * The cursor must be initialized from an operator-reviewed block height.
 */
export async function scanBscBuyPayments({
  db, rpcUrl, maxBlocks = 100, minConfirmations = 12,
  fetchImpl = fetch, now = () => new Date().toISOString(), dryRun = false
}) {
  requireDb(db);
  if (!Number.isInteger(maxBlocks) || maxBlocks < 1 || maxBlocks > 500) {
    throw new RangeError("BSC_BUY_SCAN_MAX_BLOCKS_MUST_BE_1_TO_500");
  }
  if (!Number.isInteger(minConfirmations) || minConfirmations < 12 || minConfirmations > 100) {
    throw new RangeError("BSC_BUY_SCAN_CONFIRMATIONS_INVALID");
  }
  const endpoint = new URL(rpcUrl);
  if (endpoint.protocol !== "https:" || endpoint.username || endpoint.password) {
    throw new Error("BSC_BUY_SCAN_HTTPS_RPC_REQUIRED");
  }
  const chainId = await rpc(fetchImpl, rpcUrl, "eth_chainId", []);
  if (String(chainId).toLowerCase() !== "0x38") throw new Error("BSC_BUY_SCAN_WRONG_CHAIN");
  const cursor = await getCursor(db);
  if (!cursor) return { ready: false, reason: "cursor_not_initialized", processedBlocks: 0, verifiedPayments: 0, queuedForReview: 0 };
  if (cursor.chain_id !== "bsc-mainnet") throw new Error("BSC_BUY_SCAN_CURSOR_WRONG_CHAIN");

  const start = parseBlock(cursor.last_processed_block, "BSC_BUY_CURSOR");
  const latestHex = await rpc(fetchImpl, rpcUrl, "eth_blockNumber", []);
  if (!/^0x[0-9a-fA-F]+$/.test(latestHex)) throw new Error("BSC_BUY_SCAN_LATEST_BLOCK_INVALID");
  const latest = BigInt(latestHex);
  const safeLatest = latest - BigInt(minConfirmations - 1);
  if (safeLatest <= start) return { ready: true, latestBlock: latest.toString(), lastProcessedBlock: start.toString(), processedBlocks: 0, verifiedPayments: 0, queuedForReview: 0 };
  const stop = safeLatest < start + BigInt(maxBlocks) ? safeLatest : start + BigInt(maxBlocks);
  const fromBlock = "0x" + (start + 1n).toString(16);
  const toBlock = "0x" + stop.toString(16);
  const logsByHash = new Map();

  for (const [tokenContract, tokenSymbol] of TOKENS) {
    const logs = await rpc(fetchImpl, rpcUrl, "eth_getLogs", [{
      fromBlock, toBlock, address: tokenContract,
      topics: [TRANSFER_TOPIC, null, addressTopic(TREASURY)]
    }]);
    if (!Array.isArray(logs)) throw new Error("BSC_BUY_SCAN_LOGS_INVALID");
    for (const log of logs) {
      if (log?.removed === true || !HASH.test(log.transactionHash || "") ||
          !/^0x[0-9a-fA-F]+$/.test(log.blockNumber || "") ||
          !Array.isArray(log.topics) || log.topics.length < 3 ||
          String(log.address).toLowerCase() !== tokenContract) continue;
      const sender = topicAddress(log.topics[1]);
      const recipient = topicAddress(log.topics[2]);
      if (!sender || recipient !== TREASURY || !/^0x[0-9a-fA-F]{64}$/.test(log.data || "")) continue;
      const logBlock = BigInt(log.blockNumber);
      if (logBlock <= start || logBlock > stop) continue;
      const item = {
        txHash: log.transactionHash.toLowerCase(), tokenContract, tokenSymbol,
        sender, recipient, amountBaseUnits: BigInt(log.data).toString(),
        blockNumber: logBlock.toString(),
        blockHash: typeof log.blockHash === "string" ? log.blockHash.toLowerCase() : null
      };
      const existing = logsByHash.get(item.txHash) || [];
      existing.push(item);
      logsByHash.set(item.txHash, existing);
    }
  }

  let verifiedPayments = 0;
  let queuedForReview = 0;
  for (const [txHash, items] of logsByHash) {
    const item = items[0];
    if (items.length !== 1) {
      await queueReview(db, item, "MULTIPLE_TREASURY_TRANSFERS_IN_TRANSACTION", now(), dryRun);
      queuedForReview++;
      continue;
    }

    if (!HASH.test(item.blockHash || "")) {
      await queueReview(db, item, "PAYMENT_BLOCK_HASH_MISSING_OR_INVALID", now(), dryRun);
      queuedForReview++;
      continue;
    }

    // A prior invocation may have committed this payment but lost its response
    // before advancing the block cursor. Accept only an exact match against
    // immutable payment evidence; mismatches remain quarantined for review.
    const priorPayment = await db.prepare(`
      SELECT order_id, stablecoin_contract_address, incoming_bsc_sender,
             incoming_bsc_recipient, incoming_bsc_amount_base_units,
             incoming_bsc_block_number, incoming_bsc_block_hash
      FROM mec_buy_orders
      WHERE lower(incoming_bsc_tx_hash) = ?
      LIMIT 1
    `).bind(txHash).first();
    if (priorPayment) {
      const exactReplay =
        String(priorPayment.stablecoin_contract_address).toLowerCase() === item.tokenContract &&
        String(priorPayment.incoming_bsc_sender).toLowerCase() === item.sender &&
        String(priorPayment.incoming_bsc_recipient).toLowerCase() === item.recipient &&
        String(priorPayment.incoming_bsc_amount_base_units) === item.amountBaseUnits &&
        String(priorPayment.incoming_bsc_block_number) === item.blockNumber &&
        String(priorPayment.incoming_bsc_block_hash || "").toLowerCase() === item.blockHash;
      if (exactReplay) {
        verifiedPayments++;
      } else {
        const blockMatches = String(priorPayment.incoming_bsc_block_number) === item.blockNumber;
        const blockHashMatches = String(priorPayment.incoming_bsc_block_hash || "").toLowerCase() === item.blockHash;
        await queueReview(
          db, item,
          !blockMatches ? "PAYMENT_BLOCK_NUMBER_MISMATCH" : !blockHashMatches ? "PAYMENT_BLOCK_HASH_MISMATCH" : "PAYMENT_TX_HASH_ALREADY_USED",
          now(), dryRun
        );
        queuedForReview++;
      }
      continue;
    }

    const match = await db.prepare(`
      SELECT order_id, expected_stablecoin_base_units, expected_bsc_sender_address,
             expected_bsc_recipient_address, stablecoin_contract_address
      FROM mec_buy_orders
      WHERE lower(expected_bsc_sender_address) = ?
        AND lower(stablecoin_contract_address) = ?
        AND lower(expected_bsc_recipient_address) = ?
        AND status = 'MENUNGGU_PEMBAYARAN'
      LIMIT 2
    `).bind(item.sender, item.tokenContract, item.recipient).all();
    const orders = match.results || [];
    if (orders.length !== 1) {
      await queueReview(db, item, orders.length === 0 ? "NO_MATCHING_ACTIVE_ORDER" : "MULTIPLE_MATCHING_ORDERS", now(), dryRun);
      queuedForReview++;
      continue;
    }
    if (String(orders[0].expected_stablecoin_base_units) !== item.amountBaseUnits) {
      await queueReview(db, item, "PAYMENT_AMOUNT_MISMATCH", now(), dryRun);
      queuedForReview++;
      continue;
    }
    if (dryRun) {
      const verification = await verifyBep20IncomingReceipt({
        rpcUrl,
        txHash,
        tokenAddress: orders[0].stablecoin_contract_address,
        expectedSender: orders[0].expected_bsc_sender_address,
        treasuryAddress: orders[0].expected_bsc_recipient_address,
        expectedAmountBaseUnits: orders[0].expected_stablecoin_base_units,
        expectedBlockHash: item.blockHash,
        minConfirmations,
        fetchImpl
      });
      if (verification.verified) verifiedPayments++;
      else {
        await queueReview(db, item, verification.reason || "PAYMENT_NOT_VERIFIED", now(), true);
        queuedForReview++;
      }
      continue;
    }
    let result;
    try {
      result = await verifyAndRecordBscBuyPayment(db, {
        orderId: orders[0].order_id, txHash, rpcUrl, minConfirmations,
        expectedBlockHash: item.blockHash, fetchImpl,
        verifiedAt: now()
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : "";
      if (message !== "BUY_PAYMENT_TX_HASH_ALREADY_USED") throw error;
      await queueReview(db, item, "PAYMENT_TX_HASH_ALREADY_USED", now(), false);
      queuedForReview++;
      continue;
    }
    if (result.verified) verifiedPayments++;
    else {
      const reason = result.verification?.reason || "PAYMENT_NOT_VERIFIED";
      // A lagging or temporarily inconsistent RPC must not move the cursor
      // past a payment that may become verifiable on the next invocation.
      if (isRetryableReceiptFailure(reason)) {
        throw new Error("BSC_BUY_SCAN_RETRY:" + reason);
      }
      await queueReview(db, item, reason, now(), false);
      queuedForReview++;
    }
  }

  if (!dryRun) await advanceCursor(db, start.toString(), stop.toString(), now());
  return {
    ready: true, dryRun, latestBlock: latest.toString(),
    lastProcessedBlock: stop.toString(),
    processedBlocks: Number(stop - start),
    observedTransactions: logsByHash.size,
    verifiedPayments, queuedForReview
  };
}
