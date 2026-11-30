const n=v=>Number.isFinite(Number(v))?Number(v):null;
function normalizeYahooChart(payload,symbol,fetchedAt=new Date().toISOString()){
 const r=payload?.chart?.result?.[0];if(!r)return null;
 const q=r.indicators?.quote?.[0]||{},close=(q.close||[]).filter(x=>Number.isFinite(Number(x))),last=close.at(-1),prev=close.at(-2);
 if(last==null)return null;
 return{symbol,price:n(last),changePct:prev>0?(last/prev-1)*100:null,previousClose:n(prev),timestamp:r.timestamp?.at(-1)?new Date(r.timestamp.at(-1)*1000).toISOString():null,fetchedAt,source:"Yahoo Finance chart"};
}
function normalizeWhaleFeed(payload,coin,fetchedAt=new Date().toISOString()){
 const source=Array.isArray(payload)?payload:(Array.isArray(payload?.data)?payload.data:(payload?.data?.transfers||payload?.data?.whales||payload?.transfers||payload?.whales||payload?.results||[]));
 const rows=source.map(x=>{
  const usd=n(x.usd_value??x.value_usd??x.amount_usd??x.usdValue??x.amountUsd);
  const symbol=String(x.symbol??x.coin??x.asset??x.token_symbol??"").toUpperCase();
  const tx=String(x.tx_hash??x.txHash??x.hash??"");
  const time=x.timestamp??x.time??x.block_timestamp??x.created_at??null;
  let timestamp=null;try{if(time!=null){const parsed=new Date(typeof time==="number"?(time<1e12?time*1000:time):time);if(Number.isFinite(parsed.getTime()))timestamp=parsed.toISOString();}}catch{}
  return{coin:symbol||coin,chain:String(x.chain??x.network??x.blockchain??"unknown"),usdValue:usd,txHash:tx||null,from:String(x.from??x.from_address??x.fromAddress??"")||null,to:String(x.to??x.to_address??x.toAddress??"")||null,timestamp,source:String(x.source??"CoinLobster public on-chain feed"),direction:String(x.direction??"unknown")};
 }).filter(x=>x.usdValue!==null&&x.usdValue>=250000&&(!x.coin||x.coin===coin.toUpperCase())&&x.txHash);
 return{ready:true,source:"CoinLobster public on-chain whale feed",coin:coin.toUpperCase(),count:rows.length,transfers:rows.sort((a,b)=>Date.parse(b.timestamp||0)-Date.parse(a.timestamp||0)).slice(0,30),fetchedAt,limitations:["Yalnızca sağlayıcının kapsadığı zincirler ve eşik üstü transferler görünür.","Borsaya transfer, otomatik olarak satış anlamına gelmez; transferin amacı ayrıca yorumlanmalıdır.","Sağlayıcı şeması doğrulanamayan kayıtlar gösterilmez."]};
}
module.exports={normalizeYahooChart,normalizeWhaleFeed};
