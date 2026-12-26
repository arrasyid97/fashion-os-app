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
 const lowering=Number.isFinite(result.roas)&&result.roas<metric.bep&&result.roas!==base.roas;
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
