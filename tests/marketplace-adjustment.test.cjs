const test=require('node:test'),assert=require('node:assert/strict');
const {settlement}=require('../server/marketplace-settlement.cjs');
const R=require('../server/reporting-core.cjs'),report=require('../server/transaction-report.cjs');
const src=require('node:fs').readFileSync(__dirname+'/../src/components/MarketplaceIncomeImport.vue','utf8');
const parse=new Function(src.slice(src.indexOf('function releaseDay'),src.indexOf('let timer,revision'))+';return parsePayoutText')();
const date='2024-12-27',id='261219B2YAWV5P';
const sheet=[134267,143777,139814,'-19400'].flatMap((n,i)=>['Order','Sku'].map(k=>[k,i===3?id:'TEST'+i,n,date].join('\t'))).join('\n');
const {orders,total,skipped}=parse(sheet,'shopee','auto','','');
function fixture(){
 const rows=orders.map(o=>({userId:'u',channelId:'c',marketplaceOrderId:o.orderId,tanggalPesanan:'2024-12-23',statusPencairan:'Belum Cair',items:[{qty:1,hpp:50000}]}));
 const ledger=new Map();
 const tx={get:r=>r.get(),set:(r,v)=>ledger.set(r.id,v),update:(r,v)=>Object.assign(rows[r.id],v)};
 const db={runTransaction:f=>f(tx),collection:name=>({
  where(){return this},get:()=>({docs:rows.map((r,i)=>({id:String(i),data:()=>r}))}),
  doc:id=>({id,get:()=>({exists:ledger.has(id),data:()=>({marketplaces:[{id:'c',platform:'shopee',name:'Shopee'}]})})})
 })};
 const run=(list,save=true)=>settlement({db,userId:'u',input:{channelId:'c',platform:'shopee',byOrder:true,confirmed:true,action:save?'settlement_confirm':'settlement_check',orders:list,officialTotal:list.reduce((s,o)=>s+o.net,0)}});
 return {rows,ledger,run};
}
test('Order/Sku mixed payout, later return, duplicate import',async()=>{
 assert.equal(total,398458);assert.equal(skipped,4);
 const {rows,ledger,run}=fixture();
 assert.equal((await run(orders)).total,total);
 assert.equal(rows[3].statusPencairan,'Belum Cair');assert.equal(rows[3].tanggalPencairan,undefined);
 Object.assign(rows[3],{returnCompleted:true,statusPencairan:'Retur/Pengembalian'});
 assert.equal((await run(orders,false)).skipped.length,4);
 await assert.rejects(run(orders));assert.equal(ledger.size,2);
 const f=[...ledger.values()];
 assert.equal(R.reportFinancePeriod(rows,f,date,date).operatingCosts,19400);
 assert.equal(report.analyze(report.index(rows,[]),f,2024,'c',date).reconciliation.deductions,19400);
});
test('return first, deduction only, cross-year, conflicting duplicate',async()=>{
 const {rows,run,ledger}=fixture();
 Object.assign(rows[3],{returnCompleted:true,statusPencairan:'Retur/Pengembalian'});
 const o={...orders[3],releaseDate:'2025-01-01'};
 assert.equal((await run([o])).total,-19400);
 assert.equal(rows[3].returnCompleted,true);assert.equal(ledger.size,1);
 assert.equal((await run([{...o,net:-500}],false)).issues.length,1);
});
test('zero does not post a sale or expense',async()=>{
 const {run,ledger}=fixture();await run([{...orders[3],net:0}]);assert.equal(ledger.size,0);
});