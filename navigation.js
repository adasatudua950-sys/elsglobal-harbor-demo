(function () {
  "use strict";
  const NAV_ITEMS = [
    { id: "explore", icon: "fa-compass", labelId: "Explore", labelEn: "Explore", href: "./index.html" },
    { id: "swap", icon: "fa-arrows-rotate", labelId: "MEC ↔ USDT/USDC", labelEn: "MEC ↔ USDT/USDC", labelMobileId: "MEC USDT", labelMobileEn: "MEC USDT", href: "./swap.html" },
    { id: "services", icon: "fa-grid-2", labelId: "MEC IDR", labelEn: "MEC IDR", href: "./ppob.html" },
    { id: "history", icon: "fa-clock-rotate-left", labelId: "Riwayat", labelEn: "History", href: "./history.html" },
    { id: "account", icon: "fa-user", labelId: "Informasi", labelEn: "Information", href: "./informasi.html" }
  ];
  function currentView() {
    const requested = new URLSearchParams(window.location.search).get("view");
    if (NAV_ITEMS.some(item => item.id === requested)) return requested;
    if (window.location.pathname.toLowerCase().endsWith("/swap.html")) return "swap";
    if (window.location.pathname.toLowerCase().endsWith("/ppob.html")) return "services";
    if (window.location.pathname.toLowerCase().endsWith("/informasi.html")) return "account";
    if (window.location.pathname.toLowerCase().endsWith("/history.html")) return "history";
    return /beli-mec-rupiah\.html$/i.test(window.location.pathname) ? "services" : "explore";
  }
  function render() {
    const mount = document.getElementById("sharedNavigationMount");
    if (!mount) return;
    const active = currentView();
    mount.innerHTML = '<nav class="mobile-bottom-nav" id="mobileBottomNav" aria-label="Navigasi utama">' +
      NAV_ITEMS.map(item => {
        const selected = item.id === active;
        return '<button type="button" class="mobile-nav-item' + (selected ? ' is-active' : '') +
          '" data-nav="' + item.id + '" aria-label="' + item.labelId + '"' +
          (selected ? ' aria-current="page"' : '') + '>' +
          '<i class="fa-solid ' + item.icon + '" aria-hidden="true"></i>' +
          (item.labelMobileId ? '<span class="nav-label-desktop" data-id="' + item.labelId + '" data-en="' + item.labelEn + '">' + item.labelId + '</span><span class="nav-label-mobile" data-id="' + item.labelMobileId + '" data-en="' + item.labelMobileEn + '">' + item.labelMobileId + '</span>' : '<span data-id="' + item.labelId + '" data-en="' + item.labelEn + '">' + item.labelId + '</span>') +
          '</button>';
      }).join("") + '</nav>';
    const nav = mount.querySelector("#mobileBottomNav");
    nav.addEventListener("click", function (event) {
      const button = event.target.closest(".mobile-nav-item");
      if (!button) return;
      const item = NAV_ITEMS.find(entry => entry.id === button.dataset.nav);
      if (!item) return;
      const pathname = window.location.pathname.toLowerCase();
      const isHomePage = pathname === "/" || pathname.endsWith("/index.html");
      // Standalone pages do not contain the Explore workspace. Always return
      // to the homepage before trying to switch to a homepage-only view.
      if (item.id === "swap" || item.id === "services" || item.id === "account" || item.id === "history" || !isHomePage) {
        window.location.href = item.href;
        return;
      }
      if (typeof window.selectAppView === "function") {
        window.selectAppView(item.id, button);
        nav.querySelectorAll(".mobile-nav-item").forEach(node => {
          const selected = node === button;
          node.classList.toggle("is-active", selected);
          if (selected) node.setAttribute("aria-current", "page");
          else node.removeAttribute("aria-current");
        });
      } else {
        window.location.href = item.href;
      }
    });
    if (typeof window.applyLanguageUi === "function") window.applyLanguageUi();
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", render, { once: true });
  else render();
})();
