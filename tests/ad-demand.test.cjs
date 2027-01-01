const test=require('node:test');
const assert=require('node:assert/strict');
const ads=require('../server/ads-analytics.cjs');
const demand=require('../server/ad-demand.cjs');
const {confirmDispatchBatch}=require('../server/marketplace-dispatch.cjs');
const day=i=>'2026-12-'+String(i).padStart(2,'0');
const config={base:100000,cap:100000,roas:11,bepRoas:6.5,rapidBoost:'off',mode:'target',target:4000,lossLimit:100000,maxTest:175000};
function run(n,edit=()=>({})){
 const rows=Array.from({length:n},(_,i)=>({date:day(29-n+i),logged:true,condition:'Lancar',settings:config,
  qty:3,orderCount:3,omzet:660000,hpp:240000,final:false,cap:100000,spend:40000,...edit(n-i)}));
 return ads.analyze(rows,config,day(28),'shopee',day(29));
}
test('nonaktif 1 atau 7 hari tidak memicu aktivasi, 14 hari sebanding bisa',()=>{
 for(const n of [1,7,13])assert.doesNotMatch(run(n).action,/aktifkan/);
 assert.match(run(14).action,/Uji aktifkan akselerasi/);
 assert.doesNotMatch(run(14,i=>i===4?{logged:false}:{}).action,/aktifkan/);
 assert.doesNotMatch(run(14,()=>({settings:{...config,roas:9}})).action,/aktifkan/);
});
test('riwayat aktif lebih baik perlu 14 hari nonaktif, mode dan anggaran lain tetap',()=>{
 const trial=i=>i>14?{settings:{...config,rapidBoost:'on'},qty:5,orderCount:5,omzet:1150000,spend:70000}:{spend:70000,omzet:910000};
 assert.match(run(21,trial).action,/aktifkan kembali/);
 const first=run(14,i=>trial(i+7));
 assert.doesNotMatch(first.action,/Uji aktifkan/);
 assert.equal(first.evaluation.streak,7);
});
async function parse(source){
 const m=await import('../src/marketplace-dispatch.js');
 return m.parseDispatchSheet(m.pastedDispatchSheet(source,'shopee'),'shopee',day(28)).orders;
}
const header='No Pesanan\tSKU\tWarna\tUkuran\tQty';
test('impor lama, akun tersamar dan tanggal PO',async()=>{
 const line='ABC1\tSKU\tPink\tL\t1';
 assert.equal((await parse(header+'\n'+line))[0].buyer,undefined);
 const input=header+'\tUsername Pembeli\tTanggal Pesanan\n'+line+'\tana***\t2026-12-20';
 const [masked]=await parse(input);
 assert.equal(masked.buyer,undefined);
 assert.equal(masked.createdAt,day(20));
 const [known]=await parse(input.replace('ana***','Ana.71'));
 assert.equal(known.buyer,'user:ana.71');
});
const ctx={channel:{id:'1'},modelById:new Map([['a','Dress']]),models:['Dress']};
function evaluate(transactions,specialOrders=[]){
 const logRows=Array.from({length:14},(_,i)=>({date:day(i+15),model:'Dress',channelId:'1',settings:config,condition:'Lancar',spend:40000,specialOrders:i===5?specialOrders:[]}));
 return ads.calculateAds({ctx,model:'Dress',date:day(28),today:day(29),platform:'shopee',transactions,reportRows:[],logRows});
}
const regular=Array.from({length:14},(_,i)=>({channelId:'1',marketplaceOrderId:'regular'+i,tanggalTerkirim:day(i+15),
 items:[{modelId:'a',qty:3,omzetProduk:660000,hpp:80000}]}));
test('15 checkout satu akun dipisahkan saat analisis, tanpa mengubah total penjualan dan stok',async()=>{
 const source=header+'\tKode Pembeli\tTanggal Pesanan\n'+Array.from({length:15},(_,i)=>'P'+i+'\tD\tPink\tL\t1\tGRUP01\t2026-12-20').join('\n');
 const entries=await parse(source);
 const db={collection:name=>({doc:id=>({name,id}),where(){return this}}),
  runTransaction:fn=>fn({get:async ref=>{
   if(!ref.id)return {docs:[]};
   const payload={settings:{marketplaces:[{id:'1',name:'Shopee'}]},products:{userId:'u',model_id:'a',hpp:80000,physical_stock:100},product_prices:{userId:'u',product_id:'p',marketplace_id:'1',price:220000}}[ref.name];
   return {ref,id:ref.id,exists:!!payload,data:()=>payload};
  },set(){},update(){}})};
 const saved=await confirmDispatchBatch({db,userId:'u',now:new Date('2026-12-29T12:00Z'),input:{channelId:'1',platform:'shopee',shipDate:day(28),
  orders:entries.map(o=>({orderId:o.orderId,orderCreatedAt:o.createdAt,buyer:o.buyer,simple:true,items:[{productId:'p',qty:1,unitPrice:220000,lineRevenue:220000}]}))}});
 assert.equal(saved.stockAfter.p,85);
 assert.equal(saved.transactions.length,15);
 assert.doesNotMatch(JSON.stringify(saved.transactions),/grup01/i);
 const data=evaluate([...regular,...saved.transactions]),e=data.analysis.evaluation.demand;
 assert.equal(e.accounts,1);assert.equal(e.repeat,15);assert.equal(e.qty,15);
 assert.equal(e.regularRoas,660000/44800);
 assert.equal(data.analysis.previous.qty,36);
 assert.equal(data.analysis.action,'Tahan perubahan iklan');
 assert.equal(data.analysis.growth,null);
 assert.equal(data.analysis.roas,11);
});
test('PO dicocokkan sekali dan tidak menambah omzet atau pembeli fiktif',()=>{
 const ids=demand.specialOrders('ABC abc\nXYZ');
 assert.equal(ids.length,2);
 const wait=evaluate(regular,ids);
 assert.equal(wait.analysis.evaluation.demand.pending,2);
 assert.equal(wait.analysis.evaluation.demand.total,42);
 const data=evaluate([...regular,...ids.map(marketplaceOrderId=>({...regular[1],marketplaceOrderId}))],ids);
 const d=data.analysis.evaluation.demand;
 assert.equal(d.pending,0);assert.equal(d.marked,2);assert.equal(d.accounts,0);
 assert.equal(d.total,48);
 assert.equal(data.analysis.action,'Tahan perubahan iklan');
});
test('satu hari ramai tidak cukup untuk aktivasi, margin tetap diuji',()=>{
 const weak=run(14,i=>i===1?{omzet:4000000,orderCount:15,qty:15}:i<=7?{omzet:200000,orderCount:1,qty:1,hpp:80000}:{});
 assert.doesNotMatch(weak.action,/Uji aktifkan/);
 const margin=run(14,()=>({settings:{...config,target:10000}}));
 assert.equal(margin.action,'Pertahankan akselerasi nonaktif');
 assert.match(margin.targetGuide.follow,/Biarkan akselerasi mati/);
});
test('lonjakan tanpa kode tidak disimpulkan sebagai satu pembeli',()=>{
 const d=evaluate([...regular,...Array.from({length:15},(_,i)=>({...regular[10],marketplaceOrderId:'X'+i,items:[{modelId:'a',qty:1,omzetProduk:220000,hpp:80000}]}))]);
 assert.equal(d.analysis.evaluation.demand.accounts,0);
 assert.equal(d.analysis.evaluation.demand.spike,true);
 assert.equal(d.analysis.action,'Tahan perubahan iklan');
});
