import test from "node:test";
import assert from "node:assert/strict";
import { createHmac, randomBytes } from "node:crypto";
import { handleMeTestnetGithubCallback } from "../src/testnet/me-testnet-github-callback.js";

const secret = "test-only-github-callback-secret-with-at-least-32-bytes";
const sender = "me1penezqay9fp9fl2y2we02za79jvz97lynscn6y";
const deposit = "me1tj4ycvkunqw4wvg2898nx8n6c6eem6fc036vn0";
const orderId = "ME-TN-CALLBACK-TEST-001";
const txHash = "D".repeat(64);

function fakeDb() {
  const nonces = new Set();
  const evidence = new Map();
  const order = {
    order_id: orderId, status: "AWAITING_MEC",
    expected_sender: sender, deposit_address: deposit,
    expected_mec_base_units: "104000"
  };
  return {
    nonces, evidence, order,
    prepare(sql) {
      return {
        bind(...values) {
          return {
            async first() {
              if (sql.includes("FROM me_testnet_orders")) return values[0] === orderId ? order : null;
              if (sql.includes("FROM me_testnet_github_verification_evidence")) return evidence.get(values[0]) || null;
              throw new Error("unexpected SQL first: " + sql);
            },
            async run() {
              if (sql.includes("INSERT INTO me_testnet_github_callback_nonces")) {
                if (nonces.has(values[0])) throw new Error("unique nonce");
                nonces.add(values[0]);
                return { meta: { changes: 1 } };
              }
              if (sql.includes("INSERT INTO me_testnet_github_verification_evidence")) {
                if (!evidence.has(values[0])) evidence.set(values[0], {
                  order_id: values[0], tx_hash: values[1], evidence_json: values[2], received_at: values[3]
                });
                return { meta: { changes: 1 } };
              }
              throw new Error("unexpected SQL run: " + sql);
            }
          };
        }
      };
    }
  };
}

const evidence = () => ({
  orderId, txHash, chainId: "mechain_400-1", sender, recipient: deposit,
  amountBaseUnits: "104000", height: "100", latestHeight: "102",
  confirmations: 3, verified: true
});

function signedRequest(payload, nonce = randomBytes(24).toString("hex"), timestamp = String(Math.floor(Date.now() / 1000)), signingSecret = secret) {
  const body = JSON.stringify(payload);
  const signature = createHmac("sha256", signingSecret)
    .update(timestamp + "." + nonce + "." + body, "utf8").digest("hex");
  return new Request("https://gateway.test/internal/testnet/github-verification-callback", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-els-timestamp": timestamp,
      "x-els-nonce": nonce,
      "x-els-signature": signature
    },
    body
  });
}

test("records authenticated GitHub evidence without changing order status or triggering payout", async () => {
  const DB = fakeDb();
  const response = await handleMeTestnetGithubCallback(signedRequest(evidence()), {
    DB, ME_TESTNET_GITHUB_CALLBACK_SECRET: secret
  });
  const result = await response.json();
  assert.equal(response.status, 202);
  assert.equal(result.evidenceStatus, "RECORDED");
  assert.equal(result.orderStatus, "AWAITING_MEC");
  assert.equal(result.payoutTriggered, false);
  assert.equal(DB.order.status, "AWAITING_MEC");
  assert.equal(DB.evidence.size, 1);
});

test("rejects invalid signatures, expired timestamps, and replayed nonces", async () => {
  const DB = fakeDb();
  const badSignature = await handleMeTestnetGithubCallback(
    signedRequest(evidence(), randomBytes(24).toString("hex"), undefined, "wrong-secret"),
    { DB, ME_TESTNET_GITHUB_CALLBACK_SECRET: secret }
  );
  assert.equal(badSignature.status, 401);

  const expired = await handleMeTestnetGithubCallback(
    signedRequest(evidence(), randomBytes(24).toString("hex"), String(Math.floor(Date.now() / 1000) - 600)),
    { DB, ME_TESTNET_GITHUB_CALLBACK_SECRET: secret }
  );
  assert.equal(expired.status, 401);

  const nonce = randomBytes(24).toString("hex");
  const first = await handleMeTestnetGithubCallback(signedRequest(evidence(), nonce), {
    DB, ME_TESTNET_GITHUB_CALLBACK_SECRET: secret
  });
  assert.equal(first.status, 202);
  const replay = await handleMeTestnetGithubCallback(signedRequest(evidence(), nonce), {
    DB, ME_TESTNET_GITHUB_CALLBACK_SECRET: secret
  });
  assert.equal(replay.status, 409);
  assert.equal((await replay.json()).error, "github_callback_replay_rejected");
});

test("rejects mismatched order evidence and malformed confirmation arithmetic", async () => {
  const DB = fakeDb();
  const wrongOrder = evidence();
  wrongOrder.amountBaseUnits = "104001";
  const mismatch = await handleMeTestnetGithubCallback(signedRequest(wrongOrder), {
    DB, ME_TESTNET_GITHUB_CALLBACK_SECRET: secret
  });
  assert.equal(mismatch.status, 409);
  assert.equal(DB.evidence.size, 0);

  const badDepth = evidence();
  badDepth.confirmations = 99;
  const invalid = await handleMeTestnetGithubCallback(signedRequest(badDepth), {
    DB, ME_TESTNET_GITHUB_CALLBACK_SECRET: secret
  });
  assert.equal(invalid.status, 400);
  assert.equal(DB.evidence.size, 0);
});

test("rejects unconfigured callback secret and orders outside the awaiting state", async () => {
  const DB = fakeDb();
  const missing = await handleMeTestnetGithubCallback(signedRequest(evidence()), { DB });
  assert.equal(missing.status, 503);

  DB.order.status = "REVIEW";
  const review = await handleMeTestnetGithubCallback(signedRequest(evidence()), {
    DB, ME_TESTNET_GITHUB_CALLBACK_SECRET: secret
  });
  assert.equal(review.status, 409);
  assert.equal(DB.evidence.size, 0);
});

test("fails with a storage error, not a replay error, when callback migration is absent", async () => {
  const DB = {
    prepare(sql) {
      return {
        bind() {
          return {
            async first() {
              if (sql.includes("FROM me_testnet_orders")) return {
                order_id: orderId, status: "AWAITING_MEC",
                expected_sender: sender, deposit_address: deposit,
                expected_mec_base_units: "104000", source_tx_hash: null
              };
              throw new Error("no such table: me_testnet_github_verification_evidence");
            },
            async run() {
              if (sql.includes("DELETE FROM me_testnet_github_callback_nonces")) return { meta: { changes: 0 } };
              if (sql.includes("INSERT INTO me_testnet_github_callback_nonces")) {
                throw new Error("no such table: me_testnet_github_callback_nonces");
              }
              throw new Error("unexpected SQL");
            }
          };
        }
      };
    }
  };
  const response = await handleMeTestnetGithubCallback(signedRequest(evidence()), {
    DB, ME_TESTNET_GITHUB_CALLBACK_SECRET: secret
  });
  assert.equal(response.status, 503);
  assert.equal((await response.json()).error, "github_callback_nonce_storage_failed");
});
