const n=v=>Number.isFinite(Number(v))?Number(v):0;
function calculateOrderBook(bids=[],asks=[],fetchedAt=Date.now(),timestampKind="RECEIVED_AT"){
 const norm=rows=>(rows||[]).map(x=>({price:n(x?.[0]),quantity:n(x?.[1])})).filter(x=>x.price>0&&x.quantity>0);
 const buy=norm(bids).sort((a,b)=>b.price-a.price).slice(0,20);
 const sell=norm(asks).sort((a,b)=>a.price-b.price).slice(0,20);
 if(!buy.length||!sell.length)return{ready:false,reason:"Emir defteri boş veya geçersiz."};
 const bestBid=buy[0].price,bestAsk=sell[0].price;
 if(bestAsk<bestBid)return{ready:false,reason:"Alış/satış kademeleri tutarsız; piyasa ön açılış veya sıra güncellemesi olabilir."};
 const bidDepth=buy.reduce((a,x)=>a+x.price*x.quantity,0),askDepth=sell.reduce((a,x)=>a+x.price*x.quantity,0);
 const total=bidDepth+askDepth;
 const bidShare=total>0?bidDepth/total*100:null;
 const spread=bestAsk-bestBid,mid=(bestAsk+bestBid)/2;
 const ageMs=Date.now()-Number(fetchedAt);
 if(!Number.isFinite(Number(fetchedAt))||ageMs< -5000)return{ready:false,reason:"Emir defteri zaman damgası geçersiz veya cihaz saatinden ileride."};
 const ageSeconds=ageMs/1000;
 const pressure=bidShare==null?"VERİ YOK":bidShare>=60?"ALICI DERİNLİĞİ GÜÇLÜ":bidShare>=55?"GÖRÜNEN ALIŞ DERİNLİĞİ AĞIR":bidShare<=40?"SATICI DERİNLİĞİ GÜÇLÜ":bidShare<=45?"GÖRÜNEN SATIŞ DERİNLİĞİ AĞIR":"DENGEDE";
 return{ready:true,bestBid,bestAsk,spread,spreadPct:mid>0?spread/mid*100:null,bidDepth,askDepth,bidShare,askShare:bidShare==null?null:100-bidShare,imbalanceRatio:askDepth>0?bidDepth/askDepth:null,pressure,bidLevels:buy.length,askLevels:sell.length,ageSeconds,fetchedAt:new Date(Number(fetchedAt)).toISOString(),timestampKind,bidLevelsData:buy,askLevelsData:sell,source:"Resmî borsa spot emir defteri · ilk 20 kademe",limitations:["Emirler iptal edilebilir; derinlik tek başına gerçekleşmiş işlem akışı değildir.","Tek snapshot spoofing/iceberg davranışlarını kanıtlamaz.","Balina cüzdan hareketlerini göstermez."]};
}
module.exports={calculateOrderBook};