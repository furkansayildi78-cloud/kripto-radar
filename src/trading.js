const n=v=>Number.isFinite(Number(v))?Number(v):0;
const clamp=(v,min,max)=>Math.max(min,Math.min(max,v));
function makeTradePlan({entry,side="LONG",riskPercent=2,reward1=2,reward2=3,capital=10000}={}){
 const e=n(entry),r=clamp(n(riskPercent),0.1,20)/100,rr1=clamp(n(reward1),0.5,10),rr2=clamp(n(reward2),0.5,20),cap=Math.max(0,n(capital));
 if(e<=0)return{valid:false,error:"Geçerli bir giriş fiyatı gerekli."};
 const isShort=side==="SHORT",stop=e*(isShort?1+r:1-r),target1=e*(isShort?1-r*rr1:1+r*rr1),target2=e*(isShort?1-r*rr2:1+r*rr2);
 const riskAmount=cap*r,quantity=riskAmount/Math.abs(e-stop);
 return{valid:true,side,entry:e,stop,target1,target2,riskPercent:r*100,rewardRisk1:rr1,rewardRisk2:rr2,capital:cap,riskAmount,quantity,positionValue:quantity*e};
}
function quoteOf(symbol){
 const parts=String(symbol||"").trim().toUpperCase().split("/");
 if(parts.length!==2||!parts[0]||!parts[1])return"UNKNOWN";
 return parts[1].split(":")[0]||"UNKNOWN";
}
function summarizePortfolio(trades=[],markets=[]){
 const holdings=new Map(),invalidTrades=[],realizedByCurrency={},feesByCurrency={};
 let realized=0,fees=0;
 const ordered=[...(trades||[])].sort((a,b)=>new Date(a.executedAt||0)-new Date(b.executedAt||0));
 for(const t of ordered){
  const symbol=String(t.symbol||"").trim().toUpperCase(),currency=quoteOf(symbol),q=n(t.quantity),p=n(t.price),fee=n(t.fee);
  if(!symbol||currency==="UNKNOWN"||!(q>0&&p>0)||fee<0||(t.type!=="BUY"&&t.type!=="SELL")){
   invalidTrades.push({id:t.id||null,symbol,reason:"Geçersiz parite, işlem türü, miktar, fiyat veya komisyon."});continue;
  }
  const h=holdings.get(symbol)||{symbol,currency,quantity:0,cost:0,realized:0,fees:0};
  if(t.type==="SELL"&&q>h.quantity+1e-10){
   invalidTrades.push({id:t.id||null,symbol,reason:"Satış miktarı mevcut sanal bakiyeyi aşıyor; işlem portföy hesabına alınmadı."});continue;
  }
  fees+=fee;h.fees+=fee;feesByCurrency[currency]=(feesByCurrency[currency]||0)+fee;
  if(t.type==="BUY"){h.cost+=q*p+fee;h.quantity+=q;}
  else{
   const avg=h.cost/h.quantity,pnl=q*p-avg*q-fee;
   h.realized+=pnl;realized+=pnl;realizedByCurrency[currency]=(realizedByCurrency[currency]||0)+pnl;
   h.cost=Math.max(0,h.cost-avg*q);h.quantity=Math.max(0,h.quantity-q);
  }
  holdings.set(symbol,h);
 }
 const items=[...holdings.values()].map(h=>{
  const candidates=(markets||[]).filter(m=>{const candidateSymbol=String(m.symbol||(m.base_asset&&m.quote_asset?m.base_asset+"/"+m.quote_asset:"")).toUpperCase(),candidateQuote=String(m.quote_asset||quoteOf(candidateSymbol)).toUpperCase();return candidateSymbol===h.symbol&&candidateQuote===h.currency&&n(m.priceData?.price)>0;});
  const market=candidates.sort((a,b)=>n(b.priceData?.volume_24h)-n(a.priceData?.volume_24h))[0],price=n(market?.priceData?.price),marketFound=price>0;
  const value=marketFound?h.quantity*price:null,unrealized=marketFound?value-h.cost:null;
  return{...h,averageCost:h.quantity?h.cost/h.quantity:0,currentPrice:marketFound?price:null,currentValue:value,unrealized,marketFound};
 });
 const currencies=[...new Set(items.map(x=>x.currency))];
 const totalsByCurrency=currencies.map(currency=>{
  const group=items.filter(x=>x.currency===currency),open=group.filter(x=>x.quantity>1e-10),priced=open.filter(x=>x.marketFound);
  return{currency,totalValue:priced.reduce((a,x)=>a+x.currentValue,0),realized:group.reduce((a,x)=>a+x.realized,0),unrealized:priced.reduce((a,x)=>a+x.unrealized,0),fees:feesByCurrency[currency]||0,holdings:open.length,pricedHoldings:priced.length,unpricedHoldings:open.length-priced.length,complete:priced.length===open.length};
 });
 const singleCurrency=totalsByCurrency.length===1?totalsByCurrency[0]:null;
 return{items,realized:singleCurrency?singleCurrency.realized:null,unrealized:singleCurrency?singleCurrency.unrealized:null,fees:singleCurrency?singleCurrency.fees:null,totalValue:singleCurrency?singleCurrency.totalValue:null,totalsByCurrency,realizedByCurrency,feesByCurrency,mixedQuoteCurrencies:currencies.length>1,invalidTrades,source:"Sanal portföy · manuel işlem kaydı",limitations:["TRY, USDT ve diğer kotasyonlar kur dönüşümü olmadan tek toplamda birleştirilmez.","Canlı fiyatı bulunmayan varlığın açık kâr/zararı sıfır veya tam zarar sayılmaz; ayrı gösterilir.","Bu kayıtlar gerçek borsa bakiyesi değildir ve borsaya emir göndermez."]};
}
function crossedAlert(alert,price,previousPrice=alert.lastPrice){
 const p=n(price),prev=n(previousPrice),target=n(alert.target);
 if(p<=0||prev<=0||target<=0)return false;
 return alert.direction==="ABOVE"?(prev<target&&p>=target):(prev>target&&p<=target);
}
function evaluatePriceAlerts(alerts=[],markets=[],now=Date.now()){
 let changed=false;const triggered=[];
 const next=(alerts||[]).map(alert=>{
  if(!alert.active)return alert;
  const market=(markets||[]).find(x=>String(x.id)===String(alert.marketId)||((x.base_asset+"/"+x.quote_asset)===alert.symbol&&x.exchangeCode===alert.exchange&&(!alert.marketType||x.market_type===alert.marketType)));
  const price=n(market?.priceData?.price);
  if(!(price>0))return alert;
  if(crossedAlert(alert,price,alert.lastPrice)){
   changed=true;triggered.push({...alert,triggeredPrice:price,triggeredAt:new Date(now).toISOString()});
   return{...alert,active:!!alert.repeat,lastPrice:price,triggeredAt:new Date(now).toISOString(),lastTriggeredAt:new Date(now).toISOString(),triggeredPrice:price};
  }
  if(price!==n(alert.lastPrice)){changed=true;return{...alert,lastPrice:price};}
  return alert;
 });
 return{alerts:next,changed,triggered};
}
module.exports={makeTradePlan,summarizePortfolio,crossedAlert,evaluatePriceAlerts,quoteOf};
