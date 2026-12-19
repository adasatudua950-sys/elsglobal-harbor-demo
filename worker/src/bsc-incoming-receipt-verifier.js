const ADDRESS = /^0x[a-fA-F0-9]{40}$/;
const HASH = /^0x[a-fA-F0-9]{64}$/;
const UINT = /^(0|[1-9][0-9]*)$/;
const TRANSFER_TOPIC = "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef";

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

function normalize(value) {
  return String(value || "").toLowerCase();
}

function topicAddress(topic) {
  if (typeof topic !== "string" || !/^0x[0-9a-fA-F]{64}$/.test(topic)) return null;
  return "0x" + topic.slice(-40).toLowerCase();
}

async function rpc(fetchImpl, url, method, params) {
  const response = await fetchImpl(url, {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params })
  });
  assert(response.ok, `BSC RPC HTTP ${response.status}`);
  const payload = await response.json();
  assert(!payload.error && payload.result !== undefined, `BSC RPC ${payload.error?.message || "invalid response"}`);
  return payload.result;
}

/**
 * Read-only verifier for a customer's incoming BEP-20 stablecoin payment.
 * The token contract, chain, sender, treasury recipient and exact amount are
 * pinned by the caller's immutable order. This function never signs or sends.
 */
export async function verifyBep20IncomingReceipt({
  rpcUrl,
  txHash,
  tokenAddress,
  expectedSender,
  treasuryAddress,
  expectedAmountBaseUnits,
  expectedBlockHash,
  minConfirmations = 12,
  fetchImpl = fetch
}) {
  let parsed;
  try { parsed = new URL(rpcUrl); } catch { throw new Error("BSC_RPC_URL must be a valid HTTPS URL"); }
  assert(parsed.protocol === "https:", "BSC_RPC_URL must use HTTPS");
  assert(HASH.test(txHash || ""), "Invalid BSC payment transaction hash");
  assert(ADDRESS.test(tokenAddress || ""), "Invalid BEP-20 token contract address");
  assert(ADDRESS.test(expectedSender || ""), "Invalid expected BSC sender address");
  assert(ADDRESS.test(treasuryAddress || ""), "Invalid BSC treasury address");
  assert(UINT.test(String(expectedAmountBaseUnits)), "Expected payment amount must be integer base units");
  if (expectedBlockHash !== undefined) assert(HASH.test(expectedBlockHash), "Expected BSC block hash is invalid");
  assert(Number.isSafeInteger(minConfirmations) && minConfirmations >= 12 && minConfirmations <= 10000,
    "minConfirmations must be an integer from 12 to 10000");

  const chainId = await rpc(fetchImpl, rpcUrl, "eth_chainId", []);
  assert(BigInt(chainId) === 56n, "BSC RPC endpoint is not BNB Smart Chain mainnet (chainId 56)");

  const [receipt, transaction] = await Promise.all([
    rpc(fetchImpl, rpcUrl, "eth_getTransactionReceipt", [txHash]),
    rpc(fetchImpl, rpcUrl, "eth_getTransactionByHash", [txHash])
  ]);
  if (!receipt || !transaction) return { verified: false, reason: "PAYMENT_TRANSACTION_NOT_FOUND" };

  if (normalize(receipt.transactionHash) !== normalize(txHash) ||
      normalize(transaction.hash) !== normalize(txHash)) {
    return { verified: false, reason: "PAYMENT_TRANSACTION_HASH_MISMATCH" };
  }
  if (!HASH.test(receipt.blockHash || "") || !HASH.test(transaction.blockHash || "") ||
      !/^0x(?:0|[1-9a-fA-F][0-9a-fA-F]*)$/.test(transaction.blockNumber || "")) {
    return { verified: false, reason: "PAYMENT_BLOCK_REFERENCE_INVALID" };
  }
  if (normalize(transaction.blockHash) !== normalize(receipt.blockHash) ||
      BigInt(transaction.blockNumber) !== BigInt(receipt.blockNumber || "0x0")) {
    return { verified: false, reason: "PAYMENT_BLOCK_REFERENCE_MISMATCH" };
  }
  if (expectedBlockHash !== undefined && normalize(receipt.blockHash) !== normalize(expectedBlockHash)) {
    return { verified: false, reason: "PAYMENT_LOG_RECEIPT_BLOCK_HASH_MISMATCH" };
  }
  if (String(receipt.status).toLowerCase() !== "0x1") {
    return { verified: false, reason: "PAYMENT_TRANSACTION_FAILED" };
  }
  if (normalize(transaction.from) !== normalize(expectedSender)) {
    return { verified: false, reason: "PAYMENT_SENDER_MISMATCH" };
  }
  if (normalize(transaction.to) !== normalize(tokenAddress)) {
    return { verified: false, reason: "PAYMENT_CONTRACT_MISMATCH" };
  }
  if (!/^0x[1-9a-fA-F][0-9a-fA-F]*$/.test(receipt.blockNumber || "")) {
    return { verified: false, reason: "PAYMENT_BLOCK_HEIGHT_INVALID" };
  }

  const blockNumber = BigInt(receipt.blockNumber);
  const latestHex = await rpc(fetchImpl, rpcUrl, "eth_blockNumber", []);
  assert(/^0x[0-9a-fA-F]+$/.test(latestHex), "Malformed BSC latest block response");
  const latestBlock = BigInt(latestHex);
  if (latestBlock < blockNumber) return { verified: false, reason: "PAYMENT_BLOCK_NOT_FINAL" };
  const confirmations = latestBlock - blockNumber + 1n;
  if (confirmations < BigInt(minConfirmations)) {
    return {
      verified: false,
      reason: "PAYMENT_CONFIRMATIONS_PENDING",
      confirmations: confirmations.toString(),
      requiredConfirmations: minConfirmations
    };
  }

  const sender = normalize(expectedSender);
  const recipient = normalize(treasuryAddress);
  const matching = (receipt.logs || []).filter((log) =>
    normalize(log.address) === normalize(tokenAddress) &&
    Array.isArray(log.topics) &&
    log.topics.length === 3 &&
    normalize(log.topics[0]) === TRANSFER_TOPIC &&
    topicAddress(log.topics[1]) === sender &&
    topicAddress(log.topics[2]) === recipient &&
    typeof log.data === "string" &&
    /^0x[0-9a-fA-F]{64}$/.test(log.data)
  );

  if (matching.length !== 1) {
    return {
      verified: false,
      reason: matching.length === 0 ? "EXPECTED_CUSTOMER_TOKEN_TRANSFER_NOT_FOUND" : "AMBIGUOUS_TOKEN_TRANSFERS"
    };
  }

  const actualAmount = BigInt(matching[0].data).toString();
  const expectedAmount = BigInt(expectedAmountBaseUnits);
  if (actualAmount !== expectedAmount.toString()) {
    return {
      verified: false,
      reason: "PAYMENT_AMOUNT_MISMATCH",
      actualAmountBaseUnits: actualAmount
    };
  }

  const canonicalBlock = await rpc(fetchImpl, rpcUrl, "eth_getBlockByNumber", [receipt.blockNumber, false]);
  if (!canonicalBlock ||
      !HASH.test(canonicalBlock.hash || "") ||
      !/^0x(?:0|[1-9a-fA-F][0-9a-fA-F]*)$/.test(canonicalBlock.number || "") ||
      normalize(canonicalBlock.hash) !== normalize(receipt.blockHash) ||
      BigInt(canonicalBlock.number) !== blockNumber) {
    return { verified: false, reason: "PAYMENT_BLOCK_REORGED_OR_NOT_CANONICAL" };
  }

  return {
    verified: true,
    reason: "PAYMENT_CONFIRMED",
    txHash: normalize(txHash),
    blockNumber: blockNumber.toString(),
    blockHash: normalize(receipt.blockHash),
    confirmations: confirmations.toString(),
    sender,
    tokenAddress: normalize(tokenAddress),
    recipient,
    amountBaseUnits: actualAmount
  };
}
