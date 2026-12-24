import test from "node:test";
import assert from "node:assert/strict";
import worker, { getRate } from "../src/index.js";

const NOW = Date.UTC(2026, 11, 24, 6, 0, 0);
const JISDOR_SOURCE = "Bank Indonesia JISDOR";
const JISDOR_XML = `<?xml version="1.0"?>
<NewDataSet>
  <Table>
    <mts_subkursasing>USD</mts_subkursasing>
    <tgl_subkursasing>2026-12-23T00:00:00</tgl_subkursasing>
    <beli_subkursasing>16650</beli_subkursasing>
    <jual_subkursasing>16650</jual_subkursasing>
    <nil_subkursasing>1</nil_subkursasing>
  </Table>
</NewDataSet>`;

function fakeDb(initial = null) {
  let row = initial;
  return {
    prepare() {
      return {
        bind(...values) {
          return {
            async first() { return row; },
            async run() {
              row = {
                rate_idr: values[0],
                source: values[1],
                fetched_at_ms: values[2],
                publication_date: values[3]
              };
              return { success: true };
            }
          };
        },
        async first() { return row; }
      };
    },
    current() { return row; }
  };
}

test("returns an unexpired JISDOR cache value without provider calls", async () => {
  const db = fakeDb({
    rate_idr: 16650,
    source: JISDOR_SOURCE,
    fetched_at_ms: NOW - 1000,
    publication_date: "2026-12-23"
  });
  let calls = 0;
  const result = await getRate(db, NOW, async () => {
    calls++;
    throw new Error("should not fetch");
  });
  assert.equal(result.rate, 16650);
  assert.equal(result.source, JISDOR_SOURCE);
  assert.equal(result.stale, true);
  assert.equal(calls, 0);
});

test("refreshes an expired cache from the latest eligible JISDOR record", async () => {
  const db = fakeDb({
    rate_idr: 16500,
    source: JISDOR_SOURCE,
    fetched_at_ms: NOW - 13 * 60 * 60 * 1000,
    publication_date: "2026-12-22"
  });
  const result = await getRate(db, NOW, async () =>
    new Response(JISDOR_XML, { status: 200, headers: { "content-type": "application/xml" } })
  );
  assert.equal(result.rate, 16650);
  assert.equal(result.source, JISDOR_SOURCE);
  assert.equal(result.updatedAt, NOW);
  assert.equal(result.publicationDate, "2026-12-23");
  assert.equal(db.current().rate_idr, 16650);
  assert.equal(db.current().publication_date, "2026-12-23");
});

test("returns a stale valid JISDOR cache value if Bank Indonesia is unavailable", async () => {
  const db = fakeDb({
    rate_idr: 16580,
    source: JISDOR_SOURCE,
    fetched_at_ms: NOW - 13 * 60 * 60 * 1000,
    publication_date: "2026-12-23"
  });
  const result = await getRate(db, NOW, async () => {
    throw new Error("offline");
  });
  assert.equal(result.rate, 16580);
  assert.equal(result.source, JISDOR_SOURCE);
  assert.equal(result.stale, true);
});

test("rejects requests from origins other than ElsGlobal", async () => {
  const response = await worker.fetch(new Request("https://rate.example/v1/public/usd-idr", {
    headers: { Origin: "https://example.com" }
  }), { DB: fakeDb() });
  assert.equal(response.status, 403);
});

test("allows only read-only GET/OPTIONS methods", async () => {
  const response = await worker.fetch(new Request("https://rate.example/v1/public/usd-idr", {
    method: "POST", headers: { Origin: "https://elsglobal.my.id" }
  }), { DB: fakeDb() });
  assert.equal(response.status, 405);
});


test("accepts a single JISDOR rate when BI omits buy and nominal fields", async () => {
  const db = fakeDb();
  const singleRateXml = `<NewDataSet><Table>
    <mts_subkursasing>USD</mts_subkursasing>
    <tgl_subkursasing>2026-12-23T00:00:00</tgl_subkursasing>
    <jual_subkursasing>16675</jual_subkursasing>
  </Table></NewDataSet>`;
  const result = await getRate(db, NOW, async () => new Response(singleRateXml, { status: 200 }));
  assert.equal(result.rate, 16675);
  assert.equal(result.publicationDate, "2026-12-23");
  assert.equal(result.source, JISDOR_SOURCE);
});
