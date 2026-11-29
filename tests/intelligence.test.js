const test=require("node:test");const assert=require("node:assert/strict");
const {analyzeMarket}=require("../src/intelligence");
const candles=Array.from({length:60},(_,i)=>({open_price:100+i*.4,high_price:101+i*.4,low_price:99+i*.4,close_price:100.5+i*.4,volume:1000+i*10,quote_volume:100000+i*1000}));
test("intelligence refuses insufficient history",()=>assert.equal(analyzeMarket([]).ready,false));
test("intelligence returns finite scenario levels",()=>{const x=analyzeMarket(candles,{price:124});assert.equal(x.ready,true);for(const k of ["entryLow","entryHigh","stop","target1","target2","support","resistance"])assert.ok(Number.isFinite(x[k]),k);assert.ok(x.confidence>=0&&x.confidence<=100);assert.ok(x.stop<x.price&&x.target1>x.price);});
test("missing order flow and whale feeds are disclosed",()=>{const x=analyzeMarket(candles,{price:124});assert.equal(x.buyRatio,null);assert.ok(x.limitations.some(s=>s.includes("alıcı-satıcı")));assert.ok(x.limitations.some(s=>s.includes("Balina")));});
test("buy ratio is calculated only when exchange provides it",()=>{const x=analyzeMarket(candles.map((c,i)=>({...c,taker_buy_base_volume:i===candles.length-1?c.volume*.6:0})),{price:124});assert.equal(x.buyRatio,.6);});
test("blocks scenarios when selected live ticker and candle close belong to different price scales",()=>{const x=analyzeMarket(candles,{price:0.01199});assert.equal(x.ready,false);assert.equal(x.status,"VERİ EŞLEŞME HATASI");assert.match(x.reason,/uyu[mş]muyor/);});
test("allows a small live ticker versus last candle difference",()=>{const x=analyzeMarket(candles,{price:124.2});assert.equal(x.ready,true);});

test("price scenarios require 30 consecutive latest candles",()=>{const rows=Array.from({length:80},(_,i)=>({...candles[i%candles.length],candle_open_time:new Date(Date.UTC(2026,0,1,0,i*5)).toISOString()}));const broken=[...rows.slice(0,50),...rows.slice(60)];const x=analyzeMarket(broken,{price:124},"5m");assert.equal(x.ready,false);assert.equal(x.status,"VERİ BEKLENİYOR");assert.equal(x.continuousCandles,20);});
test("stale closed candles block a current price scenario",()=>{const stale=candles.map((x,i)=>({...x,candle_open_time:new Date(Date.now()-3*60*60*1000+(i-candles.length+1)*5*60*1000).toISOString()}));const x=analyzeMarket(stale,{price:124},"5m");assert.equal(x.ready,false);assert.equal(x.status,"ESKİ VERİ");});
test("fresh continuous candles allow the scenario engine to evaluate",()=>{const now=Date.now();const fresh=candles.map((x,i)=>({...x,candle_open_time:new Date(now-5*60*1000+(i-(candles.length-1))*5*60*1000).toISOString()}));const last=fresh.at(-1).close_price;const x=analyzeMarket(fresh,{price:last},"5m");assert.equal(x.ready,true,JSON.stringify(x));});

test("does not create a current scenario from candle close when live ticker is missing",()=>{const x=analyzeMarket(candles);assert.equal(x.ready,false);assert.equal(x.status,"CANLI FİYAT YOK");});
