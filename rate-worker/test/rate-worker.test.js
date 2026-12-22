import test from "node:test";
import assert from "node:assert/strict";
import worker, { getRate, getPpobBuyRate, parseKursTransaksiXml } from "../src/index.js";

function fakeDb(initial = null) {
  let row = initial;
  return {
    prepare(sql) {
      return {
        bind(...values) {
          return {
            async first() { return row; },
            async run() {
              row = { rate_idr: values[0], source: values[1], fetched_at_ms: values[2], publication_date: values[3] };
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

const JISDOR_XML = `<?xml version="1.0" encoding="utf-8"?>
<DataSet xmlns="http://tempuri.org/">
  <Table>
    <mts_subkursasing>USD</mts_subkursasing>
    <tgl_subkursasing>2026-12-23T00:00:00+07:00</tgl_subkursasing>
    <beli_subkursasing>18440.00</beli_subkursasing>
    <jual_subkursasing>18440.00</jual_subkursasing>
    <nil_subkursasing>1.00</nil_subkursasing>
  </Table>
</DataSet>`;

test("returns the same unexpired central D1 JISDOR value without provider calls", async () => {
  const now = Date.parse("2026-12-23T10:00:00.000Z");
  const db = fakeDb({
    rate_idr: 18440, source: "Bank Indonesia JISDOR",
    fetched_at_ms: now - 1000, publication_date: "2026-12-23"
  });
  let calls = 0;
  const result = await getRate(db, now, async () => { calls++; throw new Error("should not fetch"); });
  assert.equal(result.rate, 18440);
  assert.equal(result.stale, false);
  assert.equal(calls, 0);
});

test("refreshes an expired JISDOR cache and persists the new central quote", async () => {
  const now = Date.parse("2026-12-23T10:00:00.000Z");
  const db = fakeDb({
    rate_idr: 18340, source: "Bank Indonesia JISDOR",
    fetched_at_ms: now - 13 * 60 * 60 * 1000, publication_date: "2026-12-22"
  });
  const result = await getRate(db, now, async () => new Response(JISDOR_XML, { status: 200 }));
  assert.equal(result.rate, 18440);
  assert.equal(result.updatedAt, now);
  assert.equal(db.current().rate_idr, 18440);
  assert.equal(db.current().publication_date, "2026-12-23");
});

test("returns stale JISDOR D1 value if Bank Indonesia is unavailable", async () => {
  const now = Date.parse("2026-12-23T10:00:00.000Z");
  const db = fakeDb({
    rate_idr: 18380, source: "Bank Indonesia JISDOR",
    fetched_at_ms: now - 13 * 60 * 60 * 1000, publication_date: "2026-12-22"
  });
  const result = await getRate(db, now, async () => { throw new Error("offline"); });
  assert.equal(result.rate, 18380);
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


function fakePpobDb(initial = null) {
  let row = initial;
  return {
    prepare(sql) {
      if (sql.startsWith("SELECT")) return { async first() { return row; } };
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

const BI_TRANSACTION_XML = `<?xml version="1.0" encoding="utf-8"?>
<DataSet xmlns="http://tempuri.org/">
  <NewDataSet>
    <Table>
      <nil_subkurslokal>1.00</nil_subkurslokal>
      <beli_subkurslokal>18333.87</beli_subkurslokal>
      <jual_subkurslokal>18518.13</jual_subkurslokal>
      <tgl_subkurslokal>2026-12-23T00:00:00+07:00</tgl_subkurslokal>
      <mts_subkurslokal>USD</mts_subkurslokal>
    </Table>
    <Table>
      <nil_subkurslokal>1.00</nil_subkurslokal>
      <beli_subkurslokal>1.00</beli_subkurslokal>
      <jual_subkurslokal>1.00</jual_subkurslokal>
      <tgl_subkurslokal>2026-12-23T00:00:00+07:00</tgl_subkurslokal>
      <mts_subkurslokal>EUR</mts_subkurslokal>
    </Table>
  </NewDataSet>
</DataSet>`;

test("PPOB parser selects the USD Kurs Transaksi BI buy side and preserves cents", () => {
  const rows = parseKursTransaksiXml(BI_TRANSACTION_XML);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].rate, 18333.87);
  assert.equal(rows[0].publicationDate, "2026-12-23");
});

test("PPOB BI buy rate is fetched, stored separately, and returned with BUY side", async () => {
  const db = fakePpobDb();
  const now = Date.parse("2026-12-23T10:00:00.000Z");
  const result = await getPpobBuyRate(db, now, async url => {
    assert.match(String(url), /getSubKursLokal3\\?mts=USD&startdate=2026-12-16&enddate=2026-12-23/);
    return new Response(BI_TRANSACTION_XML, { status: 200 });
  });
  assert.equal(result.rate, 18333.87);
  assert.equal(result.side, "BUY");
  assert.equal(result.source, "Bank Indonesia Kurs Transaksi (Beli)");
  assert.equal(db.current().rate_idr, 18333.87);
  assert.equal(db.current().publication_date, "2026-12-23");
});

test("PPOB endpoint remains read-only and returns only the BI buy-side rate", async () => {
  const db = fakePpobDb({
    rate_idr: 18333.87,
    source: "Bank Indonesia Kurs Transaksi (Beli)",
    fetched_at_ms: Date.now(),
    publication_date: "2026-12-23"
  });
  const response = await worker.fetch(new Request("https://rate.example/v1/public/ppob-usd-idr", {
    headers: { Origin: "https://elsglobal.my.id" }
  }), { DB: db });
  assert.equal(response.status, 200);
  const payload = await response.json();
  assert.equal(payload.rate, 18333.87);
  assert.equal(payload.side, "BUY");
  assert.equal(payload.ok, true);
});
