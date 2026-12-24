const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");

const homepage = fs.readFileSync("index.html", "utf8");
const swapPage = fs.readFileSync("swap.html", "utf8");
const navigation = fs.readFileSync("navigation.js", "utf8");
const app = fs.readFileSync("stablecoin-swap-standalone-core.js", "utf8");
const styles = fs.readFileSync("styles.css", "utf8");

const swapOnlyScripts = [
  "stablecoin-swap-domain.js",
  "stablecoin-swap-navigation.js",
  "stablecoin-swap-ui.js",
  "stablecoin-swap-runtime.js"
];

test("homepage does not load swap-only JavaScript or render the swap form", () => {
  for (const file of swapOnlyScripts) {
    assert.doesNotMatch(homepage, new RegExp(file.replaceAll(".", "\\.") + "\\?v="));
  }
  assert.doesNotMatch(homepage, /id=["']stablecoinSwapBox["']/);
});

test("standalone swap page has a splash failsafe independent of shared-app-runtime.js startup", () => {
  assert.match(swapPage, /window\.addEventListener\(["']load["']/);
  assert.match(swapPage, /window\.setTimeout\(dismissSplash, 6000\)/);
  assert.match(swapPage, /splash\.classList\.add\(["']is-hidden["']\)/);
});

test("homepage and standalone swap share the same local-time greeting runtime", () => {
  assert.match(homepage, /id=["\x27]timeGreetingTitle["\x27]/);
  assert.match(swapPage, /id=["\x27]timeGreetingTitle["\x27]/);
  assert.match(app, /function updateTimeGreeting\(\)/);
  assert.match(app, /setInterval\(updateTimeGreeting, 60 \* 1000\)/);
  assert.doesNotMatch(fs.readFileSync("ppob-runtime.js", "utf8"), /function updateTimeGreeting\(/);
});

test("standalone swap page owns the swap form and its required scripts", () => {
  assert.match(swapPage, /id=["']stablecoinSwapBox["']/);
  for (const file of swapOnlyScripts) {
    assert.match(swapPage, new RegExp(file.replaceAll(".", "\\.") + "\\?v="));
  }
});

test("homepage swap calls navigate to the standalone page instead of activating a missing in-page form", () => {
  assert.doesNotMatch(homepage, /selectAppView\(["']swap["']\)/);
  assert.match(homepage, /class=["']explore-primary["'][^>]*href=["']\.\/swap\.html["']/);
  assert.match(homepage, /href=["']\.\/swap\.html["'][^>]*class=["']home-feature-link["']/);
});

test("homepage swap links retain button styling on desktop and mobile", () => {
  assert.ok(styles.includes(".explore-actions .explore-primary{"));
  assert.ok(styles.includes(".home-hero-shell .explore-actions button,.home-hero-shell .explore-actions .explore-primary{"));
  assert.ok(styles.includes(".home-hero-shell .explore-actions .explore-primary{justify-content:center;width:100%;min-height:46px;"));
  assert.ok(styles.includes(".home-feature-link{display:inline-flex"));
});
test("homepage and bottom navigation link to the standalone swap page", () => {
  assert.match(homepage, /href=["']\.\/swap\.html["'][^>]*id=["']cardStablecoin["']/);
  assert.match(navigation, /href: ["']\.\/swap\.html["']/);
  assert.match(navigation, /endsWith\(["']\/swap\.html["']\)/);
});

test("homepage keeps shared application runtime while swap loads its isolated runtime", () => {
  assert.match(homepage, /shared-app-runtime\.js\?v=20261224-standalone1/);
  assert.match(swapPage, /stablecoin-swap-standalone-core\.js\?v=6/);
  assert.doesNotMatch(swapPage, /shared-app-runtime\.js\?v=/);
  for (const page of [homepage, swapPage]) {
    assert.match(page, /navigation\.js\?v=2/);
  }
});

test("swap-only initialization is guarded when the swap form is absent", () => {
  assert.match(app, /const hasStablecoinSwapPage = Boolean\(document\.getElementById\(["']stablecoinSwapBox["']\)\)/);
  assert.match(app, /if \(hasStablecoinSwapPage\) (?:\{|initializeStablecoinSwapDefaults\(\))/);
});


test("PPOB startup work is isolated from standalone swap initialization", () => {
  assert.match(app, /function initializePPOBPage\(\)[\s\S]*?applyUrlCatalogParams\(\)[\s\S]*?seedExistingIncomingHashes\(\)/);
  assert.match(app, /if \(!hasStablecoinSwapPage\) initializePPOBPage\(\)/);
  assert.doesNotMatch(app, /if \(!hasStablecoinSwapPage\) seedExistingIncomingHashes\(\)/);
});

test("homepage-only greeting refresh is not scheduled by the standalone swap page", () => {
  assert.match(app, /function initializePPOBPage\(\)[\s\S]*?setInterval\(updateTimeGreeting, 60 \* 1000\)/);
  assert.doesNotMatch(app, /setInterval\(syncMecPriceByUtc, 60 \* 1000\);\s*setInterval\(updateTimeGreeting/);
});

test("PPOB catalog deep links are ignored on the standalone swap page", () => {
  assert.match(app, /function initializePPOBPage\(\)[\s\S]*?applyUrlCatalogParams\(\)/);
  assert.match(app, /if \(!hasStablecoinSwapPage\) initializePPOBPage\(\)/);
});

test("swap-only runtime is loaded only on the standalone swap page", () => {
  assert.match(swapPage, /stablecoin-swap-runtime\.js\?v=6/);
  assert.doesNotMatch(homepage, /stablecoin-swap-runtime\.js\?v=/);
  assert.doesNotMatch(app, /function updateStablecoinSwapSummary\(/);
  assert.match(fs.readFileSync("stablecoin-swap-runtime.js", "utf8"), /function updateStablecoinSwapSummary\(/);
});


test("shared checkout delegates swap-only labels and payment destination to swap runtime", () => {
  const runtime = fs.readFileSync("stablecoin-swap-runtime.js", "utf8");
  assert.match(runtime, /function getStablecoinDynamicCategoryLabels\(/);
  assert.match(runtime, /function getStablecoinCheckoutPaymentDetails\(/);
  assert.match(app, /getStablecoinDynamicCategoryLabels\(\)/);
  assert.match(app, /getStablecoinCheckoutPaymentDetails\(\)/);
  assert.doesNotMatch(app, /const buyUsesBinanceUid = isBuyStablecoin/);
});

test("swap language refresh remains delegated to the swap runtime without a duplicate shared refresh", () => {
  const runtime = fs.readFileSync("stablecoin-swap-runtime.js", "utf8");
  assert.match(runtime, /function updateStablecoinSwapLanguageUi\(/);
  assert.match(app, /updateStablecoinSwapLanguageUi\(\{ setTxt, setHtml \}\)/);
  assert.doesNotMatch(app, /if \(isStablecoinMode\) updateManualExchangeUi\(\);/);
});

test("swap language switching refreshes all standalone swap labels and guidance", () => {
  const runtime = fs.readFileSync("stablecoin-swap-runtime.js", "utf8");
  assert.match(app, /function setLanguage\(lang\)[\s\S]*?applyLanguageUi\(\)/);
  assert.match(app, /if \(document\.getElementById\(["']stablecoinSwapBox["']\)\)\s*\{\s*updateStablecoinSwapLanguageUi\(\{ setTxt, setHtml \}\);\s*\}/);
  for (const id of ["swapBoxTitle", "lblSelectStablecoin", "lblSwapNetwork", "lblSwapMecInput", "lblDestAddrPrefix", "swapFeeCaption"]) {
    assert.ok(runtime.includes('setTxt("' + id + '"') || runtime.includes('setHtml("' + id + '"'), "Missing translated swap label: " + id);
  }
});

test("swap summary keeps direction-specific networks and hides MEC fee and total rows", () => {
  const runtime = fs.readFileSync("stablecoin-swap-runtime.js", "utf8");
  assert.match(runtime, /isBuy\s*\?\s*\x60BEP-20 \(BSC\)\\nME Network\x60\s*:\s*\x60ME Network\\nBEP-20 \(BSC\)\x60/);
  assert.match(runtime, /toggleRow\("rowSumNetworkFee", false\)/);
  assert.match(runtime, /toggleRow\("rowSumTotalMec", false\)/);
  assert.match(runtime, /calculateStablecoinPayout\(rawMecVal, mecUsd, FIXED_STABLECOIN_MARGIN_RATE\)/);
  assert.match(runtime, /const buyGross = mecUsd > 0 \? buyMecTarget \* mecUsd \/ \(1 - FIXED_STABLECOIN_MARGIN_RATE\) : 0/);
});

test("saved recipient addresses are isolated by direction and payment route", () => {
  const ui = fs.readFileSync("stablecoin-swap-ui.js", "utf8");
  assert.match(ui, /sell: "elsglobal_mec_recipient_bep20_v1"/);
  assert.match(ui, /sellBinanceUid: "elsglobal_mec_recipient_binance_uid_v1"/);
  assert.match(ui, /buy: "elsglobal_mec_recipient_me_v1"/);
  assert.match(ui, /function getMecRecipientNetwork\(\)[\s\S]*?selectedStablecoinDirection === "buy"[\s\S]*?getSellPayoutMethod\(\) === "BINANCE_UID"/);
  assert.match(ui, /function getMecRecipientStorageKey\(\)[\s\S]*?selectedStablecoinDirection === "buy"[\s\S]*?getSellPayoutMethod\(\) === "BINANCE_UID"/);
  assert.match(ui, /function syncSavedMecRecipientAddress\(\)/);
  assert.match(ui, /function toggleSaveMecRecipientAddress\(\)/);
  assert.doesNotMatch(ui, /MEC_SENDER_STORAGE_KEYS|getMecSenderStorageKey|syncSavedMecSenderAddress|toggleSaveMecSenderAddress|stablecoinSenderAddress/);
  assert.doesNotMatch(fs.readFileSync("stablecoin-swap-runtime.js", "utf8"), /syncSavedMecSenderAddress/);
  assert.doesNotMatch(swapPage, /stablecoinSenderAddress|btnSaveMecSenderAddress/);
});

test("standalone swap scripts load domain, UI, runtime, core, and order handler in dependency order", () => {
  const ordered = [
    "stablecoin-swap-domain.js",
    "stablecoin-swap-ui.js",
    "stablecoin-swap-runtime.js",
    "stablecoin-swap-standalone-core.js",
    "stablecoin-swap-orders.js",
    "stablecoin-swap-submit.js"
  ].map((name) => swapPage.indexOf(name + "?v="));
  assert.ok(ordered.every((position) => position >= 0));
  assert.deepEqual(ordered, [...ordered].sort((a, b) => a - b));
});

test("English locale applies all data-en labels and consistent swap terminology", () => {
  const app = fs.readFileSync("shared-app-runtime.js", "utf8");
  const ui = fs.readFileSync("stablecoin-swap-ui.js", "utf8");
  const runtime = fs.readFileSync("stablecoin-swap-runtime.js", "utf8");
  assert.match(app, /querySelectorAll\("\[data-id\]\[data-en\]"\)/);
  assert.match(ui, /MEC \/ Stablecoin Swap/);
  assert.match(app, /TODAY’S MEC PRICE/);
  assert.match(ui, /Submit Swap Order/);
  assert.match(runtime, /MEC Receiving Network/);
  assert.match(ui, /Binance UID \(Internal Transfer\)/);
  assert.match(runtime, /When buying MEC, your receiving address must use/);
  assert.match(runtime, /When selling MEC, your USDT\/USDC receiving address must use/);
});

test("swap direction locks the sender and recipient network to the correct chain", () => {
  const ui = fs.readFileSync("stablecoin-swap-ui.js", "utf8");
  assert.match(ui, /function setExchangeDirection\(direction\)[\s\S]*?selectedStablecoinDirection === "buy"[\s\S]*?netInput\.value = "ME Network \(MEC\)"[\s\S]*?netInput\.value = "BEP-20 \(BSC\)"/);
  const runtime = fs.readFileSync("stablecoin-swap-runtime.js", "utf8");
  assert.match(runtime, /function enforceActiveSwapNetwork\(\)[\s\S]*?if \(selectedStablecoinDirection === "buy"\) return "ME Network \(MEC\)"[\s\S]*?const currentNet = DEFAULT_STABLECOIN_NETWORK/);
});

test("swap startup initialization is owned by the standalone swap runtime", () => {
  const runtime = fs.readFileSync("stablecoin-swap-runtime.js", "utf8");
  assert.match(runtime, /function initializeStablecoinSwapDefaults\(/);
  assert.match(runtime, /function finalizeStablecoinSwapInitialization\(/);
  assert.match(app, /if \(hasStablecoinSwapPage\) \{[\s\S]*?initializeStablecoinSwapDefaults\(\)/);
  assert.match(app, /if \(hasStablecoinSwapPage\) finalizeStablecoinSwapInitialization\(\)/);
  assert.doesNotMatch(app, /syncSavedMecRecipientAddress\(\);/);
  assert.doesNotMatch(app, /syncSavedMecSenderAddress\(\);/);
});


test("standalone swap loads its order handler statically without a runtime loader", () => {
  const runtime = fs.readFileSync("stablecoin-swap-runtime.js", "utf8");
  assert.match(swapPage, /stablecoin-swap-standalone-core\.js\?v=6[\s\S]*?stablecoin-swap-orders\.js\?v=8/);
  assert.match(runtime, /async function processStablecoinSwapPayment\(/);
  assert.match(runtime, /typeof processManualExchangeOrder !== "function"/);
  assert.doesNotMatch(runtime, /function loadStablecoinSwapOrders\(/);
  assert.doesNotMatch(runtime, /createElement\(["']script["']\)/);
  assert.match(runtime, /await processManualExchangeOrder\(\)/);
});


test("manual swap receipt starts automatic Sheets status polling without opening history", () => {
  const orders = fs.readFileSync("stablecoin-swap-orders.js", "utf8");
  assert.match(orders, /saveOrderToHistory\(orderRecord\);[\s\S]*?currentOrderContext = orderRecord;[\s\S]*?showReceipt\(orderRecord\);[\s\S]*?startOrderStatusPolling\(orderId\);/);
  assert.match(app, /statusPollTimer = setInterval\(checkOnce, 5000\)/);
});

test("PPOB checkout and incoming MEC watcher remain in the shared application", () => {
  assert.ok(app.includes("function startIncomingMecWatcher("));
  assert.ok(app.includes("function processPayment("));
  assert.ok(app.includes("sendOrderToGoogleSheets(sheetsPayload)"));
  assert.ok(app.includes("startOrderStatusPolling(orderId)"));
  assert.ok(app.includes("processStablecoinSwapPayment()"));
});

test("PPOB catalog is available on its standalone page after extraction", () => {
  const ppobPage = fs.readFileSync("ppob.html", "utf8");
  for (const path of ["pulsa.html", "paket-data.html", "token-listrik.html", "dompet-digital.html", "beli-mec-rupiah.html"]) {
    assert.ok(ppobPage.includes('href="./' + path + '"'), "Missing PPOB destination: " + path);
  }
  assert.match(homepage, /requestedView === "services"[\s\S]*?\.\/ppob\.html/);
});
test("retired Testnet faucet verifier is not retained in the shared application", () => {
  assert.ok(!app.includes("verifyMecFaucetSwapOnTestnet"));
  assert.ok(!app.includes("TESTNET_FAUCET_ADDRESS"));
});

test("resetting an order preserves standalone swap mode and does not start the PPOB watcher", () => {
  assert.match(app, /function resetOrderForm\(\)[\s\S]*?const isStandaloneSwapPage = Boolean\(swapBox\)[\s\S]*?isStablecoinMode = isStandaloneSwapPage[\s\S]*?setCheckoutPlacement\(isStandaloneSwapPage\)[\s\S]*?if \(!isStandaloneSwapPage\) startIncomingMecWatcher\(\)/);
  assert.match(app, /if \(!isStandaloneSwapPage\) resetIncomingWatcherBaseline\(\)/);
});

test("closing or leaving the standalone swap page returns to the homepage PPOB or Explore route", () => {
  const swapNavigation = fs.readFileSync("stablecoin-swap-navigation.js", "utf8");
  assert.match(swapNavigation, /endsWith\(["']\/swap\.html["']\)[\s\S]*?window\.location\.href = ["']\.\/index\.html["']/);
  assert.match(app, /function returnToPPOBMenu\(\)[\s\S]*?endsWith\(["']\/swap\.html["']\)[\s\S]*?window\.location\.href = ["']\.\/index\.html\?view=services["']/);
});

test("standalone swap page starts in swap mode without starting the PPOB incoming watcher", () => {
  assert.match(app, /let isStablecoinMode = Boolean\(document\.getElementById\(["']stablecoinSwapBox["']\)\)/);
  assert.match(app, /function setPaymentMethod\(\)[\s\S]*?if \(isStablecoinMode\)[\s\S]*?startIncomingMecWatcher\(\)/);
});


test("shared local-time greeting runs on both pages without loading PPOB runtime on swap", () => {
  assert.match(homepage, /ppob-runtime\.js\?v=1/);
  assert.doesNotMatch(swapPage, /ppob-runtime\.js\?v=/);
  assert.match(app, /function updateTimeGreeting\(/);
  assert.match(app, /updateTimeGreeting\(\)/);
  assert.doesNotMatch(fs.readFileSync("ppob-runtime.js", "utf8"), /function updateTimeGreeting\(/);
});

test("PPOB e-wallet classification is isolated from the standalone swap page", () => {
  assert.doesNotMatch(app, /function isEwalletProduct\(/);
  assert.match(app, /function getDynamicCategoryLabels\([\s\S]*?if \(isStablecoinMode\) return getStablecoinDynamicCategoryLabels\(\);[\s\S]*?isEwalletProduct\(/);
  assert.match(fs.readFileSync("ppob-runtime.js", "utf8"), /function isEwalletProduct\(/);
  assert.match(homepage, /ppob-runtime\.js\?v=1/);
  assert.doesNotMatch(swapPage, /ppob-runtime\.js\?v=/);
});


test("PPOB catalog URL cleanup helper is isolated from the standalone swap page", () => {
  assert.doesNotMatch(app, /function cleanUrlQueryParams\(/);
  assert.match(app, /function applyUrlCatalogParams\([\s\S]*?cleanUrlQueryParams\(\);/);
  assert.match(fs.readFileSync("ppob-runtime.js", "utf8"), /function cleanUrlQueryParams\(/);
  assert.match(homepage, /ppob-runtime\.js\?v=1/);
  assert.doesNotMatch(swapPage, /ppob-runtime\.js\?v=/);
});


test("PPOB runtime is loaded only on the homepage and before the shared application", () => {
  assert.match(homepage, /ppob-runtime\.js\?v=1/);
  assert.doesNotMatch(swapPage, /ppob-runtime\.js\?v=/);
  assert.ok(homepage.indexOf("ppob-runtime.js?v=") < homepage.indexOf("shared-app-runtime.js?v="));
});

test("PPOB-only runtime helpers are not duplicated in the shared application", () => {
  const ppobRuntime = fs.readFileSync("ppob-runtime.js", "utf8");
  assert.doesNotMatch(ppobRuntime, /function updateTimeGreeting\(/);
  assert.match(ppobRuntime, /function isEwalletProduct\(/);
  assert.match(ppobRuntime, /function cleanUrlQueryParams\(/);
  assert.match(app, /function updateTimeGreeting\(/);
  assert.doesNotMatch(app, /function isEwalletProduct\(/);
  assert.doesNotMatch(app, /function cleanUrlQueryParams\(/);
});

test("standalone swap page keeps only the hidden checkout placement anchor, not PPOB menu cards", () => {
  assert.match(swapPage, /<div id="serviceMenuSection" class="field" aria-hidden="true"><\/div>/);
  assert.doesNotMatch(swapPage, /class="menu-card(?:\s|")/);
  assert.doesNotMatch(swapPage, /(?:pulsa\.html|paket-data\.html|token-listrik\.html|dompet-digital\.html|beli-mec-rupiah\.html)/);
  assert.match(app, /const serviceSection = document\.getElementById\(["']serviceMenuSection["']\)/);
  assert.match(app, /if \(!serviceSection \|\| !activeArea\) return/);
});


test("standalone swap page excludes homepage Explore and PPOB disclaimer but retains shared greeting and ecosystem identity", () => {
  assert.doesNotMatch(swapPage, /id=["']exploreHomePanel["']/);
  assert.doesNotMatch(swapPage, /id=["']communityDisclaimer["']/);
  assert.match(swapPage, /class=["']greeting-block["']/);
  assert.match(swapPage, /id=["']timeGreetingTitle["']/);
  assert.match(swapPage, /id=["']desktopBrandHighlights["']/);
  assert.match(swapPage, /SATU EKOSISTEM DIGITAL/);
  assert.match(swapPage, /Lebih mudah, dalam satu tempat\./);
  assert.match(swapPage, /<b>MEC<\/b>/);
  assert.match(swapPage, /<b>PPOB<\/b>/);
  assert.match(swapPage, /data-id=["']Praktis["']/);
  assert.ok(swapPage.includes('<p id="brandSubtitle">Layanan Digital, PPOB &amp; Penukaran MEC</p>'));
  assert.match(swapPage, /class=["']top-status-header["'][^>]*aria-label=["']Salam waktu lokal["']/);
});

test("standalone swap back button navigates directly to the homepage", () => {
  assert.match(swapPage, /id=["']workspaceBackButton["'][^>]*onclick=["']window\.location\.href=['"]\.\/index\.html['"]/);
  assert.doesNotMatch(swapPage, /id=["']workspaceBackButton["'][^>]*selectAppView\(['"]explore['"]\)/);
});


test("standalone swap payment labels have complete English translations", () => {
  assert.match(swapPage, /data-id="Metode penerimaan USDT" data-en="USDT Payout Method"/);
  const swapUi = fs.readFileSync("stablecoin-swap-ui.js", "utf8");
  assert.match(swapUi, /currentLang === "en" \? "MEC payment address \(ME Network\)" : "Alamat pembayaran MEC \(ME Network\)"/);
  assert.match(swapPage, /stablecoin-swap-ui\.js\?v=2/);
});

test("Indonesian swap payout route labels do not recurse during UI initialization", () => {
  const swapUi = fs.readFileSync("stablecoin-swap-ui.js", "utf8");
  assert.ok(swapUi.includes('return value === "BINANCE_UID" ? "Binance UID (Transfer internal)" : "Wallet BEP-20 (On-chain)";'));
  assert.ok(!swapUi.includes("return getSellPayoutRouteLabel(value);"));
  assert.ok(swapPage.includes('id="payBtn" class="btn-primary" type="button"'));
  assert.doesNotMatch(swapPage, /id=["\']payBtn["\'][^>]*onclick=/);
  assert.doesNotMatch(app, /swapSubmitButton\.addEventListener\("click"/);
  assert.doesNotMatch(app, /swapSubmitBound/);
  assert.ok(app.includes("await processStablecoinSwapPayment();"));
});


test("standalone swap uses an independent external submit controller", () => {
  const submitController = fs.readFileSync("stablecoin-swap-submit.js", "utf8");
  assert.match(swapPage, /stablecoin-swap-submit\.js\?v=2/);
  assert.doesNotMatch(swapPage, /id=["']payBtn["'][^>]*onclick=/);
  assert.match(submitController, /document\.addEventListener\(["']click["']/);
  assert.match(submitController, /event\.stopImmediatePropagation\(\)/);
  assert.match(submitController, /window\.processPayment\(\)/);
  assert.match(submitController, /button\.dataset\.submitting/);
});

test("swap order submission derives sender network from its selected payment route", () => {
  const orders = fs.readFileSync("stablecoin-swap-orders.js", "utf8");
  assert.ok(orders.includes('const paymentNetwork = isBuy'));
  assert.ok(orders.includes(': "ME Network (MEC)";'));
  assert.ok(orders.includes("const senderNetwork = paymentNetwork;"));
  assert.ok(!orders.includes("getMecSenderNetwork("));
});


test("manual MEC swap orders stay in the admin-review flow without Mainnet hash classification", () => {
  const orders = fs.readFileSync("stablecoin-swap-orders.js", "utf8");
  assert.doesNotMatch(orders, /markTxHashAsUsed\\(txHash, ["']mainnet["']\\)/);
  assert.match(orders, /verificationStatus: ["']PENDING_ADMIN_REVIEW["']/);
  assert.match(orders, /orderStatus: ["']MENUNGGU_VERIFIKASI["']/);
  assert.match(orders, /isVerifiedOnChain: false/);
  assert.match(orders, /MEC manual exchange order recording failed:/);
});

test("standalone swap core excludes unreferenced legacy navigation and testnet helpers", () => {
  for (const name of [
    "handleComingSoonClick",
    "verifyTestnetTxHashOnChain",
    "verifyMainnetTxHashOnChain",
    "syncTxHashFromMepass",
    "syncTxHashFromJalur2",
    "pasteJalur2TxHash",
    "generateTestnetDemoHash",
    "copyTextValue",
    "loadCachedUsdIdr",
    "openMobileNavMec",
    "selectAppView"
  ]) {
    assert.doesNotMatch(app, new RegExp("function\\s+" + name + "\\s*\\("), "Unexpected unused legacy helper: " + name);
  }
});

test("standalone swap does not load app.js or use the homepage view router", () => {
  assert.doesNotMatch(swapPage, /src=["']\.\/app\.js\?v=/);
  assert.match(swapPage, /stablecoin-swap-standalone-core\.js\?v=/);
  assert.doesNotMatch(swapPage, /shared-app-runtime\.js\?v=/);
  assert.match(swapPage, /activateStablecoinMode\(\)/);
  assert.doesNotMatch(swapPage, /selectAppView\(/);
});
