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
 if(!released||released!==order.releaseDate||released>end)throw Error('Tanggal dana dilepas tidak valid atau di luar periode.');
 const ordered=dayKey(t.tanggalPesanan)||dayKey(t.tanggalTerkirim||t.tanggal);
 if(ordered&&ordered>released)throw Error('Dana dilepas sebelum tanggal pesanan.');
 if(t.tanggalDanaDilepas&&dayKey(t.tanggalDanaDilepas)!==released)throw Error('Tanggal dana berbeda dari yang sudah tersimpan.');
 if(order.sourceDate&&order.sourceDate!==released)throw Error('Tanggal cair harus sama dengan tanggal asal. Muat ulang halaman.');
 const items=t.items||[];
 if(!items.length||items.some(i=>!Number.isSafeInteger(Number(i.qty))||Number(i.qty)<=0||!Number.isFinite(Number(i.hpp))||Number(i.hpp)<=0))throw Error('Rincian transaksi atau HPP belum lengkap.');
 const qty=items.reduce((n,i)=>n+Number(i.qty),0),hpp=items.reduce((n,i)=>n+Number(i.qty)*Number(i.hpp),0);
 if(!Number.isSafeInteger(qty)||!Number.isFinite(hpp))throw Error('Jumlah atau HPP tidak valid.');
 const old=Number.isSafeInteger(t.totalDanaDilepasRincian);
 if(old&&t.totalDanaDilepasRincian!==order.net)throw Error('Dana berbeda dari rincian yang telah disimpan; periksa penyesuaian manual.');
 if(Array.isArray(t.rincianPelepasanDana)&&t.rincianPelepasanDana.length&&t.rincianPelepasanDana.reduce((s,i)=>s+Number(i.net),0)!==order.net)throw Error('Dana berbeda dari rincian SKU sebelumnya.');
 if(key(t.statusPencairan)==='sudahcair'&&(t.periodePencairanMulai!==start||t.periodePencairanSelesai!==end))throw Error('Sudah cair pada periode lain atau periode lama belum jelas.');
 if(Number.isFinite(t.penghasilanBersihMarketplace)&&t.penghasilanBersihMarketplace!==order.net)throw Error('Dana berbeda dari penghasilan bersih yang sudah tercatat.');
 const update={...(released<start?{separateReleaseDate:true}:{}),statusPencairan:'Sudah Cair',statusDataMarketplace:'id_sukses_terkonfirmasi',sumberDataKeuangan:'konfirmasi_file_dana_pesanan',tanggalDanaDilepas:released,tanggalPencairan:new Date(released+'T12:00:00+07:00'),periodePencairanMulai:start,periodePencairanSelesai:end,konfirmasiSuksesCairManual:true,totalDanaDilepasRincian:order.net,penghasilanBersihMarketplace:order.net};
 const already=!!t.tanggalDanaDilepas&&old&&key(t.statusPencairan)==='sudahcair'&&t.penghasilanBersihMarketplace===order.net;
 return {t,update,qty,hpp,already};
}
async function settlement({db,userId,input}){
 const channelId=text(input.channelId),platform=input.platform,save=input.action==='settlement_confirm';
 if(input.byOrder!==true)fail(409,'Muat ulang halaman untuk konfirmasi berdasarkan nomor pesanan.');
 if(!userId||!channelId||!['shopee','tiktok'].includes(platform))fail(400,'Pilih toko yang sesuai.');
 if(!Array.isArray(input.orders)||!input.orders.length||input.orders.length>400)fail(400,'Gunakan 1–400 pesanan.');
 const orders=input.orders.map(o=>({orderId:text(o.orderId),net:o.net,releaseDate:text(o.releaseDate)}));
 if(orders.some(o=>!/^[a-z0-9_-]{1,120}$/i.test(o.orderId))||new Set(orders.map(o=>o.orderId.toUpperCase())).size!==orders.length)fail(400,'Nomor pesanan tidak valid atau ganda.');
 const today=dayKey(new Date());
 const work=async tx=>{
  const get=ref=>tx?tx.get(ref):ref.get();
  const settings=await get(db.collection('settings').doc(userId));
  const channel=(settings.data()?.marketplaces||[]).find(m=>String(m.id)===channelId&&(platformOf(m.platform)||platformOf(m.name))===platform);
  if(!channel)fail(400,'Toko tidak sesuai dengan akun.');
  const found=new Map(),ids=[...new Set(orders.flatMap(o=>[o.orderId,o.orderId.toUpperCase(),o.orderId.toLowerCase()]))];
  for(let i=0;i<ids.length;i+=30){
   const snap=await get(db.collection('transactions').where('userId','==',userId).where('marketplaceOrderId','in',ids.slice(i,i+30)));
   for(const d of snap.docs){const t=d.data();if(String(t.channelId)===channelId)found.set(d.id,{...t,id:d.id});}
  }
  const index=new Map();for(const t of found.values()){const k=text(t.marketplaceOrderId).toUpperCase();if(!index.has(k))index.set(k,[]);index.get(k).push(t);}

  const skipped=[],rows=[],issues=[],matched=[];
  for(const o of orders){
   const hits=index.get(o.orderId.toUpperCase())||[];
   const t=hits[0];
   if(hits.length!==1){issues.push({orderId:o.orderId,error:t?'Nomor ganda di toko':'Tidak ditemukan di toko ini'});continue;}
   // An adjustment is independent of physical returns and successful sales.
   if(Number.isSafeInteger(o.net)&&o.net<=0){
    const prev=t.marketplaceAdjustment;
    if(t.deleted||t.isDeleted||t.archived||t.deletedAt||[t.status,t.statusPencairan,t.statusDataMarketplace,t.orderOutcome].some(v=>['deleted','dihapus','void','nonaktif','batal','dibatalkan','cancelled','canceled'].includes(key(v)))){
     issues.push({orderId:o.orderId,error:'Pesanan sudah dihapus atau dibatalkan'});continue;
    }
    if(prev){
     if(prev.net===o.net&&(!o.releaseDate||prev.date===o.releaseDate))skipped.push(o.orderId);
     else issues.push({orderId:o.orderId,error:'Potongan sebelumnya berbeda. Tidak dicatat dua kali.'});
     continue;
    }
    const row={...o,items:[],returned:!!t.returnCompleted};
    if(!o.releaseDate&&!save){rows.push(row);continue;}
    const ordered=dayKey(t.tanggalPesanan)||dayKey(t.tanggalTerkirim||t.tanggal);
    if(!o.releaseDate||dayKey(o.releaseDate)!==o.releaseDate||o.releaseDate>today||ordered>o.releaseDate){
     issues.push({orderId:o.orderId,error:'Periksa tanggal penyesuaian marketplace.'});continue;
    }
    const id='marketplace-adjustment-'+digest([userId,channelId,o.orderId.toUpperCase()]);
    const adj={net:o.net,date:o.releaseDate,expenseId:o.net?id:null};
    matched.push({t,adjustment:adj,update:{marketplaceAdjustment:adj}});
    rows.push(row);continue;
   }
   if(t.konfirmasiSuksesCairManual===true||key(t.statusPencairan)==='sudahcair'||t.settlementBatchId){
    skipped.push(o.orderId);continue;
   }
   if(t.tanggalDanaDilepas||t.tanggalPencairan){issues.push({orderId:o.orderId,error:"Tanggal pencairan sudah tercatat. Periksa status transaksi."});continue;}
   if(bad(t)||t.archived||t.deletedAt||t.stockDeductionApplied===false){
    issues.push({orderId:o.orderId,error:'Pesanan tidak aktif, dibatalkan, diretur, atau stok belum dikonfirmasi'});continue;
   }
   const row={...o,items:(t.items||[]).map(i=>({nama:i.nama||i.sku||'',qty:i.qty,warna:i.warna||'',ukuran:i.ukuran||i.varian||''}))};
   if(!Number.isSafeInteger(o.net)||o.net<0||!o.releaseDate){
    if(save)fail(400,'Lengkapi dana dan tanggal cair setiap pesanan.');
    rows.push(row);continue;
   }
   try{
    if(o.releaseDate>today)throw Error('Tanggal cair tidak boleh di masa depan.');
    const m=match(o,hits,channel,o.releaseDate,o.releaseDate);
    matched.push(m);rows.push({...row,qty:m.qty,hpp:m.hpp});
   }catch(e){issues.push({orderId:o.orderId,error:e.message});}
  }
  if(!save)return {rows,skipped,issues};
  if(skipped.length||issues.length||matched.length!==orders.length)fail(409,issues[0]?.orderId?issues[0].orderId+' · '+issues[0].error:'Riwayat berubah. Periksa ulang daftar agar pesanan tidak dihitung dua kali.');
  const total=orders.reduce((n,o)=>n+o.net,0);
  if(!Number.isSafeInteger(total)||total!==input.officialTotal||input.confirmed!==true)fail(400,'Periksa dan konfirmasi total pesanan baru.');
  const groups=new Map(),keuanganRecords=[],transactions=[];
  for(const m of matched){
   if(m.adjustment){
    const {net,date,expenseId:id}=m.adjustment;
    if(!net)continue;
    if((await get(db.collection('keuangan').doc(id))).exists)fail(409,'Potongan sudah tercatat.');
    const amount=-net;
    keuanganRecords.push({id,userId,channelId:channel.id,channel:channel.name||channelId,
     jenis:'pengeluaran',kategori:'Potongan Marketplace',tipeBiaya:'operasional',
     jumlah:amount,amount,nominal:amount,tanggal:new Date(date+'T12:00:00+07:00'),
     originalTransactionId:m.t.id,marketplaceOrderId:m.t.marketplaceOrderId,
     status:'aktif',sumber:'marketplace_adjustment',catatan:'Potongan marketplace · '+m.t.marketplaceOrderId});
    continue;
   }
   const d=m.update.tanggalDanaDilepas;
   if(!groups.has(d))groups.set(d,[]);
   groups.get(d).push(m);
  }

  for(const [date,group] of groups){
   const id='settled-orders-'+digest([userId,channelId,date,group.map(m=>m.t.id).sort()]);
   const ref=db.collection('keuangan').doc(id);
   if((await get(ref)).exists)fail(409,'Pencairan tersebut sudah tercatat. Periksa kembali riwayat.');
   const amount=group.reduce((n,m)=>n+m.update.totalDanaDilepasRincian,0);
   keuanganRecords.push({id,userId,channelId:channel.id,channel:channel.name,jenis:'pemasukan_lain',kategori:'Penghasilan Marketplace',jumlah:amount,amount,nominal:amount,tanggal:new Date(date+'T12:00:00+07:00'),periodeMulai:date,periodeSelesai:date,settlementBatchId:id,isMarketplaceIncomeReport:true,status:'aktif',sumber:'ringkasan_pencairan_file',catatan:'Dana dilepas untuk '+group.length+' pesanan baru.'});
   for(const m of group)m.update.settlementBatchId=id;
  }
  for(const record of keuanganRecords)tx.set(db.collection('keuangan').doc(record.id),record);
  for(const m of matched){
   tx.update(db.collection('transactions').doc(m.t.id),m.update);
   const t={...m.t,...m.update};
   for(const field of ['tanggal','tanggalTerkirim','shipmentConfirmedAt','createdAt'])if(t[field]?.toDate)t[field]=t[field].toDate();
   transactions.push(t);
  }
  return {transactions,keuanganRecords,count:transactions.length,total};
 };
 return save?db.runTransaction(work):work(null);
}
module.exports={settlement,match};
