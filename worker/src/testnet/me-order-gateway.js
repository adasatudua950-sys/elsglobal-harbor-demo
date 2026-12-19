import { scanMeTestnetBlocks } from "./me-testnet-block-scanner.js";
import { isAddress, getAddress } from "ethers";
import { isValidMeBech32Address } from "../me-address.js";
import { verifyMeTestnetBankSend, probeMeTestnetRestLatestBlock } from "./me-testnet-verifier.js";
import { signMecPayoutIntent } from "./mec-payout-auth.js";
import { buildPublicTestnetQuote, formatMecBaseUnits, formatUsdtBaseUnits, parseRequestedMec } from "./public-quote.js";
import { handleMeTestnetGithubCallback } from "./me-testnet-github-callback.js";

const CHAIN_ID = "mechain_400-1";
const USDT_DECIMALS = 18;
const MAX_USDT_BASE_UNITS = 100n * 10n ** 18n;
const ORDER_ID = /^[A-Za-z0-9_-]{1,80}$/;
const IDEMPOTENCY_KEY = /^[A-Za-z0-9_-]{16,100}$/;
const HASH = /^[A-Fa-f0-9]{64}$/;

const json = (body, status = 200) => new Response(JSON.stringify(body), {
  status,
  headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" }
});

async function hmacSecretFingerprint(secret) {
  if (typeof secret !== "string") return json({ configured: false });
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(secret));
  const fingerprint = [...new Uint8Array(digest)].map((value) => value.toString(16).padStart(2, "0")).join("");
  return json({ configured: true, length: secret.length, fingerprint });
}

function equalSecret(a, b) {
  if (typeof a !== "string" || typeof b !== "string") return false;
  let diff = a.length ^ b.length;
  for (let i = 0; i < Math.max(a.length, b.length); i += 1) {
    diff |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0);
  }
  return diff === 0;
}

function authorized(request, env) {
  return typeof env.ME_TESTNET_ADMIN_TOKEN === "string" &&
    env.ME_TESTNET_ADMIN_TOKEN.length >= 32 &&
    equalSecret(request.headers.get("authorization") || "", "Bearer " + env.ME_TESTNET_ADMIN_TOKEN);
}

async function readJson(request, maxBytes = 4096) {
  const reader = request.body?.getReader();
  if (!reader) throw new Error("invalid_json");
  const chunks = [];
  let total = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) {
      await reader.cancel();
      throw new Error("request_too_large");
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return JSON.parse(new TextDecoder().decode(bytes));
}

function validOrderInput(input, depositAddress) {
  if (!input || typeof input !== "object" || Array.isArray(input) ||
      Object.keys(input).some((key) => ![
        "orderId", "idempotencyKey", "expectedSender", "payoutRecipient",
        "expectedMecBaseUnits", "lockedUsdtBaseUnits"
      ].includes(key))) return "invalid_order_fields";
  if (typeof input.orderId !== "string" || !ORDER_ID.test(input.orderId)) return "order_id_invalid";
  if (typeof input.idempotencyKey !== "string" || !IDEMPOTENCY_KEY.test(input.idempotencyKey)) return "idempotency_key_invalid";
  if (!isValidMeBech32Address(input.expectedSender)) return "expected_sender_invalid";
  if (!isValidMeBech32Address(depositAddress)) return "me_testnet_deposit_address_not_configured";
  if (typeof input.payoutRecipient !== "string" || !isAddress(input.payoutRecipient)) return "payout_recipient_invalid";
  if (typeof input.expectedMecBaseUnits !== "string" ||
      !/^[1-9][0-9]*$/.test(input.expectedMecBaseUnits)) return "expected_mec_amount_invalid";
  if (typeof input.lockedUsdtBaseUnits !== "string" ||
      !/^[1-9][0-9]*$/.test(input.lockedUsdtBaseUnits)) return "locked_usdt_amount_invalid";
  const usdt = BigInt(input.lockedUsdtBaseUnits);
  if (usdt > MAX_USDT_BASE_UNITS) return "locked_usdt_amount_exceeds_testnet_cap";
  return null;
}

function sameOrder(row, input, depositAddress) {
  return row.order_id === input.orderId &&
    row.expected_sender === input.expectedSender &&
    row.deposit_address === depositAddress &&
    row.expected_mec_base_units === String(input.expectedMecBaseUnits) &&
    getAddress(row.payout_recipient) === getAddress(input.payoutRecipient) &&
    row.locked_usdt_base_units === String(input.lockedUsdtBaseUnits);
}

async function createOrder(request, env) {
  let input;
  try { input = await readJson(request); }
  catch (error) { return json({ error: error.message === "request_too_large" ? "request_too_large" : "invalid_json" }, error.message === "request_too_large" ? 413 : 400); }

  const depositAddress = env.ME_TESTNET_DEPOSIT_ADDRESS;
  const invalid = validOrderInput(input, depositAddress);
  if (invalid) return json({ error: invalid }, 400);

  const existing = await env.DB.prepare(
    "SELECT * FROM me_testnet_orders WHERE idempotency_key = ? OR order_id = ? LIMIT 1"
  ).bind(input.idempotencyKey, input.orderId).first();
  if (existing) {
    if (existing.idempotency_key !== input.idempotencyKey || !sameOrder(existing, input, depositAddress)) {
      return json({ error: "order_idempotency_conflict" }, 409);
    }
    return json({
      orderId: existing.order_id, status: existing.status,
      sourceNetwork: CHAIN_ID, depositAddress: existing.deposit_address,
      expectedMecBaseUnits: existing.expected_mec_base_units,
      lockedUsdtBaseUnits: existing.locked_usdt_base_units,
      note: "Idempotent retry; no second order was created."
    });
  }

  const activeSenderOrder = await env.DB.prepare(
    "SELECT o.order_id, o.status FROM me_testnet_orders o WHERE lower(o.expected_sender) = lower(?) AND o.status IN ('AWAITING_MEC', 'MEC_VERIFIED', 'PAYOUT_QUEUED', 'REVIEW') AND COALESCE(o.payout_intent_status, '') <> 'CONFIRMED' AND NOT EXISTS (SELECT 1 FROM me_testnet_order_cancellations c WHERE c.order_id = o.order_id) LIMIT 1"
  ).bind(input.expectedSender).first();
  if (activeSenderOrder) {
    return json({ error: "sender_has_active_me_testnet_order", activeOrderId: activeSenderOrder.order_id }, 409);
  }

  const now = new Date().toISOString();
  try {
    const result = await env.DB.prepare(
      "INSERT INTO me_testnet_orders (order_id, idempotency_key, source_network_id, expected_sender, deposit_address, expected_mec_base_units, payout_recipient, locked_usdt_base_units, status, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'AWAITING_MEC', ?, ?) ON CONFLICT(idempotency_key) DO NOTHING"
    ).bind(input.orderId, input.idempotencyKey, CHAIN_ID, input.expectedSender,
      depositAddress, String(input.expectedMecBaseUnits), getAddress(input.payoutRecipient),
      String(input.lockedUsdtBaseUnits), now, now).run();
    if (Number(result.meta?.changes ?? 0) !== 1) {
      return json({ error: "order_claim_conflict" }, 409);
    }
  } catch {
    return json({ error: "sender_or_order_id_conflict" }, 409);
  }
  return json({
    orderId: input.orderId, status: "AWAITING_MEC", sourceNetwork: CHAIN_ID,
    depositAddress, expectedMecBaseUnits: String(input.expectedMecBaseUnits),
    lockedUsdtBaseUnits: String(input.lockedUsdtBaseUnits),
    denom: "umec", usdtDecimals: USDT_DECIMALS,
    note: "ME Testnet only. Send only the exact test amount from the registered sender."
  }, 201);
}

const TRUSTED_PAYOUT_INTENT_URL =
  "https://elsglobal-bsc-testnet-payout.ekaslhantue.workers.dev/internal/testnet/mec-payout-intents";

function isTrustedPayoutIntentEndpoint(value) {
  if (typeof value !== "string") return false;
  try {
    const url = new URL(value);
    return url.protocol === "https:" &&
      url.hostname === "elsglobal-bsc-testnet-payout.ekaslhantue.workers.dev" &&
      url.port === "" && url.username === "" && url.password === "" &&
      url.pathname === "/internal/testnet/mec-payout-intents" &&
      url.search === "" && url.hash === "";
  } catch {
    return false;
  }
}

async function callPayoutIntentService(env, url, init) {
  if (typeof env.TESTNET_PAYOUT_FETCH === "function") {
    return env.TESTNET_PAYOUT_FETCH(url, init);
  }
  const service = env.BSC_TESTNET_PAYOUT;
  if (!service || typeof service.fetch !== "function") {
    throw new Error("payout_intent_service_binding_not_configured");
  }
  return service.fetch(new Request(url, init));
}

async function deliverPayoutIntent(order, evidence, env) {
  const endpoint = env.TESTNET_PAYOUT_INTENT_URL;
  const secret = env.ME_TESTNET_PAYOUT_HMAC_SECRET;
  if (!isTrustedPayoutIntentEndpoint(endpoint) ||
      typeof secret !== "string" || secret.length < 32) {
    return { queued: false, reason: "payout_intent_service_not_configured" };
  }

  const body = JSON.stringify({
    orderId: order.order_id,
    sourceNetworkId: CHAIN_ID,
    sourceTxHash: evidence.txHash,
    sourceSender: evidence.sender,
    sourceDepositAddress: evidence.recipient,
    sourceAmountBaseUnits: evidence.amountBaseUnits,
    sourceHeight: evidence.height,
    recipient: order.payout_recipient,
    amountBaseUnits: order.locked_usdt_base_units
  });
  const headers = await signMecPayoutIntent({ body, secret });
  try {
    const response = await callPayoutIntentService(env, endpoint, {
      method: "POST", headers, body, redirect: "manual",
      signal: AbortSignal.timeout(10_000)
    });
    if (!response.ok) return { queued: false, reason: "payout_intent_service_http_error" };
    const result = await response.json();
    if (result?.orderId !== order.order_id ||
        !["QUEUED", "REVIEW"].includes(result?.status)) {
      return { queued: false, reason: "payout_intent_service_response_invalid" };
    }
    if (result.status === "REVIEW") return { queued: false, review: true, result };
    return { queued: true, result };
  } catch {
    return { queued: false, reason: "payout_intent_service_unavailable" };
  }
}

async function triggerAutomaticPayout(orderId, env) {
  const endpoint = env.TESTNET_PAYOUT_INTENT_URL;
  const secret = env.ME_TESTNET_PAYOUT_HMAC_SECRET;
  if (!isTrustedPayoutIntentEndpoint(endpoint) ||
      typeof secret !== "string" || secret.length < 32) {
    return { triggered: false, reason: "payout_intent_service_not_configured" };
  }
  const body = JSON.stringify({ orderId });
  const headers = await signMecPayoutIntent({ body, secret });
  try {
    const triggerUrl = new URL("/internal/testnet/execute-payout-intent", endpoint).toString();
    const response = await callPayoutIntentService(env, triggerUrl, {
      method: "POST", headers, body, redirect: "manual",
      signal: AbortSignal.timeout(10_000)
    });
    let result = {};
    try { result = await response.json(); } catch {}
    if (response.status === 403 && result?.error === "automatic_testnet_payout_disabled") {
      return { triggered: false, reason: "automatic_testnet_payout_disabled" };
    }
    if (!response.ok) {
      return { triggered: false, reason: result?.error || "automatic_payout_trigger_failed" };
    }
    return {
      triggered: true,
      requestId: result.requestId || null,
      payoutStatus: result.payoutStatus || null,
      payoutTxHash: result.payoutTxHash || null
    };
  } catch {
    return { triggered: false, reason: "automatic_payout_trigger_unavailable" };
  }
}

async function probePayoutIntentService(env) {
  const endpoint = env.TESTNET_PAYOUT_INTENT_URL;
  const secret = env.ME_TESTNET_PAYOUT_HMAC_SECRET;
  if (!isTrustedPayoutIntentEndpoint(endpoint) ||
      typeof secret !== "string" || secret.length < 32) {
    return json({ error: "payout_intent_service_not_configured" }, 503);
  }

  const probeId = [...crypto.getRandomValues(new Uint8Array(16))]
    .map((value) => value.toString(16).padStart(2, "0")).join("");
  const body = JSON.stringify({ probeId });
  const headers = await signMecPayoutIntent({ body, secret });
  try {
    const probeUrl = new URL("/internal/testnet/hmac-probe", endpoint).toString();
    const response = await callPayoutIntentService(env, probeUrl, {
      method: "POST", headers, body, redirect: "manual",
      signal: AbortSignal.timeout(10_000)
    });
    if (!response.ok) return json({ error: "payout_intent_auth_probe_http_error" }, 502);
    const result = await response.json();
    if (result?.ok !== true || result?.probeId !== probeId) {
      return json({ error: "payout_intent_auth_probe_response_invalid" }, 502);
    }
    return json({
      ok: true,
      service: "BSC Testnet intent inbox",
      authenticated: true,
      note: "HMAC shared-secret and service connectivity verified. No order, deposit, payout intent, signing, or transfer was created."
    });
  } catch {
    return json({ error: "payout_intent_auth_probe_unavailable" }, 502);
  }
}



function allowedPublicOrigin(request, env) {
  const origin = request.headers.get("origin") || "";
  const configured = String(env.PUBLIC_FRONTEND_ORIGINS || "").split(",").map((item) => item.trim()).filter(Boolean);
  if (!origin || !configured.length) return null;
  try {
    const parsed = new URL(origin);
    if (parsed.protocol !== "https:" || parsed.origin !== origin) return null;
    return configured.includes(origin) ? origin : null;
  } catch {
    return null;
  }
}

function withPublicCors(response, origin) {
  if (!origin) return response;
  const headers = new Headers(response.headers);
  headers.set("access-control-allow-origin", origin);
  headers.set("access-control-allow-methods", "POST, GET, OPTIONS");
  headers.set("access-control-allow-headers", "Content-Type");
  headers.set("access-control-max-age", "600");
  headers.append("vary", "Origin");
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}

function publicJson(body, status, origin) {
  return withPublicCors(json(body, status), origin);
}

async function hashRateLimitKey(value) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(String(value)));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

async function consumePublicRateLimit(env, scope, limit, windowSeconds) {
  const now = Math.floor(Date.now() / 1000);
  const cutoff = now - windowSeconds;
  const row = await env.DB.prepare(
    "INSERT INTO me_testnet_public_rate_limits (scope_key, window_started_at, request_count) VALUES (?, ?, 1) ON CONFLICT(scope_key) DO UPDATE SET window_started_at = CASE WHEN window_started_at <= ? THEN ? ELSE window_started_at END, request_count = CASE WHEN window_started_at <= ? THEN 1 ELSE request_count + 1 END RETURNING request_count"
  ).bind(scope, now, cutoff, now, cutoff).first();
  return Number(row?.request_count || 0) <= limit;
}

async function createPublicTestnetOrder(request, env, origin) {
  let input;
  try { input = await readJson(request); }
  catch (error) {
    return publicJson({ error: error.message === "request_too_large" ? "request_too_large" : "invalid_json" },
      error.message === "request_too_large" ? 413 : 400, origin);
  }
  if (!input || typeof input !== "object" || Array.isArray(input) ||
      Object.keys(input).some((key) => !["requestedMec", "expectedSender", "payoutRecipient", "idempotencyKey"].includes(key))) {
    return publicJson({ error: "invalid_public_order_fields" }, 400, origin);
  }
  if (typeof input.idempotencyKey !== "string" || !IDEMPOTENCY_KEY.test(input.idempotencyKey)) {
    return publicJson({ error: "idempotency_key_invalid" }, 400, origin);
  }
  if (!isValidMeBech32Address(input.expectedSender)) {
    return publicJson({ error: "expected_sender_invalid" }, 400, origin);
  }
  if (!isAddress(input.payoutRecipient)) {
    return publicJson({ error: "payout_recipient_invalid" }, 400, origin);
  }
  if (!isValidMeBech32Address(env.ME_TESTNET_DEPOSIT_ADDRESS)) {
    return publicJson({ error: "me_testnet_deposit_address_not_configured" }, 503, origin);
  }
  if (!env.DB || typeof env.DB.prepare !== "function") {
    return publicJson({ error: "testnet_database_not_configured" }, 503, origin);
  }

  const clientIp = request.headers.get("cf-connecting-ip");
  if (!clientIp) return publicJson({ error: "client_ip_unavailable" }, 503, origin);
  const ipScope = "ip:create:" + await hashRateLimitKey(clientIp);
  if (!await consumePublicRateLimit(env, ipScope, 10, 3600)) {
    return publicJson({ error: "public_order_rate_limited" }, 429, origin);
  }
  const senderScope = "sender:create:" + await hashRateLimitKey(input.expectedSender.toLowerCase());
  if (!await consumePublicRateLimit(env, senderScope, 4, 3600)) {
    return publicJson({ error: "sender_order_rate_limited" }, 429, origin);
  }

  let requestedMecBaseUnits;
  try { requestedMecBaseUnits = parseRequestedMec(input.requestedMec); }
  catch (error) {
    return publicJson({ error: error.message || "requested_mec_amount_invalid" }, 400, origin);
  }

  // Resolve idempotency before reading today's price so a retry after UTC
  // midnight always returns the original immutable quote.
  const existing = await env.DB.prepare(
    "SELECT * FROM me_testnet_orders WHERE idempotency_key = ? LIMIT 1"
  ).bind(input.idempotencyKey).first();
  if (existing) {
    const same = existing.expected_sender?.toLowerCase() === input.expectedSender.toLowerCase() &&
      getAddress(existing.payout_recipient) === getAddress(input.payoutRecipient) &&
      existing.requested_mec_base_units === requestedMecBaseUnits;
    if (!same) return publicJson({ error: "order_idempotency_conflict" }, 409, origin);
    const cancelled = await env.DB.prepare(
      "SELECT order_id FROM me_testnet_order_cancellations WHERE order_id = ?"
    ).bind(existing.order_id).first();
    return publicJson({
      orderId: existing.order_id, status: cancelled ? "CANCELLED" : existing.status,
      sourceNetwork: CHAIN_ID, payoutNetwork: "bsc-testnet",
      depositAddress: existing.deposit_address,
      requestedMec: formatMecBaseUnits(existing.requested_mec_base_units),
      feeMec: formatMecBaseUnits(existing.fee_mec_base_units),
      totalMecToSend: formatMecBaseUnits(existing.expected_mec_base_units),
      usdtPayout: formatUsdtBaseUnits(existing.locked_usdt_base_units),
      lockedRate: existing.locked_rate, feeRatePercent: "4%",
      quoteCreatedAt: existing.quote_created_at,
      note: "Idempotent retry; original locked quote returned."
    }, 200, origin);
  }

  let quote;
  try { quote = buildPublicTestnetQuote({ requestedMec: input.requestedMec }); }
  catch (error) {
    const known = ["requested_mec_amount_invalid", "requested_mec_amount_out_of_range", "testnet_usdt_payout_exceeds_cap"];
    const code = known.includes(error.message) ? error.message : "quote_calculation_failed";
    return publicJson({ error: code }, 400, origin);
  }

  const activeSenderOrder = await env.DB.prepare(
    "SELECT o.order_id, o.status FROM me_testnet_orders o WHERE lower(o.expected_sender) = lower(?) AND o.status IN ('AWAITING_MEC', 'MEC_VERIFIED', 'PAYOUT_QUEUED', 'REVIEW') AND NOT EXISTS (SELECT 1 FROM me_testnet_order_cancellations c WHERE c.order_id = o.order_id) AND NOT (o.status = 'PAYOUT_QUEUED' AND o.payout_intent_status = 'CONFIRMED' AND o.payout_request_id IS NOT NULL AND EXISTS (SELECT 1 FROM testnet_payout_requests p WHERE p.request_id = o.payout_request_id AND p.status = 'CONFIRMED' AND p.tx_hash IS NOT NULL AND lower(p.tx_hash) = lower(o.payout_tx_hash))) LIMIT 1"
  ).bind(input.expectedSender).first();
  if (activeSenderOrder) {
    return publicJson({ error: "sender_has_active_me_testnet_order", activeOrderId: activeSenderOrder.order_id }, 409, origin);
  }

  const orderId = "ME-TN-" + [...crypto.getRandomValues(new Uint8Array(16))]
    .map((value) => value.toString(16).padStart(2, "0")).join("");
  const quoteCreatedAt = new Date().toISOString();
  try {
    const result = await env.DB.prepare(
      "INSERT INTO me_testnet_orders (order_id, idempotency_key, source_network_id, expected_sender, deposit_address, expected_mec_base_units, payout_recipient, locked_usdt_base_units, status, requested_mec_base_units, fee_mec_base_units, locked_rate, quote_created_at, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'AWAITING_MEC', ?, ?, ?, ?, ?, ?) ON CONFLICT(idempotency_key) DO NOTHING"
    ).bind(orderId, input.idempotencyKey, CHAIN_ID, input.expectedSender,
      env.ME_TESTNET_DEPOSIT_ADDRESS, quote.expectedTotalMecBaseUnits,
      getAddress(input.payoutRecipient), quote.lockedUsdtBaseUnits,
      quote.requestedMecBaseUnits, quote.feeMecBaseUnits, quote.lockedRate,
      quoteCreatedAt, quoteCreatedAt, quoteCreatedAt).run();
    if (Number(result.meta?.changes ?? 0) !== 1) {
      return publicJson({ error: "order_claim_conflict" }, 409, origin);
    }
  } catch {
    return publicJson({ error: "sender_or_order_id_conflict" }, 409, origin);
  }

  return publicJson({
    orderId, status: "AWAITING_MEC", sourceNetwork: CHAIN_ID,
    payoutNetwork: "bsc-testnet", depositAddress: env.ME_TESTNET_DEPOSIT_ADDRESS,
    denom: "umec", requestedMec: quote.requestedMec, feeMec: quote.feeMec,
    totalMecToSend: quote.totalMecToSend, usdtPayout: quote.usdtPayout,
    lockedRate: quote.lockedRate, feeRatePercent: "4%",
    quoteCreatedAt,
    note: "ME Testnet and BSC Testnet assets only. Send the exact total MEC amount from the registered sender."
  }, 201, origin);
}


async function readPublicTestnetOrderStatus(request, env, orderId, origin) {
  const clientIp = request.headers.get("cf-connecting-ip");
  if (!clientIp) return publicJson({ error: "client_ip_unavailable" }, 503, origin);
  const scope = "ip:status:" + await hashRateLimitKey(clientIp);
  if (!await consumePublicRateLimit(env, scope, 60, 60)) {
    return publicJson({ error: "public_status_rate_limited" }, 429, origin);
  }
  const row = await env.DB.prepare(
    "SELECT order_id, status, source_tx_hash, payout_intent_status, payout_request_id, payout_tx_hash, expected_mec_base_units, locked_usdt_base_units, locked_rate, quote_created_at FROM me_testnet_orders WHERE order_id = ?"
  ).bind(orderId).first();
  if (!row) return publicJson({ error: "me_testnet_order_not_found" }, 404, origin);
  const cancellation = await env.DB.prepare(
    "SELECT cancelled_at FROM me_testnet_order_cancellations WHERE order_id = ?"
  ).bind(orderId).first();
  const payoutRequestId = row.payout_request_id ||
    (/^ME-TN-([a-fA-F0-9]{32})$/.test(orderId) ? orderId.replace(/^ME-TN-/, "MECUSDT-TN-") : orderId);
  let payout = payoutRequestId ? await env.DB.prepare(
    "SELECT status, tx_hash FROM testnet_payout_requests WHERE request_id = ?"
  ).bind(payoutRequestId).first() : null;
  // Compatibility for legacy Testnet rows whose payout request used orderId directly.
  if (!payout && payoutRequestId !== orderId) {
    payout = await env.DB.prepare(
      "SELECT status, tx_hash FROM testnet_payout_requests WHERE request_id = ?"
    ).bind(orderId).first();
  }
  const payoutTxHash = payout?.tx_hash || null;
  const payoutConfirmed = row.status === "PAYOUT_QUEUED" &&
    row.payout_intent_status === "CONFIRMED" &&
    payout?.status === "CONFIRMED" &&
    Boolean(payoutTxHash) &&
    row.payout_tx_hash?.toLowerCase() === payoutTxHash.toLowerCase() &&
    row.payout_request_id === payoutRequestId;
  const publicStatus = cancellation ? "CANCELLED" : (payoutConfirmed ? "SELESAI" : row.status);
  return publicJson({
    orderId: row.order_id,
    status: publicStatus,
    sourceNetwork: CHAIN_ID,
    payoutNetwork: "bsc-testnet",
    sourceTxHash: row.source_tx_hash || null,
    payoutIntentStatus: row.payout_intent_status || null,
    payoutTransferStatus: payout?.status || null,
    payoutTxHash,
    payoutExplorerUrl: payoutTxHash ? "https://testnet.bscscan.com/tx/" + payoutTxHash : null,
    totalMecToSendBaseUnits: row.expected_mec_base_units,
    usdtPayoutBaseUnits: row.locked_usdt_base_units,
    lockedRate: row.locked_rate,
    quoteCreatedAt: row.quote_created_at
  }, 200, origin);
}

async function verifyPublicTestnetOrder(request, env, orderId, origin) {
  const clientIp = request.headers.get("cf-connecting-ip");
  if (!clientIp) return publicJson({ error: "client_ip_unavailable" }, 503, origin);
  const scope = "ip:verify:" + await hashRateLimitKey(clientIp);
  if (!await consumePublicRateLimit(env, scope, 30, 60)) {
    return publicJson({ error: "public_verify_rate_limited" }, 429, origin);
  }
  const response = await verifyOrderDeposit(request, env, orderId);
  return withPublicCors(response, origin);
}

function validateTrustedMeTestnetEvidence(candidate, order, expectedTxHash, env) {
  if (!candidate || typeof candidate !== "object" || candidate.verified !== true ||
      candidate.sourceNetwork !== CHAIN_ID ||
      typeof candidate.txHash !== "string" || !HASH.test(candidate.txHash) ||
      candidate.txHash.toUpperCase() !== expectedTxHash.toUpperCase()) {
    throw new Error("me_testnet_block_evidence_invalid");
  }
  const height = String(candidate.height || "");
  const latestHeight = String(candidate.latestHeight || "");
  if (!/^[1-9][0-9]*$/.test(height) || !/^[1-9][0-9]*$/.test(latestHeight)) {
    throw new Error("me_testnet_block_height_invalid");
  }
  const heightBig = BigInt(height);
  const latestBig = BigInt(latestHeight);
  if (latestBig < heightBig) throw new Error("me_testnet_node_height_behind_transaction");
  const confirmationsBig = latestBig - heightBig + 1n;
  const minConfirmations = Number(env.ME_TESTNET_MIN_CONFIRMATIONS || 3);
  if (!Number.isInteger(minConfirmations) || minConfirmations < 1 || minConfirmations > 100 ||
      confirmationsBig < BigInt(minConfirmations)) {
    throw new Error("me_testnet_transaction_not_finalized");
  }
  if (candidate.sender !== order.expected_sender ||
      candidate.recipient !== order.deposit_address ||
      String(candidate.amountBaseUnits || "") !== String(order.expected_mec_base_units) ||
      candidate.denom !== "umec") {
    throw new Error("me_testnet_block_evidence_order_mismatch");
  }
  return Object.freeze({
    verified: true,
    sourceNetwork: CHAIN_ID,
    txHash: candidate.txHash.toUpperCase(),
    height,
    latestHeight,
    confirmations: Number(confirmationsBig),
    sender: candidate.sender,
    recipient: candidate.recipient,
    amountBaseUnits: String(candidate.amountBaseUnits),
    denom: "umec",
    verificationSource: candidate.verificationSource || "verified_me_testnet_block_and_results"
  });
}

async function verifyOrderDeposit(request, env, orderId, trustedBlockEvidence = null) {
  let input;
  try { input = await readJson(request, 2048); }
  catch { return json({ error: "invalid_json" }, 400); }
  if (!input || typeof input !== "object" || Array.isArray(input) ||
      Object.keys(input).some((key) => key !== "txHash") ||
      typeof input.txHash !== "string" || !HASH.test(input.txHash)) {
    return json({ error: "invalid_transaction_hash" }, 400);
  }

  const order = await env.DB.prepare("SELECT * FROM me_testnet_orders WHERE order_id = ?").bind(orderId).first();
  if (!order) return json({ error: "me_testnet_order_not_found" }, 404);
  const cancellation = await env.DB.prepare(
    "SELECT cancelled_at FROM me_testnet_order_cancellations WHERE order_id = ?"
  ).bind(orderId).first();
  if (cancellation) return json({ orderId, status: "CANCELLED", error: "order_cancelled" }, 409);
  if (order.status === "REVIEW") return json({ orderId, status: "REVIEW", error: "order_requires_manual_review" }, 409);
  if (order.source_tx_hash && order.source_tx_hash.toUpperCase() !== input.txHash.toUpperCase()) {
    return json({ error: "order_already_bound_to_another_transaction" }, 409);
  }
  if (order.status === "PAYOUT_QUEUED") {
    const intent = await env.DB.prepare(
      "SELECT status, source_tx_hash FROM me_testnet_payout_intents WHERE order_id = ?"
    ).bind(orderId).first();
    if (intent?.source_tx_hash?.toUpperCase() === order.source_tx_hash?.toUpperCase() &&
        intent.status === "REVIEW") {
      const reviewUpdate = await env.DB.prepare(
        "UPDATE me_testnet_orders SET status = 'REVIEW', payout_intent_status = 'REVIEW', updated_at = ? WHERE order_id = ? AND source_tx_hash = ? AND status = 'PAYOUT_QUEUED'"
      ).bind(new Date().toISOString(), orderId, order.source_tx_hash).run();
      const current = await env.DB.prepare(
        "SELECT * FROM me_testnet_orders WHERE order_id = ?"
      ).bind(orderId).first();
      if ((Number(reviewUpdate.meta?.changes ?? 0) !== 1 &&
          !(current?.status === "REVIEW" && current?.payout_intent_status === "REVIEW")) ||
          current?.source_tx_hash?.toUpperCase() !== order.source_tx_hash?.toUpperCase()) {
        return json({ orderId, status: current?.status || "UNKNOWN",
          payoutIntentStatus: current?.payout_intent_status || "UNKNOWN",
          error: "order_review_state_conflict" }, 409);
      }
      return json({ orderId, status: "REVIEW", sourceTxHash: order.source_tx_hash,
        payoutIntentStatus: "REVIEW", error: "payout_intent_requires_manual_review" }, 409);
    }
    if (intent?.source_tx_hash?.toUpperCase() !== order.source_tx_hash?.toUpperCase() ||
        intent.status !== "QUEUED") {
      return json({ orderId, status: order.status,
        payoutIntentStatus: intent?.status || "UNKNOWN",
        error: "payout_intent_state_mismatch" }, 409);
    }
    return json({ orderId, status: order.status, sourceTxHash: order.source_tx_hash, payoutIntentStatus: "QUEUED" });
  }

  let evidence;
  try {
    if (trustedBlockEvidence) {
      // This evidence is supplied only by the server-side sequential block
      // scanner after validating the block, successful result, exact MsgSend,
      // transaction hash, order match, and confirmation depth.
      evidence = validateTrustedMeTestnetEvidence(trustedBlockEvidence, order, input.txHash, env);
    } else if (order.status === "MEC_VERIFIED" &&
        order.source_tx_hash?.toUpperCase() === input.txHash.toUpperCase() &&
        typeof order.source_evidence_json === "string") {
      // Retry payout-intent delivery from the already persisted, order-bound
      // verification evidence. Do not depend on a second upstream /tx lookup.
      let persistedEvidence;
      try { persistedEvidence = JSON.parse(order.source_evidence_json); } catch {}
      evidence = validateTrustedMeTestnetEvidence(persistedEvidence, order, input.txHash, env);
    } else {
      evidence = await verifyMeTestnetBankSend({
        txHash: input.txHash,
        expectedSender: order.expected_sender,
        expectedRecipient: order.deposit_address,
        expectedAmountBaseUnits: order.expected_mec_base_units,
        fetchImpl: typeof env.ME_TESTNET_FETCH === "function" ? env.ME_TESTNET_FETCH : fetch,
        minConfirmations: Number(env.ME_TESTNET_MIN_CONFIRMATIONS || 3)
      });
    }
  } catch (error) {
    const code = String(error?.message || "me_testnet_verification_failed");
    const status = code === "me_testnet_transaction_not_found" || code === "me_testnet_transaction_not_finalized" ? 409 : 422;
    // Keep upstream endpoint details out of order verification responses.
    // Admin-only /diagnose-https remains the dedicated diagnostic surface.
    return json({ orderId, status: "AWAITING_MEC", error: code }, status);
  }

  const now = new Date().toISOString();
  const evidenceJson = JSON.stringify(evidence);
  const saved = await env.DB.prepare(
    "UPDATE me_testnet_orders SET status = 'MEC_VERIFIED', source_tx_hash = ?, verified_mec_base_units = ?, source_height = ?, source_evidence_json = ?, updated_at = ? WHERE order_id = ? AND status IN ('AWAITING_MEC', 'MEC_VERIFIED') AND (source_tx_hash IS NULL OR source_tx_hash = ?) AND NOT EXISTS (SELECT 1 FROM me_testnet_order_cancellations c WHERE c.order_id = me_testnet_orders.order_id)"
  ).bind(evidence.txHash, evidence.amountBaseUnits, evidence.height, evidenceJson, now, orderId, evidence.txHash).run();
  if (Number(saved.meta?.changes ?? 0) !== 1) {
    const cancelled = await env.DB.prepare(
      "SELECT order_id FROM me_testnet_order_cancellations WHERE order_id = ?"
    ).bind(orderId).first();
    if (cancelled) return json({ orderId, status: "CANCELLED", error: "order_cancelled" }, 409);
    const latest = await env.DB.prepare("SELECT * FROM me_testnet_orders WHERE order_id = ?").bind(orderId).first();
    if (!latest || latest.source_tx_hash?.toUpperCase() !== evidence.txHash.toUpperCase()) {
      return json({ error: "order_verification_state_conflict" }, 409);
    }
  }

  const latestOrder = await env.DB.prepare("SELECT * FROM me_testnet_orders WHERE order_id = ?").bind(orderId).first();
  const delivery = await deliverPayoutIntent(latestOrder, evidence, env);
  if (delivery.review) {
    await env.DB.prepare(
      "UPDATE me_testnet_orders SET status = 'REVIEW', payout_intent_status = 'REVIEW', updated_at = ? WHERE order_id = ? AND source_tx_hash = ? AND status IN ('MEC_VERIFIED', 'REVIEW')"
    ).bind(new Date().toISOString(), orderId, evidence.txHash).run();
    const current = await env.DB.prepare(
      "SELECT * FROM me_testnet_orders WHERE order_id = ?"
    ).bind(orderId).first();
    if (current?.status !== "REVIEW" ||
        current?.source_tx_hash?.toUpperCase() !== evidence.txHash.toUpperCase() ||
        current?.payout_intent_status !== "REVIEW") {
      return json({ orderId, status: current?.status || "UNKNOWN",
        payoutIntentStatus: current?.payout_intent_status || "UNKNOWN",
        error: "order_review_state_conflict" }, 409);
    }
    return json({ orderId, status: "REVIEW", sourceTxHash: evidence.txHash,
      payoutIntentStatus: "REVIEW", error: "payout_intent_requires_manual_review" }, 409);
  }
  if (!delivery.queued) {
    return json({
      orderId, status: "MEC_VERIFIED", sourceNetwork: CHAIN_ID,
      sourceTxHash: evidence.txHash, verifiedMecBaseUnits: evidence.amountBaseUnits,
      payoutIntentStatus: "PENDING_DELIVERY", note: delivery.reason
    }, 202);
  }

  const queued = await env.DB.prepare(
    "UPDATE me_testnet_orders SET status = 'PAYOUT_QUEUED', payout_intent_status = 'QUEUED', updated_at = ? WHERE order_id = ? AND source_tx_hash = ? AND status = 'MEC_VERIFIED'"
  ).bind(new Date().toISOString(), orderId, evidence.txHash).run();
  if (Number(queued.meta?.changes ?? 0) !== 1) {
    // The inbox may have accepted the immutable intent while this order was
    // concurrently moved to REVIEW or another state. Never report a queued
    // order unless the authoritative ME order row confirms that transition.
    const current = await env.DB.prepare(
      "SELECT * FROM me_testnet_orders WHERE order_id = ?"
    ).bind(orderId).first();
    if (!current || current.source_tx_hash?.toUpperCase() !== evidence.txHash.toUpperCase() ||
        current.status !== "PAYOUT_QUEUED" || current.payout_intent_status !== "QUEUED") {
      // Both Workers share the isolated Testnet D1. If a concurrent operator
      // moved this order to REVIEW after the inbox accepted the intent, move
      // that queued intent to REVIEW too; never leave an executable-looking
      // QUEUED record detached from an order that requires manual review.
      if (current?.status === "REVIEW" &&
          current.source_tx_hash?.toUpperCase() === evidence.txHash.toUpperCase()) {
        const intentReviewUpdate = await env.DB.prepare(
          "UPDATE me_testnet_payout_intents SET status = 'REVIEW', updated_at = ? WHERE order_id = ? AND source_tx_hash = ? AND status = 'QUEUED'"
        ).bind(new Date().toISOString(), orderId, evidence.txHash.toUpperCase()).run();
        const currentIntent = await env.DB.prepare(
          "SELECT status, source_tx_hash FROM me_testnet_payout_intents WHERE order_id = ?"
        ).bind(orderId).first();
        if (Number(intentReviewUpdate.meta?.changes ?? 0) !== 1 &&
            !(currentIntent?.status === "REVIEW" &&
              currentIntent?.source_tx_hash?.toUpperCase() === evidence.txHash.toUpperCase())) {
          return json({
            orderId, status: "REVIEW", payoutIntentStatus: currentIntent?.status || "UNKNOWN",
            error: "payout_intent_review_state_conflict"
          }, 409);
        }
      }
      return json({
        orderId, status: current?.status || "UNKNOWN",
        error: "order_payout_queue_state_conflict",
        payoutIntentStatus: current?.status === "REVIEW" ? "REVIEW" : (current?.payout_intent_status || "UNKNOWN")
      }, 409);
    }
  }
  const autoPayout = await triggerAutomaticPayout(orderId, env);
  return json({
    orderId, status: "PAYOUT_QUEUED", sourceNetwork: CHAIN_ID,
    sourceTxHash: evidence.txHash, verifiedMecBaseUnits: evidence.amountBaseUnits,
    payoutIntentStatus: "QUEUED",
    autoPayout,
    note: autoPayout.triggered
      ? "Verified intent accepted; automatic Testnet payout request submitted for processing."
      : "Verified intent is queued. Automatic payout remains disabled or requires operational review."
  }, 202);
}

async function cancelAwaitingMeTestnetOrder(request, env, orderId) {
  const order = await env.DB.prepare(
    "SELECT order_id, status, source_tx_hash FROM me_testnet_orders WHERE order_id = ?"
  ).bind(orderId).first();
  if (!order) return json({ error: "me_testnet_order_not_found" }, 404);
  const existing = await env.DB.prepare(
    "SELECT cancelled_at FROM me_testnet_order_cancellations WHERE order_id = ?"
  ).bind(orderId).first();
  if (existing) return json({ orderId, status: "CANCELLED", cancelledAt: existing.cancelled_at,
    note: "Order was already safely cancelled; no deposit or payout was processed." });
  if (order.status !== "AWAITING_MEC" || order.source_tx_hash) {
    return json({ error: "order_not_cancellable", status: order.status,
      note: "Only an AWAITING_MEC order with no source transaction can be cancelled." }, 409);
  }
  const cancelledAt = new Date().toISOString();
  const result = await env.DB.prepare(
    "INSERT INTO me_testnet_order_cancellations (order_id, cancelled_at, reason) SELECT order_id, ?, 'ADMIN_CANCELLED_AWAITING_MEC' FROM me_testnet_orders WHERE order_id = ? AND status = 'AWAITING_MEC' AND source_tx_hash IS NULL AND NOT EXISTS (SELECT 1 FROM me_testnet_payout_intents i WHERE i.order_id = me_testnet_orders.order_id) AND NOT EXISTS (SELECT 1 FROM me_testnet_github_verification_evidence e WHERE e.order_id = me_testnet_orders.order_id) ON CONFLICT(order_id) DO NOTHING"
  ).bind(cancelledAt, orderId).run();
  if (Number(result.meta?.changes ?? 0) === 1) return json({ orderId, status: "CANCELLED", cancelledAt,
    note: "Order cancelled. No MEC deposit, payout intent, signing, or transfer was processed." });
  const latest = await env.DB.prepare(
    "SELECT cancelled_at FROM me_testnet_order_cancellations WHERE order_id = ?"
  ).bind(orderId).first();
  if (latest) return json({ orderId, status: "CANCELLED", cancelledAt: latest.cancelled_at });
  const current = await env.DB.prepare(
    "SELECT status, source_tx_hash FROM me_testnet_orders WHERE order_id = ?"
  ).bind(orderId).first();
  return json({ error: "order_cancellation_precondition_failed", status: current?.status || "UNKNOWN",
    hasSourceTransaction: Boolean(current?.source_tx_hash) }, 409);
}

async function queueFromGithubEvidence(request, env, orderId) {
  if (request.method !== "POST") return json({ error: "method_not_allowed" }, 405);
  let input;
  try { input = await readJson(request, 2048); }
  catch { return json({ error: "invalid_json" }, 400); }
  if (!input || typeof input !== "object" || Array.isArray(input) ||
      Object.keys(input).some((key) => key !== "txHash") ||
      typeof input.txHash !== "string" || !HASH.test(input.txHash)) {
    return json({ error: "invalid_transaction_hash" }, 400);
  }

  const order = await env.DB.prepare(
    "SELECT * FROM me_testnet_orders WHERE order_id = ?"
  ).bind(orderId).first();
  if (!order) return json({ error: "me_testnet_order_not_found" }, 404);
  const cancellation = await env.DB.prepare(
    "SELECT cancelled_at FROM me_testnet_order_cancellations WHERE order_id = ?"
  ).bind(orderId).first();
  if (cancellation) return json({ orderId, status: "CANCELLED", error: "order_cancelled" }, 409);
  if (order.status === "REVIEW") return json({ orderId, status: "REVIEW", error: "order_requires_manual_review" }, 409);
  if (order.source_tx_hash && order.source_tx_hash.toUpperCase() !== input.txHash.toUpperCase()) {
    return json({ error: "order_already_bound_to_another_transaction" }, 409);
  }

  const stored = await env.DB.prepare(
    "SELECT tx_hash, evidence_json FROM me_testnet_github_verification_evidence WHERE order_id = ?"
  ).bind(orderId).first();
  if (!stored || stored.tx_hash?.toUpperCase() !== input.txHash.toUpperCase()) {
    return json({ error: "github_verification_evidence_not_found" }, 409);
  }

  let savedEvidence;
  try { savedEvidence = JSON.parse(stored.evidence_json); }
  catch { return json({ error: "github_verification_evidence_invalid" }, 409); }
  if (savedEvidence?.chainId !== CHAIN_ID ||
      savedEvidence.txHash?.toUpperCase() !== input.txHash.toUpperCase() ||
      savedEvidence.sender !== order.expected_sender ||
      savedEvidence.recipient !== order.deposit_address ||
      savedEvidence.amountBaseUnits !== order.expected_mec_base_units ||
      savedEvidence.verified !== true ||
      !HASH.test(savedEvidence.txHash || "") ||
      !/^[1-9][0-9]*$/.test(savedEvidence.height || "") ||
      !/^[1-9][0-9]*$/.test(savedEvidence.latestHeight || "") ||
      !Number.isSafeInteger(savedEvidence.confirmations) || savedEvidence.confirmations < 3 ||
      BigInt(savedEvidence.latestHeight) - BigInt(savedEvidence.height) + 1n !== BigInt(savedEvidence.confirmations)) {
    return json({ error: "github_verification_evidence_mismatch" }, 409);
  }

  const evidence = {
    txHash: savedEvidence.txHash.toUpperCase(),
    sender: savedEvidence.sender,
    recipient: savedEvidence.recipient,
    amountBaseUnits: savedEvidence.amountBaseUnits,
    height: savedEvidence.height,
    latestHeight: savedEvidence.latestHeight,
    confirmations: savedEvidence.confirmations,
    verified: true
  };

  if (order.status === "AWAITING_MEC") {
    const now = new Date().toISOString();
    const saved = await env.DB.prepare(
      "UPDATE me_testnet_orders SET status = 'MEC_VERIFIED', source_tx_hash = ?, verified_mec_base_units = ?, source_height = ?, source_evidence_json = ?, updated_at = ? WHERE order_id = ? AND status = 'AWAITING_MEC' AND (source_tx_hash IS NULL OR upper(source_tx_hash) = upper(?)) AND NOT EXISTS (SELECT 1 FROM me_testnet_order_cancellations c WHERE c.order_id = me_testnet_orders.order_id)"
    ).bind(evidence.txHash, evidence.amountBaseUnits, evidence.height, JSON.stringify(evidence), now, orderId, evidence.txHash).run();
    if (Number(saved.meta?.changes ?? 0) !== 1) {
      const latest = await env.DB.prepare("SELECT status, source_tx_hash FROM me_testnet_orders WHERE order_id = ?")
        .bind(orderId).first();
      if (latest?.status !== "MEC_VERIFIED" || latest.source_tx_hash?.toUpperCase() !== evidence.txHash) {
        return json({ orderId, status: latest?.status || "UNKNOWN", error: "order_verification_state_conflict" }, 409);
      }
    }
  } else if (order.status !== "MEC_VERIFIED" && order.status !== "PAYOUT_QUEUED") {
    return json({ orderId, status: order.status, error: "order_not_eligible_for_github_evidence" }, 409);
  }

  const latestOrder = await env.DB.prepare(
    "SELECT * FROM me_testnet_orders WHERE order_id = ?"
  ).bind(orderId).first();
  if (latestOrder.status === "PAYOUT_QUEUED") {
    const intent = await env.DB.prepare(
      "SELECT status, source_tx_hash FROM me_testnet_payout_intents WHERE order_id = ?"
    ).bind(orderId).first();
    if (intent?.status === "QUEUED" && intent.source_tx_hash?.toUpperCase() === evidence.txHash) {
      const autoPayout = await triggerAutomaticPayout(orderId, env);
      return json({
        orderId, status: "PAYOUT_QUEUED", payoutIntentStatus: "QUEUED",
        sourceTxHash: evidence.txHash, idempotent: true, autoPayout,
        note: autoPayout.triggered
          ? "Previously queued verified intent handed to the idempotent automatic Testnet payout processor."
          : "Previously queued verified intent remains queued; automatic payout is disabled or requires operational review."
      }, 202);
    }
    return json({ orderId, status: latestOrder.status, error: "payout_intent_state_mismatch" }, 409);
  }

  const delivery = await deliverPayoutIntent(latestOrder, evidence, env);
  if (delivery.review) {
    await env.DB.prepare(
      "UPDATE me_testnet_orders SET status = 'REVIEW', payout_intent_status = 'REVIEW', updated_at = ? WHERE order_id = ? AND source_tx_hash = ? AND status = 'MEC_VERIFIED'"
    ).bind(new Date().toISOString(), orderId, evidence.txHash).run();
    return json({ orderId, status: "REVIEW", payoutIntentStatus: "REVIEW", error: "payout_intent_requires_manual_review" }, 409);
  }
  if (!delivery.queued) {
    return json({
      orderId, status: "MEC_VERIFIED", sourceNetwork: CHAIN_ID,
      sourceTxHash: evidence.txHash, verifiedMecBaseUnits: evidence.amountBaseUnits,
      payoutIntentStatus: "PENDING_DELIVERY", note: delivery.reason
    }, 202);
  }

  const queued = await env.DB.prepare(
    "UPDATE me_testnet_orders SET status = 'PAYOUT_QUEUED', payout_intent_status = 'QUEUED', updated_at = ? WHERE order_id = ? AND source_tx_hash = ? AND status = 'MEC_VERIFIED' AND NOT EXISTS (SELECT 1 FROM me_testnet_order_cancellations c WHERE c.order_id = me_testnet_orders.order_id)"
  ).bind(new Date().toISOString(), orderId, evidence.txHash).run();
  if (Number(queued.meta?.changes ?? 0) !== 1) {
    const current = await env.DB.prepare("SELECT status, source_tx_hash, payout_intent_status FROM me_testnet_orders WHERE order_id = ?")
      .bind(orderId).first();
    if (current?.status !== "PAYOUT_QUEUED" || current.source_tx_hash?.toUpperCase() !== evidence.txHash ||
        current.payout_intent_status !== "QUEUED") {
      return json({ orderId, status: current?.status || "UNKNOWN", error: "order_queue_state_conflict" }, 409);
    }
  }
  const autoPayout = await triggerAutomaticPayout(orderId, env);
  return json({
    orderId, status: "PAYOUT_QUEUED", payoutIntentStatus: "QUEUED",
    sourceTxHash: evidence.txHash, autoPayout,
    note: autoPayout.triggered
      ? "Verified GitHub evidence accepted; automatic Testnet payout request submitted for processing."
      : "Verified GitHub evidence accepted and queued. Automatic payout remains disabled or requires operational review."
  }, 202);
}

async function readGithubVerificationInput(request, env, orderId) {
  if (request.method !== "GET") return json({ error: "method_not_allowed" }, 405);
  if (!env.DB || typeof env.DB.prepare !== "function") {
    return json({ error: "testnet_database_not_configured" }, 503);
  }
  const order = await env.DB.prepare(
    "SELECT order_id, status, source_network_id, expected_sender, deposit_address, expected_mec_base_units, source_tx_hash FROM me_testnet_orders WHERE order_id = ?"
  ).bind(orderId).first();
  if (!order) return json({ error: "me_testnet_order_not_found" }, 404);
  const cancellation = await env.DB.prepare(
    "SELECT cancelled_at FROM me_testnet_order_cancellations WHERE order_id = ?"
  ).bind(orderId).first();
  if (cancellation) return json({ error: "me_testnet_order_cancelled", status: "CANCELLED" }, 409);
  if (order.status !== "AWAITING_MEC") {
    return json({ error: "me_testnet_order_not_awaiting_mec", status: order.status }, 409);
  }
  return json({
    orderId: order.order_id,
    status: order.status,
    chainId: order.source_network_id,
    expectedSender: order.expected_sender,
    depositAddress: order.deposit_address,
    expectedAmountBaseUnits: order.expected_mec_base_units,
    sourceTxHash: order.source_tx_hash || null
  });
}


async function initializeMeTestnetBlockCursor(request, env) {
  if (request.method !== "POST") return json({ error: "method_not_allowed" }, 405);
  if (!env.DB || typeof env.DB.prepare !== "function") {
    return json({ error: "testnet_database_not_configured" }, 503);
  }
  let input;
  try { input = await readJson(request, 2048); }
  catch { return json({ error: "invalid_json" }, 400); }
  if (!input || typeof input !== "object" || Array.isArray(input) ||
      Object.keys(input).some(key => !["chainId", "height", "confirmation"].includes(key)) ||
      input.chainId !== CHAIN_ID ||
      input.confirmation !== "INITIALIZE_ME_TESTNET_CURSOR" ||
      typeof input.height !== "string" || !/^[1-9][0-9]*$/.test(input.height)) {
    return json({ error: "cursor_initialization_input_invalid" }, 400);
  }
  let height;
  try {
    height = BigInt(input.height);
    if (height > 9_223_372_036_854_775_807n) {
      return json({ error: "cursor_height_too_large" }, 400);
    }
  } catch {
    return json({ error: "cursor_height_invalid" }, 400);
  }

  const existing = await env.DB.prepare(
    "SELECT chain_id, last_processed_height FROM me_testnet_block_scan_state WHERE singleton_id = 1"
  ).bind(1).first();
  if (existing) {
    return json({ error: "me_testnet_block_cursor_already_initialized",
      chainId: existing.chain_id, height: existing.last_processed_height }, 409);
  }

  const fetchImpl = typeof env.ME_TESTNET_FETCH === "function" ? env.ME_TESTNET_FETCH : fetch;
  const rpcUrl = String(env.ME_TESTNET_RPC_URL || "https://beta-hub-26657.explorer-testnet.me").replace(/\/$/, "");
  let statusResponse;
  let statusData;
  try {
    statusResponse = await fetchImpl(rpcUrl + "/status", {
      method: "GET", headers: { accept: "application/json" }, redirect: "manual",
      signal: AbortSignal.timeout(10_000)
    });
    if (!statusResponse?.ok) {
      return json({ error: "me_testnet_rpc_status_unavailable" }, 502);
    }
    statusData = await statusResponse.json();
  } catch {
    return json({ error: "me_testnet_rpc_status_unavailable" }, 502);
  }
  if (statusData?.result?.node_info?.network !== CHAIN_ID) {
    return json({ error: "me_testnet_rpc_chain_id_mismatch" }, 502);
  }
  const latestText = String(statusData?.result?.sync_info?.latest_block_height || "");
  if (!/^[1-9][0-9]*$/.test(latestText)) {
    return json({ error: "me_testnet_rpc_latest_height_invalid" }, 502);
  }
  const latest = BigInt(latestText);
  if (height > latest) {
    return json({ error: "cursor_height_exceeds_latest_block",
      latestHeight: latest.toString() }, 422);
  }

  try {
    await env.DB.prepare(
      "INSERT INTO me_testnet_block_scan_state (singleton_id, chain_id, last_processed_height, updated_at) VALUES (1, ?, ?, ?)"
    ).bind(CHAIN_ID, height.toString(), new Date().toISOString()).run();
  } catch {
    const raced = await env.DB.prepare(
      "SELECT chain_id, last_processed_height FROM me_testnet_block_scan_state WHERE singleton_id = 1"
    ).bind(1).first();
    if (raced) {
      return json({ error: "me_testnet_block_cursor_already_initialized",
        chainId: raced.chain_id, height: raced.last_processed_height }, 409);
    }
    return json({ error: "me_testnet_block_cursor_initialization_failed" }, 503);
  }
  return json({
    ok: true, initialized: true, chainId: CHAIN_ID,
    lastProcessedHeight: height.toString(), latestHeight: latest.toString(),
    scannerEnabled: false, payoutBroadcast: false
  }, 201);
}

async function scanRecentMeTestnetDeposits(env) {
  return scanMeTestnetBlocks(env, {
    verifyDeposit: (request, orderId, blockEvidence) => verifyOrderDeposit(request, env, orderId, blockEvidence)
  });
}

export default {
  async scheduled(controller, env, ctx) {
    // The minute cron remains installed for operational readiness, but the
    // block scanner must be explicitly enabled after an operator initializes
    // and verifies its cursor. Missing configuration is safely disabled.
    if (env.ME_TESTNET_BLOCK_SCAN_ENABLED !== "true") {
      console.log(JSON.stringify({
        event: "me_testnet_auto_scan_skipped",
        reason: "scanner_disabled",
        payoutBroadcast: false
      }));
      return;
    }
    ctx.waitUntil(
      scanRecentMeTestnetDeposits(env)
        .then((result) => {
          console.log(JSON.stringify({ event: "me_testnet_auto_scan", ...result }));
        })
        .catch((error) => {
          console.error(JSON.stringify({
            event: "me_testnet_auto_scan_failed",
            error: String(error?.message || "me_testnet_auto_scan_failed").slice(0, 180)
          }));
        })
    );
  },
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === "/internal/testnet/github-verification-callback") {
      return handleMeTestnetGithubCallback(request, env);
    }
    if (url.pathname === "/internal/me-testnet/hmac-fingerprint") {
      if (request.method !== "GET") return json({ error: "method_not_allowed" }, 405);
      return hmacSecretFingerprint(env.ME_TESTNET_PAYOUT_HMAC_SECRET);
    }
    if (url.pathname === "/health") {
      if (request.method !== "GET") return json({ error: "method_not_allowed" }, 405);
      return json({
        service: "ME Hub Testnet order gateway",
        network: CHAIN_ID,
        mode: "testnet-only",
        payoutBroadcastEnabled: false
      });
    }
    if (url.pathname.startsWith("/api/testnet/")) {
      const origin = allowedPublicOrigin(request, env);
      if (!origin) return json({ error: "public_origin_not_allowed" }, 403);
      if (request.method === "OPTIONS") {
        return new Response(null, { status: 204, headers: {
          "access-control-allow-origin": origin,
          "access-control-allow-methods": "POST, GET, OPTIONS",
          "access-control-allow-headers": "Content-Type",
          "access-control-max-age": "600",
          "vary": "Origin"
        } });
      }
      if (request.method === "POST" && url.pathname === "/api/testnet/orders") {
        return createPublicTestnetOrder(request, env, origin);
      }
      const publicStatusMatch = /^\/api\/testnet\/orders\/([A-Za-z0-9_-]{1,80})$/.exec(url.pathname);
      if (request.method === "GET" && publicStatusMatch) {
        if (!env.DB || typeof env.DB.prepare !== "function") return publicJson({ error: "testnet_database_not_configured" }, 503, origin);
        return readPublicTestnetOrderStatus(request, env, publicStatusMatch[1], origin);
      }
      const publicVerifyMatch = /^\/api\/testnet\/orders\/([A-Za-z0-9_-]{1,80})\/verify$/.exec(url.pathname);
      if (request.method === "POST" && publicVerifyMatch) {
        if (!env.DB || typeof env.DB.prepare !== "function") return publicJson({ error: "testnet_database_not_configured" }, 503, origin);
        return verifyPublicTestnetOrder(request, env, publicVerifyMatch[1], origin);
      }
      return publicJson({ error: "not_found" }, 404, origin);
    }
    if (!url.pathname.startsWith("/admin/me-testnet/")) return json({ error: "not_found" }, 404);
    if (!authorized(request, env)) return json({ error: "unauthorized" }, 401);
    if (url.pathname === "/admin/me-testnet/block-scan-cursor") return initializeMeTestnetBlockCursor(request, env);
    if (url.pathname === "/admin/me-testnet/diagnose-rest") {
      if (request.method !== "GET") return json({ error: "method_not_allowed" }, 405);
      try {
        const diagnostic = await probeMeTestnetRestLatestBlock({ fetchImpl: fetch });
        return json({ ok: true, diagnosticOnly: true, transport: "HTTPS", ...diagnostic,
          orderStatusChanged: false, payoutIntentCreated: false, payoutBroadcast: false });
      } catch (error) {
        return json({
          ok: false, diagnosticOnly: true, transport: "HTTPS",
          error: String(error?.message || "me_testnet_rest_diagnostic_failed"),
          endpoint: error?.endpoint || "rest_latest_block",
          httpStatus: Number.isInteger(error?.httpStatus) ? error.httpStatus : null,
          responseHeaders: error?.responseHeaders && typeof error.responseHeaders === "object" ? error.responseHeaders : {},
          responseBody: typeof error?.responseBody === "string" ? error.responseBody.slice(0, 600) : "",
          orderStatusChanged: false, payoutIntentCreated: false, payoutBroadcast: false
        }, 502);
      }
    }
    const githubQueueMatch = /^\/admin\/me-testnet\/orders\/([A-Za-z0-9_-]{1,80})\/queue-from-github-evidence$/.exec(url.pathname);
    if (githubQueueMatch) return queueFromGithubEvidence(request, env, githubQueueMatch[1]);
    const githubInputMatch = /^\/admin\/me-testnet\/orders\/([A-Za-z0-9_-]{1,80})\/github-input$/.exec(url.pathname);
    if (githubInputMatch) return readGithubVerificationInput(request, env, githubInputMatch[1]);
    if (request.method !== "POST") return json({ error: "method_not_allowed" }, 405);
    const diagnosticMatch = /^\/admin\/me-testnet\/orders\/([A-Za-z0-9_-]{1,80})\/diagnose-https$/.exec(url.pathname);
    if (diagnosticMatch) {
      let input;
      try { input = await readJson(request, 2048); }
      catch { return json({ error: "invalid_json" }, 400); }
      if (!input || typeof input !== "object" || Array.isArray(input) ||
          Object.keys(input).some((key) => key !== "txHash") ||
          typeof input.txHash !== "string" || !HASH.test(input.txHash)) {
        return json({ error: "invalid_transaction_hash" }, 400);
      }
      if (!env.DB || typeof env.DB.prepare !== "function") {
        return json({ error: "testnet_database_not_configured" }, 503);
      }
      const order = await env.DB.prepare("SELECT * FROM me_testnet_orders WHERE order_id = ?")
        .bind(diagnosticMatch[1]).first();
      if (!order) return json({ error: "me_testnet_order_not_found" }, 404);
      try {
        const diagnostic = await verifyMeTestnetBankSend({
          txHash: input.txHash,
          expectedSender: order.expected_sender,
          expectedRecipient: order.deposit_address,
          expectedAmountBaseUnits: order.expected_mec_base_units,
          fetchImpl: fetch
        });
        return json({
          orderId: order.order_id,
          existingOrderStatus: order.status,
          diagnosticOnly: true,
          transport: "HTTPS",
          diagnostic,
          orderStatusChanged: false,
          payoutIntentCreated: false,
          payoutBroadcast: false
        });
      } catch (error) {
        return json({
          orderId: order.order_id,
          existingOrderStatus: order.status,
          diagnosticOnly: true,
          transport: "HTTPS",
          error: String(error?.message || "me_testnet_https_diagnostic_failed"),
          endpoint: error?.endpoint || null,
          httpStatus: Number.isInteger(error?.httpStatus) ? error.httpStatus : null,
          responseHeaders: error?.responseHeaders && typeof error.responseHeaders === "object"
            ? error.responseHeaders
            : {},
          responseBody: typeof error?.responseBody === "string"
            ? error.responseBody.slice(0, 600)
            : "",
          orderStatusChanged: false,
          payoutIntentCreated: false,
          payoutBroadcast: false
        }, 502);
      }
    }
    if (url.pathname === "/admin/me-testnet/hmac-probe") {
      return probePayoutIntentService(env);
    }
    if (!env.DB || typeof env.DB.prepare !== "function") return json({ error: "testnet_database_not_configured" }, 503);

    if (url.pathname === "/admin/me-testnet/orders") {
      return createOrder(request, env);
    }
    const cancelMatch = /^\/admin\/me-testnet\/orders\/([A-Za-z0-9_-]{1,80})\/cancel$/.exec(url.pathname);
    if (cancelMatch) return cancelAwaitingMeTestnetOrder(request, env, cancelMatch[1]);
    const match = /^\/admin\/me-testnet\/orders\/([A-Za-z0-9_-]{1,80})\/verify$/.exec(url.pathname);
    if (match) return verifyOrderDeposit(request, env, match[1]);
    return json({ error: "not_found" }, 404);
  }
};

// Deployment trigger: verify the dedicated ME Testnet gateway build from the connected branch.
