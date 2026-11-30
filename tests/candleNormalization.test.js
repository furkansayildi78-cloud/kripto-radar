const test=require("node:test");
const assert=require("node:assert/strict");
const {normalizeCandles}=require("../src/marketApi");

const interval=300000;
const openTime=Date.now()-10*interval;
const iso=(rows)=>rows.map(x=>({time:Date.parse(x.candle_open_time),open:x.open_price,high:x.high_price,low:x.low_price,close:x.close_price}));

test("KuCoin futures candle timestamps are seconds converted to milliseconds",()=>{
 const seconds=Math.floor(openTime/1000);
 const rows=normalizeCandles("KUCOIN","futures",[[seconds,"100","105","99","103","10","1030"]],interval,1);
 assert.equal(rows.length,1);
 assert.equal(Date.parse(rows[0].candle_open_time),seconds*1000);
 assert.equal(rows[0].close_price,103);
});

test("KuCoin spot candle timestamps remain seconds converted to milliseconds",()=>{
 const seconds=Math.floor(openTime/1000);
 const rows=normalizeCandles("KUCOIN","spot",[[seconds,"100","103","99","102","12","1224"]],interval,1);
 assert.equal(rows.length,1);
 assert.equal(Date.parse(rows[0].candle_open_time),seconds*1000);
});

test("Binance candle timestamps are already milliseconds and are not rescaled",()=>{
 const rows=normalizeCandles("BINANCE","spot",[[openTime,"100","105","99","103","10",String(openTime+interval-1),"1030",12]],interval,1);
 assert.equal(rows.length,1);
 assert.equal(Date.parse(rows[0].candle_open_time),openTime);
 assert.equal(rows[0].trade_count,12);
});

test("open, malformed, and impossible OHLC candles are excluded",()=>{
 const rows=normalizeCandles("BINANCE","spot",[
  [Date.now()-interval,"100","105","99","103","10","0","0",1],
  [openTime,"100","98","99","103","10","0","0",1],
  ["bad","100","105","99","103","10","0","0",1]
 ],interval,1);
 assert.equal(rows.length,0);
});

test("Gate.io futures candle object timestamps are normalized from seconds",()=>{
 const seconds=Math.floor(openTime/1000);
 const rows=normalizeCandles("GATEIO","futures",[{t:seconds,o:"100",h:"105",l:"99",c:"103",v:"10",sum:"1030"}],interval,1);
 assert.equal(rows.length,1);
 assert.equal(Date.parse(rows[0].candle_open_time),seconds*1000);
});
