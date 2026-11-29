function uniqueCoins(list=[]){
 const map=new Map();
 const rank=x=>(Number(x.priceData?.price)>0?1e16:0)+(x.market_type==="spot"?1e15:0)+(x.quote_asset==="USDT"?1e12:x.quote_asset==="USDC"?1e11:x.quote_asset==="TRY"?1e10:0)+Number(x.priceData?.volume_24h||0);
 for(const item of list){const key=String(item.base_asset||"").trim().toUpperCase();if(!key)continue;const current=map.get(key);if(!current||rank(item)>rank(current))map.set(key,item);}
 return [...map.values()].sort((a,b)=>Number(b.priceData?.change_24h||0)-Number(a.priceData?.change_24h||0));
}
module.exports={uniqueCoins};
