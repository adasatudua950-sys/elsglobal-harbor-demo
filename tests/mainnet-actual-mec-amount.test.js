import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const appSource = readFileSync(path.join(here, "..", "app.js"), "utf8");
const start = appSource.indexOf("function parseNormalizedMecUnit(");
const end = appSource.indexOf("async function querySingleTxUnified(", start);
assert.notEqual(start, -1, "MEC amount parser must exist");
assert.notEqual(end, -1, "transaction lookup must follow the parser");

const sandbox = {};
vm.runInNewContext(
  appSource.slice(start, end) + "\nglobalThis.parseTransferFromTxPayload = parseTransferFromTxPayload;",
  sandbox
);

const merchant = "me1nrnq23purh95la5yfs9ghm5d9yxc0u5qzul4hc";
const sender = "me1r5xc5mg2n48grx3vjewk6958lvn2u7rhp4aa6j";
const payload = {
  tx: {
    body: {
      messages: [{
        "@type": "/cosmos.bank.v1beta1.MsgSend",
        from_address: sender,
        to_address: merchant,
        amount: [{ denom: "umec", amount: "16700000" }]
      }]
    }
  },
  tx_response: {
    code: 0,
    events: [
      { type: "coin_received", attributes: [
        { key: "receiver", value: merchant },
        { key: "amount", value: "16700000umec" }
      ]},
      { type: "transfer", attributes: [
        { key: "recipient", value: merchant },
        { key: "sender", value: sender },
        { key: "amount", value: "16700000umec" }
      ]},
      { type: "coin_received", attributes: [
        { key: "receiver", value: "me15fujdfshk8uyf9dp4m26lt94w8mef3jhu0w5hn" },
        { key: "amount", value: "1025umec" }
      ]}
    ]
  }
};

test("parses the exact Mainnet transfer amount received by the merchant", () => {
  const parsed = sandbox.parseTransferFromTxPayload(payload.tx, payload.tx_response, [merchant]);
  assert.equal(parsed.sender, sender);
  assert.equal(parsed.recipient, merchant);
  assert.equal(parsed.amountMec, "0.167");
});

test("does not mistake network fee distribution for merchant receipt", () => {
  const feeOnly = {
    body: { messages: [] }
  };
  const response = {
    events: [
      { type: "coin_received", attributes: [
        { key: "receiver", value: "me15fujdfshk8uyf9dp4m26lt94w8mef3jhu0w5hn" },
        { key: "amount", value: "1025umec" }
      ]},
      { type: "transfer", attributes: [
        { key: "recipient", value: "me15fujdfshk8uyf9dp4m26lt94w8mef3jhu0w5hn" },
        { key: "amount", value: "1025umec" }
      ]}
    ]
  };
  const parsed = sandbox.parseTransferFromTxPayload(feeOnly, response, [merchant]);
  assert.equal(parsed, null);
});

test("uses the Meta Earth umec precision of 100 million per MEC", () => {
  assert.equal(sandbox.parseNormalizedMecUnit("100000000umec"), "1");
  assert.equal(sandbox.parseNormalizedMecUnit("16700000umec"), "0.167");
});
