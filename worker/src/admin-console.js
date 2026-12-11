/**
 * Cloudflare Access-protected admin console.
 *
 * The browser receives only a short-lived Cloudflare Access assertion. The
 * PAYOUT_ADMIN_TOKEN remains in Worker environment and is added only to
 * server-to-server requests made by this module.
 */
import { handleAdminPayoutQueue } from "./admin-payout-queue.js";
import { handleManualPayoutConfirmation } from "./manual-payout.js";

let cachedJwks = null;
let cachedJwksAt = 0;

const html = String.raw`<!doctype html>
<html lang="id">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light">
<title>ElsGlobal · Admin Payout</title>
<style>
:root{font-family:Inter,ui-sans-serif,system-ui,-apple-system,"Segoe UI",sans-serif;color:#172033;background:#f4f6fa;font-synthesis:none}
*{box-sizing:border-box}body{margin:0}.top{background:#101b33;color:white;padding:22px max(20px,calc((100% - 1080px)/2));display:flex;align-items:center;justify-content:space-between;gap:16px}.brand{font-weight:800;letter-spacing:.2px}.sub{color:#c6d0e3;font-size:13px;margin-top:4px}.pill{border:1px solid #496080;border-radius:999px;padding:7px 11px;font-size:12px;color:#dce7f8;white-space:nowrap}
main{max-width:1080px;margin:28px auto;padding:0 18px}.heading{display:flex;justify-content:space-between;align-items:end;gap:16px;margin-bottom:18px}h1{font-size:25px;margin:0 0 6px}.muted{color:#667085;font-size:14px;line-height:1.5}.actions{display:flex;gap:8px;flex-wrap:wrap}
button{font:inherit;cursor:pointer;border:0;border-radius:10px;padding:10px 14px;font-weight:650}.primary{background:#155eef;color:white}.secondary{background:white;color:#344054;border:1px solid #d0d5dd}.primary:disabled,.secondary:disabled{opacity:.5;cursor:not-allowed}
.notice{background:#fff8e7;border:1px solid #f2d28c;color:#79520a;padding:13px 15px;border-radius:12px;margin:16px 0;font-size:13px;line-height:1.5}
.stats{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px;margin:18px 0}.stat,.panel{background:white;border:1px solid #e4e8ef;border-radius:14px;box-shadow:0 2px 8px #17203308}.stat{padding:16px}.stat strong{display:block;font-size:26px;margin-top:5px}.stat span{font-size:12px;color:#667085}
.panel{overflow:hidden}.panelhead{padding:16px 18px;border-bottom:1px solid #edf0f4;display:flex;justify-content:space-between;align-items:center;gap:10px}.panelhead h2{font-size:16px;margin:0}.tablewrap{overflow-x:auto}table{width:100%;border-collapse:collapse;min-width:760px}th,td{text-align:left;padding:14px 16px;border-bottom:1px solid #edf0f4;vertical-align:top;font-size:13px}th{color:#667085;font-weight:650;background:#fbfcfe}td strong{font-weight:700}.mono{font-family:ui-monospace,SFMono-Regular,Consolas,monospace;overflow-wrap:anywhere}.amount{font-weight:800;font-size:15px}.status{display:inline-block;border-radius:999px;padding:5px 9px;font-size:11px;font-weight:750;background:#eaf2ff;color:#1849a9}.status.progress{background:#fff3d6;color:#8a4b08}.empty{padding:34px 18px;text-align:center;color:#667085;font-size:14px}.rowbtn{padding:8px 11px;font-size:12px}
#message{margin:14px 0;font-size:13px;line-height:1.5}.error{color:#b42318}.success{color:#067647}
footer{color:#98a2b3;text-align:center;font-size:12px;padding:24px}
dialog{border:0;border-radius:16px;padding:0;width:min(540px,calc(100% - 28px));box-shadow:0 20px 60px #10182840}dialog::backdrop{background:#10182888}.modal{padding:22px}.modal h2{margin:0 0 6px;font-size:19px}.field{margin-top:15px}.field label{display:block;font-size:13px;font-weight:700;margin-bottom:7px}.field input{width:100%;border:1px solid #cfd5df;border-radius:10px;padding:12px;font:14px ui-monospace,monospace}.help{font-size:12px;color:#667085;margin-top:7px;line-height:1.5}.modalactions{display:flex;justify-content:flex-end;gap:8px;margin-top:20px}
@media(max-width:650px){.top{padding:17px 18px}.heading{align-items:flex-start;flex-direction:column}h1{font-size:22px}.stats{grid-template-columns:1fr 1fr}.stat:last-child{grid-column:1/-1}main{margin:20px auto}}
</style>
</head>
<body>
<header class="top"><div><div class="brand">ELSGLOBAL</div><div class="sub">Panel Admin · MEC / USDT</div></div><span class="pill">Akses terlindungi</span></header>
<main>
<section class="heading"><div><h1>Antrean pembayaran USDT</h1><div class="muted">Periksa detail order, kirim USDT secara manual melalui MetaMask, lalu verifikasi TxHash.</div></div><div class="actions"><button class="secondary" id="refresh">↻ Muat ulang</button></div></section>
<div class="notice"><strong>Perhatian keamanan:</strong> halaman ini tidak mengirim dana dan tidak meminta seed phrase/private key. Pastikan jaringan BNB Smart Chain, token, alamat penerima, dan nominal sudah benar di MetaMask sebelum mengirim.</div>
<section class="stats">
<div class="stat"><span>Siap dibayar</span><strong id="readyCount">—</strong></div>
<div class="stat"><span>Menunggu konfirmasi</span><strong id="pendingCount">—</strong></div>
<div class="stat"><span>Total antrean</span><strong id="totalCount">—</strong></div>
</section>
<section class="panel"><div class="panelhead"><h2>Daftar order</h2><span class="muted" id="updated">Belum dimuat</span></div>
<div class="tablewrap"><table><thead><tr><th>Order / status</th><th>USDT</th><th>Alamat penerima</th><th>Kurs terkunci</th><th>Tindakan</th></tr></thead><tbody id="orders"><tr><td colspan="5" class="empty">Memuat antrean…</td></tr></tbody></table></div>
</section>
<div id="message" role="status" aria-live="polite"></div>
</main>
<footer>ElsGlobal · Admin payout · Jangan bagikan akses halaman ini.</footer>
<dialog id="payoutDialog"><form method="dialog" class="modal" id="payoutForm"><h2>Verifikasi pembayaran</h2><div class="muted">Kirim transaksi terlebih dahulu dari MetaMask. Masukkan TxHash transaksi yang sudah dikirim.</div><div class="notice" id="confirmDetails"></div><div class="field"><label for="txHash">Transaction Hash (BSC)</label><input id="txHash" name="txHash" autocomplete="off" spellcheck="false" placeholder="0x…" required pattern="0x[a-fA-F0-9]{64}" maxlength="66"></div><div class="help">Worker akan memeriksa jaringan, akun pengirim, kontrak token, alamat tujuan, nominal, dan minimal 12 konfirmasi. Jika belum cukup konfirmasi, coba lagi nanti dengan TxHash yang sama.</div><div class="modalactions"><button class="secondary" type="button" id="cancel">Batal</button><button class="primary" id="submit" type="submit">Periksa TxHash</button></div></form></dialog>
<script>
(() => {
"use strict";
const $ = (id) => document.getElementById(id);
let selected = null;
const say = (message, kind="") => { $("message").textContent=message; $("message").className=kind; };
const node = (tag, text, cls) => { const el=document.createElement(tag); if(text!==undefined) el.textContent=String(text); if(cls) el.className=cls; return el; };
const formatUnits = (raw) => {
  if(!/^[0-9]+$/.test(String(raw))) return "Nominal tidak valid";
  const value=BigInt(raw), whole=value/1000000000000000000n, fraction=(value%1000000000000000000n).toString().padStart(18,"0").replace(/0+$/,"");
  return whole.toString()+(fraction?"."+fraction:"");
};
const shortAddress = (s) => typeof s==="string"&&s.length>16?s.slice(0,8)+"…"+s.slice(-6):String(s||"—");
const api = async (path, options={}) => {
  const response=await fetch(path,{...options,credentials:"same-origin",cache:"no-store",headers:{"content-type":"application/json",...(options.headers||{})}});
  let body={}; try{body=await response.json()}catch{}
  if(!response.ok) throw new Error(body.error||("HTTP "+response.status));
  return body;
};
const load = async () => {
  $("refresh").disabled=true; say("Memuat antrean…");
  try{
    const data=await api("/v1/admin/console/payout-queue");
    const rows=Array.isArray(data.orders)?data.orders:[];
    $("readyCount").textContent=rows.filter(x=>x.status==="TERVERIFIKASI").length;
    $("pendingCount").textContent=rows.filter(x=>x.status==="PAYOUT_DIPROSES").length;
    $("totalCount").textContent=rows.length;
    const tbody=$("orders"); tbody.replaceChildren();
    if(!rows.length){const tr=node("tr");const td=node("td","Tidak ada order yang menunggu pembayaran.","empty");td.colSpan=5;tr.append(td);tbody.append(tr);}
    for(const order of rows){
      const tr=node("tr"), a=node("td"), b=node("td"), c=node("td"), d=node("td"), e=node("td");
      a.append(node("strong",order.orderId),node("div",order.status,"status"+(order.status==="PAYOUT_DIPROSES"?" progress":"")));
      b.append(node("div",formatUnits(order.payoutUsdtBaseUnits)+" USDT","amount"));
      const addr=node("div",order.payoutRecipientAddress,"mono"); c.append(addr);
      const copy=node("button","Salin alamat","secondary rowbtn");copy.type="button";copy.addEventListener("click",async()=>{try{await navigator.clipboard.writeText(order.payoutRecipientAddress);say("Alamat penerima disalin.","success")}catch{say("Tidak dapat menyalin otomatis; salin alamat dari tabel.")}});c.append(copy);
      d.append(node("strong",order.lockedRate+" USDT/MEC"),node("div",new Date(order.createdAt).toLocaleString("id-ID"),"muted"));
      if(order.status==="TERVERIFIKASI"){
        const btn=node("button","Input TxHash","primary rowbtn");btn.type="button";btn.addEventListener("click",()=>openPayout(order));e.append(btn);
      }else{
        e.append(node("div","TxHash tersimpan","muted"),node("div",order.payoutTxHash||"—","mono"));
        if(order.status==="PAYOUT_DIPROSES" && order.payoutTxHash){
          const retry=node("button","Verifikasi ulang","secondary rowbtn");retry.type="button";
          retry.addEventListener("click",async()=>{
            retry.disabled=true;say("Memeriksa ulang TxHash yang sama untuk order "+order.orderId+"…");
            try{
              const result=await api("/v1/admin/console/orders/"+encodeURIComponent(order.orderId)+"/confirm-payout",{method:"POST",body:JSON.stringify({txHash:order.payoutTxHash})});
              say(result.status==="SELESAI"?"Pembayaran terverifikasi. Order "+order.orderId+" selesai.":"Respons diterima; periksa kembali status order.","success");
              await load();
            }catch(err){say("Verifikasi belum selesai: "+err.message+". Jangan kirim transfer kedua; gunakan TxHash yang sama untuk pemeriksaan ulang.","error");}
            finally{retry.disabled=false;}
          });
          e.append(retry);
        }
      }
      tr.append(a,b,c,d,e);tbody.append(tr);
    }
    $("updated").textContent="Diperbarui "+new Date().toLocaleTimeString("id-ID");
    say(rows.length+" order ditampilkan.","success");
  }catch(err){say("Gagal memuat antrean: "+err.message,"error");}
  finally{$("refresh").disabled=false;}
};
function openPayout(order){
  selected=order;
  $("confirmDetails").textContent="Order "+order.orderId+" · "+formatUnits(order.payoutUsdtBaseUnits)+" USDT · Tujuan "+order.payoutRecipientAddress+". Pastikan transaksi sudah dikirim melalui MetaMask.";
  $("txHash").value=""; $("payoutDialog").showModal(); $("txHash").focus();
}
$("refresh").addEventListener("click",load);
$("cancel").addEventListener("click",()=>$("payoutDialog").close());
$("payoutForm").addEventListener("submit",async(event)=>{
  event.preventDefault(); if(!selected)return;
  const hash=$("txHash").value.trim();
  if(!/^0x[a-fA-F0-9]{64}$/.test(hash)){say("Format TxHash tidak valid.","error");return;}
  $("submit").disabled=true; $("submit").textContent="Memeriksa…";
  try{
    const result=await api("/v1/admin/console/orders/"+encodeURIComponent(selected.orderId)+"/confirm-payout",{method:"POST",body:JSON.stringify({txHash:hash})});
    $("payoutDialog").close();say(result.status==="SELESAI"?"Pembayaran terverifikasi. Order "+selected.orderId+" selesai.":"Respons diterima; periksa kembali status order.","success");selected=null;await load();
  }catch(err){say("Belum dapat menyelesaikan verifikasi: "+err.message+". Jika menunggu konfirmasi, gunakan TxHash yang sama setelah beberapa saat.","error");}
  finally{$("submit").disabled=false;$("submit").textContent="Periksa TxHash";}
});
load();
})();
</script>
</body></html>`;

function json(body, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: {
    "content-type": "application/json; charset=utf-8", "cache-control": "no-store",
    "x-content-type-options": "nosniff"
  }});
}

function decodeBase64Url(value) {
  const normalized = value.replace(/-/g, "+").replace(/_/g, "/");
  const padded = normalized + "=".repeat((4 - normalized.length % 4) % 4);
  const binary = atob(padded);
  return Uint8Array.from(binary, (char) => char.charCodeAt(0));
}

async function verifyCloudflareAccess(request, env) {
  // Test-only dependency injection: Worker bindings cannot contain functions.
  if (typeof env.ADMIN_ACCESS_VERIFY === "function") {
    return Boolean(await env.ADMIN_ACCESS_VERIFY(request));
  }
  const team = String(env.ADMIN_ACCESS_TEAM_DOMAIN || "").trim().toLowerCase();
  const audience = String(env.ADMIN_ACCESS_AUD || "").trim();
  if (!/^[a-z0-9-]+\.cloudflareaccess\.com$/.test(team) || !audience) return false;
  const assertion = request.headers.get("cf-access-jwt-assertion") || "";
  const parts = assertion.split(".");
  if (parts.length !== 3 || parts.some((part) => !part)) return false;
  let header, claims;
  try {
    header = JSON.parse(new TextDecoder().decode(decodeBase64Url(parts[0])));
    claims = JSON.parse(new TextDecoder().decode(decodeBase64Url(parts[1])));
  } catch { return false; }
  const issuer = "https://" + team;
  const now = Math.floor(Date.now() / 1000);
  const aud = Array.isArray(claims.aud) ? claims.aud : [claims.aud];
  if (header.alg !== "RS256" || typeof header.kid !== "string" ||
      claims.iss !== issuer || !aud.includes(audience) ||
      !Number.isFinite(claims.exp) || claims.exp <= now ||
      (claims.nbf !== undefined && (!Number.isFinite(claims.nbf) || claims.nbf > now + 60))) return false;
  try {
    if (!cachedJwks || Date.now() - cachedJwksAt > 5 * 60 * 1000) {
      const response = await fetch(issuer + "/cdn-cgi/access/certs", {
        headers: { accept: "application/json" }, redirect: "error",
        signal: AbortSignal.timeout(5000)
      });
      if (!response.ok) return false;
      cachedJwks = await response.json();
      cachedJwksAt = Date.now();
    }
    const jwk = (cachedJwks.keys || []).find((key) => key.kid === header.kid && key.kty === "RSA" && key.use === "sig");
    if (!jwk) { cachedJwks = null; return false; }
    const key = await crypto.subtle.importKey("jwk", jwk, {
      name: "RSASSA-PKCS1-v1_5", hash: "SHA-256"
    }, false, ["verify"]);
    const data = new TextEncoder().encode(parts[0] + "." + parts[1]);
    return await crypto.subtle.verify("RSASSA-PKCS1-v1_5", key, decodeBase64Url(parts[2]), data);
  } catch {
    return false;
  }
}

function accessError() {
  return json({ error: "admin_access_required" }, 401);
}

export function isAdminConsolePath(pathname) {
  return pathname === "/admin/payouts" ||
    pathname === "/v1/admin/console/payout-queue" ||
    /^\/v1\/admin\/console\/orders\/[A-Za-z0-9_-]{1,80}\/confirm-payout$/.test(pathname);
}

export async function handleAdminConsole(request, env) {
  const url = new URL(request.url);
  if (!isAdminConsolePath(url.pathname)) return null;
  if (!(await verifyCloudflareAccess(request, env))) return accessError();

  if (url.pathname === "/admin/payouts") {
    if (request.method !== "GET") return json({ error: "method_not_allowed" }, 405);
    return new Response(html, { status: 200, headers: {
      "content-type": "text/html; charset=utf-8",
      "cache-control": "no-store",
      "x-content-type-options": "nosniff",
      "referrer-policy": "no-referrer",
      "x-frame-options": "DENY",
      "content-security-policy": "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; connect-src 'self'; img-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'"
    }});
  }

  if (url.pathname === "/v1/admin/console/payout-queue") {
    if (request.method !== "GET") return json({ error: "method_not_allowed" }, 405);
    const internal = new Request(new URL("/v1/admin/payout-queue?limit=50", url.origin), {
      method: "GET", headers: { authorization: "Bearer " + String(env.PAYOUT_ADMIN_TOKEN || "") }
    });
    return handleAdminPayoutQueue(internal, env);
  }

  const match = url.pathname.match(/^\/v1\/admin\/console\/orders\/([A-Za-z0-9_-]{1,80})\/confirm-payout$/);
  if (match) {
    if (request.method !== "POST") return json({ error: "method_not_allowed" }, 405);
    if (request.headers.get("origin") !== url.origin ||
        !(request.headers.get("content-type") || "").toLowerCase().startsWith("application/json")) {
      return json({ error: "request_origin_invalid" }, 403);
    }
    let body;
    try {
      const raw = await request.text();
      if (raw.length > 2048) return json({ error: "request_too_large" }, 413);
      body = JSON.parse(raw);
    } catch { return json({ error: "invalid_json" }, 400); }
    const internal = new Request(new URL(url.pathname.replace("/v1/admin/console/", "/v1/admin/"), url.origin), {
      method: "POST",
      headers: {
        authorization: "Bearer " + String(env.PAYOUT_ADMIN_TOKEN || ""),
        "content-type": "application/json"
      },
      body: JSON.stringify(body)
    });
    return handleManualPayoutConfirmation(internal, env, match[1]);
  }

  return json({ error: "not_found" }, 404);
}
