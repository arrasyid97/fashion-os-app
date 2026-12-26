const test=require('node:test'),assert=require('node:assert/strict');
const {period,weekly}=require('../server/weekly-profit.cjs');
const {assess}=require('../server/profit-checks.cjs');
const d=n=>'2026-12-'+String(n).padStart(2,'0');
const shop={channelId:'A',platform:'shopee',model:'Sena'};
function order(id,date,release){
 return {...shop,id:String(id),marketplaceOrderId:String(id),tanggalPesanan:d(date),items:[{nama:'Sena',qty:1,hpp:60}],...(release?{tanggalPencairan:d(release),status:'Sudah Cair',totalDanaDilepasRincian:100}:{})};
}
const list=Array.from({length:225},(_,i)=>order(i,i<100?2:9,i<90?14:i<100?16:i<220?19:null));
const ads=[2,9].map(n=>({...shop,date:d(n),spend:1000}));
const finance=ads.map(a=>({...a,tanggal:a.date,adsDate:a.date,source:'ads_daily_expense',jumlah:a.spend,jenis:'pengeluaran',kategori:'Iklan'}));
const data={transactions:list,finance,ads,records:[],partners:[{id:'p',profitShare:50}],settings:{},start:d(1),end:d(7),today:d(14),allocationOptions:{weekly:true,splits:[],actual:1000,openingLoss:0,cash:99999,reserve:0}};
const check=result=>assert.ok(result.ok,JSON.stringify(result.checks.filter(c=>!c.ok)));
test('weekly cutoffs across months',()=>{
 assert.equal(period('2024-02-22').end,'2024-02-29');
 assert.equal(period(d(31)).due,'2027-01-07');
 assert.equal(period(d(15)).due,d(28));
});
test('90 then 120 + 10, full ads once, frozen selection, server and preview agree',()=>{
 const first=assess(data);check(first);
 assert.equal(first.book.settledOrders,90);
 assert.equal(first.calculation.netProfit,2600);
 const records=[{recordType:'profit_share',allocationV2:first.allocation.snapshot,periodStart:d(1),periodEnd:d(7),profitBasis:2600,amountPaid:1300}];
 const second=assess({...data,records,start:d(8),end:d(14),today:d(21)});check(second);
 const w=weekly(list,finance,records,d(8),d(14),d(21));
 assert.deepEqual(w.book,second.book);
 assert.deepEqual([w.rows.length,w.late.length,w.pending.length],[130,10,5]);
 assert.equal(second.calculation.netProfit,4200);
 const updated=[...list,order(300,3,10)];
 assert.equal(weekly(updated,finance,records,d(1),d(7),d(21)).rows.length,90);
 assert.equal(weekly(updated,finance,records,d(8),d(14),d(21)).late.length,11);
});
test('block premature payment, duplicate, incomplete income and batch discrepancy',()=>{
 assert.equal(assess({...data,today:d(13)}).ok,false);
 for(const extra of [list[0],{...order(501,2,12),totalDanaDilepasRincian:null}]){
  assert.equal(assess({...data,transactions:[...list,extra]}).ok,false);
 }
 const batch={channelId:'A',isMarketplaceIncomeReport:true,periodeMulai:d(14),periodeSelesai:d(14),jumlah:9000};
 check(assess({...data,finance:[...finance,batch]}));
 assert.equal(assess({...data,finance:[...finance,{...batch,jumlah:9100}]}).ok,false);
});
test('exclude returns, cancellations and future sales',()=>{
 const rows=[{...order(1,1,7),status:'Retur'},{...order(2,1,7),status:'Batal'},order(3,8,10),order(4,7,15)];
 assert.equal(weekly(rows,[],[],d(1),d(7),d(14)).rows.length,0);
});
test('combined 1–14 uses posted expenses, cutoff on 21, and no double counting',()=>{
 const combined={...data,end:d(14),today:d(21),ads:[],allocationOptions:{...data.allocationOptions,actual:2000}};
 const result=assess(combined);
 check(result);
 assert.equal(result.book.settledOrders,220);
 assert.equal(result.calculation.netProfit,6800);
 assert.equal(result.allocation.snapshot.actual,2000);
 assert.equal(assess({...combined,today:d(20)}).ok,false);
 assert.equal(assess({...combined,end:d(12)}).ok,false);
 assert.equal(assess({...combined,finance:[...finance,finance[0]]}).ok,false);
 const adsChanged=assess({...combined,ads:ads.map(a=>({...a,spend:900}))});
 assert.equal(adsChanged.calculation.operatingCosts,2000);
});
test('cash top-up principal is not spent twice',()=>{
 const topup={id:'top',tanggal:d(1),jenis:'pengeluaran',kategori:'Iklan Shopee',platform:'shopee',jumlah:1100,adPrincipal:1000,adTax:100,adAdmin:0};
 const result=assess({...data,finance:[...finance,topup]});
 check(result);
 assert.equal(result.calculation.operatingCosts,1100);
});
test('missing posting is flagged instead of substituted',()=>assert.equal(assess({...data,finance:[],allocationOptions:{...data.allocationOptions,actual:0}}).ok,false));
test('manual Keuangan daily spend is counted once, admin separate, no model posting required',()=>{
 const manual={id:'input',adKind:'pemakaian',tanggal:d(2),platform:'shopee',kategori:'Iklan Shopee',jenis:'pengeluaran',adSpend:1000,adAdmin:50,jumlah:1050};
 const input={...data,finance:[manual]};
 const result=assess(input);check(result);
 assert.equal(result.calculation.operatingCosts,1050);
 assert.equal(result.calculation.netProfit,2550);
 assert.equal(result.allocation.snapshot.actual,1000);
 assert.equal(result.allocation.snapshot.manualFees,50);
 check(assess({...input,ads:[]}));
 check(assess({...input,finance:[{...manual,deleted:true},manual]}));
 for(const extra of [manual,finance[0]])assert.equal(assess({...input,finance:[manual,extra]}).ok,false);
 assert.equal(assess({...input,finance:[{...manual,jumlah:1001}]}).ok,false);
});
test('Keuangan manual actual spend Rp455608, cancelled previous record, TikTok and separate top-up',()=>{
 const m={adKind:'pemakaian',tanggal:d(2),platform:'shopee',kategori:'Iklan Shopee',jenis:'pengeluaran',adSpend:455608,adAdmin:0,jumlah:455608};
 const topup={id:'top',tanggal:d(1),jenis:'pengeluaran',kategori:'Iklan Shopee',platform:'shopee',jumlah:455608,adPrincipal:455608,adTax:0,adAdmin:0};
 const result=assess({...data,finance:[m,topup,{...finance[0],isDeleted:true},{...m,platform:'tiktok',kategori:'Iklan TikTok',jumlah:100,adSpend:100}],allocationOptions:{...data.allocationOptions,actual:455708}});
 check(result);
 assert.equal(result.calculation.operatingCosts,455708);
 assert.equal(result.allocation.snapshot.actual,455708);
});
