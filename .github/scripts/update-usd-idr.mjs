const BI_URL = "https://www.bi.go.id/biwebservice/wskursbi.asmx/getSubKursJisdor1?";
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
    const buyText = read("beli_subkursasing");
    const sellText = read("jual_subkursasing");
    const nominalText = read("nil_subkursasing");
    if (currency !== "USD" || !publishedAt || !buyText || !sellText || !nominalText) continue;
    const dateMatch = publishedAt.match(/^(\d{4}-\d{2}-\d{2})T/);
    const buy = Number(buyText);
    const sell = Number(sellText);
    const nominal = Number(nominalText);
    const rate = sell / nominal;
    if (!dateMatch || !Number.isFinite(buy) || buy !== sell || !Number.isFinite(rate) || rate < 10000 || rate > 25000) continue;
    rows.push({ rate: Math.round(rate), publicationDate: dateMatch[1] });
  }
  return rows.sort((a, b) => b.publicationDate.localeCompare(a.publicationDate));
}

const response = await fetch(BI_URL, {
  headers: { accept: "application/xml, text/xml;q=0.9, */*;q=0.8", "user-agent": "ElsGlobal-JISDOR-Publisher/1.0" },
  signal: AbortSignal.timeout(15000),
  redirect: "follow"
});
if (!response.ok) throw new Error("Bank Indonesia returned HTTP " + response.status);
const xml = await response.text();
const today = jakartaDate();
const latest = parseJisdorXml(xml).find(row => row.publicationDate <= today);
if (!latest) throw new Error("No valid USD JISDOR record was returned");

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
