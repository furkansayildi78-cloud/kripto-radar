const STEPS={"1m":60000,"5m":300000,"10m":600000,"15m":900000,"1h":3600000,"4h":14400000,"1d":86400000};
function validateCandleFreshness(rows=[],timeframe="5m",now=Date.now(),maxBars=3){
 const step=STEPS[timeframe];if(!step)throw new Error("Desteklenmeyen mum zaman aralığı: "+timeframe);
 const timed=(rows||[]).map(c=>({c,ts:Date.parse(c?.candle_open_time||c?.open_time||"")})).filter(x=>Number.isFinite(x.ts)&&x.ts>0);
 if(!timed.length)throw new Error("Mum zaman damgası yok veya geçersiz; güncel sinyal üretilmedi.");
 const newest=timed.reduce((a,b)=>b.ts>a.ts?b:a),ageMs=now-(newest.ts+step);
 if(ageMs< -step*2)throw new Error("Mum zamanı cihaz saatinden ileride; zaman damgası doğrulanmadı.");
 if(ageMs>step*maxBars)throw new Error("ESKİ MUM VERİSİ: Son kapanmış "+timeframe+" mumu "+Math.floor(ageMs/60000)+" dakika eski. Güncel mum gelmeden teknik sinyal, fiyat hedefi ve işlem planı üretilmez.");
 return{latestOpenTime:new Date(newest.ts).toISOString(),ageMs,ageMinutes:Math.max(0,Math.floor(ageMs/60000)),fresh:true};
}
module.exports={STEPS,validateCandleFreshness};