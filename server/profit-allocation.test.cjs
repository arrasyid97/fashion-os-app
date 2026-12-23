const assert=require('node:assert/strict');
const {assess}=require('./profit-checks.cjs');
const date='2026-12-10',start='2026-12-01',end='2026-12-15';
const info={platform:'shopee',channelId:'A',model:'REISHA',date};
const ads=[{...info,spend:30001},{...info,model:'SALFA',spend:5000}];
const fee={jenis:'pengeluaran',kategori:'Iklan Shopee',tanggal:date};
const finance=ads.map(a=>({...fee,...a,source:'ads_daily_expense',adsDate:date,jumlah:a.spend}));
finance.push({...fee,id:'top',jumlah:200000},{...fee,id:'admin',jumlah:1000});
const order={...info,tanggalPesanan:date,items:[{nama:'REISHA',qty:1,hpp:100000}]};
const transactions=['1','2','3'].map(id=>({...order,id,marketplaceOrderId:id}));
const settled={statusPencairan:'Sudah Cair',tanggalPencairan:end,totalDanaDilepasRincian:150000};
Object.assign(transactions[0],settled);
Object.assign(transactions[2],{status:'retur',tanggalRetur:end});
const options={cash:200000,reserve:1000,actual:35001,topups:['top'],openingLoss:1000};
const data={transactions,finance,ads,partners:[{id:'p',profitShare:40}],records:[],start,end,today:'2027-01-01',settings:{},allocationOptions:options};
const result=assess(data);
assert.ok(result.ok,JSON.stringify(result.checks.filter(x=>!x.ok)));
assert.equal(result.allocation.basis,21999);
assert.equal(result.allocation.snapshot.stats.pending,10000);
assert.equal(result.allocation.snapshot.stats.difference,0);
assert.equal(result.beneficiaries[0].due,8799);
for(const change of [{cash:0},{actual:0},{reserve:-1},{topups:['bad']}]){
 assert.equal(assess({...data,allocationOptions:{...options,...change}}).ok,false);
}
assert.equal(assess({...data,ads:[]}).ok,false);
assert.equal(assess({...data,ads:[...ads,ads[0]]}).ok,false);
assert.equal(assess({...data,finance:finance.slice(1)}).ok,false);
assert.equal(assess({...data,allocationOptions:undefined}).calculation.netProfit,-186001);
const locked={recordType:'profit_share',investorId:'p',amountPaid:8799,profitSharePercentage:40,periodStart:start,periodEnd:end,profitBasis:21999,allocationV2:result.allocation.snapshot};
const next={...data,records:[locked],start:'2026-12-16',end:'2026-12-31',allocationOptions:{...options,topups:[],actual:0,reserve:0}};
Object.assign(transactions[1],{...settled,tanggalPencairan:next.end});
const later=assess(next);
assert.ok(later.ok,JSON.stringify(later.checks.filter(x=>!x.ok)));
assert.equal(later.allocation.basis,41000);
assert.equal(later.allocation.snapshot.stats.opening,10000);
assert.equal(later.allocation.snapshot.stats.paid,10000);
assert.equal(assess({...next,start:'2026-12-17'}).ok,false);
assert.equal(assess({...next,records:[{...locked,profitBasis:80000}]}).allocation.basis,0);
console.log('Allocation and validation tests passed');
async function testPayment(){
 const {validateProfit,recordProfit}=require('./profit-validation.cjs');
 const store={transactions,keuangan:finance,investors:data.partners,shopee_ads_daily:ads,investor_payments:[]};
 const query=name=>({name,where(){return this},doc(id){return {name,id,collection:query}}});
 const tx={get:async ref=>{
  if(!ref.id)return {docs:(store[ref.name]||[]).map((r,i)=>({id:r.id||String(i),data:()=>r}))};
  const r=ref.name==='users'?{subscriptionStatus:'active',subscriptionEndDate:new Date('2099-01-01')}:store[ref.name]?.find(r=>r.id===ref.id);
  return {exists:!!r,data:()=>r};
 },create:(ref,r)=>store[ref.name].push(r),set(){}};
 const db={collection:query,runTransaction:cb=>cb(tx)};
 const args={db,userId:'test',input:{start,end,allocation:options}};
 const clock=global.Date;
 global.Date=class extends clock{constructor(...a){super(...(a.length?a:['2026-12-23T04:00:00Z']))}};
 try{
  const v=await validateProfit(args);
  assert.ok(v.ok,JSON.stringify(v.checks.filter(c=>!c.ok)));
  Object.assign(args.input,{digest:v.digest,attested:true,amount:8799,beneficiary:'p',paymentDate:end,method:'transfer'});
  await assert.rejects(recordProfit({...args,input:{...args.input,allocation:{...options,reserve:0}}}),/Data berubah/);
  await assert.rejects(recordProfit({...args,input:{...args.input,amount:9000}}),/Nominal/);
  assert.equal((await recordProfit(args)).payment.profitBasis,21999);
  assert.equal((await recordProfit(args)).already,true);
  assert.equal(store.investor_payments.length,1);
  const again=await validateProfit(args);
  assert.ok(again.ok,JSON.stringify(again.checks.filter(c=>!c.ok)));
  assert.equal(again.beneficiaries[0].remaining,0);
  assert.ok(again.allocation.locked);
  console.log('Verified snapshot, payment caps, idempotency and lock');
 }finally{global.Date=clock;}
}
testPayment().catch(e=>{console.error(e);process.exitCode=1});