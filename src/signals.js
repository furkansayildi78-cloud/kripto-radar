const {latestContinuousCandles}=require("./candles");
const clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
const n=v=>Number.isFinite(Number(v))?Number(v):0;
const closeOf=c=>n(c.close_price??c.close??c.c);
const ema=(values,period)=>{if(!values.length)return[];const k=2/(period+1),out=[n(values[0])];for(let i=1;i<values.length;i++)out.push(n(values[i])*k+out[i-1]*(1-k));return out;};
function rsi(values,period=14){
 if(values.length<period+1)return null;
 let gain=0,loss=0;
 for(let i=1;i<=period;i++){const d=n(values[i])-n(values[i-1]);if(d>0)gain+=d;else loss-=d;}
 let avgGain=gain/period,avgLoss=loss/period;
 for(let i=period+1;i<values.length;i++){const d=n(values[i])-n(values[i-1]);avgGain=(avgGain*(period-1)+Math.max(0,d))/period;avgLoss=(avgLoss*(period-1)+Math.max(0,-d))/period;}
 if(avgLoss===0)return avgGain===0?50:100;
 return 100-100/(1+avgGain/avgLoss);
}
function macd(values){if(values.length<35)return null;const fast=ema(values,12),slow=ema(values,26),line=values.map((_,i)=>fast[i]-slow[i]),signal=ema(line,9);return{line:line.at(-1),signal:signal.at(-1),histogram:line.at(-1)-signal.at(-1)};}
function calculateSignal(candles=[],timeframe="5m",options={}){
 const continuity=latestContinuousCandles(candles,timeframe);
 const valid=continuity.candles.filter(c=>closeOf(c)>0),closes=valid.map(closeOf);
 const latestTime=valid.at(-1)?.candle_open_time||valid.at(-1)?.open_time;
 const timeframeMs=require("./candles").STEPS[timeframe];
 if(!options.historical&&latestTime&&timeframeMs){const age=Date.now()-(Date.parse(latestTime)+timeframeMs);if(age>timeframeMs*3)return{action:"ESKİ VERİ",score:null,risk:"—",reasons:[`Son kapanmış mum ${Math.floor(age/60000)} dakika eski; güncel teknik sinyal üretilmedi.`],indicators:{},ready:false,dataGaps:continuity.gapCount,continuousCandles:closes.length};if(age< -timeframeMs*2)return{action:"ZAMAN DAMGASI HATASI",score:null,risk:"—",reasons:["Mum zamanı ileri tarihli."],indicators:{},ready:false};}
 if(closes.length<30)return{action:"VERİ BEKLENİYOR",score:null,risk:"—",reasons:[`En az 30 ardışık kapanmış mum gerekli; mevcut: ${closes.length}. Zaman boşluğu: ${continuity.gapCount}.`],indicators:{},ready:false,dataGaps:continuity.gapCount,continuousCandles:closes.length};
 const f=ema(closes,9),s=ema(closes,21),r=rsi(closes),m=macd(closes),last=closes.at(-1),prev=closes.at(-2);
 const trend=f.at(-1)>s.at(-1),trendStrength=(f.at(-1)-s.at(-1))/last*100;
 const momentum=(last-prev)/prev*100;
 const highs=valid.map(c=>n(c.high_price??c.high??c.h??closeOf(c))),lows=valid.map(c=>n(c.low_price??c.low??c.l??closeOf(c)));
 const recent=valid.slice(-30),support=Math.min(...recent.map(c=>n(c.low_price??c.low??c.l??closeOf(c)))),resistance=Math.max(...recent.map(c=>n(c.high_price??c.high??c.h??closeOf(c))));
 const tr=valid.slice(-15).map((c,i)=>{const h=n(c.high_price??c.high??c.h??closeOf(c)),l=n(c.low_price??c.low??c.l??closeOf(c)),prevClose=closeOf(valid[Math.max(0,valid.length-15+i-1)]);return Math.max(h-l,Math.abs(h-prevClose),Math.abs(l-prevClose));});
 const atr=tr.reduce((a,b)=>a+b,0)/tr.length,atrPct=last?atr/last*100:0;
 const vols=recent.map(c=>n(c.quote_volume??c.volume)),avgVol=vols.reduce((a,b)=>a+b,0)/Math.max(1,vols.length),lastVol=vols.at(-1)||0,volumeRatio=avgVol>0?lastVol/avgVol:null;
 const macdBull=!!m&&m.histogram>0,nearSupport=last<=support+atr*.7,nearResistance=last>=resistance-atr*.7;
 const scoreBreakdown=[{key:"trend",label:"EMA trendi",points:trend?14:-14,detail:trend?"EMA 9, EMA 21 üzerinde":"EMA 9, EMA 21 altında"},{key:"momentum",label:"Momentum",points:momentum>0.15?7:momentum<-.15?-7:0,detail:"Son mum değişimi %"+momentum.toFixed(2)},{key:"rsi",label:"RSI(14)",points:r<=35?8:r>=75?-12:r>=55?5:r<45?-5:0,detail:"RSI "+r.toFixed(1)},{key:"macd",label:"MACD",points:m?(macdBull?9:-9):0,detail:m?(macdBull?"Histogram pozitif":"Histogram negatif"):"Yeterli veri yok"},{key:"volume",label:"Hacim",points:volumeRatio===null?0:volumeRatio>=1.5?10:volumeRatio>=1?5:volumeRatio<.65?-7:0,detail:volumeRatio===null?"Hacim yok":"30 mum ortalamasının "+volumeRatio.toFixed(2)+" katı"},{key:"support",label:"Destek yakınlığı",points:nearSupport?5:0,detail:nearSupport?"Destek bölgesine yakın":"Destek yakınlığı yok"},{key:"resistance",label:"Direnç yakınlığı",points:nearResistance?-7:0,detail:nearResistance?"Dirence yakın":"Direnç yakınlığı yok"}];
 let score=clamp(Math.round(50+scoreBreakdown.reduce((sum,x)=>sum+x.points,0)),0,100);
 const risk=atrPct>=5?"ÇOK YÜKSEK":atrPct>=2.5?"YÜKSEK":atrPct>=1?"ORTA":"DÜŞÜK";
 let action;
 if(score>=78&&trend&&macdBull&&volumeRatio!==null&&volumeRatio>=1)action="ALIM ADAYI · TEST BEKLENİYOR";
 else if(score>=65&&trend)action="KADEMELİ ALIM İÇİN İZLE";
 else if(score<=25&&!trend)action="SATIŞ / RİSK AZALT";
 else if(score<=38)action="SATIŞ BASKISI";
 else action=trend?"YÜKSELİŞİ İZLE":"BEKLE";
 const reasons=[trend?"EMA 9, EMA 21 üzerinde":"EMA 9, EMA 21 altında",`RSI(14): ${r.toFixed(1)}`,m?(macdBull?"MACD histogram pozitif":"MACD histogram negatif"):"MACD için yeterli mum yok",volumeRatio===null?"Hacim verisi yok":`Son hacim / 30 mum ortalaması: ${volumeRatio.toFixed(2)}x`,nearSupport?"Fiyat destek bölgesine yakın":nearResistance?"Fiyat direnç bölgesine yakın":"Fiyat destek/direnç aralığında",`ATR oynaklığı: %${atrPct.toFixed(2)}`];
 return{action,score,risk,reasons,scoreBreakdown,ready:true,indicators:{rsi:r,ema9:f.at(-1),ema21:s.at(-1),macd:m,volatility:atrPct,atr,volumeRatio,support,resistance,momentumPct:momentum,trendStrengthPct:trendStrength}};
}
function scoreStrategies(candles=[],timeframe="5m"){const base=calculateSignal(candles,timeframe);if(!base.ready)return["Scalping","Günlük","Swing","Erken fırsat"].map((name,i)=>({id:["scalp","daily","swing","early"][i],name,period:["1–15 dk","1–4 saat","4 saat–1 gün","Kısa vadeli ivme"][i],score:null,action:base.action,risk:"—"}));const i=base.indicators,trend=i.ema9>i.ema21?1:-1,m=i.macd?.histogram||0,r=i.rsi||50,v=i.volumeRatio;const specs=[{id:"scalp",name:"Scalping",period:"1–15 dk",score:50+trend*14+(m>0?12:-12)+(r>55?8:r<45?-8:0)+(v==null?0:v>1.4?10:v<.7?-8:0)},{id:"daily",name:"Günlük",period:"1–4 saat",score:50+trend*18+(m>0?10:-10)+(r>50?7:-7)+(v==null?0:v>1.2?5:-3)},{id:"swing",name:"Swing",period:"4 saat–1 gün",score:50+trend*20+(r>50?8:-8)+(i.volatility<3?5:-5)},{id:"early",name:"Erken fırsat",period:"Kısa vadeli ivme",score:50+(m>0?15:-15)+(v==null?0:v>1.5?15:v<.7?-8:0)+(r<65?5:-5)}];return specs.map(x=>{const score=clamp(Math.round(x.score),0,100);return{...x,score,action:score>=78?"ALIM ADAYI · TEST BEKLENİYOR":score>=65?"KADEMELİ ALIM İÇİN İZLE":score<=25?"SATIŞ / RİSK AZALT":score<=38?"SATIŞ BASKISI":score>=55?"YÜKSELİŞİ İZLE":score<=45?"DÜŞÜŞÜ İZLE":"BEKLE",risk:base.risk};});}
module.exports={ema,rsi,macd,calculateSignal,scoreStrategies};