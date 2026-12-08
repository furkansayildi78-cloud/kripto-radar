import {createRequire} from "node:module";
const require=createRequire(import.meta.url);
const {loadAggregatedOrderBook,loadAggregatedCvd}=require("../src/marketApi.js");
const market={id:"CI:BTC/USDT",base_asset:"BTC",quote_asset:"USDT",market_type:"spot",exchangeCode:"BINANCE"};
const [book,cvd]=await Promise.all([loadAggregatedOrderBook(market),loadAggregatedCvd(market,5)]);
const report={orderBook:{ready:book.ready,slippageReady:book.slippageReady,usableVenueCount:book.usableVenueCount,bestBid:book.bestBid,bestAsk:book.bestAsk,referenceMid:book.referenceMid,crossedAcrossVenues:book.crossedAcrossVenues,crossVenueGapPct:book.crossVenueGapPct,venues:book.venues.map(v=>({exchange:v.exchange,ready:v.ready,reason:v.reason||null,ageSeconds:v.ageSeconds,spreadPct:v.spreadPct}))},cvd:{ready:cvd.ready,quote:cvd.quote,usableVenueCount:cvd.usableVenueCount,tradeCount:cvd.tradeCount,buyNotional:cvd.buyNotional,sellNotional:cvd.sellNotional,venues:cvd.venues.map(v=>({exchange:v.exchange,ready:v.ready,reason:v.reason||null,tradeCount:v.tradeCount,newestTradeAgeSeconds:v.newestTradeAgeSeconds}))}};
console.log(JSON.stringify(report,null,2));
const errors=[];
if(!book.slippageReady||book.usableVenueCount<2)errors.push("BTC/USDT için en az iki güncel emir defteri alınamadı.");
if(!(book.bestBid>0&&book.bestAsk>0&&book.referenceMid>0))errors.push("Birleşik emir defteri ortak referans fiyatları geçersiz.");
if(!cvd.ready||cvd.usableVenueCount<2)errors.push("BTC/USDT için en az iki bağımsız borsadan güncel CVD işlemi alınamadı.");
if(cvd.quote!=="USDT")errors.push("CVD kotasyon birimi USDT değil.");
if(errors.length){console.error(errors.join("\n"));process.exit(1);}
console.log("LIVE MULTI-EXCHANGE ORDERBOOK + CVD: PASS");
