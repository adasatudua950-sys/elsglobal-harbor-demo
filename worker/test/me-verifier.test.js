import test from "node:test";
import assert from "node:assert/strict";
import { verifyMeHubTransfer } from "../src/me-verifier.js";

const hash = "A".repeat(64);
const txPayload = (overrides = {}) => ({
  tx: {
    body: {
      messages: [{
        "@type": "/cosmos.bank.v1beta1.MsgSend",
        from_address: "me1pncwwke2r0lzavqknj7l85duv2kvxwj4e0dyjt",
        to_address: "me1nrnq23purh95la5yfs9ghm5d9yxc0u5qzul4hc",
        amount: [{ denom: "umec", amount: "1040000" }]
      }]
    }
  },
  tx_response: { code: 0, txhash: hash, height: "1234", ...overrides }
});

function mockFetch(payload, status = 200, network = "me-chain") {
  return async (url) => {
    if (url.endsWith("/cosmos/base/tendermint/v1beta1/node_info")) {
      return {
        ok: true,
        status: 200,
        json: async () => ({ default_node_info: { network } })
      };
    }
    assert.match(url, /\/cosmos\/tx\/v1beta1\/txs\//);
    return { ok: status >= 200 && status < 300, status, json: async () => payload };
  };
}

const base = {
  restUrl: "https://mainnet-rest.example.org",
  allowedRestHost: "mainnet-rest.example.org",
  txHash: hash,
  expectedRecipient: "me1nrnq23purh95la5yfs9ghm5d9yxc0u5qzul4hc",
  expectedSender: "me1pncwwke2r0lzavqknj7l85duv2kvxwj4e0dyjt",
  expectedAmountBaseUnits: "1040000",
  fetchImpl: mockFetch(txPayload())
};

test("uses the explicitly configured HTTPS ME Hub Mainnet REST endpoint and standard Cosmos routes", async () => {
  const requested = [];
  const result = await verifyMeHubTransfer({
    ...base,
    fetchImpl: async (url) => {
      requested.push(url);
      if (url.endsWith("/cosmos/base/tendermint/v1beta1/node_info")) {
        return { ok: true, status: 200, json: async () => ({ default_node_info: { network: "me-chain" } }) };
      }
      return { ok: true, status: 200, json: async () => txPayload() };
    }
  });
  assert.equal(result.verified, true);
  assert.equal(requested[0], "https://mainnet-rest.example.org/cosmos/base/tendermint/v1beta1/node_info");
  assert.equal(requested[1], "https://mainnet-rest.example.org/cosmos/tx/v1beta1/txs/" + hash);
});

test("queries the configured Mainnet REST endpoint", async () => {
  const urls = [];
  const result = await verifyMeHubTransfer({
    ...base,
    fetchImpl: async (url) => {
      urls.push(url);
      if (url.endsWith("/cosmos/base/tendermint/v1beta1/node_info")) {
        return { ok: true, status: 200, json: async () => ({ default_node_info: { network: "me-chain" } }) };
      }
      return { ok: true, status: 200, json: async () => txPayload() };
    }
  });
  assert.equal(result.verified, true);
  assert.equal(urls[0], "https://mainnet-rest.example.org/cosmos/base/tendermint/v1beta1/node_info");
  assert.equal(urls[1], "https://mainnet-rest.example.org/cosmos/tx/v1beta1/txs/" + hash);
});

test("rejects a sender that is not an ME Hub bech32 address", async () => {
  await assert.rejects(verifyMeHubTransfer({ ...base, expectedSender: "0x1234" }), /valid ME Hub bech32 address/);
});

test("rejects a recipient that is not an ME Hub bech32 address", async () => {
  await assert.rejects(
    verifyMeHubTransfer({ ...base, expectedRecipient: "0x1234" }),
    /valid ME Hub bech32 address/
  );
});

test("rejects a transfer with an invalid sender address", async () => {
  const payload = txPayload();
  payload.tx.body.messages[0].from_address = "";
  const result = await verifyMeHubTransfer({ ...base, fetchImpl: mockFetch(payload) });
  assert.equal(result.verified, false);
  assert.equal(result.reason, "EXPECTED_MEC_TRANSFER_NOT_FOUND");
});

test("rejects an exact amount sent from a different ME wallet", async () => {
  const payload = txPayload();
  payload.tx.body.messages[0].from_address = "me1tj4ycvkunqw4wvg2898nx8n6c6eem6fc036vn0";
  const result = await verifyMeHubTransfer({ ...base, fetchImpl: mockFetch(payload) });
  assert.equal(result.verified, false);
  assert.equal(result.reason, "EXPECTED_MEC_SENDER_MISMATCH");
});

test("accepts successful exact MEC transfer to configured recipient and sender", async () => {
  const result = await verifyMeHubTransfer(base);
  assert.equal(result.verified, true);
  assert.equal(result.amountBaseUnits, "1040000");
  assert.equal(result.sender, "me1pncwwke2r0lzavqknj7l85duv2kvxwj4e0dyjt");
});

test("flags underpayment and preserves actual amount", async () => {
  const result = await verifyMeHubTransfer({
    ...base,
    fetchImpl: mockFetch({
      ...txPayload(),
      tx: { body: { messages: [{
        "@type": "/cosmos.bank.v1beta1.MsgSend",
        from_address: "me1pncwwke2r0lzavqknj7l85duv2kvxwj4e0dyjt",
        to_address: "me1nrnq23purh95la5yfs9ghm5d9yxc0u5qzul4hc",
        amount: [{ denom: "umec", amount: "1770" }]
      }] } }
    })
  });
  assert.equal(result.verified, false);
  assert.equal(result.reason, "JUMLAH_KURANG");
  assert.equal(result.amountBaseUnits, "1770");
});

test("flags overpayment for manual review instead of authorizing payout", async () => {
  const payload = txPayload();
  payload.tx.body.messages[0].amount[0].amount = "1040001";
  const result = await verifyMeHubTransfer({ ...base, fetchImpl: mockFetch(payload) });
  assert.equal(result.verified, false);
  assert.equal(result.reason, "JUMLAH_LEBIH");
  assert.equal(result.amountBaseUnits, "1040001");
});

test("rejects a transaction response whose hash differs from the requested hash", async () => {
  const result = await verifyMeHubTransfer({
    ...base,
    fetchImpl: mockFetch(txPayload({ txhash: "B".repeat(64) }))
  });
  assert.equal(result.verified, false);
  assert.equal(result.reason, "TRANSACTION_HASH_MISMATCH");
});

test("rejects a transaction without a valid confirmed block height", async () => {
  const result = await verifyMeHubTransfer({
    ...base,
    fetchImpl: mockFetch(txPayload({ height: "0" }))
  });
  assert.equal(result.verified, false);
  assert.equal(result.reason, "TRANSACTION_HEIGHT_INVALID");
});

test("rejects failed chain transaction", async () => {
  const result = await verifyMeHubTransfer({
    ...base,
    fetchImpl: mockFetch(txPayload({ code: 7 }))
  });
  assert.equal(result.verified, false);
  assert.equal(result.reason, "TRANSACTION_FAILED");
});

test("rejects wrong recipient or denomination", async () => {
  const payload = txPayload();
  payload.tx.body.messages[0].to_address = "me1tj4ycvkunqw4wvg2898nx8n6c6eem6fc036vn0";
  const result = await verifyMeHubTransfer({ ...base, fetchImpl: mockFetch(payload) });
  assert.equal(result.verified, false);
  assert.equal(result.reason, "EXPECTED_MEC_TRANSFER_NOT_FOUND");
});

test("fails closed when mainnet REST endpoint is missing", async () => {
  await assert.rejects(
    verifyMeHubTransfer({ ...base, restUrl: "" }),
    /ME_MAINNET_REST_URL is not configured/
  );
});

test("rejects a REST endpoint reporting a non-mainnet chain ID", async () => {
  const result = await verifyMeHubTransfer({
    ...base,
    fetchImpl: mockFetch(txPayload(), 200, "mechain_400-1")
  });
  assert.equal(result.verified, false);
  assert.equal(result.reason, "WRONG_ME_NETWORK");
});


test("rejects a host outside the explicit allowlist before making network requests", async () => {
  let called = false;
  await assert.rejects(
    verifyMeHubTransfer({
      ...base,
      restUrl: "https://attacker.example",
      allowedRestHost: "mainnet-rest.example.org",
      fetchImpl: async () => { called = true; throw new Error("must not be called"); }
    }),
    /explicitly configured ME_MAINNET_REST_ALLOWED_HOST/
  );
  assert.equal(called, false);
});

test("rejects URL credentials and custom ports on the approved host", async () => {
  await assert.rejects(
    verifyMeHubTransfer({ ...base, restUrl: "https://user:pass@hub-api.me-network.me" }),
    /explicitly configured ME_MAINNET_REST_ALLOWED_HOST/
  );
  await assert.rejects(
    verifyMeHubTransfer({ ...base, restUrl: "https://mainnet-rest.example.org:8443" }),
    /explicitly configured ME_MAINNET_REST_ALLOWED_HOST/
  );
});

test("uses manual redirect handling for both network identity and transaction lookups", async () => {
  const options = [];
  await verifyMeHubTransfer({
    ...base,
    fetchImpl: async (url, init) => {
      options.push(init);
      if (url.endsWith("/cosmos/base/tendermint/v1beta1/node_info")) {
        return { ok: true, status: 200, json: async () => ({ default_node_info: { network: "me-chain" } }) };
      }
      return { ok: true, status: 200, json: async () => txPayload() };
    }
  });
  assert.equal(options.length, 2);
  assert.deepEqual(options.map(item => item.redirect), ["manual", "manual"]);
});



test("treats an unindexed transaction HTTP 404 as not found, not as proof", async () => {
  const result = await verifyMeHubTransfer({ ...base, fetchImpl: mockFetch(null, 404) });
  assert.equal(result.verified, false);
  assert.equal(result.reason, "TRANSACTION_NOT_FOUND");
});

test("rejects a transaction response with a missing result code as malformed", async () => {
  const payload = txPayload();
  delete payload.tx_response.code;
  const result = await verifyMeHubTransfer({ ...base, fetchImpl: mockFetch(payload) });
  assert.equal(result.verified, false);
  assert.equal(result.reason, "MALFORMED_TRANSACTION_RESPONSE");
});

test("rejects null transaction result code instead of coercing it to success", async () => {
  const result = await verifyMeHubTransfer({
    ...base,
    fetchImpl: mockFetch(txPayload({ code: null }))
  });
  assert.equal(result.verified, false);
  assert.equal(result.reason, "MALFORMED_TRANSACTION_RESPONSE");
});

test("bounds both ME Hub requests with a ten-second abort signal", async () => {
  const options = [];
  await verifyMeHubTransfer({
    ...base,
    fetchImpl: async (url, init) => {
      options.push(init);
      if (url.endsWith("/cosmos/base/tendermint/v1beta1/node_info")) {
        return { ok: true, status: 200, json: async () => ({ default_node_info: { network: "me-chain" } }) };
      }
      return { ok: true, status: 200, json: async () => txPayload() };
    }
  });
  assert.equal(options.length, 2);
  for (const option of options) {
    assert.equal(typeof option.signal?.addEventListener, "function");
    assert.equal(option.signal.aborted, false);
  }
});

test("treats HTTP 429 as a temporary verification failure, never as payment proof", async () => {
  await assert.rejects(
    verifyMeHubTransfer({ ...base, fetchImpl: mockFetch(null, 429) }),
    /ME REST transaction query failed: HTTP 429/
  );
});

test("fails closed when the transaction API returns invalid JSON", async () => {
  await assert.rejects(
    verifyMeHubTransfer({
      ...base,
      fetchImpl: async (url) => url.endsWith("/node_info")
        ? { ok: true, status: 200, json: async () => ({ default_node_info: { network: "me-chain" } }) }
        : { ok: true, status: 200, json: async () => { throw new SyntaxError("invalid JSON"); } }
    }),
    /invalid JSON/
  );
});

test("rejects an unencrypted HTTP mainnet endpoint", async () => {
  await assert.rejects(
    verifyMeHubTransfer({ ...base, restUrl: "http://118.175.0.247:11317" }),
    /must use HTTPS/
  );
});


test("verifies the supplied real ME Mainnet transaction structure and exact ElsGlobal recipient", async () => {
  const realHash = "9CF43027A1888084E1B3C35F5C41295C59B3A444AE57A205B8DF068C8EFBA873";
  const realPayload = {
    tx: {
      body: {
        messages: [{
          "@type": "/cosmos.bank.v1beta1.MsgSend",
          from_address: "me1pncwwke2r0lzavqknj7l85duv2kvxwj4e0dyjt",
          to_address: "me1nrnq23purh95la5yfs9ghm5d9yxc0u5qzul4hc",
          amount: [{ denom: "umec", amount: "2052818" }]
        }]
      }
    },
    tx_response: { code: 0, txhash: realHash, height: "16457707" }
  };
  const result = await verifyMeHubTransfer({
    restUrl: "https://mainnet-rest.example.org",
    allowedRestHost: "mainnet-rest.example.org",
    txHash: realHash,
    expectedRecipient: "me1nrnq23purh95la5yfs9ghm5d9yxc0u5qzul4hc",
    expectedSender: "me1pncwwke2r0lzavqknj7l85duv2kvxwj4e0dyjt",
    expectedAmountBaseUnits: "2052818",
    expectedDenom: "umec",
    fetchImpl: mockFetch(realPayload)
  });
  assert.equal(result.verified, true);
  assert.equal(result.reason, "VERIFIED");
  assert.equal(result.sender, "me1pncwwke2r0lzavqknj7l85duv2kvxwj4e0dyjt");
  assert.equal(result.recipient, "me1nrnq23purh95la5yfs9ghm5d9yxc0u5qzul4hc");
  assert.equal(result.amountBaseUnits, "2052818");
  assert.equal(result.denom, "umec");
  assert.equal(result.height, "16457707");
});

test("rejects an ME address with an invalid Bech32 checksum before querying the chain", async () => {
  await assert.rejects(verifyMeHubTransfer({ ...base, expectedSender: "me1pncwwke2r0lzavqknj7l85duv2kvxwj4e0dyjv" }), /valid ME Hub bech32 address/);
});

test("ignores a transaction message whose sender checksum is invalid", async () => {
  const payload = txPayload();
  payload.tx.body.messages[0].from_address = "me1pncwwke2r0lzavqknj7l85duv2kvxwj4e0dyjv";
  const result = await verifyMeHubTransfer({ ...base, fetchImpl: mockFetch(payload) });
  assert.equal(result.verified, false);
  assert.equal(result.reason, "EXPECTED_MEC_TRANSFER_NOT_FOUND");
});
