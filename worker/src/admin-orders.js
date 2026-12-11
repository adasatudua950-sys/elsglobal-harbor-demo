/**
 * Authenticated, read-only order history for the trusted Google Sheets panel.
 * Does not expose secrets, idempotency keys, or raw internal database rows.
 */
const json = (body, status = 200) => new Response(JSON.stringify(body), {
  status,
  headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" }
});

function authorized(request, ...tokens) {
  const supplied = request.headers.get("authorization") || "";
  return tokens.some((token) => {
    if (typeof token !== "string" || token.length < 32) return false;
    const expected = `Bearer ${token}`;
    let diff = supplied.length ^ expected.length;
    const length = Math.max(supplied.length, expected.length);
    for (let i = 0; i < length; i += 1) {
      diff |= (supplied.charCodeAt(i) || 0) ^ (expected.charCodeAt(i) || 0);
    }
    return diff === 0;
  });
}

export async function handleAdminOrders(request, env) {
  if (!authorized(request, env.SHEETS_PAYOUT_ADMIN_TOKEN, env.PAYOUT_ADMIN_TOKEN)) {
    return json({ error: "unauthorized" }, 401);
  }
  if (!env.DB || typeof env.DB.prepare !== "function") {
    return json({ error: "database_not_ready" }, 503);
  }
  const url = new URL(request.url);
  if ([...url.searchParams.keys()].some((key) => !["limit", "offset"].includes(key))) {
    return json({ error: "invalid_query_parameters" }, 400);
  }
  const rawLimit = url.searchParams.get("limit") || "50";
  const rawOffset = url.searchParams.get("offset") || "0";
  if (!/^(?:[1-9]|[1-9][0-9]|100)$/.test(rawLimit) ||
      !/^(?:0|[1-9][0-9]{0,8})$/.test(rawOffset)) {
    return json({ error: "invalid_pagination" }, 400);
  }
  try {
    const result = await env.DB.prepare(`
      SELECT
        o.order_id, o.status, o.requested_mec_base_units, o.fee_mec_base_units,
        o.expected_total_mec_base_units, o.locked_usdt_base_units, o.locked_rate,
        o.quote_created_at, o.created_at, o.updated_at,
        o.payout_recipient_address, o.expected_me_sender_address,
        o.payout_usdt_tx_hash, o.payout_usdt_base_units,
        o.payout_submitted_at, o.payout_confirmed_at,
        COALESCE(r.total_mec_base_units, '0') AS total_mec_base_units
      FROM mec_usdt_orders o
      LEFT JOIN mec_usdt_receipt_totals r ON r.order_id = o.order_id
      ORDER BY o.created_at DESC, o.order_id DESC
      LIMIT ? OFFSET ?
    `).bind(Number(rawLimit), Number(rawOffset)).all();

    const orders = (result.results || []).map((row) => ({
      orderId: String(row.order_id),
      status: String(row.status),
      requestedMecBaseUnits: String(row.requested_mec_base_units || "0"),
      feeMecBaseUnits: String(row.fee_mec_base_units || "0"),
      expectedTotalMecBaseUnits: String(row.expected_total_mec_base_units || "0"),
      actualMecBaseUnits: String(row.total_mec_base_units || "0"),
      lockedUsdtBaseUnits: String(row.locked_usdt_base_units || "0"),
      lockedRate: String(row.locked_rate || ""),
      quoteCreatedAt: String(row.quote_created_at || ""),
      createdAt: String(row.created_at || ""),
      updatedAt: String(row.updated_at || ""),
      payoutRecipientAddress: String(row.payout_recipient_address || ""),
      expectedMeSenderAddress: String(row.expected_me_sender_address || ""),
      payoutTxHash: row.payout_usdt_tx_hash ? String(row.payout_usdt_tx_hash) : null,
      payoutUsdtBaseUnits: row.payout_usdt_base_units ? String(row.payout_usdt_base_units) : null,
      payoutSubmittedAt: row.payout_submitted_at ? String(row.payout_submitted_at) : null,
      payoutConfirmedAt: row.payout_confirmed_at ? String(row.payout_confirmed_at) : null
    }));

    return json({ count: orders.length, limit: Number(rawLimit), offset: Number(rawOffset), orders });
  } catch {
    return json({ error: "admin_orders_unavailable" }, 503);
  }
}
