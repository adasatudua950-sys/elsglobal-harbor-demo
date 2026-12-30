import fs from "node:fs/promises";

const MIRROR_URL =
  "https://raw.githubusercontent.com/risan/reksadana-id/main/data/macro/usd-idr.csv";
const OUTPUT = "data/usd-idr.json";
const MIN_RATE = 10000;
const MAX_RATE = 25000;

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

function parseMirrorCsv(csv) {
  const lines = csv.replace(/^\uFEFF/, "").split(/\r?\n/);
  const rows = [];

  for (const line of lines.slice(1)) {
    if (!line.trim()) continue;
    const match = line.match(/^(\d{4}-\d{2}-\d{2}),(\d+(?:\.\d+)?)$/);
    if (!match) continue;

    const date = match[1];
    const rate = Number(match[2]);
    if (
      !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
      !Number.isFinite(rate) ||
      rate < MIN_RATE ||
      rate > MAX_RATE
    ) continue;

    rows.push({ date, rate: Math.round(rate) });
  }

  if (!rows.length) throw new Error("Mirror CSV contains no valid USD-IDR rows.");
  rows.sort((a, b) => a.date.localeCompare(b.date));
  return rows[rows.length - 1];
}

async function main() {
  const response = await fetch(MIRROR_URL, {
    headers: {
      "Accept": "text/csv, text/plain",
      "User-Agent": "ElsGlobal-JISDOR-Automation/1.0"
    },
    signal: AbortSignal.timeout(25000),
    cache: "no-store"
  });

  if (!response.ok) {
    throw new Error("JISDOR mirror HTTP " + response.status);
  }

  const csv = await response.text();
  if (!csv.startsWith("date,idr_per_usd")) {
    throw new Error("Unexpected CSV format from JISDOR mirror.");
  }

  const latest = parseMirrorCsv(csv);
  const today = jakartaDate();

  if (latest.date > today) {
    throw new Error("Mirror returned a future publication date: " + latest.date);
  }

  let previous = null;
  try {
    previous = JSON.parse(await fs.readFile(OUTPUT, "utf8"));
  } catch (_) {}

  const previousDate = previous && typeof previous.publicationDate === "string"
    ? previous.publicationDate
    : "";

  if (previousDate && latest.date < previousDate) {
    throw new Error(
      "Mirror data is older than the currently published rate. Keeping existing data. " +
      "Mirror=" + latest.date + ", current=" + previousDate
    );
  }

  const result = {
    ok: true,
    rate: latest.rate,
    source: "Bank Indonesia JISDOR (GitHub mirror: risan/reksadana-id)",
    publicationDate: latest.date,
    updatedAt: Date.now(),
    stale: false
  };

  if (
    previousDate === latest.date &&
    Number(previous && previous.rate) === latest.rate
  ) {
    console.log(
      "No newer JISDOR publication. Existing data remains unchanged:",
      JSON.stringify({
        publicationDate: previousDate,
        rate: previous.rate,
        checkedAt: new Date().toISOString()
      })
    );
    return;
  }

  await fs.mkdir("data", { recursive: true });
  await fs.writeFile(OUTPUT, JSON.stringify(result, null, 2) + "\n");
  console.log("JISDOR mirror data prepared:", JSON.stringify(result));
}

main().catch(error => {
  console.error("JISDOR mirror update failed:", error);
  process.exitCode = 1;
});
