const test=require("node:test");
const assert=require("node:assert/strict");
const {normalizeCandles,extractBinanceTrCandles}=require("../src/marketApi");

const interval=300000;
const openTime=Date.now()-10*interval;
test("KuCoin futures candle timestamps are already milliseconds",()=>{
 const rows=normalizeCandles("KUCOIN","futures",[[openTime,"100","105","99","103","10","1030"]],interval,1);
 assert.equal(rows.length,1);
 assert.equal(Date.parse(rows[0].candle_open_time),openTime);
 assert.equal(rows[0].close_price,103);
});

test("KuCoin spot candle timestamps remain seconds converted to milliseconds",()=>{
 const seconds=Math.floor(openTime/1000);
 const rows=normalizeCandles("KUCOIN","spot",[[seconds,"100","102","103","99","12","1224"]],interval,1);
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
  [Date.now(),"100","105","99","103","10","0","0",1],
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

test("Binance TR candle envelope accepts numeric and string zero codes",()=>{
 const row=[openTime,"100","105","99","103","10",String(openTime+interval-1),"1030",12];
 assert.deepEqual(extractBinanceTrCandles({code:0,msg:"success",data:[row]}),[row]);
 assert.deepEqual(extractBinanceTrCandles({code:"0",msg:"success",data:[row]}),[row]);
});
test("Binance TR accepts raw Binance-compatible kline arrays",()=>{const row=[openTime,"100","105","99","103","10",String(openTime+interval-1),"1030",12];assert.deepEqual(extractBinanceTrCandles([row]),[row]);});
test("Binance TR candle envelope reports exchange error details",()=>{
 assert.throws(()=>extractBinanceTrCandles({code:-1121,msg:"Invalid symbol"}),/Invalid symbol/);
 assert.throws(()=>extractBinanceTrCandles({code:0,data:{}}),/geçersiz/);
});

const {binanceTrKlineCandidates}=require("../src/marketApi");
test("Binance TR MAIN symbols use compact symbol and api.binance.me first",()=>{
 const urls=binanceTrKlineCandidates({base_asset:"BTC",quote_asset:"TRY"},1);
 assert.deepEqual(urls.map(x=>[x.route,x.symbol]),[["MAIN","BTCTRY"],["NEXT","BTC_TRY"]]);
});
test("Binance TR non-MAIN symbols use underscore symbol and Nextme host first",()=>{
 const urls=binanceTrKlineCandidates({base_asset:"STRK",quote_asset:"TRY"},2);
 assert.deepEqual(urls.map(x=>[x.route,x.symbol]),[["NEXT","STRK_TRY"],["MAIN","STRKTRY"],["NEXTME","STRK_TRY"]]);
});

test("Binance TR NEXT symbol type 2 uses the official NEXT host before MAIN fallback",()=>{
 const urls=binanceTrKlineCandidates({base_asset:"STRK",quote_asset:"USDT"},2);
 assert.deepEqual(urls.slice(0,2).map(x=>[x.route,x.url,x.symbol]),[
  ["NEXT","https://www.binance.tr/api/v1/klines","STRK_USDT"],
  ["MAIN","https://api.binance.me/api/v1/klines","STRKUSDT"]
 ]);
});
test("Binance TR NEXTME symbol type 3 uses the documented cloudme host",()=>{
 const urls=binanceTrKlineCandidates({base_asset:"ABC",quote_asset:"TRY"},3);
 assert.equal(urls[0].route,"NEXTME");
 assert.equal(urls[0].url,"https://cloudme-tr.2meta.app/api/v1/klines");
});
