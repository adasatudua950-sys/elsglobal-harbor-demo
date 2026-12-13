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
