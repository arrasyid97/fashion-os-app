'use strict';
const num=n=>Number(n).toLocaleString('id-ID',{maximumFractionDigits:4});
const rp=n=>n==null?'—':'Rp'+num(n);
const count=n=>num(n)+' pcs';
const join=(...values)=>values.filter(Boolean).join(' · ');
const card=(title,...lines)=>({title,lines:lines.filter(Boolean)});
const section=(title,items)=>({title,items});
function required(value){
 if(value==null||String(value).trim()===''||!Number.isFinite(Number(value)))throw Error('Ada nominal atau jumlah yang belum valid. Laporan tidak dibuat.');
 return Number(value);
}
function period(key,a,b,m,y,n,z){
 const names={today:'Hari ini',last_7_days:'7 hari terakhir',last_30_days:'30 hari terakhir',this_year:'Tahun ini',all_time:'Semua periode'};
 if(names[key])return names[key];
 if(key==='by_date_range'&&a&&b&&a<=b)return a+' s.d. '+b;
 if(key==='by_month_range'&&m>=1&&m<=12&&n>=1&&n<=12&&y>0&&z>0&&y*12+Number(m)<=z*12+Number(n))return m+'/'+y+' s.d. '+n+'/'+z;
 if(key==='by_year_range'&&y>0&&Number(y)<=Number(z))return y+' s.d. '+z;
 throw Error('Lengkapi periode awal dan akhir yang valid.');
}
function finance(data,title,scope,cash){
 const dates=new Intl.DateTimeFormat('id-ID',{day:'numeric',month:'short',year:'numeric'});
 const groups=new Map();
 let incoming=0,outgoing=0;
 const rows=data.map(r=>{
  const date=new Date(r.tanggal?.seconds!=null?r.tanggal.seconds*1000:r.tanggal);
  if(r.tanggal==null||!Number.isFinite(+date))throw Error('Tanggal transaksi belum valid.');
  const amount=required(r.jumlah??r.amount),income=r.jenis==='pemasukan_lain';
  if(income)incoming+=amount;else outgoing+=amount;
  const category=r.kategori||r.tipe||'Tanpa kategori',direction=income?'Masuk':'Keluar';
  const key=join(direction,category);
  if(!groups.has(key))groups.set(key,{sum:0,n:0});
  const g=groups.get(key);g.sum+=amount;g.n++;
  return {date,item:card(join(dates.format(date),category),direction+'   '+rp(amount),r.catatan)};
 }).sort((a,b)=>b.date-a.date);
 if(!rows.length)throw Error('Tidak ada transaksi untuk pilihan ini.');
 if(cash&&(cash.totalIncome!==incoming||cash.totalOutflow!==outgoing||cash.netCashFlow!==incoming-outgoing))throw Error('Ringkasan berubah. Muat ulang Keuangan.');
 const metrics=cash?[['Arus kas bersih',rp(cash.netCashFlow)],['Uang masuk',rp(incoming)],['Uang keluar',rp(outgoing)],['Operasional',rp(cash.operatingOutflow)],['Biaya produksi',rp(cash.productionOutflow)],['Transfer kemitraan',rp(cash.partnershipOutflow)]]:
 [['Total '+title.toLowerCase(),rp(incoming+outgoing)],['Transaksi',num(rows.length)],['Kategori',num(groups.size)]];
 return {title,scope,metrics,note:join(dates.format(rows[rows.length-1].date)+' – '+dates.format(rows[0].date),cash&&num(rows.length)+' transaksi',cash&&'Setoran modal termasuk uang masuk. Arus kas berbeda dari laba.'),
 sections:[section('Per kategori',[...groups].sort((a,b)=>b[1].sum-a[1].sum).map(([key,g])=>card(key,join(rp(g.sum),num(g.n)+' transaksi')))),section('Riwayat transaksi',rows.map(r=>r.item))]};
}
function inventory(groups,search,status,all){
 const {totals}=require('./inventory-value.cjs');
 const rows=groups.flatMap(g=>g.variants);
 const selected=totals(rows);
 const {qty,value,missing,variants}=selected;
 const full=all||selected;
 const filtered=!!String(search||'').trim()||!!status&&status!=='all';
 const ids=rows.map(p=>p.docId).filter(Boolean);
 if(new Set(ids).size!==ids.length||(!filtered&&(variants!==full.variants||qty!==full.qty||Math.round(value)!==Math.round(full.value))))
  throw Error('Rincian belum sesuai dengan total stok. Muat ulang Inventaris.');
 let negative=0,zero=0;
 const sections=groups.map(g=>{
  const items=g.variants.map(p=>{
   const q=required(p.stokFisik),hpp=required(p.hpp||0);
   if(q<0)negative++;if(!q)zero++;
   return card(join(g.namaModel||p.nama,p.warna,p.varian),join(count(q),q<0?'Stok minus':!q?'Habis':'',hpp?'HPP '+rp(hpp):'HPP belum diisi'),hpp?'Nilai stok '+rp(q*hpp):null,p.sku&&'SKU '+p.sku);
  });
  return section(join(g.namaModel,count(g.totalStock),rp(g.totalNilaiStok)),items.length?items:[card('Belum ada varian')]);
 });
 return {title:'Inventaris',scope:join(search&&'Cari '+search,status&&status!=='all'?'Stok '+status:'Semua status',num(groups.length)+' grup model'),
 metrics:[['Nilai stok model aktif',rp(full.value)],...(filtered?[['Subtotal filter',rp(value)],['Stok hasil filter',count(qty)]]:[['Stok bersih',count(qty)]]),['Varian',num(variants)],['Stok nol',num(zero)],['Stok minus',num(negative)],['Tanpa HPP',num(missing)]],
 note:join(filtered&&'Rincian hanya mencakup varian hasil filter.', 'Hanya model aktif di Pengaturan. Stok minus mengurangi nilai. Varian tanpa HPP bernilai nol.'),sections};
}
function prices(rows,channels,scope){
 let missing=0,incomplete=0;
 const groups=new Map();
 const money=v=>Number(v)>0?rp(required(v)):'Belum diisi';
 for(const p of rows){
  if(!(Number(p.hpp)>0))missing++;
  if(channels.some(c=>!(Number(p.hargaJual?.[c.id])>0)))incomplete++;
  if(!groups.has(p.model))groups.set(p.model,[]);
  groups.get(p.model).push(card(join(p.color,p.size)||p.model,'HPP per pcs   '+money(p.hpp),p.sku&&'SKU '+p.sku,...channels.map(c=>(c.name||c.id)+'   '+money(p.hargaJual?.[c.id]))));
 }
 return {title:'Harga & HPP',scope,metrics:[['Varian',num(rows.length)],['Model',num(groups.size)],['Toko',num(channels.length)],['HPP belum diisi',num(missing)],['Harga belum lengkap',num(incomplete)]],
 note:'Harga tersimpan per pcs untuk semua halaman hasil filter. Draf dan model tersembunyi tidak disertakan.',
 sections:[...groups].map(([name,items])=>section(name,items))};
}
function production({report,finished=[],detail,losses,scope,totals}){
 const t=report.totals;
 return {title:'Produksi',scope,metrics:[['Sedang dijahit',count(t.open)],['Lolos QC',count(t.good)],['Tidak lolos QC',count(t.reject)],['Jasa potong',rp(t.cut)],['Jahit dan maklun',rp(t.sew)],['Sudah dibayar',rp(t.paid)],['Belum dibayar',rp(t.due)],['Potongan utama',num(totals.main)+' set'],['Panel',num(totals.panel)+' set']],
 note:join('Proses mencakup seluruh pekerjaan terbuka. Hasil QC dan biaya mengikuti periode.',t.unknown&&t.unknown+' tarif belum tercatat. Total jasa sementara.'),
 sections:[
 section('Upah pekerja',report.fees.map(f=>card(join(f.role,f.worker||'Tanpa nama'),join('Jasa '+rp(f.total),f.unknown&&f.unknown+' tarif kosong'),join('Dibayar '+rp(f.paid),'Sisa '+rp(f.due)),[...f.dates].join(', ')))),
 section('Dalam proses',report.jobs.filter(j=>j.open).map(j=>card(j.label,join(count(j.qty),j.worker,j.workDate),j.id&&'Batch '+j.id,j.suggestedLaborRate!=null&&'Estimasi jasa '+rp(j.qty*j.suggestedLaborRate)))),
 section('Batch selesai',finished.map(x=>card(join(x.model,x.color,x.size),join(x.finishedDate,x.worker),join('Lolos '+count(x.good),'Gagal '+count(x.reject)),join('Modal '+rp(x.totalCost),'HPP / pcs '+rp(x.hpp)),x.sku&&'SKU '+x.sku))),
 section('Hasil per varian',report.models.map(m=>card(m.label,join('Utama '+m.main,'Panel '+m.panel,'Diserahkan '+m.sent),join('Proses '+m.open,'Lolos '+m.good,'Gagal '+m.reject)))),
 section('Kegiatan dalam periode',detail.map(x=>card(join(x.day,x.roleLabel),join(x.model,x.color,x.size),join(x.worker,x.roleLabel==='Setoran / QC'?'Lolos '+count(x.good)+' · Gagal '+count(x.reject):num(x.output)+(x.roleLabel.startsWith('Potong')?' set':' pcs'),x.amount!=null&&'Jasa '+rp(x.amount)),join(x.fabric,x.measure?.totalCm&&num(x.measure.totalCm)+' cm',x.measure?.cost!=null&&'Kain '+rp(x.measure.cost))))),
 section('Cacat per tanggal dan model · '+rp(losses.reduce((n,x)=>n+required(x.cost),0)),losses.map(x=>card(join(x.date,x.model,x.color,x.size),join(x.fabric,x.part,num(x.cm)+' cm',rp(x.cost)))))]};
}
module.exports={period,finance,inventory,prices,production};
