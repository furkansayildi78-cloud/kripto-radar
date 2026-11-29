const n=v=>Number.isFinite(Number(v))?Number(v):0;
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
function analyzeMarket(candles=[],market={}){
 const rows=(candles||[]).filter(c=>n(c.close_price??c.close??c.c)>0);
 if(rows.length<30)return{ready:false,status:"VERİ BEKLENİYOR",reason:"Fiyat senaryosu için en az 30 kapanmış mum gerekli.",confidence:null};
 const last=rows.at(-1),price=n(market.price)||n(last.close_price??last.close??last.c);
 if(price<=0)return{ready:false,status:"VERİ BEKLENİYOR",reason:"Güncel fiyat doğrulanamadı."};
 const candleClose=n(last.close_price??last.close??last.c);
 const priceGap=Math.abs(candleClose-price)/price;
 if(candleClose<=0||priceGap>0.30)return{ready:false,status:"VERİ EŞLEŞME HATASI",reason:`Seçili marketin canlı fiyatı (${price}) ile son kapanmış mum (${candleClose}) uyuşmuyor. Fark %${(priceGap*100).toFixed(1)}. Yanlış hedef/stop üretmemek için analiz durduruldu.`,confidence:null,price,candleClose,priceGap,source:"Canlı ticker + kapanmış mum eşleşme kontrolü"};
 const high=x=>n(x.high_price??x.high??x.h??x.close_price),low=x=>n(x.low_price??x.low??x.l??x.close_price),close=x=>n(x.close_price??x.close??x.c);
 const recent=rows.slice(-30),support=Math.min(...recent.map(low)),resistance=Math.max(...recent.map(high));
 const tr=rows.slice(-14).map((x,i)=>{const h=high(x),l=low(x),prev=i===0?close(rows[Math.max(0,rows.length-15)]):close(rows[rows.length-14+i-1]);return Math.max(h-l,Math.abs(h-prev),Math.abs(l-prev));});
 const atr=tr.reduce((a,b)=>a+b,0)/tr.length,atrPct=atr/price*100;
 const vols=recent.map(x=>n(x.quote_volume??x.volume)),avgVol=vols.reduce((a,b)=>a+b,0)/vols.length,lastVol=vols.at(-1)||0,volumeRatio=avgVol>0?lastVol/avgVol:null;
 const taker=last.taker_buy_base_volume??last.taker_buy_volume??last.buy_volume,total=last.volume??last.base_volume;
 const buyRatio=Number.isFinite(Number(taker))&&n(total)>0?n(taker)/n(total):null;
 const closes=rows.map(close),up=closes.at(-1)>closes.at(-2),trend=closes.at(-1)>closes.at(-10);
 const risks=[];if(atrPct>5)risks.push("Oynaklık çok yüksek");else if(atrPct>2.5)risks.push("Oynaklık yüksek");if(volumeRatio!==null&&volumeRatio<.65)risks.push("Hacim ortalamanın altında");if(price>=resistance*.995)risks.push("Fiyat direnç bölgesine yakın");if(price<=support*1.005)risks.push("Fiyat destek bölgesine yakın");
 const score=clamp(Math.round(50+(trend?12:-12)+(up?6:-6)+(volumeRatio===null?0:volumeRatio>=1.5?12:volumeRatio>=1?5:-8)+(buyRatio===null?0:buyRatio>=.58?10:buyRatio<=.42?-10:0)+(price>support&&price<resistance?4:0)),0,100);
 const status=score>=72&&price<resistance*.99?"ALIM İÇİN İZLE":score<=30?"SATIŞ / RİSK AZALT":"BEKLE";
 const stop=Math.max(price-atr*1.5,support-atr*.25),target1=price+atr*1.5,target2=price+atr*2.5;
 return{ready:true,status,reason:"ATR, son 30 mum destek/direnci, hacim ve kısa trend birlikte değerlendirildi.",price,entryLow:Math.max(support,price-atr*.5),entryHigh:Math.min(resistance,price+atr*.25),stop,target1,target2,support,resistance,atr,atrPct,volumeRatio,buyRatio,confidence:score,rewardRisk:(target1-price)/Math.max(.00000001,price-stop),risks,source:"Kapanmış borsa mumları + canlı ticker",limitations:[buyRatio===null?"Mum verisinde alıcı-satıcı hacim ayrımı yok; emir akışı teyidi yapılamadı.":null,"Balina ve haber verisi henüz bağlı değil; dış etken teyidi verilmiyor."].filter(Boolean)};
}
module.exports={analyzeMarket};