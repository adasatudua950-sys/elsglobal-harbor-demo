import test from "node:test";
import assert from "node:assert/strict";
import { Interface } from "ethers";
import { classifyTransferLog } from "../src/testnet/index.js";

const abi = new Interface([
  "event Transfer(address indexed from, address indexed to, uint256 value)"
]);
const tokenAddress = "0x1111111111111111111111111111111111111111";
const signerAddress = "0x2222222222222222222222222222222222222222";
const recipient = "0x3333333333333333333333333333333333333333";
const txHash = "0x" + "a".repeat(64);
const blockHash = "0x" + "b".repeat(64);
const expected = {
  tokenAddress, signerAddress, recipient, amountBaseUnits: "2500000000000000000",
  txHash, blockHash, blockNumber: 12345
};

function makeLog(overrides = {}) {
  const encoded = abi.encodeEventLog(abi.getEvent("Transfer"), [
    signerAddress, recipient, BigInt(expected.amountBaseUnits)
  ]);
  return {
    address: tokenAddress,
    topics: encoded.topics,
    data: encoded.data,
    transactionHash: txHash,
    blockHash,
    blockNumber: 12345,
    removed: false,
    ...overrides
  };
}

test("Transfer log classifier accepts only an exact event bound to the expected transaction and block", () => {
  assert.equal(classifyTransferLog(makeLog(), expected), "matched");
});

test("Transfer log classifier treats absent transaction and block metadata as unavailable", () => {
  for (const field of ["transactionHash", "blockHash", "blockNumber"]) {
    const log = makeLog();
    delete log[field];
    assert.equal(classifyTransferLog(log, expected), "metadata_unavailable", field);
  }
});

test("Transfer log classifier accepts receipt logs when subscription-only removed flag is absent", () => {
  const log = makeLog();
  delete log.removed;
  assert.equal(classifyTransferLog(log, expected), "matched");
  assert.equal(classifyTransferLog(makeLog({ removed: true }), expected), "metadata_mismatch");
});

test("Transfer log classifier does not accept malformed hashes or negative block heights as proof", () => {
  assert.equal(classifyTransferLog(makeLog({ transactionHash: "0x1234" }), expected), "metadata_unavailable");
  assert.equal(classifyTransferLog(makeLog({ blockHash: "0x5678" }), expected), "metadata_unavailable");
  assert.equal(classifyTransferLog(makeLog({ blockNumber: -1 }), expected), "metadata_unavailable");
  assert.equal(classifyTransferLog(makeLog({ blockNumber: Number.MAX_SAFE_INTEGER + 1 }), expected), "metadata_unavailable");
});

test("Transfer log classifier flags contradictory transaction or block metadata", () => {
  assert.equal(classifyTransferLog(makeLog({ transactionHash: "0x" + "c".repeat(64) }), expected), "metadata_mismatch");
  assert.equal(classifyTransferLog(makeLog({ blockHash: "0x" + "d".repeat(64) }), expected), "metadata_mismatch");
  assert.equal(classifyTransferLog(makeLog({ blockNumber: 12346 }), expected), "metadata_mismatch");
  assert.equal(classifyTransferLog(makeLog({ removed: true }), expected), "metadata_mismatch");
});

test("Transfer log classifier ignores unrelated, malformed, wrong-recipient, and wrong-amount logs", () => {
  assert.equal(classifyTransferLog(makeLog({ address: "0x4444444444444444444444444444444444444444" }), expected), "unrelated");
  const wrongRecipient = abi.encodeEventLog(abi.getEvent("Transfer"), [
    signerAddress, "0x5555555555555555555555555555555555555555", BigInt(expected.amountBaseUnits)
  ]);
  assert.equal(classifyTransferLog(makeLog({ topics: wrongRecipient.topics, data: wrongRecipient.data }), expected), "unrelated");
  const wrongSigner = abi.encodeEventLog(abi.getEvent("Transfer"), [
    "0x6666666666666666666666666666666666666666", recipient, BigInt(expected.amountBaseUnits)
  ]);
  assert.equal(classifyTransferLog(makeLog({ topics: wrongSigner.topics, data: wrongSigner.data }), expected), "unrelated");
  const wrongAmount = abi.encodeEventLog(abi.getEvent("Transfer"), [
    signerAddress, recipient, BigInt(expected.amountBaseUnits) + 1n
  ]);
  assert.equal(classifyTransferLog(makeLog({ topics: wrongAmount.topics, data: wrongAmount.data }), expected), "unrelated");
  assert.equal(classifyTransferLog({ address: tokenAddress, topics: ["0x1234"], data: "0x" }, expected), "unrelated");
});
