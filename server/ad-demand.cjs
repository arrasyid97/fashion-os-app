'use strict';
const dayMs=86400000;
const key=id=>String(id||'').trim().toUpperCase();
function specialOrders(value){
 const ids=[...new Set(String(value||'').split(/[\s,;]+/).filter(Boolean).map(key))];
 if(ids.length>200||ids.some(id=>!/^[-_A-Z0-9]{1,120}$/.test(id)))
  throw Object.assign(Error('Tempel maksimal 200 nomor pesanan tanpa judul kolom.'),{status:400});
 return ids;
}
// Use per-store pseudonyms only. Never join on a name, recipient address or masked handle.
function collect(day,t,qty,selected){
 (day.baskets??=[]).push({id:key(t.marketplaceOrderId),buyer:t.adsBuyerKey||'',qty,
  omzet:selected.reduce((sum,item)=>sum+(Number(item.omzetProduk)||0),0)});
}
function annotate(rows,logs){
 const manual=new Map(),buyers=new Map(),seen=new Set();
 for(const r of logs)for(const id of r.specialOrders||[])manual.set(key(id),r.date);
 for(const day of rows){
  for(const item of day.baskets||[]){
   seen.add(item.id);
   if(!item.buyer)continue;
   if(!buyers.has(item.buyer))buyers.set(item.buyer,[]);
   buyers.get(item.buyer).push({item,time:Date.parse(day.date)});
  }
 }
 // A repeated checkout within one calendar day either side is a cluster, not proof of uniforms.
 for(const entries of buyers.values()){
  for(let i=0;i<entries.length;i++){
   const {item,time}=entries[i];
   item.repeat=[entries[i-1],entries[i+1]].some(other=>other&&Math.abs(time-other.time)<=dayMs);
  }
 }
 const pending=new Map();
 for(const [id,date] of manual)if(!seen.has(id))pending.set(date,(pending.get(date)||0)+1);
 for(const day of rows){
  day.unmatchedSpecial=pending.get(day.date)||0;
  day.demand=(day.baskets||[]).map(item=>({buyer:item.buyer,qty:item.qty,omzet:item.omzet,
   repeat:!!item.repeat,special:manual.has(item.id)}));
  delete day.baskets;
 }
}
function inspect(rows,end,asOf){
 const recent=rows.filter(r=>r.date<=asOf&&Date.parse(end)-Date.parse(r.date)<14*dayMs);
 const days=recent.filter(r=>r.date<=end);
 const items=days.flatMap(r=>r.demand||[]);
 const counts=new Map();
 for(const item of items)if(item.buyer)counts.set(item.buyer,(counts.get(item.buyer)||0)+item.qty);
 const selected=items.filter(x=>x.special||x.qty>=5||x.repeat||counts.get(x.buyer)>=5);
 const spend=days.reduce((v,r)=>v+(r.spend||0),0);
 const amount=selected.reduce((v,x)=>v+x.omzet,0);
 const qty=selected.reduce((v,x)=>v+x.qty,0);
 const total=items.reduce((v,x)=>v+x.qty,0);
 const known=items.filter(x=>x.buyer).length;
 const pending=recent.reduce((v,r)=>v+(r.unmatchedSpecial||0),0);
 const spike=days.some(r=>{
  const n=(r.demand||[]).filter(x=>!x.buyer&&!x.special).length;
  const others=days.filter(d=>d!==r&&d.logged);
  return n>=5&&(others.length<3||n>=3*Math.max(1,others.reduce((s,d)=>s+d.orderCount,0)/others.length));
 });
 const large=qty>0&&(qty>=total*.2||selected.some(x=>x.special||x.qty>=5||counts.get(x.buyer)>=5));
 const regularRoas=days.length===14&&days.every(r=>r.logged&&!r.unresolved&&!r.duplicate&&Number.isFinite(r.omzet))&&spend>0?
  Math.max(0,days.reduce((v,r)=>v+r.omzet,0)-amount)/spend:null;
 return {known,accounts:counts.size,orders:items.length,repeat:items.filter(x=>x.repeat).length,
  marked:selected.length,qty,total,amount,regularRoas,pending,large,spike};
}
function guard(result,rows,asOf){
 const e=result.evaluation,base=result.current;
 const demand=inspect(rows,e.end,asOf);
 e.demand=demand;
 const guide=result.targetGuide;
 const halt=(action,reason,follow)=>{
  Object.assign(result,{action,reason,cap:base.cap,base:base.base,roas:base.roas,growth:null,choice:null,trial:null});
  if(guide)Object.assign(guide,{follow,floor:null,diagnosis:null});
  return result;
 };
 if(guide?.paused||result.cap<base.cap)return result;
 if(e.boost==='off'&&guide&&result.action==='Pertahankan akselerasi nonaktif')
  guide.follow='Biarkan akselerasi mati. Pantau kembali serapan, pesanan dan biaya per pesanan tujuh hari berikutnya.';
 if(e.boost==='off'&&guide&&e.streak<14)
  guide.follow='Pertahankan akselerasi nonaktif dan pantau batas rugi. Evaluasi aktivasi setelah 14 hari dengan setelan tetap.';
 if(result.action==='Uji matikan akselerasi'&&!(demand.pending||demand.large||demand.spike))return result;
 if(demand.pending||demand.large||demand.spike){
  return halt('Tahan perubahan iklan',demand.pending?'Ada nomor seragaman yang belum cocok dengan pengiriman. Biayanya tetap dihitung.':
   demand.large?'Pesanan khusus atau pembelian terkonsentrasi memengaruhi penjualan. Jangan menganggapnya pertumbuhan rutin.':
   'Checkout tanpa kode pembeli melonjak. Belum bisa dipastikan berapa orang yang membeli.',
   demand.pending?'Impor saat pesanan dikirim. Hapus nomor yang batal dari penanda seragaman.':
   'Pertahankan batas biaya. Pantau penjualan reguler dan batas rugi setiap hari.');
 }
 if(e.boost==='off'&&/^Uji aktifkan/.test(result.action)&&e.streak<14)
  return halt('Pertahankan akselerasi nonaktif','Hasil 7 hari baru pembanding awal. Tunggu 14 hari penuh tanpa perubahan target dan anggaran.','Pantau biaya per pesanan dan sisa per pcs. Jangan tambah anggaran selama uji.');
 const activating=e.boost==='off'&&/^Uji aktifkan/.test(result.action);
 if(e.ready14&&(activating||result.growth?.options?.length||result.roas!==base.roas)){
  const fragile=[e.start,e.previousStart].some(start=>{
   const week=rows.filter(r=>r.date>=start&&Date.parse(r.date)-Date.parse(start)<7*dayMs);
   const best=week.reduce((top,r)=>!top||r.omzet>top.omzet?r:top,null);
   const rest=week.filter(r=>r!==best);
   const sum=k=>rest.reduce((v,r)=>v+r[k],0);
   return best&&(best.omzet>sum('omzet')||best.orderCount>sum('orderCount'))&&
    (sum('omzet')<=sum('spend')*base.bepRoas||sum('orderCount')<5);
  });
  if(fragile)return halt('Tahan perubahan iklan','Hasil terlalu bergantung pada satu hari ramai. Tanpa hari itu, pesanan belum cukup atau omzet belum melewati impas.','Tunggu penjualan yang lebih merata. Pertahankan batas biaya dan pantau setiap hari.');
 }
 if(activating){
  if(!e.ready14||!guide?.target||guide.target*.7<=base.bepRoas||result.alert||[result.week,result.previous].some(w=>w.orders<5||w.positiveDays<3||w.ratio<=base.bepRoas))
   return halt('Pertahankan akselerasi nonaktif','Belum ada cukup ruang di atas impas untuk menguji tambahan trafik.','Pantau serapan dan biaya per pesanan setiap pekan.');
  guide.follow='Ubah akselerasi saja. Catat status aktif di Fashion OS. Pantau pada hari ke-7, nilai dua pekan penuh pada hari ke-14. Jeda lebih awal bila batas rugi tercapai.';
 }
 return result;
}
module.exports={specialOrders,collect,annotate,guard};
