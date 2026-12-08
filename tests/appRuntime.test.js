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
 assert.ok(source.includes("Geçmiş dış örnek testi · son %30"));
 assert.ok(source.includes("oos.validation.netReturn"));
});

test("detail hides directional entry and targets when the market status is wait",()=>{assert.ok(source.includes("buyScenario||sellScenario?"));assert.ok(source.includes("Giriş için henüz AL/SAT teyidi yok"));assert.ok(source.includes("Giriş için henüz AL/SAT teyidi yok"));});

test("selected coin renders the Detail element instead of a plain object child",()=>{assert.ok(source.includes("{selected?Detail:<>"));assert.ok(!source.includes("{selected?{Detail}:<>"));});

test("coin detail displays explicit score factors and states that score is not a win probability",()=>{assert.ok(source.includes("Teknik analiz · puan dökümü"));assert.ok(source.includes("başarı olasılığı veya kazanma yüzdesi değildir"));assert.ok(source.includes("signal?.scoreBreakdown"));});
test("coin detail displays both upside profit-taking and downside risk levels in quote currency",()=>{assert.ok(source.includes("Yukarı senaryo · kâr alma izleme bölgesi"));assert.ok(source.includes("Aşağı senaryo · destek / risk azaltma"));assert.ok(source.includes("a.upsideTarget1"));assert.ok(source.includes("a.downsideTarget1"));assert.ok(source.includes("selected.quote_asset"));});
test("coin detail displays multi-exchange order depth and per-venue freshness",()=>{assert.ok(source.includes("Çoklu borsa emir derinliği · aynı parite"));assert.ok(source.includes("loadAggregatedOrderBook"));assert.ok(source.includes("orderBook?.venues"));assert.ok(source.includes("timestampKind"));});
test("strategy timeframes refresh periodically instead of freezing on initial coin selection",()=>{assert.ok(source.includes("setInterval(pull,60000)"));assert.ok(source.includes("dataAsOf"));});

test("coin detail integrates multi-exchange CVD depth movement and quote-budget slippage",()=>{assert.ok(source.includes("loadAggregatedCvd"));assert.ok(source.includes("Çoklu borsa CVD"));assert.ok(source.includes("Derinlik değişimi · son 1 dakika"));assert.ok(source.includes("calculateSlippage"));assert.ok(source.includes("slippageAmount"));});
test("coin detail displays source-linked coin-specific news",()=>{assert.ok(source.includes("loadCoinNews"));assert.ok(source.includes("Coin haber akışı"));assert.ok(source.includes("Linking.openURL(item.url)"));});
test("trade confirmation includes CVD conflict guard",()=>{assert.ok(source.includes("evaluateTradeConfirmation(signal,orderBook,selected,Date.now(),derivatives,cvd)"));});

test("price alerts scan every exchange and quote independently of the visible market filter",()=>{assert.ok(source.includes('loadMarkets({limit:15000,exchange:"Tümü",marketType:"Tümü",quote:"Tümü"})'));assert.ok(source.includes("evaluatePriceAlerts(alertsRef.current,allMarkets,Date.now())"));assert.ok(source.includes("setInterval(pull,30000)"));});
test("alert monitoring clearly discloses foreground-only polling",()=>{assert.ok(source.includes("Uygulama kapalıyken sürekli takip sunucu bildirimi gerektirir."));});
test("portfolio UI separates quote currencies and labels manual records as virtual",()=>{assert.ok(source.includes("Sanal portföy özeti"));assert.ok(source.includes("p.totalsByCurrency.map"));assert.ok(source.includes("TRY, USDT ve diğer kotasyonlar kur dönüşümü olmadan tek toplama çevrilmedi."));});
test("manual portfolio trade entry rejects malformed pairs and non-finite numeric values",()=>{assert.ok(source.includes("Number.isFinite(q)||!Number.isFinite(p)||!Number.isFinite(fee)"));assert.ok(source.includes("BTC/USDT biçiminde"));});

test("price alert UI supports one-time and repeat-on-crossing modes",()=>{assert.ok(source.includes("alertRepeat"));assert.ok(source.includes('repeat:alertRepeat==="REPEAT"'));assert.ok(source.includes("Her kesişimde tekrarla"));assert.ok(source.includes("TEKRAR BEKLENİYOR"));});

test("profile supports sharing a validated backup and restoring it to local storage",()=>{assert.ok(source.includes("buildBackup({favorites,trades,alerts})"));assert.ok(source.includes("Share.share"));assert.ok(source.includes("parseBackup(backupText)"));assert.ok(source.includes("AsyncStorage.multiSet"));assert.ok(source.includes("YEDEĞİ PAYLAŞ"));assert.ok(source.includes("YEDEĞİ GERİ YÜKLE"));});
test("profile does not claim automatic cloud sync or real exchange account linking is active",()=>{assert.ok(source.includes("Otomatik bulut senkronizasyonu, gerçek borsa bakiyesi ve üretken AI bağlantısı henüz etkin değil."));});

test("portfolio UI does not show zero open PnL when all live prices are missing",()=>{assert.ok(source.includes('t.pricedHoldings>0?fmt(t.totalValue)+" "+t.currency:"Fiyat bekleniyor"'));assert.ok(source.includes("Açık kâr / zarar: — (canlı fiyat yok)"));});

test("price alerts store spot or futures identity at creation",()=>{assert.ok(source.includes("marketType:selected.market_type"));});
