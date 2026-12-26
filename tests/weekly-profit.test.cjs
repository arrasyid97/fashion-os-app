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
const reserve=(platform='shopee',size=500000,tax=0,admin=0,n=1)=>({id:platform+n,jenis:'pengeluaran',kategori:'Iklan '+platform,adKind:'saldo',platform,adPrincipal:size,adTax:tax,adAdmin:admin,jumlah:size+tax+admin,tanggal:d(n)});
finance.push(reserve(),reserve('tiktok'));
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
test('combined range includes all saved daily spend even without finance postings',()=>{
 const combined={...data,end:d(14),today:d(21),finance:[reserve()],allocationOptions:{...data.allocationOptions,actual:2000}};
 const result=assess(combined);
 check(result);
 assert.equal(result.book.settledOrders,220);
 assert.equal(result.calculation.netProfit,6800);
 assert.equal(result.allocation.snapshot.actual,2000);
 assert.equal(assess({...combined,today:d(20)}).ok,false);
 assert.equal(assess({...combined,end:d(12)}).ok,false);
 assert.equal(assess({...combined,ads:[...ads,ads[0]]}).ok,false);
 const changed=assess({...combined,ads:ads.map(a=>({...a,spend:900}))});
 assert.equal(changed.calculation.operatingCosts,1800);
 assert.equal(changed.ok,false);
});
const topup={id:'top',tanggal:d(1),jenis:'pengeluaran',kategori:'Iklan Shopee',platform:'shopee',jumlah:5500000,adPrincipal:5000000,adTax:500000,adAdmin:0};
test('large reserve principal and mirrored spend excluded; tax allocated; unrelated costs retained',()=>{
 const direct={...topup,adKind:'pemakaian',adSpend:455608,jumlah:455608};
 const other={tanggal:d(4),jenis:'pengeluaran',kategori:'Internet',jumlah:123};
 const result=assess({...data,finance:[finance[0],topup,direct,other]});check(result);
 assert.equal(result.calculation.operatingCosts,1223);
 assert.equal(result.calculation.netProfit,2377);
 assert.equal(result.allocation.snapshot.adsSource,'daily');
 assert.equal(result.allocation.snapshot.manualFees,100);
});
test('TikTok and Shopee, multiple stores, one range, no future or deleted logs',()=>{
 const logs=[...ads,{...ads[0],platform:'tiktok',spend:200},{...ads[0],channelId:'B',spend:15},{...ads[0],deleted:true}];
 const result=assess({...data,ads:logs,allocationOptions:{...data.allocationOptions,actual:1215}});
 check(result);assert.equal(result.book.advertisingCosts,1215);
 assert.equal(result.calculation.netProfit,2385);
});
test('a top-up alone cannot become ad spend',()=>{
 const result=assess({...data,ads:[],finance:[topup],allocationOptions:{...data.allocationOptions,actual:0}});
 check(result);assert.equal(result.calculation.operatingCosts,0);
});
test('old paid range still reads the legacy expense ledger',()=>{
 const {withDailySpend}=require('../server/weekly-profit.cjs');
 const old={periodStart:d(1),periodEnd:d(7),allocationV2:{weeklyKeys:[]}};
 assert.equal(withDailySpend(finance,[],[old],d(1),d(7)),finance);
 const mixed=withDailySpend(finance.slice(0,2),[{...ads[1],spend:200}],[old],d(8),d(14));
 assert.deepEqual(mixed.map(e=>e.jumlah),[1000,200]);
});
const {allocateCredit}=require('../server/ad-credit.cjs');
const log=(n,spend,model='A',platform='shopee')=>({date:d(n),model,spend,platform,channelId:'shop'});
test('100k spread over three days and models; admin sums to 1000',()=>{
 const lots=[reserve('shopee',100000,11000,1000)];
 const logs=[log(1,28000),log(1,6000,'B'),log(2,50000),log(3,16000)];
 for(const [n,tax,admin] of [[1,3740,340],[2,5500,500],[3,1760,160]]){
  const result=allocateCredit(lots,logs,d(n),d(n));assert.deepEqual([result.tax,result.admin],[tax,admin]);
 }
 assert.equal(allocateCredit(lots,logs,d(1),d(3)).total,12000);
});
test('crossing 100k, 200k and 500k lots; carry and platform separation',()=>{
 const lots=[reserve('shopee',100000,11000,1000),reserve('shopee',200000,22000,1000,2),reserve('shopee',500000,55000,1000,3)];
 const logs=[log(1,84000),log(8,50000),log(9,666000),log(8,1000,'T','tiktok')];
 const one=allocateCredit(lots,logs,d(8),d(8));
 assert.deepEqual([one.tax,one.admin,one.missing],[5610,330,1000]);
 assert.equal(allocateCredit(lots,logs,d(1),d(9)).admin,3000);
});
test('cumulative rounding and no use of future topups',()=>{
 const lots=[reserve('shopee',300000,33000,1000,2)];
 const logs=[log(1,10000),log(2,100000),log(3,100000),log(4,100000)];
 assert.equal(allocateCredit(lots,logs,d(1),d(4)).missing,10000);
 assert.equal([2,3,4].reduce((n,i)=>n+allocateCredit(lots,logs,d(i),d(i)).admin,0),1000);
 const preview=assess({...data,finance:[]});check(preview);assert.equal(preview.calculation.netProfit,2490);
});
test('locked charge is not subtracted again in next week',()=>{
 const finance=[reserve('shopee',100000,11000,1000)];
 const first=assess({...data,finance});check(first);assert.equal(first.calculation.netProfit,2480);
 const records=[{recordType:'profit_share',allocationV2:first.allocation.snapshot,periodStart:d(1),periodEnd:d(7),profitBasis:2480,amountPaid:1240}];
 const next=assess({...data,finance,records,start:d(8),end:d(14),today:d(21)});check(next);
 assert.equal(next.calculation.netProfit,4080);
});
const oldTransfer=(jumlah,fee=1000)=>({id:'lama',tanggal:d(1),kategori:'Iklan Shopee',jenis:'pengeluaran',jumlah,catatan:'(Pembayaran via Transfer, Biaya Admin: Rp '+fee.toLocaleString('id-ID')+')'});
test('combined transfer restores principal and charges admin once, including mixed formats',()=>{
 const old=oldTransfer(112000),modern=reserve('shopee',200000,22000,1000,2);
 const credit=allocateCredit([old,modern],[log(1,34000),log(2,50000),log(3,50000)],d(1),d(7));
 assert.equal(credit.legacy.length,1);
 assert.equal(credit.legacy[0].size,100000);
 assert.deepEqual([credit.missing,credit.tax,credit.admin],[0,14740,1170]);
 const result=assess({...data,finance:[old]});check(result);
 assert.equal(result.allocation.snapshot.credit.total,120);
});
test('old combined transfer with 1500 admin, unrecognized amounts and delayed credit',()=>{
 const t={...oldTransfer(223500,1500),kategori:'Iklan Tiktok',tanggal:d(2)};
 const x=allocateCredit([t,oldTransfer(113000),{...oldTransfer(112000),deleted:true}],[log(1,5000,'A','tiktok'),log(2,200000,'A','tiktok')],d(1),d(7));
 assert.deepEqual([x.tax,x.admin,x.missing,x.gaps[0].date,x.review.length],[22550,1500,5000,d(1),1]);
});
test('store totals distinguish orders, pcs, delayed payments and ads-only stores',()=>{
 const {storeBreakdown}=require('../server/weekly-profit.cjs');
 const tx={...order(11,1,8),items:[{qty:2,hpp:10,omzetProduk:50},{jumlah:3,hpp:5,omzetProduk:70}]};
 const b=storeBreakdown([tx,{...tx,id:'12',channelId:'B'}],[{...shop,jumlah:90},{...shop,channelId:'C',jumlah:10}],[{id:'A',name:'Toko Utama'}]);
 assert.deepEqual([b.orders,b.pcs,b.stores,b.list.length],[2,10,2,3]);
 assert.deepEqual([b.list[0].name,b.list[0].gross,b.list[0].paid,b.list[0].hpp,b.list[0].ads],['Toko Utama',120,100,35,90]);
 assert.equal(b.list[2].orders,0);
});
test('legacy Shopee 223k plus bank fee credits 200k each and allocates the difference once',()=>{
 const lots=[5,6,7].map(n=>({...oldTransfer(224000),id:String(n),tanggal:d(n)}));
 const x=allocateCredit(lots,[log(5,137198)],d(1),d(7));
 assert.equal(x.legacy.length,3);
 assert.deepEqual([x.missing,x.legacy.reduce((a,b)=>a+b.size,0),x.tax,x.admin,x.other,x.total],[0,600000,15092,686,686,16464]);
 const full=allocateCredit(lots,[log(5,137198),log(8,462802)],d(1),d(8));
 assert.deepEqual([full.admin,full.tax,full.other,full.total],[3000,66000,3000,72000]);
 assert.equal(allocateCredit(lots,[log(4,100),log(5,137098)],d(1),d(7)).missing,100);
 const result=assess({...data,finance:lots,ads:[log(5,1000)]});check(result);
 assert.equal(result.calculation.operatingCosts,1120);
 assert.equal(result.allocation.snapshot.credit.other,5);
});
test('legacy exception does not change TikTok, direct costs, or explicit VAT',()=>{
 const old=oldTransfer(224000);
 const x=allocateCredit([{...old,kategori:'Iklan TikTok'},{...old,adKind:'biaya'},reserve('shopee',200000,23000,1000)],[log(2,200000)],d(1),d(7));
 assert.equal(x.legacy.length,0);assert.deepEqual([x.tax,x.admin,x.other],[23000,1000,0]);
});
test('confirm a historical payment only when eligible; use remaining credit next week once',()=>{
 const finance=[oldTransfer(113000)];
 const receipt={kind:'receipt',id:'lama',date:d(1),platform:'shopee',paid:113000,size:100000};
 const logs=[log(1,22000),log(8,78000)];
 assert.equal(allocateCredit(finance,logs,d(1),d(7)).missing,22000);
 const first=allocateCredit(finance,logs,d(1),d(7),[],[receipt]);
 assert.deepEqual([first.tax,first.admin,first.other,first.missing],[2420,220,220,0]);
 const saved={periodEnd:d(7),allocationV2:{credit:{sources:first.sources}}};
 const rest=allocateCredit(finance,[...logs,log(9,100)],d(8),d(14),[saved,saved]);
 assert.deepEqual([rest.admin,rest.other,rest.missing],[780,780,100]);
 assert.equal(allocateCredit([{...finance[0],tanggal:d(2)}],logs,d(1),d(7),[],[receipt]).missing,22000);
 assert.equal(allocateCredit(finance,logs,d(1),d(7),[],[{...receipt,size:113000}]).missing,22000);
});
test('opening credit only covers its remaining value, carries and is saved in server snapshot',()=>{
 const source={kind:'opening',date:d(1),platform:'shopee',size:100000,left:22000,fee:1000};
 const x=allocateCredit([],[log(1,22000),log(2,100)],d(1),d(7),[],[source]);
 assert.deepEqual([x.tax,x.admin,x.missing],[2431,220,100]);
 const result=assess({...data,finance:[],allocationOptions:{...data.allocationOptions,creditSources:[source]}});
 check(result);assert.equal(result.calculation.netProfit,2480);
 assert.deepEqual(result.allocation.snapshot.credit.sources,[source]);
 const invalid=assess({...data,finance:[],allocationOptions:{...data.allocationOptions,creditSources:[{...source,left:120000}]}});
 assert.equal(invalid.ok,false);
});
test('1–14 December: all spend counted with 11% on the part without earlier credit',()=>{
 const c=allocateCredit([reserve('shopee',500000,55000,1000,5)],[log(1,22000),log(6,454794)],d(1),d(14));
 assert.equal(c.missing,22000);
 assert.equal(c.estimatedTax,2420);
 assert.equal(c.admin,910);
 assert.equal(c.tax,52447);
 assert.equal(c.total,53357);
 assert.equal(c.sources.length,0);
});
test('retroactive receipt adjusts missing admin once across buyers and later periods',()=>{
 const first=assess({...data,finance:[]});check(first);
 const rec={recordType:'profit_share',allocationV2:first.allocation.snapshot,periodStart:d(1),periodEnd:d(7),profitBasis:2490,amountPaid:1245};
 const old={...rec,recordType:'owner_profit_share'};
 const finance=[reserve('shopee',100000,11000,1000)];
 const next=assess({...data,finance,records:[rec,old],start:d(8),end:d(14),today:d(21)});check(next);
 assert.equal(next.allocation.snapshot.credit.adjustment,10);
 assert.equal(next.calculation.netProfit,4070);
 const second={...rec,periodStart:d(8),periodEnd:d(14),allocationV2:next.allocation.snapshot};
 const c=allocateCredit(finance,ads,d(15),d(21),[rec,old,second]);
 assert.equal(c.adjustment,0);
 assert.equal(allocateCredit([],ads,d(8),d(14),[rec]).adjustment,0);
});
