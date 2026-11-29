const n=v=>Number.isFinite(Number(v))?Number(v):0;
const clamp=(v,min,max)=>Math.max(min,Math.min(max,v));
function makeTradePlan({entry,side="LONG",riskPercent=2,reward1=2,reward2=3,capital=10000}={}){
 const e=n(entry),r=clamp(n(riskPercent),0.1,20)/100,rr1=clamp(n(reward1),0.5,10),rr2=clamp(n(reward2),0.5,20),cap=Math.max(0,n(capital));
 if(e<=0)return{valid:false,error:"Geçerli bir giriş fiyatı gerekli."};
 const isShort=side==="SHORT",stop=e*(isShort?1+r:1-r),target1=e*(isShort?1-r*rr1:1+r*rr1),target2=e*(isShort?1-r*rr2:1+r*rr2);
 const riskAmount=cap*r,quantity=riskAmount/Math.abs(e-stop);
 return{valid:true,side,entry:e,stop,target1,target2,riskPercent:r*100,rewardRisk1:rr1,rewardRisk2:rr2,capital:cap,riskAmount,quantity,positionValue:quantity*e};
}
function summarizePortfolio(trades=[],markets=[]){
 const holdings=new Map();let realized=0,fees=0;
 for(const t of [...trades].sort((a,b)=>new Date(a.executedAt||0)-new Date(b.executedAt||0))){const key=t.symbol;const h=holdings.get(key)||{symbol:key,quantity:0,cost:0,realized:0,fees:0};
  const q=n(t.quantity),p=n(t.price),fee=n(t.fee);fees+=fee;h.fees+=fee;
  if(t.type==="BUY"){h.cost+=q*p+fee;h.quantity+=q;}
  else if(t.type==="SELL"&&h.quantity>0){const sold=Math.min(q,h.quantity),avg=h.cost/h.quantity;const pnl=sold*p-avg*sold-fee;h.realized+=pnl;realized+=pnl;h.cost-=avg*sold;h.quantity-=sold;}
  holdings.set(key,h);
 }
 const items=[...holdings.values()].map(h=>{const candidates=markets.filter(m=>(m.symbol===h.symbol||m.base_asset+"/"+m.quote_asset===h.symbol)&&n(m.priceData?.price)>0);const market=candidates.sort((a,b)=>n(b.priceData?.volume_24h)-n(a.priceData?.volume_24h))[0];const price=n(market?.priceData?.price);const value=h.quantity*price;return{...h,averageCost:h.quantity?h.cost/h.quantity:0,currentPrice:price,currentValue:value,unrealized:value-h.cost,marketFound:price>0};});
 return{items,realized,unrealized:items.reduce((a,x)=>a+x.unrealized,0),fees,totalValue:items.reduce((a,x)=>a+x.currentValue,0)};
}
function crossedAlert(alert,price,previousPrice=alert.lastPrice){const p=n(price),prev=n(previousPrice),target=n(alert.target);if(p<=0||prev<=0||target<=0)return false;return alert.direction==="ABOVE"?(prev<target&&p>=target):(prev>target&&p<=target);}
module.exports={makeTradePlan,summarizePortfolio,crossedAlert};
