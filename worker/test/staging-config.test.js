import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("Mainnet staging template requires an explicit staging D1 identity", async () => {
  const config = await readFile(new URL("../wrangler.mainnet-staging.example.toml", import.meta.url), "utf8");
  assert.match(config, /name = "elsglobal-mec-usdt-mainnet-staging"/);
  assert.match(config, /database_id = "REPLACE_WITH_DEDICATED_STAGING_D1_UUID"/);
  assert.match(config, /ME_BLOCK_SCAN_ENABLED = "false"/);
  assert.match(config, /LIVE_VERIFICATION_ENABLED = "false"/);
  assert.match(config, /BUY_MEC_ENABLED = "false"/);
  assert.match(config, /BSC_BUY_BLOCK_SCAN_ENABLED = "false"/);
  assert.match(config, /ME_BLOCK_SCAN_DRY_RUN_ENABLED = "false"/);
  assert.match(config, /BSC_BUY_SCAN_DRY_RUN_ENABLED = "false"/);
  assert.doesNotMatch(config, /e24c39b1-b914-4e3a-88ea-15e74e761c29/);
});

test("Mainnet staging template does not enable block scanning on deploy", async () => {
  const config = await readFile(new URL("../wrangler.mainnet-staging.example.toml", import.meta.url), "utf8");
  assert.match(config, /crons = \["0 0 \* \* \*"\]/);
  assert.doesNotMatch(config, /crons = \["\* \* \* \* \*"\]/);
});
