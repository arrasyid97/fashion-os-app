"use strict";
const {recordOrderReturn}=require('./order-return.cjs');
const LIMIT=100;
const valid=v=>typeof v==='string'&&/^[a-z0-9_-]{3,120}$/i.test(v);
const key=v=>String(v??'').trim().toUpperCase();
const status=v=>String(v??'').trim().toLowerCase().replace(/[^a-z0-9]/g,'');
const fail=(status,message)=>{throw Object.assign(Error(message),{status});};
function bulkEligibility(t){
 if(t.returnCompleted===true)return {status:'already',message:'Retur sudah tercatat; stok tidak ditambah lagi.'};
 const flags=[t.status,t.statusPencairan,t.statusDataMarketplace,t.orderOutcome].map(status);
 if(t.deleted||t.isDeleted||t.archived||t.deletedAt||flags.some(s=>['deleted','dihapus','nonaktif','void','archived','arsip','baranghilang','hilang','lost','dibatalkan','batal','cancelled','canceled'].includes(s)))return {status:'review',message:'Pesanan tidak aktif, hilang atau batal; periksa secara manual.'};
 if(t.stockDeductionApplied!==true)return {status:'review',message:'Pengurangan stok belum terkonfirmasi.'};
 if(!Array.isArray(t.items)||!t.items.length||t.items.some(i=>!i.sku||!Number.isSafeInteger(Number(i.qty))||Number(i.qty)<=0))return {status:'review',message:'SKU atau jumlah produk belum lengkap.'};
 return {status:'ready',message:flags.includes('sudahcair')?'Sudah cair; periksa refund dan pencairan di laporan keuangan.':'Siap diperiksa dan dicatat.'};
}
function normalizeIds(ids){
 if(!Array.isArray(ids)||!ids.length||ids.length>LIMIT||ids.some(v=>!valid(v)))fail(400,'Masukkan 1–100 nomor pesanan lengkap yang valid.');
 const unique=new Map();for(const v of ids)if(!unique.has(key(v)))unique.set(key(v),v);
 return [...unique.values()];
}
async function previewBulkReturns({db,userId,input}){
 if(!userId)fail(401,'Silakan masuk kembali.');
 const ids=normalizeIds(input.orderIds);
 const variants=[...new Set(ids.flatMap(v=>[v,v.toUpperCase(),v.toLowerCase()]))];
 const found=new Map();
 for(let i=0;i<variants.length;i+=30){
  const snap=await db.collection('transactions').where('userId','==',userId).where('marketplaceOrderId','in',variants.slice(i,i+30)).get();
  for(const d of snap.docs){
   const t=d.data();if(t.userId!==userId)continue;
   const k=key(t.marketplaceOrderId);if(!found.has(k))found.set(k,new Map());found.get(k).set(d.id,{...t,id:d.id});
  }
 }
 return {rows:ids.map(orderId=>{
  const hits=[...(found.get(key(orderId))?.values()||[])];
  if(!hits.length)return {orderId,status:'missing',message:'ID lengkap tidak ditemukan pada akun ini.'};
  if(hits.length!==1)return {orderId,status:'ambiguous',message:'ID cocok dengan beberapa transaksi/paket. Gunakan pencarian satuan dan periksa toko yang benar.'};
  const t=hits[0],eligibility=bulkEligibility(t);
  return {orderId,transactionId:t.id,channel:t.channel||'',channelId:String(t.channelId||''),qty:(t.items||[]).reduce((n,i)=>n+(Number(i.qty)||0),0),items:(t.items||[]).map(i=>({sku:i.sku||'',nama:i.nama||'',warna:i.warna||'',ukuran:i.ukuran||i.varian||'',qty:i.qty})),...eligibility};
 })};
}
async function saveBulkReturn({db,userId,input}){
 if(!userId||!valid(input.orderId)||typeof input.channelId!=='string')fail(400,'ID atau toko pesanan tidak valid.');
 // Reuse the same atomic stock/return transaction and its deterministic return ID.
 return recordOrderReturn({db,userId,input:{...input,bulkGuard:{orderId:input.orderId,channelId:input.channelId}}});
}
module.exports={previewBulkReturns,saveBulkReturn,bulkEligibility,normalizeIds};
