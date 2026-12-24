const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");

const ppobPage = fs.readFileSync("ppob.html", "utf8");
const ppobScript = fs.readFileSync("ppob-page.js", "utf8");
const ppobStyles = fs.readFileSync("ppob-page.css", "utf8");
const homepage = fs.readFileSync("index.html", "utf8");
const navigation = fs.readFileSync("navigation.js", "utf8");

test("standalone PPOB page exposes all five existing Rupiah service destinations", () => {
  for (const path of ["pulsa.html", "paket-data.html", "token-listrik.html", "dompet-digital.html", "beli-mec-rupiah.html"]) {
    assert.ok(ppobPage.includes('href="./' + path + '"'), "Missing service link: " + path);
  }
});

test("PPOB menu preserves the six original homepage services, including the Coming Soon card", () => {
  assert.equal((ppobPage.match(/class="ppob-service-card(?:\\s|")/g) || []).length, 6);
  for (const path of ["beli-mec-rupiah.html", "dompet-digital.html", "pulsa.html", "paket-data.html", "token-listrik.html"]) {
    assert.ok(ppobPage.includes('href="./' + path + '"'), "Missing service link: " + path);
  }
  assert.match(ppobPage, /ppob-service-card-coming-soon/);
  assert.match(ppobPage, /Layanan Berikutnya/);
});

test("PPOB desktop and mobile layouts preserve the previous card presentation", () => {
  assert.match(ppobStyles, /grid-template-columns:repeat\\(2,minmax\\(0,1fr\\)\\)/);
  assert.match(ppobStyles, /@media\\(max-width:640px\\)/);
  assert.match(ppobStyles, /grid-template-columns:minmax\\(0,1fr\\)/);
  assert.match(ppobStyles, /min-height:54px/);
  assert.match(ppobStyles, /flex-direction:row/);
  assert.match(ppobStyles, /ppob-service-copy small\\{display:none\\}/);
});

test("PPOB directory reuses the original homepage menu markup and responsive styles", () => {
  assert.match(ppobPage, /id="serviceMenuSection"/);
  assert.match(ppobPage, /class="service-grid"/);
  assert.equal((ppobPage.match(/class="menu-card(?:\\s|")/g) || []).length, 6);
  assert.match(ppobPage, /id="cardComingSoon"/);
  assert.match(ppobStyles, /shared styles\\.css owns the original desktop and mobile card dimensions/);
  assert.match(ppobStyles, /grid-template-columns:repeat\\(2,minmax\\(0,1fr\\)\\)/);
});

test("PPOB page keeps the shared greeting, brand header, language switch and bottom navigation", () => {
  for (const id of ["timeGreetingTitle", "timeGreetingSub", "brandSubtitle", "btnLangId", "btnLangEn", "sharedNavigationMount"]) {
    assert.ok(ppobPage.includes('id="' + id + '"'), "Missing shared header element: " + id);
  }
  assert.match(ppobPage, /navigation\.js\?v=/);
  assert.match(ppobScript, /function updateTimeGreeting\(\)/);
  assert.match(ppobScript, /elsglobal_ui_lang_v1/);
});

test("PPOB menu has its own stylesheet and script without loading transaction runtime", () => {
  assert.match(ppobPage, /ppob-page\.css\?v=/);
  assert.match(ppobPage, /ppob-page\.js\?v=/);
  assert.doesNotMatch(ppobPage, /app\.js\?v=/);
  assert.doesNotMatch(ppobPage, /ppob-runtime\.js\?v=/);
  assert.match(ppobStyles, /\.ppob-service-grid/);
});

test("homepage and shared navigation route PPOB to the standalone page", () => {
  assert.match(homepage, /requestedView === "services"[\s\S]*?\.\/ppob\.html/);
  assert.match(homepage, /window\.location\.href='\.\/ppob\.html'/);
  assert.match(navigation, /id: "services"[\s\S]*?href: "\.\/ppob\.html"/);
  assert.match(navigation, /endsWith\("\/ppob\.html"\)\) return "services"/);
});
