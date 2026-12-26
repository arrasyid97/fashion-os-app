const test=require('node:test'),assert=require('node:assert/strict');
const M=require('../server/monthly-finance.cjs');
const top={id:'1',tanggal:'2026-12-01',jenis:'pengeluaran',kategori:'Iklan Shopee',tipeBiaya:'operasional',platform:'shopee',adKind:'saldo',adPrincipal:200000,adTax:22000,adAdmin:1000,jumlah:223000};
const log={date:'2026-12-02',spend:34000,channelId:'BNS',model:'A'};
const sale={tanggalTerkirim:'2026-11-30',tanggalPencairan:'2026-12-02',status:'Sudah cair',totalHpp:90000,penghasilanBersihMarketplace:150000,items:[{qty:1,omzetProduk:180000}]};
const ads=(rows=[log])=>({shopee_ads_daily:rows,tiktok_ads_daily:[]});
const dec=(records=[top],daily=ads(),sales=[sale])=>M.month(M.prepare(records,daily),sales,'2026-12-01','2026-12-31');
test('Top-up dan pengeluaran yang disalin tidak menggandakan biaya',()=>{
 const p=dec([top,{...top,id:'2',adKind:'pemakaian',tanggal:log.date,jumlah:34000},{jenis:'pengeluaran',kategori:'Bagi hasil',isProfitDistribution:true,tanggal:log.date,jumlah:50000}]);
 assert.equal(p.netProfit,22090);assert.equal(p.balance,166000);assert.equal(p.advertisingCosts,37910);assert.equal(p.gross,180000);
 assert.equal(dec([top],ads([])).netProfit,60000);
});
test('Sisa saldo lintas tahun dan admin hanya sekali',()=>{
 const d=ads([log,{...log,date:'2027-01-01',spend:166000}]);
 const a=dec([top],d),b=M.month(M.prepare([top],d),[sale],'2027-01-01','2027-01-31');
 assert.equal(b.balance,0);assert.equal(a.admin+b.admin,1000);assert.equal(a.tax+b.tax,22000);
 assert.equal(a.advertisingCosts+b.advertisingCosts,223000);assert.equal(b.soldHpp,0);
});
test('Cek data tidak lengkap, PPN estimasi dan duplikat',()=>{
 assert.equal(dec([],null).netProfit,null);
 assert.equal(dec([]).tax,3740);assert.equal(dec([]).estimated,true);
 assert.equal(dec([top],ads([log,log])).netProfit,null);
 assert.equal(dec([top],ads(),[{...sale,totalHpp:null}]).netProfit,null);
 assert.equal(dec([{...top,adKind:'pemakaian',tanggal:log.date}],ads([])).netProfit,null);
});
test('Biaya langsung, laba, perubahan bulanan dan margin',()=>{
 const a=dec(),b=dec([top,{jenis:'pengeluaran',tanggal:log.date,kategori:'Iklan TikTok',adKind:'biaya',jumlah:5000}]);
 const m=M.metrics([a,b],2026,'2026-02-28');
 assert.equal(m.rows[1].delta,-5000);assert.equal(m.total.netProfit,39180);assert.equal(m.total.advertisingCosts,80820);
 assert.equal(m.total.gross,360000);
});
for(const engine of ['ads-analytics','shopee-ads'])test('Rentang iklan '+engine,()=>{
 const api=require('../server/'+engine+'.cjs');
 const s=api.settings({step:10,priorQty:0,launchDays:7,base:25000,cap:25000,mode:'target',roas:6,rapidBoost:'off',target:10000,lossLimit:25000,manualCap:null,minTest:100000,maxTest:175000});
 const rows=[{date:'2026-12-25',logged:true,cap:25000,spend:12500,settings:s}];
 const run=d=>api.analyze(rows,s,d,'shopee','2026-12-26').utilization;
 assert.deepEqual(run('2026-12-26').map(x=>x.start),['2026-12-19','2026-12-12','2026-11-26']);
 assert.equal(run('2026-12-26')[2].ratio,.5);assert.equal(run('2026-12-24')[0].end,'2026-12-24');
});
test('Validasi server dan tabel bulanan sama tanpa menyalin pengeluaran',()=>{
 const result=require('../server/profit-checks.cjs').assess({financeDaily:true,transactions:[],finance:[top],ads:[{...log,platform:'shopee'}],shopee_ads:[log],tiktok_ads:[],records:[],partners:[],settings:{},start:'2026-12-01',end:'2026-12-31',today:'2027-01-03'});
 assert.equal(result.calculation.netProfit,dec([top],ads(),[]).netProfit);
 assert.equal(result.financeOk,true);
});
test('Penutupan lintas bulan menggunakan pembulatan yang sama',()=>{
 const data=M.prepare([],ads([{...log,spend:5},{...log,date:'2027-01-01',spend:5}]));
 assert.equal(M.period(data,[],'2026-12-01','2027-01-31').tax,2);
});
const old={id:'lama',tanggal:'2026-12-01',jenis:'pengeluaran',kategori:'Iklan Shopee',jumlah:113000,catatan:'Transfer, Biaya Admin: Rp 1.000'};
test('Angka Desember tetap terlihat saat ada transaksi lama yang ambigu',()=>{
 const t={...sale,totalHpp:2375300,penghasilanBersihMarketplace:3277745,items:[{qty:1,omzetProduk:4343976}]};
 const receipt={...top,adPrincipal:1404621,adTax:154508,adAdmin:6913,jumlah:1566042};
 const r=dec([old,receipt,{...old,id:'fee',adKind:'biaya',jumlah:6913}],ads([{...log,spend:1404621}]),[t]);
 assert.equal(r.advertisingCosts,1572955);assert.equal(r.estimated,true);
 assert.equal(r.netProfit,-670510);assert.equal(r.issue,'');assert.equal(r.balance,0);
 assert.equal(r.margin.toFixed(1),'-15.4');
 assert.equal(M.metrics([r],2026,'2026-12-26').total.netProfit,-670510);
});
test('Bukti tersimpan dari beberapa pemodal dipakai sekali',()=>{
 const receipt={kind:'receipt',id:'lama',date:old.tanggal,platform:'shopee',paid:113000,size:100000};
 const payment={allocationV2:{credit:{sources:[receipt]}}};
 const r=M.month(M.prepare([old],ads(),[payment,payment]),[sale],'2026-12-01','2026-12-31');
 assert.equal(r.balance,66000);assert.equal(r.admin,340);assert.equal(r.otherFees,340);assert.equal(r.estimated,false);
});
test('Catatan pemakaian lama yang cocok tidak dipotong lagi, biaya langsung tetap dihitung',()=>{
 const r=dec([top,{...old,tanggal:log.date,jumlah:34000,catatan:'Pemakaian harian'},{...old,id:'fee',jumlah:2000,catatan:'Biaya langsung'}]);
 assert.equal(r.netProfit,20090);assert.equal(r.estimated,false);
});
test('Pemakaian awal tanpa top-up tidak menambah admin baru atau memakai saldo masa depan',()=>{
 const r=dec([old,{...top,tanggal:'2026-12-03'}],ads([{...log,spend:22000}]));
 assert.equal(r.uncovered,22000);assert.equal(r.estimatedTax,2420);assert.equal(r.balance,200000);assert.equal(r.admin,0);
 assert.equal(r.netProfit,35580);
});
