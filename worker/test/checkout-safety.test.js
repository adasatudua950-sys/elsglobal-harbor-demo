import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const checkoutPath = new URL("../../mec-escrow-checkout.js", import.meta.url);
const checkout = readFileSync(fileURLToPath(checkoutPath), "utf8");

test("staging checkout never displays or copies the real ME Mainnet deposit address", () => {
  assert.doesNotMatch(checkout, /MAINNET_DEPOSIT_ADDRESS/);
  assert.match(checkout, /id="escrowLiveTransferPanel" style="display:none/);
  assert.match(checkout, /payload\.depositAddress === "string"/);
  assert.doesNotMatch(checkout, /depositAddress:\s*verificationEnabled\s*\?/);
  assert.match(checkout, /Jangan kirim MEC atau USDT/);
  assert.match(checkout, /Verifikasi live belum aktif; jangan kirim MEC atau USDT/);
});

test("checkout restores a saved quote after reload without trusting a stored deposit address", () => {
  assert.ok(checkout.includes("function restoreSavedOrder()"));
  assert.ok(checkout.includes("restoreSavedOrder();"));
  assert.match(checkout, /Never trust a deposit address restored from browser storage/);
  assert.doesNotMatch(checkout, /depositAddress:\s*verificationEnabled\s*\?/);
  assert.ok(checkout.includes("deposit address stays in the live response/UI and is never written"));
  assert.match(checkout, /Alamat deposit tidak dipulihkan dari penyimpanan browser/);
  assert.ok(checkout.includes("saved.verificationEnabled === true"));
  assert.match(checkout, /escrowReceiptStatus.*textContent/s);
});

test("browser checkout never stores a payout-enabled flag from the server response", () => {
  assert.match(checkout, /payoutEnabled,?\s*:\s*false/);
  assert.doesNotMatch(checkout, /,\s*payoutEnabled:\s*payload\.payoutEnabled/);
});

const stagingConfigPath = new URL("../wrangler.staging.toml", import.meta.url);
const stagingConfig = readFileSync(fileURLToPath(stagingConfigPath), "utf8");

test("MEC-USDT staging allowlists only the confirmed MEC checkout origin and keeps live features disabled", () => {
  assert.match(stagingConfig, /PUBLIC_APP_ORIGINS = "https:\/\/elsglobal\.my\.id"/);
  assert.doesNotMatch(stagingConfig, /elsglobal\.asia/);
  assert.match(stagingConfig, /LIVE_VERIFICATION_ENABLED = "false"/);
  assert.match(stagingConfig, /ME_BLOCK_SCAN_ENABLED = "false"/);
  assert.match(stagingConfig, /name = "elsglobal-mec-usdt-staging"/);
  assert.match(stagingConfig, /database_name = "elsglobal-mec-usdt-staging-db"/);
});


test("checkout submits an order-specific TxHash only with a fresh verify_mec Turnstile token", () => {
  assert.match(checkout, /getTurnstileToken\("verify_mec"\)/);
  assert.match(checkout, /\/v1\/public\/orders\//);
  assert.match(checkout, /\/verify-mec/);
  assert.match(checkout, /JSON\.stringify\(\{ txHash, turnstileToken \}\)/);
  assert.match(checkout, /live_verification_disabled/);
  assert.match(checkout, /Payout otomatis: nonaktif/);
});

test("Worker does not disclose the ME Mainnet deposit address while live verification is disabled", () => {
  const workerPath = new URL("../src/index.js", import.meta.url);
  const workerSource = readFileSync(fileURLToPath(workerPath), "utf8");
  assert.match(workerSource, /const verificationEnabled = env\.LIVE_VERIFICATION_ENABLED === "true"/);
  assert.match(workerSource, /TURNSTILE_SECRET_KEY.*length >= 20/);
  assert.match(workerSource, /depositAddress: verificationEnabled \? ME_MAINNET_RECEIVE_ADDRESS : null/);
  assert.match(workerSource, /verificationEnabled,/);
});
