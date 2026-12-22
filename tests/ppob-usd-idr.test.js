import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const pages = ["dompet-digital.html", "pulsa.html", "paket-data.html", "token-listrik.html"];
const endpoint = "https://elsglobal-usd-idr-rate.ekaslhantue.workers.dev/v1/public/ppob-usd-idr";

test("PPOB pages share the central USD-IDR rate and use it in MEC quotes", () => {
  for (const page of pages) {
    const html = readFileSync(new URL("../" + page, import.meta.url), "utf8");
    assert.ok(html.includes(endpoint), page + " must use shared Worker endpoint");
    assert.match(html, /async function sinkronKursUsdIdrPpob\(\)/);
    assert.match(html, /payload\?\.ok !== true \|\| payload\?\.side !== "BUY"/);
    assert.match(html, /Number\.isFinite\(updatedAt\)/);
    assert.match(html, /kursUsdIdrSaatIni = rate/);
    assert.match(html, /function getHargaMecUsdSaatIni\(\)/);
    assert.match(html, /function hitungRincianMecProduk\(hargaRupiah\)/);
    assert.match(html, /const usdIdr = kursUsdIdrSaatIni \|\| FALLBACK_USD_IDR/);
    assert.equal((html.match(/let kursUsdIdrSaatIni = FALLBACK_USD_IDR/g) || []).length, 1);
    assert.doesNotMatch(html, /api\.frankfurter\.app|open\.er-api\.com|fawazahmed0\/currency-api/);
    assert.doesNotMatch(html, /elsglobal_usd_idr_cache_v4/);
    assert.match(html, /const FIXED_BUFFER_RATE = 0\.08/);
    assert.match(html, /const FIXED_MEC_BASE_USD = 9\.98/);
    assert.match(html, /const FIXED_MEC_DAILY_STEP = 0\.01/);
  }
});
