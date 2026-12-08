import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
const URL = Deno.env.get("SUPABASE_URL")!;
const KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? Deno.env.get("SUPABASE_SECRET_KEY") ?? Deno.env.get("KR_SERVICE_ROLE_KEY")!;
const CRON = Deno.env.get("CRON_SECRET")!;
const db = createClient(URL, KEY, { auth: { persistSession: false, autoRefreshToken: false } });
const headers = { "Access-Control-Allow-Origin":"*", "Access-Control-Allow-Headers":"content-type,x-cron-secret", "Access-Control-Allow-Methods":"POST,OPTIONS" };
const reply = (v:unknown,s=200)=>new Response(JSON.stringify(v),{status:s,headers:{...headers,"Content-Type":"application/json"}});
const mins = [1,5];
const groups = [
  ["BINANCE","spot"],["BINANCE","futures"],["BINANCE_TR","spot"],
  ["BYBIT","spot"],["BYBIT","futures"],["OKX","spot"],["OKX","futures"],
  ["KUCOIN","spot"],["KUCOIN","futures"],["GATEIO","spot"],["GATEIO","futures"]
] as const;
function sym(ex:string,type:string,s:string,base:string,quote:string) {
  if(type==="spot") {
    if(ex==="GATEIO") return base+"_"+quote;
    if(ex==="OKX"||ex==="KUCOIN") return base+"-"+quote;
    return base+quote;
  }
  if(ex==="OKX") return base+"-USDT-SWAP";
  if(ex==="KUCOIN") return base+"USDTM";
  if(ex==="GATEIO") return base+"_USDT";
  return base+"USDT";
}
async function json(url:string) {
  const r=await fetch(url,{signal:AbortSignal.timeout(12000)});
  const t=await r.text();
  if(!r.ok) throw new Error("HTTP "+r.status+" "+t.slice(0,160));
  return JSON.parse(t);
}
function norm(ex:string,type:string,tf:number,raw:any[]):any[] {
  const ms=tf*60000;
  if(ex==="BINANCE"||ex==="BINANCE_TR") return raw.map(c=>({t:+c[0],o:+c[1],h:+c[2],l:+c[3],c:+c[4],v:+c[5],q:+c[7],n:+c[8],close:+c[6]}));
  if(ex==="BYBIT") return raw.map(c=>({t:+c[0],o:+c[1],h:+c[2],l:+c[3],c:+c[4],v:+c[5],q:+c[6],close:+c[0]+ms}));
  if(ex==="OKX") return raw.map(c=>({t:+c[0],o:+c[1],h:+c[2],l:+c[3],c:+c[4],v:+c[5],q:+c[7],close:+c[0]+ms}));
  if(ex==="KUCOIN" && type==="spot" && raw.length && Array.isArray(raw[0])) {
    // KuCoin spot rows: [time, open, close, high, low, volume, turnover]
    return raw.map(c=>({t:+c[0]*1000,o:+c[1],c:+c[2],h:+c[3],l:+c[4],v:+c[5],q:+c[6],close:(+c[0]+tf*60)*1000}));
  }
  if(ex==="GATEIO" && type==="spot" && raw.length && Array.isArray(raw[0])) {
    // Gate spot rows: [timestamp, volume, close, high, low, open, quote_volume]
    return raw.map(c=>({t:+c[0]*1000,v:+c[1],c:+c[2],h:+c[3],l:+c[4],o:+c[5],q:+c[6],close:(+c[0]+tf*60)*1000}));
  }
  if(ex==="GATEIO" && type==="futures") return raw.map(c=>({t:+c.t*1000,v:+c.v,c:+c.c,h:+c.h,l:+c.l,o:+c.o,q:+c.sum,close:(+c.t+tf*60)*1000}));
  return raw.map(c=>({t:+c[0],o:+c[1],h:+c[2],l:+c[3],c:+c[4],v:+c[5],q:+c[6],close:+c[0]+ms}));
}
async function fetchBars(ex:string,type:string,market:any,tf:number) {
  const interval=tf===1?"1m":"5m";
  const s=sym(ex,type,market.symbol,market.base_asset,market.quote_asset);
  let raw:any[]=[];
  if(ex==="BINANCE"||ex==="BINANCE_TR") {
    const host=ex==="BINANCE_TR"?"https://api.binance.me":type==="futures"?"https://fapi.binance.com":"https://data-api.binance.vision";
    const path=type==="futures"?"/fapi/v1/klines":ex==="BINANCE_TR"?"/api/v1/klines":"/api/v3/klines";
    const payload=await json(host+path+"?symbol="+encodeURIComponent(s)+"&interval="+interval+"&limit=3");
    if(ex==="BINANCE_TR") {
      if(Number(payload?.code)!==0 || !Array.isArray(payload?.data)) throw new Error("Binance TR Kline yanıtı beklenen code/data biçiminde değil.");
      raw=payload.data;
    } else {
      raw=payload;
    }
  } else if(ex==="BYBIT") {
    const category=type==="spot"?"spot":"linear";
    const d=await json("https://api.bybit.com/v5/market/kline?category="+category+"&symbol="+encodeURIComponent(s)+"&interval="+tf+"&limit=3");
    if(d.retCode!==0) throw new Error("Bybit "+d.retMsg);
    raw=d.result?.list??[];
  } else if(ex==="OKX") {
    const d=await json("https://www.okx.com/api/v5/market/candles?instId="+encodeURIComponent(s)+"&bar="+interval+"&limit=3");
    if(d.code!=="0") throw new Error("OKX "+d.msg);
    raw=d.data??[];
  } else if(ex==="KUCOIN"&&type==="spot") {
    const now=Math.floor(Date.now()/1000), span=tf*60*4;
    const d=await json("https://api.kucoin.com/api/v1/market/candles?symbol="+encodeURIComponent(s)+"&type="+tf+"min&startAt="+(now-span)+"&endAt="+now);
    if(d.code!=="200000") throw new Error("KuCoin "+d.msg);
    raw=d.data??[];
  } else if(ex==="KUCOIN") {
    const now=Date.now(),span=tf*60000*4;
    const d=await json("https://api-futures.kucoin.com/api/v1/kline/query?symbol="+encodeURIComponent(s)+"&granularity="+tf+"&from="+(now-span)+"&to="+now);
    if(d.code!=="200000") throw new Error("KuCoin Futures "+d.msg);
    raw=d.data??[];
  } else if(ex==="GATEIO"&&type==="spot") {
    const now=Math.floor(Date.now()/1000),span=tf*60*4;
    raw=await json("https://api.gateio.ws/api/v4/spot/candlesticks?currency_pair="+encodeURIComponent(s)+"&interval="+interval+"&from="+(now-span)+"&to="+now);
  } else {
    const now=Math.floor(Date.now()/1000),span=tf*60*4;
    raw=await json("https://api.gateio.ws/api/v4/futures/usdt/candlesticks?contract="+encodeURIComponent(s)+"&interval="+interval+"&from="+(now-span)+"&to="+now);
  }
  const bars=norm(ex,type,tf,raw);
  const now=Date.now();
  return bars.filter(b=>
    Number.isFinite(b.t)&&b.t>0&&Number.isFinite(b.close)&&b.close<=now&&
    Number.isFinite(b.o)&&Number.isFinite(b.h)&&Number.isFinite(b.l)&&Number.isFinite(b.c)&&
    b.o>0&&b.h>=Math.max(b.o,b.c)&&b.l<=Math.min(b.o,b.c)&&b.l>0&&b.c>0&&
    Number.isFinite(b.v??0)&&(b.v??0)>=0
  ).map(b=>({market_id:market.id,timeframe:tf+"m",candle_open_time:new Date(b.t).toISOString(),
      open_price:b.o,high_price:b.h,low_price:b.l,close_price:b.c,volume:b.v??0,
      quote_volume:b.q??null,trade_count:b.n??null,source:ex.toLowerCase()+"_"+type+"_live_api",is_closed:true}));
}
async function runGroup(ex:string,type:string) {
  const {data:exchange,error:ee}=await db.from("exchanges").select("id").eq("code",ex).maybeSingle();
  if(ee) throw ee;
  if(!exchange) return {exchange:ex,type,skipped:"exchange not configured"};

  const allMarkets:any[]=[];
  for(let offset=0;;offset+=1000) {
    const {data:page,error:me}=await db.from("markets").select("id,symbol,base_asset,quote_asset")
      .eq("exchange_id",exchange.id).eq("market_type",type).eq("is_active",true)
      .order("id").range(offset,offset+999);
    if(me) throw me;
    const rows=page??[];
    allMarkets.push(...rows);
    if(rows.length<1000) break;
  }
  if(!allMarkets.length) return {exchange:ex,type,markets:0,selected:0,saved:0,errors:0};

  // Select liquid markets separately per quote asset. TRY, USDT and USDC
  // volumes must not be compared as though they shared one unit.
  const byId=new Map(allMarkets.map((m:any)=>[String(m.id),m]));
  const quotes=[...new Set(allMarkets.map((m:any)=>String(m.quote_asset||"").toUpperCase()).filter(Boolean))];
  const selected=new Map<string,any>();
  const selectionErrors=[];
  for(const quote of quotes) {
    const ids=allMarkets.filter((m:any)=>String(m.quote_asset).toUpperCase()===quote).map((m:any)=>m.id);
    const rankedRows:any[]=[];
    let quoteFailed=false;
    // Keep PostgREST URL/filter sizes bounded for exchanges with thousands of markets.
    for(let offset=0;offset<ids.length;offset+=400) {
      const idBatch=ids.slice(offset,offset+400);
      const {data:ranked,error:pe}=await db.from("market_data").select("market_id,volume_24h")
        .in("market_id",idBatch).order("volume_24h",{ascending:false,nullsFirst:false}).limit(3);
      if(pe) {
        selectionErrors.push({quote,batchOffset:offset,error:pe.message});
        quoteFailed=true;
        break;
      }
      rankedRows.push(...(ranked??[]));
    }
    if(quoteFailed) continue;
    rankedRows.sort((a:any,b:any)=>Number(b.volume_24h??0)-Number(a.volume_24h??0));
    for(const row of rankedRows.slice(0,3)) {
      const market=byId.get(String(row.market_id));
      if(market) selected.set(String(market.id),{...market,volume24h:Number(row.volume_24h??0),quoteGroup:quote});
    }
  }
  const markets=[...selected.values()].sort((a,b)=>b.volume24h-a.volume24h);
  if(!markets.length) throw new Error("Canlı mum için quote bazında likit market seçilemedi: "+JSON.stringify(selectionErrors));
  let saved=0,errors=0;
  const details=[];
  const tasks=markets.flatMap((m:any)=>mins.map(tf=>({m,tf})));
  let nextTask=0;
  const concurrency=Math.min(4,tasks.length);
  const workers=Array.from({length:concurrency},async()=>{
    while(true) {
      const taskIndex=nextTask++;
      if(taskIndex>=tasks.length) return;
      const {m,tf}=tasks[taskIndex];
      try {
        const rows=await fetchBars(ex,type,m,tf);
        if(rows.length) {
          const {error:up}=await db.from("market_candles_real").upsert(rows,{onConflict:"market_id,timeframe,candle_open_time"});
          if(up) throw up;
          saved+=rows.length;
        }
      } catch(e) {
        errors++;
        if(details.length<8) details.push({symbol:m.symbol,timeframe:tf+"m",error:e instanceof Error?e.message:String(e)});
      }
    }
  });
  await Promise.all(workers);
  return {exchange:ex,type,activeMarkets:allMarkets.length,selectedMarkets:markets.length,quoteAssets:quotes,saved,errors,selectionErrors,details};
}
Deno.serve(async(req:Request)=>{
  if(req.method==="OPTIONS") return new Response("ok",{headers});
  if(req.method!=="POST") return reply({success:false,error:"POST required"},405);
  if(!URL||!KEY||!CRON) return reply({success:false,error:"Missing server environment"},500);
  if(req.headers.get("x-cron-secret")!==CRON) return reply({success:false,error:"Unauthorized"},401);
  const results=[];
  for(const [ex,type] of groups) {
    try { results.push(await runGroup(ex,type)); }
    catch(e) { results.push({exchange:ex,type,error:e instanceof Error?e.message:String(e)}); }
  }
  const saved=results.reduce((n:any,r:any)=>n+(r.saved??0),0);
  const errors=results.reduce((n:any,r:any)=>n+(r.errors??0)+(r.selectionErrors?.length??0)+(r.error?1:0),0);
  return reply({success:errors===0,processedGroups:results.length,savedRows:saved,errors,results});
});