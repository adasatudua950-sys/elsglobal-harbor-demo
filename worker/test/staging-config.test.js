import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const productionDatabaseId = "e24c39b1-b914-4e3a-88ea-15e74e761c29";
const stagingDatabaseId = "50f4bede-5d63-4f64-85b5-97f6510552d7";

test("staging template is isolated and cannot silently target production D1", async () => {
  const config = await readFile(new URL("../wrangler.staging.example.toml", import.meta.url), "utf8");
  assert.match(config, /name = "elsglobal-mec-usdt-staging"/);
  assert.match(config, /database_name = "elsglobal-mec-usdt-staging-db"/);
  assert.match(config, /database_id = "REPLACE_WITH_NEW_STAGING_D1_DATABASE_ID"/);
  assert.doesNotMatch(config, new RegExp(productionDatabaseId));
  assert.match(config, /ME_BLOCK_SCAN_ENABLED = "false"/);
  assert.match(config, /crons = \["\* \* \* \* \*\"]/);
  assert.match(config, /migrations_dir = "migrations"/);
});

test("Production and Preview runtime plus staging migration config use separate D1 databases", async () => {
  const previewConfig = await readFile(new URL("../wrangler.toml", import.meta.url), "utf8");
  const migrationConfig = await readFile(new URL("../wrangler.preview-migrations.toml", import.meta.url), "utf8");

  assert.match(previewConfig, /\[\[d1_databases\]\][\s\S]*?database_name = "elsglobal-mec-usdt-db"[\s\S]*?database_id = "e24c39b1-b914-4e3a-88ea-15e74e761c29"/);
  assert.match(previewConfig, /\[\[previews\.d1_databases\]\][\s\S]*?database_name = "elsglobal-mec-usdt-staging-db"[\s\S]*?database_id = "50f4bede-5d63-4f64-85b5-97f6510552d7"/);
  assert.match(migrationConfig, /database_name = "elsglobal-mec-usdt-staging-db"/);
  assert.match(migrationConfig, new RegExp(stagingDatabaseId));
  assert.doesNotMatch(migrationConfig, new RegExp(productionDatabaseId));
  assert.match(migrationConfig, /migrations_dir = "migrations"/);
});

test("manual staging migration workflow is gated and hard-pinned away from Production", async () => {
  const workflow = await readFile(
    new URL("../../.github/workflows/staging-d1-migrations.yml", import.meta.url),
    "utf8"
  );
  assert.match(workflow, /workflow_dispatch:/);
  assert.match(workflow, /APPLY-STAGING-ONLY/);
  assert.match(workflow, /refs\/heads\/feature\/manual-metamask-payout/);
  assert.match(workflow, /database_id = "50f4bede-5d63-4f64-85b5-97f6510552d7"/);
  assert.doesNotMatch(workflow, new RegExp('database_id = "' + productionDatabaseId + '"'));
  assert.ok(workflow.includes("if grep -Fq '" + productionDatabaseId + "'"));
  assert.match(workflow, /wrangler@4 d1 migrations apply DB --remote --config wrangler\.preview-migrations\.toml/);
  assert.match(workflow, /secrets\.CLOUDFLARE_API_TOKEN/);
});


test("read-only staging validation workflow is gated and targets staging only", async () => {
  const workflow = await readFile(
    new URL("../../.github/workflows/staging-d1-readonly-check.yml", import.meta.url),
    "utf8"
  );
  assert.match(workflow, /workflow_dispatch:/);
  assert.match(workflow, /CHECK-STAGING-ONLY/);
  assert.match(workflow, /refs\/heads\/feature\/manual-metamask-payout/);
  assert.match(workflow, /database_id = "50f4bede-5d63-4f64-85b5-97f6510552d7"/);
  assert.doesNotMatch(workflow, new RegExp('database_id = "' + productionDatabaseId + '"'));
  assert.match(workflow, /SELECT name, applied_at FROM d1_migrations/);
  assert.match(workflow, /PRAGMA table_info/);
  assert.doesNotMatch(workflow, /--command ["'][^"']*\\b(INSERT|UPDATE|DELETE|DROP|ALTER|CREATE)\\b/i);
});


test("Buy MEC staging migration workflow is manually gated and hard-pinned away from Production", async () => {
  const workflow = await readFile(new URL("../../.github/workflows/apply-buy-mec-staging-migration.yml", import.meta.url), "utf8");
  assert.match(workflow, /github\.ref == 'refs\/heads\/feature\/bsc-incoming-stablecoin-verifier'/);
  assert.match(workflow, /APPLY-BUY-MEC-STAGING-ONLY/);
  assert.match(workflow, /database_name = "elsglobal-mec-usdt-staging-db"/);
  assert.match(workflow, /database_id = "50f4bede-5d63-4f64-85b5-97f6510552d7"/);
  assert.match(workflow, /if grep -Fq 'e24c39b1-b914-4e3a-88ea-15e74e761c29'/);
  assert.match(workflow, /wrangler@4 d1 migrations apply DB --remote --config wrangler\.preview-migrations\.toml/);
  assert.match(workflow, /migrations\/0013_mec_buy_orders\.sql/);
});


test("staging keeps Buy MEC and all live verification explicitly disabled", async () => {
  const config = await readFile(new URL("../wrangler.staging.toml", import.meta.url), "utf8");
  assert.match(config, /BUY_MEC_ENABLED = "false"/);
  assert.match(config, /BSC_BUY_BLOCK_SCAN_ENABLED = "false"/);
  assert.match(config, /LIVE_VERIFICATION_ENABLED = "false"/);
  assert.match(config, /database_id = "50f4bede-5d63-4f64-85b5-97f6510552d7"/);
  assert.doesNotMatch(config, /database_id = "e24c39b1-b914-4e3a-88ea-15e74e761c29"/);
});


test("Worker preview configuration explicitly disables live verification and Buy MEC", async () => {
  const config = await readFile(new URL("../wrangler.toml", import.meta.url), "utf8");
  const previewVars = config.split("[previews.vars]")[1]?.split("[[previews.d1_databases]]")[0] || "";
  assert.match(previewVars, /LIVE_VERIFICATION_ENABLED = "false"/);
  assert.match(previewVars, /BUY_MEC_ENABLED = "false"/);
  assert.match(config, /database_id = "50f4bede-5d63-4f64-85b5-97f6510552d7"/);
});


test("staging deployment workflow refuses to deploy if any live feature is enabled", async () => {
  const workflow = await readFile(
    new URL("../../.github/workflows/deploy-mec-usdt-staging.yml", import.meta.url),
    "utf8"
  );
  assert.ok(workflow.includes("refs/heads/feature/elsglobal-onchain-autodetection-preview"));
  assert.match(workflow, /DEPLOY-STAGING-ONLY/);
  assert.match(workflow, /database_id = "50f4bede-5d63-4f64-85b5-97f6510552d7"/);
  assert.match(workflow, /ME_BLOCK_SCAN_ENABLED = "false"/);
  assert.match(workflow, /LIVE_VERIFICATION_ENABLED = "false"/);
  assert.match(workflow, /BUY_MEC_ENABLED = "false"/);
  assert.match(workflow, /BSC_BUY_BLOCK_SCAN_ENABLED = "false"/);
  assert.ok(workflow.includes("if grep -Fq '" + productionDatabaseId + "'"));
  assert.match(workflow, /--dry-run/);
  assert.ok(workflow.includes("npx --yes wrangler@4 deploy --config wrangler.staging.toml"));
});
