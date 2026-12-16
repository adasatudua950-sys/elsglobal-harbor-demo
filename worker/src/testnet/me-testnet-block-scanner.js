import { decodeMeBlockTransaction, hashMeBlockTransaction } from "../me-block-decoder.js";

const CHAIN_ID = "mechain_400-1";
const MAX_BLOCKS_PER_RUN = 20;
const INITIAL_BACKFILL_BLOCKS = 100;
const POSITIVE_HEIGHT = /^[1-9][0-9]*$/;

function parseHeight(value, label) {
  const text = String(value ?? "");
  if (!POSITIVE_HEIGHT.test(text)) throw new Error(label + "_INVALID");
  const height = BigInt(text);
  if (height > 9_223_372_036_854_775_807n) throw new Error(label + "_TOO_LARGE");
  return height;
}

async function readJson(fetchImpl, url) {
  const response = await fetchImpl(url, {
    method: "GET",
    headers: { accept: "application/json" },
    redirect: "manual",
    signal: AbortSignal.timeout(10_000)
  });
  if (!response?.ok) throw new Error("me_testnet_block_endpoint_http_" + String(response?.status || 0));
  return response.json();
}

async function readLatestHeight(fetchImpl, rpcUrl) {
  const data = await readJson(fetchImpl, rpcUrl + "/status");
  if (data?.result?.node_info?.network !== CHAIN_ID) throw new Error("me_testnet_block_chain_id_mismatch");
  return parseHeight(data?.result?.sync_info?.latest_block_height, "me_testnet_latest_height");
}

async function getOrInitializeCursor(db, latestHeight, now) {
  let cursor = await db.prepare(
    "SELECT chain_id, last_processed_height FROM me_testnet_block_scan_state WHERE singleton_id = 1"
  ).first();
  if (!cursor) {
    const initial = latestHeight > BigInt(INITIAL_BACKFILL_BLOCKS)
      ? latestHeight - BigInt(INITIAL_BACKFILL_BLOCKS)
      : 1n;
    await db.prepare(
      "INSERT INTO me_testnet_block_scan_state (singleton_id, chain_id, last_processed_height, updated_at) VALUES (1, ?, ?, ?) ON CONFLICT(singleton_id) DO NOTHING"
    ).bind(CHAIN_ID, initial.toString(), now()).run();
    cursor = await db.prepare(
      "SELECT chain_id, last_processed_height FROM me_testnet_block_scan_state WHERE singleton_id = 1"
    ).first();
  }
  if (!cursor || cursor.chain_id !== CHAIN_ID) throw new Error("me_testnet_block_cursor_invalid");
  return parseHeight(cursor.last_processed_height, "me_testnet_cursor_height");
}

async function advanceCursor(db, previous, next, now) {
  if (next !== previous + 1n) throw new Error("me_testnet_block_cursor_must_advance_one_height");
  const result = await db.prepare(
    "UPDATE me_testnet_block_scan_state SET last_processed_height = ?, updated_at = ? WHERE singleton_id = 1 AND chain_id = ? AND last_processed_height = ?"
  ).bind(next.toString(), now(), CHAIN_ID, previous.toString()).run();
  if (Number(result.meta?.changes ?? 0) === 1) return;
  const current = await db.prepare(
    "SELECT last_processed_height FROM me_testnet_block_scan_state WHERE singleton_id = 1"
  ).first();
  if (current && parseHeight(current.last_processed_height, "me_testnet_cursor_current") >= next) return;
  throw new Error("me_testnet_block_cursor_conflict");
}

function isZeroCode(value) { return value === 0 || value === "0"; }

/**
 * Scan bounded, sequential ME Testnet blocks. A candidate must match exactly
 * one open order and is re-verified through the existing independent /tx
 * verifier before order state or payout intent can change.
 */
export async function scanMeTestnetBlocks(env, {
  now = () => new Date().toISOString(),
  maxBlocks = MAX_BLOCKS_PER_RUN,
  verifyDeposit
} = {}) {
  if (!env.DB || typeof env.DB.prepare !== "function") {
    return { skipped: true, reason: "testnet_database_not_configured" };
  }
  if (!Number.isInteger(maxBlocks) || maxBlocks < 1 || maxBlocks > 50) {
    throw new RangeError("me_testnet_block_scan_max_blocks_invalid");
  }
  if (typeof verifyDeposit !== "function") throw new TypeError("me_testnet_block_scan_verifier_required");
  const depositAddress = env.ME_TESTNET_DEPOSIT_ADDRESS;
  if (typeof depositAddress !== "string" || !depositAddress.startsWith("me1")) {
    return { skipped: true, reason: "me_testnet_deposit_address_not_configured" };
  }
  const fetchImpl = typeof env.ME_TESTNET_FETCH === "function" ? env.ME_TESTNET_FETCH : fetch;
  const rpcUrl = String(env.ME_TESTNET_RPC_URL || "https://beta-hub-26657.explorer-testnet.me").replace(/\/$/, "");
  const latest = await readLatestHeight(fetchImpl, rpcUrl);
  let cursor = await getOrInitializeCursor(env.DB, latest, now);
  if (latest < cursor) throw new Error("me_testnet_latest_height_behind_cursor");
  const stop = latest < cursor + BigInt(maxBlocks) ? latest : cursor + BigInt(maxBlocks);

  const ordersResult = await env.DB.prepare(
    "SELECT * FROM me_testnet_orders WHERE status = 'AWAITING_MEC' AND source_tx_hash IS NULL AND created_at >= ? AND deposit_address = ? AND NOT EXISTS (SELECT 1 FROM me_testnet_order_cancellations c WHERE c.order_id = me_testnet_orders.order_id) ORDER BY created_at ASC LIMIT 20"
  ).bind("2026-12-16T10:09:15.000Z", depositAddress).all();
  const orders = Array.isArray(ordersResult?.results) ? ordersResult.results : [];
  let processedBlocks = 0;
  let candidateCount = 0;
  let verifiedCount = 0;

  for (let height = cursor + 1n; height <= stop; height += 1n) {
    const heightText = height.toString();
    const [blockData, resultsData] = await Promise.all([
      readJson(fetchImpl, rpcUrl + "/block?height=" + heightText),
      readJson(fetchImpl, rpcUrl + "/block_results?height=" + heightText)
    ]);
    const block = blockData?.result?.block;
    const header = block?.header;
    if (String(header?.chain_id || "") !== CHAIN_ID ||
        String(header?.height || "") !== heightText ||
        typeof header?.time !== "string" || !Number.isFinite(Date.parse(header.time))) {
      throw new Error("me_testnet_block_header_invalid");
    }
    const txs = block?.data?.txs ?? [];
    const txResults = resultsData?.result?.txs_results ?? [];
    if (!Array.isArray(txs) || !Array.isArray(txResults) || txs.length !== txResults.length ||
        String(resultsData?.result?.height || "") !== heightText) {
      throw new Error("me_testnet_block_results_alignment_invalid");
    }

    const blockTime = Date.parse(header.time);
    for (let index = 0; index < txs.length; index += 1) {
      if (!isZeroCode(txResults[index]?.code)) continue;
      let decoded;
      let txHash;
      try {
        decoded = decodeMeBlockTransaction(txs[index]);
        if (!Array.isArray(decoded.messages) || decoded.messages.length !== 1) continue;
        txHash = await hashMeBlockTransaction(decoded.txBytes);
      } catch {
        continue;
      }
      const message = decoded.messages[0];
      if (message.toAddress !== depositAddress ||
          !Array.isArray(message.amount) || message.amount.length !== 1 ||
          message.amount[0]?.denom !== "umec" ||
          !/^[1-9][0-9]*$/.test(String(message.amount[0]?.amount || ""))) continue;

      const amount = String(message.amount[0].amount);
      const matchingOrders = orders.filter(order =>
        order.status === 'AWAITING_MEC' && !order.source_tx_hash &&
        order.expected_sender === message.fromAddress &&
        String(order.expected_mec_base_units) === amount &&
        Number.isFinite(Date.parse(order.created_at || "")) &&
        blockTime >= Date.parse(order.created_at)
      );
      if (matchingOrders.length !== 1) continue;
      const order = matchingOrders[0];
      const priorOrder = await env.DB.prepare(
        "SELECT order_id FROM me_testnet_orders WHERE upper(COALESCE(source_tx_hash, '')) = ? LIMIT 1"
      ).bind(txHash).first();
      const priorIntent = await env.DB.prepare(
        "SELECT order_id FROM me_testnet_payout_intents WHERE upper(source_tx_hash) = ? LIMIT 1"
      ).bind(txHash).first();
      if (priorOrder || priorIntent) continue;

      candidateCount += 1;
      const internalRequest = new Request("https://gateway.internal/api/testnet/automatic-verify", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ txHash })
      });
      const verification = await verifyDeposit(internalRequest, order.order_id);
      if (verification.status === 200 || verification.status === 202) {
        verifiedCount += 1;
        order.status = "PAYOUT_QUEUED";
        order.source_tx_hash = txHash;
      } else {
        let body = {};
        try { body = await verification.clone().json(); } catch {}
        const error = String(body?.error || "");
        if (error === "me_testnet_transaction_not_found" ||
            error === "me_testnet_transaction_not_finalized" ||
            error === "me_testnet_endpoint_temporarily_unavailable" ||
            error === "me_testnet_endpoint_unreachable") {
          throw new Error("me_testnet_candidate_verification_retry:" + error);
        }
      }
    }

    await advanceCursor(env.DB, cursor, height, now);
    cursor = height;
    processedBlocks += 1;
  }

  return {
    chainId: CHAIN_ID,
    latestHeight: latest.toString(),
    lastProcessedHeight: cursor.toString(),
    scannedOrders: orders.length,
    processedBlocks,
    candidates: candidateCount,
    verified: verifiedCount,
    payoutBroadcast: false
  };
}
