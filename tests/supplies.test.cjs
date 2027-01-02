const test=require('node:test'),assert=require('node:assert/strict');
const {recordOrderReturn}=require('../server/order-return.cjs');
const {confirmDispatchBatch}=require('../server/marketplace-dispatch.cjs');
const {combinationOperation}=require('../server/combination-production.cjs');
const {supplies}=require('../server/supplies.cjs');
const {plan,balance,cost}=require('../server/supply-plan.cjs');
const day='2027-01-01',userId='u',root='combination_production/u';
function setup(){
 const book={config:1,revision:1,extra:{},history:[],rows:['sew','zip','pack','manual'].map((kind,i)=>({id:kind,name:kind,price:[3000,1500,500,200][i],rate:1,stock:1000,kind,models:i===0?['REISHA']:[]}))};
 const rows={'supply_books/u':book,'users/u':{subscriptionStatus:'active',subscriptionEndDate:'2099-01-01'},'settings/u':{marketplaces:[{name:'Shopee A',id:'c'}],modelProduk:[{id:'m',namaModel:'REISHA'}]},
  'products/p':{userId,sku:'sku',model_id:'m',color:'Red',variant:'S',hpp:90000,physical_stock:10},
  [root]:{},[root+'/batches/b']:{userId,model:'REISHA',sku:'sku',modelId:'m',productId:'p',color:'Red',size:'S',status:'reserved',qty:101,materialCost:100000}};
 const ref=path=>({path,id:path.split('/').pop(),collection:s=>collection(path+'/'+s),get:async()=>({ref:ref(path),exists:!!rows[path],data:()=>structuredClone(rows[path]),id:ref(path).id})});
 const collection=(name,filters=[])=>({doc:id=>ref(name+'/'+id),where:(k,op,v)=>collection(name,[...filters,r=>op==='in'?v.includes(r[k]):r[k]===v]),get:async()=>({docs:await Promise.all(Object.keys(rows).filter(k=>k.startsWith(name+'/')&&filters.every(f=>f(rows[k]))).map(k=>ref(k).get()))})});
 const db={collection,runTransaction:async fn=>{
  const writes=[];
  const out=await fn({get:r=>{assert.equal(writes.length,0);return r.get();},set:(r,v)=>writes.push(()=>rows[r.path]=v),update:(r,v)=>writes.push(()=>Object.assign(rows[r.path],v))});
  writes.forEach(w=>w());return out;
 }};
 const run=(fn,input)=>fn({db,userId,input});
 const send=()=>run(confirmDispatchBatch,{platform:'shopee',channelId:'c',shipDate:day,orders:[{orderId:'ORD',items:[{productId:'p',qty:5,unitPrice:140000}]}]});
 const stocks=()=>rows['supply_books/u'].rows.map(r=>r.stock);
 return {rows,run,send,stocks};
}
test('QC menambah 100 baju, aksesori dan zipper dipakai sekali, bukan saat retry',async()=>{
 const {run,rows,stocks}=setup();
 const op={action:'finish',operationId:'test',batchId:'b',good:100,labor:12000,accessories:500};
 await run(combinationOperation,op);await run(combinationOperation,op);
 assert.deepEqual(stocks(),[900,900,1000,1000]);
 assert.equal(rows['products/p'].physical_stock,110);
 assert.equal(rows['products/p'].hpp,90000);
 assert.equal(balance(rows['supply_books/u'].rows.slice(0,1)),2700000);
});
test('Pengiriman 5 pcs satu paket, retur sebagian, sisanya dan pengulangan',async()=>{
 const {run,send,stocks,rows}=setup();
 const transactionId=(await send()).transactions[0].id;
 await send();
 assert.deepEqual(stocks(),[1000,1000,999,1000]);
 const req={action:'record_return',transactionId,returnDate:day,returnRevision:0,returnLines:[{sku:'sku',qty:2}],supplyConfig:1,replacements:[{id:'zip',qty:1},{id:'pack',qty:1}]};
 const a=await run(recordOrderReturn,req);
 assert.equal(a.returnRecord.packaging.total,2000);
 assert.equal((await run(recordOrderReturn,req)).alreadyReturned,true);
 assert.deepEqual(stocks(),[1000,999,998,1000]);
 assert.equal(rows['products/p'].physical_stock,7);
 await run(supplies,{mode:'catalog',revision:3,row:{...rows['supply_books/u'].rows[1],price:1600}});
 await assert.rejects(run(recordOrderReturn,{...req,returnRevision:1}),/berubah/);
 const b=await run(recordOrderReturn,{...req,returnRevision:1,supplyConfig:2,returnLines:[{sku:'sku',qty:3}],replacements:[{id:'zip',qty:3},{id:'pack',qty:0}]});
 assert.equal(b.returnRecord.packaging.total,4800);assert.equal(rows['returns/'+a.returnRecord.id].packaging.total,2000);
 assert.deepEqual(stocks(),[1000,996,998,1000]);assert.equal(rows['products/p'].physical_stock,10);
});
test('Batal sebelum kirim memulihkan plastik satu kali',async()=>{
 const {run,send,stocks}=setup();
 const transactionId=(await send()).transactions[0].id;
 const req={action:'cancel_before_shipping',transactionId,confirmUnshipped:true,orderId:'ORD',channelId:'c'};
 await run(recordOrderReturn,req);await run(recordOrderReturn,req);
 assert.deepEqual(stocks(),[1000,1000,1000,1000]);
});
test('Retur massal memakai harga server dan tidak mendebit kas',async()=>{
 const {run,send,stocks,rows}=setup();
 const transactionId=(await send()).transactions[0].id;
 const req={action:'return_bulk_save',transactionId,returnDate:day,bulkGuard:{orderId:'ORD',channelId:'c'}};
 const r=await run(recordOrderReturn,req);await run(recordOrderReturn,req);
 assert.equal(r.returnRecord.packaging.total,8000);
 assert.deepEqual(stocks(),[1000,995,998,1000]);assert.ok(!Object.keys(rows).some(k=>k.startsWith('keuangan/')));
});
test('Opname nol dan konflik revisi',async()=>{
 const {run,stocks}=setup();
 const input={mode:'move',row:{id:'zip',type:'count',qty:0},revision:1};
 await run(supplies,input);await assert.rejects(run(supplies,input),/berubah/);assert.equal(stocks()[1],0);
});
test('Aturan model, dua paket dan beberapa barang',()=>{
 const list=setup().rows['supply_books/u'].rows;
 const items=[{nama:'Reisha',qty:2},{nama:'Syira',qty:4}];
 assert.equal(cost(plan(list,'qc',items)),15000);
 assert.equal(cost(plan(list,'ship',items,2)),1000);
});
