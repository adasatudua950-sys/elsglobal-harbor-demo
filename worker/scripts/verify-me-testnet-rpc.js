const CHAIN_ID = "mechain_400-1";
const RPC = "https://beta-hub-26657.explorer-testnet.me";
const REST = "https://beta-hub-1317.explorer-testnet.me";

async function getJson(url) {
  const response = await fetch(url, {
    method: "GET",
    headers: { accept: "application/json" },
    signal: AbortSignal.timeout(12000)
  });
  if (!response.ok) throw new Error(`HTTP ${response.status} from ${new URL(url).host}`);
  return response.json();
}

async function main() {
  const [status, nodeInfo] = await Promise.all([
    getJson(RPC + "/status"),
    getJson(REST + "/cosmos/base/tendermint/v1beta1/node_info")
  ]);

  const rpcChainId = status?.result?.node_info?.network;
  const restChainId = nodeInfo?.default_node_info?.network;
  const latestHeight = status?.result?.sync_info?.latest_block_height;

  if (rpcChainId !== CHAIN_ID) throw new Error(`Unexpected ME Testnet RPC chain ID: ${rpcChainId}`);
  if (restChainId !== CHAIN_ID) throw new Error(`Unexpected ME Testnet REST chain ID: ${restChainId}`);
  if (!/^[1-9][0-9]*$/.test(String(latestHeight || ""))) {
    throw new Error("ME Testnet latest block height is missing or invalid");
  }

  console.log(JSON.stringify({
    ok: true,
    mode: "read-only",
    chainId: CHAIN_ID,
    rpc: RPC,
    rest: REST,
    latestBlockHeight: String(latestHeight),
    transactionsQueried: 0,
    transactionsBroadcast: 0
  }, null, 2));
}

main().catch((error) => {
  console.error("ME Testnet read-only check failed:", error?.message || String(error));
  process.exitCode = 1;
});
