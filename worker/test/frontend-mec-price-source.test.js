import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import vm from "node:vm";

const source = await readFile(new URL("../../mec-price-source.js", import.meta.url), "utf8");

function loadApi(overrides = {}) {
  const sandbox = {
    AbortController,
    Date,
    setTimeout,
    clearTimeout,
    ...overrides
  };
  sandbox.globalThis = sandbox;
  vm.runInNewContext(source, sandbox, { filename: "mec-price-source.js" });
  return sandbox.ElsGlobalMecPriceSource;
}

function validResponse(priceCents = 1019) {
  return {
    ok: true,
    json: async () => ({
      currency_pair: "MEC/USDT",
      source: "ELSGLOBAL_MANUAL_REFERENCE",
      catchUpPending: false,
      priceCents
    })
  };
}

test("staging price source does not fetch or expose a price outside exchange mode", async () => {
  let active = false;
  let fetchCount = 0;
  const api = loadApi();
  const controller = api.createController({
    isActive: () => active,
    fetchImpl: async () => {
      fetchCount += 1;
      return validResponse();
    }
  });

  assert.equal(await controller.refresh("/v1/price"), false);
  assert.equal(controller.getFreshPrice(), null);
  assert.equal(fetchCount, 0);
});

test("accepts a valid MEC/USDT staging quote only while exchange mode is active", async () => {
  let active = true;
  const updates = [];
  const api = loadApi();
  const controller = api.createController({
    isActive: () => active,
    fetchImpl: async () => validResponse(1019),
    onPrice: price => updates.push(price)
  });

  assert.equal(await controller.refresh("/v1/price"), true);
  assert.equal(controller.getFreshPrice(), 10.19);
  assert.deepEqual(updates, [10.19]);

  active = false;
  controller.invalidate();
  active = true;
  assert.equal(controller.getFreshPrice(), null);
});

test("rejects incomplete, stale-catch-up, wrong-pair, and invalid-cent responses", async () => {
  const invalidPayloads = [
    { currency_pair: "MEC/USDC", source: "ELSGLOBAL_MANUAL_REFERENCE", catchUpPending: false, priceCents: 1019 },
    { currency_pair: "MEC/USDT", source: "UNVERIFIED_MARKET_FEED", catchUpPending: false, priceCents: 1019 },
    { currency_pair: "MEC/USDT", catchUpPending: true, priceCents: 1019 },
    { currency_pair: "MEC/USDT", catchUpPending: false, priceCents: 0 },
    { currency_pair: "MEC/USDT", catchUpPending: false, priceCents: 10.19 }
  ];

  for (const payload of invalidPayloads) {
    const api = loadApi();
    const controller = api.createController({
      isActive: () => true,
      fetchImpl: async () => ({ ok: true, json: async () => payload })
    });
    assert.equal(await controller.refresh("/v1/price"), false);
    assert.equal(controller.getFreshPrice(), null);
  }
});

test("does not apply a response that finishes after exchange mode is exited", async () => {
  let active = true;
  let resolveResponse;
  const api = loadApi();
  const controller = api.createController({
    isActive: () => active,
    fetchImpl: () => new Promise(resolve => { resolveResponse = resolve; })
  });

  const pending = controller.refresh("/v1/price");
  active = false;
  controller.invalidate();
  resolveResponse(validResponse(1020));

  assert.equal(await pending, false);
  assert.equal(controller.getFreshPrice(), null);
});

test("stops exposing a cached staging quote after its freshness window", async () => {
  let clock = 1000;
  const api = loadApi();
  const controller = api.createController({
    isActive: () => true,
    now: () => clock,
    maxAgeMs: 300000,
    fetchImpl: async () => validResponse(1019)
  });

  assert.equal(await controller.refresh("/v1/price"), true);
  assert.equal(controller.getFreshPrice(), 10.19);
  clock += 300001;
  assert.equal(controller.getFreshPrice(), null);
});

test("clears the previous quote when a fresh staging check fails", async () => {
  let shouldFail = false;
  const api = loadApi();
  const controller = api.createController({
    isActive: () => true,
    fetchImpl: async () => shouldFail
      ? ({ ok: false, json: async () => ({}) })
      : validResponse(1019)
  });

  assert.equal(await controller.refresh("/v1/price"), true);
  assert.equal(controller.getFreshPrice(), 10.19);

  shouldFail = true;
  assert.equal(await controller.refresh("/v1/price"), false);
  assert.equal(controller.getFreshPrice(), null);
});

const appSource = await readFile(new URL("../../app.js", import.meta.url), "utf8");

test("order status polling clears its pending initial timeout when stopped", () => {
  assert.match(appSource, /let statusPollTimeout = null;/);
  assert.match(appSource, /if \(statusPollTimeout\)\s*\{\s*clearTimeout\(statusPollTimeout\);\s*statusPollTimeout = null;/);
  assert.match(appSource, /statusPollTimeout = setTimeout\(\(\) => \{\s*statusPollTimeout = null;\s*checkOnce\(\);/);
  assert.match(appSource, /showReceipt\(orderRecord\);\s*startOrderStatusPolling\(orderId\);/);
});
