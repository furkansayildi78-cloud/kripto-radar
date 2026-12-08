const n=v=>Number.isFinite(Number(v))?Number(v):0;
function aggregateOrderBooks(results=[],{bandPct=0.5,minVenues=2,maxAgeSeconds=30,maxSpreadPct=0.35}={}){
 const seenGroups=new Set();
 const venues=(results||[]).map(item=>{
  const b=item?.book||{},group=b.independenceGroup||item.exchange;
  if(!b.ready)return{exchange:item.exchange,ready:false,reason:b.reason||"Emir defteri alınamadı."};
  const age=Number(b.ageSeconds),spread=Number(b.spreadPct);
  const fresh=Number.isFinite(age)&&age>=0&&age<=maxAgeSeconds&&Number.isFinite(spread)&&spread>=0&&spread<=maxSpreadPct;
  if(fresh&&seenGroups.has(group))return{exchange:item.exchange,ready:false,reason:"Aynı emir havuzu zaten sayıldı ("+group+"); derinlik iki kez eklenmedi."};
  if(fresh)seenGroups.add(group);
  const mid=(n(b.bestBid)+n(b.bestAsk))/2;
  if(!(mid>0))return{exchange:item.exchange,ready:false,reason:"Geçerli orta fiyat yok."};
  const bid=(b.bidLevelsData||[]).filter(x=>n(x.price)>=mid*(1-bandPct/100)).reduce((s,x)=>s+n(x.price)*n(x.quantity),0);
  const ask=(b.askLevelsData||[]).filter(x=>n(x.price)<=mid*(1+bandPct/100)).reduce((s,x)=>s+n(x.price)*n(x.quantity),0);
  return{exchange:item.exchange,ready:true,fresh,ageSeconds:age,spreadPct:spread,bestBid:n(b.bestBid),bestAsk:n(b.bestAsk),bidLevelsData:b.bidLevelsData||[],askLevelsData:b.askLevelsData||[],timestampKind:b.timestampKind||"RECEIVED_AT",marketType:b.marketType||"spot",contractSizeBase:b.contractSizeBase??null,bidDepth:bid,askDepth:ask,bidShare:bid+ask>0?bid/(bid+ask)*100:null,pressure:b.pressure,reason:fresh?null:age>maxAgeSeconds?"30 saniyeden eski":spread>maxSpreadPct?"Makas %0,35 üzerinde":"Güncellik teyidi yok"};
 });
 const usable=venues.filter(v=>v.ready&&v.fresh&&v.bidDepth+v.askDepth>0);
 const bidDepth=usable.reduce((s,x)=>s+x.bidDepth,0),askDepth=usable.reduce((s,x)=>s+x.askDepth,0),total=bidDepth+askDepth;
 const bidShare=total>0?bidDepth/total*100:null;
 const combineLevels=(side)=>{const levels=new Map();for(const venue of usable){for(const level of venue[side]||[]){const price=n(level.price),quantity=n(level.quantity);if(price>0&&quantity>0)levels.set(price,(levels.get(price)||0)+quantity);}}return[...levels.entries()].map(([price,quantity])=>({price,quantity})).sort((a,b)=>side==="bidLevelsData"?b.price-a.price:a.price-b.price);};
 const bidLevelsData=combineLevels("bidLevelsData"),askLevelsData=combineLevels("askLevelsData");
 const bestBid=bidLevelsData[0]?.price??null,bestAsk=askLevelsData[0]?.price??null;
 const venueIds=usable.map(x=>x.exchange).sort();
 const ageSeconds=usable.length?Math.max(...usable.map(x=>x.ageSeconds)):null;
 const spreadPct=usable.length?Math.max(...usable.map(x=>x.spreadPct)):null;
 const ready=usable.length>=minVenues&&total>0;
 const reasons=[];
 if(usable.length<minVenues)reasons.push("AL/SAT teyidi için en az "+minVenues+" güncel ve makası uygun borsa gerekir; uygun borsa: "+usable.length+".");
 if(venues.some(v=>v.ready&&!v.fresh))reasons.push("Eski veya makası geniş borsa derinliği toplam teyide alınmadı.");
 if(venues.some(v=>!v.ready))reasons.push("Bazı borsaların emir defteri verisi alınamadı; listeyi kontrol et.");
 return{ready,slippageReady:usable.length>0&&bestBid>0&&bestAsk>0,depthReady:usable.length>0&&total>0,reason:ready?null:reasons.join(" ")||"Yeterli karşılaştırılabilir emir defteri verisi yok.",bidDepth,askDepth,bidShare,askShare:bidShare==null?null:100-bidShare,bestBid,bestAsk,bidLevelsData,askLevelsData,venueIds,ageSeconds,spreadPct,venueCount:venues.length,usableVenueCount:usable.length,venues,bandPct,pressure:bidShare==null?"VERİ YOK":bidShare>=60?"ÇOKLU BORSA ALICI DERİNLİĞİ GÜÇLÜ":bidShare>=55?"ÇOKLU BORSA ALIŞ DERİNLİĞİ AĞIR":bidShare<=40?"ÇOKLU BORSA SATICI DERİNLİĞİ GÜÇLÜ":bidShare<=45?"ÇOKLU BORSA SATIŞ DERİNLİĞİ AĞIR":"ÇOKLU BORSA DENGELİ",source:"Aynı parite/kotasyon için çoklu borsa spot emir defteri · ±"+bandPct+"% fiyat bandı",limitations:["Yalnızca aynı BASE/QUOTE paritesi birleştirilir; TRY ve USDT gibi kotasyonlar karıştırılmaz.","Her borsanın kendi orta fiyatının ±"+bandPct+"% bandındaki ilk 20 kademe toplanır; farklı fiyat seviyeleri doğrudan üst üste eklenmez.","Yalnızca 30 saniyeden yeni ve spread'i %"+maxSpreadPct+" veya altındaki borsalar AL/SAT teyidine katılır.","Görünen emirler iptal edilebilir; bu veri gerçekleşmiş alım-satım akışı veya balina hareketi değildir."]};
}
module.exports={aggregateOrderBooks};