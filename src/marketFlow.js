const n=v=>Number.isFinite(Number(v))?Number(v):0;
function normalizeTrades(exchange,marketType,rows=[],contractSizeBase=1){
 const out=[];
 for(const t of rows||[]){
  let price,qty,time,buyerIsMaker;
  if(exchange==="BINANCE"||exchange==="BINANCE_TR"){price=n(t.p);qty=n(t.q);time=n(t.T||t.time);buyerIsMaker=!!t.m;}
  else if(exchange==="BYBIT"){price=n(t.price);qty=n(t.size);time=n(t.time);buyerIsMaker=String(t.side).toLowerCase()==="sell";}
  else if(exchange==="OKX"){price=n(t.px);qty=n(t.sz);time=n(t.ts);buyerIsMaker=String(t.side).toLowerCase()==="sell";}
  else if(exchange==="KUCOIN"){price=n(t.price);qty=n(t.size);time=n(t.time||t.ts||t.createdAt);buyerIsMaker=String(t.side).toLowerCase()==="sell";}
  else if(exchange==="GATEIO"){price=n(t.price);const signedQty=n(t.amount??t.size);qty=Math.abs(signedQty);time=n(t.create_time_us||t.create_time_ms||t.create_time);buyerIsMaker=t.side!=null?String(t.side).toLowerCase()==="sell":signedQty<0;}
  else continue;
  if(!(price>0&&qty>0))continue;
  const multiplier=marketType==="futures"?n(contractSizeBase):1;
  if(marketType==="futures"&&!(multiplier>0))continue;
  const baseQty=qty*multiplier,quoteNotional=price*baseQty;
  const timestamp=time>1e18?time/1e6:time>1e14?time/1000:time>1e12?time:time>1e9?time*1000:0;
  out.push({exchange,price,baseQty,quoteNotional,aggressor:buyerIsMaker?"SELL":"BUY",timestamp:timestamp||null,rawQuantity:qty,contractSizeBase:multiplier});
 }
 return out;
}
function aggregateCvd(venueResults=[],{maxAgeSeconds=120,windowMinutes=5,now=Date.now(),minVenues=2}={}){
 const seenGroups=new Set();
 const venues=venueResults.map(v=>{
  const group=v.independenceGroup||v.exchange;
  if(seenGroups.has(group))return{exchange:v.exchange,ready:false,tradeCount:0,buyNotional:0,sellNotional:0,cvd:0,newestTradeAgeSeconds:null,reason:"Aynı işlem akışı zaten sayıldı ("+group+")."};
  const trades=(v.trades||[]).filter(t=>t.timestamp&&t.timestamp<=now&&now-t.timestamp<=windowMinutes*60000);
  if(trades.length)seenGroups.add(group);
  const buy=trades.filter(t=>t.aggressor==="BUY").reduce((s,t)=>s+t.quoteNotional,0);
  const sell=trades.filter(t=>t.aggressor==="SELL").reduce((s,t)=>s+t.quoteNotional,0);
  const newest=trades.length?Math.max(...trades.map(t=>t.timestamp)):null;
  const age=newest==null?Infinity:(now-newest)/1000;
  return{exchange:v.exchange,ready:trades.length>0&&age<=maxAgeSeconds,tradeCount:trades.length,buyNotional:buy,sellNotional:sell,cvd:buy-sell,newestTradeAgeSeconds:age,reason:!trades.length?"Seçilen pencerede işlem yok":age>maxAgeSeconds?"İşlem akışı eski":null};
 });
 const usable=venues.filter(v=>v.ready),buy=usable.reduce((s,v)=>s+v.buyNotional,0),sell=usable.reduce((s,v)=>s+v.sellNotional,0),total=buy+sell,cvd=buy-sell;
 return{ready:usable.length>=minVenues&&total>0,reason:usable.length<minVenues?"CVD için en az "+minVenues+" güncel borsa akışı gerekir.":null,windowMinutes,buyNotional:buy,sellNotional:sell,cvd,cvdPct:total>0?cvd/total*100:null,tradeCount:usable.reduce((s,v)=>s+v.tradeCount,0),venueCount:venues.length,usableVenueCount:usable.length,venues,quote:"USDT veya seçilen marketin ortak kotasyonu",source:"Borsaların gerçekleşmiş public trade akışları",limitations:["CVD, gerçekleşmiş işlemlerde agresör tarafını tahmin eder; emir defteri değildir.","Yalnızca aynı kotasyon ve aynı sözleşme tipi olan akışlar birleştirilmelidir.","Eksik borsa akışı sıfır işlem olarak yorumlanmaz."]};
}
function calculateSlippage(book,side,amountQuote){
 const amount=n(amountQuote),mid=n(book?.referenceMid)||((n(book?.bestBid)+n(book?.bestAsk))/2);
 if(!(book?.slippageReady??book?.ready)||!(mid>0)||!(amount>0))return{ready:false,reason:"En az bir güncel emir defteri ve pozitif emir tutarı gerekli."};
 const isBuy=String(side).toUpperCase()==="BUY",levels=isBuy?book.askLevelsData:book.bidLevelsData;
 let remaining=isBuy?amount:amount/mid,filledBase=0,spent=0,levelsUsed=0;
 for(const level of levels||[]){const price=n(level.price),available=n(level.quantity);if(!(price>0&&available>0))continue;const take=isBuy?Math.min(available,remaining/price):Math.min(available,remaining);if(take<=0)continue;filledBase+=take;spent+=take*price;remaining-=isBuy?take*price:take;levelsUsed++;if(remaining<=1e-10)break;}
 if(filledBase<=0)return{ready:false,reason:"İstenen miktar için defterde likidite yok."};
 const averagePrice=spent/filledBase,slippagePct=(isBuy?averagePrice/mid-1:1-averagePrice/mid)*100,fillPct=Math.max(0,Math.min(100,isBuy?spent/amount*100:filledBase/(amount/mid)*100)),unfilledQuote=Math.max(0,isBuy?amount-spent:remaining*mid);
 return{ready:true,side:isBuy?"BUY":"SELL",requestedQuote:amount,filledQuote:spent,filledBase,averagePrice,midPrice:mid,slippagePct,fillPct,unfilledQuote,levelsUsed,source:"Görünen emir defteri snapshot simülasyonu",warning:fillPct<99.99?"İstenen emir tutarının tamamı ilk 20 kademede karşılanamıyor.":"Gerçek emir yönlendirmesi değildir; emirler değişebilir veya iptal edilebilir."};
}
function calculateDepthChange(history=[],current,{windowMs=60000,now=Date.now()}={}){
 if(!(current?.depthReady??current?.ready))return{ready:false,reason:"Güncel emir defteri yok."};
 const currentVenues=Array.isArray(current.venueIds)?[...current.venueIds].sort().join("|"):null;
 const previous=[...history].filter(x=>x?.at&&now-x.at>=windowMs&&(x.book?.depthReady??x.book?.ready)&&((Array.isArray(x.book?.venueIds)?[...x.book.venueIds].sort().join("|"):null)===currentVenues)).sort((a,b)=>b.at-a.at)[0];
 if(!previous)return{ready:false,reason:"Aynı borsa kapsamındaki derinlik değişimi için en az "+Math.round(windowMs/1000)+" saniyelik karşılaştırma geçmişi biriktiriliyor."};
 const delta=(a,b)=>b>0?(a/b-1)*100:null;
 return{ready:true,windowMs,previousAt:previous.at,bidDepthChangePct:delta(current.bidDepth,previous.book.bidDepth),askDepthChangePct:delta(current.askDepth,previous.book.askDepth),bidShareChangePct:(current.bidShare??0)-(previous.book.bidShare??0),source:"Aynı parite ve aynı borsa kapsamındaki snapshot karşılaştırması",warning:"Derinlikteki emirler iptal edilebilir; değişim gerçekleşmiş işlem değildir."};
}
function normalizeContractDepth(bids=[],asks=[],contractSizeBase,exchange=""){
 const multiplier=n(contractSizeBase);
 if(!(multiplier>0))return{ready:false,reason:exchange+" kontrat çarpanı doğrulanamadı; vadeli derinlik güvenli biçimde normalize edilmedi."};
 const convert=rows=>(rows||[]).map(x=>{const p=n(Array.isArray(x)?x[0]:x.p??x.price),q=Math.abs(n(Array.isArray(x)?x[1]:x.s??x.size));return[p,q*multiplier];}).filter(x=>x[0]>0&&x[1]>0);
 const b=convert(bids),a=convert(asks);
 if(!b.length||!a.length)return{ready:false,reason:exchange+" vadeli emir defteri boş veya geçersiz."};
 return{ready:true,bids:b,asks:a,contractSizeBase:multiplier,quantityUnit:"BASE_ASSET",quoteAsset:"USDT",source:exchange+" USDT-margined futures · contract size normalized to base asset"};
}
module.exports={normalizeTrades,aggregateCvd,calculateSlippage,calculateDepthChange,normalizeContractDepth};