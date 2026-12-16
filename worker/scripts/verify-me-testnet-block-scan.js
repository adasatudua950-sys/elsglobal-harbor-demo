import { decodeMeBlockTransaction, hashMeBlockTransaction } from "../src/me-block-decoder.js";

const RPC = "https://beta-hub-26657.explorer-testnet.me";

async function getJson(url) {
  const response = await fetch(url, {
    method: "GET",
    headers: { accept: "application/json", "user-agent": "ElsGlobal-Testnet-Block-Scanner-Diagnostic/1.0" },
    redirect: "manual",
    signal: AbortSignal.timeout(15000)
  });
  if (!response.ok) throw new Error("HTTP " + response.status + " from " + new URL(url).pathname);
  return response.json();
}

async function main() {
  const status = await getJson(RPC + "/status");
  const chainId = status?.result?.node_info?.network;
  const latestText = String(status?.result?.sync_info?.latest_block_height || "");
  if (chainId !== "mechain_400-1") throw new Error("unexpected ME Testnet chain ID: " + chainId);
  if (!/^[1-9][0-9]*$/.test(latestText) || BigInt(latestText) < 3n) {
    throw new Error("latest ME Testnet height is invalid");
  }

  const latest = BigInt(latestText);
  const height = (latest - 2n).toString();
  const [blockData, resultsData] = await Promise.all([
    getJson(RPC + "/block?height=" + height),
    getJson(RPC + "/block_results?height=" + height)
  ]);
  const block = blockData?.result?.block;
  const header = block?.header;
  const txs = block?.data?.txs ?? [];
  const txResults = resultsData?.result?.txs_results ?? [];
  if (header?.chain_id !== chainId || String(header?.height) !== height) {
    throw new Error("ME Testnet block header mismatch");
  }
  if (!Array.isArray(txs) || !Array.isArray(txResults) || txs.length !== txResults.length ||
      String(resultsData?.result?.height) !== height) {
    throw new Error("ME Testnet block and block_results are not aligned");
  }

  let decodedSuccessfulMsgSends = 0;
  let sampleTxHash = null;
  for (let index = 0; index < txs.length; index += 1) {
    if (txResults[index]?.code !== 0 && txResults[index]?.code !== "0") continue;
    try {
      const decoded = decodeMeBlockTransaction(txs[index]);
      if (decoded.messages.length !== 1) continue;
      const message = decoded.messages[0];
      if (message.toAddress && Array.isArray(message.amount) &&
          message.amount.length === 1 && message.amount[0]?.denom === "umec" &&
          /^[1-9][0-9]*$/.test(String(message.amount[0]?.amount || ""))) {
        decodedSuccessfulMsgSends += 1;
        if (!sampleTxHash) sampleTxHash = await hashMeBlockTransaction(decoded.txBytes);
      }
    } catch {
      // Unrelated transaction formats are not candidates for this diagnostic.
    }
  }

  console.log(JSON.stringify({
    mode: "read-only",
    chainId,
    latestHeight: latestText,
    confirmedBlockHeight: height,
    blockHeaderValid: true,
    blockResultsAligned: true,
    transactionCount: txs.length,
    decodedSuccessfulMsgSends,
    sampleTxHash,
    transactionsBroadcast: 0,
    ordersOrPayoutsChanged: false
  }, null, 2));
}

main().catch(error => {
  console.error("ME Testnet block scanner diagnostic failed:", error?.message || String(error));
  process.exitCode = 1;
});
