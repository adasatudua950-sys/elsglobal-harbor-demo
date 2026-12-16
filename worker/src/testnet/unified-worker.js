import gateway from "./me-order-gateway.js";
import payout from "./index.js";

const PAYOUT_ROUTES = new Set([
  "/internal/testnet/hmac-fingerprint",
  "/internal/testnet/hmac-probe",
  "/internal/testnet/mec-payout-intents",
  "/internal/testnet/execute-payout-intent",
  "/internal/testnet/payout-health"
]);

function gatewayEnvironment(env) {
  return {
    ...env,
    // This pinned URL is only a logical route identifier. TESTNET_PAYOUT_FETCH
    // intercepts it and dispatches directly to the in-process payout module.
    TESTNET_PAYOUT_INTENT_URL: "https://elsglobal-bsc-testnet-payout.ekaslhantue.workers.dev/internal/testnet/mec-payout-intents",
    TESTNET_PAYOUT_FETCH: (url, init) => {
      const request = new Request(url, init);
      if (new URL(url).pathname === "/internal/testnet/payout-health") {
        return payout.fetch(new Request("https://internal.testnet/health", { method: "GET" }), env);
      }
      return payout.fetch(request, env);
    }
  };
}

/**
 * Single deployed ME/BSC Testnet Worker.
 *
 * The ME gateway remains the public API and scheduled scanner. The BSC
 * payout module is invoked in-process for authenticated internal routes,
 * eliminating the second Worker deployment and service binding.
 *
 * Payout signing/broadcast remains disabled by configuration.
 */
export default {
  async fetch(request, env, ctx) {
    const pathname = new URL(request.url).pathname;
    if (pathname === "/internal/testnet/payout-health") {
      return payout.fetch(new Request(new URL("/health", request.url), { method: "GET" }), env, ctx);
    }
    if (pathname.startsWith("/admin/testnet/") || PAYOUT_ROUTES.has(pathname)) {
      return payout.fetch(request, env, ctx);
    }
    return gateway.fetch(request, gatewayEnvironment(env), ctx);
  },

  async scheduled(controller, env, ctx) {
    return gateway.scheduled(controller, gatewayEnvironment(env), ctx);
  }
};
