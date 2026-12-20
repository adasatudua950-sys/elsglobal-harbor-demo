/**
 * Authenticated, read-only payout queue for the trusted ElsGlobal operator.
 * Returns only verified or already-submitted orders; never exposes secrets.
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

export async function handleAdminPayoutQueue(request, env) {
  if (!authorized(request, env.SHEETS_PAYOUT_ADMIN_TOKEN, env.PAYOUT_ADMIN_TOKEN)) {
    return json({ error: "unauthorized" }, 401);
  }
  if (!env.DB || typeof env.DB.prepare !== "function") {
    return json({ error: "database_not_ready" }, 503);
  }
  const url = new URL(request.url);
  if ([...url.searchParams.keys()].some((key) => key !== "limit")) {
    return json({ error: "invalid_query_parameters" }, 400);
  }
  const rawLimit = url.searchParams.get("limit") || "25";
  if (!/^(?:[1-9]|[1-4][0-9]|50)$/.test(rawLimit)) {
    return json({ error: "invalid_limit" }, 400);
  }
  try {
    const result = await env.DB.prepare(`
      SELECT order_id, status, locked_usdt_base_units, payout_recipient_address,
             locked_rate, quote_created_at, created_at, payout_usdt_tx_hash
      FROM mec_usdt_orders
      WHERE status IN ('TERVERIFIKASI', 'PAYOUT_DIPROSES')
      ORDER BY created_at ASC, order_id ASC
      LIMIT ?
    `).bind(Number(rawLimit)).all();
    const orders = (result.results || []).map((row) => ({
      orderId: String(row.order_id),
      status: String(row.status),
      payoutUsdtBaseUnits: String(row.locked_usdt_base_units),
      payoutRecipientAddress: String(row.payout_recipient_address),
      lockedRate: String(row.locked_rate),
      quoteCreatedAt: String(row.quote_created_at),
      createdAt: String(row.created_at),
      payoutTxHash: row.payout_usdt_tx_hash ? String(row.payout_usdt_tx_hash) : null
    }));
    return json({ count: orders.length, limit: Number(rawLimit), orders });
  } catch {
    return json({ error: "payout_queue_unavailable" }, 503);
  }
}
