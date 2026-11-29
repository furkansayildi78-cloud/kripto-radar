const test=require("node:test");const assert=require("node:assert/strict");
const {makeTradePlan,summarizePortfolio,crossedAlert}=require("../src/trading");
test("long plan calculates stop and two targets",()=>{const p=makeTradePlan({entry:100,side:"LONG",riskPercent:2,reward1:2,reward2:3,capital:10000});assert.equal(p.valid,true);assert.equal(p.stop,98);assert.equal(p.target1,104);assert.equal(p.target2,106);assert.equal(p.riskAmount,200);});
test("short plan reverses stop and targets",()=>{const p=makeTradePlan({entry:100,side:"SHORT",riskPercent:2,reward1:2,reward2:3,capital:10000});assert.equal(p.stop,102);assert.equal(p.target1,96);assert.equal(p.target2,94);});
test("invalid entry is rejected",()=>assert.equal(makeTradePlan({entry:0}).valid,false));
test("portfolio computes weighted average and unrealized pnl",()=>{const p=summarizePortfolio([{symbol:"BTC/USDT",type:"BUY",quantity:2,price:100,fee:0},{symbol:"BTC/USDT",type:"BUY",quantity:1,price:130,fee:0}],[{symbol:"BTC/USDT",priceData:{price:120}}]);assert.equal(p.items[0].averageCost,110);assert.equal(p.unrealized,30);});
test("sell realizes profit and reduces quantity",()=>{const p=summarizePortfolio([{symbol:"BTC/USDT",type:"BUY",quantity:2,price:100,fee:0},{symbol:"BTC/USDT",type:"SELL",quantity:1,price:120,fee:0}]);assert.equal(p.realized,20);assert.equal(p.items[0].quantity,1);});
test("alerts trigger only after target crossing",()=>{assert.equal(crossedAlert({direction:"ABOVE",target:10},11),true);assert.equal(crossedAlert({direction:"BELOW",target:10},11),false);});

test("portfolio chooses a live market quote when duplicate exchange row has no price",()=>{const p=summarizePortfolio([{symbol:"BTC/USDT",type:"BUY",quantity:1,price:100,fee:0}],[{symbol:"BTC/USDT",priceData:null},{symbol:"BTC/USDT",priceData:{price:120,volume_24h:10}}]);assert.equal(p.items[0].currentPrice,120);assert.equal(p.unrealized,20);});
