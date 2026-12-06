const symbol=process.env.BINANCE_TR_SMOKE_SYMBOL||"STRKTRY";
const interval=process.env.BINANCE_TR_SMOKE_INTERVAL||"5m";
const url="https://api.binance.me/api/v1/klines?symbol="+encodeURIComponent(symbol)+"&interval="+encodeURIComponent(interval)+"&limit=40";
const response=await fetch(url,{headers:{accept:"application/json"},signal:AbortSignal.timeout(15000)});
const body=await response.text();
if(response.status===451){console.log("SKIPPED: GitHub Actions runner is in a Binance TR restricted region (HTTP 451). This is an infrastructure/geolocation restriction; it does not validate or invalidate access from a user device in Türkiye.");process.exit(0);}
if(!response.ok)throw new Error("Binance TR HTTP "+response.status+": "+body.slice(0,250));
let payload;try{payload=JSON.parse(body);}catch{throw new Error("Binance TR geçersiz JSON: "+body.slice(0,250));}
if(Number(payload?.code)!==0||!Array.isArray(payload?.data))throw new Error("Binance TR beklenmeyen yanıt: "+JSON.stringify(payload).slice(0,500));
const now=Date.now(),rows=payload.data.filter(x=>Array.isArray(x)&&x.length>=6&&Number.isFinite(Number(x[0]))&&Number(x[0])>0&&Number.isFinite(Number(x[1]))&&Number.isFinite(Number(x[2]))&&Number.isFinite(Number(x[3]))&&Number.isFinite(Number(x[4]))&&Number(x[1])>0&&Number(x[4])>0&&Number(x[2])>=Math.max(Number(x[1]),Number(x[4]))&&Number(x[3])<=Math.min(Number(x[1]),Number(x[4]))&&Number(x[0])+300000<=now);
if(rows.length<30)throw new Error("Binance TR gerçek mum testi başarısız: "+symbol+" için 30 kapanmış 5m mum yok. Ham mum: "+payload.data.length+", geçerli kapanmış: "+rows.length);
console.log("Binance TR LIVE CANDLE SMOKE OK",JSON.stringify({symbol,interval,raw:payload.data.length,closedValid:rows.length,lastOpenTime:new Date(Number(rows.at(-1)[0])).toISOString(),lastClose:Number(rows.at(-1)[4])}));
