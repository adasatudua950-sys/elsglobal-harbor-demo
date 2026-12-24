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
