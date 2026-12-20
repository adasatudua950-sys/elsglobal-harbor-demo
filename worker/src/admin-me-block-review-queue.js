/**
 * Authenticated, read-only ME Mainnet transaction review queue.
 * This endpoint exposes evidence for operator review only; it cannot resolve
 * queue entries, mutate the ledger, or trigger any payout.
 */
const json = (body, status = 200) => new Response(JSON.stringify(body), {
  status,
  headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" }
});

function authorized(request, token) {
  if (typeof token !== "string" || token.length < 32) return false;
  const supplied = request.headers.get("authorization") || "";
  const expected = "Bearer " + token;
  let diff = supplied.length ^ expected.length;
  const length = Math.max(supplied.length, expected.length);
  for (let i = 0; i < length; i += 1) {
    diff |= (supplied.charCodeAt(i) || 0) ^ (expected.charCodeAt(i) || 0);
  }
  return diff === 0;
}

export async function handleAdminMeBlockReviewQueue(request, env) {
  if (!authorized(request, env.ME_BLOCK_SCAN_ADMIN_TOKEN)) {
    return json({ error: "unauthorized" }, 401);
  }
  if (!env.DB || typeof env.DB.prepare !== "function") {
    return json({ error: "database_not_ready" }, 503);
  }

  const url = new URL(request.url);
  if ([...url.searchParams.keys()].some((key) => !["status", "limit", "offset"].includes(key))) {
    return json({ error: "invalid_query_parameters" }, 400);
  }

  const status = url.searchParams.get("status") || "PENDING";
  const rawLimit = url.searchParams.get("limit") || "50";
  const rawOffset = url.searchParams.get("offset") || "0";
  if (!["PENDING", "RESOLVED", "REJECTED", "ALL"].includes(status)) {
    return json({ error: "invalid_status" }, 400);
  }
  if (!/^(?:[1-9]|[1-9][0-9]|100)$/.test(rawLimit) ||
      !/^(?:0|[1-9][0-9]{0,8})$/.test(rawOffset)) {
    return json({ error: "invalid_pagination" }, 400);
  }

  try {
    const where = status === "ALL" ? "" : "WHERE status = ?";
    const statement = env.DB.prepare(`
      SELECT tx_hash, chain_id, block_height, tx_index, sender, recipient,
             amount_mec_base_units, denom, review_reason, status,
             resolution_note, first_seen_at, resolved_at
      FROM mec_me_block_review_queue
      ${where}
      ORDER BY length(block_height) ASC, block_height ASC, tx_index ASC, tx_hash ASC
      LIMIT ? OFFSET ?
    `);
    const result = status === "ALL"
      ? await statement.bind(Number(rawLimit), Number(rawOffset)).all()
      : await statement.bind(status, Number(rawLimit), Number(rawOffset)).all();

    const items = (result.results || []).map((row) => ({
      txHash: String(row.tx_hash),
      chainId: String(row.chain_id),
      blockHeight: String(row.block_height),
      txIndex: Number(row.tx_index),
      sender: row.sender ? String(row.sender) : null,
      recipient: row.recipient ? String(row.recipient) : null,
      amountMecBaseUnits: row.amount_mec_base_units ? String(row.amount_mec_base_units) : null,
      denom: row.denom ? String(row.denom) : null,
      reviewReason: String(row.review_reason),
      status: String(row.status),
      resolutionNote: row.resolution_note ? String(row.resolution_note) : null,
      firstSeenAt: String(row.first_seen_at),
      resolvedAt: row.resolved_at ? String(row.resolved_at) : null
    }));
    return json({ count: items.length, status, limit: Number(rawLimit), offset: Number(rawOffset), items });
  } catch {
    return json({ error: "me_block_review_queue_unavailable" }, 503);
  }
}
