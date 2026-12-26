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
module.exports={readBep,compare,evaluate};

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
