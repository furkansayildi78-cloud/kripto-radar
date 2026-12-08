const {largestContinuousCandles}=require("./candles");
const n=v=>Number.isFinite(Number(v))?Number(v):0;
const clamp=(v,min,max)=>Math.max(min,Math.min(max,v));
const optionNumber=(options,key,fallback)=>options[key]===undefined||options[key]===null||options[key]===""?fallback:n(options[key]);
const closeOf=c=>n(c.close_price??c.close??c.c);
const openOf=c=>n(c.open_price??c.open??c.close_price??c.close??c.c);
const highOf=c=>n(c.high_price??c.high??c.h??Math.max(openOf(c),closeOf(c)));
const lowOf=c=>n(c.low_price??c.low??c.l??Math.min(openOf(c),closeOf(c)));
const timeOf=(c,i)=>c.candle_open_time||c.open_time||i;
function resolveExit(bar,position,slippageRate=0){
 const short=position.side==="SHORT";
 const stopHit=short?highOf(bar)>=position.stop:lowOf(bar)<=position.stop;
 const targetHit=short?lowOf(bar)<=position.target:highOf(bar)>=position.target;
 if(!stopHit&&!targetHit)return null;
 // If both barriers print inside one candle, assume the adverse stop filled first.
 const open=openOf(bar);
 const raw=stopHit?(short?Math.max(open||position.stop,position.stop):Math.min(open||position.stop,position.stop)):position.target;
 const slip=clamp(slippageRate,0,0.02);
 return{reason:stopHit?"STOP":"HEDEF 1",rawPrice:raw,fillPrice:raw*(short?1+slip:1-slip)};
}
function runSignalBacktest(candles=[],options={}){
 const {calculateSignal}=require("./signals");
 const timeframe=options.timeframe||"5m";
 const continuity=largestContinuousCandles(candles,timeframe);
 candles=continuity.candles;
 const initialCapital=Math.max(1,n(options.initialCapital)||10000);
 const riskPct=clamp(optionNumber(options,"riskPercent",0.5),0.1,5)/100;
 const fee=clamp(optionNumber(options,"feePercent",0.1),0,1)/100;
 const slip=clamp(optionNumber(options,"slippagePercent",0.05),0,2)/100;
 const stopAtr=clamp(optionNumber(options,"stopAtr",1.4),0.5,5);
 const targetR=clamp(optionNumber(options,"targetR",2),1,6);
 const entryMode=options.entryMode==="watch"?"watch":"strict";
 const byTime=new Map();
 for(let i=0;i<(candles||[]).length;i++){
  const c=candles[i];if(c?.is_closed===false||closeOf(c)<=0)continue;
  const key=String(c.candle_open_time||c.open_time||i);byTime.set(key,c);
 }
 const rows=[...byTime.values()].sort((a,b)=>Date.parse(a.candle_open_time||a.open_time||0)-Date.parse(b.candle_open_time||b.open_time||0));
 const evaluationStartIndex=Math.max(30,Math.min(rows.length-1,Math.floor(optionNumber(options,"evaluationStartIndex",30))));
 if(rows.length<100)return{ready:false,reason:`Gerçekçi sinyal testi için en az 100 kapanmış mum gerekli. Mevcut: ${rows.length}.`,trades:0,winRate:null,netReturn:null,maxDrawdown:null,profitFactor:null};
 let equity=initialCapital,peak=initialCapital,maxDrawdown=0,position=null;
 const trades=[];let buySignals=0,sellSignals=0,skippedSignals=0;
 const isBuy=action=>action==="ALIM ADAYI · TEST BEKLENİYOR"||action==="ALIM FIRSATI"||(entryMode==="watch"&&action==="KADEMELİ ALIM İÇİN İZLE");
 const isSell=action=>action==="SATIŞ / RİSK AZALT"||action==="SATIŞ BASKISI";
 const isShortEntry=signal=>signal.action==="SATIŞ / RİSK AZALT"||(signal.action==="SATIŞ BASKISI"&&Number(signal.indicators?.ema9)<Number(signal.indicators?.ema21)&&Number(signal.indicators?.macd?.histogram)<0&&Number(signal.indicators?.momentumPct)<0);
 const allowShort=options.allowShort!==false;
 const updateDrawdown=mark=>{peak=Math.max(peak,mark);if(peak>0)maxDrawdown=Math.max(maxDrawdown,(peak-mark)/peak);};
 const closePosition=(rawExit,reason,index)=>{
  const exitFill=rawExit*(position.side==="SHORT"?1+slip:1-slip);
  const gross=position.side==="SHORT"?position.quantity*(position.entryFill-exitFill):position.quantity*(exitFill-position.entryFill);
  const fees=(position.quantity*position.entryFill+position.quantity*exitFill)*fee;
  const netPnl=gross-fees;equity+=netPnl;
  const netPct=position.entryNotional>0?netPnl/position.entryNotional*100:0;
  trades.push({side:position.side,entryIndex:position.entryIndex,exitIndex:index,entryTime:timeOf(rows[position.entryIndex],position.entryIndex),exitTime:timeOf(rows[index],index),entry:position.entryFill,exit:exitFill,reason,quantity:position.quantity,netPnl,returnPercent:netPct,rMultiple:position.riskCash>0?netPnl/position.riskCash:0});
  position=null;updateDrawdown(equity);
 };
 for(let i=evaluationStartIndex;i<rows.length-1;i++){
  const prefix=rows.slice(0,i+1),signal=calculateSignal(prefix,timeframe,{historical:true}),nextOpen=openOf(rows[i+1])||closeOf(rows[i+1]);
  if(position){
   const barrier=resolveExit(rows[i],position,slip);
   if(barrier){closePosition(barrier.rawPrice,barrier.reason,i);continue;}
   const reverse=position.side==="LONG"?isSell(signal.action):isBuy(signal.action);
   if(reverse){if(position.side==="LONG")sellSignals++;else buySignals++;closePosition(nextOpen,"TERS SİNYAL ÇIKIŞI",i+1);continue;}
   const mark=closeOf(rows[i])*(position.side==="SHORT"?1+slip:1-slip);
   const gross=position.side==="SHORT"?position.quantity*(position.entryFill-mark):position.quantity*(mark-position.entryFill);
   const unreal=gross-(position.quantity*position.entryFill+position.quantity*mark)*fee;
   updateDrawdown(equity+unreal);
   continue;
  }
  const buy=isBuy(signal.action),sell=allowShort&&isShortEntry(signal);
  if(isSell(signal.action))sellSignals++;
  if(!buy&&!sell)continue;
  if(buy)buySignals++;
  const side=buy?"LONG":"SHORT",atr=n(signal.indicators?.atr),rawEntry=nextOpen;
  if(atr<=0||rawEntry<=0){skippedSignals++;continue;}
  const entryFill=rawEntry*(side==="SHORT"?1-slip:1+slip),riskDistance=atr*stopAtr;
  if(riskDistance<=0||riskDistance/entryFill>0.15){skippedSignals++;continue;}
  const riskCash=equity*riskPct;
  const quantity=Math.min(riskCash/riskDistance,equity/entryFill);
  if(!Number.isFinite(quantity)||quantity<=0){skippedSignals++;continue;}
  position={side,entryFill,entryIndex:i+1,quantity,stop:entryFill+(side==="SHORT"?riskDistance:-riskDistance),target:entryFill+(side==="SHORT"?-riskDistance*targetR:riskDistance*targetR),entryNotional:quantity*entryFill,riskCash};
 }
 if(position){
  const last=rows.length-1;closePosition(closeOf(rows[last]),"TEST SONU KAPANIŞI",last);
 }
 const wins=trades.filter(t=>t.netPnl>0),losses=trades.filter(t=>t.netPnl<0),longTrades=trades.filter(t=>t.side==="LONG").length,shortTrades=trades.filter(t=>t.side==="SHORT").length;
 const grossWin=wins.reduce((a,t)=>a+t.netPnl,0),grossLoss=Math.abs(losses.reduce((a,t)=>a+t.netPnl,0));
 const firstEntry=openOf(rows[30])||closeOf(rows[30]),lastExit=closeOf(rows.at(-1));
 const bhEntry=firstEntry*(1+slip),bhExit=lastExit*(1-slip);
 const buyHoldReturn=((bhExit*(1-fee))/(bhEntry*(1+fee))-1)*100;
 const netReturn=(equity/initialCapital-1)*100;
 return{ready:true,dataGaps:continuity.gapCount,segmentsAvailable:continuity.segmentsAvailable,sampleStart:rows[evaluationStartIndex]?.candle_open_time||rows[evaluationStartIndex]?.open_time||null,sampleEnd:rows.at(-1)?.candle_open_time||null,timeframe,mode:(entryMode==="strict"?"Yalnız güçlü ALIM ADAYI":"ALIM ADAYI + KADEMELİ ALIM ADAYI")+(allowShort?" + SATIŞ SİNYALİ SHORT":" · SHORT kapalı"),method:"Kapanmış mumda sinyal, sonraki mum açılışında giriş; LONG/SHORT yönlü ATR stop/hedef; aynı mumda stop ve hedef birlikte görülürse stop önce; giriş/çıkış yönüne uygun kayma ve çift taraflı komisyon dahil. SHORT sonuçları kaldıraçsız yönlü fiyat simülasyonudur; gerçek marjin, borçlanma, fonlama ve likidasyon modeli değildir.",candles:rows.length,evaluationCandles:Math.max(0,rows.length-evaluationStartIndex),evaluationStartIndex,evaluationStart:rows[evaluationStartIndex]?.candle_open_time||rows[evaluationStartIndex]?.open_time||null,buySignals,sellSignals,skippedSignals,trades:trades.length,longTrades,shortTrades,wins:wins.length,losses:losses.length,winRate:trades.length?wins.length/trades.length*100:0,netReturn,maxDrawdown:maxDrawdown*100,profitFactor:grossLoss?grossWin/grossLoss:grossWin>0?null:0,expectancy:trades.length?trades.reduce((a,t)=>a+t.netPnl,0)/trades.length:0,averageWin:wins.length?grossWin/wins.length:0,averageLoss:losses.length?grossLoss/losses.length:0,buyHoldReturn,tradesDetail:trades.slice(-25),assumptions:{initialCapital,riskPercent:riskPct*100,feePercent:fee*100,slippagePercent:slip*100,stopAtr,targetR}};
}
function runWalkForwardBacktest(candles=[],options={}){
 const timeframe=options.timeframe||"5m";
 const continuity=largestContinuousCandles(candles,timeframe);
 const rows=continuity.candles;
 const splitIndex=Math.floor(rows.length*.7);
 if(rows.length<240||splitIndex<100||rows.length-splitIndex<70)return{ready:false,reason:"Ayrı eğitim ve test dönemi için en az 240 kesintisiz kapanmış mum gerekli.",candles:rows.length,train:null,validation:null};
 const train=runSignalBacktest(rows.slice(0,splitIndex),options);
 const warmupStart=Math.max(0,splitIndex-30);
 const validation=runSignalBacktest(rows.slice(warmupStart),{...options,evaluationStartIndex:splitIndex-warmupStart});
 if(!train.ready||!validation.ready)return{ready:false,reason:"Eğitim veya ileri dönem doğrulaması için yeterli kesintisiz mum yok.",candles:rows.length,train,validation};
 return{ready:true,timeframe,candles:rows.length,splitIndex,train,validation,validationStart:rows[splitIndex]?.candle_open_time||rows[splitIndex]?.open_time||null,validationEnd:rows.at(-1)?.candle_open_time||rows.at(-1)?.open_time||null,method:"İlk %70 dönem yalnızca geçmiş referans; son %30 dönem işlem açma/kapama performansını ölçen ileri testtir. Son test dönemine göre parametre ayarı yapılmaz; 30 mum yalnızca indikatör ısınmasıdır."};
}
module.exports={runSignalBacktest,runWalkForwardBacktest,resolveExit};
