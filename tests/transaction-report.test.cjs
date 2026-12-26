const test=require('node:test'),assert=require('node:assert/strict');
const R=require('../server/reporting-core.cjs'),M=require('../server/monthly-finance.cjs'),T=require('../server/transaction-report.cjs');
const paid={channelId:'a',channel:'Shopee',marketplaceOrderId:'INV1',tanggalTerkirim:'2025-12-31',tanggalPencairan:'2026-01-01',statusPencairan:'Sudah Cair',totalDanaDilepasRincian:180000,items:[{nama:'Syira',warna:'Hitam',varian:'XL',hpp:50000,qty:2,omzetProduk:200000}]};
const report=(rows,year=2026,channel='',finance=[])=>T.analyze(T.index(rows,[]),finance,year,channel,'2026-12-26');
test('Cocok bukan dana cair, status khusus dan pembatalan menang',()=>{
 for(const statusPencairan of ['Belum Cair','waiting',undefined]){
  const t={...paid,statusDataMarketplace:'Cocok',statusPencairan};
  assert.equal(R.reportOrderState(t),'pending');
  assert.equal(R.reportFinancePeriod([t],[],'2026-01-01','2026-01-31').payoutAmount,0);
  assert.equal(R.reportTransactions([t]).pendingHpp,100000);
 }
 assert.equal(R.reportOrderState({...paid,statusDataMarketplace:'selisih'}),'review');
 for(const status of ['Retur','Hilang','Batal']){
  const r=R.reportTransactions([{...paid,status}]);assert.equal(r.totalQty,0);assert.equal(r.omzet,0);assert.equal(r.totalHpp,0);
 }
});
test('Salinan sama dihitung satu kali lintas komponen, nomor toko lain terpisah',()=>{
 const list=[paid,{...paid,id:'copy'},{...paid,channelId:'b',channel:'TikTok'},{...paid,deleted:true}];
 const r=report(list,2025);assert.equal(r.total.totalOrders,2);assert.equal(r.total.copies,1);assert.equal(r.total.totalQty,4);
 assert.equal(report(list,2025,'a').total.omzet,200000);
 assert.equal(report(list).reconciliation.receipts,360000);
 assert.equal(r.shops.length,2);assert.equal(r.variants[0][1],4);
 const f=M.month(M.prepare([],{shopee_ads_daily:[],tiktok_ads_daily:[]}),list,'2026-01-01','2026-01-31');
 assert.equal(f.payoutAmount,360000);assert.equal(f.soldHpp,200000);
});
test('Isi bertentangan tidak dijumlahkan atau dipilih secara acak',()=>{
 const rows=[paid,{...paid,totalDanaDilepasRincian:150000}];
 const t=report(rows,2025).total;assert.equal(t.reviewOrders,1);assert.equal(t.omzet,0);assert.equal(t.totalQty,0);
 assert.equal(report(rows).reconciliation.conflicts,1);
 const f=M.prepare([],{shopee_ads_daily:[],tiktok_ads_daily:[]});
 assert.equal(M.month(f,rows,'2026-01-01','2026-01-31').netProfit,null);
 assert.equal(M.month(f,rows,'2026-02-01','2026-02-28').netProfit,0);
});
test('Tanggal kirim dan pencairan masuk tahun masing-masing, pendapatan tidak ganda',()=>{
 const f=[{jenis:'pemasukan',channelId:'a',isMarketplaceIncomeReport:true,periodeMulai:'2026-01-01',periodeSelesai:'2026-01-01',jumlah:180000}];
 const r=report([paid],2026,'',f);
 assert.equal(r.total.totalOrders,0);assert.equal(r.december.omzet,200000);assert.equal(r.reconciliation.book,180000);assert.equal(r.reconciliation.delta,0);
 assert.equal(report([paid],2026,'',[{...f[0],jumlah:170000}]).reconciliation.delta,-10000);
 assert.equal(report([paid],2025).reconciliation.count,0);
});
test('Data lama dan ongkir terpisah, transaksi tanpa nomor tidak digabung',()=>{
 const old={items:[],totalOmzetProduk:620000,totalPembayaran:640000,ongkirPembeli:20000,totalHPP:330000,totalQty:5,tanggal:'2026-12-03',channel:'WhatsApp'};
 const r=report([old,{...old,items:[{qty:5}]}]);
 assert.equal(r.total.totalOrders,2);assert.equal(r.total.totalQty,10);assert.equal(r.total.omzet,1240000);assert.equal(r.total.totalHpp,660000);
 assert.equal(r.total.missingHpp,0);assert.equal(r.total.missingPriceOrders,0);
});
test('Data kosong dan tahun lalu dibatasi tanggal sebanding',()=>{
 const r=report([{tanggal:'2025-12-25'},{tanggal:'2025-12-27'},{tanggal:'2026-02-05',items:[{qty:1}]}]);
 assert.equal(r.previous.totalOrders,1);assert.equal(r.total.missingHpp,1);assert.equal(r.total.missingPriceOrders,1);
 assert.equal(r.months.reduce((n,m)=>n+m.totalOrders,0),r.total.totalOrders);
});
test('Selisih dua toko tetap terlihat meskipun total saling menutup',()=>{
 const records=['a','b'].map((channelId,i)=>({channelId,isMarketplaceIncomeReport:true,periodeMulai:'2026-01-01',periodeSelesai:'2026-01-01',jumlah:i?170000:190000}));
 const r=report([paid,{...paid,channelId:'b'}],2026,'',records);
 assert.equal(r.reconciliation.delta,0);assert.equal(r.reconciliation.differences.length,2);
});
