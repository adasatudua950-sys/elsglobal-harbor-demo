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
