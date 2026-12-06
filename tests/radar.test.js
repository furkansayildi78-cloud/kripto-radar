const test=require("node:test");const assert=require("node:assert/strict");const {selectRadarMarkets}=require("../src/radar");
const rows=[
 {id:"BINANCE|spot|BTC",exchangeCode:"BINANCE",market_type:"spot",quote_asset:"USDT"},
 {id:"BINANCE_TR|spot|BTC",exchangeCode:"BINANCE_TR",market_type:"spot",quote_asset:"TRY"},
 {id:"BYBIT|futures|BTC",exchangeCode:"BYBIT",market_type:"futures",quote_asset:"USDT"},
 {id:"GATEIO|spot|ETH",exchangeCode:"GATEIO",market_type:"spot",quote_asset:"USDT"}
];
test("radar applies exchange filter before any coin deduplication",()=>assert.deepEqual(selectRadarMarkets(rows,{exchange:"BINANCE_TR",kind:"Tümü",quote:"Tümü"}).map(x=>x.id),["BINANCE_TR|spot|BTC"]));
test("radar supports futures when futures is selected",()=>assert.deepEqual(selectRadarMarkets(rows,{exchange:"Tümü",kind:"futures",quote:"USDT"}).map(x=>x.id),["BYBIT|futures|BTC"]));
test("radar applies quote filter without merging venues",()=>assert.deepEqual(selectRadarMarkets(rows,{exchange:"Tümü",kind:"spot",quote:"TRY"}).map(x=>x.id),["BINANCE_TR|spot|BTC"]));
test("radar retains same pair listed on separate venues as separate markets",()=>assert.equal(selectRadarMarkets(rows,{exchange:"Tümü",kind:"spot",quote:"Tümü"}).length,3));
