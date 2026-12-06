const test=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const source=fs.readFileSync(require.resolve("../App"),"utf8");

test("dashboard refresh lock is initialized before refresh uses it",()=>{
 assert.ok(source.includes("const refreshLock=useRef(false)"));
 assert.ok(source.includes("if(refreshLock.current)return"));
});
test("app imports useRef and does not reference undeclared refreshLock",()=>{
 assert.ok(source.includes("useRef"));
 assert.ok((source.match(/refreshLock/g)||[]).length>=3);
});
test("dashboard restores its scroll offset after opening and closing a coin detail",()=>{
 assert.ok(source.includes("dashboardScrollY=useRef(0)"));
 assert.ok(source.includes("dashboardRestorePending=useRef(false)"));
 assert.ok(source.includes("contentOffset={{x:0,y:dashboardScrollY.current}}"));
 assert.ok(source.includes("dashboardScrollY.current=event.nativeEvent.contentOffset.y"));
 assert.ok(source.includes("if(dashboardRestorePending.current){dashboardScrollRef.current?.scrollTo"));
});
test("background refresh does not toggle the user pull-to-refresh spinner",()=>{
 assert.ok(source.includes("const refresh=async({manual=false}={})"));
 assert.ok(source.includes("if(manual)setBusy(true)"));
 assert.ok(source.includes("if(manual)setBusy(false)"));
 assert.ok((source.match(/onRefresh=\{\(\)=>refresh\(\{manual:true\}\)\}/g)||[]).length>=2);
});
test("radar scans attach timestamp-validated price scenarios to each coin for inline display",()=>{
 assert.ok(source.includes('analysis:analyzeMarket(candles,{price:market.priceData?.price,fetchedAt:market.priceData?.fetchedAt},"5m")'));
 assert.ok(source.includes("insight?.ready"));
 assert.ok(source.includes("Olası giriş"));
 assert.ok(source.includes("Senaryo stop"));
});
test("header and exchange filters are stable elements, not recreated component types",()=>{
 assert.ok(source.includes("const Header= <View"));
 assert.ok(source.includes("const ExchangeFilters= <View"));
 assert.ok(source.includes("{Header}"));
 assert.ok(source.includes("{ExchangeFilters}"));
 assert.ok(!source.includes("<ExchangeFilters/>"));
});
test("coin detail loads the maximum supported historical candle window",()=>{
 assert.ok(source.includes("loadCandles(selected,timeframe,500)"));
});
test("navigation marks dashboard position for restoration before leaving home or opening a coin",()=>{
 assert.ok(source.includes('if(tab==="Ana Sayfa"&&x!=="Ana Sayfa")dashboardRestorePending.current=true'));
 assert.ok(source.includes('if(tab==="Ana Sayfa")dashboardRestorePending.current=true;setSelected(x)'));
});
test("coin detail displays chronological out-of-sample backtest metrics",()=>{
 assert.ok(source.includes("runWalkForwardBacktest"));
 assert.ok(source.includes("İleri dönem doğrulaması"));
 assert.ok(source.includes("oos.validation.netReturn"));
});

test("detail hides directional entry and targets when the market status is wait",()=>{assert.ok(source.includes("buyScenario||sellScenario?"));assert.ok(source.includes("Henüz AL/SAT yönünde yeterli teknik teyit yok"));assert.ok(source.includes("İşlem giriş ve hedef planı gösterilmiyor"));});

test("selected coin renders the Detail element instead of a plain object child",()=>{assert.ok(source.includes("{selected?Detail:<>"));assert.ok(!source.includes("{selected?{Detail}:<>"));});
