import { decodeMeBlockTransaction, hashMeBlockTransaction } from "../me-block-decoder.js";

const CHAIN_ID = "mechain_400-1";
const MAX_BLOCKS_PER_RUN = 20;
const MAX_OPEN_ORDERS = 500;
const HASH_PATTERN = /^[A-Fa-f0-9]{64}$/;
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

function readProtoVarint(bytes, state) {
  let value = 0n;
  let shift = 0n;
  for (let index = 0; index < 10; index += 1) {
    if (state.offset >= bytes.length) throw new Error("me_testnet_tx_protobuf_truncated");
    const byte = bytes[state.offset++];
    value |= BigInt(byte & 0x7f) << shift;
    if ((byte & 0x80) === 0) return value;
    shift += 7n;
  }
  throw new Error("me_testnet_tx_protobuf_varint_invalid");
}

function readProtoFields(bytes) {
  const state = { offset: 0 };
  const fields = [];
  while (state.offset < bytes.length) {
    const key = readProtoVarint(bytes, state);
    const field = Number(key >> 3n);
    const wire = Number(key & 7n);
    if (!field) throw new Error("me_testnet_tx_protobuf_field_invalid");
    if (wire === 0) {
      readProtoVarint(bytes, state);
      fields.push({ field, wire });
    } else if (wire === 2) {
      const length = readProtoVarint(bytes, state);
      if (length > BigInt(bytes.length - state.offset)) throw new Error("me_testnet_tx_protobuf_length_invalid");
      const size = Number(length);
      fields.push({ field, wire, value: bytes.subarray(state.offset, state.offset + size) });
      state.offset += size;
    } else if (wire === 1 || wire === 5) {
      const size = wire === 1 ? 8 : 4;
      if (state.offset + size > bytes.length) throw new Error("me_testnet_tx_protobuf_fixed_invalid");
      state.offset += size;
      fields.push({ field, wire });
    } else {
      throw new Error("me_testnet_tx_protobuf_wire_invalid");
    }
  }
  return fields;
}

function countTransactionMessages(txBytes) {
  const bodyFields = readProtoFields(txBytes).filter(field => field.field === 1 && field.wire === 2);
  if (bodyFields.length !== 1) throw new Error("me_testnet_tx_body_shape_invalid");
  return readProtoFields(bodyFields[0].value)
    .filter(field => field.field === 1 && field.wire === 2).length;
}

/**
 * Scan bounded, sequential ME Testnet blocks. A candidate must match exactly
 * one open order, have a successful block result and three confirmations, and
 * pass the gateway's independent order-bound evidence validation before any
 * order state or payout intent can change.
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
  // A block is eligible only after it has three confirmations. Scanning the
  // latest two blocks would accept a transaction before the confirmation
  // policy has been satisfied.
  const confirmedLatest = latest >= 2n ? latest - 2n : 0n;
  const stop = confirmedLatest < cursor + BigInt(maxBlocks)
    ? confirmedLatest
    : cursor + BigInt(maxBlocks);

  const ordersResult = await env.DB.prepare(
    "SELECT * FROM me_testnet_orders WHERE ((status = 'AWAITING_MEC' AND source_tx_hash IS NULL) OR (status = 'MEC_VERIFIED' AND source_tx_hash IS NOT NULL)) AND created_at >= ? AND deposit_address = ? AND NOT EXISTS (SELECT 1 FROM me_testnet_order_cancellations c WHERE c.order_id = me_testnet_orders.order_id) ORDER BY created_at ASC LIMIT ?"
  ).bind("2026-12-16T10:09:15.000Z", depositAddress, MAX_OPEN_ORDERS + 1).all();
  const orders = Array.isArray(ordersResult?.results) ? ordersResult.results : [];
  if (orders.length > MAX_OPEN_ORDERS) throw new Error("me_testnet_too_many_open_orders_to_scan_safely");
  const pendingDeliveryOrders = orders.filter(order =>
    order.status === "MEC_VERIFIED" && HASH_PATTERN.test(String(order.source_tx_hash || ""))
  );
  const awaitingOrders = orders.filter(order =>
    order.status === "AWAITING_MEC" && !order.source_tx_hash
  );
  let processedBlocks = 0;
  let candidateCount = 0;
  let verifiedCount = 0;
  let pendingDeliveryCount = 0;
  let deliveredRetryCount = 0;
  let pendingDeliveryErrors = 0;

  // Retry already-verified deposits whose queue-only payout intent delivery
  // previously returned 202. This does not re-scan or re-bind another TxHash.
  for (const order of pendingDeliveryOrders) {
    const retryRequest = new Request("https://gateway.internal/api/testnet/automatic-verify", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ txHash: order.source_tx_hash })
    });
    let retry;
    try {
      retry = await verifyDeposit(retryRequest, order.order_id);
    } catch {
      pendingDeliveryErrors += 1;
      continue;
    }
    if (retry.status === 200) {
      deliveredRetryCount += 1;
      continue;
    }
    if (retry.status === 202) {
      pendingDeliveryCount += 1;
      continue;
    }
    let body = {};
    try { body = await retry.clone().json(); } catch {}
    if (retry.status === 409 && ["order_requires_manual_review", "order_cancelled",
      "payout_intent_requires_manual_review"].includes(String(body?.error || ""))) continue;
    pendingDeliveryErrors += 1;
  }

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
        if (!Array.isArray(decoded.messages) || decoded.messages.length !== 1 || countTransactionMessages(decoded.txBytes) !== 1) continue;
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
      const matchingOrders = awaitingOrders.filter(order =>
        order.status === 'AWAITING_MEC' && !order.source_tx_hash &&
        order.expected_sender === message.fromAddress &&
        String(order.expected_mec_base_units) === amount &&
        Number.isFinite(Date.parse(order.created_at || "")) &&
        blockTime > Date.parse(order.created_at)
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
      const blockEvidence = Object.freeze({
        verified: true,
        sourceNetwork: CHAIN_ID,
        txHash,
        height: heightText,
        latestHeight: latest.toString(),
        confirmations: Number(latest - height + 1n),
        sender: message.fromAddress,
        recipient: message.toAddress,
        amountBaseUnits: amount,
        denom: "umec",
        verificationSource: "verified_me_testnet_block_and_results"
      });
      const verification = await verifyDeposit(internalRequest, order.order_id, blockEvidence);
      if (verification.status === 200 || verification.status === 202) {
        verifiedCount += 1;
        if (verification.status === 202) pendingDeliveryCount += 1;
        order.source_tx_hash = txHash;
      } else {
        let body = {};
        try { body = await verification.clone().json(); } catch {}
        const error = String(body?.error || "me_testnet_candidate_verification_rejected");
        // A candidate already matches the block's successful MsgSend. Never
        // advance past it when the independent RPC verifier cannot confirm it.
        throw new Error("me_testnet_candidate_verification_retry:" + error);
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
    pendingDelivery: pendingDeliveryCount,
    deliveredOnRetry: deliveredRetryCount,
    pendingDeliveryErrors,
    payoutBroadcast: false
  };
}
