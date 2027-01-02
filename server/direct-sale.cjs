'use strict';
const {quote,variant,fail}=require('./direct-cart.cjs');
const {createHash}=require('node:crypto');
const {reportIsActive,reportDate}=require('./reporting-core.cjs');
const digest=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
const date=v=>v?.toDate?.()??(v?.seconds?new Date(v.seconds*1000):new Date(v));
async function directSale({db,userId,input,now=new Date()}){
 const {requestId,channel,method,mode}=input;
 if(typeof requestId!=='string'||!/^[a-zA-Z0-9_-]{20,80}$/.test(requestId))fail('Nomor transaksi tidak valid.');
 if(!['Offline','WhatsApp','Online lainnya'].includes(channel)||!['Tunai','Transfer','QRIS'].includes(method)||input.paid!==true)fail('Konfirmasi pembayaran yang diterima.');
 const customer=String(input.customer??'').trim();
 if(customer.length>100)fail('Nama pelanggan terlalu panjang.');
 const {items:cart,count,total,shipping,payment}=quote(input);
 const id='direct_'+digest([userId,requestId]),ref=db.collection('transactions').doc(id);
 const today=reportDate(now);
 const day=input.purchaseDate===undefined?today:input.purchaseDate;
 if(typeof day!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(day)||day<'0001-01-01'||day>today||
    !Number.isFinite(Date.parse(day))||new Date(day).toISOString().slice(0,10)!==day)
  fail('Pilih tanggal pembelian yang valid sampai hari ini (WIB).');
 const purchased=day===today?now:new Date(day+'T12:00:00+07:00');
 const signature=digest([channel,method,mode,customer,cart,...(shipping?[shipping]:[]),...(input.purchaseDate===undefined?[]:[day])]);
 const result=await db.runTransaction(async tx=>{
  const prior=await tx.get(ref);
  if(prior.exists){
   const t=prior.data();
   if(t.userId!==userId||t.directSignature!==signature||!reportIsActive(t))fail('Nomor ini sudah digunakan. Lihat Riwayat Transaksi.',409);
   return {record:t,replayed:true};
  }
  const [user,settings,...products]=await Promise.all([tx.get(db.collection('users').doc(userId)),tx.get(db.collection('settings').doc(userId)),...cart.map(i=>tx.get(db.collection('products').doc(i.id)))]);
  const u=user.data()||{};
  if(!(date(u.subscriptionStatus==='trial'?u.trialEndDate:u.subscriptionStatus==='active'?u.subscriptionEndDate:0)>now))fail('Langganan tidak aktif.',403);
  const models=settings.data()?.modelProduk||[];
  const stockAfter={},stockDeltas={};
  let totalHpp=0;
  const items=cart.map(({id:docId,qty,subtotal},i)=>{
   const p=products[i].data();
   if(!p||p.userId!==userId||!reportIsActive(p)||p.archived||p.deletedAt)fail('Produk tidak tersedia. Muat ulang stok.',409);
   const item=variant(p,models),stock=Number(p.physical_stock??p.stokFisik),hpp=Number(p.hpp);
   if(input.lines[i].sku!==item.sku)fail('SKU berubah. Muat ulang produk.',409);
   if(!Number.isSafeInteger(stock)||stock<qty)fail([item.nama,item.warna,item.varian].filter(Boolean).join(' · ')+' — stok tidak cukup. Sisa '+(Number.isSafeInteger(stock)?stock:0)+' pcs.',409);
   if(!Number.isFinite(hpp)||hpp<=0)fail('Lengkapi HPP '+item.nama+' di Harga & HPP.',409);
   stockAfter[docId]=stock-qty;stockDeltas[docId]=qty;totalHpp+=hpp*qty;
   return {...item,docId,ukuran:item.varian,qty,hpp,omzetProduk:subtotal,hargaJual:subtotal/qty};
  });
  if(!Number.isFinite(totalHpp)||totalHpp>Number.MAX_SAFE_INTEGER)fail('HPP tidak valid.');
  const record={userId,channel,channelId:'direct-'+({'Offline':'offline','WhatsApp':'wa','Online lainnya':'online'})[channel],
   marketplaceOrderId:'PL-'+id.slice(7,19).toUpperCase(),inputSource:'direct_sale',directSignature:signature,customerName:customer,paymentMethod:method,priceMode:mode,
   createdAt:now,purchaseDate:day,tanggal:purchased,tanggalTerkirim:purchased,tanggalPesanan:purchased,tanggalPencairan:purchased,shipmentConfirmed:true,stockDeductionApplied:true,
   statusPencairan:'Sudah Cair',statusDataMarketplace:'cocok',penghasilanBersihMarketplace:total,totalDanaDilepasRincian:total,
   ongkirPembeli:shipping,totalPembayaran:payment,totalOmzetProduk:total,totalQty:count,totalHpp,items,biaya:{total:0}};
  if(channel!=='Offline')await require('./supplies.cjs').consume(db,tx,userId,'ship',[{record,items}],'Kirim · '+record.marketplaceOrderId);
  products.forEach((snap,i)=>{
   const after=stockAfter[cart[i].id];
   tx.update(snap.ref,{physical_stock:after,...(Object.hasOwn(snap.data(),'stokFisik')?{stokFisik:after}:{})});
  });
  tx.create(ref,record);
  return {record,stockAfter,stockDeltas,replayed:false};
 });
 const row={...result.record,id};
 for(const key of ['tanggal','tanggalPesanan','tanggalTerkirim','tanggalPencairan'])row[key]=date(row[key]).toISOString();
 if(row.createdAt)row.createdAt=date(row.createdAt).toISOString();
 return {transactions:[row],replayed:result.replayed,...(!result.replayed?{stockAfter:result.stockAfter,stockDeltas:result.stockDeltas}:{})};
}
module.exports={directSale};
