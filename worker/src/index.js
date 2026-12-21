import { inspectBep20TreasuryToken } from "./bsc-token-inspector.js";
import { inspectBuyMecReadiness } from "./buy-mec-diagnostics.js";
import { verifyMeHubTransfer } from "./me-verifier.js";
import { consumePublicRateLimit } from "./public-rate-limit.js";
import { createOrderOnce, recordIncomingTransfer } from "./order-store.js";
import { handleManualPayoutConfirmation } from "./manual-payout.js";
import { handleAdminPayoutQueue } from "./admin-payout-queue.js";
import { handleAdminMeBlockReviewQueue } from "./admin-me-block-review-queue.js";
import { handleAdminOrders } from "./admin-orders.js";
import { calculateMecFeeBaseUnits, calculateMecUsdtQuote } from "./order-logic.js";
import { getCurrentPrice, parseUsdCents, setManualPrice } from "./price-schedule.js";
import { scanMeMainnetBlocks, initializeMeBlockScanCursor } from "./me-block-scanner.js";
import { fetchLatestMeHubBlock } from "./me-block-client.js";
import { scanBscBuyPayments, initializeBscBuyScanCursor, fetchLatestBscMainnetBlock } from "./bsc-buy-block-scanner.js";
import {
  createBuyMecOrderOnce,
  verifyAndRecordBscBuyPayment,
  verifyAndRecordManualMecBuyPayout
} from "./buy-order-store.js";

const BUY_MEC_PAYMENT_TREASURY_ADDRESS = "0x29A6463B7B5c2865568714Efa0aB394CcE49c3F4";
const BSC_CHAIN_ID = 56;
const BSC_USDT_CONTRACT = "0x55d398326f99059fF775485246999027B3197955";
const BSC_USDC_CONTRACT = "0x8AC76a51cc950d9822D68b83fE1Ad97B32Cd580d";
const ME_MAINNET_RECEIVE_ADDRESS = "me1nrnq23purh95la5yfs9ghm5d9yxc0u5qzul4hc";

function authorized(request, token) {
  if (typeof token !== "string" || token.length < 32) return false;
  const supplied = request.headers.get("authorization") || "";
  const expected = `Bearer ${token}`;
  let diff = supplied.length ^ expected.length;
  const length = Math.max(supplied.length, expected.length);
  for (let i = 0; i < length; i++) diff |= (supplied.charCodeAt(i) || 0) ^ (expected.charCodeAt(i) || 0);
  return diff === 0;
}
async function readJsonLimited(request, maxBytes) {
  const reader = request.body?.getReader();
  if (!reader) throw new SyntaxError("invalid_json");
  const chunks = [];
  let total = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) {
      await reader.cancel();
      throw new RangeError("request_too_large");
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

const json = (body, status = 200) => new Response(JSON.stringify(body), {
  status,
  headers: {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store",
    "access-control-allow-origin": "*",
    "access-control-allow-methods": "GET, POST, OPTIONS",
    "access-control-allow-headers": "content-type, authorization, x-request-id"
  }
});

const adminJson = (body, status = 200) => new Response(JSON.stringify(body), {
  status,
  headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" }
});

const PUBLIC_CORS_HEADERS = {
  "access-control-allow-methods": "POST, OPTIONS",
  "access-control-allow-headers": "content-type",
  "access-control-max-age": "600",
  "vary": "Origin"
};
function allowedPublicOrigin(request, env) {
  const origin = request.headers.get("origin");
  if (!origin || typeof env.PUBLIC_APP_ORIGINS !== "string") return null;
  return env.PUBLIC_APP_ORIGINS.split(",").map((item) => item.trim()).includes(origin) ? origin : null;
}
function publicJson(body, status, origin) {
  return new Response(JSON.stringify(body), { status, headers: {
    "content-type": "application/json; charset=utf-8", "cache-control": "no-store",
    ...PUBLIC_CORS_HEADERS, "access-control-allow-origin": origin
  }});
}
function publicGetJson(body, status, origin) {
  const response = publicJson(body, status, origin);
  response.headers.set("access-control-allow-methods", "GET, OPTIONS");
  return response;
}
async function verifyPublicTurnstile(request, input, env, origin, expectedAction) {
  const secret = env.TURNSTILE_SECRET_KEY;
  const token = input?.turnstileToken;
  if (typeof secret !== "string" || secret.length < 20) return { ok: false, status: 503, error: "public_gateway_not_configured" };
  if (typeof token !== "string" || token.length < 10 || token.length > 2048) return { ok: false, status: 400, error: "turnstile_token_required" };
  const form = new URLSearchParams({ secret, response: token });
  const remoteIp = request.headers.get("cf-connecting-ip");
  if (remoteIp && /^[0-9a-fA-F:.]{3,64}$/.test(remoteIp)) form.set("remoteip", remoteIp);
  try {
    const fetchImpl = typeof env.TURNSTILE_FETCH === "function" ? env.TURNSTILE_FETCH : fetch;
    const response = await fetchImpl("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
      method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" },
      body: form.toString(), redirect: "manual", signal: AbortSignal.timeout(8_000)
    });
    if (!response.ok) {
      // Extract only provider error-code identifiers; never log response text or credentials.
      let errorCodes = [];
      try {
        const responseText = await response.text();
        const payload = JSON.parse(responseText);
        if (Array.isArray(payload?.["error-codes"])) {
          errorCodes = payload["error-codes"]
            .filter((code) => typeof code === "string" && /^[a-z0-9_-]{1,64}$/.test(code))
            .slice(0, 8);
        }
      } catch {
        // Non-JSON provider responses are represented only by an empty code list.
      }
      console.warn("turnstile_siteverify_http_error", {
        status: response.status,
        action: expectedAction,
        rayId: request.headers.get("cf-ray") || "unavailable",
        errorCodes
      });
      return { ok: false, status: 503, error: "turnstile_verification_unavailable" };
    }
    const result = await response.json();
    if (result?.success !== true || result.hostname !== new URL(origin).hostname || result.action !== expectedAction) {
      return { ok: false, status: 403, error: "turnstile_verification_failed" };
    }
    return { ok: true };
  } catch (error) {
    // Log only the exception class and request correlation ID, never error text or credentials.
    console.error("turnstile_siteverify_fetch_error", {
      errorName: error instanceof Error ? error.name : "UnknownError",
      action: expectedAction,
      rayId: request.headers.get("cf-ray") || "unavailable"
    });
    return { ok: false, status: 503, error: "turnstile_verification_unavailable" };
  }
}
function isPublicGatewayPath(pathname) {
  return pathname === "/v1/public/orders" ||
    /^\/v1\/public\/orders\/[A-Za-z0-9_-]{1,80}\/verify-mec$/.test(pathname) ||
    /^\/v1\/public\/orders\/MEC-[A-Za-z0-9-]{36}\/status$/.test(pathname) ||
    pathname === "/v1/public/buy-orders" ||
    /^\/v1\/public\/buy-orders\/[A-Za-z0-9_-]{1,80}\/verify-bsc$/.test(pathname) ||
    /^\/v1\/public\/buy-orders\/BUY-MEC-[A-Za-z0-9-]{36}\/status$/.test(pathname);
}
async function handlePublicGateway(request, env, url) {
  const origin = allowedPublicOrigin(request, env);
  if (!origin) return json({ error: "origin_not_allowed" }, 403);
  const sellStatusMatch = url.pathname.match(/^\/v1\/public\/orders\/(MEC-[A-Za-z0-9-]{36})\/status$/);
  if (sellStatusMatch) {
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: {
      ...PUBLIC_CORS_HEADERS, "access-control-allow-methods": "GET, OPTIONS",
      "access-control-allow-origin": origin
    }});
    if (request.method !== "GET") return publicGetJson({ error: "method_not_allowed" }, 405, origin);
    let rateLimit;
    try {
      rateLimit = await consumePublicRateLimit(env.DB, request, "sell_status", env.PUBLIC_RATE_LIMIT_HASH_SECRET);
    } catch {
      return publicGetJson({ error: "public_rate_limit_unavailable" }, 503, origin);
    }
    if (!rateLimit.allowed) {
      const limited = publicGetJson({ error: "rate_limit_exceeded", retryAfter: rateLimit.retryAfter }, 429, origin);
      limited.headers.set("retry-after", String(rateLimit.retryAfter));
      limited.headers.set("x-ratelimit-limit", String(rateLimit.limit));
      return limited;
    }
    try {
      const order = await env.DB.prepare(`
        SELECT o.order_id, o.status, o.requested_mec_base_units,
          o.expected_total_mec_base_units,
          COALESCE(r.total_mec_base_units, '0') AS total_mec_base_units
        FROM mec_usdt_orders o
        LEFT JOIN mec_usdt_receipt_totals r ON r.order_id = o.order_id
        WHERE o.order_id = ?
      `).bind("MEC-" + sellStatusMatch[1].slice(4).toLowerCase()).first();
      if (!order) return publicGetJson({ error: "order_not_found" }, 404, origin);
      const received = BigInt(String(order.total_mec_base_units || "0"));
      const required = BigInt(String(order.expected_total_mec_base_units || "0"));
      const response = publicGetJson({
        orderId: String(order.order_id),
        status: String(order.status),
        requestedMecBaseUnits: String(order.requested_mec_base_units || "0"),
        expectedTotalMecBaseUnits: required.toString(),
        receivedMecBaseUnits: received.toString(),
        remainingMecBaseUnits: (required > received ? required - received : 0n).toString(),
        payoutEnabled: false
      }, 200, origin);
      return response;
    } catch {
      return publicGetJson({ error: "order_status_unavailable" }, 503, origin);
    }
  }
  const statusMatch = url.pathname.match(/^\/v1\/public\/buy-orders\/(BUY-MEC-[A-Za-z0-9-]{36})\/status$/);
  if (statusMatch) {
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: {
      ...PUBLIC_CORS_HEADERS, "access-control-allow-origin": origin, "access-control-allow-methods": "GET, OPTIONS"
    }});
    if (request.method !== "GET") return publicJson({ error: "method_not_allowed" }, 405, origin);
    const privateToken = env.ORDER_VERIFY_TOKEN;
    if (typeof privateToken !== "string" || privateToken.length < 32) return publicJson({ error: "public_gateway_not_configured" }, 503, origin);
    let rateLimit;
    try {
      rateLimit = await consumePublicRateLimit(env.DB, request, "buy_status", env.PUBLIC_RATE_LIMIT_HASH_SECRET);
    } catch {
      return publicJson({ error: "public_rate_limit_unavailable" }, 503, origin);
    }
    if (!rateLimit.allowed) {
      const limited = publicJson({ error: "rate_limit_exceeded", retryAfter: rateLimit.retryAfter }, 429, origin);
      limited.headers.set("retry-after", String(rateLimit.retryAfter));
      limited.headers.set("x-ratelimit-limit", String(rateLimit.limit));
      return limited;
    }
    const internalRequest = new Request(new URL("/v1/buy-orders/BUY-MEC-" + statusMatch[1].slice(8).toLowerCase() + "/status", url.origin), {
      method: "GET", headers: { authorization: "Bearer " + privateToken }
    });
    const internalResponse = await worker.fetch(internalRequest, env);
    const headers = new Headers(internalResponse.headers);
    headers.set("access-control-allow-origin", origin); headers.set("vary", "Origin"); headers.set("cache-control", "no-store");
    return new Response(internalResponse.body, { status: internalResponse.status, statusText: internalResponse.statusText, headers });
  }
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: {
    ...PUBLIC_CORS_HEADERS, "access-control-allow-origin": origin
  }});
  if (request.method !== "POST") return publicJson({ error: "method_not_allowed" }, 405, origin);
  let input;
  try { input = await readJsonLimited(request.clone(), 16_384); }
  catch (error) {
    const tooLarge = error instanceof RangeError && error.message === "request_too_large";
    return publicJson({ error: tooLarge ? "request_too_large" : "invalid_json" }, tooLarge ? 413 : 400, origin);
  }
  if (!input || typeof input !== "object" || Array.isArray(input)) return publicJson({ error: "invalid_json" }, 400, origin);
  const isCreateSell = url.pathname === "/v1/public/orders";
  const isCreateBuy = url.pathname === "/v1/public/buy-orders";
  const isVerifyBuy = /^\/v1\/public\/buy-orders\/[A-Za-z0-9_-]{1,80}\/verify-bsc$/.test(url.pathname);
  const isCreate = isCreateSell || isCreateBuy;
  const fields = isCreateSell
    ? ["idempotencyKey", "requestedMecBaseUnits", "payoutRecipientAddress", "expectedMeSenderAddress", "turnstileToken"]
    : isCreateBuy
      ? ["idempotencyKey", "requestedMecBaseUnits", "stablecoinSymbol", "expectedBscSenderAddress", "expectedMeRecipientAddress", "turnstileToken"]
      : ["txHash", "turnstileToken"];
  if (Object.keys(input).some((key) => !fields.includes(key)) || !Object.prototype.hasOwnProperty.call(input, "turnstileToken")) {
    return publicJson({ error: "invalid_public_fields" }, 400, origin);
  }
  if (isCreateSell || isCreateBuy) {
    const amount = input.requestedMecBaseUnits;
    if (typeof amount !== "string" || !/^[1-9][0-9]{0,77}$/.test(amount) || BigInt(amount) < 10_000_000n) {
      return publicJson({ error: "minimum_mec_amount_not_met" }, 400, origin);
    }
  }
  if (isCreateSell && (
    env.PUBLIC_SELL_ORDER_CREATION_ENABLED !== "true" ||
    env.LIVE_VERIFICATION_ENABLED !== "true" ||
    typeof env.ORDER_VERIFY_TOKEN !== "string" || env.ORDER_VERIFY_TOKEN.length < 32
  )) {
    return publicJson({ error: "sell_order_creation_disabled" }, 503, origin);
  }
  const action = isCreateSell ? "create_order" : isCreateBuy ? "create_buy_order" : isVerifyBuy ? "verify_buy_bsc" : "verify_mec";
  const cleanInput = { ...input };
  delete cleanInput.turnstileToken;
  const internalPath = isCreateSell ? "/v1/orders"
    : isCreateBuy ? "/v1/buy-orders"
      : isVerifyBuy ? url.pathname.replace("/v1/public/buy-orders/", "/v1/buy-orders/")
        : url.pathname.replace("/v1/public/orders/", "/v1/orders/");
  const privateToken = isCreate ? env.ORDER_CREATE_TOKEN : env.ORDER_VERIFY_TOKEN;
  if (typeof privateToken !== "string" || privateToken.length < 32) return publicJson({ error: "public_gateway_not_configured" }, 503, origin);
  // Mirror the internal feature gates before consuming a rate-limit slot.
  if (isCreateBuy || isVerifyBuy) {
    if (env.BUY_MEC_ENABLED !== "true" || env.LIVE_VERIFICATION_ENABLED !== "true") {
      return publicJson({ error: "buy_mec_disabled" }, 503, origin);
    }
  } else if (!isCreateSell && env.LIVE_VERIFICATION_ENABLED !== "true") {
    return publicJson({ error: "live_verification_disabled" }, 503, origin);
  }
  const rateRoute = isCreateSell ? "create_sell" : isCreateBuy ? "create_buy" : isVerifyBuy ? "verify_buy" : "verify_sell";
  let rateLimit;
  try {
    rateLimit = await consumePublicRateLimit(env.DB, request, rateRoute, env.PUBLIC_RATE_LIMIT_HASH_SECRET);
  } catch {
    return publicJson({ error: "public_rate_limit_unavailable" }, 503, origin);
  }
  if (!rateLimit.allowed) {
    const limited = publicJson({ error: "rate_limit_exceeded", retryAfter: rateLimit.retryAfter }, 429, origin);
    limited.headers.set("retry-after", String(rateLimit.retryAfter));
    limited.headers.set("x-ratelimit-limit", String(rateLimit.limit));
    return limited;
  }
  // Apply the cheap per-client limit before calling Cloudflare Turnstile Siteverify.
  const challenge = await verifyPublicTurnstile(request, input, env, origin, action);
  if (!challenge.ok) return publicJson({ error: challenge.error }, challenge.status, origin);
  const internalRequest = new Request(new URL(internalPath, url.origin), {
    method: "POST", headers: { "content-type": "application/json", authorization: "Bearer " + privateToken },
    body: JSON.stringify(cleanInput)
  });
  const internalResponse = await worker.fetch(internalRequest, env);
  const headers = new Headers(internalResponse.headers);
  headers.set("access-control-allow-origin", origin);
  headers.set("vary", "Origin");
  headers.set("cache-control", "no-store");
  return new Response(internalResponse.body, { status: internalResponse.status, statusText: internalResponse.statusText, headers });
}

async function inspectMeMainnet(env) {
  const restUrl = env.ME_MAINNET_REST_URL;
  if (typeof restUrl !== "string" || !restUrl.trim()) return { configured: false, reachable: false, ready: false, reason: "endpoint_not_configured" };
  let endpoint;
  try { endpoint = new URL(restUrl); } catch { return { configured: true, reachable: false, ready: false, reason: "invalid_endpoint_url" }; }
  if (endpoint.protocol !== "https:") return { configured: true, reachable: false, ready: false, reason: "https_required" };
  if (typeof env.ME_MAINNET_REST_ALLOWED_HOST !== "string" ||
      endpoint.hostname.toLowerCase() !== env.ME_MAINNET_REST_ALLOWED_HOST.toLowerCase() ||
      endpoint.username || endpoint.password || endpoint.port) {
    return { configured: true, reachable: false, ready: false, reason: "unapproved_me_hub_host" };
  }
  try {
    const fetchImpl = typeof env.ME_MAINNET_FETCH === "function" ? env.ME_MAINNET_FETCH : fetch;
    const baseUrl = restUrl.endsWith("/") ? restUrl.slice(0, -1) : restUrl;
    const response = await fetchImpl(`${baseUrl}/cosmos/base/tendermint/v1beta1/node_info`, { headers: { accept: "application/json" }, redirect: "manual", signal: AbortSignal.timeout(10_000) });
    if (!response.ok) return { configured: true, reachable: false, ready: false, reason: `http_${response.status}` };
    let payload;
    try { payload = await response.json(); } catch { return { configured: true, reachable: false, ready: false, reason: "invalid_json_response" }; }
    const network = payload.default_node_info?.network || null;
    return { configured: true, reachable: true, ready: network === "me-chain", network, reason: network === "me-chain" ? "mainnet_confirmed" : "wrong_network" };
  } catch (error) {
    const name = error && typeof error === "object" ? error.name : "";
    // Fetch runtimes may wrap the useful socket/TLS code several levels deep.
    // Walk only a short cause chain and never return raw messages or raw codes.
    let causeCode = "";
    let causeName = "";
    let causeDepth = 0;
    let current = error;
    for (let depth = 0; depth < 5 && current && typeof current === "object"; depth += 1) {
      if (depth > 0 && !causeName && typeof current.name === "string") causeName = current.name;
      if (!causeCode && typeof current.code === "string") causeCode = current.code.toUpperCase();
      if (!current.cause || typeof current.cause !== "object") break;
      current = current.cause;
      causeDepth = depth + 1;
    }
    const safeTransportCodes = new Map([
      ["ENOTFOUND", "dns_resolution_failed"],
      ["EAI_AGAIN", "dns_temporary_failure"],
      ["ECONNREFUSED", "connection_refused"],
      ["ECONNRESET", "connection_reset"],
      ["ETIMEDOUT", "transport_timeout"],
      ["UND_ERR_CONNECT_TIMEOUT", "transport_timeout"],
      ["UND_ERR_HEADERS_TIMEOUT", "transport_timeout"],
      ["UND_ERR_SOCKET", "connection_reset"],
      ["ERR_SOCKET_CLOSED", "connection_reset"],
      ["CERT_HAS_EXPIRED", "tls_certificate_expired"],
      ["ERR_TLS_CERT_ALTNAME_INVALID", "tls_hostname_mismatch"],
      ["UNABLE_TO_VERIFY_LEAF_SIGNATURE", "tls_certificate_untrusted"],
      ["ERR_SSL_WRONG_VERSION_NUMBER", "tls_handshake_failed"]
    ]);
    const transportCode = safeTransportCodes.get(causeCode);
    const timedOut = name === "TimeoutError" || name === "AbortError" ||
      transportCode === "transport_timeout";
    const reason = timedOut ? "request_timeout" :
      error instanceof TypeError ? "network_error" : "request_failed";
    const diagnosticCode = timedOut && !transportCode ? "request_timeout" :
      error instanceof TypeError ? (transportCode || "transport_error_unclassified") :
      "request_failed";
    const safeNames = new Set(["TypeError", "Error", "AbortError", "TimeoutError", "DOMException"]);
    return {
      configured: true, reachable: false, ready: false, reason, diagnosticCode,
      diagnosticContext: {
        errorName: safeNames.has(name) ? name : "OtherError",
        causeName: safeNames.has(causeName) ? causeName : (causeName ? "OtherError" : null),
        causeDepth,
        causePresent: Boolean(error && typeof error === "object" && error.cause)
      }
    };
  }
}
async function inspectMeRpc(env) {
  const rpcUrl = env.ME_MAINNET_RPC_URL;
  if (typeof rpcUrl !== "string" || !rpcUrl.trim()) {
    return { configured: false, reachable: false, ready: false, reason: "endpoint_not_configured" };
  }
  let endpoint;
  try { endpoint = new URL(rpcUrl); } catch {
    return { configured: true, reachable: false, ready: false, reason: "invalid_endpoint_url" };
  }
  if (endpoint.protocol !== "https:" || typeof env.ME_MAINNET_RPC_ALLOWED_HOST !== "string" ||
      endpoint.hostname.toLowerCase() !== env.ME_MAINNET_RPC_ALLOWED_HOST.toLowerCase() ||
      endpoint.username || endpoint.password || endpoint.port) {
    return { configured: true, reachable: false, ready: false, reason: "unapproved_me_rpc_host" };
  }
  try {
    const fetchImpl = typeof env.ME_MAINNET_RPC_FETCH === "function" ? env.ME_MAINNET_RPC_FETCH : fetch;
    const baseUrl = rpcUrl.endsWith("/") ? rpcUrl.slice(0, -1) : rpcUrl;
    const response = await fetchImpl(`${baseUrl}/status`, {
      headers: { accept: "application/json" }, redirect: "manual", signal: AbortSignal.timeout(10_000)
    });
    if (!response.ok) {
      return { configured: true, reachable: false, ready: false, reason: `http_${response.status}` };
    }
    let payload;
    try { payload = await response.json(); } catch {
      return { configured: true, reachable: false, ready: false, reason: "invalid_json_response" };
    }
    const network = payload.result?.node_info?.network || null;
    const latestHeight = payload.result?.sync_info?.latest_block_height || null;
    return {
      configured: true, reachable: true, ready: network === "me-chain",
      network, latestHeight,
      reason: network === "me-chain" ? "mainnet_confirmed" : "wrong_network"
    };
  } catch (error) {
    const name = error && typeof error === "object" ? error.name : "";
    return {
      configured: true, reachable: false, ready: false,
      reason: name === "TimeoutError" || name === "AbortError" ? "request_timeout" : "network_error",
      diagnosticCode: name === "TimeoutError" || name === "AbortError" ? "request_timeout" : "transport_error_unclassified",
      diagnosticContext: {
        errorName: ["TypeError", "Error", "AbortError", "TimeoutError", "DOMException"].includes(name) ? name : "OtherError"
      }
    };
  }
}
async function inspectMeTransactionQuery(env) {
  // Read-only diagnostic using a previously observed Mainnet sample transaction.
  // This hash is not a payment to the ElsGlobal deposit address.
  const sampleTxHash = "151BC905558F2E9C8AC3B40C0606A8F9524C933C78F17A1DA24F77874C4D3C1F";
  const restUrl = env.ME_MAINNET_REST_URL;
  if (typeof restUrl !== "string" || !restUrl.trim()) {
    return { tested: false, reachable: false, reason: "endpoint_not_configured" };
  }
  let endpoint;
  try { endpoint = new URL(restUrl); } catch {
    return { tested: true, reachable: false, reason: "invalid_endpoint_url" };
  }
  if (endpoint.protocol !== "https:") {
    return { tested: true, reachable: false, reason: "https_required" };
  }
  if (typeof env.ME_MAINNET_REST_ALLOWED_HOST !== "string" ||
      endpoint.hostname.toLowerCase() !== env.ME_MAINNET_REST_ALLOWED_HOST.toLowerCase() ||
      endpoint.username || endpoint.password || endpoint.port) {
    return { tested: true, reachable: false, reason: "unapproved_me_hub_host" };
  }
  try {
    const baseUrl = restUrl.endsWith("/") ? restUrl.slice(0, -1) : restUrl;
    const fetchImpl = typeof env.ME_MAINNET_FETCH === "function" ? env.ME_MAINNET_FETCH : fetch;
    const response = await fetchImpl(
      `${baseUrl}/cosmos/tx/v1beta1/txs/${sampleTxHash}`,
      { headers: { accept: "application/json" }, redirect: "manual", signal: AbortSignal.timeout(10_000) }
    );
    if (!response.ok) {
      return { tested: true, reachable: false, httpStatus: response.status, reason: response.status === 404 ? "sample_transaction_not_found" : "transaction_query_http_error" };
    }
    const payload = await response.json();
    const txResponse = payload?.tx_response;
    const returnedHash = String(txResponse?.txhash || "").toUpperCase();
    const height = String(txResponse?.height || "");
    const code = txResponse?.code;
    const messages = payload?.tx?.body?.messages;
    const hashMatches = returnedHash === sampleTxHash;
    const successful = code === 0 || code === "0";
    const validHeight = /^[1-9][0-9]*$/.test(height);
    return {
      tested: true,
      reachable: true,
      httpStatus: response.status,
      hashMatches,
      successful,
      height: validHeight ? height : null,
      messageCount: Array.isArray(messages) ? messages.length : null,
      ready: hashMatches && successful && validHeight && Array.isArray(messages),
      reason: hashMatches && successful && validHeight && Array.isArray(messages) ? "sample_transaction_query_confirmed" : "sample_transaction_response_unverified"
    };
  } catch (error) {
    const name = error && typeof error === "object" ? error.name : "";
    return {
      tested: true, reachable: false,
      reason: name === "TimeoutError" || name === "AbortError" ? "request_timeout" : "transaction_query_failed",
      errorName: ["TypeError", "Error", "AbortError", "TimeoutError", "DOMException"].includes(name) ? name : "OtherError"
    };
  }
}

async function inspectOutboundControl() {
  // Diagnostic control only: compare ME host reachability with a stable HTTPS
  // endpoint from the same Worker runtime. No response body or raw error leaks.
  try {
    const response = await fetch("https://www.cloudflare.com/cdn-cgi/trace", {
      headers: { accept: "text/plain" },
      redirect: "manual",
      signal: AbortSignal.timeout(8_000)
    });
    return {
      tested: true,
      reachable: response.ok,
      httpStatus: response.status,
      reason: response.ok ? "control_https_reachable" : "control_http_error"
    };
  } catch (error) {
    const name = error && typeof error === "object" ? error.name : "";
    const message = error && typeof error.message === "string" ? error.message.toLowerCase() : "";
    const timedOut = name === "TimeoutError" || name === "AbortError";
    const reason = timedOut ? "request_timeout" :
      /dns|resolve|name not resolved|getaddrinfo/.test(message) ? "dns_resolution_failed" :
      /tls|certificate|ssl/.test(message) ? "tls_connection_failed" :
      /connect|socket|network/.test(message) ? "connection_failed" : "transport_error_unclassified";
    return {
      tested: true,
      reachable: false,
      reason,
      errorName: ["TypeError", "Error", "AbortError", "TimeoutError", "DOMException"].includes(name) ? name : "OtherError"
    };
  }
}

async function inspectBsc(env) {
  if (typeof env.BSC_RPC_URL !== "string" || !env.BSC_RPC_URL.trim()) return { configured: false, ready: false, reason: "rpc_url_not_configured" };
  try {
    const result = await inspectBep20TreasuryToken({
      rpcUrl: env.BSC_RPC_URL, tokenAddress: BSC_USDT_CONTRACT, treasuryAddress: BUY_MEC_PAYMENT_TREASURY_ADDRESS,
      fetchImpl: typeof env.BSC_FETCH === "function" ? env.BSC_FETCH : fetch
    });
    return { configured: true, ready: true, ...result };
  } catch {
    // /health is public: never expose provider-supplied RPC error messages.
    return { configured: true, ready: false, reason: "bsc_inspection_failed" };
  }
}
async function inspectBscBuyUsdc(env) {
  if (typeof env.BSC_RPC_URL !== "string" || !env.BSC_RPC_URL.trim()) {
    return { configured: false, ready: false, reason: "rpc_url_not_configured" };
  }
  try {
    const result = await inspectBep20TreasuryToken({
      rpcUrl: env.BSC_RPC_URL,
      tokenAddress: BSC_USDC_CONTRACT,
      treasuryAddress: BUY_MEC_PAYMENT_TREASURY_ADDRESS,
      expectedSymbol: "USDC",
      expectedDecimals: 18,
      fetchImpl: typeof env.BSC_FETCH === "function" ? env.BSC_FETCH : fetch
    });
    return { configured: true, ready: true, ...result };
  } catch {
    return { configured: true, ready: false, reason: "bsc_usdc_inspection_failed" };
  }
}
async function inspectMeBlockScanner(db, enabled) {
  if (!db || typeof db.prepare !== "function") {
    return { enabled, schemaReady: false, cursorInitialized: false, ready: false,
      reason: enabled ? "database_not_ready" : "disabled" };
  }
  try {
    // Inspect schema even while disabled so operators can distinguish an
    // installed scanner schema from a missing migration without enabling it.
    const rows = await db.prepare(
      "SELECT name FROM sqlite_master WHERE type = 'table' AND name IN (?, ?)"
    ).bind("mec_me_block_scan_cursor", "mec_me_block_review_queue").all();
    const names = new Set((rows.results || []).map(row => row.name));
    const schemaReady = names.has("mec_me_block_scan_cursor") && names.has("mec_me_block_review_queue");
    if (!schemaReady) {
      return { enabled, schemaReady: false, cursorInitialized: false, ready: false,
        reason: enabled ? "schema_not_ready" : "disabled" };
    }
    const cursor = await db.prepare(
      "SELECT chain_id, last_processed_height FROM mec_me_block_scan_cursor WHERE singleton_id = 1"
    ).first();
    const cursorInitialized = Boolean(cursor && cursor.chain_id === "me-chain" && /^[1-9][0-9]*$/.test(String(cursor.last_processed_height || "")));
    const ready = enabled && cursorInitialized;
    return {
      enabled, schemaReady: true, cursorInitialized, ready,
      reason: !enabled ? "disabled" : cursorInitialized ? "ready" : "cursor_not_initialized",
      lastProcessedHeight: cursorInitialized ? String(cursor.last_processed_height) : null
    };
  } catch {
    return { enabled, schemaReady: false, cursorInitialized: false, ready: false,
      reason: enabled ? "scanner_readiness_check_failed" : "disabled" };
  }
}
async function inspectD1(db) {
  const empty = {
    configured: false, ordersTableReady: false, priceTablesReady: false,
    payoutRecipientReady: false, mecSenderReady: false,
    orderStateMachineReady: false, installedOrderStateMachineTriggers: 0,
    orderAmountFormatReady: false, installedOrderAmountTriggers: 0,
    cumulativeIncomingReady: false, installedCumulativeIncomingTriggers: 0, exactTransferSumReady: false
  };
  if (!db || typeof db.prepare !== "function") return empty;
  try {
    const rows = await db.prepare(
      "SELECT name FROM sqlite_master WHERE type = 'table' AND name IN (?, ?, ?, ?, ?)"
    ).bind(
      "mec_usdt_orders", "mec_usdt_price_settings", "mec_usdt_price_history",
      "mec_usdt_receipt_totals", "mec_usdt_incoming_transfers"
    ).all();
    const names = new Set((rows.results || []).map(row => row.name));
    const columns = await db.prepare("PRAGMA table_info(mec_usdt_orders)").all();
    const payoutRecipientReady = (columns.results || []).some(column => column.name === "payout_recipient_address");
    const mecSenderReady = (columns.results || []).some(column => column.name === "expected_me_sender_address");
    const triggerRows = await db.prepare(
      "SELECT name, sql FROM sqlite_master WHERE type = 'trigger' AND name IN (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)"
    ).bind(
      "mec_usdt_orders_initial_state_only",
      "mec_usdt_orders_valid_status_transition",
      "mec_usdt_orders_status_requires_evidence",
      "mec_usdt_orders_incoming_evidence_immutable",
      "mec_usdt_orders_payout_evidence_immutable",
      "mec_usdt_orders_amounts_canonical_insert",
      "mec_usdt_orders_amounts_canonical_update",
      "mec_usdt_orders_create_receipt_total",
      "mec_usdt_incoming_transfers_validate_insert",
      "mec_usdt_incoming_transfers_apply_insert",
      "mec_usdt_incoming_transfers_immutable_update",
      "mec_usdt_incoming_transfers_immutable_delete",
      "mec_usdt_receipt_totals_update_guard",
      "mec_usdt_receipt_totals_immutable_delete"
    ).all();
    const triggerNames = new Set((triggerRows.results || []).map(row => row.name));
    const exactTransferSumReady = (triggerRows.results || []).some(row =>
      row.name === "mec_usdt_incoming_transfers_validate_insert" &&
      typeof row.sql === "string" &&
      row.sql.includes("CAST(NEW.amount_mec_base_units AS INTEGER)") &&
      row.sql.includes("9223372036854775807")
    );
    const stateTriggers = [
      "mec_usdt_orders_initial_state_only",
      "mec_usdt_orders_valid_status_transition",
      "mec_usdt_orders_status_requires_evidence",
      "mec_usdt_orders_incoming_evidence_immutable",
      "mec_usdt_orders_payout_evidence_immutable"
    ];
    const amountTriggers = [
      "mec_usdt_orders_amounts_canonical_insert",
      "mec_usdt_orders_amounts_canonical_update"
    ];
    const cumulativeTriggers = [
      "mec_usdt_orders_create_receipt_total",
      "mec_usdt_incoming_transfers_validate_insert",
      "mec_usdt_incoming_transfers_apply_insert",
      "mec_usdt_incoming_transfers_immutable_update",
      "mec_usdt_incoming_transfers_immutable_delete",
      "mec_usdt_receipt_totals_update_guard",
      "mec_usdt_receipt_totals_immutable_delete"
    ];
    const orderStateMachineReady = stateTriggers.every(name => triggerNames.has(name));
    const orderAmountFormatReady = amountTriggers.every(name => triggerNames.has(name));
    const cumulativeIncomingReady =
      names.has("mec_usdt_receipt_totals") &&
      names.has("mec_usdt_incoming_transfers") &&
      cumulativeTriggers.every(name => triggerNames.has(name)) &&
      exactTransferSumReady;
    return {
      configured: true,
      ordersTableReady: names.has("mec_usdt_orders"),
      priceTablesReady: names.has("mec_usdt_price_settings") && names.has("mec_usdt_price_history"),
      payoutRecipientReady, mecSenderReady,
      orderStateMachineReady,
      installedOrderStateMachineTriggers: stateTriggers.filter(name => triggerNames.has(name)).length,
      orderAmountFormatReady,
      installedOrderAmountTriggers: amountTriggers.filter(name => triggerNames.has(name)).length,
      cumulativeIncomingReady,
      exactTransferSumReady,
      installedCumulativeIncomingTriggers: cumulativeTriggers.filter(name => triggerNames.has(name)).length
    };
  } catch {
    return { ...empty, configured: true };
  }
}

const worker = {
  async scheduled(controller, env = {}) {
    // A live ME deposit scanner must never write payment evidence while live
    // verification is disabled. Validate this safety gate before any D1 access.
    if (env.ME_BLOCK_SCAN_ENABLED === "true" && env.LIVE_VERIFICATION_ENABLED !== "true") {
      throw new Error("ME_BLOCK_SCAN_REQUIRES_LIVE_VERIFICATION_FLAG");
    }
    if (!env.DB) throw new Error("D1 database binding is required for scheduled price update");
    // Cron runs at 00:00 UTC; roll-forward also catches up safely after missed invocations.
    await getCurrentPrice(env.DB, new Date(controller?.scheduledTime || Date.now()));

    // Expire old per-client rate-limit keys daily. This is best-effort so a
    // not-yet-applied staging migration cannot interrupt the price roll-forward.
    try {
      const nowSeconds = Math.floor((controller?.scheduledTime || Date.now()) / 1000);
      await env.DB.prepare("DELETE FROM public_rate_limits WHERE expires_at <= ?").bind(nowSeconds).run();
    } catch {
      // Public gateway requests still fail closed if the rate-limit table is absent.
    }

    // The scanner is deliberately disabled by default. Even when enabled, it
    // refuses to run unless the operator has switched Cron to every minute.
    if (env.ME_BLOCK_SCAN_ENABLED === "true") {
      if (controller?.cron !== "* * * * *") {
        throw new Error("ME_BLOCK_SCAN_REQUIRES_ONE_MINUTE_CRON");
      }
      const scan = await scanMeMainnetBlocks({
        db: env.DB,
        restUrl: env.ME_MAINNET_REST_URL,
        allowedRestHost: env.ME_MAINNET_REST_ALLOWED_HOST,
        maxBlocks: env.ME_BLOCK_SCAN_MAX_BLOCKS === undefined ? 10 : Number(env.ME_BLOCK_SCAN_MAX_BLOCKS),
        fetchImpl: typeof env.ME_MAINNET_FETCH === "function" ? env.ME_MAINNET_FETCH : fetch
      });
      if (!scan.ready) throw new Error("ME_BLOCK_SCAN_NOT_READY:" + scan.reason);
    }

    if (env.BSC_BUY_BLOCK_SCAN_ENABLED === "true") {
      if (controller?.cron !== "* * * * *") throw new Error("BSC_BUY_BLOCK_SCAN_REQUIRES_ONE_MINUTE_CRON");
      if (env.BUY_MEC_ENABLED !== "true" || env.LIVE_VERIFICATION_ENABLED !== "true") {
        throw new Error("BSC_BUY_BLOCK_SCAN_REQUIRES_BUY_MEC_AND_LIVE_VERIFICATION_FLAGS");
      }
      const scan = await scanBscBuyPayments({
        db: env.DB, rpcUrl: env.BSC_RPC_URL,
        maxBlocks: env.BSC_BUY_BLOCK_SCAN_MAX_BLOCKS === undefined ? 100 : Number(env.BSC_BUY_BLOCK_SCAN_MAX_BLOCKS),
        minConfirmations: 12,
        fetchImpl: typeof env.BSC_FETCH === "function" ? env.BSC_FETCH : fetch
      });
      if (!scan.ready) throw new Error("BSC_BUY_BLOCK_SCAN_NOT_READY:" + scan.reason);
    }
  },
  async fetch(request, env = {}) {
    const url = new URL(request.url);
    if (isPublicGatewayPath(url.pathname)) return handlePublicGateway(request, env, url);
    if (url.pathname === "/v1/admin/buy-mec-scan/initialize") {
      if (request.method !== "POST") return adminJson({ error: "method_not_allowed" }, 405);
      if (env.BSC_BUY_BLOCK_SCAN_ENABLED === "true") return adminJson({ error: "bsc_buy_block_scan_must_be_disabled_for_cursor_initialization" }, 409);
      if (!authorized(request, env.BSC_BUY_SCAN_ADMIN_TOKEN)) return adminJson({ error: "unauthorized" }, 401);
      if (!env.DB || typeof env.DB.prepare !== "function") return adminJson({ error: "database_not_ready" }, 503);
      let input;
      try { input = await readJsonLimited(request, 2_048); } catch { return adminJson({ error: "invalid_json" }, 400); }
      if (!input || Object.keys(input).length !== 1 || !/^(0|[1-9][0-9]*)$/.test(String(input.startBlock ?? ""))) {
        return adminJson({ error: "invalid_start_block" }, 400);
      }
      try {
        const latest = await fetchLatestBscMainnetBlock({
          rpcUrl: env.BSC_RPC_URL,
          fetchImpl: typeof env.BSC_FETCH === "function" ? env.BSC_FETCH : fetch
        });
        if (BigInt(input.startBlock) > latest) return adminJson({ error: "start_block_above_bsc_mainnet_tip", latestBlock: latest.toString() }, 400);
        const cursor = await initializeBscBuyScanCursor(env.DB, { startBlock: input.startBlock, initializedAt: new Date().toISOString() });
        return adminJson({ initialized: true, chainId: cursor.chain_id, lastProcessedBlock: cursor.last_processed_block, latestBlock: latest.toString() });
      } catch { return adminJson({ error: "bsc_buy_scan_cursor_initialization_failed" }, 503); }
    }
    if (url.pathname === "/v1/admin/me-block-scan/initialize") {
      if (request.method !== "POST") return adminJson({ error: "method_not_allowed" }, 405);
      if (env.ME_BLOCK_SCAN_ENABLED === "true") return adminJson({ error: "me_block_scan_must_be_disabled_for_cursor_initialization" }, 409);
      if (!authorized(request, env.ME_BLOCK_SCAN_ADMIN_TOKEN)) return adminJson({ error: "unauthorized" }, 401);
      if (!env.DB || typeof env.DB.prepare !== "function") return adminJson({ error: "database_not_ready" }, 503);
      let input;
      try { input = await readJsonLimited(request, 2_048); } catch { return adminJson({ error: "invalid_json" }, 400); }
      if (!input || Object.keys(input).length !== 1 || !/^[1-9][0-9]*$/.test(String(input.startHeight ?? ""))) {
        return adminJson({ error: "invalid_start_height" }, 400);
      }
      try {
        const latestPayload = await fetchLatestMeHubBlock({
          restUrl: env.ME_MAINNET_REST_URL,
          allowedRestHost: env.ME_MAINNET_REST_ALLOWED_HOST,
          fetchImpl: typeof env.ME_MAINNET_FETCH === "function" ? env.ME_MAINNET_FETCH : fetch
        });
        const latest = BigInt(latestPayload.block.header.height);
        if (BigInt(input.startHeight) > latest) return adminJson({ error: "start_height_above_me_mainnet_tip", latestHeight: latest.toString() }, 400);
        const cursor = await initializeMeBlockScanCursor(env.DB, {
          startHeight: input.startHeight,
          initializedAt: new Date().toISOString()
        });
        return adminJson({ initialized: true, chainId: cursor.chain_id, lastProcessedHeight: cursor.last_processed_height, latestHeight: latest.toString() });
      } catch {
        return adminJson({ error: "me_block_scan_cursor_initialization_failed" }, 503);
      }
    }
    if (url.pathname === "/v1/admin/buy-mec-scan/dry-run") {
      if (request.method !== "POST") return adminJson({ error: "method_not_allowed" }, 405);
      if (env.BSC_BUY_SCAN_DRY_RUN_ENABLED !== "true" || env.BSC_BUY_BLOCK_SCAN_ENABLED === "true") return adminJson({ error: "bsc_buy_scan_dry_run_disabled" }, 503);
      if (!authorized(request, env.BSC_BUY_SCAN_DRY_RUN_TOKEN)) return adminJson({ error: "unauthorized" }, 401);
      if (!env.DB || typeof env.DB.prepare !== "function") return adminJson({ error: "database_not_ready" }, 503);
      try {
        const scan = await scanBscBuyPayments({
          db: env.DB, rpcUrl: env.BSC_RPC_URL,
          maxBlocks: env.BSC_BUY_BLOCK_SCAN_MAX_BLOCKS === undefined ? 100 : Number(env.BSC_BUY_BLOCK_SCAN_MAX_BLOCKS),
          minConfirmations: 12, fetchImpl: typeof env.BSC_FETCH === "function" ? env.BSC_FETCH : fetch, dryRun: true
        });
        if (!scan.ready) return adminJson({ error: "bsc_buy_scan_not_ready", reason: scan.reason }, 503);
        return adminJson({ ...scan, dryRun: true, cursorAdvanced: false, ledgerWrites: false, reviewQueueWrites: false });
      } catch { return adminJson({ error: "bsc_buy_scan_dry_run_failed" }, 503); }
    }
    if (url.pathname === "/v1/admin/me-block-scan/dry-run") {
      if (request.method !== "POST") return adminJson({ error: "method_not_allowed" }, 405);
      if (env.ME_BLOCK_SCAN_DRY_RUN_ENABLED !== "true" || env.ME_BLOCK_SCAN_ENABLED === "true") {
        return adminJson({ error: "me_block_scan_dry_run_disabled" }, 503);
      }
      if (!authorized(request, env.ME_BLOCK_SCAN_DRY_RUN_TOKEN)) {
        return adminJson({ error: "unauthorized" }, 401);
      }
      if (!env.DB || typeof env.DB.prepare !== "function") {
        return adminJson({ error: "database_not_ready" }, 503);
      }
      try {
        const scan = await scanMeMainnetBlocks({
          db: env.DB,
          restUrl: env.ME_MAINNET_REST_URL,
          allowedRestHost: env.ME_MAINNET_REST_ALLOWED_HOST,
          maxBlocks: env.ME_BLOCK_SCAN_MAX_BLOCKS === undefined ? 10 : Number(env.ME_BLOCK_SCAN_MAX_BLOCKS),
          fetchImpl: typeof env.ME_MAINNET_FETCH === "function" ? env.ME_MAINNET_FETCH : fetch,
          dryRun: true
        });
        if (!scan.ready) return adminJson({ error: "me_block_scan_not_ready", reason: scan.reason }, 503);
        return adminJson({
          ready: true,
          dryRun: true,
          latestHeight: scan.latestHeight,
          lastProcessedHeight: scan.lastProcessedHeight,
          processedBlocks: scan.processedBlocks,
          eligibleTransfers: scan.eligibleTransfers,
          queuedForReview: scan.queuedForReview,
          recordedTransfers: 0,
          cursorAdvanced: false,
          ledgerWrites: false,
          reviewQueueWrites: false
        });
      } catch {
        return adminJson({ error: "me_block_scan_dry_run_failed" }, 503);
      }
    }
    // Keep admin diagnostics private and non-CORS; reject preflights explicitly
    // rather than allowing the generic public OPTIONS handler to advertise access.
    if (request.method === "OPTIONS" && url.pathname === "/v1/admin/diagnostics") {
      return adminJson({ error: "not_found" }, 404);
    }

    // The public reference-price endpoint is read-only; advertise GET only.
    if (url.pathname === "/v1/price" && request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: {
        "access-control-allow-origin": "*",
        "access-control-allow-methods": "GET, OPTIONS",
        "access-control-allow-headers": "content-type",
        "access-control-max-age": "86400"
      }});
    }

    if (request.method === "OPTIONS") return new Response(null, {
      status: 204,
      headers: {
        "access-control-allow-origin": "*",
        "access-control-allow-methods": "GET, POST, OPTIONS",
        "access-control-allow-headers": "content-type, authorization, x-request-id",
        "access-control-max-age": "86400"
      }
    });

    // Public liveness only: never touch D1, chain RPCs, or optional outbound probes here.
    if (request.method === "GET" && url.pathname === "/health") {
      return json({ status: "ok" });
    }
    if (request.method === "GET" && url.pathname === "/v1/admin/diagnostics") {
      if (!authorized(request, env.HEALTH_DIAGNOSTICS_TOKEN)) return adminJson({ error: "unauthorized" }, 401);
      const scannerEnabled = env.ME_BLOCK_SCAN_ENABLED === "true";
      const runOutboundControlProbe = url.searchParams.get("probe_outbound") === "1";
      const runMeTransactionProbe = url.searchParams.get("probe_me_tx") === "1";
      const [database, meMainnet, meRpc, bscToken, bscBuyUsdc, meBlockScanner, outboundControl, meTransactionProbe, buyMec] = await Promise.all([
        inspectD1(env.DB), inspectMeMainnet(env), inspectMeRpc(env), inspectBsc(env), inspectBscBuyUsdc(env),
        inspectMeBlockScanner(env.DB, scannerEnabled),
        runOutboundControlProbe ? inspectOutboundControl() : Promise.resolve({ tested: false, reason: "not_requested" }),
        runMeTransactionProbe ? inspectMeTransactionQuery(env) : Promise.resolve({ tested: false, reason: "not_requested" }),
        inspectBuyMecReadiness(env.DB, {
          buyEnabled: env.BUY_MEC_ENABLED === "true",
          scannerEnabled: env.BSC_BUY_BLOCK_SCAN_ENABLED === "true",
          rpcUrl: env.BSC_RPC_URL
        })
      ]);
      // Safe readiness diagnostics: never expose secret values or lengths.
      // Presence and minimum-length checks are separated so operators can
      // distinguish a missing binding from a configured-but-short value.
      const orderCreateTokenPresent = typeof env.ORDER_CREATE_TOKEN === "string";
      const orderVerifyTokenPresent = typeof env.ORDER_VERIFY_TOKEN === "string";
      const turnstileSecretPresent = typeof env.TURNSTILE_SECRET_KEY === "string";
      const orderCreateTokenConfigured = orderCreateTokenPresent && env.ORDER_CREATE_TOKEN.length >= 32;
      const orderVerifyTokenConfigured = orderVerifyTokenPresent && env.ORDER_VERIFY_TOKEN.length >= 32;
      const liveVerificationFeatureEnabled = env.LIVE_VERIFICATION_ENABLED === "true";
      const publicSellOrderCreationEnabled = env.PUBLIC_SELL_ORDER_CREATION_ENABLED === "true" &&
        liveVerificationFeatureEnabled && orderVerifyTokenConfigured;
      const publicOriginConfigured = typeof env.PUBLIC_APP_ORIGINS === "string" &&
        env.PUBLIC_APP_ORIGINS.split(",").map((item) => item.trim()).includes("https://elsglobal.my.id");
      const turnstileSecretConfigured = turnstileSecretPresent && env.TURNSTILE_SECRET_KEY.length >= 20;
      const orderCreationD1BindingReady = Boolean(env.DB && typeof env.DB.prepare === "function" && typeof env.DB.batch === "function");
      const orderCreationSchemaReady = database.ordersTableReady && database.priceTablesReady &&
        database.payoutRecipientReady && database.mecSenderReady &&
        database.orderStateMachineReady && database.orderAmountFormatReady &&
        database.cumulativeIncomingReady;
      return adminJson({
        service: "ElsGlobal MEC-USDT",
        state: database.ordersTableReady && database.priceTablesReady && database.payoutRecipientReady && database.mecSenderReady && database.orderStateMachineReady && database.orderAmountFormatReady && database.cumulativeIncomingReady ? "d1_ready_execution_disabled" : "database_not_ready_execution_disabled",
        database, me_mainnet_api: meMainnet, me_mainnet_rpc_api: meRpc,
        outbound_control_probe: outboundControl,
        me_transaction_query_probe: meTransactionProbe,
        me_block_scanner: meBlockScanner,
        me_block_scan_dry_run_enabled: env.ME_BLOCK_SCAN_DRY_RUN_ENABLED === "true",
        bsc_token_inspection: bscToken,
        buy_mec_state: buyMec.database.schemaReady
          ? "schema_ready_execution_disabled" : "schema_not_ready_execution_disabled",
        buy_mec_database: buyMec.database,
        bsc_buy_scanner: buyMec.scanner,
        bsc_buy_token_inspection: {
          usdt: bscToken,
          usdc: bscBuyUsdc,
          ready: bscToken.ready === true && bscBuyUsdc.ready === true
        },
        buy_mec_enabled: buyMec.buyMecEnabled,
        bsc_buy_block_scan_enabled: buyMec.scannerEnabled,
        bsc_buy_scan_dry_run_enabled: env.BSC_BUY_SCAN_DRY_RUN_ENABLED === "true",
        buy_mec_public_order_gateway_ready: publicOriginConfigured && turnstileSecretConfigured &&
          orderCreateTokenConfigured && orderCreationD1BindingReady && buyMec.database.schemaReady,
        buy_mec_public_verification_gateway_ready: publicOriginConfigured && turnstileSecretConfigured &&
          orderVerifyTokenConfigured && liveVerificationFeatureEnabled && buyMec.database.schemaReady,
        payout_network: "BEP-20 (BNB Smart Chain)", payout_chain_id: BSC_CHAIN_ID,
        payout_token_contract: BSC_USDT_CONTRACT, payout_token_decimals: 18,
        payout_token_issuer: "Binance-Peg (not native Tether USDt)", treasury_address: BUY_MEC_PAYMENT_TREASURY_ADDRESS,
        order_create_token_present: orderCreateTokenPresent,
        order_create_token_configured: orderCreateTokenConfigured,
        order_verify_token_present: orderVerifyTokenPresent,
        order_verify_token_configured: orderVerifyTokenConfigured,
        turnstile_secret_present: turnstileSecretPresent,
        turnstile_secret_configured: turnstileSecretConfigured,
        order_creation_d1_binding_ready: orderCreationD1BindingReady,
        order_creation_schema_ready: orderCreationSchemaReady,
        quote_order_creation_enabled: orderCreateTokenConfigured && orderCreationD1BindingReady && orderCreationSchemaReady,
        public_app_origin_configured: publicOriginConfigured,
        public_sell_order_creation_enabled: publicSellOrderCreationEnabled,
        public_order_gateway_ready: publicSellOrderCreationEnabled && publicOriginConfigured && turnstileSecretConfigured && orderCreateTokenConfigured && orderCreationD1BindingReady && orderCreationSchemaReady,
        public_verification_gateway_ready: publicOriginConfigured && turnstileSecretConfigured && orderVerifyTokenConfigured && liveVerificationFeatureEnabled,
        live_verification: liveVerificationFeatureEnabled && orderVerifyTokenConfigured,
        manual_payout_confirmation_enabled: env.MANUAL_PAYOUT_CONFIRMATION_ENABLED === "true",
        payout_enabled: false,
        note: "Live MEC verification requires the explicit LIVE_VERIFICATION_ENABLED flag and ORDER_VERIFY_TOKEN. Manual payout confirmation has a separate feature gate; transaction signing and automatic USDT payouts remain disabled."
      });
    }

    if (request.method === "GET" && url.pathname === "/v1/price") {
      if (!env.DB) {
        const response = json({ error: "database_not_ready" }, 503);
        response.headers.set("access-control-allow-methods", "GET, OPTIONS");
        return response;
      }
      try {
        const price = await getCurrentPrice(env.DB);
        if (price.catchUpPending) {
          const response = json({ error: "price_catch_up_in_progress", ...price }, 503);
          response.headers.set("access-control-allow-methods", "GET, OPTIONS");
          return response;
        }
        const response = json({ currency_pair: "MEC/USDT", source: "ELSGLOBAL_MANUAL_REFERENCE", ...price });
        response.headers.set("access-control-allow-methods", "GET, OPTIONS");
        return response;
      } catch {
        const response = json({ error: "price_unavailable" }, 503);
        response.headers.set("access-control-allow-methods", "GET, OPTIONS");
        return response;
      }
    }

    if (request.method === "POST" && url.pathname === "/v1/admin/price") {
      if (!authorized(request, env.PRICE_ADMIN_TOKEN)) return json({ error: "unauthorized" }, 401);
      if (!env.DB) return json({ error: "database_not_ready" }, 503);
      let input;
      try { input = await readJsonLimited(request, 2_048); }
      catch (error) {
        if (error instanceof RangeError && error.message === "request_too_large") {
          return json({ error: "request_too_large" }, 413);
        }
        return json({ error: "invalid_json" }, 400);
      }
      let cents;
      try { cents = parseUsdCents(input?.priceUsd); } catch (error) {
        return json({ error: error instanceof Error ? error.message : "invalid_price" }, 400);
      }
      try {
        const price = await setManualPrice(env.DB, cents);
        return json({ updated: true, currency_pair: "MEC/USDT", source: "ELSGLOBAL_MANUAL_REFERENCE", ...price });
      } catch {
        return json({ error: "price_update_failed" }, 503);
      }
    }

    const verifyParts = url.pathname.split("/");
    const verifyOrderId = verifyParts.length === 5 && verifyParts[1] === "v1" && verifyParts[2] === "orders" && verifyParts[4] === "verify-mec" && /^[A-Za-z0-9_-]{1,80}$/.test(verifyParts[3]) ? verifyParts[3] : null;
    if (request.method === "POST" && verifyOrderId) {
      // A bearer token alone must never activate live chain verification.
      if (env.LIVE_VERIFICATION_ENABLED !== "true") return json({ error: "live_verification_disabled" }, 503);
      if (!authorized(request, env.ORDER_VERIFY_TOKEN)) return json({ error: "unauthorized" }, 401);
      if (!env.DB || typeof env.DB.prepare !== "function") return json({ error: "database_not_ready" }, 503);
      let input;
      try { input = await readJsonLimited(request, 16_384); }
      catch (error) {
        if (error instanceof RangeError && error.message === "request_too_large") {
          return json({ error: "request_too_large" }, 413);
        }
        return json({ error: "invalid_json" }, 400);
      }
      const txHash = input?.txHash;
      if (typeof txHash !== "string" || !/^[A-Fa-f0-9]{64}$/.test(txHash)) return json({ error: "invalid_me_tx_hash" }, 400);
      try {
        const order = await env.DB.prepare(
          "SELECT order_id, expected_total_mec_base_units, expected_me_sender_address, status FROM mec_usdt_orders WHERE order_id = ?"
        ).bind(verifyOrderId).first();
        if (!order) return json({ error: "order_not_found" }, 404);
        const eligibleForNewTransfer = ["MENUNGGU_PEMBAYARAN", "MENUNGGU_VERIFIKASI", "JUMLAH_KURANG"].includes(order.status);
        if (!eligibleForNewTransfer) {
          // Permit a lost-response retry for the exact transfer already recorded
          // against this order; recordIncomingTransfer rechecks every evidence field.
          const priorTransfer = await env.DB.prepare(
            "SELECT order_id FROM mec_usdt_incoming_transfers WHERE tx_hash = ?"
          ).bind(txHash.toUpperCase()).first();
          if (priorTransfer?.order_id !== order.order_id) {
            return json({ error: "order_not_waiting_for_payment" }, 409);
          }
        }
        const verification = await verifyMeHubTransfer({
          restUrl: env.ME_MAINNET_REST_URL, allowedRestHost: env.ME_MAINNET_REST_ALLOWED_HOST, txHash, expectedRecipient: env.ME_MAINNET_RECEIVE_ADDRESS || "",
          expectedSender: String(order.expected_me_sender_address || ""),
          expectedAmountBaseUnits: "0", expectedDenom: "umec", allowAnyPositiveAmount: true,
          fetchImpl: typeof env.ME_MAINNET_FETCH === "function" ? env.ME_MAINNET_FETCH : fetch
        });
        if (!verification.verified) {
          const retryableMeHubReasons = new Set([
            "TRANSACTION_NOT_FOUND",
            "MALFORMED_TRANSACTION_RESPONSE",
            "TRANSACTION_HEIGHT_INVALID",
            "TRANSACTION_MESSAGES_UNAVAILABLE"
          ]);
          const retryable = retryableMeHubReasons.has(verification.reason);
          return json({
            error: retryable ? "me_chain_data_temporarily_unavailable" : "mec_transfer_not_verified",
            retryable,
            verification
          }, retryable ? 503 : 422);
        }
        const receipt = await recordIncomingTransfer(env.DB, {
          orderId: order.order_id, txHash: verification.txHash, sender: verification.sender,
          recipient: verification.recipient, actualMecBaseUnits: verification.amountBaseUnits,
          denom: verification.denom, networkId: "me-chain", height: verification.height,
          verifiedAt: new Date().toISOString()
        });
        return json({
          recorded: receipt.recorded,
          idempotentReplay: Boolean(receipt.idempotentReplay),
          orderId: order.order_id,
          status: receipt.status,
          txHash: verification.txHash,
          amountBaseUnits: verification.amountBaseUnits,
          cumulativeMecBaseUnits: receipt.cumulativeMecBaseUnits,
          requiredMecBaseUnits: receipt.requiredMecBaseUnits || String(order.expected_total_mec_base_units),
          remainingMecBaseUnits: receipt.remainingMecBaseUnits,
          denom: verification.denom, networkId: "me-chain", height: verification.height,
          payoutEnabled: false
        });
      } catch (error) {
        const message = error instanceof Error ? error.message : "verification_failed";
        const conflict = /ORDER_NOT_ELIGIBLE|TX_HASH_ALREADY_USED|TX_HASH_REPLAY_EVIDENCE_MISMATCH|RECEIPT_TOTAL_VERSION_CONFLICT/.test(message);
        return json({ error: conflict ? "transaction_already_used_or_order_changed" : "verification_failed" }, conflict ? 409 : 503);
      }
    }

    if (request.method === "POST" && url.pathname === "/v1/orders") {
      // Order creation is quote-only. A server-side token is required; no
      // browser-supplied price, payout amount, order ID, or deposit address is trusted.
      if (!authorized(request, env.ORDER_CREATE_TOKEN)) return json({ error: "unauthorized" }, 401);
      if (!env.DB || typeof env.DB.prepare !== "function" || typeof env.DB.batch !== "function") {
        return json({ error: "database_not_ready" }, 503);
      }
      const ledger = await inspectD1(env.DB);
      const ledgerReady = ledger.ordersTableReady && ledger.priceTablesReady &&
        ledger.payoutRecipientReady && ledger.mecSenderReady &&
        ledger.orderStateMachineReady && ledger.orderAmountFormatReady &&
        ledger.cumulativeIncomingReady;
      if (!ledgerReady) return json({ error: "order_ledger_not_ready" }, 503);
      let input;
      try { input = await readJsonLimited(request, 16_384); }
      catch (error) {
        if (error instanceof RangeError && error.message === "request_too_large") {
          return json({ error: "request_too_large" }, 413);
        }
        return json({ error: "invalid_json" }, 400);
      }
      const allowedFields = ["idempotencyKey", "requestedMecBaseUnits", "payoutRecipientAddress", "expectedMeSenderAddress"];
      if (!input || typeof input !== "object" || Array.isArray(input) ||
          Object.keys(input).some((key) => !allowedFields.includes(key)) ||
          allowedFields.some((key) => !Object.prototype.hasOwnProperty.call(input, key))) {
        return json({ error: "invalid_order_fields" }, 400);
      }
      if (typeof input.idempotencyKey !== "string" || input.idempotencyKey.trim().length < 12 || input.idempotencyKey.length > 128) {
        return json({ error: "invalid_idempotency_key" }, 400);
      }
      if (typeof input.requestedMecBaseUnits !== "string" || !/^[1-9][0-9]*$/.test(input.requestedMecBaseUnits)) {
        return json({ error: "invalid_mec_amount" }, 400);
      }
      try {
        const feeMecBaseUnits = calculateMecFeeBaseUnits(input.requestedMecBaseUnits);
        const price = await getCurrentPrice(env.DB);
        if (price.catchUpPending) return json({ error: "price_catch_up_in_progress", remainingDailyIncrements: price.remainingDailyIncrements }, 503);
        const quote = calculateMecUsdtQuote({
          requestedMecBaseUnits: input.requestedMecBaseUnits,
          feeMecBaseUnits,
          priceCents: price.priceCents
        });
        const now = new Date().toISOString();
        const orderId = `MEC-${crypto.randomUUID()}`;
        const result = await createOrderOnce(env.DB, {
          orderId,
          payoutRecipientAddress: input.payoutRecipientAddress,
          expectedMeSenderAddress: input.expectedMeSenderAddress,
          ...quote,
          quoteCreatedAt: now
        }, input.idempotencyKey.trim(), now);
        const verificationEnabled = env.LIVE_VERIFICATION_ENABLED === "true" &&
          typeof env.ORDER_VERIFY_TOKEN === "string" && env.ORDER_VERIFY_TOKEN.length >= 32 &&
          typeof env.TURNSTILE_SECRET_KEY === "string" && env.TURNSTILE_SECRET_KEY.length >= 20;
        return json({
          created: result.created,
          idempotentReplay: !result.created,
          currencyPair: "MEC/USDT",
          source: "ELSGLOBAL_MANUAL_REFERENCE",
          // Never reveal the live deposit destination until the matching
          // order-verification gateway is deliberately enabled and configured.
          depositAddress: verificationEnabled && env.ME_MAINNET_RECEIVE_ADDRESS === ME_MAINNET_RECEIVE_ADDRESS ? env.ME_MAINNET_RECEIVE_ADDRESS : null,
          verificationEnabled,
          order: {
            orderId: result.order.order_id,
            status: result.order.status,
            requestedMecBaseUnits: result.order.requested_mec_base_units,
            feeMecBaseUnits: result.order.fee_mec_base_units,
            expectedTotalMecBaseUnits: result.order.expected_total_mec_base_units,
            lockedRate: result.order.locked_rate,
            lockedUsdtBaseUnits: result.order.locked_usdt_base_units,
            quoteCreatedAt: result.order.quote_created_at,
            payoutRecipientAddress: result.order.payout_recipient_address,
            expectedMeSenderAddress: result.order.expected_me_sender_address
          },
          payoutEnabled: false
        }, result.created ? 201 : 200);
      } catch (error) {
        const message = error instanceof Error ? error.message : "order_creation_failed";
        if (/IDEMPOTENCY_KEY_(REUSED|ALREADY_USED)/.test(message)) {
          return json({ error: "idempotency_key_reused_with_different_order" }, 409);
        }
        if (message === "ME_SENDER_HAS_ACTIVE_ORDER") {
          return json({ error: "me_sender_has_active_order" }, 409);
        }
        if (/valid ME Hub address|valid BEP-20 address|must be a non-negative integer|string|greater than zero|must equal requested|locked quote fields/.test(message)) {
          return json({ error: "invalid_order_input" }, 400);
        }
        return json({ error: "order_creation_failed" }, 503);
      }
    }
    const buyStatusMatch = url.pathname.match(/^\/v1\/buy-orders\/(BUY-MEC-[A-Za-z0-9-]{36})\/status$/);
    if (request.method === "GET" && buyStatusMatch) {
      if (!authorized(request, env.ORDER_VERIFY_TOKEN)) return json({ error: "unauthorized" }, 401);
      if (!env.DB || typeof env.DB.prepare !== "function") return json({ error: "database_not_ready" }, 503);
      const order = await env.DB.prepare("SELECT order_id, status, incoming_bsc_tx_hash, incoming_bsc_confirmations, incoming_bsc_verified_at FROM mec_buy_orders WHERE order_id = ?").bind(buyStatusMatch[1]).first();
      if (!order) return json({ error: "buy_order_not_found" }, 404);
      return json({ orderId: order.order_id, status: order.status, txHash: order.incoming_bsc_tx_hash || null, confirmations: order.incoming_bsc_confirmations || null, verifiedAt: order.incoming_bsc_verified_at || null });
    }
    if (request.method === "POST" && url.pathname === "/v1/buy-orders") {
      if (env.BUY_MEC_ENABLED !== "true" || env.LIVE_VERIFICATION_ENABLED !== "true") {
        return json({ error: "buy_mec_disabled" }, 503);
      }
      if (!authorized(request, env.ORDER_CREATE_TOKEN)) return json({ error: "unauthorized" }, 401);
      if (!env.DB || typeof env.DB.prepare !== "function") return json({ error: "database_not_ready" }, 503);
      let input;
      try { input = await readJsonLimited(request, 16_384); }
      catch (error) {
        if (error instanceof RangeError && error.message === "request_too_large") return json({ error: "request_too_large" }, 413);
        return json({ error: "invalid_json" }, 400);
      }
      const allowed = ["idempotencyKey", "requestedMecBaseUnits", "stablecoinSymbol", "expectedBscSenderAddress", "expectedMeRecipientAddress"];
      if (!input || typeof input !== "object" || Array.isArray(input) ||
          Object.keys(input).some(key => !allowed.includes(key)) ||
          allowed.some(key => !Object.prototype.hasOwnProperty.call(input, key))) {
        return json({ error: "invalid_buy_order_fields" }, 400);
      }
      if (typeof input.idempotencyKey !== "string" || input.idempotencyKey.trim().length < 12 || input.idempotencyKey.length > 128 ||
          typeof input.requestedMecBaseUnits !== "string" || !/^[1-9][0-9]*$/.test(input.requestedMecBaseUnits) ||
          !["USDT", "USDC"].includes(String(input.stablecoinSymbol).toUpperCase())) {
        return json({ error: "invalid_buy_order_input" }, 400);
      }
      if (BigInt(input.requestedMecBaseUnits) < 10_000_000n) {
        return json({ error: "minimum_mec_amount_not_met" }, 400);
      }
      try {
        const price = await getCurrentPrice(env.DB);
        if (price.catchUpPending) return json({ error: "price_catch_up_in_progress", remainingDailyIncrements: price.remainingDailyIncrements }, 503);
        const now = new Date().toISOString();
        const result = await createBuyMecOrderOnce(env.DB, {
          orderId: `BUY-MEC-${crypto.randomUUID()}`,
          requestedMecBaseUnits: input.requestedMecBaseUnits,
          stablecoinSymbol: String(input.stablecoinSymbol).toUpperCase(),
          expectedBscSenderAddress: input.expectedBscSenderAddress,
          expectedMeRecipientAddress: input.expectedMeRecipientAddress,
          expectedMePayoutSenderAddress: env.ME_BUY_PAYOUT_TREASURY_ADDRESS,
          priceCents: price.priceCents
        }, input.idempotencyKey.trim(), now);
        return json({
          created: result.created,
          idempotentReplay: !result.created,
          side: "BUY_MEC",
          paymentNetwork: "BSC BEP-20",
          paymentChainId: 56,
          paymentToken: result.order.stablecoin_symbol,
          paymentTokenContract: result.order.stablecoin_contract_address,
          paymentDecimals: 18,
          paymentAddress: BUY_MEC_PAYMENT_TREASURY_ADDRESS,
          expectedStablecoinBaseUnits: result.order.expected_stablecoin_base_units,
          requestedMecBaseUnits: result.order.requested_mec_base_units,
          mecDecimals: 8,
          lockedRate: `${Math.floor(Number(result.order.locked_rate_cents) / 100)}.${String(Number(result.order.locked_rate_cents) % 100).padStart(2, "0")}`,
          receiveNetwork: "ME Network Mainnet",
          receiveAddress: result.order.expected_me_recipient_address,
          status: result.order.status,
          orderId: result.order.order_id,
          payoutEnabled: false
        }, result.created ? 201 : 200);
      } catch (error) {
        const message = error instanceof Error ? error.message : "";
        if (/ACTIVE_BUY_ORDER|IDEMPOTENCY_KEY_REUSED/.test(message)) return json({ error: "buy_order_conflict" }, 409);
        if (/valid BSC address|checksum-valid ME Hub|USDT or USDC|positive integer|valid-format ME Network/.test(message)) return json({ error: "invalid_buy_order_input" }, 400);
        return json({ error: "buy_order_creation_failed" }, 503);
      }
    }

    const verifyBuyMatch = url.pathname.match(/^\/v1\/buy-orders\/([A-Za-z0-9_-]{1,80})\/verify-bsc$/);
    if (request.method === "POST" && verifyBuyMatch) {
      if (env.BUY_MEC_ENABLED !== "true" || env.LIVE_VERIFICATION_ENABLED !== "true") return json({ error: "buy_mec_disabled" }, 503);
      if (!authorized(request, env.ORDER_VERIFY_TOKEN)) return json({ error: "unauthorized" }, 401);
      if (!env.DB || typeof env.DB.prepare !== "function") return json({ error: "database_not_ready" }, 503);
      let input;
      try { input = await readJsonLimited(request, 2_048); }
      catch { return json({ error: "invalid_json" }, 400); }
      if (!input || Object.keys(input).length !== 1 || typeof input.txHash !== "string" || !/^0x[a-fA-F0-9]{64}$/.test(input.txHash)) {
        return json({ error: "invalid_bsc_tx_hash" }, 400);
      }
      try {
        const result = await verifyAndRecordBscBuyPayment(env.DB, {
          orderId: verifyBuyMatch[1], txHash: input.txHash, rpcUrl: env.BSC_RPC_URL,
          minConfirmations: 12,
          fetchImpl: typeof env.BSC_FETCH === "function" ? env.BSC_FETCH : fetch
        });
        if (!result.verified) {
          const retryable = ["PAYMENT_CONFIRMATIONS_PENDING", "PAYMENT_TRANSACTION_NOT_FOUND"].includes(result.verification?.reason);
          return json({
            error: retryable ? "bsc_payment_pending" : "bsc_payment_not_verified",
            retryable,
            verification: result.verification
          }, retryable ? 409 : 422);
        }
        return json(result);
      } catch (error) {
        const message = error instanceof Error ? error.message : "";
        if (/NOT_FOUND|CONFLICT|NOT_ELIGIBLE|ALREADY_USED/.test(message)) return json({ error: "buy_payment_conflict" }, 409);
        return json({ error: "buy_payment_verification_unavailable" }, 503);
      }
    }

    const manualBuyPayoutMatch = url.pathname.match(/^\/v1\/admin\/buy-orders\/([A-Za-z0-9_-]{1,80})\/confirm-mec-payout$/);
    if (request.method === "POST" && manualBuyPayoutMatch) {
      if (env.MANUAL_PAYOUT_CONFIRMATION_ENABLED !== "true") return json({ error: "manual_payout_confirmation_disabled" }, 503);
      if (env.BUY_MEC_ENABLED !== "true" || env.LIVE_VERIFICATION_ENABLED !== "true") return json({ error: "buy_mec_disabled" }, 503);
      if (!authorized(request, env.PAYOUT_ADMIN_TOKEN)) return json({ error: "unauthorized" }, 401);
      if (!env.DB || typeof env.DB.prepare !== "function" || typeof env.DB.batch !== "function") return json({ error: "database_not_ready" }, 503);
      let input;
      try { input = await readJsonLimited(request, 2_048); }
      catch { return json({ error: "invalid_json" }, 400); }
      if (!input || Object.keys(input).length !== 1 || typeof input.txHash !== "string" || !/^[A-Fa-f0-9]{64}$/.test(input.txHash)) {
        return json({ error: "invalid_me_tx_hash" }, 400);
      }
      try {
        const result = await verifyAndRecordManualMecBuyPayout(env.DB, {
          orderId: manualBuyPayoutMatch[1], txHash: input.txHash,
          restUrl: env.ME_MAINNET_REST_URL,
          allowedRestHost: env.ME_MAINNET_REST_ALLOWED_HOST,
          fetchImpl: typeof env.ME_MAINNET_FETCH === "function" ? env.ME_MAINNET_FETCH : fetch
        });
        if (!result.confirmed) {
          const retryable = ["TRANSACTION_NOT_FOUND", "MALFORMED_TRANSACTION_RESPONSE"].includes(result.verification?.reason);
          return json({
            error: retryable ? "me_mec_payout_pending" : "me_mec_payout_not_verified",
            retryable,
            verification: result.verification
          }, retryable ? 409 : 422);
        }
        return json(result);
      } catch (error) {
        const message = error instanceof Error ? error.message : "";
        if (/NOT_FOUND|CONFLICT|NOT_READY|ALREADY/.test(message)) return json({ error: "buy_payout_conflict" }, 409);
        return json({ error: "buy_payout_verification_unavailable" }, 503);
      }
    }

    if (request.method === "GET" && url.pathname === "/v1/admin/orders") {
      return handleAdminOrders(request, env);
    }
    if (request.method === "GET" && url.pathname === "/v1/admin/payout-queue") {
      return handleAdminPayoutQueue(request, env);
    }
    if (request.method === "GET" && url.pathname === "/v1/admin/me-block-review-queue") {
      return handleAdminMeBlockReviewQueue(request, env);
    }
    const manualPayoutMatch = url.pathname.match(/^\/v1\/admin\/orders\/([A-Za-z0-9_-]{1,80})\/confirm-payout$/);
    if (request.method === "POST" && manualPayoutMatch) {
      // Manual payout confirmation has its own explicit Mainnet operation gate.
      if (env.MANUAL_PAYOUT_CONFIRMATION_ENABLED !== "true") return json({ error: "manual_payout_confirmation_disabled" }, 503);
      if (env.LIVE_VERIFICATION_ENABLED !== "true") return json({ error: "live_verification_disabled" }, 503);
      return handleManualPayoutConfirmation(request, env, manualPayoutMatch[1]);
    }

    return json({ error: "not_found" }, 404);
  }
};

export default worker;