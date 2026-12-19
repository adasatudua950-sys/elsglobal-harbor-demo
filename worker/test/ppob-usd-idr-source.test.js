import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const pages = [
  "dompet-digital.html",
  "pulsa.html",
  "paket-data.html",
  "token-listrik.html"
];
const sharedRateUrl = "https://elsglobal-usd-idr-rate.ekaslhantue.workers.dev/v1/public/usd-idr";

test("all PPOB product pages use the shared USD-IDR Worker", () => {
  for (const page of pages) {
    const path = fileURLToPath(new URL(`../../${page}`, import.meta.url));
    const html = readFileSync(path, "utf8");

    assert.ok(html.includes(sharedRateUrl), `${page} must use the shared rate endpoint`);
    assert.match(html, /async function sinkronKursUsdIdrPpob\(\)/, `${page} must use the shared sync routine`);
    assert.match(html, /payload\?\.ok !== true/, `${page} must validate the Worker response`);
    assert.match(html, /Number\.isFinite\(updatedAt\)/, `${page} must validate the update timestamp`);
    assert.match(html, /kursUsdIdrSaatIni = Math\.round\(rate\)/, `${page} must apply the Worker rate`);
    assert.match(html, /kursUsdIdrSaatIni = FALLBACK_USD_IDR/, `${page} must use the common fallback on failure`);
    assert.match(html, /function getHargaMecUsdSaatIni\\(\\)/, `${page} must retain the daily MEC USD price`);
    assert.match(html, /function hitungRincianMecProduk\\(hargaRupiah\\)/, `${page} must retain the MEC quote calculation`);
    assert.match(html, /const usdIdr = kursUsdIdrSaatIni \\|\\| FALLBACK_USD_IDR/, `${page} MEC quote must use the synchronized Worker rate`);
    assert.equal((html.match(/let kursUsdIdrSaatIni = FALLBACK_USD_IDR/g) || []).length, 1,
      `${page} must declare the synchronized rate exactly once`);
    assert.doesNotMatch(html, /api\.frankfurter\.app|open\.er-api\.com|fawazahmed0\/currency-api/,
      `${page} must not independently fetch legacy FX providers`);
    assert.doesNotMatch(html, /elsglobal_usd_idr_cache_v4/,
      `${page} must not reuse the old device-local FX cache`);
  }
});

test("PPOB currency-source change preserves existing pricing parameters", () => {
  for (const page of pages) {
    const path = fileURLToPath(new URL(`../../${page}`, import.meta.url));
    const html = readFileSync(path, "utf8");
    assert.match(html, /const FIXED_BUFFER_RATE = 0\.08/);
    assert.match(html, /const FIXED_MEC_BASE_USD = 9\.98/);
    assert.match(html, /const FIXED_MEC_DAILY_STEP = 0\.01/);
  }
});
