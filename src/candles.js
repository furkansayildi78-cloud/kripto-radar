const STEPS={"1m":60_000,"5m":300_000,"10m":600_000,"15m":900_000,"1h":3_600_000,"4h":14_400_000,"1d":86_400_000};
const close=c=>Number(c?.close_price??c?.close??c?.c??0);
function splitContinuousCandles(input=[],timeframe="5m"){
 const step=STEPS[timeframe];if(!step)throw new Error("Unsupported candle timeframe: "+timeframe);
 const rows=(input||[]).filter(c=>c&&c.is_closed!==false&&close(c)>0);
 const hasAnyTime=rows.some(c=>c.candle_open_time||c.open_time);
 if(!hasAnyTime)return{segments:[rows],gapCount:0,invalidTimeCount:0};
 const timed=rows.map(c=>({c,ts:Date.parse(c.candle_open_time||c.open_time||"")})).filter(x=>Number.isFinite(x.ts)).sort((a,b)=>a.ts-b.ts);
 const unique=[];for(const item of timed){if(unique.length&&unique.at(-1).ts===item.ts)unique[unique.length-1]=item;else unique.push(item);}
 const segments=[];let current=[],gapCount=0;
 for(const item of unique){if(current.length&&item.ts-current.at(-1).ts!==step){segments.push(current.map(x=>x.c));current=[];gapCount++;}current.push(item);}
 if(current.length)segments.push(current.map(x=>x.c));
 return{segments,gapCount,invalidTimeCount:rows.length-timed.length};
}
function latestContinuousCandles(input=[],timeframe="5m"){
 const result=splitContinuousCandles(input,timeframe);
 return{...result,candles:result.segments.at(-1)||[]};
}
function largestContinuousCandles(input=[],timeframe="5m"){
 const result=splitContinuousCandles(input,timeframe);
 const segments=[...result.segments].sort((a,b)=>b.length-a.length||Date.parse(b.at(-1)?.candle_open_time||0)-Date.parse(a.at(-1)?.candle_open_time||0));
 return{...result,candles:segments[0]||[],segmentsAvailable:result.segments.length};
}
module.exports={STEPS,splitContinuousCandles,latestContinuousCandles,largestContinuousCandles};
