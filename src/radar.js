const ACTIONABLE_SIGNAL_ACTIONS=new Set([
 "ALIM ADAYI · TEST BEKLENİYOR",
 "KADEMELİ ALIM İÇİN İZLE",
 "SATIŞ / RİSK AZALT",
 "SATIŞ BASKISI"
]);
function selectRadarMarkets(rows=[],filters={}) {
 const exchange=filters.exchange||"Tümü";
 const kind=filters.kind||"Tümü";
 const quote=filters.quote||"Tümü";
 return (rows||[]).filter(x=>
  (exchange==="Tümü"||String(x.exchangeCode||x.exchanges?.code||"")===exchange)&&
  (kind==="Tümü"||String(x.market_type||"").toLowerCase()===kind.toLowerCase())&&
  (quote==="Tümü"||String(x.quote_asset||"").toUpperCase()===quote.toUpperCase())
 );
}
function isActionableSignal(signal){return ACTIONABLE_SIGNAL_ACTIONS.has(String(signal?.action||""));}
function radarCoveragePercent(checked,total){if(!(total>0)||!(checked>0))return 0;return checked>=total?100:Math.round(checked/total*1000)/10;}
function mergeRadarResults(previous=[],results=[],checkedAt=Date.now(),retentionMs=24*60*60*1000){
 const merged=new Map((previous||[]).filter(x=>checkedAt-Number(x.radarCheckedAt||0)<retentionMs).map(x=>[String(x.id),x]));
 for(const item of results||[])merged.set(String(item.id),{...item,radarCheckedAt:checkedAt});
 return [...merged.values()].sort((a,b)=>(b.signal?.score??-1)-(a.signal?.score??-1));
}
module.exports={selectRadarMarkets,isActionableSignal,radarCoveragePercent,mergeRadarResults};
