const test=require("node:test");const assert=require("node:assert/strict");
const {evaluateTradeConfirmation}=require("../src/signalValidation");
const now=Date.now();
const signal={ready:true,action:"ALIM ADAYI · TEST BEKLENİYOR",risk:"ORTA",indicators:{volumeRatio:1.8}};
const book={ready:true,ageSeconds:2,spreadPct:.08,bidShare:58};
const market={priceData:{price:100,fetchedAt:new Date(now).toISOString()}};
test("strong buy candidate is confirmed only with fresh price, tight spread, fresh bid-heavy book and volume",()=>assert.equal(evaluateTradeConfirmation(signal,book,market,now).confirmed,true));
test("stale ticker blocks trade confirmation",()=>assert.equal(evaluateTradeConfirmation(signal,book,{priceData:{price:100,fetchedAt:new Date(now-120000).toISOString()}},now).confirmed,false));
test("missing order book blocks trade confirmation",()=>assert.equal(evaluateTradeConfirmation(signal,null,market,now).confirmed,false));
test("wide spread blocks trade confirmation",()=>assert.equal(evaluateTradeConfirmation(signal,{...book,spreadPct:.8},market,now).confirmed,false));
test("weak volume and sell-heavy book block buy confirmation",()=>assert.equal(evaluateTradeConfirmation({...signal,indicators:{volumeRatio:.8}},{...book,bidShare:45},market,now).confirmed,false));
test("very high volatility blocks trade confirmation",()=>assert.equal(evaluateTradeConfirmation({...signal,risk:"ÇOK YÜKSEK"},book,market,now).confirmed,false));
test("sell candidate needs seller-side book confirmation",()=>{const s={...signal,action:"SATIŞ / RİSK AZALT",indicators:{volumeRatio:1.2}};assert.equal(evaluateTradeConfirmation(s,{...book,bidShare:42},market,now).confirmed,true);assert.equal(evaluateTradeConfirmation(s,book,market,now).confirmed,false);});
test("non-candidate technical states never confirm",()=>assert.equal(evaluateTradeConfirmation({...signal,action:"YÜKSELİŞİ İZLE"},book,market,now).confirmed,false));

test("extreme positive funding blocks a buy confirmation",()=>assert.equal(evaluateTradeConfirmation(signal,book,market,now,{ready:true,fetchedAt:new Date(now).toISOString(),fundingRatePct:.1,openInterestChange5mPct:2}).confirmed,false));
test("extreme negative funding blocks a sell confirmation",()=>{const s={...signal,action:"SATIŞ / RİSK AZALT"};assert.equal(evaluateTradeConfirmation(s,{...book,bidShare:40},market,now,{ready:true,fetchedAt:new Date(now).toISOString(),fundingRatePct:-.1,openInterestChange5mPct:2}).confirmed,false);});
test("rapid open-interest expansion blocks both sides",()=>assert.equal(evaluateTradeConfirmation(signal,book,market,now,{ready:true,fetchedAt:new Date(now).toISOString(),fundingRatePct:0,openInterestChange5mPct:22}).confirmed,false));

test("stale derivatives data blocks confirmation",()=>assert.equal(evaluateTradeConfirmation(signal,book,market,now,{ready:true,fetchedAt:new Date(now-180000).toISOString(),fundingRatePct:0,openInterestChange5mPct:0}).confirmed,false));

test("strong multi-exchange sell-side CVD blocks a buy confirmation",()=>{const market={priceData:{price:100,fetchedAt:new Date().toISOString()}};const book={ready:true,ageSeconds:1,spreadPct:.1,bidShare:60};const signal={ready:true,action:"ALIM ADAYI · TEST BEKLENİYOR",risk:"NORMAL",indicators:{volumeRatio:2}};const result=evaluateTradeConfirmation(signal,book,market,Date.now(),null,{ready:true,cvdPct:-25,usableVenueCount:3});assert.equal(result.confirmed,false);assert.ok(result.reasons.some(x=>x.includes("CVD güçlü agresif satış")));});
test("strong multi-exchange buy-side CVD blocks a sell confirmation",()=>{const market={priceData:{price:100,fetchedAt:new Date().toISOString()}};const book={ready:true,ageSeconds:1,spreadPct:.1,bidShare:40};const signal={ready:true,action:"SATIŞ / RİSK AZALT",risk:"NORMAL",indicators:{volumeRatio:2}};const result=evaluateTradeConfirmation(signal,book,market,Date.now(),null,{ready:true,cvdPct:25,usableVenueCount:3});assert.equal(result.confirmed,false);assert.ok(result.reasons.some(x=>x.includes("CVD güçlü agresif alış")));});
