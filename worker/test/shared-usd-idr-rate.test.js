import test from "node:test";
import assert from "node:assert/strict";
import { getSharedUsdIdrRate } from "../src/shared-usd-idr-rate.js";
function dbWith(row=null){let current=row;return{prepare(sql){if(sql.startsWith("SELECT"))return{async first(){return current;}};return{bind(rate,source,at){return{async run(){current={rate_idr:rate,source,fetched_at_ms:at};}}};}}};}
test("fresh shared rate is served from D1 without upstream calls",async()=>{let calls=0;const r=await getSharedUsdIdrRate(dbWith({rate_idr:16000,source:"Frankfurter",fetched_at_ms:900000}),1000000,async()=>{calls++;throw Error();});assert.equal(r.rate,16000);assert.equal(r.stale,false);assert.equal(calls,0);});
test("upstream quote is persisted and returned as shared canonical rate",async()=>{const r=await getSharedUsdIdrRate(dbWith(),1000000,async()=>new Response(JSON.stringify({rates:{IDR:16234.6}})));assert.equal(r.rate,16235);assert.equal(r.source,"Frankfurter");assert.equal(r.updatedAt,1000000);});
test("provider outage returns old shared quote marked stale",async()=>{const r=await getSharedUsdIdrRate(dbWith({rate_idr:15900,source:"OpenER-API",fetched_at_ms:500000}),1000000,async()=>new Response("",{status:503}));assert.equal(r.rate,15900);assert.equal(r.stale,true);});
test("invalid upstream rate never creates an invented quote",async()=>{await assert.rejects(getSharedUsdIdrRate(dbWith(),1000000,async()=>new Response(JSON.stringify({rates:{IDR:2}}))),/SHARED_USD_IDR_RATE_UNAVAILABLE/);});
