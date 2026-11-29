const clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
const n=v=>Number.isFinite(Number(v))?Number(v):0;
function ema(values,period){if(!values.length)return[];const k=2/(period+1),out=[n(values[0])];for(let i=1;i<values.length;i++)out.push(n(values[i])*k+out[i-1]*(1-k));return out;}
function rsi(values,period=14){if(values.length<period+1)return null;let g=0,l=0;for(let i=values.length-period;i<values.length;i++){const d=n(values[i])-n(values[i-1]);if(d>0)g+=d;else l-=d;}if(l===0)return g===0?50:100;return 100-100/(1+g/l);}
function macd(values){if(values.length<26)return null;const a=ema(values,12),b=ema(values,26),line=values.map((_,i)=>a[i]-b[i]),signal=ema(line.slice(-9),9);return{line:line.at(-1),signal:signal.at(-1),histogram:line.at(-1)-signal.at(-1)};}
function calculateSignal(candles=[]){
 const valid=candles.filter(c=>n(c.close_price??c.close??c.c)>0),closes=valid.map(c=>n(c.close_price??c.close??c.c));
 if(closes.length<30)return{action:"VERİ BEKLENİYOR",score:null,risk:"—",reasons:["En az 30 kapanmış mum gerekli."],indicators:{}};
 const f=ema(closes,9),s=ema(closes,21),r=rsi(closes),m=macd(closes),last=closes.at(-1),prev=closes.at(-2),trend=f.at(-1)>s.at(-1),momentum=last>prev;
 const recent=closes.slice(-20),volatility=last?Math.sqrt(recent.reduce((a,v)=>a+Math.pow(v/last-1,2),0)/recent.length)*100:0;
 const vols=valid.slice(-20).map(c=>n(c.volume)),avgVol=vols.length?vols.reduce((a,b)=>a+b,0)/vols.length:0,lastVol=vols.at(-1)||0,volumeConfirm=avgVol>0&&lastVol>avgVol;
 let score=50+(trend?15:-15)+(momentum?7:-7)+(r<35?10:r>70?-10:r>=50?5:-3)+(m?(m.histogram>0?8:-8):0)+(volumeConfirm?5:0);
 score=clamp(Math.round(score),0,100);
 const action=score>=72?"AL ADAYI":score<=28?"SAT ADAYI":trend?"YÜKSELİŞİ İZLE":"DÜŞÜŞÜ İZLE";
 return{action,score,risk:volatility>=5?"YÜKSEK":volatility>=2?"ORTA":"DÜŞÜK",reasons:[trend?"EMA 9, EMA 21 üzerinde":"EMA 9, EMA 21 altında",momentum?"Son kapanış yükseldi":"Son kapanış geriledi",`RSI(14): ${r.toFixed(1)}`,m?(m.histogram>0?"MACD histogram pozitif":"MACD histogram negatif"):"MACD için veri yetersiz",volumeConfirm?"Hacim ortalamanın üzerinde":"Hacim teyidi yok"],indicators:{rsi:r,ema9:f.at(-1),ema21:s.at(-1),macd:m,volatility,volumeRatio:avgVol?lastVol/avgVol:null}};
}
function scoreStrategies(candles=[]){
 const base=calculateSignal(candles);if(base.score===null)return[{id:"scalp",name:"Scalping",period:"1–15 dk",score:null,action:base.action,risk:"—"},{id:"daily",name:"Günlük",period:"1–4 saat",score:null,action:base.action,risk:"—"},{id:"swing",name:"Swing",period:"4 saat–1 gün",score:null,action:base.action,risk:"—"},{id:"early",name:"Erken fırsat",period:"Hareket öncesi",score:null,action:base.action,risk:"—"}];
 const i=base.indicators,trend=i.ema9>i.ema21?1:-1,m=i.macd?.histogram||0,r=i.rsi||50;
 const specs=[{id:"scalp",name:"Scalping",period:"1–15 dk",score:50+trend*14+(m>0?12:-12)+(r>55?8:r<45?-8:0)},{id:"daily",name:"Günlük",period:"1–4 saat",score:50+trend*18+(m>0?10:-10)+(r>50?7:-7)},{id:"swing",name:"Swing",period:"4 saat–1 gün",score:50+trend*22+(r>50?8:-8)+(i.volatility<3?5:-5)},{id:"early",name:"Erken fırsat",period:"Kısa vadeli ivme",score:50+(m>0?15:-15)+(i.volumeRatio>1.2?15:-5)+(r<65?5:-5)}];
 return specs.map(x=>{const score=clamp(Math.round(x.score),0,100);return{...x,score,action:score>=72?"AL ADAYI":score<=28?"SAT ADAYI":score>=58?"YÜKSELİŞİ İZLE":score<=42?"DÜŞÜŞÜ İZLE":"BEKLE",risk:base.risk};});
}
module.exports={ema,rsi,macd,calculateSignal,scoreStrategies};
