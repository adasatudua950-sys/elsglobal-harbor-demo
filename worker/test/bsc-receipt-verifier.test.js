import test from "node:test";
import assert from "node:assert/strict";
import { verifyBep20PayoutReceipt } from "../src/bsc-receipt-verifier.js";

const hash = "0x" + "a".repeat(64);
const token = "0x1111111111111111111111111111111111111111";
const treasury = "0x29A6463B7B5c2865568714Efa0aB394CcE49c3F4";
const recipient = "0x2222222222222222222222222222222222222222";
const otherSender = "0x3333333333333333333333333333333333333333";
const transferTopic = "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef";
const topicAddress = (address) => "0x" + address.slice(2).toLowerCase().padStart(64, "0");
const amount = 10070000n;

function mockRpc({ status = "0x1", latest = "0x70", from = treasury, to = token, logSender = treasury, value = amount, txHash = hash, receiptBlockHash = "0x" + "b".repeat(64), transactionBlockHash = "0x" + "b".repeat(64), canonicalBlockHash = receiptBlockHash, receiptBlockNumber = "0x64", canonicalBlockNumber = receiptBlockNumber, transactionBlockNumber = "0x64" } = {}) {
  const receipt = {
    transactionHash: txHash,
    status,
    blockNumber: receiptBlockNumber,
    blockHash: receiptBlockHash,
    logs: [{
      address: token,
      topics: [transferTopic, topicAddress(logSender), topicAddress(recipient)],
      data: "0x" + BigInt(value).toString(16).padStart(64, "0")
    }]
  };
  const transaction = { hash: txHash, from, to, blockNumber: transactionBlockNumber, blockHash: transactionBlockHash };
  return async (_url, options) => {
    const body = JSON.parse(options.body);
    let result;
    if (body.method === "eth_chainId") result = "0x38";
    else if (body.method === "eth_getTransactionReceipt") result = receipt;
    else if (body.method === "eth_getTransactionByHash") result = transaction;
    else if (body.method === "eth_blockNumber") result = latest;
    else if (body.method === "eth_getBlockByNumber") result = { number: canonicalBlockNumber, hash: canonicalBlockHash };
    else throw new Error("Unexpected RPC method " + body.method);
    return { ok: true, json: async () => ({ jsonrpc: "2.0", id: 1, result }) };
  };
}

const base = {
  rpcUrl: "https://bsc-rpc.example",
  txHash: hash,
  tokenAddress: token,
  treasuryAddress: treasury,
  expectedRecipient: recipient,
  expectedAmountBaseUnits: amount.toString(),
  fetchImpl: mockRpc()
};

test("confirms matching successful treasury-to-recipient BEP-20 transfer after required confirmations", async () => {
  const result = await verifyBep20PayoutReceipt(base);
  assert.equal(result.verified, true);
  assert.equal(result.reason, "PAYOUT_CONFIRMED");
  assert.equal(result.amountBaseUnits, amount.toString());
  assert.equal(result.confirmations, "13");
  assert.equal(result.sender.toLowerCase(), treasury.toLowerCase());
});

test("rejects a token Transfer log whose sender is not the treasury", async () => {
  const result = await verifyBep20PayoutReceipt({
    ...base,
    fetchImpl: mockRpc({ logSender: otherSender })
  });
  assert.equal(result.verified, false);
  assert.equal(result.reason, "EXPECTED_TREASURY_TOKEN_TRANSFER_NOT_FOUND");
});

test("does not confirm a payout while confirmations are pending", async () => {
  const result = await verifyBep20PayoutReceipt({
    ...base,
    fetchImpl: mockRpc({ latest: "0x68" })
  });
  assert.equal(result.verified, false);
  assert.equal(result.reason, "PAYOUT_CONFIRMATIONS_PENDING");
});

test("rejects a failed BSC transaction", async () => {
  const result = await verifyBep20PayoutReceipt({
    ...base,
    fetchImpl: mockRpc({ status: "0x0" })
  });
  assert.equal(result.verified, false);
  assert.equal(result.reason, "PAYOUT_TRANSACTION_FAILED");
});

test("rejects a transaction sent from an address other than the treasury", async () => {
  const result = await verifyBep20PayoutReceipt({
    ...base,
    fetchImpl: mockRpc({ from: recipient })
  });
  assert.equal(result.verified, false);
  assert.equal(result.reason, "PAYOUT_SENDER_MISMATCH");
});

test("rejects a token transfer with the wrong amount", async () => {
  const result = await verifyBep20PayoutReceipt({
    ...base,
    fetchImpl: mockRpc({ value: amount - 1n })
  });
  assert.equal(result.verified, false);
  assert.equal(result.reason, "PAYOUT_AMOUNT_MISMATCH");
});

test("requires HTTPS for BSC receipt verification", async () => {
  await assert.rejects(
    verifyBep20PayoutReceipt({ ...base, rpcUrl: "http://bsc-rpc.example" }),
    /must use HTTPS/
  );
});

test("does not allow a caller to lower the confirmation floor below 12", async () => {
  await assert.rejects(
    verifyBep20PayoutReceipt({ ...base, minConfirmations: 1 }),
    /minConfirmations must be an integer from 12 to 10000/
  );
});

test("rejects receipt and transaction block hash mismatch", async () => {
  const result = await verifyBep20PayoutReceipt({
    ...base,
    fetchImpl: mockRpc({ transactionBlockHash: "0x" + "c".repeat(64) })
  });
  assert.equal(result.verified, false);
  assert.equal(result.reason, "PAYOUT_BLOCK_REFERENCE_MISMATCH");
});

test("rejects receipt and transaction block number mismatch", async () => {
  const result = await verifyBep20PayoutReceipt({
    ...base,
    fetchImpl: mockRpc({ transactionBlockNumber: "0x65" })
  });
  assert.equal(result.verified, false);
  assert.equal(result.reason, "PAYOUT_BLOCK_REFERENCE_MISMATCH");
});

test("rejects a receipt whose block is no longer canonical after confirmations", async () => {
  const result = await verifyBep20PayoutReceipt({
    ...base,
    fetchImpl: mockRpc({ canonicalBlockHash: "0x" + "c".repeat(64) })
  });
  assert.equal(result.verified, false);
  assert.equal(result.reason, "PAYOUT_BLOCK_REORGED_OR_NOT_CANONICAL");
});

test("rejects malformed canonical block references without throwing", async () => {
  const result = await verifyBep20PayoutReceipt({
    ...base,
    fetchImpl: mockRpc({ canonicalBlockNumber: "not-a-block-number" })
  });
  assert.equal(result.verified, false);
  assert.equal(result.reason, "PAYOUT_BLOCK_REORGED_OR_NOT_CANONICAL");
});
