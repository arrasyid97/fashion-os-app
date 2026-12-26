const test=require('node:test'),assert=require('node:assert/strict');
const {directSale}=require('../server/direct-sale.cjs');
const {quote}=require('../server/direct-cart.cjs');
const R=require('../server/reporting-core.cjs'),W=require('../server/weekly-profit.cjs');
const input={requestId:'1234567890abcdefghijk',channel:'WhatsApp',method:'Transfer',paid:true,customer:'Ayu',mode:'unit',lines:[{id:'a',sku:'A',qty:2,price:135000},{id:'b',sku:'B',qty:1,price:200000}]};
function setup(){
 const rows={'users/u':{subscriptionStatus:'active',subscriptionEndDate:new Date('2027-02-01')},'settings/u':{modelProduk:[{id:'1',namaModel:'Abaya'}]},
 'products/a':{sku:'A',model_id:'1',userId:'u',hpp:50000,physical_stock:3,color:'Hitam',variant:'L'},
 'products/b':{sku:'B',product_name:'Gamis',userId:'u',hpp:80000,physical_stock:1,stokFisik:1,color:'Pink',variant:'M'}};
 const db={collection:name=>({doc:id=>name+'/'+id}),runTransaction:async fn=>{
  const changes={};
  const result=await fn({get:async ref=>({exists:!!rows[ref],ref,data:()=>rows[ref]}),create:(ref,data)=>{assert.ok(!rows[ref]);changes[ref]=data;},update:(ref,data)=>{changes[ref]={...rows[ref],...data};}});
  Object.assign(rows,changes);return result;
 }};
 return {rows,save:(opts={})=>directSale({db,userId:'u',input:{...input,...opts},now:new Date('2026-12-25T18:00:00Z')})};
}
test('WhatsApp campuran, stok, laporan dan kalender Jakarta',async()=>{
 const {save,rows}=setup();
 const t=(await save()).transactions[0];
 assert.equal(rows['products/a'].physical_stock,1);assert.equal(rows['products/b'].stokFisik,0);
 assert.deepEqual(t.items.map(i=>[i.nama,i.warna,i.varian]),[['Abaya','Hitam','L'],['Gamis','Pink','M']]);
 assert.equal(t.totalHpp,180000);assert.equal(t.customerName,'Ayu');
 const summary=R.reportTransactions([t]);assert.equal(summary.totalQty,3);assert.equal(summary.successfulOrders,1);assert.equal(summary.omzet,470000);
 assert.equal(R.reportFinancePeriod([t],[],'2026-12-26','2026-12-26').netProfit,290000);
 const w=W.weekly([t],[],[],'2026-12-22','2026-12-31','2027-01-07');
 assert.equal(w.pending.length,0);assert.equal(w.book.payoutAmount,470000);assert.deepEqual(w.issues,[]);
});
test('Harga massal dan borongan mempertahankan setiap rupiah',async()=>{
 const {save}=setup();const t=(await save({channel:'Offline',method:'Tunai',mode:'same',amount:100000})).transactions[0];
 assert.equal(t.totalOmzetProduk,300000);
 const p=quote({...input,mode:'bundle',amount:400001});
 assert.equal(p.total,400001);assert.deepEqual(p.items.map(i=>i.subtotal),[266668,133333]);
});
test('Ulangi permintaan yang sama hanya mengurangi stok sekali',async()=>{
 const {rows,save}=setup();const t=await save(),u=await save();
 assert.equal(u.replayed,true);assert.equal(u.transactions[0].id,t.transactions[0].id);
 assert.equal(rows['products/a'].physical_stock,1);
 await assert.rejects(save({channel:'Offline'}),/sudah digunakan/);
 await assert.rejects(save({requestId:'1234567890abcdefghijkl'}),/stok tidak cukup/);
});
test('Kekurangan salah satu varian membatalkan seluruh pesanan',async()=>{
 const {save,rows}=setup();rows['products/b'].physical_stock=0;
 await assert.rejects(save(),/stok tidak cukup/);assert.equal(rows['products/a'].physical_stock,3);assert.equal(Object.keys(rows).length,4);
});
test('Validasi akun, kepemilikan stok, HPP, dan pembayaran',async()=>{
 const {save,rows}=setup();await assert.rejects(save({paid:false}));
 rows['products/a'].hpp=0;await assert.rejects(save(),/HPP/);
 rows['products/a'].userId='x';await assert.rejects(save(),/tidak tersedia/);
 rows['users/u'].subscriptionStatus='inactive';await assert.rejects(save(),/Langganan/);
});
test('Penjualan satu pcs dan penolakan jumlah/harga tak valid',async()=>{
 const {save}=setup();const r=input.lines[1];
 for(const change of [{price:0},{price:1.5},{qty:-1},{qty:1.1},{id:'a/b'}])await assert.rejects(save({lines:[{...r,...change}]}));
 await assert.rejects(save({lines:[r,r]}));
 const t=(await save({lines:[r],channel:'Online lainnya',method:'QRIS'})).transactions[0];
 assert.equal(t.totalQty,1);assert.equal(t.totalOmzetProduk,200000);
});
test('Ongkir sekali untuk 5 pcs, harga produk dan laba tidak berubah',async()=>{
 const lines=[{id:'a',qty:1,price:140000},{id:'b',qty:3,price:120000},{id:'c',qty:1,price:120000}];
 const q=quote({lines,shipping:20000,mode:'unit'});
 assert.equal(q.payment,640000);assert.equal(q.total,620000);
 for(const mode of ['same','bundle','unit']){
  const {save}=setup();
  const opts={mode,amount:mode==='same'?100000:470000,shipping:20000};
  const r=(await save(opts)).transactions[0];
  assert.equal(r.ongkirPembeli,20000);
  assert.equal(r.totalPembayaran,r.totalOmzetProduk+20000);
  assert.equal(R.reportIncome(r),r.totalOmzetProduk);
  assert.equal(R.reportFinancePeriod([r],[],'2026-12-26','2026-12-26').netProfit,r.totalOmzetProduk-180000);
  assert.equal((await save(opts)).replayed,true);
  await assert.rejects(save({...opts,shipping:10000}),/sudah digunakan/);
 }
});
test('Ongkir opsional, tanpa angka negatif, pecahan atau limpahan',()=>{
 assert.deepEqual(quote({...input,shipping:0}),quote(input));
 for(const shipping of [-1,1.5,'1000',Number.MAX_SAFE_INTEGER])assert.throws(()=>quote({...input,shipping}));
});
test('Tanggal pembelian lampau berlaku untuk laporan dan pencairan lintas tahun',async()=>{
 const {save,rows}=setup();
 const purchaseDate='2025-12-31';
 const t=(await save({purchaseDate})).transactions[0];
 for(const key of ['tanggal','tanggalPesanan','tanggalTerkirim','tanggalPencairan'])assert.equal(R.reportDate(t[key]),purchaseDate);
 assert.equal(R.reportDate(t.createdAt),'2026-12-26');
 assert.equal(R.reportFinancePeriod([t],[],purchaseDate,purchaseDate).netProfit,290000);
 assert.equal(R.reportFinancePeriod([t],[],'2026-12-26','2026-12-26').settledOrders,0);
 assert.equal(W.weekly([t],[],[],'2025-12-22',purchaseDate,'2026-01-07').book.payoutAmount,470000);
 assert.equal((await save({purchaseDate})).replayed,true);
 await assert.rejects(save({purchaseDate:'2026-01-01'}),/sudah digunakan/);
 assert.equal(rows['products/a'].physical_stock,1);
});
test('Tanggal tidak valid dan masa depan ditolak sebelum stok dipotong',async()=>{
 const {save,rows}=setup();
 for(const purchaseDate of ['2026-02-30','2026-12-27','',null,'2026-1-1'])await assert.rejects(save({purchaseDate}),/tanggal pembelian/);
 assert.equal(rows['products/a'].physical_stock,3);
 const t=(await save({purchaseDate:'2026-12-26'})).transactions[0];
 assert.equal(t.tanggal,t.createdAt);
});
