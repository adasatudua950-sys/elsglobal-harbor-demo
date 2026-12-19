const ME_BLOCK_TIMEOUT_MS = 10_000;
const HEIGHT = /^[1-9][0-9]*$/;

function validateRestUrl(restUrl, allowedRestHost) {
  let url;
  try { url = new URL(restUrl); } catch { throw new TypeError("ME_MAINNET_REST_URL_INVALID"); }
  if (url.protocol !== "https:" || typeof allowedRestHost !== "string" ||
      !/^[a-z0-9.-]+$/i.test(allowedRestHost) || url.hostname.toLowerCase() !== allowedRestHost.toLowerCase() ||
      url.username || url.password || url.port || url.search || url.hash) {
    throw new TypeError("ME_MAINNET_REST_URL_NOT_APPROVED");
  }
  return url.toString().replace(/\/+$/, "");
}

async function requestBlock(baseUrl, path, fetchImpl) {
  const response = await fetchImpl(`${baseUrl}${path}`, {
    headers: { accept: "application/json" },
    redirect: "manual",
    signal: AbortSignal.timeout(ME_BLOCK_TIMEOUT_MS)
  });
  if (!response.ok) throw new Error(`ME_BLOCK_HTTP_${response.status}`);
  let payload;
  try { payload = await response.json(); } catch { throw new Error("ME_BLOCK_RESPONSE_INVALID_JSON"); }
  const block = payload?.block;
  const header = block?.header;
  if (!header || typeof header !== "object" || !block.data || typeof block.data !== "object") {
    throw new Error("ME_BLOCK_RESPONSE_MALFORMED");
  }
  if (header.chain_id !== "me-chain") throw new Error("ME_BLOCK_CHAIN_ID_MISMATCH");
  if (!HEIGHT.test(String(header.height ?? ""))) throw new Error("ME_BLOCK_HEIGHT_INVALID");
  if (block.data.txs != null && !Array.isArray(block.data.txs)) {
    throw new Error("ME_BLOCK_TRANSACTIONS_MALFORMED");
  }
  return payload;
}

/** Fetch the latest canonical ME Hub Mainnet block using the supported Cosmos REST route. */
export async function fetchLatestMeHubBlock({ restUrl, allowedRestHost, fetchImpl = fetch }) {
  const baseUrl = validateRestUrl(restUrl, allowedRestHost);
  return requestBlock(baseUrl, "/cosmos/base/tendermint/v1beta1/blocks/latest", fetchImpl);
}

/** Fetch one exact block height; reject an endpoint response for a different height. */
export async function fetchMeHubBlock({ restUrl, allowedRestHost, height, fetchImpl = fetch }) {
  const requestedHeight = String(height ?? "");
  if (!HEIGHT.test(requestedHeight)) throw new TypeError("ME_BLOCK_REQUEST_HEIGHT_INVALID");
  const baseUrl = validateRestUrl(restUrl, allowedRestHost);
  const payload = await requestBlock(
    baseUrl,
    `/cosmos/base/tendermint/v1beta1/blocks/${encodeURIComponent(requestedHeight)}`,
    fetchImpl
  );
  if (String(payload.block.header.height) !== requestedHeight) {
    throw new Error("ME_BLOCK_HEIGHT_MISMATCH");
  }
  return payload;
}
