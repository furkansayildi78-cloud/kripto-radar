const test=require("node:test");const assert=require("node:assert/strict");
const {splitContinuousCandles,latestContinuousCandles,largestContinuousCandles}=require("../src/candles");
const row=(i)=>({candle_open_time:new Date(Date.UTC(2026,0,1,0,i*5)).toISOString(),close_price:100+i,is_closed:true});
test("splits 5m series at missing candle intervals",()=>{const r=splitContinuousCandles([row(0),row(1),row(4),row(5)],"5m");assert.equal(r.gapCount,1);assert.deepEqual(r.segments.map(x=>x.length),[2,2]);});
test("latest signal series uses newest contiguous segment only",()=>{const r=latestContinuousCandles([row(0),row(1),row(4),row(5),row(6)],"5m");assert.equal(r.candles.length,3);assert.equal(r.candles[0].close_price,104);});
test("backtest can explicitly select the largest uninterrupted segment",()=>{const r=largestContinuousCandles([row(0),row(1),row(4),row(5),row(6),row(7),row(8)],"5m");assert.equal(r.candles.length,5);assert.equal(r.segmentsAvailable,2);});
test("timeframe-specific intervals are enforced",()=>{const a=splitContinuousCandles([{...row(0)},{...row(2)}],"10m");assert.equal(a.gapCount,0);});
test("rows without timestamps remain supported for pure indicator unit tests",()=>{const r=latestContinuousCandles([{close_price:1},{close_price:2}],"5m");assert.equal(r.candles.length,2);});
