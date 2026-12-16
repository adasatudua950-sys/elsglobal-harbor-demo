import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const config = await readFile(new URL("../wrangler.testnet.toml", import.meta.url), "utf8");
const meGatewayConfig = await readFile(new URL("../wrangler.me-testnet.toml", import.meta.url), "utf8");
const meGatewaySource = await readFile(new URL("../src/testnet/me-order-gateway.js", import.meta.url), "utf8");
const mePayoutAuthSource = await readFile(new URL("../src/testnet/mec-payout-auth.js", import.meta.url), "utf8");
const meTestnetMigration = await readFile(new URL("../testnet-migrations/0003_me_testnet_order_intents.sql", import.meta.url), "utf8");
const meTestnetActiveOrderMigration = await readFile(new URL("../testnet-migrations/0004_keep_queued_me_orders_active.sql", import.meta.url), "utf8");
const exampleConfig = await readFile(new URL("../wrangler.testnet.example.toml", import.meta.url), "utf8");
const source = await readFile(new URL("../src/testnet/index.js", import.meta.url), "utf8");
const migration = await readFile(new URL("../testnet-migrations/0001_testnet_payout_requests.sql", import.meta.url), "utf8");
const packageJson = JSON.parse(await readFile(new URL("../package.json", import.meta.url), "utf8"));

test("Testnet Worker is pinned to BSC Testnet, has a 100 USDT cap, defaults payout execution off, and has no Mainnet config", () => {
  assert.match(config, /name = "elsglobal-bsc-testnet-payout"/);
  assert.match(config, /TESTNET_CHAIN_ID = "97"/);
  assert.match(config, /database_id = "0ba8eb7e-1228-46db-851a-270ad43001b0"/);
  assert.match(config, /TESTNET_TOKEN_ADDRESS = "0x337610d27c682E347C9cD60BD4b3b107C9d34dDd"/);
  assert.match(config, /TESTNET_MAX_PAYOUT_AMOUNT = "100"/);
  assert.match(config, /TESTNET_PAYOUT_ENABLED = "false"/);
  assert.match(config, /TESTNET_AUTO_PAYOUT_ENABLED = "false"/);
  assert.match(config, /data-seed-prebsc/);
  assert.doesNotMatch(config, /chainId = 56|BSC_MAINNET|MAINNET_RPC|55d398326f99059fF775485246999027B3197955/);
  assert.doesNotMatch(config, /e226185e-162e-423e-8036-929385e659a7/);
});

test("Example Testnet config includes the required payout cap and no live D1 identifier", () => {
  assert.match(exampleConfig, /TESTNET_MAX_PAYOUT_AMOUNT = "100"/);
  assert.match(exampleConfig, /TESTNET_PAYOUT_ENABLED = "false"/);
  assert.match(exampleConfig, /TESTNET_AUTO_PAYOUT_ENABLED = "false"/);
  assert.match(exampleConfig, /REPLACE_WITH_NEW_TESTNET_ONLY_D1_DATABASE_ID/);
  assert.doesNotMatch(exampleConfig, /0ba8eb7e-1228-46db-851a-270ad43001b0/);
  assert.doesNotMatch(exampleConfig, /TESTNET_PAYOUT_PRIVATE_KEY\s*=/);
  assert.doesNotMatch(exampleConfig, /TESTNET_ADMIN_TOKEN\s*=/);
});

test("Testnet payout code checks chain ID, confirms Transfer evidence, and blocks duplicate requests", () => {
  assert.match(source, /network\.chainId !== CHAIN_ID/);
  assert.match(source, /CHAIN_ID = 97n/);
  assert.match(source, /MIN_CONFIRMATIONS = 3/);
  assert.match(source, /payout_amount_exceeds_testnet_limit/);
  assert.match(source, /configuredDecimals/);
  assert.match(source, /Number\(configuredDecimals\) > 18/);
  assert.match(source, /testnet_token_decimals_invalid/);
  assert.match(source, /new Wallet\(env\.TESTNET_PAYOUT_PRIVATE_KEY\)/);
  assert.match(source, /testnet_signer_secret_invalid/);
  assert.match(source, /Number\.isFinite\(Number\(env\.TESTNET_MAX_PAYOUT_AMOUNT\)\)/);
  assert.match(source, /parseUnits\(env\.TESTNET_MAX_PAYOUT_AMOUNT, Number\(configuredDecimals\)\)/);
  assert.match(source, /parseAmountWithinLimit\(input\.amount/);
  assert.ok(source.includes(String.raw`(\.[0-9]+)?`), "decimal Testnet cap must accept a literal decimal point");
  assert.match(source, /readJsonLimited\(request, 4096\)/);
  assert.match(source, /request_too_large/);
  assert.match(source, /provider\.getBlock\(receipt\.blockNumber\)/);
  assert.match(source, /receipt_block_not_canonical/);
  assert.match(source, /canonicalBlock\.hash\.toLowerCase\(\) !== receipt\.blockHash\.toLowerCase\(\)/);
  assert.match(source, /confirmations < MIN_CONFIRMATIONS/);
  assert.match(source, /receipt\.status !== 0 && receipt\.status !== 1/);
  assert.match(source, /receipt_status_unavailable/);
  assert.match(source, /receipt\.status === 0/);
  assert.match(source, /Array\.isArray\(receipt\.logs\)/);
  assert.match(source, /receipt_logs_unavailable/);
  assert.match(source, /receipt\.hash\.toLowerCase\(\) !== row\.tx_hash\.toLowerCase\(\)/);
  assert.match(source, /getAddress\(receipt\.to\) !== tokenAddress/);
  assert.match(source, /getAddress\(receipt\.from\) !== getAddress\(signer\.address\)/);
  assert.match(source, /receipt_transaction_mismatch/);
  assert.match(source, /receipt_metadata_unavailable/);
  assert.match(source, /transaction_details_incomplete/);
  assert.match(source, /typeof receipt\.hash !== "string"/);
  assert.match(source, /typeof minedTx\.data !== "string"/);
  assert.match(source, /provider\.getTransaction\(row\.tx_hash\)/);
  assert.match(source, /transaction_payload_mismatch/);
  assert.match(source, /Compare-and-set status transitions/);
  assert.match(source, /REVIEW: \["PREPARING", "SIGNED", "SUBMITTED"\]/);
  assert.match(source, /inconsistent_persisted_transaction_state/);
  assert.match(source, /Boolean\(row\.tx_hash\) !== Boolean\(row\.raw_signed_tx\)/);
  assert.ok(source.includes("WHERE request_id = ? AND status IN (${slots})"));
  assert.match(source, /finish\("CONFIRMED"/);
  assert.match(source, /PREPARING_TIMEOUT_MS = 30 \* 60 \* 1000/);
  assert.match(source, /preparing_timeout_no_signed_tx/);
  assert.match(source, /row\.status === "PREPARING" && !row\.tx_hash && !row\.raw_signed_tx/);
  assert.match(source, /Date\.now\(\) - createdAt >= PREPARING_TIMEOUT_MS/);
  assert.match(source, /persisted winner rather than reporting a state/);
  assert.match(source, /decoded\.name !== "transfer"/);
  assert.match(source, /BigInt\(decoded\.args\.value\) !== expectedAmount/);
  assert.match(source, /Ignore malformed\/unrelated RPC log entries/);
  assert.match(source, /matchingLogMetadataUnavailable/);
  assert.match(source, /matchingLogMetadataMismatch/);
  assert.match(source, /export function classifyTransferLog\(log, expected\)/);
  assert.match(source, /log\.transactionHash\.toLowerCase\(\) !== expected\.txHash\.toLowerCase\(\)/);
  assert.match(source, /log\.blockHash\.toLowerCase\(\) !== expected\.blockHash\.toLowerCase\(\)/);
  assert.match(source, /log\.blockNumber !== expected\.blockNumber/);
  assert.match(source, /log\.removed/);
  assert.match(source, /transfer_event_metadata_mismatch/);
  assert.match(source, /transfer_event_metadata_unavailable/);
  assert.match(source, /TRANSFER_TOPIC/);
  assert.match(source, /const signedSaved = await updateRequest\(env\.DB, input\.requestId, "SIGNED", hash, raw, null\)/);
  assert.match(source, /if \(!signedSaved\) throw new Error\("signed_transaction_persistence_failed"\)/);
  assert.ok(source.indexOf("if (!signedSaved)") < source.indexOf("provider.broadcastTransaction(raw)"));
  assert.match(source, /const submittedSaved = await updateRequest\(env\.DB, input\.requestId, "SUBMITTED", hash, raw, null\)/);
  assert.match(source, /broadcast_succeeded_status_update_pending/);
  assert.match(source, /status: current\.status \|\| "SIGNED"/);
  assert.match(source, /Transaction\.from\(row\.raw_signed_tx\)/);
  assert.match(source, /stored_signed_transaction_mismatch/);
  assert.match(source, /nonce too low\|nonce has already been used\|nonce expired/);
  assert.match(source, /error\?\.info\?\.error\?\.message/);
  assert.match(source, /error\?\.code === "NONCE_EXPIRED"/);
  assert.match(source, /isKnownTransaction\(error\)/);
  assert.match(source, /async function rebroadcastSavedPayout\(env, provider, id\)/);
  assert.match(source, /async function createPayout\(request, env, provider\) \{\r?\n  if \(env\.TESTNET_PAYOUT_ENABLED !== "true"\)/);
  assert.match(source, /async function rebroadcastSavedPayout\(env, provider, id\) \{\r?\n  if \(env\.TESTNET_PAYOUT_ENABLED !== "true"\)/);
  assert.match(source, /\/rebroadcast/);
  assert.match(source, /same persisted signed transaction submitted; no new transaction signed/);
  const inspectStart = source.indexOf("async function inspectRequest");
  const inspectEnd = source.indexOf("async function rebroadcastSavedPayout", inspectStart);
  const inspectSource = source.slice(inspectStart, inspectEnd);
  assert.doesNotMatch(inspectSource, /broadcastTransaction/,
    "GET status inspection must never broadcast a transaction");
  assert.match(inspectSource, /Status inspection is read-only/);
  assert.match(inspectSource, /\{ persist = false \} = \{\}/);
  assert.match(source, /\/reconcile/);
  assert.match(source, /inspectRequest\(provider, env, reconcileMatch\[1\], \{ persist: true \}\)/);
  assert.match(source, /POST \/reconcile is required to persist the FAILED transition/);
  const recoveryStart = source.indexOf("async function rebroadcastSavedPayout");
  const recoveryEnd = source.indexOf("async function createPayout", recoveryStart);
  const recoverySource = source.slice(recoveryStart, recoveryEnd);
  assert.match(recoverySource, /storedSignedTransactionMatches\(row, env\)/);
  assert.ok(recoverySource.indexOf("storedSignedTransactionMatches(row, env)") <
    recoverySource.indexOf("provider.broadcastTransaction(row.raw_signed_tx)"),
    "explicit recovery must validate persisted signed bytes before rebroadcast");
  assert.match(source, /tx\.chainId === CHAIN_ID/);
  assert.match(source, /getAddress\(tx\.from\) === getAddress\(signer\.address\)/);
  assert.match(source, /getAddress\(decoded\.args\.to\) === getAddress\(row\.recipient\)/);
  assert.match(source, /BigInt\(decoded\.args\.value\) === BigInt\(row\.amount_base_units\)/);
  assert.doesNotMatch(source, /raw_signed_tx\s*:/, "API responses must not expose stored signed transaction bytes");
  assert.doesNotMatch(source, /raw_signed_tx:\s*row\.raw_signed_tx/);
  assert.match(source, /request_id_payload_conflict/);
  assert.match(source, /validPayoutRequestId\(input\.requestId\)/);
  assert.match(source, /BigInt\(prior\.amount_base_units\) !== requestedAmount/);
  assert.match(source, /VALUES \(\?, \?, \?, 'PREPARING', \?, \?\)/);
  assert.match(source, /requestedAmount\.toString\(\), now, now/);
  assert.match(source, /payout_amount_configuration_mismatch/);
  assert.match(source, /Request ID sudah digunakan/);
  assert.match(source, /another_testnet_payout_is_in_progress/);
  assert.match(source, /status IN \('PREPARING', 'SIGNED', 'SUBMITTED', 'REVIEW'\)/);
  assert.match(source, /previous_testnet_payout_requires_reconciliation/);
  assert.match(source, /claim\.meta\.changes !== 1/);
  assert.match(source, /Atomically claim this request ID/);
  assert.match(source, /may sign; concurrent retries must never both proceed/);
  assert.match(source, /testnet\.bscscan\.com\/tx/);
});

test("Testnet ledger enforces one active payout and unique request IDs", () => {
  assert.match(migration, /request_id TEXT PRIMARY KEY/);
  assert.match(migration, /tx_hash TEXT UNIQUE/);
  assert.match(migration, /idx_one_active_testnet_payout/);
});

test("Worker dependency tree overrides the vulnerable ws release", () => {
  assert.equal(packageJson.overrides?.ws, "^8.23.0");
});


test("ME Testnet order gateway is a separate Testnet-only Worker with no signer capability", () => {
  assert.match(meGatewayConfig, /name = "elsglobal-me-testnet-order-gateway"/);
  assert.match(meGatewayConfig, /main = "src\/testnet\/me-order-gateway.js"/);
  assert.match(meGatewayConfig, /ME_TESTNET_CHAIN_ID = "mechain_400-1"/);
  assert.match(meGatewayConfig, /binding = "BSC_TESTNET_PAYOUT"/);
  assert.match(meGatewayConfig, /service = "elsglobal-bsc-testnet-payout"/);
  assert.match(meGatewayConfig, /beta-hub-1317\.explorer-testnet\.me/);
  assert.match(meGatewayConfig, /beta-hub-26657\.explorer-testnet\.me/);
  assert.match(meGatewayConfig, /database_id = "0ba8eb7e-1228-46db-851a-270ad43001b0"/);
  assert.doesNotMatch(meGatewayConfig, /PRIVATE_KEY|MAINNET|me-chain/);
  assert.match(meGatewaySource, /ME_TESTNET_DEPOSIT_ADDRESS/);
  assert.match(meGatewaySource, /verifyMeTestnetBankSend/);
  assert.match(meGatewaySource, /signMecPayoutIntent/);
  assert.match(meGatewaySource, /callPayoutIntentService/);
  assert.match(meGatewaySource, /BSC_TESTNET_PAYOUT/);
  assert.match(meGatewaySource, /payout_intent_service_binding_not_configured/);
  assert.match(meGatewaySource, /payoutBroadcastEnabled: false/);
  assert.doesNotMatch(meGatewaySource, /new Wallet|signTransaction|broadcastTransaction/);
});

test("service-to-service intent inbox is HMAC-authenticated, replay-protected, and queues only", () => {
  assert.match(source, /\/internal\/testnet\/mec-payout-intents/);
  assert.match(source, /\/internal\/testnet\/execute-payout-intent/);
  assert.match(source, /TESTNET_AUTO_PAYOUT_ENABLED !== "true"/);
  assert.match(source, /automatic_testnet_payout_disabled/);
  assert.match(source, /auto_payout_order_intent_mismatch/);
  assert.match(meGatewaySource, /triggerAutomaticPayout/);
  assert.match(meGatewaySource, /\/internal\/testnet\/execute-payout-intent/);
  assert.match(source, /verifyMecPayoutIntentSignature/);
  assert.match(source, /service_request_replay_detected/);
  assert.match(source, /verifyMeTestnetBankSend/);
  assert.match(source, /INSERT INTO me_testnet_payout_intents/);
  assert.match(source, /status: existing\.status/);
  assert.match(source, /never signs or broadcasts a payout/);
  assert.match(mePayoutAuthSource, /HMAC/);
  assert.match(mePayoutAuthSource, /maxSkewMs = 300_000/);
  assert.match(mePayoutAuthSource, /x-els-signature/);
  assert.match(meTestnetMigration, /CREATE TABLE IF NOT EXISTS me_testnet_orders/);
  assert.match(meTestnetMigration, /CREATE TABLE IF NOT EXISTS me_testnet_payout_intents/);
  assert.match(meTestnetMigration, /CREATE TABLE IF NOT EXISTS me_testnet_service_nonces/);
  assert.match(meTestnetMigration, /source_tx_hash TEXT NOT NULL UNIQUE/);
  assert.match(meTestnetMigration, /idx_one_active_me_testnet_order_per_sender/);
  assert.match(meTestnetActiveOrderMigration, /CREATE UNIQUE INDEX IF NOT EXISTS idx_one_active_me_testnet_order_per_sender_v2/);
  assert.match(meTestnetActiveOrderMigration, /'PAYOUT_QUEUED'/);
  assert.ok(meTestnetActiveOrderMigration.indexOf("CREATE UNIQUE INDEX") <
    meTestnetActiveOrderMigration.indexOf("DROP INDEX"),
    "create the stricter index first so duplicates cannot remove the existing lock");
  assert.match(meGatewaySource, /status IN \('AWAITING_MEC', 'MEC_VERIFIED', 'PAYOUT_QUEUED', 'REVIEW'\)/);
});
