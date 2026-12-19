import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const app = await readFile(new URL("../../app.js", import.meta.url), "utf8");

test("customer transaction context is locked to Meta Earth Mainnet", () => {
  assert.match(app, /scope: "mainnet", chainId: LOCKED_MAINNET_CHAIN_ID/);
  assert.match(app, /restBase: LOCKED_MAINNET_REST_URL/);
  assert.match(app, /targetAddresses: \[getMerchantAddress\(\)\]/);
  assert.match(app, /const txHashState = \{\s*network: "mainnet"/);
});

test("customer verification accepts only real Mainnet transaction hashes", () => {
  assert.match(app, /function isValidHashForNetwork\(rawHash\) \{ return isValidRealBlockchainTxHash\(rawHash\); \}/);
  assert.match(app, /async function verifyTransactionHashUnified\(rawHash, _isMainnetCtx\) \{\s*const isMainnetCtx = true;/);
  assert.doesNotMatch(app, /flowMode: "testnet_flow"/);
  assert.doesNotMatch(app, /LOCKED_CHAIN_ID/);
});

test("Mainnet frontend contains no Testnet RPC or explorer endpoints", () => {
  assert.match(app, /https:\/\/api\.mec\.me/);
  assert.match(app, /https:\/\/explorer\.mec\.me/);
  assert.doesNotMatch(app, /beta-hub-|explorer-testnet/);
});

test("customer payment path has no legacy Testnet faucet branch", () => {
  assert.match(app, /async function processPayment\(\) \{\s*if \(isStablecoinMode\) \{\s*await processManualExchangeOrder\(\);\s*return;\s*\}/);
  assert.doesNotMatch(app, /TESTNET_FAUCET_ADDRESS|faucet-swap-mec-|verifyTestnetTxHashOnChain|usesTestnetFlowForContext_/);
});
