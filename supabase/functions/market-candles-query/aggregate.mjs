const CONFIG={
 "10m":{ms:10*60*1000,count:2},
 "15m":{ms:15*60*1000,count:3},
 "1h":{ms:60*60*1000,count:12},
 "4h":{ms:4*60*60*1000,count:48},
 "1d":{ms:24*60*60*1000,count:288}
};
const num=v=>Number.isFinite(Number(v))?Number(v):0;
export function aggregateCandles5m(rows,timeframe,limit=250){
 const conf=CONFIG[timeframe];
 if(!conf)throw new Error("Unsupported aggregated timeframe: "+timeframe);
 const groups=new Map();
 for(const row of rows||[]){
  const ts=Date.parse(row.candle_open_time);
  if(!Number.isFinite(ts)||row.is_closed!==true)continue;
  const bucket=Math.floor(ts/conf.ms)*conf.ms;
  if(!groups.has(bucket))groups.set(bucket,[]);
  groups.get(bucket).push(row);
 }
 const candles=[];
 for(const [bucket,items] of groups){
  if(items.length!==conf.count)continue;
  items.sort((a,b)=>Date.parse(a.candle_open_time)-Date.parse(b.candle_open_time));
  candles.push({
   market_id:items[0].market_id,
   timeframe,
   candle_open_time:new Date(bucket).toISOString(),
   open_price:num(items[0].open_price),
   high_price:Math.max(...items.map(x=>num(x.high_price))),
   low_price:Math.min(...items.map(x=>num(x.low_price))),
   close_price:num(items.at(-1).close_price),
   volume:items.reduce((a,x)=>a+num(x.volume),0),
   quote_volume:items.reduce((a,x)=>a+num(x.quote_volume),0),
   trade_count:items.reduce((a,x)=>a+num(x.trade_count),0),
   source:"aggregated_from_5m",
   is_closed:true
  });
 }
 return candles.sort((a,b)=>Date.parse(b.candle_open_time)-Date.parse(a.candle_open_time)).slice(0,Math.max(1,limit)).reverse();
}
