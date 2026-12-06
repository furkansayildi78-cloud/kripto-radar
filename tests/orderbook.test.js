const test=require("node:test");const assert=require("node:assert/strict");const {calculateOrderBook}=require("../src/orderbook");
test("order book computes quote depth, spread and bid imbalance",()=>{const x=calculateOrderBook([["99",10],["98",5]],[["101",5],["102",5]],Date.now());assert.equal(x.ready,true);assert.equal(x.bestBid,99);assert.equal(x.bestAsk,101);assert.equal(x.spread,2);assert.equal(x.bidDepth,1480);assert.equal(x.askDepth,1015);assert.ok(x.bidShare>50);assert.equal(x.source,"Resmî borsa spot emir defteri · ilk 20 kademe");});
test("empty order book returns no metrics",()=>assert.equal(calculateOrderBook([],[]).ready,false));
test("crossed book is rejected",()=>{const x=calculateOrderBook([["102",1]],[["101",2]]);assert.equal(x.ready,false);assert.match(x.reason,/tutarsız/);});
test("zero or invalid levels are discarded",()=>{const x=calculateOrderBook([["99",0],["98",2]],[["101",2]]);assert.equal(x.ready,true);assert.equal(x.bidLevels,1);});

test("future exchange timestamps are rejected instead of reported as zero-age",()=>{const x=calculateOrderBook([["99",10]],[["101",10]],Date.now()+60000);assert.equal(x.ready,false);assert.match(x.reason,/zaman damgası/);});
test("stale order-book timestamps retain their real age",()=>{const at=Date.now()-45000;const x=calculateOrderBook([["99",10]],[["101",10]],at);assert.equal(x.ready,true);assert.ok(x.ageSeconds>=44&&x.ageSeconds<=46);});
