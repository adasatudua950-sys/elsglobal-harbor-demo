import { Contract, JsonRpcProvider, getAddress } from "ethers";
import { readFile } from "node:fs/promises";

const config = await readFile(new URL("../wrangler.testnet.toml", import.meta.url), "utf8");
function value(name) {
  const match = config.match(new RegExp("^" + name + ' = "([^"]+)"$', "m"));
  if (!match) throw new Error("Missing config value: " + name);
  return match[1];
}
const rpcUrl = value("TESTNET_RPC_URL");
const expectedChainId = BigInt(value("TESTNET_CHAIN_ID"));
const tokenAddress = getAddress(value("TESTNET_TOKEN_ADDRESS"));
const expectedSymbol = value("TESTNET_TOKEN_SYMBOL");
const expectedDecimals = Number(value("TESTNET_TOKEN_DECIMALS"));
const provider = new JsonRpcProvider(rpcUrl);
try {
  const network = await provider.getNetwork();
  if (network.chainId !== expectedChainId || network.chainId !== 97n) {
    throw new Error("RPC chain ID mismatch: " + network.chainId);
  }
  const code = await provider.getCode(tokenAddress);
  if (!code || code === "0x") throw new Error("Configured token has no contract bytecode");
  const token = new Contract(tokenAddress, [
    "function symbol() view returns (string)",
    "function decimals() view returns (uint8)"
  ], provider);
  const [symbol, decimals] = await Promise.all([token.symbol(), token.decimals()]);
  if (symbol !== expectedSymbol) throw new Error("Token symbol mismatch: " + symbol);
  if (Number(decimals) !== expectedDecimals) throw new Error("Token decimals mismatch: " + decimals);
  const block = await provider.getBlockNumber();
  console.log(JSON.stringify({
    result: "PASS",
    chainId: Number(network.chainId),
    tokenAddress,
    tokenSymbol: symbol,
    tokenDecimals: Number(decimals),
    latestBlock: block,
    contractBytecodeBytes: (code.length - 2) / 2
  }, null, 2));
} finally {
  provider.destroy();
}
