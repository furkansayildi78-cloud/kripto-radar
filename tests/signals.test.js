const test=require("node:test");const assert=require("node:assert/strict");
const{ema,rsi,macd,calculateSignal,scoreStrategies}=require("../src/signals");
test("EMA output length",()=>assert.equal(ema([1,2,3],2).length,3));
test("RSI stays within bounds",()=>{const x=rsi(Array.from({length:20},(_,i)=>i+1));assert.ok(x>=0&&x<=100)});
test("insufficient history is not a signal",()=>assert.equal(calculateSignal([]).action,"VERİ BEKLENİYOR"));
test("four strategy lanes are independently scored",()=>{const candles=Array.from({length:80},(_,i)=>({close_price:100+i*(i%7===0?-.3:.8),volume:1000+i*10}));const a=scoreStrategies(candles);assert.equal(a.length,4);assert.ok(new Set(a.map(x=>x.score)).size>1)});
test("flat prices yield neutral RSI",()=>assert.equal(rsi(Array(20).fill(10)),50));
test("MACD requires enough history",()=>assert.equal(macd(Array(20).fill(1)),null));
test("strong rising series returns valid score and indicators",()=>{const c=Array.from({length:80},(_,i)=>({close_price:10+i,volume:100+i}));const x=calculateSignal(c);assert.ok(x.score>=0&&x.score<=100);assert.ok(Number.isFinite(x.indicators.rsi))});

test("signal uses latest continuous candles, not total count across gaps",()=>{const now=Date.now();const base=Array.from({length:80},(_,i)=>({candle_open_time:new Date(now-5*60*1000+(i-79)*5*60*1000).toISOString(),close_price:100+i,volume:1000+i}));const broken=[...base.slice(0,50),...base.slice(60)];const x=calculateSignal(broken,"5m");assert.equal(x.ready,false);assert.equal(x.action,"VERİ BEKLENİYOR");assert.equal(x.continuousCandles,20);assert.ok(x.dataGaps>=1);});
test("current technical signals are blocked for stale candles",()=>{const stale=Array.from({length:60},(_,i)=>({candle_open_time:new Date(Date.now()-3*60*60*1000+(i-59)*5*60*1000).toISOString(),close_price:100+i,volume:1000+i}));const x=calculateSignal(stale,"5m");assert.equal(x.ready,false);assert.equal(x.action,"ESKİ VERİ");});
test("historical backtest can evaluate old candles when explicitly marked historical",()=>{const old=Array.from({length:60},(_,i)=>({candle_open_time:new Date(Date.UTC(2020,0,1,0,i*5)).toISOString(),close_price:100+i,volume:1000+i}));const x=calculateSignal(old,"5m",{historical:true});assert.equal(x.ready,true);});

test("high technical scores are labeled as unvalidated candidates, not guaranteed buy calls",()=>{const candles=Array.from({length:90},(_,i)=>({close_price:100+i+(i%6===0?-.2:0),high_price:101+i,low_price:99+i,volume:1000+i*20}));const x=calculateSignal(candles);assert.notEqual(x.action,"ALIM FIRSATI");assert.ok(["ALIM ADAYI · TEST BEKLENİYOR","KADEMELİ ALIM İÇİN İZLE","YÜKSELİŞİ İZLE","BEKLE"].includes(x.action));});


test("RSI uses Wilder smoothing rather than a simple rolling average",()=>{const x=rsi([1,2,3,2,2,3,4,3,5,4,6,5,7,6,8,7,9,8,10,9],5);assert.ok(x>45&&x<85);});
test("MACD signal line uses the full MACD history",()=>{const values=Array.from({length:80},(_,i)=>100+Math.sin(i/4)*2+i*.1);const x=macd(values);assert.ok(Number.isFinite(x.line));assert.ok(Number.isFinite(x.signal));assert.ok(Number.isFinite(x.histogram));});
