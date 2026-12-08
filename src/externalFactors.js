const n=v=>Number.isFinite(Number(v))?Number(v):null;
function normalizeExternalFactors(globalPayload,fngPayload,fetchedAt=new Date().toISOString()){
 const g=globalPayload&&typeof globalPayload==="object"?globalPayload:{};
 const f=Array.isArray(fngPayload?.data)?fngPayload.data[0]:null;
 const global={marketCapUsd:n(g.market_cap_usd),volume24hUsd:n(g.volume_24h_usd),bitcoinDominance:n(g.bitcoin_dominance_percentage),cryptocurrencies:n(g.cryptocurrencies_number),marketCapChange24h:n(g.market_cap_change_24h),volumeChange24h:n(g.volume_24h_change_24h)};
 const fearGreed=f?{value:n(f.value),classification:String(f.value_classification||""),timestamp:f.timestamp?new Date(Number(f.timestamp)*1000).toISOString():null}:null;
 return{ready:Object.values(global).some(v=>v!==null)||fearGreed?.value!=null,global,fearGreed,fetchedAt,sources:["CoinPaprika Global API","Alternative.me Fear & Greed Index"],limitations:["Bu veriler genel kripto piyasa bağlamıdır; tek bir coin için al/sat sinyali değildir.","Bu genel piyasa bağlamı tek bir coin için al/sat sinyali değildir. Fed takvim tahminleri ve coin bazlı haber duygu analizi dahil değildir."]};
}
module.exports={normalizeExternalFactors};