const n=v=>Number.isFinite(Number(v))?Number(v):0;
function median(values){
 const sorted=values.filter(x=>Number.isFinite(x)&&x>0).sort((a,b)=>a-b);
 if(!sorted.length)return null;
 const middle=Math.floor(sorted.length/2);
 return sorted.length%2?sorted[middle]:(sorted[middle-1]+sorted[middle])/2;
}
function aggregateOrderBooks(results=[],{bandPct=0.5,minVenues=2,maxAgeSeconds=30,maxSpreadPct=0.35}={}){
 const seenGroups=new Set();
 const venues=(results||[]).map(item=>{
  const b=item?.book||{},group=b.independenceGroup||item.exchange;
  if(!b.ready)return{exchange:item.exchange,ready:false,reason:b.reason||"Emir defteri alınamadı."};
  const age=Number(b.ageSeconds),spread=Number(b.spreadPct);
  const fresh=Number.isFinite(age)&&age>=0&&age<=maxAgeSeconds&&Number.isFinite(spread)&&spread>=0&&spread<=maxSpreadPct;
  if(fresh&&seenGroups.has(group))return{exchange:item.exchange,ready:false,reason:"Aynı emir havuzu zaten sayıldı ("+group+"); derinlik iki kez eklenmedi."};
  if(fresh)seenGroups.add(group);
  const bestBid=n(b.bestBid),bestAsk=n(b.bestAsk),mid=(bestBid+bestAsk)/2;
  if(!(bestBid>0&&bestAsk>bestBid&&mid>0))return{exchange:item.exchange,ready:false,reason:"Geçerli alış/satış orta fiyatı yok."};
  return{exchange:item.exchange,ready:true,fresh,ageSeconds:age,spreadPct:spread,bestBid,bestAsk,bidLevelsData:b.bidLevelsData||[],askLevelsData:b.askLevelsData||[],timestampKind:b.timestampKind||"RECEIVED_AT",marketType:b.marketType||"spot",contractSizeBase:b.contractSizeBase??null,bidDepth:0,askDepth:0,bidShare:null,pressure:b.pressure,reason:fresh?null:age>maxAgeSeconds?"30 saniyeden eski":spread>maxSpreadPct?"Makas %0,35 üzerinde":"Güncellik teyidi yok"};
 });
 const freshVenues=venues.filter(v=>v.ready&&v.fresh);
 const referenceMid=median(freshVenues.map(v=>(v.bestBid+v.bestAsk)/2));
 const lower=referenceMid==null?null:referenceMid*(1-bandPct/100),upper=referenceMid==null?null:referenceMid*(1+bandPct/100);
 const usable=freshVenues.map(v=>{
  const bidDepth=v.bidLevelsData.filter(x=>n(x.price)>=lower).reduce((s,x)=>s+n(x.price)*n(x.quantity),0);
  const askDepth=v.askLevelsData.filter(x=>n(x.price)<=upper).reduce((s,x)=>s+n(x.price)*n(x.quantity),0);
  const total=bidDepth+askDepth;
  return{...v,bidDepth,askDepth,bidShare:total>0?bidDepth/total*100:null,reason:bidDepth>0&&askDepth>0?null:"Ortak fiyat bandında iki taraflı derinlik yok."};
 }).filter(v=>v.bidDepth>0&&v.askDepth>0);
 const usableByExchange=new Map(usable.map(v=>[v.exchange,v]));
 const venueRows=venues.map(v=>usableByExchange.get(v.exchange)||(v.ready&&v.fresh?{...v,reason:"Ortak fiyat bandında iki taraflı derinlik yok."}:v));
 const bidDepth=usable.reduce((s,x)=>s+x.bidDepth,0),askDepth=usable.reduce((s,x)=>s+x.askDepth,0),total=bidDepth+askDepth;
 const bidShare=total>0?bidDepth/total*100:null;
 const combineLevels=side=>{const levels=new Map();for(const venue of usable){for(const level of venue[side]||[]){const price=n(level.price),quantity=n(level.quantity);if(price>0&&quantity>0)levels.set(price,(levels.get(price)||0)+quantity);}}return[...levels.entries()].map(([price,quantity])=>({price,quantity})).sort((a,b)=>side==="bidLevelsData"?b.price-a.price:a.price-b.price);};
 const bidLevelsData=combineLevels("bidLevelsData"),askLevelsData=combineLevels("askLevelsData");
 const bestBid=bidLevelsData[0]?.price??null,bestAsk=askLevelsData[0]?.price??null;
 const crossedAcrossVenues=bestBid!=null&&bestAsk!=null&&bestBid>=bestAsk,crossVenueGapPct=crossedAcrossVenues?(bestBid/bestAsk-1)*100:null;
 const venueIds=usable.map(x=>x.exchange).sort();
 const ageSeconds=usable.length?Math.max(...usable.map(x=>x.ageSeconds)):null;
 const spreadPct=usable.length?Math.max(...usable.map(x=>x.spreadPct)):null;
 const ready=usable.length>=minVenues&&total>0;
 const reasons=[];
 if(usable.length<minVenues)reasons.push("AL/SAT teyidi için en az "+minVenues+" güncel, dar makaslı ve ortak fiyat bandında iki taraflı derinliği olan borsa gerekir; uygun borsa: "+usable.length+".");
 if(venues.some(v=>v.ready&&!v.fresh))reasons.push("Eski veya makası geniş borsa derinliği toplam teyide alınmadı.");
 if(venues.some(v=>!v.ready))reasons.push("Bazı borsaların emir defteri verisi alınamadı veya ortak fiyat bandında iki taraflı derinlik yok; listeyi kontrol et.");
 return{ready,slippageReady:usable.length>0&&bestBid>0&&bestAsk>0,depthReady:usable.length>0&&total>0,reason:ready?null:reasons.join(" ")||"Yeterli karşılaştırılabilir emir defteri verisi yok.",bidDepth,askDepth,bidShare,askShare:bidShare==null?null:100-bidShare,bestBid,bestAsk,crossedAcrossVenues,crossVenueGapPct,bidLevelsData,askLevelsData,venueIds,referenceMid,ageSeconds,spreadPct,venueCount:venues.length,usableVenueCount:usable.length,venues:venueRows,bandPct,pressure:bidShare==null?"VERİ YOK":bidShare>=60?"ÇOKLU BORSA ALICI DERİNLİĞİ GÜÇLÜ":bidShare>=55?"ÇOKLU BORSA ALIŞ DERİNLİĞİ AĞIR":bidShare<=40?"ÇOKLU BORSA SATICI DERİNLİĞİ GÜÇLÜ":bidShare<=45?"ÇOKLU BORSA SATIŞ DERİNLİĞİ AĞIR":"ÇOKLU BORSA DENGELİ",source:"Aynı parite/kotasyon için çoklu borsa spot emir defteri · ortak orta fiyatın ±"+bandPct+"% fiyat bandı",limitations:["Yalnızca aynı BASE/QUOTE paritesi birleştirilir; TRY ve USDT gibi kotasyonlar karıştırılmaz.","Her borsanın kademeleri, uygun borsaların medyan orta fiyatının ±"+bandPct+"% ortak bandında toplanır; birbirinden uzak fiyat seviyeleri derinlik toplamını şişirmez.","Yalnızca 30 saniyeden yeni, spread'i %"+maxSpreadPct+" veya altındaki ve ortak fiyat bandında iki taraflı derinliği bulunan borsalar teyide katılır.","Farklı borsaların en iyi alış/satış fiyatları kesişebilir; bu sentetik derinlik tek bir borsada aynı anda gerçekleşebilir emir anlamına gelmez.","Görünen emirler iptal edilebilir; bu veri gerçekleşmiş alım-satım akışı veya balina hareketi değildir."]};
}
module.exports={aggregateOrderBooks};
