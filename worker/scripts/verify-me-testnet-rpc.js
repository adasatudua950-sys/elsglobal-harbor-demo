import { isValidMeBech32Address } from "../src/me-address.js";
import { verifyMeTestnetBankSend, ME_TESTNET_CHAIN_ID, ME_TESTNET_DENOM,
  ME_TESTNET_REST_URL, ME_TESTNET_RPC_URL } from "../src/testnet/me-testnet-verifier.js";

async function getJson(url) {
  const response = await fetch(url, {
    method: "GET",
    headers: { accept: "application/json" },
    signal: AbortSignal.timeout(12000)
  });
  if (!response.ok) throw new Error(`HTTP ${response.status} from ${new URL(url).host}`);
  return response.json();
}

async function verifyOneRecentBankSend(latestHeight) {
  const query = new URLSearchParams({
    "events": "message.action='/cosmos.bank.v1beta1.MsgSend'",
    "pagination.limit": "10",
    "order_by": "ORDER_BY_DESC"
  });
  const search = await getJson(ME_TESTNET_REST_URL + "/cosmos/tx/v1beta1/txs?" + query.toString());
  const candidates = Array.isArray(search.tx_responses) ? search.tx_responses : [];
  for (const candidate of candidates) {
    if (Number(candidate?.code) !== 0 || !/^[A-Fa-f0-9]{64}$/.test(String(candidate?.txhash || ""))) continue;
    const detail = await getJson(
      ME_TESTNET_REST_URL + "/cosmos/tx/v1beta1/txs/" + encodeURIComponent(candidate.txhash)
    );
    const messages = detail?.tx?.body?.messages;
    if (!Array.isArray(messages) || messages.length !== 1) continue;
    const message = messages[0];
    if (message?.["@type"] !== "/cosmos.bank.v1beta1.MsgSend" ||
        !isValidMeBech32Address(message.from_address) ||
        !isValidMeBech32Address(message.to_address) ||
        !Array.isArray(message.amount) || message.amount.length !== 1 ||
        message.amount[0]?.denom !== ME_TESTNET_DENOM ||
        !/^[1-9][0-9]*$/.test(String(message.amount[0]?.amount || ""))) continue;
    const evidence = await verifyMeTestnetBankSend({
      txHash: candidate.txhash,
      expectedSender: message.from_address,
      expectedRecipient: message.to_address,
      expectedAmountBaseUnits: String(message.amount[0].amount)
    });
    if (BigInt(latestHeight) < BigInt(evidence.height) + 2n) continue;
    return {
      verified: true,
      confirmations: evidence.confirmations,
      transactionFormat: "cosmos.bank.v1beta1.MsgSend",
      denom: evidence.denom
    };
  }
  return { verified: false, reason: "no_recent_indexed_umec_bank_send_found" };
}

async function main() {
  const [status, nodeInfo] = await Promise.all([
    getJson(ME_TESTNET_RPC_URL + "/status"),
    getJson(ME_TESTNET_REST_URL + "/cosmos/base/tendermint/v1beta1/node_info")
  ]);

  const rpcChainId = status?.result?.node_info?.network;
  const restChainId = nodeInfo?.default_node_info?.network;
  const latestHeight = status?.result?.sync_info?.latest_block_height;

  if (rpcChainId !== ME_TESTNET_CHAIN_ID) throw new Error(`Unexpected ME Testnet RPC chain ID: ${rpcChainId}`);
  if (restChainId !== ME_TESTNET_CHAIN_ID) throw new Error(`Unexpected ME Testnet REST chain ID: ${restChainId}`);
  if (!/^[1-9][0-9]*$/.test(String(latestHeight || ""))) {
    throw new Error("ME Testnet latest block height is missing or invalid");
  }

  const transactionCheck = await verifyOneRecentBankSend(String(latestHeight));
  console.log(JSON.stringify({
    ok: true,
    mode: "read-only",
    chainId: ME_TESTNET_CHAIN_ID,
    latestBlockHeight: String(latestHeight),
    transactionFormatVerified: transactionCheck.verified,
    transactionCheck,
    transactionsBroadcast: 0
  }, null, 2));
  if (!transactionCheck.verified) process.exitCode = 2;
}

main().catch((error) => {
  console.error("ME Testnet read-only check failed:", error?.message || String(error));
  process.exitCode = 1;
});
