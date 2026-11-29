function uniqueCoins(list=[]){
 const groups=new Map();
 const rank=x=>(Number(x.priceData?.price)>0?1e16:0)+(x.market_type==="spot"?1e15:0)+(x.quote_asset==="USDT"?1e12:x.quote_asset==="USDC"?1e11:x.quote_asset==="TRY"?1e10:0)+Number(x.priceData?.volume_24h||0);
 for(const item of list){
  const base=String(item.base_asset||"").trim().toUpperCase();
  const quote=String(item.quote_asset||"").trim().toUpperCase();
  if(!base||!quote)continue;
  const type=String(item.market_type||"").trim().toLowerCase();
  const key=base+"|"+quote+"|"+type;
  if(!groups.has(key))groups.set(key,[]);
  groups.get(key).push(item);
 }
 const result=[];
 for(const items of groups.values()){
  const ordered=[...items].sort((a,b)=>rank(b)-rank(a));
  const best=ordered[0];
  const exchanges=[...new Set(items.filter(x=>x.priceData?.price>0).map(x=>{
   const code=String(x.exchangeCode||x.exchanges?.code||"").toUpperCase();
   const type=String(x.market_type||"").toLowerCase();
   return code?code+(type?" "+type:""):null;
  }).filter(Boolean))].sort();
  result.push({...best,exchangeList:exchanges,exchangeCount:exchanges.length,marketVariants:[...new Set(items.map(x=>x.market_type).filter(Boolean))]});
 }
 return result.sort((a,b)=>Number(b.priceData?.change_24h||0)-Number(a.priceData?.change_24h||0));
}
module.exports={uniqueCoins};
