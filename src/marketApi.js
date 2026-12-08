const {normalizeExternalFactors}=require("./externalFactors");
const {normalizeYahooChart,normalizeWhaleFeed,normalizeExchangeWhales,normalizeWhaleRadar,normalizeLiquidations}=require("./marketContext");
const {calculateOrderBook}=require("./orderbook");
const {aggregateOrderBooks}=require("./aggregateOrderbook");
const {validateCandleFreshness}=require("./candleFreshness");
const {normalizeTrades,aggregateCvd,normalizeContractDepth}=require("./marketFlow");
const BASE=process.env.EXPO_PUBLIC_SUPABASE_URL||"https://bbrupxjhxouobmmfvopx.supabase.co";
const KEY=process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY||"eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImJicnVweGpoeG91b2JtbWZ2b3B4Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTU0NDc0MzMsImV4cCI6MjExMTAyMzQzM30.VuFJyZnH01qzWU6VRAo80RJpXwXPrf0KiUznfzqg6-M";
const PAGE=1000;
const CATALOG_TTL=5*60*1000;
let catalogCache=new Map();
const tickerCache=new Map();
const TICKER_TTL=20000;
let lastLiveHealth={lastUpdated:null,ageMinutes:null,isLive:false,sources:[],errors:[]};
async function rest(path,signal){
 if(!BASE||!KEY)throw new Error("Supabase ayarları eksik: EXPO_PUBLIC_SUPABASE_URL ve EXPO_PUBLIC_SUPABASE_ANON_KEY.");
 const controller=signal?null:new AbortController();const timer=controller?setTimeout(()=>controller.abort(),10000):null;
 let r;try{r=await fetch(`${BASE}/rest/v1/${path}`,{headers:{apikey:KEY,Authorization:`Bearer ${KEY}`,Accept:"application/json"},signal:signal||controller.signal});}finally{if(timer)clearTimeout(timer);}
 const t=await r.text();if(!r.ok)throw new Error(`Supabase HTTP ${r.status}: ${t.slice(0,240)}`);
 try{return t?JSON.parse(t):[]}catch{throw new Error("Supabase geçersiz JSON döndürdü.");}
}
async function rawText(url){const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),12000);try{const r=await fetch(url,{headers:{Accept:"application/rss+xml, application/xml, text/xml, */*"},signal:controller.signal});const t=await r.text();if(!r.ok)throw new Error("HTTP "+r.status+": "+t.slice(0,120));return t;}finally{clearTimeout(timer);}}
async function json(url){
 const controller=new AbortController();
 const timer=setTimeout(()=>controller.abort(),12000);
 try{
  const r=await fetch(url,{headers:{Accept:"application/json"},signal:controller.signal});
  const t=await r.text();if(!r.ok)throw new Error(`HTTP ${r.status}: ${t.slice(0,160)}`);
  try{return t?JSON.parse(t):[]}catch{throw new Error("Borsa geçersiz JSON döndürdü: "+url);}
 }finally{clearTimeout(timer);}
}
const num=v=>Number.isFinite(Number(v))?Number(v):0;
const canonical=(base,quote,type)=>type==="futures"?`${base}/USDT:USDT`:`${base}/${quote}`;
function tickerMap(code,type,data){
 const out=new Map();
 const put=(key,p)=>{if(key&&num(p.price)>0)out.set(key,{price:num(p.price),change_24h:num(p.change),volume_24h:num(p.volume),high_24h:num(p.high),low_24h:num(p.low),source:code,fetchedAt:new Date().toISOString()});};
 if(code==="BINANCE"||code==="BINANCE_TR"){
  for(const t of data??[]){const symbol=String(t.symbol||"").toUpperCase();let base,quote;if(type==="futures"){if(!symbol.endsWith("USDT"))continue;base=symbol.slice(0,-4);quote="USDT";}else{quote=["USDT","USDC","TRY"].find(q=>symbol.endsWith(q));if(!quote)continue;base=symbol.slice(0,-quote.length);}if(!base)continue;put(canonical(base,quote,type),{price:t.lastPrice,change:t.priceChangePercent,volume:t.quoteVolume,high:t.highPrice,low:t.lowPrice});}
 }else if(code==="BYBIT"){
  for(const t of data??[]){const symbol=String(t.symbol||"").toUpperCase();let base,quote;if(type==="futures"){if(!symbol.endsWith("USDT"))continue;base=symbol.slice(0,-4);quote="USDT";}else{quote=["USDT","USDC","TRY"].find(q=>symbol.endsWith(q));if(!quote)continue;base=symbol.slice(0,-quote.length);}if(!base)continue;put(canonical(base,quote,type),{price:t.lastPrice,change:num(t.price24hPcnt)*100,volume:t.turnover24h,high:t.highPrice24h,low:t.lowPrice24h});}
 }else if(code==="OKX"){
  for(const t of data??[]){
   const parts=String(t.instId||"").split("-");
   const base=parts[0],quote=parts[1];
   // SWAP includes both USDT- and USDC-margined contracts. The app's
   // futures market catalogue currently contains USDT-margined contracts only.
   if(type==="futures"&&(parts[2]!=="SWAP"||quote!=="USDT"))continue;
   if(type==="spot"&&!["USDT","USDC","TRY"].includes(quote))continue;
   const key=type==="futures"?canonical(base,"USDT",type):canonical(base,quote,type);
   const open=num(t.open24h),last=num(t.last);
   put(key,{price:last,change:open>0?(last/open-1)*100:0,volume:type==="futures"?num(t.volCcy24h)*last:t.volCcy24h,high:t.high24h,low:t.low24h});
  }
 }else if(code==="KUCOIN"){
  for(const t of data??[]){const base=type==="futures"?String(t.symbol||"").replace(/USDTM$/,"").replace(/^XBT$/,"BTC"):String(t.symbol||"").split("-")[0];const quote=type==="futures"?"USDT":String(t.symbol||"").split("-")[1];put(canonical(base,quote,type),type==="futures"?{price:t.lastTradePrice??t.markPrice,change:num(t.priceChgPct)*100,volume:t.turnoverOf24h,high:t.highPrice,low:t.lowPrice}:{price:t.last,change:num(t.changeRate)*100,volume:t.volValue,high:t.high,low:t.low});}
 }else if(code==="GATEIO"){
  for(const t of data??[]){const raw=type==="futures"?t.contract:t.currency_pair;const [base,quote]=String(raw||"").split("_");put(canonical(base,quote,type),{price:t.last,change:t.change_percentage,volume:t.quote_volume??t.volume_24h_quote,high:t.high_24h,low:t.low_24h});}
 }
 return out;
}
async function fetchExchange(code,type){
 const cacheKey=code+"|"+type,now=Date.now(),cached=tickerCache.get(cacheKey);
 if(cached&&now-cached.at<TICKER_TTL)return cached.data;
 let data;
 if(code==="BINANCE")data=await json(type==="futures"?"https://fapi.binance.com/fapi/v1/ticker/24hr":"https://data-api.binance.vision/api/v3/ticker/24hr");
 else if(code==="BINANCE_TR"){if(type!=="spot")throw new Error("Binance TR yalnızca spot destekler.");data=await json("https://api.binance.me/api/v3/ticker/24hr");}
 else if(code==="BYBIT"){const x=await json(`https://api.bybit.com/v5/market/tickers?category=${type==="spot"?"spot":"linear"}`);if(x.retCode!==0)throw new Error("Bybit: "+x.retMsg);data=x.result?.list??[];}
 else if(code==="OKX"){const x=await json(`https://www.okx.com/api/v5/market/tickers?instType=${type==="spot"?"SPOT":"SWAP"}`);if(x.code!=="0")throw new Error("OKX: "+x.msg);data=x.data??[];}
 else if(code==="KUCOIN"){if(type==="spot"){const x=await json("https://api.kucoin.com/api/v1/market/allTickers");if(x.code!=="200000")throw new Error("KuCoin: "+x.msg);data=x.data?.ticker??[];}else{const x=await json("https://api-futures.kucoin.com/api/v1/contracts/active");if(x.code!=="200000")throw new Error("KuCoin Futures: "+x.msg);data=(x.data??[]).filter(t=>t.status==="Open"&&t.quoteCurrency==="USDT"&&t.settleCurrency==="USDT"&&t.expireDate==null);}}
 else if(code==="GATEIO"){data=await json(type==="spot"?"https://api.gateio.ws/api/v4/spot/tickers":"https://api.gateio.ws/api/v4/futures/usdt/tickers");}
 else throw new Error("Desteklenmeyen borsa: "+code);
 const mapped=tickerMap(code,type,data);tickerCache.set(cacheKey,{at:Date.now(),data:mapped});return mapped;
}
function sameTickerSnapshot(a,b){
 return !!a?.pd&&!!b?.pd&&a.code!==b.code&&a.pd.price===b.pd.price&&a.pd.change_24h===b.pd.change_24h&&a.pd.volume_24h===b.pd.volume_24h;
}
function buildLiveCatalog(venueResults,{limit=5000,quote="Tümü"}={}){
 const rows=[],errors=[];
 for(const result of venueResults||[]){
  if(!result?.ok){errors.push({source:result?.code||"exchange",marketType:result?.type||"unknown",error:String(result?.error||"Exchange unavailable")});continue;}
  const {code,type,data}=result;
  for(const [symbol,pd] of data||[]){
   const pair=type==="futures"?symbol.replace(/:USDT$/,"").split("/"):symbol.split("/");
   const base=pair[0],q=pair[1]||"USDT";
   if(!base||!q||(quote!=="Tümü"&&q!==quote))continue;
   rows.push({id:code+"|"+type+"|"+symbol,symbol:symbol.replace(":USDT",""),base_asset:base,quote_asset:q,market_type:type,is_active:true,exchanges:{code,name:code.replace("_"," ")},priceData:pd,dataQuality:"BORSA API",exchangeCode:code,dataSource:pd.source});
  }
 }
 const unique=new Map();for(const row of rows)unique.set(String(row.id),row);
 return{rows:[...unique.values()].sort((a,b)=>Number(b.priceData?.volume_24h||0)-Number(a.priceData?.volume_24h||0)).slice(0,Math.max(1,limit)),errors};
}
async function fetchCatalog({limit,marketType,quote}){
 const cacheKey=[limit,marketType,quote].join("|"),now=Date.now(),cached=catalogCache.get(cacheKey);
 if(cached&&now-cached.at<CATALOG_TTL)return cached.rows;
 if(catalogInFlight.has(cacheKey))return catalogInFlight.get(cacheKey);
 const task=(async()=>{
  const venues=["BINANCE","BINANCE_TR","BYBIT","OKX","KUCOIN","GATEIO"],types=marketType==="Tümü"?["spot","futures"]:[marketType];
  const settled=await Promise.all(venues.flatMap(code=>types.map(async type=>{try{return{ok:true,code,type,data:await fetchExchange(code,type)};}catch(error){return{ok:false,code,type,error:error?.message||String(error)};}})));
  const normalized=buildLiveCatalog(settled,{limit,quote});
  const errors=normalized.errors,out=normalized.rows;
  if(!out.length)throw new Error("Canlı borsa market listesi alınamadı. "+errors.slice(0,3).map(x=>x.error).join(" | "));
  catalogCache.set(cacheKey,{at:Date.now(),rows:out});
  lastLiveHealth={lastUpdated:new Date().toISOString(),ageMinutes:0,isLive:errors.length===0,isPartial:errors.length>0,sources:[...new Set(out.map(x=>x.exchangeCode+" "+x.market_type))],errors,liveMarkets:out.length,requestedMarkets:out.length,catalogSource:"Direct exchange public APIs"};
  return out;
 })();
 catalogInFlight.set(cacheKey,task);try{return await task;}finally{catalogInFlight.delete(cacheKey);}
}
let catalogInFlight=new Map();
async function loadMarkets({limit=5000,exchange="Tümü",marketType="Tümü",quote="Tümü",search=""}={}){
 const out=await fetchCatalog({limit,marketType,quote});
 const chosen=out.filter(x=>(exchange==="Tümü"||x.exchanges?.code===exchange));
 const groups=new Map();
 for(const x of chosen){const code=x.exchanges?.code,type=x.market_type;if(!code)continue;const key=code+"|"+type;if(!groups.has(key))groups.set(key,{code,type});}
 const prices=new Map(),sources=[],errors=[];
 await Promise.all([...groups.values()].map(async g=>{try{const m=await fetchExchange(g.code,g.type);for(const [k,v] of m)prices.set(g.code+"|"+g.type+"|"+k,v);sources.push(g.code+" "+g.type);}catch(e){errors.push({exchange:g.code,marketType:g.type,error:e.message});}}));
 const needle=search.trim().toLowerCase();
 const rows=chosen.filter(x=>(quote==="Tümü"||x.quote_asset===quote)&&(!needle||`${x.base_asset} ${x.symbol}`.toLowerCase().includes(needle))).map(x=>{const code=x.exchanges?.code||"?";const key=canonical(x.base_asset,x.quote_asset,x.market_type);const raw=prices.get(code+"|"+x.market_type+"|"+key)||null;const priceData=raw;return {...x,priceData,dataQuality:priceData?"BORSA API":"VERİ YOK",exchangeCode:code,dataSource:priceData?.source||null};});
 const valid=rows.filter(x=>x.priceData?.price>0).length;
 const now=new Date().toISOString();
 lastLiveHealth={lastUpdated:now,ageMinutes:0,isLive:valid>0&&errors.length===0&&valid===rows.length,isPartial:valid>0&&(errors.length>0||valid<rows.length),sources:[...new Set(sources)],errors,liveMarkets:valid,requestedMarkets:rows.length};
 // Keep the market catalogue available during exchange API outages.
 // Rows without verified prices remain explicitly marked VERİ YOK; never invent prices or signals.
 return rows;
}
async function futuresContractSize(exchange,symbol,base,mid){
 if(exchange==="BINANCE"||exchange==="BYBIT")return 1;
 if(exchange==="OKX"){
  const x=await json("https://www.okx.com/api/v5/public/instruments?instType=SWAP&instId="+encodeURIComponent(symbol));
  if(x.code!=="0"||!x.data?.[0])throw new Error("OKX kontrat bilgisi alınamadı.");
  const d=x.data[0],ct=numeric(d.ctVal);
  if(!(ct>0))throw new Error("OKX ctVal geçersiz.");
  return String(d.ctValCcy||"").toUpperCase()===base.toUpperCase()?ct:ct/mid;
 }
 if(exchange==="KUCOIN"){
  const x=await json("https://api-futures.kucoin.com/api/v1/contracts/"+encodeURIComponent(symbol));
  const d=x.data||{},mult=numeric(d.multiplier);
  if(x.code!=="200000"||!(mult>0))throw new Error("KuCoin kontrat çarpanı alınamadı.");
  return mult;
 }
 if(exchange==="GATEIO"){
  const d=await json("https://api.gateio.ws/api/v4/futures/usdt/contracts/"+encodeURIComponent(symbol));
  const mult=numeric(d.quanto_multiplier);
  if(!(mult>0))throw new Error("Gate.io quanto_multiplier alınamadı.");
  return mult;
 }
 throw new Error(exchange+" vadeli kontrat çarpanı desteklenmiyor.");
}
function numeric(v){const x=Number(v);return Number.isFinite(x)?x:0;}
function normalizeVenuePairError(exchange,error,base,quote){
 const message=String(error?.message||error||"");
 const upper=message.toUpperCase();
 if(upper.includes("NOT SUPPORTED SYMBOL")||upper.includes("INSTRUMENT ID DOES NOT EXIST")||upper.includes("INVALID_CURRENCY_PAIR")||upper.includes("INVALID CURRENCY PAIR")||upper.includes("UNKNOWN SYMBOL")||upper.includes("SYMBOL INVALID"))return exchange+" "+base+"/"+quote+" paritesi bu borsada listelenmiyor veya spot piyasada desteklenmiyor.";
 return message||exchange+" emir defteri alınamadı.";
}
async function loadOrderBook(market){
 if(!market?.base_asset||!market?.quote_asset)throw new Error("Emir defteri için market kimliği eksik.");
 const base=String(market.base_asset).toUpperCase(),quote=String(market.quote_asset).toUpperCase(),exchange=market.exchangeCode,type=market.market_type;
 const futures=type==="futures";
 if(futures&&quote!=="USDT")return{ready:false,reason:"Çoklu vadeli derinlik yalnızca USDT-margined lineer kontratlarda karşılaştırılır; farklı teminat para birimleri karıştırılmaz."};
 if(!futures&&type!=="spot")return{ready:false,reason:"Desteklenmeyen market türü."};
 const symbol=futures?(exchange==="OKX"?base+"-USDT-SWAP":exchange==="KUCOIN"?base+"USDTM":exchange==="GATEIO"?base+"_USDT":base+"USDT"):(exchange==="OKX"||exchange==="KUCOIN"?base+"-"+quote:exchange==="GATEIO"?base+"_"+quote:base+quote);
 let raw,sourceRoute=exchange,rawTimestamp=null;
 if(futures){
  if(exchange==="BINANCE"){raw=await json("https://fapi.binance.com/fapi/v1/depth?symbol="+symbol+"&limit=20");}
  else if(exchange==="BYBIT"){const x=await json("https://api.bybit.com/v5/market/orderbook?category=linear&symbol="+symbol+"&limit=50");if(x.retCode!==0)throw new Error("Bybit futures order book: "+x.retMsg);raw=x.result;}
  else if(exchange==="OKX"){const x=await json("https://www.okx.com/api/v5/market/books?instId="+symbol+"&sz=20");if(x.code!=="0")throw new Error("OKX futures order book: "+x.msg);raw=x.data?.[0];}
  else if(exchange==="KUCOIN"){const x=await json("https://api-futures.kucoin.com/api/v1/level2_20?symbol="+symbol);if(x.code!=="200000")throw new Error("KuCoin futures order book: "+x.msg);raw=x.data;}
  else if(exchange==="GATEIO"){raw=await json("https://api.gateio.ws/api/v4/futures/usdt/order_book?contract="+symbol+"&limit=20");}
  else throw new Error("Bu borsada USDT-margined futures order book desteklenmiyor.");
  const bids=raw?.bids??raw?.b??[],asks=raw?.asks??raw?.a??[];
  const bestBid=numeric(Array.isArray(bids[0])?bids[0][0]:bids[0]?.p),bestAsk=numeric(Array.isArray(asks[0])?asks[0][0]:asks[0]?.p);
  const mid=(bestBid+bestAsk)/2;if(!(mid>0))throw new Error("Vadeli emir defterinde geçerli orta fiyat yok.");
  const contractSizeBase=await futuresContractSize(exchange,symbol,base,mid);
  const normalized=normalizeContractDepth(bids,asks,contractSizeBase,exchange);
  if(!normalized.ready)return normalized;
  raw={bids:normalized.bids,asks:normalized.asks,contractSizeBase,sourceRoute:exchange};
  rawTimestamp=raw.timestamp??null;
 }else if(exchange==="BINANCE"){
  raw=await json("https://data-api.binance.vision/api/v3/depth?symbol="+base+quote+"&limit=20");
 }else if(exchange==="BINANCE_TR"){
  const pair=base+"/"+quote;let symbolTypes=null;try{symbolTypes=await getBinanceTrSymbolTypes();}catch{}
  const symbolType=symbolTypes?.get(pair),compact=base+quote,underscored=base+"_"+quote;
  const candidates=Number(symbolType)===1?[{url:"https://api.binance.me/api/v3/depth",symbol:compact,route:"MAIN"}]:Number(symbolType)===3?[{url:"https://cloudme-tr.2meta.app/api/v1/depth",symbol:underscored,route:"NEXTME"}]:Number(symbolType)===2?[{url:"https://www.binance.tr/api/v1/depth",symbol:underscored,route:"NEXT"},{url:"https://api.binance.me/api/v3/depth",symbol:compact,route:"MAIN"}]:[{url:"https://api.binance.me/api/v3/depth",symbol:compact,route:"MAIN"},{url:"https://www.binance.tr/api/v1/depth",symbol:underscored,route:"NEXT"},{url:"https://cloudme-tr.2meta.app/api/v1/depth",symbol:underscored,route:"NEXTME"}];
  const errors=[];let found=null;for(const candidate of candidates){try{const envelope=await json(candidate.url+"?symbol="+encodeURIComponent(candidate.symbol)+"&limit=20");if(Number(envelope?.code)===0&&envelope.data&&Array.isArray(envelope.data.bids)&&Array.isArray(envelope.data.asks)){found={book:envelope.data,timestamp:envelope.timestamp,route:candidate.route};break;}if(Array.isArray(envelope?.bids)&&Array.isArray(envelope?.asks)){found={book:envelope,timestamp:envelope.timestamp,route:candidate.route};break;}errors.push(candidate.route+": "+(envelope?.msg||"kademeler bulunamadı"));}catch(e){errors.push(candidate.route+": "+e.message);}}
  if(!found)throw new Error("Binance TR emir defteri alınamadı: "+errors.join(" | "));
  raw={...found.book,timestamp:found.timestamp};sourceRoute=found.route;rawTimestamp=found.timestamp;
 }else if(exchange==="BYBIT"){
  const x=await json("https://api.bybit.com/v5/market/orderbook?category=spot&symbol="+base+quote+"&limit=50");if(x.retCode!==0)throw new Error("Bybit order book: "+x.retMsg);raw=x.result;
 }else if(exchange==="OKX"){
  const x=await json("https://www.okx.com/api/v5/market/books?instId="+base+"-"+quote+"&sz=20");if(x.code!=="0")throw new Error("OKX order book: "+x.msg);raw=x.data?.[0];
 }else if(exchange==="KUCOIN"){
  const x=await json("https://api.kucoin.com/api/v1/market/orderbook/level2_20?symbol="+base+"-"+quote);if(x.code!=="200000")throw new Error("KuCoin order book: "+x.msg);raw=x.data;
 }else if(exchange==="GATEIO"){
  raw=await json("https://api.gateio.ws/api/v4/spot/order_book?currency_pair="+base+"_"+quote+"&limit=20");
 }else throw new Error("Bu borsa için spot emir defteri desteklenmiyor.");
 const bids=raw?.bids??raw?.b??[],asks=raw?.asks??raw?.a??[];
 const timestamp=rawTimestamp??raw?.timestamp??raw?.time??raw?.ts,rawTimestampNum=Number(timestamp);
 const fetchedAt=Number.isFinite(rawTimestampNum)&&rawTimestampNum>1e15?rawTimestampNum/1e6:Number.isFinite(rawTimestampNum)&&rawTimestampNum>1e12?rawTimestampNum:Number.isFinite(rawTimestampNum)&&rawTimestampNum>1e9?rawTimestampNum*1000:Date.now();
 const timestampKind=Number.isFinite(rawTimestampNum)&&rawTimestampNum>1e9?"EXCHANGE_TIMESTAMP":"RECEIVED_AT";
 const normalized=calculateOrderBook(bids,asks,fetchedAt,timestampKind);if(!normalized.ready)return normalized;
 return{...normalized,marketType:type,quoteAsset:futures?"USDT":quote,contractSizeBase:futures?raw.contractSizeBase:null,sourceRoute,independenceGroup:exchange==="BINANCE"||(exchange==="BINANCE_TR"&&sourceRoute==="MAIN")?"BINANCE_GLOBAL":exchange};
}
async function loadAggregatedOrderBook(market){
 if(!market?.base_asset||!market?.quote_asset)throw new Error("Çoklu emir defteri için market kimliği eksik.");
 const futures=market.market_type==="futures";
 if(futures&&String(market.quote_asset).toUpperCase()!=="USDT")return{ready:false,reason:"Yalnızca USDT-margined lineer vadeli kontratlar birleştirilir.",venues:[],venueCount:0,usableVenueCount:0};
 const venues=futures?["BINANCE","BYBIT","OKX","KUCOIN","GATEIO"]:["BINANCE","BINANCE_TR","BYBIT","OKX","KUCOIN","GATEIO"];
 const results=await Promise.all(venues.map(async exchange=>{try{return{exchange,book:await loadOrderBook({...market,exchangeCode:exchange,market_type:futures?"futures":"spot"})};}catch(error){return{exchange,book:{ready:false,reason:normalizeVenuePairError(exchange,error,market.base_asset,market.quote_asset)}};}}));
 const result=aggregateOrderBooks(results);
 return{...result,marketType:futures?"futures":"spot",quoteAsset:futures?"USDT":market.quote_asset,contractNormalization:futures?"Base-asset quantity via verified exchange contract multiplier":"Native spot base-asset quantity"};
}
const candleCache=new Map();
const candleIntervalMs={"1m":60000,"5m":300000,"10m":600000,"15m":900000,"1h":3600000,"4h":14400000,"1d":86400000};
const candleApiInterval={"1m":"1","5m":"5","15m":"15","1h":"60","4h":"240","1d":"D"};
function candleSymbol(market){
 const ex=market.exchangeCode,base=String(market.base_asset).toUpperCase(),quote=String(market.quote_asset).toUpperCase(),type=market.market_type;
 if(type==="futures"){if(ex==="OKX")return base+"-USDT-SWAP";if(ex==="KUCOIN")return base+"USDTM";if(ex==="GATEIO")return base+"_USDT";return base+"USDT";}
 if(ex==="OKX"||ex==="KUCOIN")return base+"-"+quote;
 if(ex==="GATEIO")return base+"_"+quote;
 return base+quote;
}
async function fetchCandleJson(url){
 const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),15000);
 try{const r=await fetch(url,{headers:{Accept:"application/json"},signal:controller.signal});const body=await r.text();if(!r.ok)throw new Error("Borsa mum API HTTP "+r.status+": "+body.slice(0,180));try{return body?JSON.parse(body):[];}catch{throw new Error("Borsa mum API geçersiz JSON döndürdü.");}}finally{clearTimeout(timer);}
}
let binanceTrSymbolsCache={at:0,types:new Map()};
async function getBinanceTrSymbolTypes(){
 if(binanceTrSymbolsCache.types.size&&Date.now()-binanceTrSymbolsCache.at<5*60*1000)return binanceTrSymbolsCache.types;
 const payload=await fetchCandleJson("https://www.binance.tr/open/v1/common/symbols");
 if(Number(payload?.code)!==0||!Array.isArray(payload?.data?.list))throw new Error("Binance TR sembol türleri alınamadı: "+(payload?.msg||"beklenmeyen sembol listesi"));
 const types=new Map();
 for(const item of payload.data.list){const base=String(item.baseAsset||"").toUpperCase(),quote=String(item.quoteAsset||"").toUpperCase();if(base&&quote)types.set(base+"/"+quote,Number(item.type));}
 binanceTrSymbolsCache={at:Date.now(),types};return types;
}
function binanceTrKlineCandidates(market,symbolType){
 const base=String(market.base_asset||"").toUpperCase(),quote=String(market.quote_asset||"").toUpperCase(),compact=base+quote,underscored=base+"_"+quote;
 const main={url:"https://api.binance.me/api/v1/klines",symbol:compact,route:"MAIN"};
 // The official symbol catalogue currently exposes type 1 (MAIN) and type 2 (NEXT).
 // The documented cloudme-tr host is explicitly for the newer type-3 NEXTME symbols;
 // do not send type-2 pairs there as the previous implementation did.
 const next={url:"https://www.binance.tr/api/v1/klines",symbol:underscored,route:"NEXT"};
 const nextMe={url:"https://cloudme-tr.2meta.app/api/v1/klines",symbol:underscored,route:"NEXTME"};
 if(Number(symbolType)===1)return[main,next];
 if(Number(symbolType)===3)return[nextMe,next,main];
 if(Number(symbolType)===2)return[next,main,nextMe];
 // If symbol metadata is temporarily unavailable, try all documented routes, but
 // preserve the actual response/error from each rather than silently fabricating data.
 return[main,next,nextMe];
}
async function fetchBinanceTrCandles(market,interval,limit){
 let symbolTypes=null,metadataError=null;
 try{symbolTypes=await getBinanceTrSymbolTypes();}catch(e){metadataError=e?.message||String(e);}
 const pair=String(market.base_asset).toUpperCase()+"/"+String(market.quote_asset).toUpperCase();
 const symbolType=symbolTypes?.get(pair);
 const candidates=binanceTrKlineCandidates(market,symbolType);
 const errors=[];
 for(const candidate of candidates){
  try{
   const payload=await fetchCandleJson(candidate.url+"?symbol="+encodeURIComponent(candidate.symbol)+"&interval="+encodeURIComponent(interval)+"&limit="+limit);
   const rows=extractBinanceTrCandles(payload);
   if(rows.length)return{rows,route:candidate.route,symbolType:symbolType??null};
   errors.push(candidate.route+": boş mum listesi");
  }catch(e){errors.push(candidate.route+": "+(e?.message||String(e)));}
 }
 throw new Error("Binance TR mum verisi alınamadı ("+pair+"). "+errors.join(" | ")+(metadataError?" · Sembol türü bilgisi: "+metadataError:""));
}
function extractBinanceTrCandles(payload){
 // Binance TR's docs describe an envelope; the public kline route may return
 // Binance-compatible raw arrays too. Accept both, but reject malformed/error payloads.
 let rows;
 if(Array.isArray(payload)) rows=payload;
 else if(payload&&Number(payload.code)===0&&Array.isArray(payload.data)) rows=payload.data;
 else {
  const code=payload?.code??"yanıt yok",message=payload?.msg||payload?.message||payload?.error||"mum listesi bulunamadı";
  throw new Error("Binance TR mum API yanıtı geçersiz (code: "+code+"): "+message);
 }
 if(rows.some(row=>!Array.isArray(row)||row.length<6))throw new Error("Binance TR mum API beklenmeyen mum satırı döndürdü.");
 return rows;
}
function normalizeCandles(ex,type,raw,intervalMs,marketId){
 const rows=(raw||[]).map(c=>{
  if(ex==="BINANCE"||ex==="BINANCE_TR")return{t:+c[0],o:+c[1],h:+c[2],l:+c[3],c:+c[4],v:+c[5],q:+c[7]||0,n:+c[8]||0};
  if(ex==="BYBIT")return{t:+c[0],o:+c[1],h:+c[2],l:+c[3],c:+c[4],v:+c[5],q:+c[6]||0};
  if(ex==="OKX")return{t:+c[0],o:+c[1],h:+c[2],l:+c[3],c:+c[4],v:+c[5],q:+c[7]||0};
  if(ex==="KUCOIN"&&type==="spot")return{t:+c[0]*1000,o:+c[1],c:+c[2],h:+c[3],l:+c[4],v:+c[5],q:+c[6]||0};
  if(ex==="KUCOIN")return{t:+c[0],o:+c[1],h:+c[2],l:+c[3],c:+c[4],v:+c[5],q:+c[6]||0};
  if(ex==="GATEIO"&&type==="spot")return{t:+c[0]*1000,v:+c[1],c:+c[2],h:+c[3],l:+c[4],o:+c[5],q:+c[6]||0};
  if(ex==="GATEIO")return{t:+c.t*1000,v:+c.v,c:+c.c,h:+c.h,l:+c.l,o:+c.o,q:+c.sum||0};
  return null;
 }).filter(Boolean);
 const now=Date.now();
 return rows.filter(x=>Number.isFinite(x.t)&&x.t>0&&x.t+intervalMs<=now&&Number.isFinite(x.o)&&Number.isFinite(x.h)&&Number.isFinite(x.l)&&Number.isFinite(x.c)&&x.o>0&&x.c>0&&x.l>0&&x.h>=Math.max(x.o,x.c)&&x.l<=Math.min(x.o,x.c)&&Number.isFinite(x.v)&&x.v>=0)
 .map(x=>({market_id:Number(marketId),timeframe:null,candle_open_time:new Date(x.t).toISOString(),open_price:x.o,high_price:x.h,low_price:x.l,close_price:x.c,volume:x.v,quote_volume:x.q,trade_count:x.n??null,source:ex+"_PUBLIC_API",is_closed:true})).sort((a,b)=>a.candle_open_time.localeCompare(b.candle_open_time));
}
async function fetchExchangeCandles(market,timeframe,limit){
 const ex=market.exchangeCode,type=market.market_type,symbol=candleSymbol(market),intervalMs=candleIntervalMs[timeframe];
 const fetchTf=timeframe==="10m"?"5m":timeframe,apiInterval=candleApiInterval[fetchTf];
 const fetchMs=candleIntervalMs[fetchTf],count=Math.min(1000,fetchTf==="5m"&&timeframe==="10m"?limit*2+4:limit+2);
 let raw=[];
 if(ex==="BINANCE"||ex==="BINANCE_TR"){
  const host=ex==="BINANCE_TR"?"https://api.binance.me":type==="futures"?"https://fapi.binance.com":"https://data-api.binance.vision";
  const path=type==="futures"?"/fapi/v1/klines":ex==="BINANCE_TR"?"/api/v1/klines":"/api/v3/klines";
  const binanceInterval=fetchTf; // Binance spot/TR klines use 1m, 5m, 15m, 1h, 4h, 1d; numeric intervals belong to other exchange APIs.
  if(ex==="BINANCE_TR"){
   const result=await fetchBinanceTrCandles(market,binanceInterval,count);
   raw=result.rows;
  }else{
   const p=await fetchCandleJson(host+path+"?symbol="+encodeURIComponent(symbol)+"&interval="+binanceInterval+"&limit="+count);
   raw=p;
  }
 }else if(ex==="BYBIT"){
  const p=await fetchCandleJson("https://api.bybit.com/v5/market/kline?category="+(type==="spot"?"spot":"linear")+"&symbol="+encodeURIComponent(symbol)+"&interval="+(fetchTf==="1d"?"D":apiInterval)+"&limit="+count);
  if(p.retCode!==0)throw new Error("Bybit mum API: "+p.retMsg);raw=p.result?.list||[];
 }else if(ex==="OKX"){
  const p=await fetchCandleJson("https://www.okx.com/api/v5/market/candles?instId="+encodeURIComponent(symbol)+"&bar="+(fetchTf==="1d"?"1D":fetchTf==="1h"?"1H":fetchTf==="4h"?"4H":fetchTf)+"&limit="+count);
  if(p.code!=="0")throw new Error("OKX mum API: "+p.msg);raw=p.data||[];
 }else if(ex==="KUCOIN"&&type==="spot"){
  const k={"1m":"1min","5m":"5min","15m":"15min","1h":"1hour","4h":"4hour","1d":"1day"}[fetchTf];
  const now=Math.floor(Date.now()/1000),p=await fetchCandleJson("https://api.kucoin.com/api/v1/market/candles?symbol="+encodeURIComponent(symbol)+"&type="+k+"&startAt="+(now-Math.ceil(count*fetchMs/1000))+"&endAt="+now);
  if(p.code!=="200000")throw new Error("KuCoin mum API: "+p.msg);raw=p.data||[];
 }else if(ex==="KUCOIN"){
  const gran={"1m":1,"5m":5,"15m":15,"1h":60,"4h":240,"1d":1440}[fetchTf],now=Date.now(),p=await fetchCandleJson("https://api-futures.kucoin.com/api/v1/kline/query?symbol="+encodeURIComponent(symbol)+"&granularity="+gran+"&from="+(now-count*fetchMs)+"&to="+now);
  if(p.code!=="200000")throw new Error("KuCoin Futures mum API: "+p.msg);raw=p.data||[];
 }else if(ex==="GATEIO"&&type==="spot"){
  const now=Math.floor(Date.now()/1000),int={"1m":"1m","5m":"5m","15m":"15m","1h":"1h","4h":"4h","1d":"1d"}[fetchTf];
  raw=await fetchCandleJson("https://api.gateio.ws/api/v4/spot/candlesticks?currency_pair="+encodeURIComponent(symbol)+"&interval="+int+"&from="+(now-Math.ceil(count*fetchMs/1000))+"&to="+now);
 }else if(ex==="GATEIO"){
  const now=Math.floor(Date.now()/1000),int={"1m":"1m","5m":"5m","15m":"15m","1h":"1h","4h":"4h","1d":"1d"}[fetchTf];
  raw=await fetchCandleJson("https://api.gateio.ws/api/v4/futures/usdt/candlesticks?contract="+encodeURIComponent(symbol)+"&interval="+int+"&from="+(now-Math.ceil(count*fetchMs/1000))+"&to="+now);
 }else throw new Error("Bu borsa için doğrudan mum API bağlantısı yok: "+ex);
 let rows=normalizeCandles(ex,type,raw,fetchMs,market.id);
 rows=rows.map(x=>({...x,market_id:Number(market.id),timeframe:fetchTf}));
 if(timeframe==="10m"){
  const grouped=new Map(),rowsForBucket=new Map();for(const x of rows){const bucket=Math.floor(Date.parse(x.candle_open_time)/intervalMs)*intervalMs;const k=String(bucket);if(!rowsForBucket.has(k))rowsForBucket.set(k,[]);rowsForBucket.get(k).push(x);const prev=grouped.get(k);if(!prev)grouped.set(k,{...x,timeframe:"10m",candle_open_time:new Date(bucket).toISOString()});else{prev.high_price=Math.max(prev.high_price,x.high_price);prev.low_price=Math.min(prev.low_price,x.low_price);prev.close_price=x.close_price;prev.volume+=x.volume;prev.quote_volume=(prev.quote_volume||0)+(x.quote_volume||0);}}
  rows=[...grouped.values()].filter(x=>{const bucket=Date.parse(x.candle_open_time);const sourceRows=rowsForBucket.get(String(bucket));return sourceRows?.length===2&&Date.parse(sourceRows[1].candle_open_time)-Date.parse(sourceRows[0].candle_open_time)===candleIntervalMs["5m"];});
 }
 return rows.slice(-limit);
}
async function loadCandles(market,timeframe="5m",limit=500){
 if(!market?.id||!market?.exchangeCode||!market?.base_asset||!market?.quote_asset)throw new Error("Grafik için borsa ve market bilgileri eksik.");
 if(!candleIntervalMs[timeframe])throw new Error("Desteklenmeyen zaman aralığı: "+timeframe);
 const safeLimit=Math.max(1,Math.min(500,Number(limit)||250)),key=[market.exchangeCode,market.market_type,market.base_asset,market.quote_asset,market.symbol,timeframe,safeLimit].join("|"),now=Date.now(),cached=candleCache.get(key);
 if(cached&&now-cached.at<60000){try{validateCandleFreshness(cached.rows,timeframe,now);return cached.rows;}catch{candleCache.delete(key);}}
 const rows=await fetchExchangeCandles(market,timeframe,safeLimit);
 if(!rows.length)throw new Error("Borsa bu market ve zaman aralığı için kapanmış mum döndürmedi.");
 validateCandleFreshness(rows,timeframe,Date.now());
 candleCache.set(key,{at:Date.now(),rows});return rows;
}
let externalCache={at:0,value:null},externalFlight=null;
let listingsCache={at:0,value:[]},listingsFlight=null;
function cleanRssText(value){const dq=String.fromCharCode(34),sq=String.fromCharCode(39);return String(value||"").replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g,"$1").replace(/<[^>]*>/g,"").replace(/&amp;/g,"&").replace(/&lt;/g,"<").replace(/&gt;/g,">").replace(/&quot;/g,dq).replace(/&apos;/g,sq).trim();}
const coinNewsCache=new Map();
async function loadCoinNews(market){
 const coin=String(market?.base_asset||"").toUpperCase();if(!coin)return{ready:false,reason:"Haber için coin sembolü eksik.",items:[]};
 const cached=coinNewsCache.get(coin);if(cached&&Date.now()-cached.at<5*60*1000)return cached.value;
 const feeds=[{source:"CoinDesk",url:"https://www.coindesk.com/arc/outboundfeeds/rss/"},{source:"Cointelegraph",url:"https://cointelegraph.com/rss"}];
 const settled=await Promise.allSettled(feeds.map(x=>rawText(x.url)));
 const items=[],errors=[];
 settled.forEach((r,index)=>{
  if(r.status!=="fulfilled"){errors.push({source:feeds[index].source,error:String(r.reason?.message||r.reason)});return;}
  const xml=String(r.value||"");
  for(const match of xml.matchAll(/<item>([\s\S]*?)<\/item>/gi)){
   const block=match[1],title=cleanRssText(block.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1]),description=cleanRssText(block.match(/<description[^>]*>([\s\S]*?)<\/description>/i)?.[1]),link=cleanRssText(block.match(/<link[^>]*>([\s\S]*?)<\/link>/i)?.[1]),pub=cleanRssText(block.match(/<pubDate[^>]*>([\s\S]*?)<\/pubDate>/i)?.[1]);
   const hay=(title+" "+description).toUpperCase();
   if(!new RegExp("(^|[^A-Z0-9])"+coin+"([^A-Z0-9]|$)","i").test(hay))continue;
   const publishedAt=Date.parse(pub);items.push({title,description:description.slice(0,420),url:link||null,publishedAt:Number.isFinite(publishedAt)?new Date(publishedAt).toISOString():null,source:feeds[index].source,coin});
  }
 });
 items.sort((a,b)=>Date.parse(b.publishedAt||0)-Date.parse(a.publishedAt||0));
 const value={ready:items.length>0,coin,count:items.length,items:items.slice(0,12),fetchedAt:new Date().toISOString(),errors,sources:feeds.map(x=>x.source),reason:items.length?null:"Kaynaklarda bu coin sembolüyle eşleşen haber bulunamadı.",limitations:["RSS başlık ve açıklamasında coin sembolü aranır; kısa veya ortak semboller yanlış eşleşebilir.","Haber duygu skoru otomatik yatırım tavsiyesi değildir; içerik ve kaynak ayrıca okunmalıdır.","RSS kapsamı tüm haber sitelerini veya sosyal medyayı içermez."]};
 coinNewsCache.set(coin,{at:Date.now(),value});return value;
}
async function loadGlobalContext(){
 if(externalCache.value&&Date.now()-externalCache.at<5*60*1000)return externalCache.value;
 if(externalFlight)return externalFlight;
 externalFlight=(async()=>{
  const urls=[["DXY","DX-Y.NYB"],["S&P 500","%5EGSPC"],["Gold","GC%3DF"],["US 10Y yield","%5ETNX"]];
  const tasks=await Promise.allSettled([
   json("https://api.coinpaprika.com/v1/global"),
   json("https://api.alternative.me/fng/?limit=1"),
   ...urls.map(([,symbol])=>json("https://query1.finance.yahoo.com/v8/finance/chart/"+symbol+"?range=5d&interval=1d")),
   rawText("https://www.federalreserve.gov/feeds/press_all.xml")
  ]);
  const globalPayload=tasks[0].status==="fulfilled"?tasks[0].value:null,fngPayload=tasks[1].status==="fulfilled"?tasks[1].value:null;
  const value=normalizeExternalFactors(globalPayload,fngPayload,new Date().toISOString());
  value.macro=[];value.errors=[];
  urls.forEach(([name],i)=>{const r=tasks[i+2];if(r.status==="fulfilled"){const x=normalizeYahooChart(r.value,name);if(x)value.macro.push(x);else value.errors.push({source:name,error:"Geçerli gözlem bulunamadı."});}else value.errors.push({source:name,error:String(r.reason?.message||r.reason)});});
  const fed=tasks[6];
  if(fed.status==="fulfilled"){
   const xml=String(fed.value||"");const entries=[...xml.matchAll(/<item>([\s\S]*?)<\/item>/gi)].slice(0,8).map(m=>{const block=m[1],title=cleanRssText(block.match(/<title>([\s\S]*?)<\/title>/i)?.[1]),link=cleanRssText(block.match(/<link>([\s\S]*?)<\/link>/i)?.[1]),date=cleanRssText(block.match(/<pubDate>([\s\S]*?)<\/pubDate>/i)?.[1]);return title?{title,link:link||null,publishedAt:date||null,source:"Federal Reserve"}:null;}).filter(Boolean);
   value.fedUpdates=entries;
  }else{value.fedUpdates=[];value.errors.push({source:"Federal Reserve",error:String(fed.reason?.message||fed.reason)});}
  if(tasks[0].status==="rejected")value.errors.push({source:"CoinPaprika",error:String(tasks[0].reason?.message||tasks[0].reason)});
  if(tasks[1].status==="rejected")value.errors.push({source:"Alternative.me",error:String(tasks[1].reason?.message||tasks[1].reason)});
  value.sources=[...(value.sources||[]),"Yahoo Finance macro proxies","Federal Reserve press releases RSS"];
  value.limitations=[...(value.limitations||[]),"DXY, S&P 500, altın ve ABD 10 yıllık tahvil faizi günlük piyasa proxy'leridir; resmi FRED serisi veya ekonomik takvim değildir.","Fed RSS yalnızca yayımlanmış basın duyurularını gösterir; gelecek toplantı takvimi veya karar tahmini değildir."];
  externalCache={at:Date.now(),value};return value;
 })();
 try{return await externalFlight;}finally{externalFlight=null;}
}
async function loadNewListings(){
 if(listingsCache.at&&Date.now()-listingsCache.at<10*60*1000)return listingsCache.value;
 if(listingsFlight)return listingsFlight;
 listingsFlight=(async()=>{
  try{
   const coins=await json("https://api.coinpaprika.com/v1/coins");
   const value=(coins||[]).filter(x=>x.is_active===true&&(x.is_new===true||x.first_data_at&&Date.now()-Date.parse(x.first_data_at)<30*86400000)).sort((a,b)=>Date.parse(b.first_data_at||0)-Date.parse(a.first_data_at||0)).slice(0,100).map(x=>({id:x.id,name:x.name,symbol:x.symbol,rank:x.rank,isNew:!!x.is_new,firstDataAt:x.first_data_at||null,source:"CoinPaprika"}));
   listingsCache={at:Date.now(),value};return value;
  }catch(e){listingsCache={at:Date.now(),value:[]};return [];}
 })();try{return await listingsFlight;}finally{listingsFlight=null;}
}
const onchainWhaleCache=new Map();
const publicWhaleCache=new Map();let liquidationCache=null;
async function loadWhaleRadar(){
 const settled=await Promise.allSettled([
  json("https://coinlobster.com/api/public/whale-radar?window=4h"),
  json("https://coinlobster.com/api/public/onchain-whales"),
  json("https://coinlobster.com/api/public/crypto-whales")
 ]);
 const whaleRadar=settled[0].status==="fulfilled"?normalizeWhaleRadar(settled[0].value):{ready:false,count:0,coins:[],reason:"Genel balina radarı alınamadı: "+String(settled[0].reason?.message||settled[0].reason)};
 const onchain=settled[1].status==="fulfilled"?normalizeWhaleFeed(settled[1].value,""):{ready:false,count:0,transfers:[],reason:"On-chain balina kaynağına erişilemedi: "+String(settled[1].reason?.message||settled[1].reason)};
 const exchangeWhales=settled[2].status==="fulfilled"?normalizeExchangeWhales(settled[2].value,""):{ready:false,count:0,trades:[],reason:"Borsa balina kaynağına erişilemedi: "+String(settled[2].reason?.message||settled[2].reason)};
 const errors=[];
 if(!whaleRadar.ready)errors.push({source:"Genel balina radarı",error:whaleRadar.reason||"Beklenen veri yok."});
 if(settled[1].status==="rejected")errors.push({source:"On-chain",error:onchain.reason});
 if(settled[2].status==="rejected")errors.push({source:"Borsa balina",error:exchangeWhales.reason});
 return{ready:!!(whaleRadar.count||onchain.count||exchangeWhales.count),whaleRadar,onchain,exchangeWhales,fetchedAt:new Date().toISOString(),errors};
}
async function loadMarketLiquidations(){if(liquidationCache&&Date.now()-liquidationCache.at<60000)return liquidationCache.value;try{const payload=await json("https://coinlobster.com/api/public/liquidations");const value=normalizeLiquidations(payload);liquidationCache={at:Date.now(),value};return value;}catch(e){return{ready:false,reason:"Tasfiye verisi alınamadı: "+e.message,source:"CoinLobster"};}}
const flowCache=new Map();
async function loadVenueTrades(market,exchange){
 const base=String(market.base_asset).toUpperCase(),quote=String(market.quote_asset).toUpperCase(),futures=market.market_type==="futures";
 const symbol=futures?(exchange==="OKX"?base+"-USDT-SWAP":exchange==="KUCOIN"?base+"USDTM":exchange==="GATEIO"?base+"_USDT":base+"USDT"):(exchange==="OKX"||exchange==="KUCOIN"?base+"-"+quote:exchange==="GATEIO"?base+"_"+quote:base+quote);
 let rows=[],contractSize=1;
 if(futures){
  if(exchange==="BINANCE"){rows=await json("https://fapi.binance.com/fapi/v1/aggTrades?symbol="+symbol+"&limit=1000");}
  else if(exchange==="BYBIT"){const x=await json("https://api.bybit.com/v5/market/recent-trade?category=linear&symbol="+symbol+"&limit=1000");if(x.retCode!==0)throw new Error(x.retMsg);rows=x.result?.list||[];}
  else if(exchange==="OKX"){const x=await json("https://www.okx.com/api/v5/market/trades?instId="+symbol+"&limit=500");if(x.code!=="0")throw new Error(x.msg);rows=x.data||[];}
  else if(exchange==="KUCOIN"){const x=await json("https://api-futures.kucoin.com/api/v1/trade/history?symbol="+symbol);if(x.code!=="200000")throw new Error(x.msg);rows=x.data?.data||x.data||[];}
  else if(exchange==="GATEIO"){rows=await json("https://api.gateio.ws/api/v4/futures/usdt/trades?contract="+symbol+"&limit=1000");}
  else throw new Error("Vadeli işlem akışı desteklenmiyor.");
  const mid=rows.length?numeric(rows[0].price??rows[0].p??rows[0].px):1;
  contractSize=await futuresContractSize(exchange,symbol,base,mid);
 }else{
  if(exchange==="BINANCE"){rows=await json("https://data-api.binance.vision/api/v3/aggTrades?symbol="+symbol+"&limit=1000");}
  else if(exchange==="BINANCE_TR"){const types=await getBinanceTrSymbolTypes(),kind=types.get(base+"/"+quote);if(kind!=null&&Number(kind)!==1)throw new Error("Binance TR NEXT/NEXTME gerçekleşmiş toplu işlem uç noktası doğrulanmadı; CVD için bu kaynak kullanılmadı.");rows=await json("https://api.binance.me/api/v3/aggTrades?symbol="+symbol+"&limit=1000");}
  else if(exchange==="BYBIT"){const x=await json("https://api.bybit.com/v5/market/recent-trade?category=spot&symbol="+symbol+"&limit=1000");if(x.retCode!==0)throw new Error(x.retMsg);rows=x.result?.list||[];}
  else if(exchange==="OKX"){const x=await json("https://www.okx.com/api/v5/market/trades?instId="+symbol+"&limit=500");if(x.code!=="0")throw new Error(x.msg);rows=x.data||[];}
  else if(exchange==="KUCOIN"){const x=await json("https://api.kucoin.com/api/v1/market/histories?symbol="+symbol);if(x.code!=="200000")throw new Error(x.msg);rows=x.data||[];}
  else if(exchange==="GATEIO"){rows=await json("https://api.gateio.ws/api/v4/spot/trades?currency_pair="+symbol+"&limit=1000");}
  else throw new Error("Spot işlem akışı desteklenmiyor.");
 }
 return normalizeTrades(exchange,market.market_type,rows,contractSize);
}
async function exchangeLiquidityGroup(market,exchange){
 if(exchange==="BINANCE")return"BINANCE_GLOBAL";
 if(exchange==="BINANCE_TR"&&market.market_type==="spot"){
  try{const types=await getBinanceTrSymbolTypes(),kind=types.get(String(market.base_asset).toUpperCase()+"/"+String(market.quote_asset).toUpperCase());if(Number(kind)===1)return"BINANCE_GLOBAL";}catch{}
 }
 return exchange;
}
async function loadAggregatedCvd(market,windowMinutes=5){
 if(!market?.base_asset||!market?.quote_asset)return{ready:false,reason:"CVD için market kimliği eksik."};
 const futures=market.market_type==="futures",quote=String(market.quote_asset).toUpperCase();
 if(futures&&String(market.quote_asset).toUpperCase()!=="USDT")return{ready:false,reason:"CVD yalnızca USDT-margined lineer vadeli kontratlarda karşılaştırılır."};
 const key=[market.base_asset,market.quote_asset,market.market_type,windowMinutes].join("|"),old=flowCache.get(key);
 if(old&&Date.now()-old.at<10000)return old.value;
 const venues=futures?["BINANCE","BYBIT","OKX","KUCOIN","GATEIO"]:["BINANCE","BINANCE_TR","BYBIT","OKX","KUCOIN","GATEIO"];
 const results=await Promise.all(venues.map(async exchange=>{try{return{exchange,independenceGroup:await exchangeLiquidityGroup(market,exchange),trades:await loadVenueTrades(market,exchange)};}catch(e){return{exchange,independenceGroup:await exchangeLiquidityGroup(market,exchange),trades:[],reason:normalizeVenuePairError(exchange,e,market.base_asset,market.quote_asset)};}}));
 const value=aggregateCvd(results,{windowMinutes,now:Date.now(),minVenues:2});
 const enriched={...value,marketType:futures?"USDT-M futures":"spot",quote: futures?"USDT":quote,venues:value.venues.map(v=>({...v,reason:v.reason||results.find(r=>r.exchange===v.exchange)?.reason||null})),source:value.source+" · "+(futures?"USDT lineer kontrat miktarı temel coin'e normalize":"spot base-asset miktarı")};
 flowCache.set(key,{at:Date.now(),value:enriched});return enriched;
}
async function loadWhaleActivity(market){
 if(!market?.base_asset||!market?.quote_asset)return{ready:false,reason:"Market bilgisi eksik."};
 const coin=String(market.base_asset).toUpperCase(),cacheKey=coin,old=onchainWhaleCache.get(cacheKey);
 let onchain=old&&Date.now()-old.at<5*60*1000?old.value:null;
 if(!onchain){
  try{const payload=await json("https://coinlobster.com/api/public/onchain-whales");onchain=normalizeWhaleFeed(payload,coin);onchainWhaleCache.set(cacheKey,{at:Date.now(),value:onchain});}
  catch(e){onchain={ready:false,reason:"On-chain balina kaynağına erişilemedi: "+e.message,source:"CoinLobster"};}
 }
 let exchangeFlow={ready:false,reason:"Çoklu borsa işlem akışı bekleniyor."};
 try{
  const futures=market.market_type==="futures",venues=futures?["BINANCE","BYBIT","OKX","KUCOIN","GATEIO"]:["BINANCE","BINANCE_TR","BYBIT","OKX","KUCOIN","GATEIO"];
  const settled=await Promise.all(venues.map(async exchange=>{try{return{exchange,independenceGroup:await exchangeLiquidityGroup(market,exchange),trades:await loadVenueTrades(market,exchange),error:null};}catch(e){return{exchange,independenceGroup:await exchangeLiquidityGroup(market,exchange),trades:[],error:e?.message||String(e)};}}));
  const threshold=market.quote_asset==="TRY"?1000000:100000,seenGroups=new Set(),usable=settled.filter(x=>{if(!x.trades.length)return false;if(seenGroups.has(x.independenceGroup))return false;seenGroups.add(x.independenceGroup);return true;}),all=usable.flatMap(x=>x.trades.map(t=>({...t,exchange:x.exchange})));
  const large=all.filter(t=>t.quoteNotional>=threshold).sort((a,b)=>(b.timestamp||0)-(a.timestamp||0)).slice(0,60);
  exchangeFlow={ready:usable.length>0,source:"Multi-exchange public trades",marketType:futures?"USDT-M futures":"spot",quote:futures?"USDT":market.quote_asset,threshold,venueCount:venues.length,usableVenueCount:usable.length,count:large.length,largeTrades:large,buyNotional:large.filter(x=>x.aggressor==="BUY").reduce((a,x)=>a+x.quoteNotional,0),sellNotional:large.filter(x=>x.aggressor==="SELL").reduce((a,x)=>a+x.quoteNotional,0),venues:settled.map(x=>({exchange:x.exchange,tradeCount:x.trades.length,ready:x.trades.length>0,reason:x.error||(!usable.includes(x)&&x.trades.length?"Aynı likidite akışı zaten sayıldı.":null)})),limitations:["Büyük işlem eşiği seçilen kotasyon para birimindedir; TRY ve USDT tutarları birbirine eklenmez.","Futures kontrat miktarları doğrulanmış çarpanlarla base coin'e çevrilir.","Gerçekleşmiş işlemler borsa hesabını/cüzdan sahibini göstermez; balina kimliği tespit edilmez."]};
 }catch(e){exchangeFlow={ready:false,reason:"Çoklu borsa işlem akışı alınamadı: "+e.message};}

 return{ready:!!(onchain?.count||exchangeFlow?.ready||exchangeWhales?.count),coin,onchain,exchangeWhales,exchangeFlow,source:"CoinLobster on-chain + seçili borsanın işlem akışı",limitations:["On-chain DEX swap verisi yalnızca Ethereum, Base ve Arbitrum kapsar; diğer ağlarda veri yoktur.","Borsaya transfer tek başına alım/satım kararı değildir; cüzdan kimliği ve işlem amacı kesin kabul edilmez.","Ücretsiz CoinLobster akışı gecikmeli/sınırlı olabilir; verinin zamanı ekranda ayrıca gösterilmelidir."]};
}
const derivativesCache=new Map();
async function loadDerivativesContext(market){
 const base=String(market?.base_asset||"").toUpperCase();
 if(!base||market?.market_type!=="spot"&&market?.market_type!=="futures")return{ready:false,reason:"Türev verisi için coin kimliği gerekli."};
 const key=base,old=derivativesCache.get(key);if(old&&Date.now()-old.at<60000)return old.value;
 const symbol=base+"USDT";
 try{
  const [premium,oi,hist]=await Promise.allSettled([
   json("https://fapi.binance.com/fapi/v1/premiumIndex?symbol="+encodeURIComponent(symbol)),
   json("https://fapi.binance.com/fapi/v1/openInterest?symbol="+encodeURIComponent(symbol)),
   json("https://fapi.binance.com/futures/data/openInterestHist?symbol="+encodeURIComponent(symbol)+"&period=5m&limit=2")
  ]);
  if(premium.status!=="fulfilled"||oi.status!=="fulfilled")throw new Error("Binance USDT vadeli funding/açık pozisyon verisi alınamadı.");
  const p=premium.value,o=oi.value,history=hist.status==="fulfilled"?hist.value:[],funding=Number(p.lastFundingRate),openInterest=Number(o.openInterest),mark=Number(p.markPrice);
  if(!Number.isFinite(funding)||!Number.isFinite(openInterest)||!Number.isFinite(mark)||mark<=0)throw new Error("Vadeli veri alanları geçersiz.");
  const first=Number(history?.[0]?.sumOpenInterest),last=Number(history?.at(-1)?.sumOpenInterest),oiChangePct=first>0?(last/first-1)*100:null;
  const value={ready:true,source:"Binance USDT-M public futures",symbol,fundingRatePct:funding*100,nextFundingTime:Number(p.nextFundingTime)||null,markPrice:mark,indexPrice:Number(p.indexPrice)||null,openInterestContracts:openInterest,openInterestNotional:openInterest*mark,openInterestChange5mPct:oiChangePct,fetchedAt:new Date().toISOString(),warnings:[Math.abs(funding)>=0.0005?"Fonlama oranı yüksek; kalabalık pozisyon riski var.":null,oiChangePct!=null&&oiChangePct>=10?"Açık pozisyon 5 dakikada hızlı artmış; kaldıraç/likidasyon riski artabilir.":null].filter(Boolean)};
  derivativesCache.set(key,{at:Date.now(),value});return value;
 }catch(e){return{ready:false,reason:e.message,source:"Binance USDT-M public futures"};}
}
async function loadHealth(){return lastLiveHealth;}
module.exports={binanceTrKlineCandidates,extractBinanceTrCandles,cleanRssText,loadMarkets,loadCandles,loadHealth,loadOrderBook,loadAggregatedOrderBook,loadAggregatedCvd,loadCoinNews,loadGlobalContext,loadNewListings,loadWhaleActivity,loadWhaleRadar,loadMarketLiquidations,loadDerivativesContext,sameTickerSnapshot,tickerMap,buildLiveCatalog,normalizeCandles};
