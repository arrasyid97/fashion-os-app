const {createHash}=require('node:crypto');
function fail(status,message){const error=new Error(message);error.status=status;throw error;}
const validId=id=>typeof id==='string'&&/^[a-z0-9_-]{1,150}$/i.test(id);
async function recordOrderReturn({db,userId,input,now=new Date()}){
 if(!userId||!validId(input?.transactionId))fail(400,'ID transaksi tidak valid.');
 const cancel=input.action==='cancel_before_shipping';
const day=cancel?now.toISOString().slice(0,10):String(input.returnDate||''),date=/^\d{4}-\d{2}-\d{2}$/.test(day)?new Date(day+'T12:00:00+07:00'):null;
 if(!date||Number.isNaN(date.getTime())||date.toISOString().slice(0,10)!==day)fail(400,'Tanggal retur tidak valid.');
 const reason=String(input.reason||'Retur pesanan diterima').trim().slice(0,1000)||'Retur pesanan diterima';
 const picking=input.action==='record_return' && input.returnLines!==undefined;
 if(picking&&(!Array.isArray(input.returnLines)||!input.returnLines.length||!Number.isSafeInteger(input.returnRevision)||input.returnRevision<0))fail(400,'Pilih jumlah retur yang valid.');
 const returnId='ORDER-RETURN-'+createHash('sha256').update(JSON.stringify(picking?[userId,input.transactionId,input.returnRevision,input.returnLines]:[userId,input.transactionId])).digest('hex');
 return db.runTransaction(async transaction=>{
  const txRef=db.collection('transactions').doc(input.transactionId),snap=await transaction.get(txRef);
  if(!snap.exists||snap.data().userId!==userId)fail(403,'Transaksi tidak ditemukan pada akun ini.');
  const tx=snap.data(),returnRef=db.collection('returns').doc(returnId),known=await transaction.get(returnRef);
  const key=v=>String(v||'').toLowerCase().replace(/[^a-z0-9]/g,'');
if(tx.cancelledBeforeShipping===true){
 if(!cancel)fail(409,'Pesanan sudah dibatalkan sebelum dikirim.');
 return {transaction:{...tx,id:snap.id},stockAfter:{},alreadyCancelled:true};
}
if([tx.status,tx.statusPencairan,tx.statusDataMarketplace,tx.orderOutcome].map(key).some(v=>['dibatalkan','batal','cancelled','canceled','hilang','baranghilang','lost'].includes(v)))fail(409,'Pesanan sudah dibatalkan atau hilang.');
if(cancel){
 if(input.confirmUnshipped!==true||!tx.marketplaceOrderId||String(tx.marketplaceOrderId)!==input.orderId||String(tx.channelId||'')!==input.channelId)fail(409,'Konfirmasi ID pesanan, toko dan barang belum dikirim.');
 if(known.exists||tx.returnCompleted||tx.deleted||tx.deletedAt||tx.isDeleted||tx.archived||tx.tanggalPencairan||tx.stockRestored||tx.konfirmasiSuksesCairManual||!['','belumcair','waiting'].includes(key(tx.statusPencairan))||[tx.status,tx.statusDataMarketplace,tx.orderOutcome].map(key).some(v=>['void','deleted','retur','returpengembalian','returned','pengembalian','dikembalikan','settled','paid','sudahcair','idsuksesterkonfirmasi','cocok','selisih','duplikat','duplicate','mismatch'].includes(v)))fail(409,'Pesanan sudah diproses. Muat ulang sebelum membatalkan.');
 const linked=await transaction.get(db.collection('keuangan').where('userId','==',userId).where('transactionId','==',snap.id));
 if(linked.docs.length)fail(409,'Pesanan memiliki catatan keuangan terkait.');
}
if(known.exists||tx.returnCompleted===true)return {transaction:{...tx,id:snap.id},returnRecord:known.exists?{...known.data(),id:known.id}:null,stockAfter:{},alreadyReturned:true};
  if(picking&&(input.returnRevision!==(tx.returnRevision||0)||tx.deleted||tx.isDeleted||tx.archived||tx.deletedAt))fail(409,'Data retur berubah. Cari ulang pesanan ini.');
  if(input.bulkGuard){
   const g=input.bulkGuard,norm=v=>String(v??'').trim().toUpperCase(),status=v=>String(v??'').trim().toLowerCase().replace(/[^a-z0-9]/g,'');
   if(norm(tx.marketplaceOrderId)!==norm(g.orderId)||String(tx.channelId||'')!==g.channelId)fail(409,'ID atau toko berubah sejak pratinjau. Cari ulang pesanan.');
   if(tx.deleted||tx.isDeleted||tx.archived||tx.deletedAt||[tx.status,tx.statusPencairan,tx.statusDataMarketplace,tx.orderOutcome].map(status).some(v=>['deleted','dihapus','nonaktif','void','archived','arsip','baranghilang','hilang','lost','dibatalkan','batal','cancelled','canceled'].includes(v)))fail(409,'Status pesanan berubah atau perlu pemeriksaan manual.');
   const variants=[...new Set([g.orderId,g.orderId.toUpperCase(),g.orderId.toLowerCase(),String(tx.marketplaceOrderId)])];
   const same=await transaction.get(db.collection('transactions').where('userId','==',userId).where('marketplaceOrderId','in',variants));
   if(same.docs.length!==1||same.docs[0].id!==snap.id)fail(409,'ID pesanan tidak lagi unik. Periksa transaksi secara manual.');
   const today=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Jakarta',year:'numeric',month:'2-digit',day:'2-digit'}).format(now);
   if(day>today)fail(400,'Tanggal retur tidak boleh di masa depan.');
  }
  if(tx.stockDeductionApplied!==true)fail(409,'Pengurangan stok pesanan ini belum dapat dipastikan. Periksa transaksi sebelum mengembalikan stok.');
  if(!Array.isArray(tx.items)||!tx.items.length)fail(409,'Rincian produk pesanan tidak lengkap.');
  const old=await transaction.get(db.collection('returns').where('userId','==',userId).where('originalTransactionId','==',snap.id));
  if(cancel&&old.docs.length)fail(409,'Pesanan memiliki riwayat retur.');
const returned=new Map();old.docs.forEach(doc=>(doc.data().items||[]).forEach(item=>{const sku=String(item.sku||'');const qty=Number(item.qty);if(!Number.isSafeInteger(qty)||qty<0)fail(409,'Riwayat jumlah retur belum valid.');returned.set(sku,(returned.get(sku)||0)+qty);}));
  const groups=new Map();
  for(const item of tx.items){const sku=String(item.sku||'');const qty=Number(item.qty);if(!sku||!Number.isSafeInteger(qty)||qty<=0)fail(409,'SKU atau jumlah barang pesanan tidak valid.');if(groups.has(sku)){if(groups.get(sku).docId&&item.docId&&groups.get(sku).docId!==item.docId)fail(409,'Satu SKU terhubung ke beberapa produk. Periksa Inventaris.');groups.get(sku).qty+=qty;}else groups.set(sku,{...item,sku,qty});}
  for(const [sku,qty]of returned)if(!groups.has(sku)&&qty)fail(409,'Riwayat retur tidak sesuai dengan barang pada pesanan.');
  const requested=new Map();
  if(picking)for(const line of input.returnLines){
    if(!groups.has(line?.sku)||requested.has(line.sku)||!Number.isSafeInteger(line.qty)||line.qty<1)fail(400,'SKU atau jumlah retur tidak valid.');
    requested.set(line.sku,line.qty);
  }
  const needs=new Map(),items=[],totals=[];
  let partial=false;
  for(const [sku,item]of groups){const prior=returned.get(sku)||0,available=item.qty-prior;
   const remainder=picking?(requested.get(sku)||0):available;
   if(available<0||remainder>available)fail(409,'Sisa yang dapat diretur untuk '+sku+' adalah '+Math.max(0,available)+' pcs. Periksa riwayat retur.');
   if(remainder<available)partial=true;
   totals.push({sku,qty:prior+remainder});
   if(!remainder)continue;
   let productId=item.docId||item.productId;if(!productId){const matches=await transaction.get(db.collection('products').where('userId','==',userId).where('sku','==',sku));if(matches.docs.length!==1)fail(409,'Produk '+sku+' belum dapat dipastikan di Inventaris.');productId=matches.docs[0].id;}
   if(!validId(productId))fail(409,'Referensi produk tidak valid.');
   needs.set(productId,(needs.get(productId)||0)+remainder);
   items.push({...item,...(Number.isSafeInteger(item.omzetProduk)?{omzetProduk:Math.round(item.omzetProduk*remainder/item.qty)}:{}),docId:productId,qty:remainder,hpp:Number(item.hpp)||0,nilaiRetur:0,nilaiDiskon:0,biayaMarketplace:0,alasan:reason,tindakLanjut:'Kembali ke stok'});
  }
  const products=new Map();for(const [id,qty]of needs){const p=await transaction.get(db.collection('products').doc(id));if(!p.exists||p.data().userId!==userId)fail(409,'Produk retur tidak ditemukan di Inventaris akun ini.');const stock=Number(p.data().physical_stock??p.data().stokFisik);if(!Number.isSafeInteger(stock)||!Number.isSafeInteger(stock+qty))fail(409,'Stok Inventaris belum valid.');products.set(id,{ref:p.ref,data:p.data(),after:stock+qty});}
  const previous=tx.statusPencairanSebelumRetur||tx.statusPencairan||'Belum Cair';
  const tracking={returnedBySku:totals,returnRevision:(tx.returnRevision||0)+1,partialReturn:partial,returnAfterSettlement:!!(tx.returnAfterSettlement||tx.tanggalPencairan||tx.konfirmasiSuksesCairManual||key(tx.statusPencairan)==='sudahcair'||Number(tx.totalDanaDilepasRincian)>0)};
  const update=partial?{...tracking,returnCompleted:false}:{...tracking,statusPencairan:'Retur/Pengembalian',statusDataMarketplace:'retur',orderOutcome:'returned',returnCompleted:true,returDikonfirmasiManual:true,konfirmasiSuksesCairManual:false,statusPencairanSebelumRetur:previous,tanggalRetur:date,returnCompletedAt:now};
  const record={userId,tanggal:date,createdAt:now,originalTransactionId:snap.id,marketplaceOrderId:tx.marketplaceOrderId||'',channelId:tx.channelId||'',channel:tx.channel||'',sumber:'Penanganan Pesanan',statusRetur:'Retur / Pengembalian',statusPencairanSebelumRetur:previous,items,fullOrderReturn:!partial,stockRestored:true};
  if(cancel&&tx.packageUsed?.length)await require('./supplies.cjs').consume(db,transaction,userId,'undo',[{record:tx}],'Batal · '+tx.marketplaceOrderId);
  if(!cancel&&items.length){
   const returnedItems=items;
   await require('./supplies.cjs').consume(db,transaction,userId,'return',[{record,items:returnedItems,input}],'Retur · '+(tx.marketplaceOrderId||snap.id));
  }
  const stockAfter={};for(const [id,p]of products){transaction.update(p.ref,{physical_stock:p.after,...(Object.hasOwn(p.data,'stokFisik')?{stokFisik:p.after}:{})});stockAfter[id]=p.after;}
  if(cancel){
 const patch={statusPencairan:'Dibatalkan',statusDataMarketplace:'dibatalkan',orderOutcome:'cancelled',cancelledBeforeShipping:true,cancelledAt:now,stockRestored:true,shipmentConfirmed:false};
 transaction.update(txRef,patch);
 return {transaction:{...tx,...patch,id:snap.id},stockAfter,restoredQty:items.reduce((n,i)=>n+i.qty,0)};
}
transaction.update(txRef,update);if(items.length)transaction.set(returnRef,record);
  return {transaction:{...tx,...update,id:snap.id},returnRecord:items.length?{...record,id:returnId}:old.docs[0]?{...old.docs[0].data(),id:old.docs[0].id}:null,stockAfter,restoredQty:items.reduce((sum,item)=>sum+item.qty,0),alreadyReturned:false};
 });
}
module.exports={recordOrderReturn};
