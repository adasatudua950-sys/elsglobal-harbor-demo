const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");

const ppobPage = fs.readFileSync("ppob.html", "utf8");
const ppobScript = fs.readFileSync("ppob-page.js", "utf8");
const ppobStyles = fs.readFileSync("ppob-page.css", "utf8");
const sharedStyles = fs.readFileSync("styles.css", "utf8");
const homepage = fs.readFileSync("index.html", "utf8");
const navigation = fs.readFileSync("navigation.js", "utf8");

test("standalone PPOB page exposes all five existing Rupiah service destinations", () => {
  for (const path of ["pulsa.html", "paket-data.html", "token-listrik.html", "dompet-digital.html", "beli-mec-rupiah.html"]) {
    assert.ok(ppobPage.includes('href="' + path + '"'), "Missing service link: " + path);
  }
});

test("PPOB directory keeps the exact six-card menu markup from the former homepage", () => {
  const cards = ppobPage.match(/<a\\b[^>]*class="[^"]*\\bmenu-card\\b[^"]*"/g) || [];
  assert.equal(cards.length, 6);
  for (const id of ["cardBuyMecIdr", "badgeEwallet", "titlePulsa", "titleData", "titlePln", "cardComingSoon"]) {
    assert.ok(ppobPage.includes('id="' + id + '"'), "Missing original card element: " + id);
  }
  assert.match(ppobPage, /class="menu-card featured"/);
  assert.match(ppobPage, /class="menu-card is-coming-soon"/);
});

test("PPOB desktop and mobile card layouts reuse the original homepage CSS", () => {
  assert.match(ppobPage, /<body data-app-view="services">/);
  assert.match(ppobPage, /id="serviceMenuSection"/);
  assert.match(ppobPage, /class="service-grid"/);
  assert.match(sharedStyles, /\\.service-grid \\{[\\s\\S]*?grid-template-columns: repeat\\(2, minmax\\(0, 1fr\\)\\)/);
  assert.match(sharedStyles, /Mobile PPOB catalog: six compact tiles, three columns by two rows/);
  assert.match(sharedStyles, /body\\[data-app-view="services"\\] #serviceMenuSection \\.service-grid/);
  assert.match(sharedStyles, /grid-template-columns: repeat\\(3, minmax\\(0, 1fr\\)\\) !important/);
  assert.doesNotMatch(ppobStyles, /ppob-service-card|ppob-service-grid/);
});

test("PPOB page keeps the shared greeting, brand header, language switch and bottom navigation", () => {
  for (const id of ["timeGreetingTitle", "timeGreetingSub", "brandSubtitle", "btnLangId", "btnLangEn", "sharedNavigationMount"]) {
    assert.ok(ppobPage.includes('id="' + id + '"'), "Missing shared header element: " + id);
  }
  assert.match(ppobPage, /navigation\\.js\\?v=/);
  assert.match(ppobScript, /function updateTimeGreeting\\(\\)/);
  assert.match(ppobScript, /elsglobal_ui_lang_v1/);
});

test("PPOB menu has its own page script without loading transaction runtime", () => {
  assert.match(ppobPage, /ppob-page\\.js\\?v=/);
  assert.doesNotMatch(ppobPage, /app\\.js\\?v=/);
  assert.doesNotMatch(ppobPage, /ppob-runtime\\.js\\?v=/);
});

test("homepage and shared navigation route PPOB to the standalone page", () => {
  assert.match(homepage, /requestedView === "services"[\\s\\S]*?\\.\\/ppob\\.html/);
  assert.match(homepage, /window\\.location\\.href='\\.\\/ppob\\.html'/);
  assert.match(navigation, /id: "services"[\\s\\S]*?href: "\\.\\/ppob\\.html"/);
  assert.match(navigation, /endsWith\\("\\/ppob\\.html"\\)\\) return "services"/);
});
