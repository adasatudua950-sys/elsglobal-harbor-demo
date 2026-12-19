const TTL = 300000;
const PROVIDERS = [
 { name:"Frankfurter", url:"https://api.frankfurter.app/latest?from=USD&to=IDR", read:d=>d?.rates?.IDR },
 { name:"OpenER-API", url:"https://open.er-api.com/v6/latest/USD", read:d=>d?.rates?.IDR },
 { name:"Fawaz-CDN", url:"https://cdn.jsdelivr.net/npm/@fawazahmed0/currency-api@latest/v1/currencies/usd.json", read:d=>d?.usd?.idr }
];
const valid = v => Number.isFinite(Number(v)) && Number(v)>=10000 && Number(v)<=25000 ? Math.round(Number(v)) : null;
const readCache = db => db.prepare("SELECT rate_idr, source, fetched_at_ms FROM public_exchange_rate_cache WHERE singleton_id = 1").first();
export async function getSharedUsdIdrRate(db, now=Date.now(), fetchImpl=fetch) {
 if(!db || typeof db.prepare!=="function") throw new TypeError("D1 database binding is required");
 const cached=await readCache(db), rate=valid(cached?.rate_idr), at=Number(cached?.fetched_at_ms||0), age=now-at;
 if(rate && at>0 && age>=0 && age<TTL) return {rate,source:String(cached.source||"Shared cache"),updatedAt:at,stale:false,cacheTtlMs:TTL};
 for(const p of PROVIDERS) {
  try {
   const res=await fetchImpl(p.url,{headers:{accept:"application/json"},redirect:"manual",signal:AbortSignal.timeout(5000)});
   if(!res.ok) continue;
   const fresh=valid(p.read(await res.json())); if(!fresh) continue;
   await db.prepare(`INSERT INTO public_exchange_rate_cache(singleton_id,rate_idr,source,fetched_at_ms) VALUES(1,?,?,?)
    ON CONFLICT(singleton_id) DO UPDATE SET rate_idr=excluded.rate_idr,source=excluded.source,fetched_at_ms=excluded.fetched_at_ms`).bind(fresh,p.name,now).run();
   const row=await readCache(db), canonical=valid(row?.rate_idr), timestamp=Number(row?.fetched_at_ms||0);
   if(!canonical||!timestamp) throw new Error("shared_rate_cache_write_failed");
   return {rate:canonical,source:String(row.source||p.name),updatedAt:timestamp,stale:false,cacheTtlMs:TTL};
  } catch(error) {}
 }
 if(rate && at>0) return {rate,source:String(cached.source||"Shared cache"),updatedAt:at,stale:true,cacheTtlMs:TTL};
 throw new Error("SHARED_USD_IDR_RATE_UNAVAILABLE");
}
