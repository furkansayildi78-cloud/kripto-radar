const n=v=>Number.isFinite(Number(v))?Number(v):0;
function ema(values,period){if(!values.length)return[];const k=2/(period+1),out=[n(values[0])];for(let i=1;i<values.length;i++)out.push(n(values[i])*k+out[i-1]*(1-k));return out;}
function runBacktest(candles=[],{fast=9,slow=21,feePercent=0.1,slippagePercent=0.05}={}){
 const rows=candles.filter(c=>n(c.close_price??c.close)>0);
 if(rows.length<slow+3)return{ready:false,reason:`En az ${slow+3} kapanmış mum gerekli.`,trades:0,winRate:null,netReturn:null,maxDrawdown:null,profitFactor:null};
 const closes=rows.map(c=>n(c.close_price??c.close)),f=ema(closes,fast),s=ema(closes,slow);
 const fee=Math.max(0,n(feePercent))/100,slip=Math.max(0,n(slippagePercent))/100;
 let position=null,equity=1,peak=1,maxDrawdown=0;const trades=[];
 for(let i=slow;i<rows.length-1;i++){
  const bullish=f[i]>s[i]&&f[i-1]<=s[i-1],bearish=f[i]<s[i]&&f[i-1]>=s[i-1];
  const nextOpen=n(rows[i+1].open_price??rows[i+1].open??closes[i+1])||closes[i+1];
  if(!position&&bullish){position={entry:nextOpen*(1+slip),entryIndex:i+1};}
  else if(position&&bearish){
   const exit=nextOpen*(1-slip),gross=exit/position.entry-1,net=gross-2*fee;
   equity*=1+net;trades.push({entryIndex:position.entryIndex,exitIndex:i+1,entry:position.entry,exit,returnPercent:net*100});position=null;
   peak=Math.max(peak,equity);maxDrawdown=Math.max(maxDrawdown,(peak-equity)/peak);
  }
 }
 if(position){const exit=closes.at(-1)*(1-slip),net=exit/position.entry-1-2*fee;equity*=1+net;trades.push({entryIndex:position.entryIndex,exitIndex:rows.length-1,entry:position.entry,exit,returnPercent:net*100});peak=Math.max(peak,equity);maxDrawdown=Math.max(maxDrawdown,(peak-equity)/peak);}
 const wins=trades.filter(t=>t.returnPercent>0),grossWin=wins.reduce((a,t)=>a+t.returnPercent,0),grossLoss=Math.abs(trades.filter(t=>t.returnPercent<0).reduce((a,t)=>a+t.returnPercent,0));
 return{ready:true,trades:trades.length,winRate:trades.length?wins.length/trades.length*100:0,netReturn:(equity-1)*100,maxDrawdown:maxDrawdown*100,profitFactor:grossLoss?grossWin/grossLoss:grossWin?Infinity:0,feePercent,slippagePercent,method:`EMA ${fast}/${slow}, sonraki mum açılışında işlem, komisyon ve kayma dahil`};
}
module.exports={runBacktest};
