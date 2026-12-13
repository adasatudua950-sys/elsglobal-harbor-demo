const encoder = new TextEncoder();
const NONCE = /^[a-f0-9]{32,64}$/;
const HEX = /^[a-f0-9]{64}$/;

function toHex(bytes) {
  return [...new Uint8Array(bytes)].map((value) => value.toString(16).padStart(2, "0")).join("");
}

async function hmac(secret, message) {
  const key = await crypto.subtle.importKey(
    "raw", encoder.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]
  );
  return toHex(await crypto.subtle.sign("HMAC", key, encoder.encode(message)));
}

function constantTimeEqual(left, right) {
  if (typeof left !== "string" || typeof right !== "string") return false;
  let diff = left.length ^ right.length;
  for (let i = 0; i < Math.max(left.length, right.length); i += 1) {
    diff |= (left.charCodeAt(i) || 0) ^ (right.charCodeAt(i) || 0);
  }
  return diff === 0;
}

export async function signMecPayoutIntent({ body, secret, timestamp, nonce }) {
  if (typeof secret !== "string" || secret.length < 32) throw new Error("service_secret_invalid");
  if (typeof body !== "string" || body.length > 8192) throw new Error("service_body_invalid");
  const ts = String(timestamp ?? Date.now());
  const requestNonce = String(nonce ?? toHex(crypto.getRandomValues(new Uint8Array(16))));
  if (!/^[0-9]{10,16}$/.test(ts) || !NONCE.test(requestNonce)) {
    throw new Error("service_signature_metadata_invalid");
  }
  const signature = await hmac(secret, ts + "." + requestNonce + "." + body);
  return Object.freeze({
    "content-type": "application/json",
    "x-els-timestamp": ts,
    "x-els-nonce": requestNonce,
    "x-els-signature": signature
  });
}

export async function verifyMecPayoutIntentSignature({
  body, secret, timestamp, nonce, signature, now = Date.now(), maxSkewMs = 300_000
}) {
  if (typeof secret !== "string" || secret.length < 32) return { ok: false, error: "service_auth_not_configured" };
  if (typeof body !== "string" || body.length > 8192 ||
      typeof timestamp !== "string" || !/^[0-9]{10,16}$/.test(timestamp) ||
      typeof nonce !== "string" || !NONCE.test(nonce) ||
      typeof signature !== "string" || !HEX.test(signature)) {
    return { ok: false, error: "service_auth_headers_invalid" };
  }
  const issued = Number(timestamp);
  if (!Number.isSafeInteger(issued) || Math.abs(now - issued) > maxSkewMs) {
    return { ok: false, error: "service_auth_timestamp_expired" };
  }
  const expected = await hmac(secret, timestamp + "." + nonce + "." + body);
  if (!constantTimeEqual(expected, signature)) return { ok: false, error: "service_auth_signature_invalid" };
  return { ok: true, nonce, timestamp };
}
