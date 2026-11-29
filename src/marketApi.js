const BASE=process.env.EXPO_PUBLIC_SUPABASE_URL,KEY=process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;
const PAGE=1000;
async function rest(path,signal){
 if(!BASE||!KEY)throw new Error("Supabase ayarları eksik: EXPO_PUBLIC_SUPABASE_URL ve EXPO_PUBLIC_SUPABASE_ANON_KEY.");
 const r=await fetch(`${BASE}/rest/v1/${path}`,{headers:{apikey:KEY,Authorization:`Bearer ${KEY}`,Accept:"application/json"},signal});
 const t=await r.text();if(!r.ok)throw new Error(`Supabase HTTP ${r.status}: ${t.slice(0,240)}`);
 try{return t?JSON.parse(t):[]}catch{throw new Error("Supabase geçersiz JSON döndürdü.");}
}
async function loadMarkets({limit=5000,exchange="Tümü",marketType="Tümü",quote="Tümü",search=""}={}){
 const out=[];for(let offset=0;offset<limit;offset+=PAGE){
  const q=new URLSearchParams({select:"id,symbol,base_asset,quote_asset,market_type,is_active,exchanges(code,name),market_data(price,change_24h,volume_24h,high_24h,low_24h,updated_at)",is_active:"eq.true",order:"base_asset.asc",limit:String(Math.min(PAGE,limit-offset)),offset:String(offset)});
  if(marketType!=="Tümü")q.set("market_type",`eq.${marketType}`);
  if(quote!=="Tümü")q.set("quote_asset",`eq.${quote}`);
  const batch=await rest(`markets?${q}`);out.push(...batch);
  if(batch.length<PAGE)break;
 }
 const needle=search.trim().toLowerCase();
 return out.filter(x=>(exchange==="Tümü"||x.exchanges?.code===exchange)&&(!needle||`${x.base_asset} ${x.symbol}`.toLowerCase().includes(needle))).map(x=>({...x,priceData:Array.isArray(x.market_data)?x.market_data[0]:x.market_data,exchangeCode:x.exchanges?.code||"?"}));
}
async function loadCandles(id,timeframe="5m",limit=250){
 const aggregate10=timeframe==="10m",sourceTf=aggregate10?"5m":timeframe,fetchLimit=aggregate10?Math.min(1000,limit*2+2):limit;
 const q=new URLSearchParams({select:"candle_open_time,open_price,high_price,low_price,close_price,volume",market_id:`eq.${id}`,timeframe:`eq.${sourceTf}`,is_closed:"eq.true",order:"candle_open_time.desc",limit:String(fetchLimit)});
 let rows=(await rest(`market_candles_real?${q}`)).reverse();
 if(aggregate10){
  const groups=new Map();for(const c of rows){const ms=new Date(c.candle_open_time).getTime(),bucket=Math.floor(ms/600000)*600000,k=String(bucket),g=groups.get(k);
   if(!g)groups.set(k,{candle_open_time:new Date(bucket).toISOString(),open_price:c.open_price,high_price:c.high_price,low_price:c.low_price,close_price:c.close_price,volume:Number(c.volume||0),_count:1});
   else{g.high_price=Math.max(Number(g.high_price),Number(c.high_price));g.low_price=Math.min(Number(g.low_price),Number(c.low_price));g.close_price=c.close_price;g.volume+=Number(c.volume||0);g._count++;}
  }
  rows=[...groups.values()].filter(x=>x._count===2).map(({_count,...x})=>x);
 }
 return rows.slice(-limit);
}
async function loadHealth(){
 const rows=await rest("market_data?select=updated_at&order=updated_at.desc&limit=1"),last=rows[0]?.updated_at;
 const age=last?Date.now()-new Date(last).getTime():Infinity;
 return{lastUpdated:last||null,ageMinutes:Number.isFinite(age)&&age>=0?Math.round(age/60000):null,isLive:Number.isFinite(age)&&age>=0&&age<=600000};
}
module.exports={loadMarkets,loadCandles,loadHealth};
