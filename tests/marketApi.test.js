const test=require("node:test");const assert=require("node:assert/strict");
const {sameTickerSnapshot,buildLiveCatalog}=require("../src/marketApi");
const row=(code,price,change,volume)=>({code,pd:{price,change_24h:change,volume_24h:volume}});
test("different exchange tickers are not falsely marked identical when only some fields match",()=>{assert.equal(sameTickerSnapshot(row("BINANCE",100,2,1000),row("OKX",100,2,2000)),false);});
test("only exact cross-exchange ticker snapshots are flagged as suspicious",()=>{assert.equal(sameTickerSnapshot(row("BINANCE",100,2,1000),row("OKX",100,2,1000)),true);});
test("same exchange is never treated as a cross-exchange duplicate",()=>{assert.equal(sameTickerSnapshot(row("BINANCE",100,2,1000),row("BINANCE",100,2,1000)),false);});

const {tickerMap,cleanRssText}=require("../src/marketApi");
test("Federal Reserve RSS CDATA and XML entities are rendered as readable text",()=>{assert.equal(cleanRssText("<![CDATA[Minutes &amp; updates]]>"),"Minutes & updates");assert.equal(cleanRssText("Rates &lt; 5% &quot;official&quot;"),\x27Rates < 5% "official"\x27);});
test("OKX spot 24h quote volume remains denominated in quote currency",()=>{const x=tickerMap("OKX","spot",[{instId:"BTC-USDT",last:"80000",open24h:"79000",volCcy24h:"1200000",high24h:"81000",low24h:"78000"}]).get("BTC/USDT");assert.equal(x.volume_24h,1200000);assert.equal(x.price,80000);});
test("OKX USDT swap base volume is converted to quote turnover",()=>{const x=tickerMap("OKX","futures",[{instId:"BTC-USDT-SWAP",last:"80000",open24h:"79000",volCcy24h:"12.5",high24h:"81000",low24h:"78000"}]).get("BTC/USDT:USDT");assert.equal(x.volume_24h,1000000);});
test("OKX non-USDT swap contracts are not mixed into USDT futures market",()=>{const x=tickerMap("OKX","futures",[{instId:"BTC-USD-SWAP",last:"80000",open24h:"79000",volCcy24h:"12.5"}]);assert.equal(x.size,0);});

test("live exchange catalogue is built from exchange tickers and quote currencies stay separate",()=>{const x=buildLiveCatalog([{ok:true,code:"BINANCE",type:"spot",data:new Map([["BTC/USDT",{price:80000,volume_24h:900000,source:"BINANCE"}],["BTC/USDC",{price:80010,volume_24h:400000,source:"BINANCE"}]])},{ok:true,code:"BYBIT",type:"futures",data:new Map([["BTC/USDT:USDT",{price:80020,volume_24h:1000000,source:"BYBIT"}]])}],{limit:10,quote:"USDT"});assert.equal(x.rows.length,2);assert.deepEqual(x.rows.map(r=>r.market_type).sort(),["futures","spot"]);assert.ok(x.rows.every(r=>r.quote_asset==="USDT"));});
test("live exchange catalogue keeps available venues when another exchange fails",()=>{const x=buildLiveCatalog([{ok:true,code:"OKX",type:"spot",data:new Map([["ETH/USDT",{price:2000,volume_24h:50000}]])},{ok:false,code:"GATEIO",type:"spot",error:"rate limited"}]);assert.equal(x.rows.length,1);assert.equal(x.errors.length,1);});
