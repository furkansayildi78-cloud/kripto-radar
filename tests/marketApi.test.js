const test=require("node:test");const assert=require("node:assert/strict");
const {sameTickerSnapshot}=require("../src/marketApi");
const row=(code,price,change,volume)=>({code,pd:{price,change_24h:change,volume_24h:volume}});
test("different exchange tickers are not falsely marked identical when only some fields match",()=>{assert.equal(sameTickerSnapshot(row("BINANCE",100,2,1000),row("OKX",100,2,2000)),false);});
test("only exact cross-exchange ticker snapshots are flagged as suspicious",()=>{assert.equal(sameTickerSnapshot(row("BINANCE",100,2,1000),row("OKX",100,2,1000)),true);});
test("same exchange is never treated as a cross-exchange duplicate",()=>{assert.equal(sameTickerSnapshot(row("BINANCE",100,2,1000),row("BINANCE",100,2,1000)),false);});
