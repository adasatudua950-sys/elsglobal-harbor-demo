/* ElsGlobal site-wide update monitor.
 * Lightweight checks; never interrupts active forms or transactions.
 */
(() => {
  "use strict";
  const CHECK_INTERVAL_MS = 10 * 60 * 1000;
  const CHECK_DELAY_MS = 15000;
  const SHARED_FILES = ["./shared-app-runtime.js", "./navigation.js", "./styles.css", "./navigation.css"];
  let baseline = null;
  let pendingUpdate = false;
  let checking = false;
  const loadedBuild = document.querySelector('meta[name="elsglobal-build"]')?.content || "";

  function cacheBustedUrl(path, key) {
    const url = new URL(path, window.location.href);
    url.searchParams.set(key, String(Date.now()));
    return url.href;
  }

  async function fingerprint(path) {
    const url = cacheBustedUrl(path, "__els_update_check");
    const response = await fetch(url, {
      method: "HEAD",
      cache: "no-store",
      credentials: "same-origin",
      headers: { "Cache-Control": "no-cache" }
    });
    if (!response.ok) throw new Error("update_check_http_" + response.status);
    const etag = response.headers.get("ETag") || "";
    const modified = response.headers.get("Last-Modified") || "";
    const length = response.headers.get("Content-Length") || "";
    if (etag || modified || length) return [etag, modified, length].join("|");

    const bodyResponse = await fetch(url, {
      cache: "no-store",
      credentials: "same-origin",
      headers: { "Cache-Control": "no-cache" }
    });
    if (!bodyResponse.ok) throw new Error("update_check_http_" + bodyResponse.status);
    const body = await bodyResponse.text();
    if (window.crypto?.subtle && window.TextEncoder) {
      const digest = await window.crypto.subtle.digest("SHA-256", new TextEncoder().encode(body));
      return Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, "0")).join("");
    }
    let hash = 2166136261;
    for (let i = 0; i < body.length; i++) {
      hash ^= body.charCodeAt(i);
      hash = Math.imul(hash, 16777619);
    }
    return (hash >>> 0).toString(16);
  }

  async function readPublishedPage() {
    const response = await fetch(cacheBustedUrl(window.location.pathname, "__els_build_check"), {
      cache: "no-store",
      credentials: "same-origin",
      headers: { "Cache-Control": "no-cache" }
    });
    if (!response.ok) throw new Error("build_check_http_" + response.status);
    const html = await response.text();
    const parsed = new DOMParser().parseFromString(html, "text/html");
    return {
      build: parsed.querySelector('meta[name="elsglobal-build"]')?.content || "",
      html
    };
  }

  async function readSnapshot() {
    const [assets, page] = await Promise.all([
      Promise.all(SHARED_FILES.map(fingerprint)),
      readPublishedPage()
    ]);
    return { fingerprint: assets.join(":"), build: page.build, html: page.html };
  }

  function hasActiveWork() {
    const active = document.activeElement;
    if (active && /^(INPUT|TEXTAREA|SELECT)$/.test(active.tagName)) return true;
    if (document.body.classList.contains("catalog-checkout-active")) return true;
    const modal = document.getElementById("elsModalOverlay");
    if (modal && modal.classList.contains("show")) return true;
    return Array.from(document.querySelectorAll("input,textarea,select")).some(field => {
      if (field.disabled || field.readOnly || field.type === "hidden" || field.getClientRects().length === 0) return false;
      if (field.type === "checkbox" || field.type === "radio") return field.checked;
      return String(field.value || "").trim().length > 0;
    });
  }

  function applyWhenSafe() {
    if (!pendingUpdate || document.visibilityState !== "visible" || hasActiveWork()) return;
    window.location.reload();
  }

  async function checkForUpdate() {
    if (checking || document.visibilityState !== "visible") return;
    checking = true;
    try {
      const snapshot = await readSnapshot();
      if (baseline === null) {
        baseline = snapshot;
      } else if (
        snapshot.fingerprint !== baseline.fingerprint ||
        snapshot.build !== baseline.build ||
        snapshot.html !== baseline.html
      ) {
        pendingUpdate = true;
      }
      if (snapshot.build && loadedBuild && snapshot.build !== loadedBuild) pendingUpdate = true;
      applyWhenSafe();
    } catch (_) {
      // Network errors never interrupt the current page or checkout.
    } finally {
      checking = false;
    }
  }

  window.setTimeout(checkForUpdate, CHECK_DELAY_MS);
  window.setInterval(checkForUpdate, CHECK_INTERVAL_MS);
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") checkForUpdate();
    applyWhenSafe();
  });
  window.addEventListener("focus", () => {
    checkForUpdate();
    applyWhenSafe();
  });
  window.addEventListener("pageshow", applyWhenSafe);
})();
