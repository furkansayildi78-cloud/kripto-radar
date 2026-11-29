const test=require("node:test");const assert=require("node:assert/strict");
const {analyzeMarket}=require("../src/intelligence");
const candles=Array.from({length:60},(_,i)=>({open_price:100+i*.4,high_price:101+i*.4,low_price:99+i*.4,close_price:100.5+i*.4,volume:1000+i*10,quote_volume:100000+i*1000}));
test("intelligence refuses insufficient history",()=>assert.equal(analyzeMarket([]).ready,false));
test("intelligence returns finite scenario levels",()=>{const x=analyzeMarket(candles,{price:124});assert.equal(x.ready,true);for(const k of ["entryLow","entryHigh","stop","target1","target2","support","resistance"])assert.ok(Number.isFinite(x[k]),k);assert.ok(x.confidence>=0&&x.confidence<=100);assert.ok(x.stop<x.price&&x.target1>x.price);});
test("missing order flow and whale feeds are disclosed",()=>{const x=analyzeMarket(candles,{price:124});assert.equal(x.buyRatio,null);assert.ok(x.limitations.some(s=>s.includes("alıcı-satıcı")));assert.ok(x.limitations.some(s=>s.includes("Balina")));});
test("buy ratio is calculated only when exchange provides it",()=>{const x=analyzeMarket(candles.map((c,i)=>({...c,taker_buy_base_volume:i===candles.length-1?c.volume*.6:0})),{price:124});assert.equal(x.buyRatio,.6);});
test("blocks scenarios when selected live ticker and candle close belong to different price scales",()=>{const x=analyzeMarket(candles,{price:0.01199});assert.equal(x.ready,false);assert.equal(x.status,"VERİ EŞLEŞME HATASI");assert.match(x.reason,/uyu[mş]muyor/);});
test("allows a small live ticker versus last candle difference",()=>{const x=analyzeMarket(candles,{price:124.2});assert.equal(x.ready,true);});
