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
  out.reason='ROAS tujuh hari di bawah impas. Periksa biaya per pesanan, harga dan konversi sebelum menambah biaya.';
 }else if(metric.state==='even'){
  out.action='Pertahankan anggaran';
  out.reason='ROAS baru mencapai titik impas. Periksa laba pesanan cair sebelum menaikkan anggaran.';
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
 else if(longTrend<0)next='Hasil mingguan membaik atau stabil, tetapi ROAS 30 hari turun. Periksa laba cair per pcs sebelum memperbesar uji.';
 else next='Pantau laba cair per pcs dan stok. Setelah satu perubahan, ukur tujuh hari penuh dan bandingkan dengan pekan sebelumnya.';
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
  return {ctr:clicks/views,cpc:sum('spend')/clicks,orders:sum('orderCount')/clicks};
 };
 const a=stats(review.start,review.end),b=stats(review.previousStart,review.previousEnd);
 if(!a||!b)return null;
 if(a.orders<b.orders*.8)return 'Pesanan toko per klik turun lebih dari 20%. '+(shopee?'Cek stok ukuran, harga akhir dan voucher produk.':'Cocokkan isi video dengan produk, harga dan stok di keranjang.');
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
 const settled=e.ready14&&[a,b].every(w=>w.actualComplete&&w.spend>0&&w.qty>=5&&w.positiveDays>=3&&w.omzet>0);
 const factor=boost ? 0.7 : 1;
 const bep=p?.week.bep;
 // Maximum spend preserving the chosen rupiah margin at observed volume.
 const room=w=>w.profit+w.spend-s.target*w.qty;
 const viable=settled&&[a,b].every(w=>room(w)>0);
 const required=viable?Math.max(a.omzet/room(a),b.omzet/room(b)):null;
 const floorFor=f=>Math.max(Math.floor(bep*100/f+1e-8)+1,Math.ceil((required||0)*100/f-1e-8))/100;
 const floor=manual&&known&&bep&&viable&&stable?floorFor(factor):null;
 const guide=out.targetGuide={
  target,boostLow:boost&&target?target*factor:null,floor,
  diagnosis:stable?funnel(rows,e,shopee):null,
  change:e.ready14&&b.qty?100*(a.qty/b.qty-1):null,
  costChange:e.ready14&&b.cpa>0&&a.cpa!=null?100*(a.cpa/b.cpa-1):null,
  stable,settled,
  follow:'Uji satu perubahan selama 7 hari penuh. Bandingkan pcs, biaya per pcs dan laba setelah pencairan. Cek batas rugi setiap hari.'
 };
 const hold=(action,reason)=>{
  Object.assign(out,{action,reason,roas:s.roas,cap:Math.min(out.cap,s.cap),base:Math.min(out.base,s.base),growth:null,trial:null,choice:null});
  return out;
 };
 const stop=(action,reason)=>{
  guide.follow='Periksa harga, HPP, potongan dan biaya iklan sebelum mulai lagi. Batasi biaya uji berikutnya.';
  return hold(action,reason);
 };
 if(/Jeda|risiko|batas tes/i.test(raw.action)||/Batas biaya tes tercapai/.test(raw.reason))
  return stop(raw.action,raw.reason);
 if(e.ready14&&[a,b].every(w=>w.actualComplete&&w.spend>0&&w.profit<0))
  return stop('Jeda dan evaluasi','Dua pekan berturut-turut rugi setelah pencairan. Hentikan pengeluaran sementara meski pesanan bertambah.');
 if(out.cap<s.cap)return out;
 if(!e.ready14)guide.follow='Tunggu dua pekan yang bisa dibandingkan. Cek batas biaya dan rugi setiap hari.';
 const changing=out.roas!==s.roas;
 const expanding=out.growth||out.cap>s.cap||/aktifkan .*akselerasi/.test(out.action);
 const weakMonth=p?.month.actual!=null&&p.month.actual<=bep;
 const weakening=p?.longTrend<0&&p.trend<0;
 if(out.alert&&(changing||expanding))return hold('Tahan perubahan',out.alert);
 if(!bep&&(changing||expanding))return hold('Tahan perubahan','Isi ROAS impas sebelum menguji target atau tambahan biaya.');
 if(!e.ready7||!bep)return out;
 if(stable&&[p.week,p.prior].every(w=>w.actual!=null&&w.actual<=bep)&&!settled){
  const recovering=p.trend>0&&a.qty>b.qty&&a.cpa!=null&&a.cpa<=b.cpa;
  if(!recovering)guide.follow='Cek data pesanan dan margin sebelum melanjutkan.';
  return hold(recovering?'Pantau pemulihan tanpa tambahan biaya':'Jeda dan cek pencairan',
   recovering?'Pcs dan ROAS membaik, tetapi dua pekan belum melewati impas. Tetap patuhi batas rugi.':'Dua pekan belum melewati impas. Data laba atau sampel penjualan belum cukup. Jangan tambah dana.');
 }
 if((expanding||changing&&out.roas<s.roas)&&(weakMonth||weakening||guide.diagnosis))
  return hold('Tahan penambahan biaya',weakMonth?'ROAS 30 hari belum melewati impas.':weakening?'ROAS mingguan dan bulanan sama-sama melemah.':guide.diagnosis);
 if(!manual)return out;
 if(stable&&settled&&[p.week,p.prior].every(w=>w.actual!=null&&w.actual<=bep))
  return hold('Tahan pengeluaran tambahan',p.trend>0?'ROAS membaik tetapi dua pekan belum melewati impas. Bandingkan margin pesanan cair dengan BEP yang dipakai.':'Dua pekan belum melewati impas. Cek harga, potongan dan laba cair sebelum meneruskan uji.');
 if(!target||!known){
  if(expanding||changing)return hold('Tahan perubahan',!target?'Catat target yang dipakai di marketplace.':'Status akselerasi Shopee belum diketahui.');
  return out;
 }
 if(boost&&target<floorFor(.7)&&target>=floorFor(1)&&stable&&settled)
  return hold('Uji matikan akselerasi','Pada skenario penyesuaian 30%, target tidak cukup untuk menjaga impas atau sisa laba per pcs. Pertahankan target dan anggaran selama uji.');
 if(shopee&&/aktifkan .*akselerasi/.test(out.action)&&(!viable||target<floorFor(.7)))
  return hold('Pertahankan akselerasi nonaktif','Skenario turun 30% belum memberi cukup ruang terhadap impas dan target laba.');
 if((changing||expanding)&&(!viable||!settled))
  return hold('Tahan perubahan','Perlu dua pekan dengan pencairan lengkap dan ruang biaya setelah target laba per pcs.');
 if(stable&&settled&&!viable)
  return hold('Tinjau harga dan HPP','Bahkan sebelum biaya iklan, sisa dana salah satu pekan belum cukup untuk target laba per pcs.');
 if(changing&&out.roas<s.roas&&out.roas<floorFor(factor))
  return hold('Jangan turunkan target','Usulan penurunan belum menjaga batas impas dan sisa laba kedua pekan.');
 if(floor&&target<floor){
  if(floor>1000)return hold('Tinjau margin produk','Acuan melebihi batas target. Periksa harga dan HPP sebelum menguji iklan.');
  if(out.roas>target&&out.roas>=floor)return out;
  const next=Math.min(floor,Math.round(target*1.05*100)/100);
  if(next>=floor&&next<=1000&&!out.alert&&!out.utilization[1].over&&a.per<s.target&&b.per<s.target&&a.qty<=b.qty&&a.cpa>=b.cpa){
   hold('Uji naikkan '+(shopee?'Target ROAS':'Target ROI'),'Laba per pcs dua pekan di bawah sasaran dan biaya per pcs tidak membaik. Ubah target saja, maksimal 5% pada uji ini.');
   out.roas=next;
   return out;
  }
  return hold('Tinjau target sebelum menambah biaya','Target di bawah acuan dua pekan. Cek margin dan konversi sebelum menaikkan target. Kenaikan besar bisa mengurangi penayangan.');
 }
 return out;
}

