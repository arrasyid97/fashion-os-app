const {createHash}=require('node:crypto');
const {dayKey}=require('./shopee-ads.cjs');
const text=v=>String(v??'').trim();
const key=v=>text(v).toLowerCase().replace(/[^a-z0-9]/g,'');
const fail=(status,message)=>{throw Object.assign(Error(message),{status});};
const platformOf=v=>/shopee/i.test(v||'')?'shopee':/tiktok|tokopedia/i.test(v||'')?'tiktok':'';
const bad=t=>t.deleted===true||t.isDeleted===true||t.returnCompleted===true||[t.status,t.statusPencairan,t.statusDataMarketplace,t.orderOutcome].some(v=>['deleted','dihapus','void','nonaktif','retur','returpengembalian','dikembalikan','pengembalian','dibatalkan','batal','cancelled','canceled','returned','baranghilang','hilang','lost'].includes(key(v)));
const digest=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
function match(order,hits,channel,start,end){
 if(hits.length!==1)throw Error(hits.length?'ID mempunyai beberapa transaksi/paket; perlu pemeriksaan manual.':'ID tidak ditemukan pada toko ini.');
 const t=hits[0];
 if(bad(t))throw Error('Pesanan retur, hilang, batal atau dihapus.');
 if(t.stockDeductionApplied===false)throw Error('Pengurangan stok belum dipastikan.');
 const released=dayKey(order.releaseDate);
 if(!released||released!==order.releaseDate||released<start||released>end)throw Error('Tanggal dana dilepas tidak valid atau di luar periode.');
 const ordered=dayKey(t.tanggalPesanan)||dayKey(t.tanggalTerkirim||t.tanggal);
 if(ordered&&ordered>released)throw Error('Dana dilepas sebelum tanggal pesanan.');
 if(t.tanggalDanaDilepas&&dayKey(t.tanggalDanaDilepas)!==released)throw Error('Tanggal dana berbeda dari yang sudah tersimpan.');
 const items=t.items||[];
 if(!items.length||items.some(i=>!Number.isSafeInteger(Number(i.qty))||Number(i.qty)<=0||!Number.isFinite(Number(i.hpp))||Number(i.hpp)<=0))throw Error('Rincian transaksi atau HPP belum lengkap.');
 const qty=items.reduce((n,i)=>n+Number(i.qty),0),hpp=items.reduce((n,i)=>n+Number(i.qty)*Number(i.hpp),0);
 if(!Number.isSafeInteger(qty)||!Number.isFinite(hpp))throw Error('Jumlah atau HPP tidak valid.');
 const old=Number.isSafeInteger(t.totalDanaDilepasRincian);
 if(old&&t.totalDanaDilepasRincian!==order.net)throw Error('Dana berbeda dari rincian yang telah disimpan; periksa penyesuaian manual.');
 if(Array.isArray(t.rincianPelepasanDana)&&t.rincianPelepasanDana.length&&t.rincianPelepasanDana.reduce((s,i)=>s+Number(i.net),0)!==order.net)throw Error('Dana berbeda dari rincian SKU sebelumnya.');
 if((key(t.statusPencairan)==='sudahcair'||t.konfirmasiSuksesCairManual===true)&&(dayKey(t.periodePencairanMulai)!==start||dayKey(t.periodePencairanSelesai)!==end))throw Error('Sudah cair pada periode lain atau periode lama belum jelas.');
 if(Number.isFinite(t.penghasilanBersihMarketplace)&&t.penghasilanBersihMarketplace!==order.net)throw Error('Dana berbeda dari penghasilan bersih yang sudah tercatat.');
 const update={statusPencairan:'Sudah Cair',statusDataMarketplace:'id_sukses_terkonfirmasi',sumberDataKeuangan:'konfirmasi_file_dana_pesanan',tanggalDanaDilepas:released,tanggalPencairan:new Date(released+'T12:00:00+07:00'),periodePencairanMulai:start,periodePencairanSelesai:end,konfirmasiSuksesCairManual:true,totalDanaDilepasRincian:order.net,penghasilanBersihMarketplace:order.net};
 const already=!!t.tanggalDanaDilepas&&old&&key(t.statusPencairan)==='sudahcair'&&t.penghasilanBersihMarketplace===order.net;
 return {t,update,qty,hpp,already};
}
async function settlement({db,userId,input}){
 const channelId=text(input.channelId),platform=input.platform,start=dayKey(input.start),end=dayKey(input.end),save=input.action==='settlement_confirm';
 if(!userId||!channelId||!['shopee','tiktok'].includes(platform)||!start||!end||start>end||end>dayKey(new Date()))fail(400,'Toko atau periode pencairan tidak valid.');
 if(!Array.isArray(input.orders)||!input.orders.length||input.orders.length>400)fail(400,'Gunakan 1–400 pesanan per file.');
 const orders=input.orders.map(o=>({orderId:text(o.orderId),net:o.net,releaseDate:text(o.releaseDate)}));
 if(orders.some(o=>!/^[a-z0-9_-]{1,120}$/i.test(o.orderId)||!Number.isSafeInteger(o.net)||o.net<0)||new Set(orders.map(o=>o.orderId.toUpperCase())).size!==orders.length)fail(400,'ID pesanan atau dana tidak valid/duplikat.');
 const total=orders.reduce((n,o)=>n+o.net,0);
 if(!Number.isSafeInteger(total)||total<=0)fail(400,'Total pencairan harus positif.');
 if(save&&(input.officialTotal===''||input.officialTotal===null||input.officialTotal===undefined||Number(input.officialTotal)!==total))fail(400,'Total resmi pencairan tidak sama dengan jumlah rincian.');
 const orderHash=entries=>digest([...entries].sort((a,b)=>a[0].localeCompare(b[0])));
 const work=async tx=>{
  const get=ref=>tx?tx.get(ref):ref.get();
  const settings=await get(db.collection('settings').doc(userId));
  const channel=(settings.data()?.marketplaces||[]).find(m=>String(m.id)===channelId&&platformOf(m.name)===platform);
  if(!channel)fail(400,'Toko tidak sesuai dengan akun.');
  const found=new Map(),ids=[...new Set(orders.flatMap(o=>[o.orderId,o.orderId.toUpperCase(),o.orderId.toLowerCase()]))];
  for(let i=0;i<ids.length;i+=30){
   const snap=await get(db.collection('transactions').where('userId','==',userId).where('marketplaceOrderId','in',ids.slice(i,i+30)));
   for(const d of snap.docs){const t=d.data();if(String(t.channelId)===channelId)found.set(d.id,{...t,id:d.id});}
  }
  const index=new Map();for(const t of found.values()){const k=text(t.marketplaceOrderId).toUpperCase();if(!index.has(k))index.set(k,[]);index.get(k).push(t);}
  const summaries=await get(db.collection('keuangan').where('userId','==',userId).where('channelId','==',channelId));
  const overlaps=summaries.docs.map(d=>({...d.data(),id:d.id})).filter(r=>r.isMarketplaceIncomeReport===true&&r.status!=='nonaktif'&&r.status!=='deleted'&&!r.deleted&&!r.isDeleted).filter(r=>{const a=dayKey(r.periodeMulai)||dayKey(r.tanggal),b=dayKey(r.periodeSelesai)||dayKey(r.tanggal);return !a||!b||a<=end&&b>=start;});
  if(overlaps.length>1)fail(409,'Beberapa ringkasan pencairan lama bertumpang tindih; periksa Keuangan.');
  const old=overlaps[0];
  const periodStart=old?dayKey(old.periodeMulai):start,periodEnd=old?dayKey(old.periodeSelesai):end;
  if(!periodStart||!periodEnd||start<periodStart||end>periodEnd)fail(409,'Pilih rentang yang seluruhnya berada dalam satu periode pencairan. Pisahkan tanggal di luar periode tersebut.');
  const matched=[],rows=orders.map(o=>{try{if(o.releaseDate<start||o.releaseDate>end)throw Error('Tanggal dana dilepas di luar periode impor.');const m=match(o,index.get(o.orderId.toUpperCase())||[],channel,periodStart,periodEnd);matched.push(m);return {orderId:o.orderId,releaseDate:o.releaseDate,net:o.net,qty:m.qty,hpp:m.hpp,already:m.already,items:m.t.items.map(i=>({nama:i.nama||'',sku:i.sku||'',warna:i.warna||i.color||'',ukuran:i.ukuran||i.varian||i.variant||'',qty:i.qty}))};}catch(e){return {orderId:o.orderId,releaseDate:o.releaseDate,net:o.net,error:e.message};}});
  const previous=new Map(),priorIds=new Set();
  const oldTotal=old?Number(old.jumlah??old.amount??old.nominal):0;
  if(old){
   const existing=await get(db.collection('transactions').where('userId','==',userId).where('channelId','==',old.channelId));
   const incoming=new Map(orders.map(o=>[o.orderId.toUpperCase(),o.net]));
   for(const doc of existing.docs){
    const t=doc.data();
    if(dayKey(t.periodePencairanMulai)!==periodStart||dayKey(t.periodePencairanSelesai)!==periodEnd)continue;
    if(key(t.statusPencairan)!=='sudahcair'&&!t.konfirmasiSuksesCairManual&&!t.tanggalDanaDilepas)continue;
    const id=text(t.marketplaceOrderId).toUpperCase();
    if(!id||priorIds.has(id))fail(409,'ID pesanan lama tidak lengkap atau ganda. Periksa riwayat transaksi.');
    const raw=t.totalDanaDilepasRincian??t.penghasilanBersihMarketplace;
    const value=raw==null||raw===''?incoming.get(id):Number(raw);
    if(!Number.isSafeInteger(value)||value<0)fail(409,'Lengkapi rincian dana periode lama sebelum menambah pesanan.');
    previous.set(id,value);priorIds.add(id);
   }
   // Older summaries without per-order metadata can only be restored by an exact replay.
   if(!previous.size&&periodStart===start&&periodEnd===end&&oldTotal===total&&(!old.settlementFileHash||old.settlementFileHash===orderHash(incoming))){
    for(const [id,value] of incoming){previous.set(id,value);priorIds.add(id);}
   }
   if(!previous.size||[...previous.values()].reduce((n,x)=>n+x,0)!==oldTotal||(old.settlementFileHash&&old.settlementFileHash!==orderHash(previous)))fail(409,'Jumlah atau ID pesanan lama tidak cocok dengan ringkasan Keuangan. Tidak ada data yang diubah.');
  }
  let added=0,addedCount=0;
  for(const row of rows){
   if(row.error)continue;
   const id=row.orderId.toUpperCase();
   if(priorIds.has(id)){
    if(previous.get(id)!==row.net)row.error='Dana berbeda dari nominal yang sudah tercatat.';
    else row.already=true;
   }else{
    if(old&&row.already){row.error='Pesanan cair belum cocok dengan riwayat periode.';continue;}
    previous.set(id,row.net);added+=row.net;addedCount++;
   }
  }
  const mergedTotal=oldTotal+added,hash=orderHash(previous);
  if(!Number.isSafeInteger(mergedTotal))fail(400,'Total periode tidak valid.');
  const summary={periodStart,periodEnd,oldTotal,added,addedCount,mergedTotal,orderCount:previous.size};
  if(!save)return {rows,total,summary,previewHash:digest([channelId,start,end,summary,hash,orders])};
  if(input.previewHash&&input.previewHash!==digest([channelId,start,end,summary,hash,orders]))fail(409,'Riwayat berubah. Periksa kembali sebelum menyimpan.');
  if(rows.some(r=>r.error))fail(409,'Perbaiki semua pesanan yang belum cocok sebelum menyimpan.');
  const financeId=old?.id||'marketplace-income-file-'+digest([userId,channelId,start,end]);
  const ref=db.collection('keuangan').doc(financeId);
  const existingFinance=await get(ref);
  if(existingFinance.exists&&existingFinance.data().userId!==userId)fail(403,'Ringkasan bukan milik akun ini.');
  const record={id:financeId,userId,jenis:'pemasukan_lain',kategori:'Penghasilan Marketplace',jumlah:mergedTotal,amount:mergedTotal,nominal:mergedTotal,tanggal:new Date(periodEnd+'T12:00:00+07:00'),periodeMulai:periodStart,periodeSelesai:periodEnd,channel:channel.name,channelId:channel.id,sumber:'ringkasan_pencairan_file',catatan:'Total dana dilepas dari file pesanan, satu kali per toko dan periode.',status:'aktif',isMarketplaceIncomeReport:true,settlementFileHash:hash};
  const transactions=[];
  for(const m of matched){if(m.already)continue;tx.update(db.collection('transactions').doc(m.t.id),m.update);const t={...m.t,...m.update};for(const field of ['tanggal','tanggalTerkirim','shipmentConfirmedAt','createdAt'])if(t[field]?.toDate)t[field]=t[field].toDate();transactions.push(t);}
  if(!old||addedCount||!old.settlementFileHash)tx.set(ref,record,{merge:true});
  return {transactions,keuanganRecord:record,count:orders.length,total,summary};
 };
 return save?db.runTransaction(work):work(null);
}
module.exports={settlement,match};
