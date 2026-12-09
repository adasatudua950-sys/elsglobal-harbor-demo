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
  if (data.length >= 128) {
    const offset = Number(BigInt("0x" + data.slice(0, 64))) * 2;
    const length = Number(BigInt("0x" + data.slice(offset, offset + 64))) * 2;
    const start = offset + 64;
    if (Number.isSafeInteger(length) && start + length <= data.length) {
      const bytes = data.slice(start, start + length).match(/.{2}/g) || [];
      return new TextDecoder().decode(new Uint8Array(bytes.map((b) => parseInt(b, 16))));
    }
  }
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
 * Read-only inspection of the pinned BEP-20 payout token in the fixed treasury.
 * It does not transfer tokens or authorize payouts. Symbol and decimals are
 * consistency checks only; the exact contract address remains the identity pin.
 */
export async function inspectBep20TreasuryToken({
  rpcUrl,
  tokenAddress,
  treasuryAddress,
  expectedSymbol = "USDT",
  expectedDecimals = 18,
  fetchImpl = fetch
}) {
  let parsed;
  try { parsed = new URL(rpcUrl); } catch { throw new Error("BSC_RPC_URL must be a valid HTTPS URL"); }
  assert(parsed.protocol === "https:", "BSC_RPC_URL must be HTTPS");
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
  assert(symbol === expectedSymbol, `Unexpected token symbol: expected ${expectedSymbol}, received ${symbol}`);
  assert(Number.isInteger(decimals) && decimals === expectedDecimals,
    `Unexpected token decimals: expected ${expectedDecimals}, received ${decimals}`);

  return {
    chainId: 56,
    tokenAddress,
    treasuryAddress,
    symbol,
    decimals,
    balanceBaseUnits,
    note: "Read-only checks passed for the pinned contract address, chain, symbol, decimals, and treasury balance. This does not prove issuer redemption or authorize a payout."
  };
}
