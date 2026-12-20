/* ElsGlobal homepage update monitor.
 * Checks only static site assets; it does not call or modify transaction APIs.
 * Reloads only when the visitor is safely back on Explore with no active form/modal.
 */
(() => {
  "use strict";

  const CHECK_INTERVAL_MS = 60 * 1000;
  const FILES = ["./index.html", "./app.js", "./styles.css"];
  let baseline = null;
  let pendingUpdate = false;
  let checking = false;

  async function fingerprint(path) {
    const url = new URL(path, window.location.href);
    url.searchParams.set("__els_update_check", String(Date.now()));
    const response = await fetch(url.href, {
      method: "HEAD",
      cache: "no-store",
      credentials: "same-origin",
      headers: { "Cache-Control": "no-cache" }
    });
    if (!response.ok) throw new Error("update_check_http_" + response.status);

    const etag = response.headers.get("ETag") || "";
    const modified = response.headers.get("Last-Modified") || "";
    const length = response.headers.get("Content-Length") || "";
    if (etag || modified) return [etag, modified, length].join("|");

    // Fallback for hosts that omit validators on HEAD responses.
    const bodyResponse = await fetch(url.href, {
      cache: "no-store",
      credentials: "same-origin",
      headers: { "Cache-Control": "no-cache" }
    });
    if (!bodyResponse.ok) throw new Error("update_check_http_" + bodyResponse.status);
    const body = await bodyResponse.text();
    if (window.crypto && window.crypto.subtle && window.TextEncoder) {
      const digest = await window.crypto.subtle.digest("SHA-256", new TextEncoder().encode(body));
      return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, "0")).join("");
    }

    let hash = 2166136261;
    for (let i = 0; i < body.length; i += 1) {
      hash ^= body.charCodeAt(i);
      hash = Math.imul(hash, 16777619);
    }
    return (hash >>> 0).toString(16);
  }

  async function readSnapshot() {
    const values = await Promise.all(FILES.map(fingerprint));
    return values.join(":");
  }

  function hasActiveWork() {
    const active = document.activeElement;
    if (active && /^(INPUT|TEXTAREA|SELECT)$/.test(active.tagName)) return true;
    if (document.body.dataset.appView && document.body.dataset.appView !== "explore") return true;
    if (document.body.classList.contains("catalog-checkout-active")) return true;

    const modal = document.getElementById("elsModalOverlay");
    if (modal && modal.classList.contains("show")) return true;

    return Array.from(document.querySelectorAll("input, textarea, select")).some((field) => {
      if (field.disabled || field.readOnly || field.type === "hidden" || field.getClientRects().length === 0) return false;
      if (field.type === "checkbox" || field.type === "radio") return field.checked;
      return String(field.value || "").trim().length > 0;
    });
  }

  function applyWhenSafe() {
    if (!pendingUpdate || document.visibilityState !== "visible" || hasActiveWork()) return;
    window.location.reload();
  }

  const loadedBuild = document.querySelector('meta[name="elsglobal-build"]')?.content || "";

  async function readPublishedBuild() {
    const url = new URL("./index.html", window.location.href);
    url.searchParams.set("__els_build_check", String(Date.now()));
    const response = await fetch(url.href, {
      cache: "no-store",
      credentials: "same-origin",
      headers: { "Cache-Control": "no-cache" }
    });
    if (!response.ok) throw new Error("build_check_http_" + response.status);
    const html = await response.text();
    const parsed = new DOMParser().parseFromString(html, "text/html");
    return parsed.querySelector('meta[name="elsglobal-build"]')?.content || "";
  }

  async function checkForUpdate() {
    if (checking) return;
    checking = true;
    try {
      const [current, publishedBuild] = await Promise.all([
        readSnapshot(),
        readPublishedBuild()
      ]);
      if (baseline === null) {
        baseline = current;
      } else if (current !== baseline) {
        pendingUpdate = true;
      }

      // Also catch a tab that was opened from an older cached index.html.
      if (publishedBuild && publishedBuild !== loadedBuild) {
        pendingUpdate = true;
      }
      applyWhenSafe();
    } catch (_) {
      // Temporary network failures must not affect the page or transaction flow.
    } finally {
      checking = false;
    }
  }

  checkForUpdate();
  window.setInterval(checkForUpdate, CHECK_INTERVAL_MS);
  // Recheck immediately when a visitor returns to the tab. This catches a newly
  // published build without waiting for the next polling interval. The existing
  // applyWhenSafe guard still prevents interrupting forms or active transactions.
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") checkForUpdate();
    else applyWhenSafe();
  });
  window.addEventListener("focus", checkForUpdate);
  window.addEventListener("pageshow", checkForUpdate);
})();
