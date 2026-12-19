import test from "node:test";
import assert from "node:assert/strict";
import { inspectBep20TreasuryToken } from "../src/bsc-token-inspector.js";

const token = "0x1111111111111111111111111111111111111111";
const treasury = "0x29A6463B7B5c2865568714Efa0aB394CcE49C3F4";
const word = (n) => BigInt(n).toString(16).padStart(64, "0");
const dynamicString = (s) => {
  const bytes = Buffer.from(s, "utf8").toString("hex");
  return "0x" + word(32) + word(bytes.length / 2) + bytes.padEnd(Math.ceil(bytes.length / 64) * 64, "0");
};

function mockRpc({ chainId = "0x38", code = "0x6000", symbol = dynamicString("USDT"), decimals = "0x" + word(18), balance = "0x" + word(123450000000000000000n) } = {}) {
  return async (_url, options) => {
    const body = JSON.parse(options.body);
    let result;
    if (body.method === "eth_chainId") result = chainId;
    else if (body.method === "eth_getCode") result = code;
    else if (body.method === "eth_call" && body.params[0].data === "0x95d89b41") result = symbol;
    else if (body.method === "eth_call" && body.params[0].data === "0x313ce567") result = decimals;
    else if (body.method === "eth_call" && body.params[0].data.startsWith("0x70a08231")) result = balance;
    else throw new Error("Unexpected RPC call " + body.method);
    return { ok: true, status: 200, json: async () => ({ jsonrpc: "2.0", id: 1, result }) };
  };
}

const base = {
  rpcUrl: "https://bsc-rpc.example",
  tokenAddress: token,
  treasuryAddress: treasury,
  fetchImpl: mockRpc()
};

test("reads BEP-20 symbol, decimals and treasury balance on BSC mainnet", async () => {
  const result = await inspectBep20TreasuryToken(base);
  assert.equal(result.chainId, 56);
  assert.equal(result.symbol, "USDT");
  assert.equal(result.decimals, 18);
  assert.equal(result.balanceBaseUnits, "123450000000000000000");
});

test("rejects an RPC endpoint on another chain", async () => {
  await assert.rejects(
    inspectBep20TreasuryToken({ ...base, fetchImpl: mockRpc({ chainId: "0x61" }) }),
    /not BNB Smart Chain mainnet/
  );
});

test("rejects a contract without deployed bytecode", async () => {
  await assert.rejects(
    inspectBep20TreasuryToken({ ...base, fetchImpl: mockRpc({ code: "0x" }) }),
    /no deployed bytecode/
  );
});

test("rejects unexpected token symbol", async () => {
  await assert.rejects(
    inspectBep20TreasuryToken({ ...base, fetchImpl: mockRpc({ symbol: dynamicString("BUSD") }) }),
    /Unexpected token symbol/
  );
});

test("rejects unexpected token decimals", async () => {
  await assert.rejects(
    inspectBep20TreasuryToken({ ...base, fetchImpl: mockRpc({ decimals: "0x" + word(6) }) }),
    /Unexpected token decimals/
  );
});

test("requires HTTPS RPC", async () => {
  await assert.rejects(
    inspectBep20TreasuryToken({ ...base, rpcUrl: "http://bsc-rpc.example" }),
    /must be HTTPS/
  );
});
