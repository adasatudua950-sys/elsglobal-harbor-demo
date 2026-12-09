const ADDRESS = /^0x[a-fA-F0-9]{40}$/;
const SELECTOR = {
  symbol: "0x95d89b41",
  decimals: "0x313ce567",
  balanceOf: "0x70a08231"
};

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

function decodeUint(hex) {
  assert(/^0x[0-9a-fA-F]{64,}$/.test(hex), "Malformed ABI uint response");
  return BigInt("0x" + hex.slice(-64));
}

function decodeSymbol(hex) {
  assert(typeof hex === "string" && /^0x[0-9a-fA-F]+$/.test(hex), "Malformed token symbol response");
  const data = hex.slice(2);
  // Standard ABI dynamic string: offset word, length word, UTF-8 bytes.
  if (data.length >= 128) {
    const offset = Number(BigInt("0x" + data.slice(0, 64))) * 2;
    const length = Number(BigInt("0x" + data.slice(offset, offset + 64))) * 2;
    const start = offset + 64;
    if (Number.isSafeInteger(length) && start + length <= data.length) {
      const bytes = data.slice(start, start + length).match(/.{2}/g) || [];
      return new TextDecoder().decode(new Uint8Array(bytes.map((b) => parseInt(b, 16))));
    }
  }
  // Some legacy BEP-20 contracts return bytes32 for symbol().
  return new TextDecoder().decode(
    new Uint8Array((data.slice(0, 64).match(/.{2}/g) || []).map((b) => parseInt(b, 16)))
  ).replace(/\0+$/, "");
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
 * Read-only inspection of a candidate BEP-20 token in the fixed treasury.
 * This does not transfer tokens or authorize payouts.
 */
export async function inspectBep20TreasuryToken({
  rpcUrl,
  tokenAddress,
  treasuryAddress,
  fetchImpl = fetch
}) {
  assert(typeof rpcUrl === "string" && new URL(rpcUrl).protocol === "https:", "BSC_RPC_URL must be HTTPS");
  assert(ADDRESS.test(tokenAddress || ""), "Invalid BEP-20 token contract address");
  assert(ADDRESS.test(treasuryAddress || ""), "Invalid BSC treasury address");

  const chainId = await rpc(fetchImpl, rpcUrl, "eth_chainId", []);
  assert(BigInt(chainId) === 56n, "BSC RPC endpoint is not BNB Smart Chain mainnet (chainId 56)");

  const code = await rpc(fetchImpl, rpcUrl, "eth_getCode", [tokenAddress, "latest"]);
  assert(typeof code === "string" && code !== "0x" && code.length > 2, "Token contract has no deployed bytecode");

  const [symbolRaw, decimalsRaw, balanceRaw] = await Promise.all([
    rpc(fetchImpl, rpcUrl, "eth_call", [{ to: tokenAddress, data: SELECTOR.symbol }, "latest"]),
    rpc(fetchImpl, rpcUrl, "eth_call", [{ to: tokenAddress, data: SELECTOR.decimals }, "latest"]),
    rpc(fetchImpl, rpcUrl, "eth_call", [{
      to: tokenAddress,
      data: SELECTOR.balanceOf + treasuryAddress.slice(2).toLowerCase().padStart(64, "0")
    }, "latest"])
  ]);

  const symbol = decodeSymbol(symbolRaw);
  const decimals = Number(decodeUint(decimalsRaw));
  const balanceBaseUnits = decodeUint(balanceRaw).toString();
  assert(Number.isInteger(decimals) && decimals >= 0 && decimals <= 36, "Token decimals are outside supported bounds");

  return {
    chainId: 56,
    tokenAddress,
    treasuryAddress,
    symbol,
    decimals,
    balanceBaseUnits,
    note: "Read-only token metadata and treasury balance; contract identity must still be pinned to an independently trusted source."
  };
}
