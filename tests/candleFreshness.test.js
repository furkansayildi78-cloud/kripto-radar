const test=require("node:test");const assert=require("node:assert/strict");const {validateCandleFreshness}=require("../src/candleFreshness");
const now=Date.UTC(2026,11,9,0,0,0);
function rows(tf,age){const step={"1m":60000,"5m":300000,"15m":900000,"1h":3600000,"4h":14400000,"1d":86400000}[tf];return[{candle_open_time:new Date(now-step-age).toISOString(),close_price:100}];}
test("fresh closed candles pass the timeframe-specific age check",()=>{for(const tf of ["1m","5m","15m","1h","4h","1d"])assert.equal(validateCandleFreshness(rows(tf,1000),tf,now).fresh,true);});
test("multi-day stale candles fail rather than being shown as current analysis",()=>{assert.throws(()=>validateCandleFreshness(rows("1d",247505*60000),"1d",now),/ESKİ MUM VERİSİ/);assert.throws(()=>validateCandleFreshness(rows("5m",247505*60000),"5m",now),/ESKİ MUM VERİSİ/);});
test("future timestamps are rejected",()=>{assert.throws(()=>validateCandleFreshness(rows("5m",-3600000),"5m",now),/ileride/);});
test("missing and malformed timestamps are rejected",()=>{assert.throws(()=>validateCandleFreshness([{close_price:100}],"5m",now),/zaman damgası/);});
