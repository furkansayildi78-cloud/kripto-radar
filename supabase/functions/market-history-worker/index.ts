import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? Deno.env.get("SUPABASE_SECRET_KEY") ?? Deno.env.get("KR_SERVICE_ROLE_KEY")!;
const CRON = Deno.env.get("CRON_SECRET")!;
const db = createClient(SUPABASE_URL, KEY, { auth: { persistSession: false, autoRefreshToken: false } });
const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-cron-secret",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const MS = 300000;
const reply = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status, headers: { ...cors, "Content-Type": "application/json" } });

function cleanSymbol(exchange: string, type: string, symbol: string) {
  const s = symbol.toUpperCase();
  if (type === "spot") {
    const parts = s.split("/");
    if (exchange === "GATEIO") return parts.join("_");
    if (exchange === "KUCOIN" || exchange === "OKX") return parts.join("-");
    return parts.join("").replace(/[-_]/g, "");
  }
  const base = s.split("/")[0];
  switch (exchange) {
    case "BINANCE": return base + "USDT";
    case "BYBIT": return base + "USDT";
    case "OKX": return base + "-USDT-SWAP";
    case "KUCOIN": return base + "USDTM";
    case "GATEIO": return base + "_USDT";
    default: return s.replace(/[/:_-]/g, "");
  }
}
async function getJson(url: string) {
  const r = await fetch(url, { signal: AbortSignal.timeout(15000) });
  const body = await r.text();
  if (!r.ok) throw new Error("API HTTP " + r.status + ": " + body.slice(0,300));
  return JSON.parse(body);
}
function urlWith(base: string, params: Record<string,string>) {
  const query = Object.entries(params)
    .map(([k,v]) => encodeURIComponent(k) + "=" + encodeURIComponent(v))
    .join("&");
  return query ? base + (base.includes("?") ? "&" : "?") + query : base;
}
function exchangeForWindow(exchange: string) {
  if (exchange === "GATEIO") return 90;
  if (exchange === "OKX") return 100;
  return 900;
}
async function loadCandles(job: any) {
  const ex = String(job.exchange_code).toUpperCase();
  const type = String(job.market_type).toLowerCase();
  const symbol = cleanSymbol(ex, type, String(job.symbol));
  const start = Number(job.next_start_time ?? Date.now() - 24*3600000);
  const windowBars = exchangeForWindow(job.exchange_code);
  const end = Math.min(Date.now(), start + windowBars*MS);
  let raw: any[] = [];
  let source = ex.toLowerCase() + "_" + type + "_api";

  if (ex === "BINANCE" || ex === "BINANCE_TR") {
    const host = ex === "BINANCE_TR" ? "https://api.binance.me" : type === "futures" ? "https://fapi.binance.com" : "https://data-api.binance.vision";
    const path = type === "futures" ? "/fapi/v1/klines" : ex === "BINANCE_TR" ? "/api/v1/klines" : "/api/v3/klines";
    const payload = await getJson(urlWith(host + path, {symbol, interval:"5m", startTime:String(start), endTime:String(end), limit:"1000"}));
    if (ex === "BINANCE_TR") {
      if (Number(payload?.code) !== 0 || !Array.isArray(payload?.data)) {
        throw new Error("Binance TR Kline yanıtı beklenen code/data biçiminde değil.");
      }
      raw = payload.data;
    } else {
      raw = payload;
    }
    return { raw: raw.map((c:any[]) => ({t:Number(c[0]),o:+c[1],h:+c[2],l:+c[3],c:+c[4],v:+c[5],q:+c[7],n:+c[8],close:Number(c[6])})), source };
  }
  if (ex === "BYBIT") {
    const category = type === "spot" ? "spot" : "linear";
    const data = await getJson(urlWith("https://api.bybit.com/v5/market/kline", {category,symbol,interval:"5",start:String(start),end:String(end),limit:"1000"}));
    if (data.retCode !== 0) throw new Error("Bybit: " + data.retMsg);
    raw = data.result?.list ?? [];
    return { raw: raw.map((c:any[]) => ({t:+c[0],o:+c[1],h:+c[2],l:+c[3],c:+c[4],v:+c[5],q:+c[6],close:+c[0]+MS})), source };
  }
  if (ex === "OKX") {
    const data = await getJson(urlWith("https://www.okx.com/api/v5/market/history-candles", {instId:symbol,bar:"5m",after:String(end),limit:"100"}));
    if (data.code !== "0") throw new Error("OKX: " + data.msg);
    raw = data.data ?? [];
    return { raw: raw.map((c:any[]) => ({t:+c[0],o:+c[1],h:+c[2],l:+c[3],c:+c[4],v:+c[5],q:+c[7],close:+c[0]+MS})), source };
  }
  if (ex === "KUCOIN" && type === "spot") {
    const data = await getJson(urlWith("https://api.kucoin.com/api/v1/market/candles", {symbol,type:"5min",startAt:String(Math.floor(start/1000)),endAt:String(Math.floor(end/1000))}));
    if (data.code !== "200000") throw new Error("KuCoin: " + data.msg);
    raw = data.data ?? [];
    return { raw: raw.map((c:any[]) => ({t:+c[0]*1000,o:+c[1],c:+c[2],h:+c[3],l:+c[4],v:+c[5],q:+c[6],close:(+c[0]+300)*1000})), source };
  }
  if (ex === "KUCOIN" && type === "futures") {
    const data = await getJson(urlWith("https://api-futures.kucoin.com/api/v1/kline/query", {symbol,granularity:"5",from:String(start),to:String(end)}));
    if (data.code !== "200000") throw new Error("KuCoin Futures: " + data.msg);
    raw = data.data ?? [];
    return { raw: raw.map((c:any[]) => ({t:+c[0],o:+c[1],h:+c[2],l:+c[3],c:+c[4],v:+c[5],q:+c[6],close:+c[0]+MS})), source };
  }
  if (ex === "GATEIO" && type === "spot") {
    raw = await getJson(urlWith("https://api.gateio.ws/api/v4/spot/candlesticks", {currency_pair:symbol,interval:"5m",from:String(Math.floor(start/1000)),to:String(Math.floor(end/1000)),limit:"1000"}));
    return { raw: raw.map((c:any[]) => ({t:+c[0]*1000,v:+c[1],c:+c[2],h:+c[3],l:+c[4],o:+c[5],q:+c[6],close:(+c[0]+300)*1000})), source };
  }
  if (ex === "GATEIO" && type === "futures") {
    raw = await getJson(urlWith("https://api.gateio.ws/api/v4/futures/usdt/candlesticks", {contract:symbol,interval:"5m",from:String(Math.floor(start/1000)),to:String(Math.floor(end/1000))}));
    return { raw: raw.map((c:any) => ({t:+c.t*1000,o:+c.o,h:+c.h,l:+c.l,c:+c.c,v:+c.v,q:+c.sum,close:(+c.t+300)*1000})), source };
  }
  throw new Error("Desteklenmeyen borsa/pazar: " + ex + "/" + type);
}

async function processJob(job: any) {
  try {
    const {raw,source} = await loadCandles(job);
    const now = Date.now();
    const closed = raw.filter((c:any)=>
      Number.isFinite(c.t)&&c.t >= Number(job.next_start_time ?? 0)&&
      Number.isFinite(c.close)&&c.close <= now&&
      Number.isFinite(c.o)&&Number.isFinite(c.h)&&Number.isFinite(c.l)&&Number.isFinite(c.c)&&
      c.o>0&&c.c>0&&c.l>0&&c.h>=Math.max(c.o,c.c)&&c.l<=Math.min(c.o,c.c)&&
      Number.isFinite(c.v??0)&&(c.v??0)>=0
    ).sort((a:any,b:any)=>a.t-b.t);
    const rows = closed.map((c:any)=>({
      market_id:job.market_id,timeframe:"5m",candle_open_time:new Date(c.t).toISOString(),
      open_price:c.o,high_price:c.h,low_price:c.l,close_price:c.c,volume:c.v ?? 0,
      quote_volume:c.q ?? null,trade_count:c.n ?? null,source,is_closed:true
    }));
    if (rows.length) {
      const {error:saveError}=await db.from("market_candles_real").upsert(rows,{onConflict:"market_id,timeframe,candle_open_time"});
      if (saveError) throw new Error("Mum kaydetme: "+saveError.message);
    }
    const last = closed.length ? closed[closed.length-1].t : Number(job.next_start_time ?? Date.now());
    const pageLimit = job.exchange_code === "OKX" ? 100
      : job.exchange_code === "GATEIO" ? 90
      : job.exchange_code === "KUCOIN" && job.market_type === "futures" ? 200
      : 900;
    const more = raw.length >= pageLimit && last + MS < now;
    const next = more ? last + MS : null;
    const {error:updateError}=await db.from("market_history_sync").update({
      status:more?"pending":"completed",next_start_time:next,last_open_time:closed.length?new Date(last).toISOString():job.last_open_time,
      rows_saved:Number(job.rows_saved??0)+rows.length,attempts:0,last_error:null,updated_at:new Date().toISOString()
    }).eq("id",job.id);
    if (updateError) throw new Error("Görev güncelleme: "+updateError.message);
    return {success:true,job_id:job.id,exchange:job.exchange_code,market_type:job.market_type,symbol:job.symbol,received:raw.length,saved:rows.length,status:more?"pending":"completed"};
  } catch(e) {
    const msg=e instanceof Error?e.message:String(e);
    const tries=Number(job.attempts??0);
    await db.from("market_history_sync").update({
      status:tries<4?"pending":"failed",last_error:msg.slice(0,1800),updated_at:new Date().toISOString()
    }).eq("id",job.id);
    console.error("history-worker",job.id,msg);
    return {success:false,job_id:job.id,exchange:job.exchange_code,market_type:job.market_type,symbol:job.symbol,error:msg};
  }
}
Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", {headers:cors});
  if (req.method !== "POST") return reply({success:false,error:"POST gerekli"},405);
  if (!SUPABASE_URL || !KEY || !CRON) return reply({success:false,error:"Supabase servis ortam değişkenleri eksik"},500);
  if (req.headers.get("x-cron-secret") !== CRON) return reply({success:false,error:"Cron doğrulaması başarısız"},401);
  try {
    const {data:jobs,error:claimError} = await db.rpc("claim_market_history_jobs",{batch_limit:20});
    if (claimError) throw new Error("Görev alma: "+claimError.message);
    if (!jobs?.length) return reply({success:true,processed:0,message:"Bekleyen geçmiş veri görevi yok"});
    const results = await Promise.all(jobs.map((job: any) => processJob(job)));
    return reply({success:results.some(x=>x.success),processed:results.length,successCount:results.filter(x=>x.success).length,errorCount:results.filter(x=>!x.success).length,results});
  } catch(e) {
    const msg=e instanceof Error?e.message:String(e);
    console.error("history-worker-batch",msg);
    return reply({success:false,error:msg},500);
  }
});
