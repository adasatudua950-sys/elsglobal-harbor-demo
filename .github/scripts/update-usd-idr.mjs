const BI_URL = "https://www.bi.go.id/biwebservice/wskursbi.asmx/getSubKursJisdor2";
const OUTPUT = "data/usd-idr.json";

function jakartaDate() {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Jakarta",
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  }).formatToParts(new Date());

  const values = Object.fromEntries(parts.map(part => [part.type, part.value]));
  return values.year + "-" + values.month + "-" + values.day;
}

function readTag(xml, name) {
  const escaped = name.replace(/[.*+?^$\{\}()|[\]\\]/g, "\\$&");
  const match = xml.match(
    new RegExp("<" + escaped + "(?:\\s[^>]*)?>([\\s\\S]*?)</" + escaped + "\\s*>", "i")
  );
  return match ? match[1].replace(/<[^>]*>/g, "").trim() : "";
}

async function fetchLatestJisdor() {
  const date = jakartaDate();
  const url = BI_URL + "?tgl=" + encodeURIComponent(date);

  const response = await fetch(url, {
    method: "GET",
    headers: {
      "Accept": "text/xml, application/xml",
      "User-Agent": "Mozilla/5.0 (compatible; ElsGlobalJisdorPublisher/1.0)",
      "Referer": "https://www.bi.go.id/"
    },
    signal: AbortSignal.timeout(25000),
    redirect: "follow"
  });

  const body = await response.text();

  if (!response.ok || !/<DataSet\b/i.test(body)) {
    throw new Error(
      "BI JISDOR GET returned unexpected response: HTTP " +
      response.status + ", content-type=" +
      (response.headers.get("content-type") || "unknown") +
      ", preview=" + body.slice(0, 500)
    );
  }

  const rows = [...body.matchAll(/<Table\b[^>]*>([\s\S]*?)<\/Table>/gi)];
  for (const item of rows) {
    const row = item[1];
    const currency = readTag(row, "mts_subkursasing");
    const publicationDate = readTag(row, "tgl_subkursasing").slice(0, 10);
    const buy = Number(readTag(row, "beli_subkursasing"));
    const sell = Number(readTag(row, "jual_subkursasing"));

    if (
      currency.toUpperCase() === "USD" &&
      publicationDate === date &&
      Number.isFinite(buy) &&
      Number.isFinite(sell) &&
      buy > 0 &&
      sell > 0 &&
      buy === sell &&
      sell >= 10000 &&
      sell <= 25000
    ) {
      return {
        ok: true,
        rate: Math.round(sell),
        source: "Bank Indonesia JISDOR",
        publicationDate,
        updatedAt: Date.now(),
        stale: false
      };
    }
  }

  throw new Error(
    "No valid current-day USD JISDOR row in BI response. " +
    "Requested date=" + date +
    ", rows found=" + rows.length +
    ", response preview=" + body.slice(-1200)
  );
}

const data = await fetchLatestJisdor();
const fs = await import("node:fs/promises");
await fs.mkdir("data", { recursive: true });
await fs.writeFile(OUTPUT, JSON.stringify(data, null, 2) + "\n");
console.log("Published JISDOR", JSON.stringify(data));
