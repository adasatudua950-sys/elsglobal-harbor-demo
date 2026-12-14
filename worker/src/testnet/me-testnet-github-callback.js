import { isValidMeBech32Address } from "../me-address.js";

const CHAIN_ID = "mechain_400-1";
const HASH = /^[A-Fa-f0-9]{64}$/;
const UINT = /^[1-9][0-9]*$/;
const NONCE = /^[A-Za-z0-9_-]{20,128}$/;
const MAX_SKEW_SECONDS = 300;
const MAX_BODY_BYTES = 8192;

function json(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" }
  });
}

function equalHex(a, b) {
  if (typeof a !== "string" || typeof b !== "string" || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

async function hmacHex(secret, message) {
  const key = await crypto.subtle.importKey(
    "raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]
  );
  const signature = new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(message)));
  return [...signature].map(byte => byte.toString(16).padStart(2, "0")).join("");
}

export async function handleMeTestnetGithubCallback(request, env) {
  if (request.method !== "POST") return json({ error: "method_not_allowed" }, 405);
  const contentType = request.headers.get("content-type") || "";
  if (!/^application\/json(?:;|$)/i.test(contentType)) {
    return json({ error: "github_callback_content_type_invalid" }, 415);
  }
  const contentLength = Number(request.headers.get("content-length") || 0);
  if (contentLength > MAX_BODY_BYTES) return json({ error: "github_callback_body_size_invalid" }, 413);
  const secret = env.ME_TESTNET_GITHUB_CALLBACK_SECRET;
  if (typeof secret !== "string" || secret.length < 32) {
    return json({ error: "github_callback_secret_not_configured" }, 503);
  }
  const timestamp = request.headers.get("x-els-timestamp") || "";
  const nonce = request.headers.get("x-els-nonce") || "";
  const signature = request.headers.get("x-els-signature") || "";
  if (!/^[0-9]{10}$/.test(timestamp) || !NONCE.test(nonce) || !/^[a-f0-9]{64}$/.test(signature)) {
    return json({ error: "github_callback_auth_headers_invalid" }, 401);
  }
  const now = Math.floor(Date.now() / 1000);
  if (Math.abs(now - Number(timestamp)) > MAX_SKEW_SECONDS) {
    return json({ error: "github_callback_timestamp_expired" }, 401);
  }

  let raw;
  try {
    const bytes = new Uint8Array(await request.arrayBuffer());
    if (bytes.byteLength < 2 || bytes.byteLength > MAX_BODY_BYTES) {
      return json({ error: "github_callback_body_size_invalid" }, 413);
    }
    raw = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return json({ error: "github_callback_body_invalid" }, 400);
  }

  const expectedSignature = await hmacHex(secret, timestamp + "." + nonce + "." + raw);
  if (!equalHex(signature, expectedSignature)) return json({ error: "github_callback_signature_invalid" }, 401);

  let evidence;
  try { evidence = JSON.parse(raw); }
  catch { return json({ error: "github_callback_json_invalid" }, 400); }
  const allowed = ["orderId", "txHash", "chainId", "sender", "recipient", "amountBaseUnits",
    "height", "latestHeight", "confirmations", "verified"];
  if (!evidence || typeof evidence !== "object" || Array.isArray(evidence) ||
      Object.keys(evidence).some(key => !allowed.includes(key)) ||
      Object.keys(evidence).length !== allowed.length ||
      typeof evidence.orderId !== "string" || !/^[A-Za-z0-9_-]{1,80}$/.test(evidence.orderId) ||
      typeof evidence.txHash !== "string" || !HASH.test(evidence.txHash) ||
      evidence.chainId !== CHAIN_ID ||
      !isValidMeBech32Address(evidence.sender) ||
      !isValidMeBech32Address(evidence.recipient) ||
      typeof evidence.amountBaseUnits !== "string" || !UINT.test(evidence.amountBaseUnits) ||
      typeof evidence.height !== "string" || !UINT.test(evidence.height) ||
      typeof evidence.latestHeight !== "string" || !UINT.test(evidence.latestHeight) ||
      !Number.isSafeInteger(evidence.confirmations) || evidence.confirmations < 3 ||
      evidence.verified !== true) {
    return json({ error: "github_callback_evidence_invalid" }, 400);
  }
  const expectedConfirmations = BigInt(evidence.latestHeight) - BigInt(evidence.height) + 1n;
  if (expectedConfirmations < 3n || expectedConfirmations !== BigInt(evidence.confirmations)) {
    return json({ error: "github_callback_confirmation_evidence_invalid" }, 400);
  }
  if (!env.DB || typeof env.DB.prepare !== "function") {
    return json({ error: "testnet_database_not_configured" }, 503);
  }

  const order = await env.DB.prepare(
    "SELECT order_id, status, expected_sender, deposit_address, expected_mec_base_units, source_tx_hash FROM me_testnet_orders WHERE order_id = ?"
  ).bind(evidence.orderId).first();
  if (!order) return json({ error: "me_testnet_order_not_found" }, 404);
  if (order.status !== "AWAITING_MEC" && order.status !== "MEC_VERIFIED") {
    return json({ error: "me_testnet_order_not_eligible_for_github_evidence", status: order.status }, 409);
  }
  if (order.expected_sender !== evidence.sender ||
      order.deposit_address !== evidence.recipient ||
      order.expected_mec_base_units !== evidence.amountBaseUnits ||
      (order.source_tx_hash && order.source_tx_hash.toUpperCase() !== evidence.txHash.toUpperCase())) {
    return json({ error: "github_callback_order_evidence_mismatch" }, 409);
  }

  const issuedAt = new Date(Number(timestamp) * 1000).toISOString();
  try {
    await env.DB.prepare(
      "DELETE FROM me_testnet_github_callback_nonces WHERE expires_at < ?"
    ).bind(new Date().toISOString()).run();
  } catch {
    // Expired nonce cleanup is best-effort; uniqueness remains enforced by the primary key.
  }
  const expiresAt = new Date((Number(timestamp) + MAX_SKEW_SECONDS * 2) * 1000).toISOString();
  try {
    await env.DB.prepare(
      "INSERT INTO me_testnet_github_callback_nonces (nonce, issued_at, expires_at, consumed_at) VALUES (?, ?, ?, ?)"
    ).bind(nonce, issuedAt, expiresAt, new Date().toISOString()).run();
  } catch (error) {
    if (/unique|constraint/i.test(String(error?.message || ""))) {
      return json({ error: "github_callback_replay_rejected" }, 409);
    }
    return json({ error: "github_callback_nonce_storage_failed" }, 503);
  }

  const evidenceJson = JSON.stringify({
    chainId: CHAIN_ID, txHash: evidence.txHash.toUpperCase(), sender: evidence.sender,
    recipient: evidence.recipient, amountBaseUnits: evidence.amountBaseUnits,
    height: evidence.height, latestHeight: evidence.latestHeight,
    confirmations: evidence.confirmations, verified: true
  });
  try {
    await env.DB.prepare(
      "INSERT INTO me_testnet_github_verification_evidence (order_id, tx_hash, evidence_json, received_at) VALUES (?, ?, ?, ?) ON CONFLICT(order_id) DO NOTHING"
    ).bind(evidence.orderId, evidence.txHash.toUpperCase(), evidenceJson, new Date().toISOString()).run();
  } catch {
    return json({ error: "github_callback_evidence_storage_failed" }, 503);
  }
  const stored = await env.DB.prepare(
    "SELECT tx_hash, evidence_json FROM me_testnet_github_verification_evidence WHERE order_id = ?"
  ).bind(evidence.orderId).first();
  if (!stored || stored.tx_hash !== evidence.txHash.toUpperCase() || stored.evidence_json !== evidenceJson) {
    return json({ error: "github_callback_conflicting_evidence" }, 409);
  }

  // Intentionally evidence-only: do not change order status, create payout intents,
  // call the BSC inbox, sign, or broadcast anything from this callback.
  return json({
    ok: true, orderId: evidence.orderId, evidenceStatus: "RECORDED",
    orderStatus: order.status, payoutTriggered: false
  }, 202);
}
