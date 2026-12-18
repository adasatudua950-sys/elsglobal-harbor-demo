import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const sourceUrl = new URL("../src/index.js", import.meta.url);
const payoutUrl = new URL("../src/manual-payout.js", import.meta.url);

test("ME and BSC block scanners require explicit feature flags", async () => {
  const source = await readFile(sourceUrl, "utf8");
  assert.match(source, /env\.ME_BLOCK_SCAN_ENABLED === "true"/);
  assert.match(source, /env\.BSC_BUY_BLOCK_SCAN_ENABLED === "true"/);
  assert.match(source, /env\.BUY_MEC_ENABLED !== "true" \|\| env\.LIVE_VERIFICATION_ENABLED !== "true"/);
});

test("Worker does not contain transaction signing or raw transaction broadcast methods", async () => {
  const files = [
    await readFile(sourceUrl, "utf8"),
    await readFile(payoutUrl, "utf8")
  ].join("\n");
  assert.doesNotMatch(files, /eth_sendRawTransaction|wallet\.sendTransaction|new Wallet\s*\(/i);
});

test("outgoing payout confirmation verifies an already-broadcast transaction hash", async () => {
  const payout = await readFile(payoutUrl, "utf8");
  assert.match(payout, /txHash/);
  assert.match(payout, /verifyBep20PayoutReceipt/);
  assert.doesNotMatch(payout, /eth_sendRawTransaction|wallet\.sendTransaction/i);
});
