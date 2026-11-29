import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { aggregateCandles5m } from "./aggregate.mjs";

const SUPABASE_URL=Deno.env.get("SUPABASE_URL")||"";
const SERVICE_KEY=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")||"";
const PAGE=1000;
const TIMEFRAMES=new Set(["1m","5m","10m","15m","1h","4h","1d"]);
const CORS={"Access-Control-Allow-Origin":"*","Access-Control-Allow-Headers":"authorization, apikey, content-type, x-client-info","Access-Control-Allow-Methods":"POST, OPTIONS","Content-Type":"application/json"};
function respond(body,status=200){return new Response(JSON.stringify(body),{status,headers:CORS});}
async function fetchRows(marketId,timeframe,limit){
 const all=[];
 for(let offset=0;offset<limit;offset+=PAGE){
  const url=new URL(SUPABASE_URL+"/rest/v1/market_candles_real");
  url.searchParams.set("select","market_id,timeframe,candle_open_time,open_price,high_price,low_price,close_price,volume,quote_volume,trade_count,source,is_closed");
  url.searchParams.set("market_id","eq."+marketId);
  url.searchParams.set("timeframe","eq."+timeframe);
  url.searchParams.set("is_closed","eq.true");
  url.searchParams.set("order","candle_open_time.desc");
  url.searchParams.set("limit",String(Math.min(PAGE,limit-offset)));
  url.searchParams.set("offset",String(offset));
  const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),12000);
  let response;
  try{response=await fetch(url,{headers:{apikey:SERVICE_KEY,Authorization:"Bearer "+SERVICE_KEY,Accept:"application/json"},signal:controller.signal});}
  finally{clearTimeout(timer);}
  if(!response.ok)throw new Error("Candle store HTTP "+response.status+": "+(await response.text()).slice(0,200));
  const batch=await response.json();
  if(!Array.isArray(batch))throw new Error("Candle store returned an invalid payload.");
  all.push(...batch);
  if(batch.length<Math.min(PAGE,limit-offset))break;
 }
 return all;
}
Deno.serve(async req=>{
 if(req.method==="OPTIONS")return new Response("ok",{headers:CORS});
 if(req.method!=="POST")return respond({error:"POST required"},405);
 if(!SUPABASE_URL||!SERVICE_KEY)return respond({error:"Server candle storage is not configured."},503);
 try{
  const body=await req.json();
  const marketId=Number(body.market_id),timeframe=String(body.timeframe||"5m");
  const limit=Math.max(1,Math.min(1000,Math.floor(Number(body.limit)||250)));
  if(!Number.isSafeInteger(marketId)||marketId<=0)return respond({error:"Invalid market_id"},400);
  if(!TIMEFRAMES.has(timeframe))return respond({error:"Unsupported timeframe"},400);
  if(timeframe==="1m"||timeframe==="5m"){
   const rows=await fetchRows(marketId,timeframe,limit);
   return respond(rows.reverse());
  }
  const multiplier={"10m":2,"15m":3,"1h":12,"4h":48,"1d":288}[timeframe];
  const rawLimit=Math.min(15000,Math.max(1000,limit*multiplier));
  const raw=await fetchRows(marketId,"5m",rawLimit);
  return respond(aggregateCandles5m(raw,timeframe,limit));
 }catch(error){
  return respond({error:error instanceof Error?error.message:"Unknown candle query error"},500);
 }
});
