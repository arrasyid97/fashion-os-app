'use strict';
const {calendar}=require('./ad-events.cjs');
const analytics=require('./ads-analytics.cjs');
const boostLabel=v=>({on:'Aktif',off:'Nonaktif',na:'Tidak tersedia'})[v]||'Belum dicek';
async function collectAdsReport({all,settingsData,selection,today}){
  const until=selection?selection.date:today;
  if(!until||until>today||selection&&(!selection.channelId||!selection.model||!selection.platform))throw Error('Pilih toko, model dan tanggal yang valid.');
  const performance=[],signals=[],evaluations=[],buyers=[],markers=[],groups=new Map(),dailyRows=[],summaryRows=[],raw=[];
  const ratio=(a,b)=>Number.isFinite(a)&&b>0?a/b:null;
  const pct=(a,b)=>ratio(a,b)===null?null:100*a/b;
  for(const log of all.logs){
   if(log.date>until)continue;
   if(selection&&(log.platform!==selection.platform||String(log.channelId)!==selection.channelId||log.model!==selection.model))continue;
   const key=JSON.stringify([log.platform,String(log.channelId),log.model]);
   if(!groups.has(key))groups.set(key,[]);
   groups.get(key).push(log);
  }
  if(!groups.size)throw Error('Belum ada catatan iklan untuk pilihan ini sampai '+until+'.');
  for(const logs of groups.values()){
   logs.sort((a,b)=>a.date.localeCompare(b.date));
   const {platform,channelId,model}=logs[0],ctx=analytics.adsContext(settingsData,String(channelId),platform);
   const id=[platform==='shopee'?'Shopee':'TikTok',ctx.channel?.name||String(channelId),model];
   const byDate=new Map(logs.map(l=>[l.date,l]));
   for(const l of logs){
    const s=l.settings||{};
    raw.push([...id,l.date,l.spend,l.views,l.clicks,l.cart,l.condition,s.base,s.cap,s.mode,s.roas,s.bepRoas??null,s.rapidBoost,s.target,s.margin,s.lossLimit,s.minTest,s.maxTest,String(channelId),l.exhaustedAt||null]);
   }
   const first=logs[0].date,last=logs[logs.length-1].date;
   if(!ctx.channel||!ctx.models.includes(model)||byDate.size!==logs.length){
    summaryRows.push([...id,first,last,logs.length,'Cek data asli • toko/model tidak aktif atau tanggal ganda']);continue;
   }
   const rows=[];
   const reportRows=all.reports.filter(l=>l.platform===platform);
   for(let end=until;end>=first;){
    const result=analytics.calculateAds({ctx,model,date:end,today,platform,transactions:all.transactions,logRows:logs,reportRows,expenses:all.expenses,exportMarkers:end===until});
    if(end===until){
     const a=analytics.selectGrowth(result.analysis,''),e=a.evaluation,d=e.demand;
     const settings=a.current,review=a.eventReview;
     for(const p of review.periods){
      performance.push([...id,until,p.n,p.coverage,p.regular.orders,p.regular.revenue,p.regular.spend,p.regular.roas,
       p.event.orders,p.event.revenue,p.event.spend,p.event.roas,p.special.orders,p.special.pcs,p.special.revenue,p.orderGrowth,p.roasGrowth]);
     }
     for(const t of review.recent){
      signals.push([...id,t.date,t.at,t.clicks,t.typicalClicks,t.clickChange,t.cpc,t.typical,t.cpcChange,
       t.warning?[t.earlier>=180?'Habis '+t.earlier+' menit lebih awal':'',t.spike?'CPC melonjak':'',t.drop?'Klik turun':''].filter(Boolean).join(' · '):null]);
     }
     evaluations.push([...id,until,e.previousStart,e.end,a.action,a.reason,a.targetGuide?.follow||null,
      platform==='shopee'?boostLabel(e.boost):null,settings.roas,settings.bepRoas,
      e.ready7?a.week.ratio:null,e.ready14?a.previous.ratio:null,a.outlook?.month?.actual??null,
      e.streak,a.roas,a.cap,a.targetGuide?.diagnosis||null,
      review.phase?review.phase.label+' '+review.phase.phase:null,review.note,review.next,review.after,
      /^Uji /.test(a.action)?review.review7:null,/^Uji /.test(a.action)?review.review14:null]);
     if(d){
      const current=a.week,previous=a.previous;
      const spend=current.spend+previous.spend;
      const revenue=d.regularRoas===null?null:current.omzet+previous.omzet;
      buyers.push([...id,e.previousStart,e.end,d.orders,d.known,d.accounts,d.repeat,d.marked,d.qty,d.amount,
       d.pending,d.spike?'Ya':'Tidak',revenue,spend,ratio(revenue,spend),d.regularRoas]);
     }
     for(const m of result.markers)markers.push([...id,m.date,m.order,m.matchedDate?'Cocok dengan pengiriman':'Belum cocok',m.matchedDate]);
    }
    const start=result.rows.reduce((d,r)=>r.date<d?r.date:d,end);
    rows.push(...result.rows.filter(r=>r.date>=first));
    const next=new Date(start+'T00:00:00Z');
    next.setUTCDate(next.getUTCDate()-1);
    end=next.toISOString().slice(0,10);
    await new Promise(resolve=>setTimeout(resolve,0));
   }
   rows.sort((a,b)=>a.date.localeCompare(b.date));
   const recorded=rows.filter(r=>r.logged);
   if(recorded.length!==logs.length)throw Error('Jumlah catatan tidak cocok. Coba muat ulang.');
   const sum=k=>recorded.every(r=>Number.isFinite(r[k]))?recorded.reduce((n,r)=>n+r[k],0):null;
   const spend=sum('totalCost'),clicks=sum('clicks'),qty=sum('qty'),revenue=recorded.some(r=>r.duplicate)?null:sum('omzet');
   summaryRows.push([...id,first,last,logs.length,rows.length-logs.length+' hari belum diisi',spend,sum('views'),clicks,ratio(sum('spend'),clicks),sum('cart'),sum('orderCount'),qty,revenue,ratio(revenue,spend),ratio(spend,qty),sum('pendingQty'),sum('settledQty'),sum('spend'),sum('tax'),sum('admin')]);
   for(const r of rows){
    const s=r.settings,cost=r.logged?r.totalCost:null,usage=r.logged?r.spend:null;
    const status=[!r.logged&&'Belum diisi',r.date===today&&'Hari berjalan',r.pendingQty&&'Belum cair',r.missingPayout&&'Dana belum lengkap',r.missingPriceQty&&'Harga belum lengkap',r.missingCost&&'HPP belum lengkap',r.duplicate&&'Duplikat',r.unresolved&&'Perlu diperiksa',r.shipDateQty&&'Pakai tanggal kirim'].filter(Boolean).join(' • ');
    dailyRows.push([...id,r.date,status||'Tercatat',cost,r.views,r.clicks,ratio(usage,r.clicks),pct(r.clicks,r.views),r.cart,r.orderCount,r.qty,r.omzet,r.duplicate?null:ratio(r.omzet,cost),r.cpo,ratio(cost,r.qty),r.pendingQty,r.settledQty,r.missingCost?null:r.hpp,r.estimatedProfit,r.final&&r.qty&&r.valid?r.profit:null,r.condition,s.base,s.cap,pct(usage,s.cap),s.mode,s.roas,s.bepRoas??null,platform==='shopee'?boostLabel(s.rapidBoost):null,r.expensePosted?r.expenseAmount:null,r.actualCount?r.actualNet:null,r.actualCount,r.exhaustedAt||null,calendar(r.date)?.phase||null,usage,r.logged?r.tax:null,r.logged?r.admin:null]);
   }
  }
  const label=selection?[selection.platform==='shopee'?'Shopee':'TikTok',selection.model].join('-').replace(/[^a-zA-Z0-9_-]+/g,'-').slice(0,90):'Iklan';
  const filename='Fashion-OS-'+label+'-'+until;
  return {performance,signals,evaluations,buyers,markers,groups,dailyRows,summaryRows,raw,until,filename};
}
async function buildAdsBook(options){
  const {X,today,selection}=options;
  const {performance,signals,evaluations,buyers,markers,groups,dailyRows,summaryRows,raw,until,filename}=await collectAdsReport(options);
  const book=X.utils.book_new(),keys=['Platform','Toko','Model'];
  const sheet=(name,head,body)=>{
   const ws=X.utils.aoa_to_sheet([head,...body]);
   ws['!cols']=head.map((h,i)=>({wch:Math.min(60,Math.max(15,h.length+3,...body.slice(0,100).map(row=>String(row[i]??'').length+2)))}));
   ws['!autofilter']={ref:ws['!ref']};
   for(const v of Object.values(ws))if(v.t==='n')v.z=Number.isInteger(v.v)?'#,##0':'#,##0.00';
   X.utils.book_append_sheet(book,ws,name);
  }
  sheet('Ringkasan',[...keys,'Mulai','Catatan terakhir','Hari diisi','Hari belum diisi s.d. '+until,'Total biaya iklan','Tayangan','Klik','CPC','Keranjang','Pesanan','Pcs','Omzet','ROAS setelah biaya','Iklan per pcs','Pcs belum cair','Pcs cair','Pemakaian','PPN 11%','Estimasi admin 1%'],summaryRows);
  sheet('Evaluasi',[...keys,'Tanggal acuan','Awal 14 hari','Akhir hari penuh','Keputusan','Alasan keputusan','Langkah berikutnya','Akselerasi Shopee','Target saat ini','ROAS impas','ROAS 7 hari valid','ROAS 7 hari sebelumnya','ROAS 30 hari','Hari setelan tetap (maks. 14)','Target saran','Batas harian saran','Diagnosis trafik','Event','Arahan event','Tinjau harian','Tinjau setelah event','Uji 7 hari','Uji 14 hari'],evaluations);
  sheet('Reguler dan event',[...keys,'Tanggal acuan','Periode hari','Hari valid','Pesanan reguler','Omzet reguler','Iklan hari biasa','ROAS reguler tanpa event','Pesanan event','Omzet event','Iklan hari event','ROAS event','Pesanan khusus','Pcs khusus','Omzet khusus','Perubahan pesanan reguler per hari (%)','Perubahan ROAS reguler (%)'],performance);
  sheet('Trafik terbaru',[...keys,'Tanggal','Anggaran habis WIB','Klik','Median klik','Perubahan klik (%)','CPC','Median CPC','Perubahan CPC (%)','Peringatan'],signals);
  if(buyers.length)sheet('Pembeli Shopee',[...keys,'Mulai','Sampai','Checkout terkirim','Checkout berkode','Akun unik teridentifikasi','Checkout berulang','Checkout khusus atau terkonsentrasi','Pcs khusus atau terkonsentrasi','Omzet khusus atau terkonsentrasi','Penanda belum cocok','Lonjakan tanpa kode','Omzet 14 hari','Biaya 14 hari','ROAS setelah biaya 14 hari','ROAS reguler 14 hari'],buyers);
  if(markers.length)sheet('Seragaman dan PO',[...keys,'Tanggal ditandai','Nomor pesanan khusus','Status','Tanggal penjualan di evaluasi'],markers);
  sheet('Harian',[...keys,'Tanggal','Status','Total biaya iklan','Tayangan','Klik','CPC','CTR (%)','Keranjang','Pesanan','Pcs','Omzet','ROAS setelah biaya','Iklan per pesanan','Iklan per pcs','Pcs belum cair','Pcs cair','HPP','Estimasi laba','Laba aktual','Kondisi','Anggaran awal','Batas harian','Serapan (%)','Mode','Target ROAS atau ROI','ROAS impas','Akselerasi','Iklan dibukukan','Dana teralokasi','Pesanan teralokasi','Anggaran habis WIB','Fase tanggal kembar','Pemakaian','PPN 11%','Estimasi admin 1%'],dailyRows);
  sheet('Data asli',[...keys,'Tanggal','Pemakaian','Tayangan','Klik','Keranjang','Kondisi','Anggaran awal','Batas harian','Mode','Target ROAS atau ROI','ROAS impas','Kode akselerasi','Target laba per pcs','Margin','Batas rugi','Tes minimum','Tes maksimum','ID toko','Anggaran habis WIB'],raw);
  sheet('Panduan',['Keterangan','Cara membaca laporan Fashion OS'],[
   ['Reguler dan event','Hari H mengikuti tanggal kembar. Pesanan khusus dipisahkan lebih dulu dan belanja iklan tetap pada tanggal asal.'],
   ['Trafik terbaru','Pembanding memakai median minimal 3 hari biasa dalam 7 hari sebelumnya dengan setelan sama. Hari berjalan masih sementara.'],
   ['Tanggal ekspor',today],['Data sampai',until],
   ['Cakupan',selection?'Model dan toko terpilih':'Semua toko dan model Shopee dan TikTok'],
   ['Evaluasi','Saran pada tanggal acuan dari data tersimpan tanpa simulasi stok. Hari berjalan tidak masuk pekan penuh.'],
   ['Pembeli Shopee','14 hari penuh. Akun unik hanya untuk checkout yang memiliki kode pembeli.'],
   ['Checkout berulang','Kode sama pada hari yang sama atau berurutan. Satu checkout bisa masuk beberapa indikator.'],
   ['Khusus atau terkonsentrasi','Penanda manual, checkout berulang atau minimal 5 pcs per akun atau pesanan. Ini indikasi, bukan kepastian seragaman.'],
   ['ROAS reguler','Omzet di luar kelompok khusus atau terkonsentrasi dibagi seluruh biaya iklan 14 hari. Omzet asli tetap utuh.'],
   ['Seragaman dan PO','Hanya nomor yang ditandai manual. Status belum cocok juga bisa berarti batal atau retur.'],
   ['Penanda belum cocok','Jumlah dalam jendela evaluasi termasuk tanggal acuan. Daftar nomor mencakup seluruh riwayat pilihan.'],['Ringkasan','Hanya hari yang diisi, termasuk hari ini jika dicatat.'],
   ['Harian','Sejak catatan pertama tiap model di toko sampai tanggal acuan.'],
   ['Data asli','Semua catatan tersimpan termasuk toko atau model lama.'],
   ['Sel kosong','Tidak tersedia, belum lengkap atau pembagi nol.'],
   ['Mata uang','Semua nominal dalam rupiah. CTR dan serapan dalam persen.'],
   ['ROAS setelah biaya','Omzet terkirim termasuk organik dibagi pemakaian + PPN 11% + estimasi admin 1%. Biaya dibulatkan per hari. CPC dan serapan memakai pemakaian asli.'],
   ['CPC dan CTR','Biaya dibagi klik. CTR adalah klik dibagi tayangan × 100.'],
   ['Estimasi laba','Omzet dikurangi HPP dan iklan sebelum potongan platform.'],
   ['Laba aktual','Dana teralokasi dikurangi HPP dan iklan setelah lengkap.'],
   ['Dana teralokasi','Bisa parsial. Periksa jumlah pesanan dan pcs belum cair.'],
   ['Tanggal','Tanggal pesanan atau tanggal kirim jika tidak tersedia.']
  ]);

  return {book,filename:filename+'.xlsx',count:raw.length,groups:groups.size};
}
module.exports={buildAdsBook,collectAdsReport};
