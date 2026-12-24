import test from "node:test";
import assert from "node:assert/strict";
import { getRate } from "./index.js";

const xml = `<?xml version="1.0" encoding="utf-8"?>
<NewDataSet>
  <Table>
    <nil_subkursasing>1</nil_subkursasing>
    <beli_subkursasing>18426.00</beli_subkursasing>
    <jual_subkursasing>18426.00</jual_subkursasing>
    <tgl_subkursasing>2026-12-21T00:00:00+07:00</tgl_subkursasing>
    <mts_subkursasing>USD</mts_subkursasing>
  </Table>
  <Table>
    <nil_subkursasing>1</nil_subkursasing>
    <beli_subkursasing>18440.00</beli_subkursasing>
    <jual_subkursasing>18440.00</jual_subkursasing>
    <tgl_subkursasing>2026-12-22T00:00:00+07:00</tgl_subkursasing>
    <mts_subkursasing>USD</mts_subkursasing>
  </Table>
</NewDataSet>`;

function fakeDb(initialCache = null) {
  const state = { cache: initialCache, writes: 0 };
  return {
    state,
    prepare(sql) {
      if (sql.startsWith("SELECT")) {
        return { first: async () => state.cache };
      }
      return {
        bind(...values) {
          return {
            run: async () => {
              state.writes += 1;
              state.cache = {
                rate_idr: values[0],
                source: values[1],
                fetched_at_ms: values[2],
                publication_date: values[3]
              };
              return { success: true };
            }
          };
        }
      };
    }
  };
}

test("reads the newest USD JISDOR record and saves its publication date", async () => {
  const db = fakeDb();
  const now = Date.parse("2026-12-22T05:00:00.000Z");
  const result = await getRate(db, now, async () => new Response(xml, { status: 200 }));

  assert.equal(result.rate, 18440);
  assert.equal(result.source, "Bank Indonesia JISDOR");
  assert.equal(result.publicationDate, "2026-12-22");
  assert.equal(result.stale, false);
  assert.equal(db.state.writes, 1);
  assert.equal(db.state.cache.publication_date, "2026-12-22");
});

test("serves the last JISDOR cache as stale when BI is unreachable", async () => {
  const db = fakeDb({
    rate_idr: 18426,
    source: "Bank Indonesia JISDOR",
    fetched_at_ms: Date.parse("2026-12-21T05:00:00.000Z"),
    publication_date: "2026-12-21"
  });
  const now = Date.parse("2026-12-22T05:00:00.000Z");
  const result = await getRate(db, now, async () => { throw new Error("network down"); });

  assert.equal(result.rate, 18426);
  assert.equal(result.publicationDate, "2026-12-21");
  assert.equal(result.stale, true);
});

test("does not reuse a legacy non-JISDOR provider cache", async () => {
  const db = fakeDb({
    rate_idr: 18400,
    source: "Frankfurter",
    fetched_at_ms: Date.parse("2026-12-22T04:59:00.000Z"),
    publication_date: null
  });
  const now = Date.parse("2026-12-22T05:00:00.000Z");

  await assert.rejects(
    getRate(db, now, async () => { throw new Error("network down"); }),
    /jisdor_rate_unavailable/
  );
});


test("keeps a valid JISDOR cache for up to 12 hours without calling BI", async () => {
  const fetchedAt = Date.parse("2026-12-22T05:00:00.000Z");
  const db = fakeDb({
    rate_idr: 18440,
    source: "Bank Indonesia JISDOR",
    fetched_at_ms: fetchedAt,
    publication_date: "2026-12-22"
  });
  let calls = 0;
  const now = fetchedAt + 11 * 60 * 60 * 1000;
  const result = await getRate(db, now, async () => {
    calls += 1;
    throw new Error("BI should not be called while cache is valid");
  });

  assert.equal(result.rate, 18440);
  assert.equal(result.stale, false);
  assert.equal(calls, 0);
  assert.equal(db.state.writes, 0);
});

test("scheduled refresh bypasses the 12-hour cache after BI publication", async () => {
  const fetchedAt = Date.parse("2026-12-22T05:00:00.000Z");
  const db = fakeDb({
    rate_idr: 18426,
    source: "Bank Indonesia JISDOR",
    fetched_at_ms: fetchedAt,
    publication_date: "2026-12-21"
  });
  let calls = 0;
  const now = Date.parse("2026-12-22T08:20:00.000Z");
  const result = await getRate(db, now, async () => {
    calls += 1;
    return new Response(xml, { status: 200 });
  }, true);

  assert.equal(result.rate, 18440);
  assert.equal(result.publicationDate, "2026-12-22");
  assert.equal(calls, 1);
  assert.equal(db.state.writes, 1);
});


test("accepts a JISDOR record without a buy field or nominal field", async () => {
  const db = fakeDb();
  const now = Date.parse("2026-12-22T05:00:00.000Z");
  const singleRateXml = `<NewDataSet><Table>
    <mts_subkursasing>USD</mts_subkursasing>
    <tgl_subkursasing>2026-12-22T00:00:00+07:00</tgl_subkursasing>
    <jual_subkursasing>18455.00</jual_subkursasing>
  </Table></NewDataSet>`;
  const result = await getRate(db, now, async () => new Response(singleRateXml, { status: 200 }));
  assert.equal(result.rate, 18455);
  assert.equal(result.publicationDate, "2026-12-22");
  assert.equal(result.source, "Bank Indonesia JISDOR");
});
