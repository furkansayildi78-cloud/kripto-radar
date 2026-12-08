function uniqueCoins(list=[]){
 const groups=new Map();
 const rank=x=>{
  const volume=Number(x.priceData?.volume_24h)||0;
  const fetched=Date.parse(x.priceData?.fetchedAt||0)||0;
  const priceOk=Number(x.priceData?.price)>0?1:0;
  return [priceOk,volume,fetched];
 };
 const compare=(a,b)=>{const x=rank(a),y=rank(b);for(let i=0;i<x.length;i++)if(x[i]!==y[i])return y[i]-x[i];return String(a.exchangeCode||"").localeCompare(String(b.exchangeCode||""));};
 for(const item of list){
  const base=String(item.base_asset||"").trim().toUpperCase(),quote=String(item.quote_asset||"").trim().toUpperCase();
  if(!base||!quote)continue;
  const type=String(item.market_type||"").trim().toLowerCase(),key=base+"|"+quote+"|"+type;
  if(!groups.has(key))groups.set(key,[]);groups.get(key).push(item);
 }
 const result=[];
 for(const items of groups.values()){
  const ordered=[...items].sort(compare),best=ordered[0];
  const live=ordered.filter(x=>Number(x.priceData?.price)>0);
  const exchanges=[...new Set(live.map(x=>{const code=String(x.exchangeCode||x.exchanges?.code||"").toUpperCase(),type=String(x.market_type||"").toLowerCase();return code?code+(type?" "+type:""):null;}).filter(Boolean))].sort();
  const prices=live.map(x=>Number(x.priceData.price));
  const low=prices.length?Math.min(...prices):null,high=prices.length?Math.max(...prices):null;
  const spreadPct=prices.length>=2&&low>0?(high-low)/low*100:null;
  result.push({...best,exchangeList:exchanges,exchangeCount:exchanges.length,marketVariants:[...new Set(items.map(x=>x.market_type).filter(Boolean))],venuePrices:live.map(x=>({exchange:x.exchangeCode,price:Number(x.priceData.price),volume24h:Number(x.priceData.volume_24h)||0,change24h:Number(x.priceData.change_24h)||0})).sort((a,b)=>b.volume24h-a.volume24h),venueSpreadPct:spreadPct,bestVenueReason:live.length>1?"En yüksek 24 saatlik kotasyon hacmine sahip borsa seçildi; diğer borsalar karşılaştırma için listelendi.":"Bu parite için doğrulanmış tek borsa kaynağı mevcut."});
 }
 return result.sort((a,b)=>Number(b.priceData?.change_24h||0)-Number(a.priceData?.change_24h||0));
}
module.exports={uniqueCoins};
