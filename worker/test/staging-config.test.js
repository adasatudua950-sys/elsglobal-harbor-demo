import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const productionDatabaseId = "e226185e-162e-423e-8036-929385e659a7";

test("staging template is isolated and cannot silently target production D1", async () => {
  const config = await readFile(new URL("../wrangler.staging.example.toml", import.meta.url), "utf8");
  assert.match(config, /name = "elsglobal-mec-usdt-staging"/);
  assert.match(config, /database_name = "elsglobal-mec-usdt-staging-db"/);
  assert.match(config, /database_id = "REPLACE_WITH_NEW_STAGING_D1_DATABASE_ID"/);
  assert.doesNotMatch(config, new RegExp(productionDatabaseId));
  assert.match(config, /ME_BLOCK_SCAN_ENABLED = "false"/);
  assert.match(config, /crons = \["\* \* \* \* \*"\]/);
  assert.match(config, /migrations_dir = "migrations"/);
});
