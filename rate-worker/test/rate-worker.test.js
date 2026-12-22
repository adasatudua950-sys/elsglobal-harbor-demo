import test from "node:test";
import assert from "node:assert/strict";
import worker, { getRate } from "../src/index.js";

const jisdorXml = `<?xml version="1.0" encoding="utf-8"?>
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

function fakeDb(initial = null) {
  let row = initial;
  return {
    prepare(sql) {
      if (sql.startsWith("SELECT")) {
        return { async first() { return row; } };
      }
      return {
        bind(...values) {
          return {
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
        }
      };
    },
    current() { return row; }
  };
}

test("returns an unexpired Bank Indonesia JISDOR cache without provider calls", async () => {
  const fetchedAt = Date.parse("2026-12-22T04:59:00.000Z");
  const db = fakeDb({
    rate_idr: 18440,
    source: "Bank Indonesia JISDOR",
    fetched_at_ms: fetchedAt,
    publication_date: "2026-12-22"
  });
  let calls = 0;
  const result = await getRate(db, fetchedAt + 1000, async () => {
    calls += 1;
    throw new Error("BI should not be called while cache is valid");
  });
  assert.equal(result.rate, 18440);
  assert.equal(result.source, "Bank Indonesia JISDOR");
  assert.equal(result.stale, false);
  assert.equal(calls, 0);
});

test("refreshes an expired JISDOR cache and persists the latest BI quote", async () => {
  const fetchedAt = Date.parse("2026-12-21T04:00:00.000Z");
  const db = fakeDb({
    rate_idr: 18426,
    source: "Bank Indonesia JISDOR",
    fetched_at_ms: fetchedAt,
    publication_date: "2026-12-21"
  });
  const now = Date.parse("2026-12-22T05:00:00.000Z");
  const result = await getRate(db, now, async () => new Response(jisdorXml, { status: 200 }));
  assert.equal(result.rate, 18440);
  assert.equal(result.source, "Bank Indonesia JISDOR");
  assert.equal(result.updatedAt, now);
  assert.equal(result.publicationDate, "2026-12-22");
  assert.equal(db.current().rate_idr, 18440);
  assert.equal(db.current().publication_date, "2026-12-22");
});

test("returns the previous JISDOR cache as stale if BI is unavailable", async () => {
  const db = fakeDb({
    rate_idr: 18426,
    source: "Bank Indonesia JISDOR",
    fetched_at_ms: Date.parse("2026-12-21T04:00:00.000Z"),
    publication_date: "2026-12-21"
  });
  const result = await getRate(db, Date.parse("2026-12-22T05:00:00.000Z"), async () => {
    throw new Error("offline");
  });
  assert.equal(result.rate, 18426);
  assert.equal(result.source, "Bank Indonesia JISDOR");
  assert.equal(result.publicationDate, "2026-12-21");
  assert.equal(result.stale, true);
});

test("does not reuse a legacy Frankfurter cache when BI is unavailable", async () => {
  const db = fakeDb({
    rate_idr: 18400,
    source: "Frankfurter",
    fetched_at_ms: Date.parse("2026-12-22T04:59:00.000Z"),
    publication_date: null
  });
  await assert.rejects(
    getRate(db, Date.parse("2026-12-22T05:00:00.000Z"), async () => {
      throw new Error("network down");
    }),
    /jisdor_rate_unavailable/
  );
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
