'use strict';
function readBep(value){
 if(value==null||String(value).trim()==='')return null;
 if(!['number','string'].includes(typeof value))return NaN;
 const s=String(value).trim().replace(',','.');
 if(!/^(?:\d+|\d*\.\d{1,2})$/.test(s))return NaN;
 const n=Number(s);
 return n>0&&n<=1000?n:NaN;
}
function compare(row,threshold,target){
 const bep=readBep(threshold);
 if(!Number.isFinite(bep))return null;
 const ready=row&&row.logged!==false&&!row.duplicate&&!row.proxyQty&&!row.missingPriceQty&&
  (row.days==null||row.days===7)&&Number.isFinite(row.omzet)&&Number.isFinite(row.spend)&&row.spend>0;
 const active=Number.isFinite(target)&&target>0?target:null;
 if(!ready)return {bep,target:active,state:'waiting',label:'Data belum cukup',actual:null};
 const actual=row.omzet/row.spend;
 const delta=row.omzet*100-Math.round(bep*100)*row.spend;
 const reached=active!==null&&row.omzet*100>=Math.round(active*100)*row.spend;
 const state=delta<0?'below':delta===0?'even':active===null?'above':reached?'target':'between';
 const label={below:'Di bawah impas',even:'Tepat impas',above:'Di atas impas',target:'Di atas impas · target tercapai',between:'Di atas impas · target belum tercapai'}[state];
 return {bep,target:active,actual,state,label,shortfall:Math.max(0,Math.ceil(-delta/100)),reached};
}
function evaluate(result,platform){
 const base=result.current;
 if(!base)return result;
 const target=(platform==='shopee'?base.rapidBoost!=='na':base.mode!=='max')?base.roas:null;
 const metric=compare(result.week,base.bepRoas,target);
 if(!metric)return result;
 const out={...result,breakEven:metric};
 const unsafe=metric.target!==null&&metric.target<=metric.bep;
 const weak=['below','even','between','waiting'].includes(metric.state);
 const lowering=Number.isFinite(result.roas)&&result.roas<=metric.bep&&result.roas!==base.roas;
 const prevent=weak||unsafe||lowering;
 if(!prevent)return out;
 const rising=result.growth||result.choice||result.cap>base.cap||result.base>base.base;
 out.growth=null;out.choice=null;out.trial=null;
 if(lowering)out.roas=base.roas;
 if(rising&&result.cap>=base.cap){out.cap=base.cap;out.base=base.base;}
 // Retain stricter stop/loss checks and never override a budget cut.
 if(result.cap<base.cap||/jeda|risiko|periksa batas|batas tes/i.test(result.action))return out;
 if(!result.evaluation?.ready7||metric.state==='waiting'){
  if(rising){out.action='Tunggu data lengkap';out.reason='Periksa omzet dan biaya tujuh hari sebelum menambah anggaran.';}
  return out;
 }
 if(lowering||weak||unsafe)out.roas=base.roas;
 if(metric.state==='below'){
  out.action='Tahan kenaikan anggaran';
  out.reason='ROAS tujuh hari di bawah impas. Periksa biaya per pesanan dan konversi sebelum menambah biaya.';
 }else if(metric.state==='even'){
  out.action='Pertahankan anggaran';
  out.reason='ROAS baru mencapai titik impas. Pantau biaya per pesanan sebelum menaikkan anggaran.';
 }else if(unsafe||lowering){
  out.action='Tinjau target iklan';
  out.reason='Pilih target di atas ROAS impas agar ada ruang laba.';
 }else if(metric.state==='between'){
  out.action='Pertahankan anggaran';
  out.reason='ROAS sudah melewati impas tetapi belum mencapai target. Perbaiki konversi dan pantau laba per pcs.';
 }
 return out;
}
module.exports={readBep,compare,evaluate:strategy};

// Compare equal, completed windows against today's chosen business threshold.
function outlook(days,threshold,target,ready7,ready14){
 const bep=readBep(threshold);
 if(!Number.isFinite(bep))return null;
 const measure=(start,n)=>{
  const rows=days.slice(start,start+n),valid=rows.filter(Boolean);
  const spend=valid.reduce((v,r)=>v+r.spend,0);
  const omzet=valid.reduce((v,r)=>v+r.omzet,0);
  return {...compare({spend,omzet,logged:valid.length===n},bep,target),valid:valid.length,n};
 };
 const week=measure(0,7),prior=measure(7,7),fortnight=measure(0,14),month=measure(0,30),older=measure(30,30);
 const change=(a,b)=>a.actual!==null&&b.actual>0?100*(a.actual/b.actual-1):null;
 const trend=change(week,prior),longTrend=change(month,older);
 const weak=r=>['below','even'].includes(r.state);
 let next;
 if(week.valid===7&&week.actual===null)next='Belum ada biaya iklan selama tujuh hari. Periksa apakah iklan aktif dan anggaran terserap.';
 else if(!ready7||week.actual===null)next='Lengkapi tujuh hari penuh dengan setelan tetap. Cek biaya, omzet dan kondisi iklan yang belum tercatat.';
 else if(weak(week)&&weak(prior))next='Dua pekan belum melewati impas. Periksa batas rugi hari ini. Bandingkan biaya per pesanan dan konversi sebelum melanjutkan uji.';
 else if(weak(week))next='Cek biaya per pesanan dan konversi hari ini. Pantau setiap hari sampai ROAS kembali di atas impas.';
 else if(!ready14||prior.actual===null)next='Kumpulkan dua pekan yang bisa dibandingkan sebelum menguji kenaikan anggaran.';
 else if(weak(prior)||weak(month))next='Pemulihan perlu dikonfirmasi. Tunggu sampai kedua pekan dan tren 30 hari yang lengkap melewati impas.';
 else if(week.target!==null&&week.target<=bep)next='Tinjau target sebelum menguji anggaran. Target saat ini belum memberi ruang di atas impas.';
 else if(trend<0)next='ROAS melemah. Bandingkan biaya per klik dan pesanan per klik antarminggu untuk mencari penyebabnya.';
 else if(week.state==='between')next='Uji satu perubahan pada materi atau penawaran selama tujuh hari. Pantau selisih terhadap target.';
 else if(longTrend<0)next='Hasil mingguan membaik atau stabil, tetapi ROAS 30 hari turun. Periksa sisa per pcs sebelum memperbesar uji.';
 else next='Pantau sisa per pcs dan stok. Setelah satu perubahan, ukur tujuh hari penuh dan bandingkan dengan pekan sebelumnya.';
 return {week,prior,fortnight,month,older,trend,longTrend,next,ready14};
}
function growthBlock(plan,percent,omzet,cap){
 if(!plan)return null;
 const {week,prior,month,trend,longTrend,ready14}=plan;
 if(!ready14||prior.actual===null||week.actual===null)return 'Dua pekan belum lengkap';
 if(prior.actual<=week.bep||week.actual<=week.bep)return 'Kedua pekan harus melewati impas';
 if(month.actual!==null&&month.actual<=week.bep)return 'ROAS 30 hari belum melewati impas';
 const simulated=compare({omzet,spend:7*cap},week.bep,week.target);
 if(!['above','target'].includes(simulated.state))return 'ROAS saat anggaran habis belum melewati impas atau belum mencapai target';
 if(percent>=20&&(trend<0||prior.state==='between'||longTrend<0))return 'Tren melemah atau pekan sebelumnya belum mencapai target';
 if(percent>=30&&(month.actual===null||month.state==='between'))return 'Perlu 30 hari lengkap di atas impas dan memenuhi target jika ada';
 return null;
}
module.exports.outlook=outlook;
module.exports.growthBlock=growthBlock;

// Only compare the same model and store over completed days supplied by the engine.
function funnel(rows,review,shopee){
 if(!review.ready14)return null;
 const stats=(start,end)=>{
  const days=rows.filter(r=>r.date>=start&&r.date<=end);
  if(days.length!==7||days.some(r=>![r.views,r.clicks,r.orderCount].every(n=>Number.isFinite(n)&&n>=0)))return null;
  const sum=k=>days.reduce((n,r)=>n+r[k],0);
  const views=sum('views'),clicks=sum('clicks');
  if(views<clicks||clicks<30)return null;
  return {ctr:clicks/views,cpc:days.reduce((n,r)=>n+(r.rawSpend??r.spend),0)/clicks,orders:sum('orderCount')/clicks};
 };
 const a=stats(review.start,review.end),b=stats(review.previousStart,review.previousEnd);
 if(!a||!b)return null;
 if(a.orders<b.orders*.8)return 'Pesanan toko per klik turun lebih dari 20%. '+(shopee?'Bandingkan stok ukuran dan performa halaman produk.':'Cocokkan isi video dengan produk dan stok di keranjang.');
 if(a.ctr<b.ctr*.8)return 'Rasio klik turun lebih dari 20%. '+(shopee?'Uji satu foto utama atau judul produk.':'Uji pembuka video baru dan pantau klik produk.');
 if(a.cpc>b.cpc*1.2)return 'Biaya per klik naik lebih dari 20%. '+(shopee?'Bandingkan hari promo dengan hari biasa.':'Bandingkan biaya klik antarkonten di TikTok.');
 return null;
}

function strategy(raw,platform,rows){
 const out={...evaluate(raw,platform)};
 const {current:s,evaluation:e,week:a,previous:b,outlook:p}=out;
 if(!e||!s||!rows)return out;
 const shopee=platform==='shopee',boost=shopee&&e.boost==='on';
 const manual=shopee?e.boost!=='na':s.mode!=='max';
 const target=manual&&s.roas>0?s.roas:null;
 const known=!shopee||e.boost!=='unknown';
 const stable=e.ready14&&rows.filter(r=>r.date>=e.previousStart&&r.date<=e.end).every(r=>{
  const t=r.settings;
  return t.cap===s.cap&&t.base===s.base&&t.roas===s.roas&&
   (shopee?(t.rapidBoost||'unknown')===e.boost:(t.mode||'target')===(s.mode||'target'));
 });
 const sampleReady=e.ready14&&[a,b].every(w=>w.scored&&w.orders>=5&&w.spend>0&&w.qty>=5&&w.positiveDays>=3&&w.omzet>0);
 const factor=boost ? 0.7 : 1;
 const bep=p?.week.bep;
 // Maximum spend preserving the chosen rupiah margin at observed volume.
 const room=w=>w.signal+w.spend-s.target*w.qty;
 const viable=sampleReady&&[a,b].every(w=>room(w)>0);
 const required=viable?Math.max(a.omzet/room(a),b.omzet/room(b)):null;
 const floorFor=f=>Math.max(Math.floor(bep*100/f+1e-8)+1,Math.ceil((required||0)*100/f-1e-8))/100;
 const floor=manual&&known&&bep&&viable&&stable?floorFor(factor):null;
 const fortnight=rows.filter(r=>r.date>=e.previousStart&&r.date<=e.end);
 const clicks=after=>fortnight.reduce((n,r)=>n+((r.date>=e.start)===after?r.clicks:0),0);
 const traffic=stable&&fortnight.every(r=>Number.isFinite(r.clicks)&&r.clicks>=0)&&clicks(false)>=30
  ?100*(clicks(true)/clicks(false)-1):null;
 const guide=out.targetGuide={
  traffic,
  target,boostLow:boost&&target?target*factor:null,floor,
  diagnosis:stable?funnel(rows,e,shopee):null,
  change:e.ready14&&b.qty?100*(a.qty/b.qty-1):null,
  costChange:e.ready14&&b.cpa>0&&a.cpa!=null?100*(a.cpa/b.cpa-1):null,
  stable,sampleReady,estimated:e.estimated,
  orders:e.ready14?[b.orders,a.orders]:null,
  cpo:e.ready14&&b.cpo>0&&a.cpo!=null?100*(a.cpo/b.cpo-1):null,
  follow:'Uji satu perubahan selama 7 hari penuh. Bandingkan pcs, biaya per pcs dan sisa setelah iklan. Cek batas rugi setiap hari.'
 };
 const hold=(action,reason)=>{
  Object.assign(out,{action,reason,roas:s.roas,cap:Math.min(out.cap,s.cap),base:Math.min(out.base,s.base),growth:null,trial:null,choice:null});
  return out;
 };
 const stop=(action,reason)=>{
  guide.paused=true;
  guide.follow='Jangan tambah anggaran atau lanjutkan uji otomatis. Bandingkan biaya iklan dengan hasil pesanan terkirim.';
  return hold(action,reason);
 };
 if(/Jeda|risiko|batas tes/i.test(raw.action)||/Batas biaya tes tercapai/.test(raw.reason))
  return stop(raw.action,raw.reason);
 const losses=e.ready14&&[a,b].every(w=>w.scored&&w.spend>0&&w.signal<0);
 const safeTest=shopee&&target&&known&&stable&&sampleReady&&bep&&!out.alert&&!out.utilization[1].over&&
  [a,b].every(w=>w.orders>=5&&w.cpo>0&&w.serapan>=.5&&w.signal>-s.lossLimit);
 const change=(next,why)=>{
  hold(next>target?'Uji naikkan Target ROAS':'Uji kembali target sebelumnya',why);
  out.roas=next;
  guide.follow='Pertahankan anggaran dan akselerasi. Cek pesanan hari ke-7. Nilai pesanan dan sisa setelah iklan pada hari ke-14. Jeda lebih awal jika batas rugi tercapai.';
  return out;
 };
 const up=pct=>Math.floor(target*(100+pct)+1e-8)/100;
 if(losses){
  const needed=Math.max(...[a,b].map(w=>-w.signal/w.spend*100));
  guide.saving=Math.ceil(needed*10)/10;
  const recentRaise=rows.some(r=>r.date<=e.end&&Date.parse(e.end)-Date.parse(r.date)<30*86400000&&
   r.logged&&r.settings?.roas>0&&r.settings.roas<target);
  if(safeTest&&!recentRaise&&!e.baseline&&needed<=5&&a.orders>=b.orders&&a.cpo>=b.cpo&&a.signal<=b.signal&&
    a.signal+b.signal>-s.lossLimit&&!boost&&up(5)>target&&up(5)<=1000&&up(5)>bep&&
    !guide.diagnosis&&p.month.actual!==null&&p.month.actual>bep)
   return change(up(5),'Rugi ringan dua pekan, biaya per pesanan tidak turun dan ROAS 30 hari masih di atas impas. Uji sekali untuk membatasi biaya. Jika masih rugi, jeda.');
  return stop('Jeda dan evaluasi','Hasil dua pekan di bawah impas. Jangan menambah biaya untuk mengejar pesanan.');
 }
 if(shopee&&target&&!stable&&out.roas!==target)
  return hold('Pertahankan target selama pengamatan','Setelan berubah atau hari penuh belum cukup untuk menilai pengaruh target.');
 if(out.cap<s.cap)return out;
 if(shopee&&target&&stable&&sampleReady&&e.baseline&&a.signal<0&&e.baseline.target<target)
  return stop('Jeda dan evaluasi','Setelah target dinaikkan, pekan terakhir masih rugi. Jangan menaikkan target lagi.');
 if(!e.ready14)guide.follow='Pantau pesanan dan batas rugi setiap hari. Jangan tambah anggaran dulu.';
 const changing=out.roas!==s.roas;
 const expanding=out.growth||out.cap>s.cap||/aktifkan .*akselerasi/.test(out.action);
 const weakMonth=p?.month.actual!=null&&p.month.actual<=bep;
 const weakening=p?.longTrend<0&&p.trend<0;
 if(out.alert&&(changing||expanding))return hold('Tahan perubahan',out.alert);
 if(!bep&&(changing||expanding))return hold('Tahan perubahan','Isi ROAS impas sebelum menguji target atau tambahan biaya.');
 if(!e.ready7||!bep)return out;
 if(e.estimated&&[a,b].some(w=>w.actualComplete&&w.profit<0)&&raw.action!=='Uji matikan akselerasi')
  return hold('Tahan tambahan biaya','Satu pekan sudah menunjukkan kerugian aktual. Jangan memperbesar jangkauan meski estimasi pekan lain positif.');

 if(raw.action==='Uji matikan akselerasi'){
  guide.follow='Pertahankan target dan anggaran. Setelah 7 hari nonaktif, bandingkan pesanan, biaya per pesanan dan sisa setelah iklan dengan pekan aktif.';
  return hold(raw.action,raw.reason);
 }
 if(/aktifkan .*akselerasi/.test(out.action))guide.follow='Pertahankan target dan anggaran. Bandingkan 7 hari aktif dengan pekan nonaktif. Matikan kembali jika biaya per pesanan naik tanpa pertumbuhan dan sisa ikut turun.';
 if(stable&&[p.week,p.prior].every(w=>w.actual!=null&&w.actual<=bep)&&!sampleReady){
  const recovering=p.trend>0&&a.qty>b.qty&&a.cpa!=null&&a.cpa<=b.cpa;
  if(!recovering)guide.follow='Cek data pesanan dan margin sebelum melanjutkan.';
  return hold(recovering?'Pantau pemulihan tanpa tambahan biaya':'Jeda dan cek pesanan',
   recovering?'Pcs dan ROAS membaik, tetapi dua pekan belum melewati impas. Tetap patuhi batas rugi.':'Dua pekan belum melewati impas. Data laba atau sampel penjualan belum cukup. Jangan tambah dana.');
 }
 if(shopee&&target&&known&&stable&&sampleReady&&!out.alert&&!out.utilization[1].over){
  const old=e.baseline;
  if(old&&old.scored&&old.orders>=5&&old.signal>0&&old.spend>0){
   const lost=old.target<target&&[a,b].every(w=>w.orders<=old.orders*.9&&w.signal<old.signal);
   const wasted=old.target>target&&[a,b].every(w=>w.cpo>old.cpo*1.1&&w.signal<old.signal&&w.orders<=old.orders);
   if((lost||wasted)&&old.target*factor>bep&&old.unit>=s.target&&old.target<=1000&&
      (wasted||viable&&old.target>=floorFor(factor)&&!weakMonth&&!weakening&&a.signal>0&&b.signal>0))
    return change(old.target,lost?'Sesudah target naik, pesanan turun minimal 10% dan sisa setelah iklan ikut turun pada kedua pekan dibanding pekan sebelum uji.':'Sesudah target turun, biaya per pesanan naik lebih dari 10% tanpa tambahan pesanan dan sisa setelah iklan turun selama dua pekan.');
  }
  const supported=!out.growth?.options?.length&&safeTest&&viable&&a.orders>=b.orders&&a.qty>=b.qty&&a.signal>=b.signal&&
    [a,b].every(w=>w.unit>=s.target&&w.signal>0&&w.serapan>=.7&&w.ratio>=target*1.1)&&
    a.cpo<=b.cpo*1.05&&a.cpa<=b.cpa*1.05&&!weakMonth&&!weakening&&!guide.diagnosis&&!(traffic<=-10)&&
    target>=floor&&!/akselerasi/i.test(out.action)&&!old;
  if(supported){
   const strong=p.month.actual>=target*1.1&&p.trend>=0&&!(p.longTrend<0)&&
    a.orders>=b.orders*1.1&&a.signal>b.signal&&a.cpo<=b.cpo;
   const next=up(strong?5:3);
   if(next>target&&next<=1000)return change(next,strong?
    'Pesanan naik minimal 10%, sisa setelah iklan naik, biaya per pesanan terjaga dan ROAS 30 hari mendukung. Uji efisiensi sebelum menambah anggaran.':
    'Pesanan dan sisa setelah iklan terjaga. ROAS usaha dua pekan minimal 10% di atas target. Uji kecil untuk menjaga volume pesanan.');
  }
  if(changing&&out.roas>target){
   if(!safeTest||!viable||e.baseline||a.orders<b.orders||a.cpo<=b.cpo||up(5)<=target||up(5)>1000||up(5)*factor<=bep)
    return hold('Tahan kenaikan target','Jangan memperketat trafik sebelum volume pesanan dan biaya per pesanan mendukung.');
   return change(up(5),'Biaya per pesanan naik tanpa penurunan jumlah pesanan. Uji target lebih ketat dengan anggaran tetap.');
  }
 }
 if(shopee&&changing&&out.roas>target)return hold('Tahan kenaikan target','Tunggu data pesanan terkirim lengkap tanpa peringatan biaya.');
 if((expanding||changing&&out.roas<s.roas)&&(weakMonth||weakening||guide.diagnosis||traffic<=-10))
  return hold('Tahan penambahan biaya',weakMonth?'ROAS 30 hari belum melewati impas.':weakening?'ROAS mingguan dan bulanan sama-sama melemah.':guide.diagnosis||'Klik turun minimal 10%. Pantau trafik sebelum menambah pengeluaran.');
 if(!manual)return out;
 if(stable&&sampleReady&&[p.week,p.prior].every(w=>w.actual!=null&&w.actual<=bep))
  return hold('Tahan pengeluaran tambahan',p.trend>0?'ROAS membaik tetapi dua pekan belum melewati impas. Bandingkan hasil pesanan terkirim dengan BEP yang dipakai.':'Dua pekan belum melewati impas. Batasi biaya dan pantau biaya per pesanan sebelum meneruskan uji.');
 if(!target||!known){
  if(expanding||changing)return hold('Tahan perubahan',!target?'Catat target yang dipakai di marketplace.':'Status akselerasi Shopee belum diketahui.');
  return out;
 }
 if(boost&&target<floorFor(.7)&&target>=floorFor(1)&&stable&&sampleReady)
  return hold('Uji matikan akselerasi','Pada skenario penyesuaian 30%, target tidak cukup untuk menjaga impas atau sisa laba per pcs. Pertahankan target dan anggaran selama uji.');
 if(shopee&&/aktifkan .*akselerasi/.test(out.action)&&(!viable||target<floorFor(.7)||[a,b].some(w=>w.signal-w.spend*(1/.7-1)<s.target*w.qty)))
  return hold('Pertahankan akselerasi nonaktif','Skenario turun 30% belum memberi cukup ruang terhadap impas dan target laba.');
 if((changing||expanding)&&(!viable||!sampleReady))
  return hold('Tahan perubahan','Perlu dua pekan dengan pesanan terkirim dan ruang biaya setelah target laba per pcs.');
 if(stable&&sampleReady&&!viable)
  return hold('Jangan tambah biaya iklan','Sisa per pcs sebelum iklan masih di bawah sasaran. Mengubah target saja belum cukup untuk mencapai laba yang diinginkan.');
 if(changing&&out.roas<s.roas&&out.roas<floorFor(factor))
  return hold('Jangan turunkan target','Usulan penurunan belum menjaga batas impas dan sisa laba kedua pekan.');
 if(floor&&target<floor){
  if(floor>1000)return hold('Tinjau margin produk','Acuan melebihi batas target. Jangan tambah pengeluaran iklan.');
  if(out.roas>target&&out.roas>=floor)return out;
  const next=Math.min(floor,Math.round(target*1.05*100)/100);
  if((!shopee||safeTest&&!e.baseline&&next<=up(5)&&a.orders>=b.orders&&a.cpo>=b.cpo)&&next>=floor&&next<=1000&&!out.alert&&!out.utilization[1].over&&a.unit<s.target&&b.unit<s.target&&a.qty<=b.qty&&a.cpa>=b.cpa){
   hold('Uji naikkan '+(shopee?'Target ROAS':'Target ROI'),'Sisa per pcs dua pekan di bawah sasaran dan biaya per pcs tidak membaik. Ubah target saja, maksimal 5% pada uji ini.');
   if(shopee)return change(next,out.reason);
   out.roas=next;
   return out;
  }
  return hold('Tinjau target sebelum menambah biaya','Target di bawah acuan dua pekan. Cek margin dan konversi sebelum menaikkan target. Kenaikan besar bisa mengurangi penayangan.');
 }
 return out;
}

