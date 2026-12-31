const test=require('node:test');
const assert=require('node:assert/strict');
const {planStockAdjustment,inventoryRegistration}=require('../server/inventory-registration.cjs');
const {confirmDispatchBatch}=require('../server/marketplace-dispatch.cjs');
const reason='Penyesuaian Inventaris';
const now=new Date('2026-12-29T12:00Z');
const row={id:'p',qty:0,expectedStock:5,expectedHpp:80000};
function fixture(stock){
 const docs=new Map(Object.entries({
  'products/p':{userId:'u',hpp:80000,model_id:'a',...stock},
  'settings/u':{marketplaces:[{id:'1',name:'Shopee'}]},
  'users/u':{subscriptionStatus:'active',subscriptionEndDate:'2027-01-01'},
  'stock_allocations/p':{userId:'u',1:5},
  'product_prices/p-1':{userId:'u',product_id:'p',marketplace_id:'1',price:220000}
 }));
 const collection=name=>({name,where(){return this},doc:id=>({id,path:name+'/'+id,collection:k=>collection(name+'/'+id+'/'+k)})});
 const snapshot=ref=>({ref,id:ref.id,exists:docs.has(ref.path),data:()=>docs.get(ref.path)});
 const db={collection,runTransaction:fn=>fn({
  get:async ref=>ref.path?snapshot(ref):{docs:ref.name==='products'?[snapshot(collection('products').doc('p'))]:[]},
  update:(ref,v)=>docs.set(ref.path,{...docs.get(ref.path),...v}),
  set:(ref,v,o)=>docs.set(ref.path,{...(o?.merge?docs.get(ref.path):{}),...v})
 })};
 return {db,docs};
}
test('Samakan stok gudang ke nol, termasuk alokasi, tanpa pengeluaran',async()=>{
 const {db,docs}=fixture({stokFisik:5});
 const input={action:'adjust',operationId:'opname-12345',type:'opname',reason,rows:[row]};
 const result=await inventoryRegistration({db,userId:'u',input,now});
 assert.equal(result.adjusted[0].delta,-5);
 assert.equal(result.loss,0);
 assert.equal(docs.get('products/p').physical_stock,0);
 assert.equal(docs.get('products/p').stokFisik,0);
 assert.equal(docs.get('stock_allocations/p')[1],0);
 assert.deepEqual(await inventoryRegistration({db,userId:'u',input,now}),result);
});
test('Nol berbeda dari kosong, stok berubah, dan penambahan biasa',()=>{
 const plan=(qty,type='opname',before=5)=>planStockAdjustment([{id:'p',physical_stock:before,hpp:80000}],[{...row,qty}],type,reason);
 for(const v of ['',undefined,null,-1,1.5])assert.throws(()=>plan(v));
 assert.throws(()=>plan(0,'penambahan'));
 assert.throws(()=>plan(0,'opname',4));
 assert.equal(plan(2)[0].after,2);
 assert.equal(plan(2,'pengurangan')[0].loss,160000);
 assert.equal(planStockAdjustment([{id:'p',physical_stock:-3,hpp:80000}],[{...row,expectedStock:-3}],'opname',reason)[0].after,0);
});
for(const [label,stock,expected] of [['kosong',{},-3],['nol',{physical_stock:0},-3],['kurang',{physical_stock:1},-2],['minus',{stokFisik:-2},-5]]){
 test('Impor 3 pcs dari stok '+label+' dan konfirmasi ulang',async()=>{
  const {db,docs}=fixture(stock);
  const input={channelId:'1',platform:'shopee',shipDate:'2026-12-28',orders:[{orderId:'ABC123',orderCreatedAt:'2026-12-27',simple:true,items:[{productId:'p',qty:3,unitPrice:220000,lineRevenue:660000}]}]};
  const send=()=>confirmDispatchBatch({db,userId:'u',input,now});
  assert.equal((await send()).stockAfter.p,expected);
  assert.equal((await send()).transactions.length,0);
  assert.equal(docs.get('products/p').physical_stock,expected);
 });
}
