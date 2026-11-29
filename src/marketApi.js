const BASE=process.env.EXPO_PUBLIC_SUPABASE_URL,KEY=process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;
const PAGE=1000;
let lastLiveHealth={lastUpdated:null,ageMinutes:null,isLive:false,sources:[],errors:[]};
async function rest(path,signal){
 if(!BASE||!KEY)throw new Error("Supabase ayarları eksik: EXPO_PUBLIC_SUPABASE_URL ve EXPO_PUBLIC_SUPABASE_ANON_KEY.");
 const r=await fetch(`${BASE}/rest/v1/${path}`,{headers:{apikey:KEY,Authorization:`Bearer ${KEY}`,Accept:"application/json"},signal});
 const t=await r.text();if(!r.ok)throw new Error(`Supabase HTTP ${r.status}: ${t.slice(0,240)}`);
 try{return t?JSON.parse(t):[]}catch{throw new Error("Supabase geçersiz JSON döndürdü.");}
}
async function json(url){
 const r=await fetch(url,{headers:{Accept:"application/json"},signal:AbortSignal.timeout(12000)});
 const t=await r.text();if(!r.ok)throw new Error(`HTTP ${r.status}: ${t.slice(0,160)}`);
 try{return t?JSON.parse(t):[]}catch{throw new Error("Borsa geçersiz JSON döndürdü: "+url);}
}
const num=v=>Number.isFinite(Number(v))?Number(v):0;
const canonical=(base,quote,type)=>type==="futures"?`${base}/USDT:USDT`:`${base}/${quote}`;
function tickerMap(code,type,data){
 const out=new Map();
 const put=(key,p)=>{if(key&&num(p.price)>0)out.set(key,{price:num(p.price),change_24h:num(p.change),volume_24h:num(p.volume),high_24h:num(p.high),low_24h:num(p.low),source:code,fetchedAt:new Date().toISOString()});};
 if(code==="BINANCE"||code==="BINANCE_TR"){
  for(const t of data??[])put(type==="futures"?canonical(t.symbol.replace(/USDT$/,""),"USDT",type):canonical(t.symbol.replace(/(USDT|USDC|TRY)$/,""),t.symbol.match(/(USDT|USDC|TRY)$/)?.[0]||"USDT",type),{price:t.lastPrice,change:t.priceChangePercent,volume:t.quoteVolume,high:t.highPrice,low:t.lowPrice});
 }else if(code==="BYBIT"){
  for(const t of data??[])put(type==="futures"?canonical(t.symbol.replace(/USDT$/,""),"USDT",type):(()=>{const q=["USDT","USDC","TRY"].find(x=>t.symbol.endsWith(x))||"USDT";return canonical(t.symbol.slice(0,-q.length),q,type);})(),{price:t.lastPrice,change:num(t.price24hPcnt)*100,volume:t.turnover24h,high:t.highPrice24h,low:t.lowPrice24h});
 }else if(code==="OKX"){
  for(const t of data??[]){const parts=t.instId.split("-");const base=parts[0],quote=type==="futures"?"USDT":parts[1];const key=type==="futures"?canonical(base,"USDT",type):canonical(base,quote,type);const open=num(t.open24h),last=num(t.last);put(key,{price:last,change:open>0?(last/open-1)*100:0,volume:t.volCcy24h,high:t.high24h,low:t.low24h});}
 }else if(code==="KUCOIN"){
  for(const t of data??[]){const base=type==="futures"?String(t.symbol||"").replace(/USDTM$/,"").replace(/^XBT$/,"BTC"):String(t.symbol||"").split("-")[0];const quote=type==="futures"?"USDT":String(t.symbol||"").split("-")[1];put(canonical(base,quote,type),type==="futures"?{price:t.lastTradePrice??t.markPrice,change:num(t.priceChgPct)*100,volume:t.turnoverOf24h,high:t.highPrice,low:t.lowPrice}:{price:t.last,change:num(t.changeRate)*100,volume:t.volValue,high:t.high,low:t.low});}
 }else if(code==="GATEIO"){
  for(const t of data??[]){const raw=type==="futures"?t.contract:t.currency_pair;const [base,quote]=String(raw||"").split("_");put(canonical(base,quote,type),{price:t.last,change:t.change_percentage,volume:t.quote_volume??t.volume_24h_quote,high:t.high_24h,low:t.low_24h});}
 }
 return out;
}
async function fetchExchange(code,type){
 let data;
 if(code==="BINANCE")data=await json(type==="futures"?"https://fapi.binance.com/fapi/v1/ticker/24hr":"https://api.binance.com/api/v3/ticker/24hr");
 else if(code==="BINANCE_TR"){if(type!=="spot")throw new Error("Binance TR yalnızca spot destekler.");data=await json("https://api.binance.me/api/v3/ticker/24hr");}
 else if(code==="BYBIT"){const x=await json(`https://api.bybit.com/v5/market/tickers?category=${type==="spot"?"spot":"linear"}`);if(x.retCode!==0)throw new Error("Bybit: "+x.retMsg);data=x.result?.list??[];}
 else if(code==="OKX"){const x=await json(`https://www.okx.com/api/v5/market/tickers?instType=${type==="spot"?"SPOT":"SWAP"}`);if(x.code!=="0")throw new Error("OKX: "+x.msg);data=x.data??[];}
 else if(code==="KUCOIN"){if(type==="spot"){const x=await json("https://api.kucoin.com/api/v1/market/allTickers");if(x.code!=="200000")throw new Error("KuCoin: "+x.msg);data=x.data?.ticker??[];}else{const x=await json("https://api-futures.kucoin.com/api/v1/contracts/active");if(x.code!=="200000")throw new Error("KuCoin Futures: "+x.msg);data=(x.data??[]).filter(t=>t.status==="Open"&&t.quoteCurrency==="USDT"&&t.settleCurrency==="USDT"&&t.expireDate==null);}}
 else if(code==="GATEIO"){data=await json(type==="spot"?"https://api.gateio.ws/api/v4/spot/tickers":"https://api.gateio.ws/api/v4/futures/usdt/tickers");}
 else throw new Error("Desteklenmeyen borsa: "+code);
 return tickerMap(code,type,data);
}
async function loadMarkets({limit=5000,exchange="Tümü",marketType="Tümü",quote="Tümü",search=""}={}){
 const out=[];for(let offset=0;offset<limit;offset+=PAGE){
  const q=new URLSearchParams({select:"id,symbol,base_asset,quote_asset,market_type,is_active,exchanges(code,name)",is_active:"eq.true",order:"base_asset.asc",limit:String(Math.min(PAGE,limit-offset)),offset:String(offset)});
  if(marketType!=="Tümü")q.set("market_type",`eq.${marketType}`);
  if(quote!=="Tümü")q.set("quote_asset",`eq.${quote}`);
  const batch=await rest(`markets?${q}`);out.push(...batch);if(batch.length<PAGE)break;
 }
 const chosen=out.filter(x=>(exchange==="Tümü"||x.exchanges?.code===exchange));
 const groups=new Map();
 for(const x of chosen){const code=x.exchanges?.code,type=x.market_type;if(!code)continue;const key=code+"|"+type;if(!groups.has(key))groups.set(key,{code,type});}
 const prices=new Map(),sources=[],errors=[];
 await Promise.all([...groups.values()].map(async g=>{try{const m=await fetchExchange(g.code,g.type);for(const [k,v] of m)prices.set(g.code+"|"+g.type+"|"+k,v);sources.push(g.code+" "+g.type);}catch(e){errors.push({exchange:g.code,marketType:g.type,error:e.message});}}));
 const needle=search.trim().toLowerCase();
 const rows=chosen.filter(x=>(quote==="Tümü"||x.quote_asset===quote)&&(!needle||`${x.base_asset} ${x.symbol}`.toLowerCase().includes(needle))).map(x=>{const code=x.exchanges?.code||"?";const key=canonical(x.base_asset,x.quote_asset,x.market_type);const priceData=prices.get(code+"|"+x.market_type+"|"+key)||null;return {...x,priceData,exchangeCode:code,dataSource:priceData?.source||null};});
 const valid=rows.filter(x=>x.priceData?.price>0).length;
 const now=new Date().toISOString();
 lastLiveHealth={lastUpdated:now,ageMinutes:0,isLive:valid>0&&errors.length===0,isPartial:valid>0&&errors.length>0,sources:[...new Set(sources)],errors,liveMarkets:valid,requestedMarkets:rows.length};
 if(valid===0)throw new Error("Resmî borsa API'lerinden canlı fiyat alınamadı. Önbellekteki eski fiyatlar gösterilmedi. "+errors.map(e=>e.exchange+": "+e.error).join(" | "));
 return rows;
}
async function loadCandles(market,timeframe="5m",limit=250){
 if(!market||typeof market!=="object")throw new Error("Grafik için market bilgisi eksik.");
 const ex=String(market.exchangeCode||"").toUpperCase(),type=String(market.market_type||"spot").toLowerCase(),base=String(market.base_asset||"").toUpperCase(),quote=String(market.quote_asset||"USDT").toUpperCase();
 const tf=timeframe==="10m"?"5m":timeframe,ms=({"1m":60000,"5m":300000,"15m":900000,"1h":3600000,"4h":14400000,"1d":86400000})[tf];
 if(!ex||!base||!ms)throw new Error("Borsa, coin veya zaman aralığı eksik.");
 const now=Date.now(),from=now-limit*ms-ms*3,sym=(base+quote).replace(/[^A-Z0-9]/g,""),okx=type==="futures"?base+"-"+quote+"-SWAP":base+"-"+quote,kuBase=base==="BTC"?"XBT":base,ku=type==="futures"?kuBase+quote+"M":kuBase+"-"+quote,gate=base+"_"+quote;
 const parse=(raw,map)=>raw.map(map).filter(c=>c&&c.t>0&&c.o>0&&c.h>0&&c.l>0&&c.c>0&&c.close<=now).sort((x,y)=>x.t-y.t);
 let rows=[];
 if(ex==="BINANCE"||ex==="BINANCE_TR"){
  const host=ex==="BINANCE_TR"?"https://api.binance.me":type==="futures"?"https://fapi.binance.com":"https://api.binance.com",path=type==="futures"?"/fapi/v1/klines":ex==="BINANCE_TR"?"/api/v1/klines":"/api/v3/klines";
  const raw=await json(urlWith(host+path,{symbol:sym,interval:tf,startTime:String(from),limit:String(Math.min(1000,limit+5))}));
  rows=parse(raw,c=>({t:+c[0],o:+c[1],h:+c[2],l:+c[3],c:+c[4],v:+c[5],close:+c[6]+1}));
 }else if(ex==="BYBIT"){
  const iv=({"1m":"1","5m":"5","15m":"15","1h":"60","4h":"240","1d":"D"})[tf],x=await json(urlWith("https://api.bybit.com/v5/market/kline",{category:type==="spot"?"spot":"linear",symbol:sym,interval:iv,start:String(from),end:String(now),limit:String(Math.min(1000,limit+5))}));
  if(x.retCode!==0)throw new Error("Bybit: "+x.retMsg);
  rows=parse(x.result?.list??[],c=>({t:+c[0],o:+c[1],h:+c[2],l:+c[3],c:+c[4],v:+c[5],close:+c[0]+ms}));
 }else if(ex==="OKX"){
  const bar=({"1m":"1m","5m":"5m","15m":"15m","1h":"1H","4h":"4H","1d":"1D"})[tf],x=await json(urlWith("https://www.okx.com/api/v5/market/candles",{instId:okx,bar,limit:String(Math.min(300,limit+5))}));
  if(x.code!=="0")throw new Error("OKX: "+x.msg);
  rows=parse(x.data??[],c=>({t:+c[0],o:+c[1],h:+c[2],l:+c[3],c:+c[4],v:+c[5],close:+c[0]+ms}));
 }else if(ex==="KUCOIN"&&type==="spot"){
  const kt=({"1m":"1min","5m":"5min","15m":"15min","1h":"1hour","4h":"4hour","1d":"1day"})[tf],x=await json(urlWith("https://api.kucoin.com/api/v1/market/candles",{symbol:ku,type:kt,startAt:String(Math.floor(from/1000)),endAt:String(Math.floor(now/1000))}));
  if(x.code!=="200000")throw new Error("KuCoin: "+x.msg);
  rows=parse(x.data??[],c=>({t:+c[0]*1000,o:+c[1],c:+c[2],h:+c[3],l:+c[4],v:+c[5],close:(+c[0])*1000+ms}));
 }else if(ex==="KUCOIN"&&type==="futures"){
  const gran=({"1m":"1","5m":"5","15m":"15","1h":"60","4h":"240","1d":"1440"})[tf],x=await json(urlWith("https://api-futures.kucoin.com/api/v1/kline/query",{symbol:ku,granularity:gran,from:String(from),to:String(now)}));
  if(x.code!=="200000")throw new Error("KuCoin Futures: "+x.msg);
  rows=parse(x.data??[],c=>({t:+c[0],o:+c[1],h:+c[2],l:+c[3],c:+c[4],v:+c[5],close:+c[0]+ms}));
 }else if(ex==="GATEIO"&&type==="spot"){
  const raw=await json(urlWith("https://api.gateio.ws/api/v4/spot/candlesticks",{currency_pair:gate,interval:tf,from:String(Math.floor(from/1000)),to:String(Math.floor(now/1000)),limit:String(Math.min(1000,limit+5))}));
  rows=parse(raw,c=>({t:+c[0]*1000,v:+c[1],c:+c[2],h:+c[3],l:+c[4],o:+c[5],close:(+c[0])*1000+ms}));
 }else if(ex==="GATEIO"&&type==="futures"){
  const raw=await json(urlWith("https://api.gateio.ws/api/v4/futures/usdt/candlesticks",{contract:gate,interval:tf,from:String(Math.floor(from/1000)),to:String(Math.floor(now/1000)),limit:String(Math.min(1000,limit+5))}));
  rows=parse(raw,c=>({t:+c.t*1000,o:+c.o,h:+c.h,l:+c.l,c:+c.c,v:+c.v,close:+c.t*1000+ms}));
 }else throw new Error("Desteklenmeyen mum kaynağı: "+ex+"/"+type);
 if(timeframe==="10m"){const groups=new Map();for(const c of rows){const t=Math.floor(c.t/600000)*600000,k=String(t),g=groups.get(k);if(!g)groups.set(k,{t,o:c.o,h:c.h,l:c.l,c:c.c,v:num(c.v),close:t+600000,n:1});else{g.h=Math.max(g.h,c.h);g.l=Math.min(g.l,c.l);g.c=c.c;g.v+=num(c.v);g.n++;}}rows=[...groups.values()].filter(x=>x.n===2).map(({n,...x})=>x);}
 return rows.slice(-limit).map(c=>({...c,candle_open_time:new Date(c.t).toISOString(),open_price:c.o,high_price:c.h,low_price:c.l,close_price:c.c,volume:c.v}));
}
async function loadHealth(){return lastLiveHealth;}
module.exports={loadMarkets,loadCandles,loadHealth};
