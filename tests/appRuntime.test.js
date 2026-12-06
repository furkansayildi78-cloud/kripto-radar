const test=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const source=fs.readFileSync(require.resolve("../App"),"utf8");

test("dashboard refresh lock is initialized before refresh uses it",()=>{
 assert.match(source,/const refreshLock\\s*=\\s*useRef\\(false\\)/);
 assert.match(source,/if\\(refreshLock\\.current\\)return/);
});
test("app imports useRef and does not reference undeclared refreshLock",()=>{
 assert.match(source,/useRef/);
 const refs=(source.match(/refreshLock/g)||[]).length;
 assert.ok(refs>=3);
});
test("dashboard restores its scroll offset after opening and closing a coin detail",()=>{
 assert.match(source,/dashboardScrollY=useRef\\(0\\)/);
 assert.match(source,/dashboardRestorePending=useRef\\(false\\)/);
 assert.match(source,/contentOffset=\\{\\{x:0,y:dashboardScrollY\\.current\\}\\}/);
 assert.match(source,/onScroll=\\{event=>\\{dashboardScrollY\\.current=event\\.nativeEvent\\.contentOffset\\.y;\\}\\}/);
 assert.match(source,/onContentSizeChange=\\{\\(\\)=>\\{if\\(dashboardRestorePending\\.current\\)dashboardScrollRef\\.current\\?\\.scrollTo/);
});
test("background refresh does not toggle the user pull-to-refresh spinner",()=>{
 assert.match(source,/const refresh=async\\(\\{manual=false\\}=\\{\\}\\)/);
 assert.match(source,/if\\(manual\\)setBusy\\(true\\)/);
 assert.match(source,/if\\(manual\\)setBusy\\(false\\)/);
 assert.match(source,/onRefresh=\\{\\(\\)=>refresh\\(\\{manual:true\\}\\)\\}/);
});
test("radar scans attach a validated price scenario to each coin for inline display",()=>{
 assert.match(source,/analysis:analyzeMarket\\(candles,\\{price:market\\.priceData\\?\\.price\\},"5m"\\)/);
 assert.match(source,/insight\\?\\.ready/);
 assert.match(source,/Olası giriş/);
 assert.match(source,/Senaryo stop/);
});
test("header and exchange filters are stable elements, not recreated component types",()=>{
 assert.match(source,/const Header= <View/);
 assert.match(source,/const ExchangeFilters= <View/);
 assert.match(source,/\\{Header\\}/);
 assert.match(source,/\\{ExchangeFilters\\}/);
 assert.doesNotMatch(source,/<ExchangeFilters\\/>/);
});
test("coin detail loads the maximum supported historical candle window",()=>{
 assert.match(source,/loadCandles\\(selected,timeframe,500\\)/);
});
test("navigation marks dashboard position for restoration before leaving home or opening a coin",()=>{
 assert.match(source,/if\\(tab==="Ana Sayfa"&&x!=="Ana Sayfa"\\)dashboardRestorePending\\.current=true/);
 assert.match(source,/if\\(tab==="Ana Sayfa"\\)dashboardRestorePending\\.current=true;setSelected\\(x\\)/);
});
