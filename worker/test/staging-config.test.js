import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const productionDatabaseId = "e226185e-162e-423e-8036-929385e659a7";
const stagingDatabaseId = "42055c82-0b60-4f8f-b61e-1bf15dfa6695";

test("staging template is isolated and cannot silently target production D1", async () => {
  const config = await readFile(new URL("../wrangler.staging.example.toml", import.meta.url), "utf8");
  assert.match(config, /name = "elsglobal-mec-usdt-staging"/);
  assert.match(config, /database_name = "elsglobal-mec-usdt-staging-db"/);
  assert.match(config, /database_id = "REPLACE_WITH_NEW_STAGING_D1_DATABASE_ID"/);
  assert.doesNotMatch(config, new RegExp(productionDatabaseId));
  assert.match(config, /ME_BLOCK_SCAN_ENABLED = "false"/);
  assert.match(config, /crons = \\["\\* \\* \\* \\* \\*"\\]/);
  assert.match(config, /migrations_dir = "migrations"/);
});

test("Preview runtime and migration config both point only to staging D1", async () => {
  const previewConfig = await readFile(new URL("../wrangler.toml", import.meta.url), "utf8");
  const migrationConfig = await readFile(new URL("../wrangler.preview-migrations.toml", import.meta.url), "utf8");
  assert.match(previewConfig, /database_id = "42055c82-0b60-4f8f-b61e-1bf15dfa6695"/);
  assert.match(migrationConfig, /database_name = "elsglobal-mec-usdt-staging-db"/);
  assert.match(migrationConfig, new RegExp(stagingDatabaseId));
  assert.doesNotMatch(migrationConfig, new RegExp(productionDatabaseId));
  assert.match(migrationConfig, /migrations_dir = "migrations"/);
});
