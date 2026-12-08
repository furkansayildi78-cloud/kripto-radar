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
 }).filter(x=>x.usdValue!==null&&x.usdValue>=250000&&(!coin||!x.coin||x.coin===coin.toUpperCase())&&x.txHash);
 return{ready:true,source:"CoinLobster public on-chain whale feed",coin:coin.toUpperCase(),count:rows.length,transfers:rows.sort((a,b)=>Date.parse(b.timestamp||0)-Date.parse(a.timestamp||0)).slice(0,30),fetchedAt,limitations:["Yalnızca sağlayıcının kapsadığı zincirler ve eşik üstü transferler görünür.","Borsaya transfer, otomatik olarak satış anlamına gelmez; transferin amacı ayrıca yorumlanmalıdır.","Sağlayıcı şeması doğrulanamayan kayıtlar gösterilmez."]};
}

function normalizeExchangeWhales(payload,coin,fetchedAt=new Date().toISOString()){
 const source=Array.isArray(payload)?payload:(Array.isArray(payload?.data)?payload.data:(payload?.data?.trades||payload?.trades||payload?.whales||payload?.results||[]));
 const rows=source.map(x=>{const symbol=String(x.symbol??x.coin??x.asset??"").toUpperCase();const usd=n(x.usd_value??x.value_usd??x.amount_usd??x.usdValue??x.notional_usd??x.value??x.amountUsd);const side=String(x.side??x.direction??x.type??"unknown").toLowerCase();const time=x.timestamp??x.time??x.created_at??x.date??null;let timestamp=null;try{if(time!=null){const d=new Date(typeof time==="number"?(time<1e12?time*1000:time):time);if(Number.isFinite(d.getTime()))timestamp=d.toISOString();}}catch{}return{coin:symbol,usdValue:usd,side,exchange:String(x.exchange??x.venue??x.market??"unknown"),timestamp,price:n(x.price),wallet:String(x.wallet??x.account??"")||null};}).filter(x=>x.usdValue!==null&&x.usdValue>0&&(!coin||!x.coin||x.coin===coin.toUpperCase()));
 return{ready:true,source:"CoinLobster free exchange whale feed",coin:coin.toUpperCase(),count:rows.length,trades:rows.sort((a,b)=>Date.parse(b.timestamp||0)-Date.parse(a.timestamp||0)).slice(0,30),fetchedAt,limitations:["Ücretsiz genel akış gecikmeli olabilir ve alanlar sağlayıcı kapsamına bağlıdır.","Büyük işlem tek başına yönlü yatırımcı niyeti veya gelecekteki fiyat yönü değildir."]};
}
function normalizeLiquidations(payload,fetchedAt=new Date().toISOString()){
 const root=payload?.data??payload?.result??payload??{},summary=root.summary??root.totals??root,rows=root.liquidations??root.events??root.items??root.trades??[];
 const longs=n(summary.long_usd??summary.longs_usd??summary.longLiquidationsUsd??summary.long_value),shorts=n(summary.short_usd??summary.shorts_usd??summary.shortLiquidationsUsd??summary.short_value);
 return{ready:longs!==null||shorts!==null||Array.isArray(rows),longUsd:longs,shortUsd:shorts,totalUsd:longs!==null&&shorts!==null?longs+shorts:n(summary.total_usd??summary.totalUsd),events:Array.isArray(rows)?rows.slice(0,30).map(x=>({coin:String(x.coin??x.symbol??x.asset??"").toUpperCase(),side:String(x.side??x.position_side??x.direction??"unknown").toLowerCase(),usdValue:n(x.usd_value??x.value_usd??x.amount_usd??x.notional_usd??x.value),exchange:String(x.exchange??x.venue??"unknown"),timestamp:x.timestamp??x.time??null})).filter(x=>x.usdValue!==null):[],fetchedAt,source:"CoinLobster public futures liquidations",limitations:["Bu veri zorunlu kapatılan vadeli pozisyonları kapsar; gönüllü satış değildir.","Aave gibi kredi protokolü tasfiyeleri vadeli işlem tasfiyeleriyle toplanmaz."]};
}

function normalizeWhaleRadar(payload,fetchedAt=new Date().toISOString()){
 const root=payload?.data??payload;const source=Array.isArray(root)?root:(root?.coins||root?.radar||root?.results||root?.signals||root?.items||root?.whales||[]);
 if(!Array.isArray(source))return{ready:false,count:0,coins:[],reason:"CoinLobster whale-radar yanıtı beklenen liste biçiminde değil.",fetchedAt};
 const coins=source.map(x=>{
  const coin=String(x.symbol??x.coin??x.asset??x.token??x.ticker??"").toUpperCase();
  const buyUsd=n(x.buy_usd??x.buys_usd??x.buyUsd??x.buy_volume_usd??x.buyVolumeUsd??x.buy_flow_usd);
  const sellUsd=n(x.sell_usd??x.sells_usd??x.sellUsd??x.sell_volume_usd??x.sellVolumeUsd??x.sell_flow_usd);
  const netUsd=n(x.net_usd??x.net_flow_usd??x.netUsd??x.netFlowUsd??(buyUsd!==null&&sellUsd!==null?buyUsd-sellUsd:null));
  const multiple=n(x.multiple??x.flow_multiple??x.volume_multiple??x.unusual_multiple??x.ratio);
  const rawDirection=String(x.direction??x.bias??x.side??"").toLowerCase();
  const direction=/buy|bull|accumulat|long/i.test(rawDirection)?"buy":/sell|bear|distribut|short/i.test(rawDirection)?"sell":rawDirection|| (netUsd===null?"unknown":netUsd>0?"buy":netUsd<0?"sell":"neutral");
  const window=String(x.window??x.period??x.timeframe??"4h");
  const timestamp=x.timestamp??x.updated_at??x.updatedAt??x.time??null;
  return{coin,buyUsd,sellUsd,netUsd,multiple,direction,window,timestamp,source:String(x.source??"CoinLobster whale radar")};
 }).filter(x=>x.coin);
 return{ready:true,count:coins.length,coins:coins.sort((a,b)=>Math.abs(b.netUsd??0)-Math.abs(a.netUsd??0)),fetchedAt,source:"CoinLobster public whale-radar",limitations:["Ücretsiz akış gecikmeli olabilir; bazı coinlerde dolar tutarı gizlenebilir.","Balina akışı tek başına alım/satım sinyali değildir."]};
}

module.exports={normalizeYahooChart,normalizeWhaleFeed,normalizeExchangeWhales,normalizeWhaleRadar,normalizeLiquidations};
