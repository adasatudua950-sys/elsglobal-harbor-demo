const BI_SERVICE_URL = "https://www.bi.go.id/biwebservice/wskursbi.asmx";
const OUTPUT = "data/usd-idr.json";

function jakartaDate(date = new Date()) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Jakarta", year: "numeric", month: "2-digit", day: "2-digit"
  }).format(date);
}

function decodeXml(value) {
  return value
    .replace(/&lt;/g, "<").replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"').replace(/&apos;/g, "'")
    .replace(/&amp;/g, "&");
}

function parseJisdorXml(input) {
  let xml = input.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1");
  // SOAP wraps the DataSet in an operation-specific Result element.
  const result = xml.match(/<(?:\w+:)?getSubKursJisdor\d+Result\b[^>]*>([\s\S]*?)<\/(?:\w+:)?getSubKursJisdor\d+Result>/i);
  if (result && !/<Table\b/i.test(result[1])) xml = decodeXml(result[1]);
  const rows = [];
  const tablePattern = /<(?:\w+:)?Table\b[^>]*>([\s\S]*?)<\/(?:\w+:)?Table>/gi;
  let table;
  while ((table = tablePattern.exec(xml)) !== null) {
    const block = table[1];
    const read = tag => {
      const match = block.match(new RegExp("<(?:\\w+:)?" + tag + "\\b[^>]*>([\\s\\S]*?)<\\/(?:\\w+:)?" + tag + ">", "i"));
      return match ? decodeXml(match[1].trim()) : null;
    };
    const currency = read("mts_subkursasing")?.toUpperCase();
    const publishedAt = read("tgl_subkursasing");
    const rateText = read("jual_subkursasing") || read("jisdor_subkursasing");
    const nominalText = read("nil_subkursasing");
    if (currency !== "USD" || !publishedAt || !rateText) continue;
    const dateMatch = publishedAt.match(/(\d{4}-\d{2}-\d{2})/);
    const quoted = Number(rateText.replace(/,/g, ""));
    const nominal = nominalText == null || nominalText === "" ? 1 : Number(nominalText.replace(/,/g, ""));
    const rate = quoted / nominal;
    if (!dateMatch || !Number.isFinite(quoted) || quoted <= 0 ||
        !Number.isFinite(nominal) || nominal <= 0 ||
        !Number.isFinite(rate) || rate < 10000 || rate > 25000) continue;
    rows.push({ rate: Math.round(rate), publicationDate: dateMatch[1] });
  }
  return rows.sort((a, b) => b.publicationDate.localeCompare(a.publicationDate));
}

const today = jakartaDate();
const startDate = new Date(Date.now() - 45 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
const headers = {
  accept: "text/xml, application/soap+xml, application/xml;q=0.9, */*;q=0.8",
  "user-agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36",
  referer: "https://www.bi.go.id/"
};

async function requestBI(body, contentType, soapAction) {
  const response = await fetch(BI_SERVICE_URL, {
    method: "POST",
    headers: {
      ...headers,
      "content-type": contentType,
      ...(soapAction ? { SOAPAction: '"' + soapAction + '"' } : {})
    },
    body,
    signal: AbortSignal.timeout(25000),
    redirect: "follow"
  });
  if (!response.ok) throw new Error("BI returned HTTP " + response.status);
  const type = response.headers.get("content-type") || "";
  const text = await response.text();
  if (!/xml/i.test(type) || !/<(?:\w+:)?(?:Envelope|DataSet|diffgram)\b/i.test(text)) {
    throw new Error("BI returned non-XML response (" + type + ")");
  }
  const records = parseJisdorXml(text).filter(row => row.publicationDate <= today);
  if (!records.length) throw new Error("BI XML contained no valid USD JISDOR row");
  return records[0];
}

function soap11(operation, fields) {
  const args = Object.entries(fields).map(([key, value]) => "<" + key + ">" + value + "</" + key + ">").join("");
  return '<?xml version="1.0" encoding="utf-8"?>' +
    '<soap:Envelope xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xmlns:xsd="http://www.w3.org/2001/XMLSchema" xmlns:soap="http://schemas.xmlsoap.org/soap/envelope/">' +
    '<soap:Body><' + operation + ' xmlns="http://tempuri.org/">' + args + '</' + operation + '></soap:Body></soap:Envelope>';
}

function soap12(operation, fields) {
  const args = Object.entries(fields).map(([key, value]) => "<" + key + ">" + value + "</" + key + ">").join("");
  return '<?xml version="1.0" encoding="utf-8"?>' +
    '<soap12:Envelope xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xmlns:xsd="http://www.w3.org/2001/XMLSchema" xmlns:soap12="http://www.w3.org/2003/05/soap-envelope">' +
    '<soap12:Body><' + operation + ' xmlns="http://tempuri.org/">' + args + '</' + operation + '></soap12:Body></soap12:Envelope>';
}

const operations = [
  { name: "getSubKursJisdor3", fields: { mts: "USD", startDate, endDate: today } },
  { name: "getSubKursJisdor1", fields: {} }
];
const failures = [];
let latest = null;

for (const operation of operations) {
  if (latest) break;
  try {
    latest = await requestBI(
      soap11(operation.name, operation.fields),
      "text/xml; charset=utf-8",
      "http://tempuri.org/" + operation.name
    );
  } catch (error) {
    failures.push(operation.name + " SOAP 1.1: " + error.message);
  }
  if (latest) break;
  try {
    latest = await requestBI(
      soap12(operation.name, operation.fields),
      'application/soap+xml; charset=utf-8; action="http://tempuri.org/' + operation.name + '"'
    );
  } catch (error) {
    failures.push(operation.name + " SOAP 1.2: " + error.message);
  }
}

if (!latest) {
  console.error("Unable to retrieve official BI JISDOR:", failures);
  throw new Error("No valid USD JISDOR record was returned by Bank Indonesia");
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
