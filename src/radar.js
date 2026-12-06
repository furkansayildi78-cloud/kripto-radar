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
module.exports={selectRadarMarkets};
