const BUY_ACTIONS=new Set(["ALIM ADAYI · TEST BEKLENİYOR"]);
const SELL_ACTIONS=new Set(["SATIŞ / RİSK AZALT","SATIŞ BASKISI"]);
function evaluateTradeConfirmation(signal,orderBook,market,now=Date.now()){
 const reasons=[];
 if(!signal?.ready)reasons.push("Teknik sinyal hazır değil.");
 const side=BUY_ACTIONS.has(signal?.action)?"BUY":SELL_ACTIONS.has(signal?.action)?"SELL":null;
 if(!side)reasons.push("Sinyal güçlü alım/satım adayı seviyesinde değil.");
 const fetched=Date.parse(market?.priceData?.fetchedAt||"");
 if(!(Number(market?.priceData?.price)>0)||!Number.isFinite(fetched)||now-fetched>60000||fetched-now>5000)reasons.push("Borsa fiyatı güncel veya zaman damgası doğrulanmış değil.");
 if(!orderBook?.ready)reasons.push("Canlı emir defteri doğrulanmadı.");
 if(orderBook?.ready&&(!Number.isFinite(Number(orderBook.ageSeconds))||orderBook.ageSeconds>30))reasons.push("Emir defteri 30 saniyeden eski.");
 if(orderBook?.ready&&(!Number.isFinite(Number(orderBook.spreadPct))||orderBook.spreadPct>0.35))reasons.push("Alış-satış makası %0,35 sınırının üzerinde veya geçersiz.");
 if(signal?.risk==="ÇOK YÜKSEK")reasons.push("Oynaklık riski çok yüksek.");
 const volume=Number(signal?.indicators?.volumeRatio);
 if(side==="BUY"&&(!Number.isFinite(volume)||volume<1.15))reasons.push("Alım için hacim teyidi yetersiz.");
 if(side==="BUY"&&orderBook?.ready&&Number(orderBook.bidShare)<52)reasons.push("Emir defterinde alış tarafı yeterince güçlü değil.");
 if(side==="SELL"&&orderBook?.ready&&Number(orderBook.bidShare)>48)reasons.push("Emir defteri satış baskısını doğrulamıyor.");
 return{confirmed:reasons.length===0,side,reasons,checkedAt:new Date(now).toISOString(),label:reasons.length===0?(side==="BUY"?"ALIM TEYİDİ":"SATIŞ TEYİDİ"):"TEYİT YOK"};
}
module.exports={evaluateTradeConfirmation};
