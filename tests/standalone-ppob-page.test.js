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
    assert.ok(ppobPage.includes('href="./' + path + '"'), "Missing service link: " + path);
  }
});

test("PPOB directory keeps the exact six-card menu markup from the former homepage", () => {
  const cards = ppobPage.match(/<a\b[^>]*class="[^"]*\bmenu-card\b[^"]*"/g) || [];
  assert.equal(cards.length, 6);
  for (const id of ["cardBuyMecIdr", "badgeEwallet", "titlePulsa", "titleData", "titlePln", "cardComingSoon"]) {
    assert.ok(ppobPage.includes('id="' + id + '"'), "Missing original card element: " + id);
  }
  assert.match(ppobPage, /class="menu-card featured"/);
  assert.match(ppobPage, /class="menu-card is-coming-soon"/);
});

test("PPOB keeps the former homepage Kasir Digital card hierarchy and responsive service-card rules", () => {
  assert.match(ppobPage, /<body data-app-view="services">/);
  assert.match(ppobPage, /id="kasirCard"/);
  assert.match(ppobPage, /id="kasirHeadingText">Kasir Digital ElsGlobal/);
  assert.match(ppobPage, /id="serviceMenuSection"/);
  assert.match(ppobPage, /class="service-grid"/);
  assert.match(sharedStyles, /\.service-grid \{[\s\S]*?grid-template-columns: repeat\(2, minmax\(0, 1fr\)\)/);
  assert.match(sharedStyles, /body\[data-app-view="services"\] #serviceMenuSection \.service-grid/);
  assert.match(sharedStyles, /grid-template-columns: repeat\(3, minmax\(0, 1fr\)\) !important/);
  assert.doesNotMatch(ppobStyles, /grid-template-columns:\s*repeat\(2, minmax\(0, 1fr\)\)/);
});

test("PPOB keeps the original mobile social panel and shared desktop social layout", () => {
  assert.match(ppobPage, /class="bottom-social-bar ppob-social-bar"/);
  assert.match(ppobStyles, /grid-template-columns: repeat\(3, minmax\(0, 1fr\)\)/);
  assert.match(ppobStyles, /social-mobile-heading/);
  assert.doesNotMatch(ppobStyles, /@media\s*\(min-width:\s*641px\)/);
  assert.match(ppobPage, /class="mobile-market-price ppob-market-price"/);
  assert.match(ppobPage, /class="ppob-security-note"/);
});

test("PPOB page keeps the shared greeting, brand header, language switch and bottom navigation", () => {
  for (const id of ["timeGreetingTitle", "timeGreetingSub", "brandSubtitle", "btnLangId", "btnLangEn", "sharedNavigationMount"]) {
    assert.ok(ppobPage.includes('id="' + id + '"'), "Missing shared header element: " + id);
  }
  assert.match(ppobPage, /navigation\.js\?v=/);
  assert.match(ppobScript, /function updateTimeGreeting\(\)/);
  assert.match(ppobScript, /elsglobal_ui_lang_v1/);
  assert.match(ppobScript, /updateMecPrice\(\);[\s\S]*?refreshUsdIdrRate\(\);/);
});

test("PPOB menu has its own page script without loading transaction runtime", () => {
  assert.match(ppobPage, /ppob-page\.js\?v=/);
  assert.doesNotMatch(ppobPage, /app\.js\?v=/);
  assert.doesNotMatch(ppobPage, /ppob-runtime\.js\?v=/);
});

test("homepage and shared navigation route PPOB to the standalone page", () => {
  assert.match(homepage, /requestedView === "services"[\s\S]*?\.\/ppob\.html/);
  assert.match(homepage, /window\.location\.href='\.\/ppob\.html'/);
  assert.match(navigation, /id: "services"[\s\S]*?href: "\.\/ppob\.html"/);
  assert.match(navigation, /endsWith\("\/ppob\.html"\)\) return "services"/);
});
