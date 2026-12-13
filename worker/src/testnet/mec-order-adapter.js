import { isValidMeBech32Address } from "../me-address.js";

const HASH = /^[A-Fa-f0-9]{64}$/;
const UINT = /^(0|[1-9][0-9]*)$/;
const EVM_ADDRESS = /^0x[a-fA-F0-9]{40}$/;
const ORDER_ID = /^[A-Za-z0-9_-]{1,80}$/;

function requireUint(value, field, { positive = false } = {}) {
  const text = String(value ?? "");
  if (!UINT.test(text) || (positive && BigInt(text) <= 0n)) {
    throw new TypeError(field + "_invalid");
  }
  return BigInt(text);
}

function formatUnits(value, decimals) {
  const amount = requireUint(value, "locked_usdt_base_units", { positive: true });
  const scale = 10n ** BigInt(decimals);
  const whole = amount / scale;
  const fraction = (amount % scale).toString().padStart(decimals, "0").replace(/0+$/, "");
  return fraction ? whole.toString() + "." + fraction : whole.toString();
}

/**
 * Build a deterministic, non-broadcast Testnet payout intent from an order
 * row and its already-verified incoming-transfer ledger rows.
 *
 * IMPORTANT: This is an adapter for local/CI simulation only. It does not
 * verify ME chain transactions, call RPC, sign, broadcast, or write to D1.
 * Callers must obtain order/transfers from the trusted server-side ledger;
 * never pass browser-submitted "verified" data.
 */
export function buildTestnetPayoutIntent({
  order,
  verifiedTransfersFromLedger,
  receiptTotalBaseUnits,
  tokenDecimals = 18
}) {
  if (!order || typeof order !== "object" || Array.isArray(order)) {
    throw new TypeError("order_required");
  }
  if (order.status !== "TERVERIFIKASI") {
    throw new Error("order_not_fully_verified");
  }
  if (order.source_network_id !== "mechain_400-1") {
    throw new Error("order_not_on_me_testnet");
  }
  if (typeof order.order_id !== "string" || !ORDER_ID.test(order.order_id)) {
    throw new TypeError("order_id_invalid");
  }
  if (!isValidMeBech32Address(order.expected_me_sender_address)) {
    throw new TypeError("order_me_sender_invalid");
  }
  if (!isValidMeBech32Address(order.expected_me_deposit_address)) {
    throw new TypeError("order_me_testnet_deposit_invalid");
  }
  if (typeof order.payout_recipient_address !== "string" ||
      !EVM_ADDRESS.test(order.payout_recipient_address)) {
    throw new TypeError("order_payout_recipient_invalid");
  }
  if (order.payout_usdt_tx_hash || order.payout_usdt_base_units) {
    throw new Error("order_already_has_payout");
  }
  if (!Number.isInteger(tokenDecimals) || tokenDecimals < 0 || tokenDecimals > 18) {
    throw new TypeError("testnet_token_decimals_invalid");
  }

  const requiredMec = requireUint(order.expected_total_mec_base_units,
    "expected_total_mec_base_units", { positive: true });
  const lockedUsdt = requireUint(order.locked_usdt_base_units,
    "locked_usdt_base_units", { positive: true });
  const recordedTotal = requireUint(receiptTotalBaseUnits,
    "receipt_total_base_units", { positive: true });

  if (!Array.isArray(verifiedTransfersFromLedger) || verifiedTransfersFromLedger.length === 0) {
    throw new Error("verified_transfer_ledger_empty");
  }

  const seenHashes = new Set();
  let transferTotal = 0n;
  for (const transfer of verifiedTransfersFromLedger) {
    if (!transfer || typeof transfer !== "object") throw new Error("transfer_ledger_row_invalid");
    if (transfer.order_id !== order.order_id) throw new Error("transfer_order_id_mismatch");
    const hash = String(transfer.tx_hash || "");
    if (!HASH.test(hash)) throw new Error("transfer_tx_hash_invalid");
    const normalizedHash = hash.toUpperCase();
    if (seenHashes.has(normalizedHash)) throw new Error("duplicate_transfer_tx_hash");
    seenHashes.add(normalizedHash);

    if (!isValidMeBech32Address(transfer.sender) ||
        transfer.sender !== order.expected_me_sender_address) {
      throw new Error("transfer_sender_mismatch");
    }
    if (String(transfer.recipient || "").toLowerCase() !== order.expected_me_deposit_address) {
      throw new Error("transfer_deposit_recipient_mismatch");
    }
    if (transfer.denom !== "umec" || transfer.network_id !== "mechain_400-1") {
      throw new Error("transfer_network_or_denom_mismatch");
    }
    if (!/^[1-9][0-9]*$/.test(String(transfer.height || ""))) {
      throw new Error("transfer_height_invalid");
    }
    if (typeof transfer.verified_at !== "string" ||
        !Number.isFinite(Date.parse(transfer.verified_at))) {
      throw new Error("transfer_verification_timestamp_invalid");
    }
    transferTotal += requireUint(transfer.amount_mec_base_units,
      "transfer_amount_mec_base_units", { positive: true });
  }

  if (transferTotal !== requiredMec || recordedTotal !== requiredMec) {
    throw new Error("verified_mec_total_does_not_match_locked_order");
  }

  const requestId = "mec-order-" + order.order_id;
  if (requestId.length < 12 || requestId.length > 100) {
    throw new Error("testnet_request_id_invalid");
  }

  return Object.freeze({
    payload: Object.freeze({
      requestId,
      recipient: order.payout_recipient_address,
      amount: formatUnits(lockedUsdt.toString(), tokenDecimals)
    }),
    evidence: Object.freeze({
      sourceOrderId: order.order_id,
      sourceNetwork: "mechain_400-1",
      sourceTransferHashes: Object.freeze([...seenHashes]),
      verifiedMecBaseUnits: requiredMec.toString(),
      lockedUsdtBaseUnits: lockedUsdt.toString()
    }),
    destination: Object.freeze({
      network: "BNB Smart Chain Testnet",
      chainId: 97,
      tokenSymbol: "USDT",
      tokenDecimals,
      simulationOnly: true
    })
  });
}
