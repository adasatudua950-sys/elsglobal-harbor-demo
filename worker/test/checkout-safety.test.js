import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const checkoutPath = new URL("../../mec-escrow-checkout.js", import.meta.url);
const checkout = readFileSync(fileURLToPath(checkoutPath), "utf8");

test("staging checkout never displays or copies the real ME Mainnet deposit address", () => {
  assert.doesNotMatch(checkout, /MAINNET_DEPOSIT_ADDRESS/);
  assert.doesNotMatch(checkout, /escrowDepositAddress/);
  assert.doesNotMatch(checkout, /escrowCopyDeposit/);
  assert.match(checkout, /Jangan kirim MEC atau USDT/);
  assert.match(checkout, /Alamat deposit dan verifikasi transfer tidak tersedia/);
});

test("browser checkout never stores a payout-enabled flag from the server response", () => {
  assert.match(checkout, /JSON\.stringify\(\{ order, payoutEnabled: false \}\)/);
  assert.doesNotMatch(checkout, /payoutEnabled: payload\.payoutEnabled/);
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
