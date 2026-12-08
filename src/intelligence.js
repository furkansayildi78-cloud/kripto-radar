const {latestContinuousCandles}=require("./candles");
const n=v=>Number.isFinite(Number(v))?Number(v):0;
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const close=x=>n(x.close_price??x.close??x.c),high=x=>n(x.high_price??x.high??x.h??close(x)),low=x=>n(x.low_price??x.low??x.l??close(x)),volume=x=>n(x.quote_volume??x.volume);
function ema(values,period){if(!values.length)return[];const k=2/(period+1),out=[values[0]];for(let i=1;i<values.length;i++)out.push(values[i]*k+out[i-1]*(1-k));return out;}
const {rsi}=require("./signals");
const TIMEFRAME_MS={"1m":60000,"5m":300000,"10m":600000,"15m":900000,"1h":3600000,"4h":14400000,"1d":86400000};
function analyzeMarket(candles=[],market={},timeframe="5m"){
 const continuity=latestContinuousCandles(candles,timeframe);
 const rows=continuity.candles.filter(c=>close(c)>0).sort((a,b)=>new Date(a.candle_open_time||a.open_time||0)-new Date(b.candle_open_time||b.open_time||0));
 const newest=(candles||[]).filter(c=>c&&c.is_closed!==false&&close(c)>0).map(c=>({c,ts:Date.parse(c.candle_open_time||c.open_time||"")})).filter(x=>Number.isFinite(x.ts)).sort((a,b)=>b.ts-a.ts)[0];
 const stepMs=TIMEFRAME_MS[timeframe];
 if(newest&&stepMs&&rows.length>=30){const ageMs=Date.now()-(newest.ts+stepMs);if(ageMs>stepMs*3)return{ready:false,status:"ESKİ VERİ",reason:"Son kapanmış "+timeframe+" mumu "+Math.floor(ageMs/60000)+" dakika eski. En fazla 3 mum gecikmesine izin veriliyor; güncel teyit gelmeden sinyal üretilmez.",price:n(market.price)||null,candleClose:close(newest.c),ageMinutes:Math.floor(ageMs/60000),confidence:null,dataGaps:continuity.gapCount,continuousCandles:rows.length};if(ageMs< -stepMs*2)return{ready:false,status:"ZAMAN DAMGASI HATASI",reason:"Mum zamanı cihaz saatinden belirgin biçimde ileride; analiz durduruldu.",price:n(market.price)||null,candleClose:close(newest.c),confidence:null};}
 if(rows.length<30)return{ready:false,status:"VERİ BEKLENİYOR",reason:"Fiyat senaryosu için en az 30 ardışık kapanmış mum gerekli. Mevcut: "+rows.length+"; zaman boşluğu: "+continuity.gapCount+".",confidence:null,dataGaps:continuity.gapCount,continuousCandles:rows.length};
 const fetchedAt=Date.parse(market.fetchedAt||market.priceData?.fetchedAt||"");if(Number.isFinite(fetchedAt)&&(Date.now()-fetchedAt>60000||fetchedAt-Date.now()>5000))return{ready:false,status:"ESKİ CANLI FİYAT",reason:"Borsa ticker verisi 60 saniyeden eski veya zaman damgası ileri tarihli. Güncel fiyat teyidi olmadan hedef fiyat üretilmedi.",confidence:null,dataGaps:continuity.gapCount,continuousCandles:rows.length};
 const last=rows.at(-1),price=n(market.price),candleClose=close(last);
 if(price<=0)return{ready:false,status:"CANLI FİYAT YOK",reason:"Güncel borsa ticker fiyatı doğrulanmadı. Geçmiş kapanış fiyatından güncel alım/satım senaryosu üretilmez."};
 const priceGap=Math.abs(candleClose-price)/price;
 const recentVolatilityPct=rows.slice(-15).reduce((sum,x)=>sum+((high(x)-low(x))/Math.max(close(x),1e-12))*100,0)/Math.max(1,Math.min(15,rows.length));
 const maxPriceGapPct=Math.min(8,Math.max(2.5,recentVolatilityPct*2.5));
 if(candleClose<=0||priceGap>maxPriceGapPct/100)return{ready:false,status:"VERİ EŞLEŞME HATASI",reason:"Canlı fiyat ile son kapanmış mum uyuşmuyor; fark %"+(priceGap*100).toFixed(2)+", bu marketin oynaklığına göre izin verilen üst sınır %"+maxPriceGapPct.toFixed(2)+". Yanlış hedef/stop üretmemek için analiz durduruldu.",confidence:null,price,candleClose,priceGap,maxPriceGapPct,source:"Canlı ticker + kapanmış mum kontrolü"};
 const closes=rows.map(close),fast=ema(closes,9),slow=ema(closes,21),r=rsi(closes),trend=fast.at(-1)>slow.at(-1),momentum=(closes.at(-1)/closes.at(-4)-1)*100;
 const recent=rows.slice(-30),support=Math.min(...recent.map(low)),resistance=Math.max(...recent.map(high));
 const tr=rows.slice(-15).map((x,i)=>{const prev=close(rows[Math.max(0,rows.length-15+i-1)]);return Math.max(high(x)-low(x),Math.abs(high(x)-prev),Math.abs(low(x)-prev));});
 const atr=tr.reduce((a,b)=>a+b,0)/tr.length,atrPct=atr/price*100;
 const vols=recent.map(volume),avgVol=vols.reduce((a,b)=>a+b,0)/vols.length,lastVol=volume(last),volumeRatio=avgVol>0?lastVol/avgVol:null;
 const candleRange=Math.max(.0000000001,high(last)-low(last)),closeLocation=(close(last)-low(last))/candleRange;
 const taker=last.taker_buy_base_volume??last.taker_buy_volume??last.buy_volume,total=last.volume??last.base_volume;
 const buyRatio=Number.isFinite(Number(taker))&&n(total)>0?n(taker)/n(total):null;
 const nearSupport=price<=support+atr*.8,nearResistance=price>=resistance-atr*.8;
 const macdFast=ema(closes,12),macdSlow=ema(closes,26),macdLine=closes.map((_,i)=>macdFast[i]-macdSlow[i]),macdSignal=ema(macdLine.slice(-9),9),macdHist=macdLine.at(-1)-macdSignal.at(-1);
 const rawBook=market.orderBook?.ready?market.orderBook:null;
 const bookAge=Number(rawBook?.ageSeconds),bookFresh=!!rawBook&&Number.isFinite(bookAge)&&bookAge>=0&&bookAge<=30&&Number.isFinite(Number(rawBook.spreadPct))&&Number(rawBook.spreadPct)<=0.35;
 const orderBook=bookFresh?rawBook:null,orderBookShare=orderBook?Number(orderBook.bidShare):null;
 const factors=[
  {key:"trend",label:"EMA trendi",points:trend?14:-14,detail:trend?"EMA 9, EMA 21 üzerinde":"EMA 9, EMA 21 altında"},
  {key:"momentum",label:"Momentum",points:momentum>0.15?7:momentum<-.15?-7:0,detail:"Son 3 mum değişimi %"+momentum.toFixed(2)},
  {key:"rsi",label:"RSI(14)",points:r<=35?8:r>=75?-12:r>=55?5:r<45?-5:0,detail:"RSI "+r.toFixed(1)},
  {key:"macd",label:"MACD",points:macdHist>0?9:-9,detail:macdHist>0?"Histogram pozitif":"Histogram negatif"},
  {key:"volume",label:"Hacim",points:volumeRatio===null?0:volumeRatio>=1.5?10:volumeRatio>=1?5:volumeRatio<.65?-7:0,detail:volumeRatio===null?"Hacim verisi yok":"Ortalamanın "+volumeRatio.toFixed(2)+" katı"},
  {key:"candle",label:"Mum kapanışı",points:closeLocation>=.7?5:closeLocation<=.3?-5:0,detail:"Mum aralığının üst "+(closeLocation*100).toFixed(0)+"% bölümünde kapandı"},
  {key:"support",label:"Destek yakınlığı",points:nearSupport?4:0,detail:nearSupport?"Destek bölgesine yakın":"Destek yakınlığı yok"},
  {key:"resistance",label:"Direnç yakınlığı",points:nearResistance?-8:0,detail:nearResistance?"Dirence yakın; yukarı alan sınırlı":"Direnç yakınlığı yok"},
  {key:"orderBook",label:"Emir defteri",points:orderBookShare===null?0:orderBookShare>=60?6:orderBookShare<=40?-6:0,detail:orderBookShare===null?(rawBook?"Emir defteri eski, makas geniş veya geçersiz":"Emir defteri teyidi yok"):"Alış %"+orderBookShare.toFixed(1)+" / Satış %"+Number(rawBook.askShare).toFixed(1)}
 ];
 let score=clamp(Math.round(50+factors.reduce((sum,x)=>sum+x.points,0)),0,100);
 const side=score<=38?"SHORT":"LONG";
 const entryLow=side==="LONG"?Math.max(support,price-atr*.55):Math.max(support,price-atr*.15);
 const entryHigh=side==="LONG"?Math.min(resistance,price+atr*.15):Math.min(resistance,price+atr*.55);
 const longStop=Math.min(price-atr*1.4,support-atr*.15),shortStop=Math.max(price+atr*1.4,resistance+atr*.15);
 const upsideTarget1=resistance>price?resistance:price+atr*1.5;
 const upsideTarget2=Math.max(upsideTarget1+atr,price+atr*2.5);
 const downsideTarget1=support<price?support:price-atr*1.5;
 const downsideTarget2=Math.min(downsideTarget1-atr,price-atr*2.5);
 const stop=side==="LONG"?longStop:shortStop,target1=side==="LONG"?upsideTarget1:downsideTarget1,target2=side==="LONG"?upsideTarget2:downsideTarget2;
 if(![atr,entryLow,entryHigh,stop,target1,target2,support,resistance,upsideTarget1,upsideTarget2,downsideTarget1,downsideTarget2].every(Number.isFinite)||atr<=0||entryLow>entryHigh||(side==="LONG"?(stop>=price||target1<=price||target2<target1):(stop<=price||target1>=price||target2>target1))){
  return{ready:false,status:"SENARYO HESAPLANAMADI",reason:"Giriş aralığı, stop veya hedefler geçerli fiyat sıralaması oluşturmadı. Yanlış seviye göstermemek için analiz durduruldu.",confidence:null,price,dataGaps:continuity.gapCount};
 }
 const riskDistance=Math.abs(price-stop),rewardRisk=Math.abs(target1-price)/Math.max(1e-12,riskDistance);
 const risks=[];if(atrPct>5)risks.push("Aşırı oynaklık: pozisyon riski yüksek");else if(atrPct>2.5)risks.push("Yüksek oynaklık: küçük pozisyon düşünülmeli");if(volumeRatio!==null&&volumeRatio<.65)risks.push("Hacim zayıf; kırılım teyitsiz");if(nearResistance)risks.push("Direnç yakınında; yükselişi kovalamak riskli");if(orderBookShare!==null&&orderBookShare<45)risks.push("Emir defterinde satış derinliği ağır basıyor");if(orderBookShare===null)risks.push(rawBook?"Emir defteri 30 saniyeden eski, makası geniş veya geçersiz; teyitte kullanılmadı":"Gerçek emir defteri teyidi yok");if(nearSupport)risks.push("Destek bölgesinde; kapanış teyidi beklenmeli");if(rewardRisk<1.3)risks.push("İlk hedefe göre risk/getiri oranı zayıf");
 let status="BEKLE";
 if(score>=78&&trend&&macdHist>0&&volumeRatio!==null&&volumeRatio>=1&&rewardRisk>=1.3&&!nearResistance&&orderBookShare!==null&&orderBookShare>=55)status="ALIM ADAYI · TEST BEKLENİYOR";
 else if(score>=65&&trend&&rewardRisk>=1.2&&orderBookShare!==null&&orderBookShare>=50&&volumeRatio!==null&&volumeRatio>=1)status="KADEMELİ ALIM İÇİN İZLE";
 else if(score<=25&&!trend)status="SATIŞ / RİSK AZALT";
 else if(score<=38)status="SATIŞ BASKISI";
 else if(nearResistance)status="DİRENÇTE BEKLE";
 else if(nearSupport)status="DESTEKTE TEPKİYİ BEKLE";
 const confirmationReasons=[];
 if(orderBookShare===null)confirmationReasons.push(rawBook?"Emir defteri 30 saniyeden eski veya makas %0,35 üzerinde.":"Canlı emir defteri verisi henüz alınmadı.");
 else if(orderBookShare<55)confirmationReasons.push("Alış derinliği %55 eşiğinin altında.");
 if(!trend)confirmationReasons.push("EMA 9, EMA 21 üzerinde değil.");
 if(macdHist<=0)confirmationReasons.push("MACD histogramı pozitif değil.");
 if(volumeRatio===null||volumeRatio<1)confirmationReasons.push("Hacim, 30 mum ortalamasının altında.");
 if(nearResistance)confirmationReasons.push("Fiyat direnç bölgesine yakın.");
 if(rewardRisk<1.3)confirmationReasons.push("İlk hedefe göre risk/getiri 1,3x altında.");
 const limitations=[buyRatio===null?"Mum verisinde taker-buy/taker-sell ayrımı yok; gerçek alıcı-satıcı emir akışı ölçülemiyor.":"Borsa mumunda taker-buy verisi bulundu; bu yine de tam emir defteri akışı değildir.","Emir defteri tek anlık görüntüdür; iptal edilebilir emirleri ve spoofing riskini gösterir.","Balina/on-chain ve haber akışı sinyale dahil edilmez; dış etken teyidi ayrıca incelenmelidir.","Hedefler ATR ve son 30 mumun destek/direncine göre senaryodur; olasılık veya garanti değildir."];
 return{ready:true,status,side,orderBookShare,orderBookPressure:orderBook?.pressure||"EMİR DEFTERİ TEYİDİ YOK",orderBookAgeSeconds:rawBook?.ageSeconds??null,orderBookFresh:bookFresh,scoreBreakdown:factors,confirmationReasons,rsi:r,reason:"EMA, RSI, MACD, ATR, hacim oranı, mum kapanış konumu, destek/direnç ve güncel emir defteri birlikte değerlendirildi.",price,entryLow,entryHigh,stop,target1,target2,support,resistance,upsideTarget1,upsideTarget2,downsideTarget1,downsideTarget2,longStop,shortStop,atr,atrPct,volumeRatio,buyRatio,buyPressure:closeLocation,confidence:score,rewardRisk,risks,source:"Canlı ticker + doğrulanmış kapanmış borsa mumları + güncel emir defteri",limitations,dataGaps:continuity.gapCount,continuousCandles:rows.length,timeframe};
}
module.exports={analyzeMarket};