import test from "node:test";
import assert from "node:assert/strict";
import { verifyBep20IncomingReceipt } from "../src/bsc-incoming-receipt-verifier.js";

const hash = "0x" + "a".repeat(64);
const token = "0x55d398326f99059fF775485246999027B3197955";
const treasury = "0x29A6463B7B5c2865568714Efa0aB394CcE49C3F4";
const sender = "0x2222222222222222222222222222222222222222";
const other = "0x3333333333333333333333333333333333333333";
const transferTopic = "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef";
const topicAddress = (address) => "0x" + address.slice(2).toLowerCase().padStart(64, "0");
const amount = 10070000000000000000n;

function mockRpc({
  chainId = "0x38", status = "0x1", latest = "0x70",
  tokenAddress = token, from = sender, to = tokenAddress, logSender = sender, logRecipient = treasury,
  value = amount, txHash = hash,
  blockHash = "0x" + "b".repeat(64), canonicalBlockHash = blockHash,
  blockNumber = "0x64", canonicalBlockNumber = blockNumber
} = {}) {
  const receipt = {
    transactionHash: txHash, status, blockNumber, blockHash,
    logs: [{
      address: tokenAddress,
      topics: [transferTopic, topicAddress(logSender), topicAddress(logRecipient)],
      data: "0x" + BigInt(value).toString(16).padStart(64, "0")
    }]
  };
  const transaction = { hash: txHash, from, to, blockNumber, blockHash };
  return async (_url, options) => {
    const body = JSON.parse(options.body);
    let result;
    if (body.method === "eth_chainId") result = chainId;
    else if (body.method === "eth_getTransactionReceipt") result = receipt;
    else if (body.method === "eth_getTransactionByHash") result = transaction;
    else if (body.method === "eth_blockNumber") result = latest;
    else if (body.method === "eth_getBlockByNumber") result = { number: canonicalBlockNumber, hash: canonicalBlockHash };
    else throw new Error("Unexpected RPC method " + body.method);
    return { ok: true, json: async () => ({ jsonrpc: "2.0", id: 1, result }) };
  };
}

const base = {
  rpcUrl: "https://bsc-rpc.example", txHash: hash, tokenAddress: token,
  expectedSender: sender, treasuryAddress: treasury,
  expectedAmountBaseUnits: amount.toString(), fetchImpl: mockRpc()
};

test("confirms exact customer-to-treasury BEP-20 payment after 12 confirmations", async () => {
  const result = await verifyBep20IncomingReceipt(base);
  assert.equal(result.verified, true);
  assert.equal(result.reason, "PAYMENT_CONFIRMED");
  assert.equal(result.amountBaseUnits, amount.toString());
  assert.equal(result.blockHash, ("0x" + "b".repeat(64)));
  assert.equal(result.confirmations, "13");
  assert.equal(result.sender, sender.toLowerCase());
  assert.equal(result.recipient, treasury.toLowerCase());
});

test("rejects a receipt whose block hash differs from the scanner-observed log block", async () => {
  const result = await verifyBep20IncomingReceipt({
    ...base,
    expectedBlockHash: "0x" + "c".repeat(64),
    fetchImpl: mockRpc()
  });
  assert.equal(result.verified, false);
  assert.equal(result.reason, "PAYMENT_LOG_RECEIPT_BLOCK_HASH_MISMATCH");
});

test("rejects a malformed expected scanner block hash", async () => {
  await assert.rejects(
    verifyBep20IncomingReceipt({ ...base, expectedBlockHash: "not-a-hash" }),
    /Expected BSC block hash is invalid/
  );
});

test("supports a separately pinned BEP-20 token contract such as BSC USDC", async () => {
  const usdc = "0x8AC76a51cc950d9822D68b83fE1Ad97B32Cd580d";
  const result = await verifyBep20IncomingReceipt({
    ...base, tokenAddress: usdc, fetchImpl: mockRpc({ tokenAddress: usdc })
  });
  assert.equal(result.verified, true);
  assert.equal(result.tokenAddress, usdc.toLowerCase());
});

test("rejects a payment from a different transaction sender", async () => {
  const result = await verifyBep20IncomingReceipt({ ...base, fetchImpl: mockRpc({ from: other }) });
  assert.equal(result.verified, false);
  assert.equal(result.reason, "PAYMENT_SENDER_MISMATCH");
});

test("rejects a Transfer event from a different token sender", async () => {
  const result = await verifyBep20IncomingReceipt({ ...base, fetchImpl: mockRpc({ logSender: other }) });
  assert.equal(result.verified, false);
  assert.equal(result.reason, "EXPECTED_CUSTOMER_TOKEN_TRANSFER_NOT_FOUND");
});

test("rejects a Transfer event sent to a different treasury", async () => {
  const result = await verifyBep20IncomingReceipt({ ...base, fetchImpl: mockRpc({ logRecipient: other }) });
  assert.equal(result.verified, false);
  assert.equal(result.reason, "EXPECTED_CUSTOMER_TOKEN_TRANSFER_NOT_FOUND");
});

test("rejects a token transfer with the wrong amount", async () => {
  const result = await verifyBep20IncomingReceipt({ ...base, fetchImpl: mockRpc({ value: amount - 1n }) });
  assert.equal(result.verified, false);
  assert.equal(result.reason, "PAYMENT_AMOUNT_MISMATCH");
});

test("rejects a failed transaction and a wrong chain", async () => {
  const failed = await verifyBep20IncomingReceipt({ ...base, fetchImpl: mockRpc({ status: "0x0" }) });
  assert.equal(failed.reason, "PAYMENT_TRANSACTION_FAILED");
  await assert.rejects(
    verifyBep20IncomingReceipt({ ...base, fetchImpl: mockRpc({ chainId: "0x61" }) }),
    /not BNB Smart Chain mainnet/
  );
});

test("does not confirm a payment while confirmations are pending", async () => {
  const result = await verifyBep20IncomingReceipt({ ...base, fetchImpl: mockRpc({ latest: "0x68" }) });
  assert.equal(result.verified, false);
  assert.equal(result.reason, "PAYMENT_CONFIRMATIONS_PENDING");
});

test("rejects a non-canonical receipt block", async () => {
  const result = await verifyBep20IncomingReceipt({
    ...base, fetchImpl: mockRpc({ canonicalBlockHash: "0x" + "c".repeat(64) })
  });
  assert.equal(result.verified, false);
  assert.equal(result.reason, "PAYMENT_BLOCK_REORGED_OR_NOT_CANONICAL");
});

test("requires HTTPS and never permits fewer than 12 confirmations", async () => {
  await assert.rejects(
    verifyBep20IncomingReceipt({ ...base, rpcUrl: "http://bsc-rpc.example" }),
    /must use HTTPS/
  );
  await assert.rejects(
    verifyBep20IncomingReceipt({ ...base, minConfirmations: 1 }),
    /minConfirmations must be an integer from 12 to 10000/
  );
});
