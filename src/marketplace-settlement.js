import {dispatchKey,dispatchColor,dispatchSize,dispatchText,dispatchPlatform} from './marketplace-dispatch.js';
const text=dispatchText,key=dispatchKey;
const integer=v=>{if(typeof v==='number')return Number.isSafeInteger(v)?v:null;const s=text(v).replace(/^Rp\s*/i,'');if(!s)return null;const normalized=/^-?[0-9]{1,3}(\.[0-9]{3})+$/.test(s)?s.replace(/\./g,''):/^-?[0-9]{1,3}(,[0-9]{3})+$/.test(s)?s.replace(/,/g,''):s;return /^-?[0-9]+$/.test(normalized)&&Number.isSafeInteger(Number(normalized))?Number(normalized):null;};
const aliases={orderId:['No Pesanan','No. Pesanan','ID Pesanan','Order ID'],sku:['SKU','Seller SKU','Nomor Referensi SKU'],color:['Warna','Color'],size:['Ukuran','Size'],qty:['Qty','Jumlah','Quantity'],net:['Dana Dilepas','Total Penghasilan','Jumlah penyelesaian pembayaran']};
export function parseSettlementWorkbook(workbook,XLSX,channelName){
 const platform=dispatchPlatform(channelName);
 if(!platform)throw Error('Pilih toko Shopee atau TikTok.');
 const wanted=platform==='shopee'?'shopeesiapimpor':'tiktok';
 const tab=workbook.SheetNames.find(n=>key(n)===wanted);
 if(!tab)throw Error('Tab '+(platform==='shopee'?'Shopee Siap Impor':'TikTok')+' tidak ditemukan. Gunakan template Pelepasan Dana Fashion OS.');
 const matrix=n=>XLSX.utils.sheet_to_json(workbook.Sheets[n],{header:1,defval:'',raw:true});
 const table=matrix(tab);
 const cols=row=>Object.fromEntries(Object.entries(aliases).map(([f,a])=>[f,row.findIndex(v=>a.map(key).includes(key(v)))]));
 const h=table.slice(0,10).findIndex(r=>Object.values(cols(r)).every(i=>i>=0));
 if(h<0)throw Error('Judul enam kolom pelepasan dana tidak lengkap.');
 const c=cols(table[h]),groups=new Map(),errors=[];
 let total=0,count=0;
 table.slice(h+1).forEach((r,i)=>{
  if(!r.some(v=>text(v)))return;
  const n=h+i+2,rawId=r[c.orderId],orderId=text(rawId),rawSku=r[c.sku],sku=text(rawSku),color=text(r[c.color]),size=text(r[c.size]),qty=integer(r[c.qty]),net=integer(r[c.net]);
  if(!/^[a-z0-9_-]{1,120}$/i.test(orderId)||typeof rawId==='number'&&(!Number.isSafeInteger(rawId)||Math.abs(rawId)>=1e15)||typeof rawSku==='number'&&(!Number.isSafeInteger(rawSku)||Math.abs(rawSku)>=1e15)||!sku||!color||!size||qty===null||qty<=0||qty>1000000||net===null||net<0){errors.push('Baris '+n+': ID/SKU, warna, ukuran, qty atau dana tidak valid. Dana negatif/retur perlu ditangani terpisah.');return;}
  const id=orderId.toUpperCase();
  if(!groups.has(id))groups.set(id,{orderId,lines:[],net:0,qty:0});
  const g=groups.get(id);g.lines.push({sku,color,size,qty,net});g.qty+=qty;g.net+=net;total+=net;count++;
 });
 if(errors.length)throw Error(errors.slice(0,12).join('\n')+(errors.length>12?'\n'+(errors.length-12)+' masalah lainnya.':''));
 if(!count||count>3000||!Number.isSafeInteger(total))throw Error('Gunakan 1–3.000 baris data yang valid.');
 if(platform==='shopee'){
  const raw=workbook.SheetNames.find(n=>key(n)==='shopee');
  if(raw){
   const source=matrix(raw),header=source.findIndex(r=>r.some(v=>key(v)==='lihatberdasarkan')&&r.some(v=>key(v)==='danadilepas'));
   if(header<0)throw Error('Tab sumber Shopee tidak valid.');
   const typeIndex=source[header].findIndex(v=>key(v)==='lihatberdasarkan'),netIndex=source[header].findIndex(v=>key(v)==='danadilepas');
   let orderTotal=0,skuTotal=0,skuCount=0,orderCount=0;
   for(const r of source.slice(header+1)){const type=key(r[typeIndex]);if(type!=='sku'&&type!=='order')continue;const v=integer(r[netIndex]);if(v===null)throw Error('Dana pada tab sumber Shopee belum valid.');if(type==='order'){orderTotal+=v;orderCount++;}else{skuTotal+=v;skuCount++;}}
   if(skuCount!==count||skuTotal!==total||orderCount&&orderTotal!==total)throw Error('Hasil filter Shopee belum cocok dengan sumber Order/SKU. Periksa rumus dan total pada tab Panduan.');
  }
 }
 return {orders:[...groups.values()],total,count,tab,platform};
}
const badStatus=t=>t.deleted||t.isDeleted||t.returnCompleted||[t.status,t.statusPencairan,t.statusDataMarketplace,t.orderOutcome].some(v=>['deleted','dihapus','void','nonaktif','retur','returpengembalian','dikembalikan','pengembalian','dibatalkan','batal','cancelled','canceled','returned','baranghilang','hilang','lost'].includes(key(v)));
const samePeriod=(t,start,end)=>t.periodePencairanMulai===start&&t.periodePencairanSelesai===end;
const canonical=lines=>JSON.stringify(lines.map(i=>[i.productId,i.sku,i.color,i.size,i.qty,i.net,i.modelId]).sort((a,b)=>JSON.stringify(a).localeCompare(JSON.stringify(b))));
export function matchSettlementOrder(order,transactions,channelId,start,end,noAdsDeduction=false){
 const hits=transactions.filter(t=>text(t.marketplaceOrderId).toUpperCase()===order.orderId.toUpperCase()&&String(t.channelId)===String(channelId));
 if(hits.length!==1)throw Error(hits.length?'ID memiliki beberapa transaksi/paket. Perlu pemeriksaan manual.':'ID tidak ditemukan pada toko ini.');
 const tx=hits[0];
 if(badStatus(tx))throw Error('Pesanan berstatus retur, hilang, batal atau dihapus.');
 const items=tx.items||[];
 if(!items.length)throw Error('Rincian produk transaksi belum tersedia.');
 const mapped=new Map();
 for(const line of order.lines){
  const matching=items.map((item,i)=>({item,i})).filter(({item})=>[item.sku,item.platformSellerSku,item.nama,item.modelName].some(v=>v&&key(v)===key(line.sku))&&dispatchColor(item.warna||item.color)===dispatchColor(line.color)&&dispatchSize(item.ukuran||item.varian||item.variant||item.size)===dispatchSize(line.size));
  if(matching.length!==1)throw Error('SKU/warna/ukuran tidak cocok secara unik: '+[line.sku,line.color,line.size].join(' / '));
  const {item,i}=matching[0];
  const prev=mapped.get(i)||{productId:text(item.docId||item.productId||item.id),sku:text(item.sku||line.sku),color:text(item.warna||item.color),size:text(item.ukuran||item.varian||item.variant||item.size),modelId:text(item.model_id||item.modelId),modelName:text(item.nama||item.modelName),qty:0,net:0};
  prev.qty+=line.qty;prev.net+=line.net;mapped.set(i,prev);
 }
 if(mapped.size!==items.length||items.some((i,k)=>mapped.get(k)?.qty!==Number(i.qty)))throw Error('Qty atau varian belum sama dengan seluruh transaksi. Jangan konfirmasi sebagian pesanan.');
 const details=[...mapped.values()];
 if(details.some(d=>!d.productId||!Number.isSafeInteger(d.net))||details.reduce((s,d)=>s+d.net,0)!==order.net)throw Error('Rincian dana belum valid.');
 const existing=Array.isArray(tx.rincianPelepasanDana)&&tx.rincianPelepasanDana.length>0;
 if(existing&&(!samePeriod(tx,start,end)||canonical(tx.rincianPelepasanDana)!==canonical(details)))throw Error('Rincian pencairan sudah tersimpan dengan periode atau nilai berbeda. Periksa sebelum mengubah data.');
 const settled=key(tx.statusPencairan)==='sudahcair';
 if(settled&&!samePeriod(tx,start,end))throw Error('Pesanan sudah cair pada periode lain atau tanggal lama belum jelas.');
 const update={statusPencairan:'Sudah Cair',statusDataMarketplace:'id_sukses_terkonfirmasi',sumberDataKeuangan:'konfirmasi_file_rincian',tanggalPencairan:new Date(end+'T12:00:00+07:00'),periodePencairanMulai:start,periodePencairanSelesai:end,konfirmasiSuksesCairManual:true,rincianPelepasanDana:details,totalDanaDilepasRincian:order.net,pencairanTanpaPotonganIklan:noAdsDeduction===true||tx.pencairanTanpaPotonganIklan===true};
 return {tx,update,already:existing&&settled&&tx.pencairanTanpaPotonganIklan===update.pencairanTanpaPotonganIklan};
}

export function parseOrderPayoutWorkbook(workbook,XLSX,channelName){
 const platform=dispatchPlatform(channelName);
 if(!platform)throw Error('Pilih toko Shopee atau TikTok.');
 const target=platform==='shopee'?'shopeesiapimpor':'tiktok';
 const tab=workbook.SheetNames.find(n=>key(n)===target);
 if(!tab)throw Error('Tab '+(platform==='shopee'?'Shopee Siap Impor':'TikTok')+' tidak ditemukan.');
 const matrix=n=>XLSX.utils.sheet_to_json(workbook.Sheets[n],{header:1,defval:'',raw:true});
 const read=(table,source=false)=>{
  const headers=table.findIndex(r=>r.some(v=>['nopesanan','idpesanan','orderid'].includes(key(v)))&&r.some(v=>key(v)==='danadilepas'));
  if(headers<0)throw Error('Kolom No Pesanan dan Dana Dilepas wajib ada.');
  const h=table[headers],a=h.findIndex(v=>['nopesanan','idpesanan','orderid'].includes(key(v))),b=h.findIndex(v=>key(v)==='danadilepas'),type=h.findIndex(v=>key(v)==='lihatberdasarkan');
  if(source&&type<0)throw Error('Kolom Lihat berdasarkan pada tab Shopee hilang.');
  const map=new Map();let total=0;
  for(let i=headers+1;i<table.length;i++){
   const r=table[i];if(!r.some(v=>text(v)))continue;
   if(source&&key(r[type])!=='order'){if(key(r[type])!=='sku')throw Error('Baris '+(i+1)+': Lihat berdasarkan harus Order atau SKU.');continue;}
   const id=text(r[a]),net=integer(r[b]);
   if(!/^[a-z0-9_-]{1,120}$/i.test(id)||typeof r[a]==='number'&&(!Number.isSafeInteger(r[a])||Math.abs(r[a])>=1e15)||net===null||net<0)throw Error('Baris '+(i+1)+': nomor pesanan atau dana tidak valid. ID panjang harus teks; retur/dana negatif ditangani terpisah.');
   const k=id.toUpperCase();if(map.has(k))throw Error('Nomor pesanan ganda: '+id+'. Periksa sumber; jangan menjumlahkan duplikat tanpa verifikasi.');
   map.set(k,{orderId:id,net});total+=net;
  }
  if(!map.size||map.size>3000||!Number.isSafeInteger(total))throw Error('Gunakan 1–3.000 pesanan per file.');
  return {map,total};
 };
 const {map,total}=read(matrix(tab));
 if(platform==='shopee'){
  const raw=workbook.SheetNames.find(n=>key(n)==='shopee');
  if(raw){const src=read(matrix(raw),true);if(src.map.size!==map.size||src.total!==total||[...src.map].some(([k,v])=>map.get(k)?.net!==v.net))throw Error('Hasil filter Order tidak cocok dengan sumber Shopee. Buka Google Sheets dan unduh kembali setelah rumus terhitung.');}
 }
 return {orders:[...map.values()],total,tab,platform};
}
export function matchOrderPayout(order,transactions,channelId,start,end,noAdsDeduction=false){
 if(!/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(start)||!/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(end)||start>end)throw Error('Periode pencairan tidak valid.');
 const hits=transactions.filter(t=>text(t.marketplaceOrderId).toUpperCase()===order.orderId.toUpperCase()&&String(t.channelId)===String(channelId));
 if(hits.length!==1)throw Error(hits.length?'ID memiliki beberapa transaksi/paket; perlu pemeriksaan manual.':'ID tidak ditemukan pada toko ini.');
 const tx=hits[0];if(badStatus(tx))throw Error('Pesanan retur, hilang, batal atau dihapus.');
 if(tx.stockDeductionApplied===false)throw Error('Pengurangan stok pesanan belum dipastikan.');
 const items=tx.items||[];if(!items.length||items.some(i=>!Number.isSafeInteger(Number(i.qty))||Number(i.qty)<=0||!Number.isFinite(Number(i.hpp))||Number(i.hpp)<=0))throw Error('Rincian transaksi atau HPP belum lengkap.');
 const qty=items.reduce((n,i)=>n+Number(i.qty),0),hpp=items.reduce((n,i)=>n+Number(i.qty)*Number(i.hpp),0);
 const exists=Number.isSafeInteger(tx.totalDanaDilepasRincian);
 if(exists&&tx.totalDanaDilepasRincian!==order.net)throw Error('Dana berbeda dari rincian yang sudah disimpan. Periksa penyesuaian secara manual.');
 if(Array.isArray(tx.rincianPelepasanDana)&&tx.rincianPelepasanDana.length&&tx.rincianPelepasanDana.reduce((s,i)=>s+Number(i.net),0)!==order.net)throw Error('Dana tidak cocok dengan rincian SKU sebelumnya.');
 if(key(tx.statusPencairan)==='sudahcair'&&!samePeriod(tx,start,end))throw Error('Sudah dikonfirmasi pada periode lain atau periode lama tidak jelas.');
 const update={statusPencairan:'Sudah Cair',statusDataMarketplace:'id_sukses_terkonfirmasi',sumberDataKeuangan:'konfirmasi_file_dana_pesanan',tanggalPencairan:new Date(end+'T12:00:00+07:00'),periodePencairanMulai:start,periodePencairanSelesai:end,konfirmasiSuksesCairManual:true,totalDanaDilepasRincian:order.net,pencairanTanpaPotonganIklan:noAdsDeduction===true||tx.pencairanTanpaPotonganIklan===true};
 return {tx,update,qty,hpp,already:exists&&key(tx.statusPencairan)==='sudahcair'&&tx.pencairanTanpaPotonganIklan===update.pencairanTanpaPotonganIklan};
}
