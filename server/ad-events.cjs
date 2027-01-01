'use strict';
const shift=(date,n)=>new Date(Date.parse(date)+86400000*n).toISOString().slice(0,10);
const twin=date=>date.slice(5,7)===date.slice(8,10);
function calendar(date){
 for(let offset=-3;offset<=3;offset++){
  const event=shift(date,-offset);
  if(!twin(event))continue;
  const number=Number(event.slice(5,7));
  return {event,offset,label:number+'.'+number,phase:offset===0?'Hari H':offset<0?'H'+offset:'H+'+offset};
 }
 return null;
}
function endTime(value){
 if(value==null||value==='')return null;
 if(typeof value!=='string'||!/^([01]\d|2[0-3]):[0-5]\d$/.test(value))
  throw Object.assign(Error('Jam anggaran habis harus dalam format HH:mm WIB.'),{status:400});
 return value;
}
const sum=(list,key)=>list.reduce((n,r)=>n+(r[key]||0),0);
const pct=(a,b)=>a!=null&&b>0?(a/b-1)*100:null;
const median=list=>{
 const sorted=[...list].sort((a,b)=>a-b);
 return (sorted[Math.floor(sorted.length/2)]+sorted[Math.floor((sorted.length-1)/2)])/2;
};
const valid=r=>r?.logged&&!r.unresolved&&!r.duplicate&&!r.missingPriceQty&&!r.proxyQty&&Number.isFinite(r.omzet)&&Number.isFinite(r.spend);
// Each order belongs to exactly one group. Keep all ad spend on the original date.
function period(days,n){
 const usable=days.filter(valid),counts=new Map();
 for(const day of usable)for(const item of day.demand||[]){
  if(item.buyer)counts.set(item.buyer,(counts.get(item.buyer)||0)+item.qty);
 }
 const bucket=()=>({orders:0,revenue:0,spend:0,days:0,pcs:0});
 const regular=bucket(),event=bucket(),special={orders:0,revenue:0,pcs:0};
 for(const day of usable){
  const group=twin(day.date)?event:regular;
  group.days++;group.spend+=day.spend;
  group.orders+=day.orderCount||0;group.pcs+=day.qty||0;group.revenue+=day.omzet;
  for(const item of day.demand||[]){
   if(!item.special&&!item.repeat&&item.qty<5&&!(counts.get(item.buyer)>=5))continue;
   group.orders--;group.pcs-=item.qty;group.revenue-=item.omzet;
   special.orders++;special.pcs+=item.qty;special.revenue+=item.omzet;
  }
 }
 const complete=usable.length===n;
 for(const group of [regular,event])group.roas=complete&&group.spend>0?group.revenue/group.spend:null;
 return {n,coverage:usable.length,complete,regular,event,special};
}
function traffic(map,date){
 const r=map.get(date);
 if(!r?.logged)return null;
 const base=Array.from({length:7},(_,i)=>map.get(shift(date,-1-i))).filter(x=>
  x?.logged&&!twin(x.date)&&x.clicks>0&&x.spend>0&&x.settings?.base===r.settings?.base&&
  x.settings?.cap===r.settings?.cap&&x.settings?.rapidBoost===r.settings?.rapidBoost&&
  x.settings?.roas===r.settings?.roas&&x.settings?.mode===r.settings?.mode);
 const cpc=r.clicks>0?(r.rawSpend??r.spend)/r.clicks:null;
 const typical=base.length>=3?median(base.map(x=>(x.rawSpend??x.spend)/x.clicks)):null;
 const typicalClicks=base.length>=3?median(base.map(x=>x.clicks)):null;
 const cpcChange=pct(cpc,typical),clickChange=pct(r.clicks,typicalClicks);
 const spike=cpcChange!=null&&cpcChange>=50;
 const drop=clickChange!=null&&clickChange<=-30;
 const early=!!r.exhaustedAt&&r.exhaustedAt<'18:00'||r.condition==='Batas habis sebelum jam 18';
 const mature=early||r.exhaustedAt||(r.rawSpend??r.spend)>=r.cap*.9;
 const minutes=v=>Number(v.slice(0,2))*60+Number(v.slice(3));
 const times=base.filter(x=>x.exhaustedAt).map(x=>minutes(x.exhaustedAt));
 const earlier=r.exhaustedAt&&times.length>=3?Math.round(median(times)-minutes(r.exhaustedAt)):null;
 return {date,cpc,clicks:r.clicks??null,typical,typicalClicks,cpcChange,clickChange,spike,drop,
  early,earlier,at:r.exhaustedAt||null,warning:!!(mature&&(spike||drop||earlier>=180))};
}
function assess(result,rows,asOf,platform){
 const map=new Map(rows.map(r=>[r.date,r])),e=result.evaluation,end=e.end,base=result.current;
 const window=(last,n)=>Array.from({length:n},(_,i)=>map.get(shift(last,-i)));
 const periods=[7,14,30].map(n=>{
  const curr=period(window(end,n),n),prev=period(window(shift(end,-n),n),n);
  const perDay=p=>p.complete&&p.regular.days?p.regular.orders/p.regular.days:null;
  return {...curr,orderGrowth:pct(perDay(curr),perDay(prev)),roasGrowth:pct(curr.regular.roas,prev.regular.roas)};
 });
 const [week,fortnight,month]=periods;
 const phase=calendar(asOf);
 const phases=phase?[['Sebelum',-3,-1],['Hari H',0,0],['Sesudah',1,3]].map(([label,start,stop])=>{
  const days=Array.from({length:stop-start+1},(_,i)=>map.get(shift(phase.event,start+i))).filter(d=>d&&d.date<=end&&valid(d));
  const spend=sum(days,'spend');
  return {label,days:days.length,total:stop-start+1,orders:sum(days,'orderCount'),spend,roas:spend?sum(days,'omzet')/spend:null};
 }):[];
 const recent=[...new Set([asOf,end,shift(end,-1)])].map(date=>traffic(map,date)).filter(Boolean);
 const warning=recent.some(t=>t.warning);
 const sustained=recent.filter(t=>t.date<=end&&t.warning&&t.spike&&t.drop&&!twin(t.date)).length>=2;
 const low=p=>p.regular.roas!=null&&base.bepRoas>0&&p.regular.roas<=base.bepRoas;
 const activation=/^Uji aktifkan/.test(result.action);
 const increasing=activation||result.growth?.options?.length||result.cap>base.cap||
  (result.roas>0&&result.roas<base.roas);
 const protect=result.targetGuide?.paused||result.cap<base.cap||/matikan akselerasi|jeda|risiko|batas tes/i.test(result.action);
 const hold=(action,reason,follow)=>{
  Object.assign(result,{action,reason,cap:base.cap,base:base.base,roas:base.roas,growth:null,choice:null,trial:null});
  if(result.targetGuide)Object.assign(result.targetGuide,{follow,floor:null});
 };
 const eventWeak=fortnight.event.days>0&&(!fortnight.complete||low(week)||low(fortnight)||
  (week.orderGrowth!=null&&week.orderGrowth<0)||
  week.regular.orders<5||fortnight.regular.orders-week.regular.orders<5);
 const phaseRisk=phase&&(phase.offset===0||!e.ready14||low(week)||low(fortnight));
 const declining=month.complete&&low(month)&&week.orderGrowth!=null&&week.orderGrowth<0;
 if(!protect){
  if(platform==='shopee'&&e.boost==='on'&&base.roas>0&&sustained&&e.ready7&&e.streak>=7&&low(week)&&week.regular.orders>=5){
   hold('Uji matikan akselerasi','Dua hari penuh CPC melonjak dan klik turun. ROAS reguler 7 hari tidak melewati impas.',
    'Pertahankan target dan anggaran. Bandingkan pesanan reguler dan biaya per pesanan setelah 7 hari penuh.');
  }else if(increasing&&(warning||phaseRisk||eventWeak||declining)){
   hold(activation?'Pertahankan akselerasi nonaktif':'Tahan kenaikan biaya',
    warning?'Klik, CPC atau waktu anggaran habis berubah tajam. Jangan menambah biaya dulu.':phaseRisk?'Pisahkan hasil tanggal kembar dari penjualan rutin sebelum menambah biaya.':
    eventWeak?'Hasil di luar tanggal kembar belum cukup mendukung kenaikan.':'ROAS reguler 30 hari belum melewati impas dan pesanan reguler menurun.',
    'Pertahankan batas harian. Tinjau lagi setelah data hari penuh tersedia.');
  }
 }
 const note=phase?(phase.offset<0?'Sebelum event, cek stok dan serapan. Jangan naikkan anggaran hanya karena tanggal kembar.':
  phase.offset===0?'Pantau biaya klik dan jam anggaran habis. Nilai hasil event setelah hari berakhir.':
  'Bandingkan pemulihan klik dan biaya dengan hari biasa. Pisahkan lonjakan event dari pertumbuhan rutin.'):'Pantau tren pesanan reguler dan biaya per klik.';
 const start=shift(asOf,1);
 result.eventReview={phase,phases,periods,recent,warning,note,
  next:shift(asOf,1),review7:shift(start,7),review14:shift(start,14),
  after:phase?shift(phase.event,4):null};
 return result;
}
module.exports={assess,calendar,endTime};
