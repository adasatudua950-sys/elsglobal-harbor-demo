const BI_BASE_URL = "https://www.bi.go.id/biwebservice/wskursbi.asmx/getSubKursJisdor3";
const OUTPUT = "data/usd-idr.json";

function jakartaDate(date = new Date()) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Jakarta", year: "numeric", month: "2-digit", day: "2-digit"
  }).format(date);
}

function parseJisdorXml(xml) {
  const rows = [];
  const tablePattern = /<Table\b[^>]*>([\s\S]*?)<\/Table>/gi;
  let table;
  while ((table = tablePattern.exec(xml)) !== null) {
    const block = table[1];
    const read = tag => {
      const match = block.match(new RegExp("<" + tag + ">([\\s\\S]*?)<\\/" + tag + ">", "i"));
      return match ? match[1].trim() : null;
    };
    const currency = read("mts_subkursasing")?.toUpperCase();
    const publishedAt = read("tgl_subkursasing");
    const sellText = read("jual_subkursasing");
    const nominalText = read("nil_subkursasing");
    // JISDOR is one reference rate, not a buy/sell quote. BI may omit
    // the buy field; if nominal is absent, the quoted nominal is one.
    if (currency !== "USD" || !publishedAt || !sellText) continue;
    const dateMatch = publishedAt.match(/^(\d{4}-\d{2}-\d{2})T/);
    const sell = Number(sellText);
    const nominal = nominalText == null || nominalText === "" ? 1 : Number(nominalText);
    const rate = sell / nominal;
    if (!dateMatch || !Number.isFinite(sell) || sell <= 0 ||
        !Number.isFinite(nominal) || nominal <= 0 ||
        !Number.isFinite(rate) || rate < 10000 || rate > 25000) continue;
    rows.push({ rate: Math.round(rate), publicationDate: dateMatch[1] });
  }
  return rows.sort((a, b) => b.publicationDate.localeCompare(a.publicationDate));
}

const today = jakartaDate();
const startDate = new Date(Date.now() - 45 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
const BI_URL = new URL(BI_BASE_URL);
BI_URL.searchParams.set("mts", "USD");
BI_URL.searchParams.set("startDate", startDate);
BI_URL.searchParams.set("endDate", today);

const form = new URLSearchParams({
  mts: "USD",
  startDate,
  endDate: today
});
const response = await fetch(BI_BASE_URL, {
  method: "POST",
  headers: {
    accept: "application/xml, text/xml;q=0.9",
    "content-type": "application/x-www-form-urlencoded; charset=UTF-8",
    "user-agent": "Mozilla/5.0 (compatible; ElsGlobal-JISDOR-Publisher/1.0)",
    referer: "https://www.bi.go.id/"
  },
  body: form.toString(),
  signal: AbortSignal.timeout(20000),
  redirect: "follow"
});
if (!response.ok) throw new Error("Bank Indonesia returned HTTP " + response.status);
const xml = await response.text();
const latest = parseJisdorXml(xml).find(row => row.publicationDate <= today);
if (!latest) {
  console.error("BI JISDOR response diagnostics:", {
    contentType: response.headers.get("content-type"),
    contentLength: response.headers.get("content-length"),
    responseUrl: response.url,
    bodyLength: xml.length,
    bodyPreview: xml.slice(0, 3000)
  });
  throw new Error("No valid USD JISDOR record was returned");
}

const data = {
  ok: true,
  rate: latest.rate,
  source: "Bank Indonesia JISDOR",
  publicationDate: latest.publicationDate,
  updatedAt: Date.now(),
  stale: latest.publicationDate < today
};
const fs = await import("node:fs/promises");
await fs.mkdir("data", { recursive: true });
await fs.writeFile(OUTPUT, JSON.stringify(data, null, 2) + "\n");
console.log("Published JISDOR", data);
