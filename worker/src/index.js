const TREASURY_BSC_ADDRESS = "0x29A6463B7B5c2865568714Efa0aB394CcE49c3F4";
const BSC_CHAIN_ID = 56;
// Candidate confirmed against the official Meta Earth Bridge UI and BscScan.
// Runtime bytecode, symbol, decimals, and treasury balance checks are still required.
const BSC_USDT_CONTRACT_CANDIDATE = "0x55d398326f99059fF775485246999027B3197955";

const json = (body, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
      "access-control-allow-origin": "*",
      "access-control-allow-methods": "GET, POST, OPTIONS",
      "access-control-allow-headers": "content-type, authorization, x-request-id"
    }
  });

export default {
  async fetch(request) {
    const url = new URL(request.url);

    if (request.method === "OPTIONS") {
      return new Response(null, {
        status: 204,
        headers: {
          "access-control-allow-origin": "*",
          "access-control-allow-methods": "GET, POST, OPTIONS",
          "access-control-allow-headers": "content-type, authorization, x-request-id",
          "access-control-max-age": "86400"
        }
      });
    }

    if (request.method === "GET" && url.pathname === "/health") {
      return json({
        service: "ElsGlobal MEC-USDT",
        state: "treasury_configured_execution_disabled",
        payout_network: "BEP-20 (BNB Smart Chain)",
        payout_chain_id: BSC_CHAIN_ID,
        payout_token_contract_candidate: BSC_USDT_CONTRACT_CANDIDATE,
        treasury_address: TREASURY_BSC_ADDRESS,
        live_verification: false,
        payout_enabled: false,
        note: "Treasury address is configured as the permanent USDT payout wallet. Signing, order verification, and payouts remain disabled until the secure signer and transaction pipeline are installed and tested."
      });
    }

    if (request.method === "POST" && url.pathname === "/v1/orders") {
      return json({
        error: "execution_not_configured",
        message: "No order or token transfer was processed. MEC verification, durable idempotent order storage, and secure BSC signing are not yet enabled."
      }, 503);
    }

    return json({ error: "not_found" }, 404);
  }
};
