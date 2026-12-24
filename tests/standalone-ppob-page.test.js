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

test("PPOB brand header and desktop return button match the Swap workspace", () => {
  const swapPage = fs.readFileSync("swap.html", "utf8");
  const extract = source => {
    const start = source.indexOf('<div class="desktop-brand-highlights"');
    const end = source.indexOf('      </div>\n    </div>', start) + '      </div>\n    </div>'.length;
    return source.slice(start, end).replaceAll("&amp;", "&");
  };
  assert.equal(extract(ppobPage), extract(swapPage));
  assert.match(ppobPage, /id="workspaceBackButton" class="workspace-back-button"/);
  assert.match(ppobPage, /Kembali ke Beranda/);
  assert.match(ppobStyles, /\.ppob-page-container > \.workspace-back-button[\s\S]*?grid-row: 2/);
  assert.match(ppobStyles, /#kasirCard[\s\S]*?grid-row: 3/);
  assert.match(ppobStyles, /#accountInfoCard[\s\S]*?grid-row: 3/);
  assert.match(ppobStyles, /@media \(max-width: 900px\)[\s\S]*?workspace-back-button \{ grid-row: 2 !important; \}/);
  assert.ok(ppobPage.indexOf('id="workspaceBackButton"') < ppobPage.indexOf('<div class="grid">'), "Return-to-home button must precede all PPOB cards, like Swap");
  assert.match(ppobStyles, /#kasirCard \{ grid-row: 3 !important; \}/);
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
  assert.match(ppobPage, /id="rateSourceBadge">USD-IDR: Kurs Pusat Bank Indonesia/);
  assert.ok(ppobPage.indexOf('id="rateSourceBadge"') > ppobPage.indexOf('id="kasirHeadingText"'), "USD-IDR source badge must appear to the right of the Kasir Digital heading");
  assert.match(ppobPage, /id="serviceMenuSection"/);
  assert.match(ppobPage, /class="service-grid"/);
  assert.match(sharedStyles, /\.service-grid \{[\s\S]*?grid-template-columns: repeat\(2, minmax\(0, 1fr\)\)/);
  assert.match(sharedStyles, /body\[data-app-view="services"\] #serviceMenuSection \.service-grid/);
  assert.match(sharedStyles, /grid-template-columns: repeat\(3, minmax\(0, 1fr\)\) !important/);
  assert.match(ppobStyles, /\.ppob-page-container > \.mobile-market-price[\s\S]*?grid-template-columns: repeat\(2, minmax\(0, 1fr\)\)/);
});

test("PPOB displays the same network parameters and live MEC/USD-IDR rate section as Swap", () => {
  const swapPage = fs.readFileSync("swap.html", "utf8");
  const kasirStart = ppobPage.indexOf('<div class="card" id="kasirCard">');
  const securityNote = ppobPage.indexOf('<p class="ppob-security-note">');
  const networkPanel = ppobPage.indexOf('<section id="accountInfoCard"');
  assert.ok(securityNote > kasirStart && securityNote < networkPanel, "Security note must sit inside the left service card, before the Network & Rates panel");
  assert.ok(ppobPage.slice(kasirStart, securityNote).includes('id="cardComingSoon"'), "Security note must appear after all six service cards");
  assert.match(ppobStyles, /#kasirCard \{[\s\S]*?grid-column: 1/);
  assert.match(ppobStyles, /#accountInfoCard \{[\s\S]*?grid-column: 2/);
  assert.match(ppobStyles, /\.ppob-page-container > \.mobile-market-price[\s\S]*?grid-row: 3/);
  assert.match(ppobStyles, /\.ppob-page-container > \.bottom-social-bar[\s\S]*?grid-row: 4/);
  assert.match(ppobStyles, /\.ppob-page-container > \.bottom-social-bar \{[\s\S]*?display: flex !important/);
  assert.doesNotMatch(ppobPage, /ppob-main-layout/);
  assert.match(ppobPage, /<p class="ppob-security-note">[\s\S]*?<section class="mobile-market-price"[\s\S]*?<\/section>\s*<nav class="bottom-social-bar"/);
  assert.match(ppobStyles, /\.ppob-page-container > \.mobile-market-price,[\s\S]*?grid-column: 1 \/ -1/);


  assert.match(ppobStyles, /grid-template-columns: minmax\(0, 1\.25fr\) minmax\(320px, 0\.75fr\)/);
  assert.match(ppobStyles, /#accountInfoCard \{[\s\S]*?grid-column: 2/);
  assert.match(ppobStyles, /@media \(max-width: 900px\)[\s\S]*?grid-template-columns: minmax\(0, 1fr\)/);
  assert.match(ppobPage, /<section id="accountInfoCard" class="card ppob-network-panel">/);
  for (const id of ["netParamsHeading", "netParamsDesc", "mecDailyIdrValue", "mecDailyDateLabel", "usdIdrOverride", "rateLastSyncText", "mainnetGroupTitle", "mainnetChainId", "mainnetExplorerUrl", "linkMainnetPortal", "linkMainnetBridge", "mainnetCommunityLink", "symbol"]) {
    assert.ok(ppobPage.includes('id="' + id + '"'), "Missing network/rate field: " + id);
    assert.ok(swapPage.includes('id="' + id + '"'), "Swap reference is missing field: " + id);
  }
  assert.match(ppobScript, /BASE_UTC_MIDNIGHT/);
  assert.match(ppobScript, /FIXED_MEC_BASE_USD = 9\.98/);
  assert.match(ppobScript, /FIXED_MEC_DAILY_STEP = 0\.01/);
  assert.match(ppobScript, /elsglobal_usd_idr_cache_v5/);
  assert.match(ppobScript, /BI_CURRENT/);
  assert.match(ppobScript, /BI_STALE/);
  assert.match(ppobScript, /BI_FALLBACK/);
  assert.match(ppobScript, /applyNetworkParamsLanguage/);
  assert.match(ppobScript, /loadCachedUsdIdr\(\)/);
  assert.match(ppobScript, /refreshUsdIdrRate\(\)/);
});

test("PPOB bottom price and social markup match the Swap page exactly", () => {
  const swapPage = fs.readFileSync("swap.html", "utf8");
  const extract = (source, pattern) => source.match(pattern)?.[0] || "";
  assert.equal(extract(ppobPage, /<section class="mobile-market-price"[\s\S]*?<\/section>/), extract(swapPage, /<section class="mobile-market-price"[\s\S]*?<\/section>/));
  assert.equal(extract(ppobPage, /<nav class="bottom-social-bar"[\s\S]*?<\/nav>/), extract(swapPage, /<nav class="bottom-social-bar"[\s\S]*?<\/nav>/));
  assert.doesNotMatch(ppobStyles, /ppob-social-bar|social-mobile-heading/);
  assert.match(ppobStyles, /@media \(min-width: 1024px\)[\s\S]*?bottom-social-bar[\s\S]*?flex-direction: row/);
  assert.match(ppobStyles, /bottom-social-bar \.social-row-top,[\s\S]*?display: contents/);
  assert.match(ppobStyles, /bottom-social-bar > \.social-row-bottom > a\.social-pill[\s\S]*?flex-direction: row/);
  assert.match(ppobStyles, /@media \(max-width: 900px\)[\s\S]*?bottom-social-bar \{ grid-row: 6; \}/);
  assert.match(ppobStyles, /@media \(max-width: 900px\)[\s\S]*?bottom-social-bar \{ grid-row: 6 !important; \}/);

});

test("PPOB greeting header and time-based greeting behavior match the MEC-USDT Swap page", () => {
  const swapPage = fs.readFileSync("swap.html", "utf8");
  const header = source => source.match(/<!-- Local time greeting & language selector -->[\s\S]*?<\/header>/)?.[0] || "";
  assert.equal(header(ppobPage), header(swapPage), "PPOB greeting header and language buttons must match Swap exactly");
  assert.match(ppobPage, /onclick="setLanguage\('id'\)"/);
  assert.match(ppobPage, /onclick="setLanguage\('en'\)"/);
  assert.match(ppobScript, /hour >= 11 && hour < 15/);
  assert.match(ppobScript, /hour >= 15 && hour < 18/);
  assert.match(ppobScript, /hour >= 18 \|\| hour < 4/);
  assert.match(ppobScript, /fa-solid fa-sun/);
  assert.match(ppobScript, /fa-solid fa-cloud-sun/);
  assert.match(ppobScript, /fa-solid fa-moon/);
  assert.match(ppobScript, /classList\.toggle\("is-malam", isMalam\)/);
  assert.match(ppobScript, /Awali pagi dengan langkah ringan/);
  assert.match(ppobScript, /Start your day with ease/);
});

test("PPOB page keeps the shared greeting, brand header, language switch and bottom navigation", () => {
  for (const id of ["timeGreetingTitle", "timeGreetingSub", "brandSubtitle", "btnLangId", "btnLangEn", "sharedNavigationMount"]) {
    assert.ok(ppobPage.includes('id="' + id + '"'), "Missing shared header element: " + id);
  }
  assert.match(ppobPage, /navigation\.js\?v=/);
  assert.match(ppobScript, /function updateTimeGreeting\(\)/);
  assert.match(ppobScript, /elsglobal_ui_lang_v1/);
  assert.match(ppobScript, /BASE_UTC_MIDNIGHT/);
  assert.match(ppobScript, /FIXED_MEC_BASE_USD = 9.98/);
  assert.match(ppobScript, /FIXED_MEC_DAILY_STEP = 0.01/);
  assert.match(ppobScript, /mobileMecPriceUsd/);
  assert.match(ppobScript, /refreshUsdIdrRate\(\);/);
});

test("PPOB English mode translates all visible service cards, header, social bar, and network labels", () => {
  const required = [
    "Digital Services, PPOB & MEC Redemption",
    "ElsGlobal Digital Cashier",
    "Sell MEC for IDR",
    "Redeem MEC for mobile credit",
    "Data Packages",
    "Electricity Tokens",
    "Execution Mode",
    "Bank Indonesia Central Rate",
    "Connect with ElsGlobal",
    "Follow our official channels"
  ];
  for (const phrase of required) assert.ok(ppobScript.includes(phrase), "Missing English PPOB translation: " + phrase);
  assert.match(ppobScript, /function applyPPOBHeaderAndMenuLanguage\(\)/);
  assert.match(ppobScript, /TODAY’S MEC PRICE/);
  assert.match(ppobScript, /Merchant Wallet Address/);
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
