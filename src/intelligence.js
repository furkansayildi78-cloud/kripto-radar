const {latestContinuousCandles}=require("./candles");
const n=v=>Number.isFinite(Number(v))?Number(v):0;
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const close=x=>n(x.close_price??x.close??x.c),high=x=>n(x.high_price??x.high??x.h??close(x)),low=x=>n(x.low_price??x.low??x.l??close(x)),volume=x=>n(x.quote_volume??x.volume);
function ema(values,period){if(!values.length)return[];const k=2/(period+1),out=[values[0]];for(let i=1;i<values.length;i++)out.push(values[i]*k+out[i-1]*(1-k));return out;}
function rsi(values,period=14){if(values.length<period+1)return null;let gain=0,loss=0;for(let i=1;i<=period;i++){const d=values[i]-values[i-1];if(d>0)gain+=d;else loss-=d;}let avgGain=gain/period,avgLoss=loss/period;for(let i=period+1;i<values.length;i++){const d=values[i]-values[i-1];avgGain=(avgGain*(period-1)+Math.max(0,d))/period;avgLoss=(avgLoss*(period-1)+Math.max(0,-d))/period;}return avgLoss===0?(avgGain===0?50:100):100-100/(1+avgGain/avgLoss);}
const TIMEFRAME_MS={"1m":60000,"5m":300000,"10m":600000,"15m":900000,"1h":3600000,"4h":14400000,"1d":86400000};
function analyzeMarket(candles=[],market={},timeframe="5m"){
 const continuity=latestContinuousCandles(candles,timeframe);
 const rows=continuity.candles.filter(c=>close(c)>0).sort((a,b)=>new Date(a.candle_open_time||a.open_time||0)-new Date(b.candle_open_time||b.open_time||0));
 // Check the newest available closed candle before the minimum-history gate so stale feeds
 // are reported as stale rather than being hidden behind a generic insufficient-data state.
 const newest=(candles||[]).filter(c=>c&&c.is_closed!==false&&close(c)>0).map(c=>({c,ts:Date.parse(c.candle_open_time||c.open_time||"")})).filter(x=>Number.isFinite(x.ts)).sort((a,b)=>b.ts-a.ts)[0];
 const stepMs=TIMEFRAME_MS[timeframe];
 if(newest&&stepMs&&rows.length>=30){const ageMs=Date.now()-(newest.ts+stepMs);if(ageMs>stepMs*3)return{ready:false,status:"ESKİ VERİ",reason:`Son kapanmış ${timeframe} mumu ${Math.floor(ageMs/60000)} dakika eski. En fazla 3 mum gecikmesine izin veriliyor; güncel teyit gelmeden sinyal üretilmez.`,price:n(market.price)||null,candleClose:close(newest.c),ageMinutes:Math.floor(ageMs/60000),confidence:null,dataGaps:continuity.gapCount,continuousCandles:rows.length};if(ageMs< -stepMs*2)return{ready:false,status:"ZAMAN DAMGASI HATASI",reason:"Mum zamanı cihaz saatinden belirgin biçimde ileride; analiz durduruldu.",price:n(market.price)||null,candleClose:close(newest.c),confidence:null};}
 if(rows.length<30)return{ready:false,status:"VERİ BEKLENİYOR",reason:`Fiyat senaryosu için en az 30 ardışık kapanmış mum gerekli. Mevcut: ${rows.length}; zaman boşluğu: ${continuity.gapCount}.`,confidence:null,dataGaps:continuity.gapCount,continuousCandles:rows.length};
 const fetchedAt=Date.parse(market.fetchedAt||market.priceData?.fetchedAt||"");if(Number.isFinite(fetchedAt)&&(Date.now()-fetchedAt>60000||fetchedAt-Date.now()>5000))return{ready:false,status:"ESKİ CANLI FİYAT",reason:"Borsa ticker verisi 60 saniyeden eski veya zaman damgası ileri tarihli. Güncel fiyat teyidi olmadan hedef fiyat üretilmedi.",confidence:null,dataGaps:continuity.gapCount,continuousCandles:rows.length};
 const last=rows.at(-1),price=n(market.price),candleClose=close(last);
 if(price<=0)return{ready:false,status:"CANLI FİYAT YOK",reason:"Güncel borsa ticker fiyatı doğrulanmadı. Geçmiş kapanış fiyatından güncel alım/satım senaryosu üretilmez."};
 const priceGap=Math.abs(candleClose-price)/price;
 if(candleClose<=0||priceGap>.12)return{ready:false,status:"VERİ EŞLEŞME HATASI",reason:`Canlı fiyat ile son kapanmış mum uyuşmuyor; aradaki fark %${(priceGap*100).toFixed(2)}. Yanlış hedef/stop üretmemek için analiz durduruldu.`,confidence:null,price,candleClose,priceGap,source:"Canlı ticker + kapanmış mum kontrolü"};
 const closes=rows.map(close),fast=ema(closes,9),slow=ema(closes,21),r=rsi(closes),trend=fast.at(-1)>slow.at(-1),momentum=(closes.at(-1)/closes.at(-4)-1)*100;
 const recent=rows.slice(-30),support=Math.min(...recent.map(low)),resistance=Math.max(...recent.map(high));
 const tr=rows.slice(-15).map((x,i)=>{const prev=close(rows[Math.max(0,rows.length-15+i-1)]);return Math.max(high(x)-low(x),Math.abs(high(x)-prev),Math.abs(low(x)-prev));});
 const atr=tr.reduce((a,b)=>a+b,0)/tr.length,atrPct=atr/price*100;
 const vols=recent.map(volume),avgVol=vols.reduce((a,b)=>a+b,0)/vols.length,lastVol=volume(last),volumeRatio=avgVol>0?lastVol/avgVol:null;
 const candleRange=Math.max(.0000000001,high(last)-low(last)),closeLocation=(close(last)-low(last))/candleRange;
 const taker=last.taker_buy_base_volume??last.taker_buy_volume??last.buy_volume,total=last.volume??last.base_volume;
 const buyRatio=Number.isFinite(Number(taker))&&n(total)>0?n(taker)/n(total):null;
 const buyPressure=closeLocation;
 const nearSupport=price<=support+atr*.8,nearResistance=price>=resistance-atr*.8;
 const macdFast=ema(closes,12),macdSlow=ema(closes,26),macdLine=closes.map((_,i)=>macdFast[i]-macdSlow[i]),macdSignal=ema(macdLine.slice(-9),9),macdHist=macdLine.at(-1)-macdSignal.at(-1);
 const orderBook=market.orderBook?.ready?market.orderBook:null,orderBookShare=orderBook?Number(orderBook.bidShare):null;
 let score=50+(trend?14:-14)+(momentum>0.2?8:momentum<-.2?-8:0)+(r<=35?8:r>=75?-12:r>=55?5:r<45?-5:0)+(macdHist>0?8:-8)+(volumeRatio==null?0:volumeRatio>=1.5?10:volumeRatio>=1?5:volumeRatio<.65?-7:0)+(closeLocation>=.7?5:closeLocation<=.3?-5:0)+(nearSupport?4:0)-(nearResistance?8:0)+(orderBookShare===null?0:orderBookShare>=60?6:orderBookShare<=40?-6:0);
 score=clamp(Math.round(score),0,100);
 const side=score<=38?"SHORT":"LONG";
 const entryLow=side==="LONG"?Math.max(support,price-atr*.55):Math.max(support,price-atr*.15);
 const entryHigh=side==="LONG"?Math.min(resistance,price+atr*.15):Math.min(resistance,price+atr*.55);
 const stop=side==="LONG"?Math.min(price-atr*1.4,support-atr*.15):Math.max(price+atr*1.4,resistance+atr*.15);
 const target1=side==="LONG"?Math.min(resistance>price?resistance:price+atr*1.5,price+atr*1.5):Math.max(support<price?support:price-atr*1.5,price-atr*1.5);
 const target2=side==="LONG"?Math.max(target1,price+atr*2.5):Math.min(target1,price-atr*2.5);
 if(![atr,entryLow,entryHigh,stop,target1,target2,support,resistance].every(Number.isFinite)||atr<=0||entryLow>entryHigh||(side==="LONG"?(stop>=price||target1<=price||target2<target1):(stop<=price||target1>=price||target2>target1))){
  return{ready:false,status:"SENARYO HESAPLANAMADI",reason:"Giriş aralığı, stop veya hedefler geçerli fiyat sıralaması oluşturmadı. Yanlış seviye göstermemek için analiz durduruldu.",confidence:null,price,dataGaps:continuity.gapCount};
 }
 const riskDistance=Math.abs(price-stop),rewardRisk=Math.abs(target1-price)/Math.max(1e-12,riskDistance);
 const risks=[];if(atrPct>5)risks.push("Aşırı oynaklık: pozisyon riski yüksek");else if(atrPct>2.5)risks.push("Yüksek oynaklık: küçük pozisyon düşünülmeli");if(volumeRatio!==null&&volumeRatio<.65)risks.push("Hacim zayıf; kırılım teyitsiz");if(nearResistance)risks.push("Direnç yakınında; yükselişi kovalamak riskli");if(orderBookShare!==null&&orderBookShare<45)risks.push("Emir defterinde satış derinliği ağır basıyor");if(orderBookShare===null)risks.push("Alım adayı için gerçek emir defteri teyidi yok");if(nearSupport)risks.push("Destek bölgesinde; kapanış teyidi beklenmeli");if(rewardRisk<1.3)risks.push("İlk hedefe göre risk/getiri oranı zayıf");
 let status="BEKLE";
 if(score>=78&&trend&&macdHist>0&&volumeRatio!==null&&volumeRatio>=1&&rewardRisk>=1.3&&!nearResistance&&orderBookShare!==null&&orderBookShare>=55)status="ALIM ADAYI · TEST BEKLENİYOR";
 else if(score>=65&&trend&&rewardRisk>=1.2&&orderBookShare!==null&&orderBookShare>=50&&volumeRatio!==null&&volumeRatio>=1)status="KADEMELİ ALIM İÇİN İZLE";
 else if(score<=25&&!trend)status="SATIŞ / RİSK AZALT";
 else if(score<=38)status="SATIŞ BASKISI";
 else if(nearResistance)status="DİRENÇTE BEKLE";
 else if(nearSupport)status="DESTEKTE TEPKİYİ BEKLE";
 const limitations=[buyRatio===null?"Mum verisinde taker-buy/taker-sell ayrımı yok; gerçek alıcı-satıcı emir akışı ölçülemiyor.": "Borsa mumunda taker-buy verisi bulundu; bu yine de tam emir defteri akışı değildir.","Balina/on-chain ve haber akışı kaynağı bağlı değil; dış etken teyidi verilmiyor."];
 return{ready:true,status,side,orderBookShare,orderBookPressure:orderBook?.pressure||"EMİR DEFTERİ TEYİDİ YOK",rsi:r,reason:"EMA, RSI, MACD, ATR, hacim oranı, mum kapanış konumu ve 30 mum destek/direnci birlikte değerlendirildi.",price,entryLow,entryHigh,stop,target1,target2,support,resistance,atr,atrPct,volumeRatio,buyRatio,buyPressure,confidence:score,rewardRisk,risks,source:"Canlı ticker + doğrulanmış kapanmış borsa mumları",limitations,dataGaps:continuity.gapCount,continuousCandles:rows.length,timeframe};
}
module.exports={analyzeMarket};