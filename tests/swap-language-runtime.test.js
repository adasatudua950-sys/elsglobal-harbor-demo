const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");

const app = fs.readFileSync("shared-app-runtime.js", "utf8");
const swapUi = fs.readFileSync("stablecoin-swap-ui.js", "utf8");

test("language refresh calls only the existing MEC recipient label helper", () => {
  assert.match(swapUi, /function refreshMecRecipientSaveButtonLabel\(\)/);
  assert.match(app, /refreshMecRecipientSaveButtonLabel\(\);/);
  assert.doesNotMatch(app, /refreshMecSenderSaveButtonLabel/);
});
