/* ElsGlobal site-wide update monitor.
 * Checks the current page and shared assets; never interrupts active forms or transactions.
 */
(() => {
  "use strict";
  const CHECK_INTERVAL_MS = 2 * 60 * 1000;
  const CHECK_DELAY_MS = 15000;
  const SHARED_FILES = ["./shared-app-runtime.js", "./navigation.js", "./styles.css", "./navigation.css"];
  let baseline = null;
  let pendingUpdate = false;
  let checking = false;
  const loadedBuild = document.querySelector('meta[name="elsglobal-build"]')?.content || "";

  function currentPageUrl() {
    return new URL(window.location.pathname + window.location.search, window.location.origin);
  }

  async function fingerprint(path) {
    const url = new URL(path, window.location.href);
    url.searchParams.set("__els_update_check", String(Date.now()));
    const response = await fetch(url.href, {method:"HEAD",cache:"no-store",credentials:"same-origin",headers:{"Cache-Control":"no-cache"}});
    if (!response.ok) throw new Error("update_check_http_" + response.status);
    const etag = response.headers.get("ETag") || "";
    const modified = response.headers.get("Last-Modified") || "";
    const length = response.headers.get("Content-Length") || "";
    if (etag || modified) return [etag,modified,length].join("|");
    const bodyResponse = await fetch(url.href,{cache:"no-store",credentials:"same-origin",headers:{"Cache-Control":"no-cache"}});
    if (!bodyResponse.ok) throw new Error("update_check_http_" + bodyResponse.status);
    const body = await bodyResponse.text();
    if (window.crypto?.subtle && window.TextEncoder) {
      const digest = await window.crypto.subtle.digest("SHA-256",new TextEncoder().encode(body));
      return Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,"0")).join("");
    }
    let hash=2166136261;
    for(let i=0;i<body.length;i++){hash^=body.charCodeAt(i);hash=Math.imul(hash,16777619);}
    return (hash>>>0).toString(16);
  }

  async function readPublishedBuild() {
    const url=currentPageUrl();
    url.searchParams.set("__els_build_check",String(Date.now()));
    const response=await fetch(url.href,{cache:"no-store",credentials:"same-origin",headers:{"Cache-Control":"no-cache"}});
    if(!response.ok) throw new Error("build_check_http_"+response.status);
    const html=await response.text();
    const parsed=new DOMParser().parseFromString(html,"text/html");
    return parsed.querySelector('meta[name="elsglobal-build"]')?.content||"";
  }

  async function readSnapshot() {
    const values=await Promise.all([fingerprint(window.location.pathname),...SHARED_FILES.map(fingerprint)]);
    return values.join(":");
  }

  function hasActiveWork() {
    const active=document.activeElement;
    if(active && /^(INPUT|TEXTAREA|SELECT)$/.test(active.tagName)) return true;
    if(document.body.dataset.appView && document.body.dataset.appView!=="explore") return true;
    if(document.body.classList.contains("catalog-checkout-active")) return true;
    const modal=document.getElementById("elsModalOverlay");
    if(modal && modal.classList.contains("show")) return true;
    return Array.from(document.querySelectorAll("input,textarea,select")).some(field=>{
      if(field.disabled||field.readOnly||field.type==="hidden"||field.getClientRects().length===0) return false;
      if(field.type==="checkbox"||field.type==="radio") return field.checked;
      return String(field.value||"").trim().length>0;
    });
  }

  function applyWhenSafe() {
    if(!pendingUpdate||document.visibilityState!=="visible"||hasActiveWork()) return;
    window.location.reload();
  }

  async function checkForUpdate() {
    if(checking) return;
    checking=true;
    try {
      const [snapshot,publishedBuild]=await Promise.all([readSnapshot(),readPublishedBuild()]);
      if(baseline===null) baseline=snapshot;
      else if(snapshot!==baseline) pendingUpdate=true;
      if(publishedBuild&&loadedBuild&&publishedBuild!==loadedBuild) pendingUpdate=true;
      applyWhenSafe();
    } catch (_) {
      // Network errors never interrupt the current page or checkout.
    } finally {
      checking=false;
    }
  }

  window.setTimeout(checkForUpdate,CHECK_DELAY_MS);
  window.setInterval(checkForUpdate,CHECK_INTERVAL_MS);
  document.addEventListener("visibilitychange",applyWhenSafe);
  window.addEventListener("focus",applyWhenSafe);
  window.addEventListener("pageshow",applyWhenSafe);
})();
