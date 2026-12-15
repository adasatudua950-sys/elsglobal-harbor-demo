import test from "node:test";
import assert from "node:assert/strict";
import { buildTestnetPayoutIntent } from "../src/testnet/mec-order-adapter.js";
import { parseAmountWithinLimit, validPayoutRequestId } from "../src/testnet/validation.js";

const order = {
  order_id: "ORD-SIM-0001",
  status: "TERVERIFIKASI",
  source_network_id: "mechain_400-1",
  expected_me_sender_address: "me1pncwwke2r0lzavqknj7l85duv2kvxwj4e0dyjt",
  expected_me_deposit_address: "me1tj4ycvkunqw4wvg2898nx8n6c6eem6fc036vn0",
  expected_total_mec_base_units: "104000000",
  payout_recipient_address: "0x1111111111111111111111111111111111111111",
  locked_usdt_base_units: "10070000000000000000",
  payout_usdt_tx_hash: null,
  payout_usdt_base_units: null
};
const transfers = [
  {
    order_id: order.order_id,
    tx_hash: "a".repeat(64),
    sender: order.expected_me_sender_address,
    recipient: order.expected_me_deposit_address,
    amount_mec_base_units: "60000000",
    denom: "umec",
    network_id: "mechain_400-1",
    height: "101",
    verified_at: "2026-12-13T00:00:00.000Z"
  },
  {
    order_id: order.order_id,
    tx_hash: "b".repeat(64),
    sender: order.expected_me_sender_address,
    recipient: order.expected_me_deposit_address,
    amount_mec_base_units: "44000000",
    denom: "umec",
    network_id: "mechain_400-1",
    height: "102",
    verified_at: "2026-12-13T00:01:00.000Z"
  }
];

function build(overrides = {}, transferRows = transfers, total = "104000000", tokenDecimals = 18) {
  return buildTestnetPayoutIntent({
    order: { ...order, ...overrides },
    verifiedTransfersFromLedger: transferRows,
    receiptTotalBaseUnits: total,
    tokenDecimals
  });
}

test("builds a deterministic Testnet payout payload from a fully matched MEC ledger", () => {
  const result = build();
  assert.deepEqual(result.payload, {
    requestId: "mec-order-ORD-SIM-0001",
    recipient: order.payout_recipient_address,
    amount: "10.07"
  });
  assert.equal(result.evidence.sourceOrderId, order.order_id);
  assert.deepEqual(result.evidence.sourceTransferHashes, ["A".repeat(64), "B".repeat(64)]);
  assert.equal(result.evidence.verifiedMecBaseUnits, "104000000");
  assert.equal(result.destination.chainId, 97);
  assert.equal(result.destination.simulationOnly, true);
});

test("formats token amounts exactly without floating point", () => {
  const result = build({ locked_usdt_base_units: "1000000000000000001" }, [
    { ...transfers[0], amount_mec_base_units: "104000000" }
  ]);
  assert.equal(result.payload.amount, "1.000000000000000001");
});

test("rejects unverified orders and orders not bound to ME Testnet", () => {
  assert.throws(() => build({ status: "JUMLAH_KURANG" }), /order_not_fully_verified/);
  assert.throws(() => build({ status: "PERLU_PENINJAUAN" }), /order_not_fully_verified/);
  assert.throws(() => build({ source_network_id: "me-chain" }), /order_not_on_me_testnet/);
});

test("rejects a transfer sum or ledger total that differs from the locked MEC requirement", () => {
  assert.throws(() => build({}, transfers, "100000000"),
    /verified_mec_total_does_not_match_locked_order/);
  assert.throws(() => build({}, [transfers[0]], "60000000"),
    /verified_mec_total_does_not_match_locked_order/);
});

test("rejects duplicate transaction hashes even when casing differs", () => {
  assert.throws(() => build({}, [
    transfers[0], { ...transfers[1], tx_hash: "A".repeat(64) }
  ]), /duplicate_transfer_tx_hash/);
});

test("rejects wrong sender, deposit recipient, network, denomination, and malformed evidence", () => {
  const patches = [
    { order_id: "ORD-SIM-OTHER" },
    { sender: "me1tj4ycvkunqw4wvg2898nx8n6c6eem6fc036vn0" },
    { recipient: "me1nrnq23purh95la5yfs9ghm5d9yxc0u5qzul4hc" },
    { network_id: "other-chain" },
    { network_id: "me-chain" },
    { denom: "other" },
    { height: "0" },
    { verified_at: "not-a-date" },
    { amount_mec_base_units: "0" }
  ];
  for (const patch of patches) {
    assert.throws(() => build({}, [{ ...transfers[0], ...patch }]),
      /transfer_|verified_mec_total/);
  }
});

test("rejects underpayment, overpayment, and invalid order state without creating a payout intent", () => {
  assert.throws(() => build({}, transfers.map((x, i) =>
    ({ ...x, amount_mec_base_units: i === 0 ? "60000000" : "43999999" }))),
  /verified_mec_total_does_not_match_locked_order/);
  assert.throws(() => build({}, transfers.map((x, i) =>
    ({ ...x, amount_mec_base_units: i === 0 ? "60000000" : "44000001" }))),
  /verified_mec_total_does_not_match_locked_order/);
});

test("rejects an order that already has a payout recorded", () => {
  assert.throws(() => build({ payout_usdt_tx_hash: "0x" + "c".repeat(64) }),
    /order_already_has_payout/);
});

test("rejects invalid recipient, token decimals, and empty transfer ledger", () => {
  assert.throws(() => build({ payout_recipient_address: "not-an-address" }),
    /order_payout_recipient_invalid/);
  assert.throws(() => build({}, [], "104000000"), /verified_transfer_ledger_empty/);
  assert.throws(() => build({}, transfers, "104000000", 19), /testnet_token_decimals_invalid/);
});


test("adapter output matches the actual Testnet payout request validation contract", () => {
  const result = build();
  assert.equal(validPayoutRequestId(result.payload.requestId), true);
  assert.equal(
    parseAmountWithinLimit(result.payload.amount, 18, "100").toString(),
    order.locked_usdt_base_units
  );
});

test("Testnet payout validation rejects adapter amounts above the configured cap", () => {
  const result = build({ locked_usdt_base_units: "100000000000000000001" });
  assert.throws(
    () => parseAmountWithinLimit(result.payload.amount, 18, "100"),
    /payout_amount_exceeds_testnet_limit/
  );
});

test("Testnet payout validation rejects amounts with excess token precision", () => {
  assert.throws(
    () => parseAmountWithinLimit("1.0000000000000000001", 18, "100"),
    /invalid_payout_amount_precision_or_limit/
  );
});
