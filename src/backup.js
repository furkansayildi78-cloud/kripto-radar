const MAX_RECORDS=5000;
function buildBackup({favorites=[],trades=[],alerts=[],exportedAt=new Date().toISOString()}={}){
 return{app:"Kripto Radar",schemaVersion:1,exportedAt,favorites:[...favorites],trades:[...trades],alerts:[...alerts]};
}
function parseBackup(input){
 let value;
 if(typeof input==="string"&&input.length>2000000)return{valid:false,reason:"Yedek metni 2 MB sınırını aşıyor."};
 try{value=typeof input==="string"?JSON.parse(input):input;}catch{return{valid:false,reason:"Yedek metni geçerli JSON değil."};}
 if(!value||typeof value!=="object"||value.app!=="Kripto Radar"||value.schemaVersion!==1)return{valid:false,reason:"Bu dosya desteklenen Kripto Radar yedeği değil."};
 for(const key of ["favorites","trades","alerts"]){if(!Array.isArray(value[key]))return{valid:false,reason:"Yedek içinde "+key+" listesi eksik veya geçersiz."};if(value[key].length>MAX_RECORDS)return{valid:false,reason:key+" listesi izin verilen kayıt sınırını aşıyor."};}
 const favorites=[...new Set(value.favorites.filter(x=>typeof x==="string"&&x.trim().length>0&&x.length<=64).map(x=>x.trim().toUpperCase()))];
 const trades=value.trades.filter(x=>x&&typeof x==="object"&&/^[A-Z0-9]+\/[A-Z0-9]+(?::[A-Z0-9]+)?$/i.test(String(x.symbol||""))&&["BUY","SELL"].includes(x.type)&&Number.isFinite(Number(x.quantity))&&Number(x.quantity)>0&&Number.isFinite(Number(x.price))&&Number(x.price)>0&&Number.isFinite(Number(x.fee??0))&&Number(x.fee??0)>=0).map(x=>({...x,symbol:String(x.symbol).toUpperCase(),quantity:Number(x.quantity),price:Number(x.price),fee:Number(x.fee??0)}));
 const alerts=value.alerts.filter(x=>x&&typeof x==="object"&&String(x.id||"").length>0&&/^[A-Z0-9]+\/[A-Z0-9]+$/i.test(String(x.symbol||""))&&String(x.marketId||"").length>0&&String(x.exchange||"").length>0&&["ABOVE","BELOW"].includes(x.direction)&&Number.isFinite(Number(x.target))&&Number(x.target)>0&&typeof x.active==="boolean").map(x=>({...x,target:Number(x.target),lastPrice:Number(x.lastPrice)||0,repeat:!!x.repeat}));
 return{valid:true,backup:{app:"Kripto Radar",schemaVersion:1,exportedAt:String(value.exportedAt||""),favorites,trades,alerts},counts:{favorites:favorites.length,trades:trades.length,alerts:alerts.length},dropped:{favorites:value.favorites.length-favorites.length,trades:value.trades.length-trades.length,alerts:value.alerts.length-alerts.length}};
}
module.exports={buildBackup,parseBackup};
