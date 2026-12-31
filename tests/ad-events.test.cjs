const test=require('node:test');
const assert=require('node:assert/strict');
const ads=require('../server/ads-analytics.cjs');
const {calendar,endTime}=require('../server/ad-events.cjs');
const config={base:100000,cap:100000,roas:11,bepRoas:6.5,rapidBoost:'on',mode:'target',target:10000,lossLimit:25000,maxTest:175000};
const shift=(d,i)=>new Date(Date.parse(d)+86400000*i).toISOString().slice(0,10);
function run(date,edit=()=>({}),settings={},platform='shopee',today=date){
 const s={...config,...settings};
 const rows=Array.from({length:61},(_,n)=>{
  const d=shift(date,n-60);
  return {date:d,settings:s,logged:true,condition:'Lancar',qty:3,orderCount:3,omzet:660000,
   hpp:240000,cap:s.cap,spend:40000,clicks:200,final:false,...edit(d,60-n)};
 });
 return ads.analyze(rows,s,date,platform,today);
}
test('Semua tanggal kembar, lintas tahun, batas H-3 dan H+3',()=>{
 for(let i=1;i<=12;i++){
  const part=String(i).padStart(2,'0'),d='2027-'+part+'-'+part;
  assert.equal(calendar(d).phase,'Hari H');
  assert.equal(calendar(shift(d,-3)).phase,'H-3');
  assert.equal(calendar(shift(d,3)).phase,'H+3');
  assert.equal(calendar(shift(d,4)),null);
 }
 assert.equal(calendar('2026-12-31').event,'2027-01-01');
});
test('Jam habis opsional dalam WIB, tanpa memperkirakan jam yang tidak dicatat',()=>{
 for(const t of ['03:00','00:00','23:59'])assert.equal(endTime(t),t);
 for(const t of ['24:00','17:60',false,'3:1'])assert.throws(()=>endTime(t));
 assert.equal(endTime(''),null);
 const review=run('2027-01-01',(d,i)=>i?{}:{exhaustedAt:'03:00'}).eventReview;
 assert.equal(review.recent[0].early,true);
 assert.equal(review.recent[0].at,'03:00');
 assert.equal(review.recent[1].at,null);
 assert.deepEqual(review.phases.map(p=>p.days),[3,0,0]);
});
test('PO belum dikirim dan lonjakan checkout tidak menahan perlindungan REISHA',()=>{
 const spend=[72024,81121,80278,93022,85230,43730,82528,100000,100000,86367,76686,95281,100000,100000,100000];
 const orders=[1,3,2,0,5,1,3,4,4,0,0,12,3,5,4];
 const sales=[182999,548997,362998,0,914995,188999,539997,728996,731996,0,0,2192988,548997,908995,725996];
 const clicks=[422,394,416,549,570,455,468,172,535,423,485,557,486,75,115];
 const result=run('2026-12-31',(d,i)=>{
  const k=14-i;if(k<0)return {logged:false};
  return {spend:spend[k],orderCount:orders[k],qty:orders[k],omzet:sales[k],hpp:orders[k]*100000,clicks:clicks[k],
   unmatchedSpecial:i===3?7:0,demand:Array.from({length:orders[k]},()=>({qty:1,omzet:sales[k]/orders[k]}))};
 });
 assert.equal(result.action,'Uji matikan akselerasi');
 assert.equal(result.evaluation.demand.pending,7);
 assert.equal(result.evaluation.demand.spike,true);
 assert.equal(result.cap,100000);assert.equal(result.roas,11);
 assert.equal(result.eventReview.next,'2027-01-01');
 assert.equal(result.eventReview.after,'2027-01-05');
 assert.deepEqual(result.eventReview.recent.map(t=>t.warning),[true,true,false]);
 assert.equal(result.eventReview.periods[2].regular.roas,null);
});
test('PO dan event tidak membatalkan jeda risiko, TikTok tanpa akselerasi',()=>{
 for(const platform of ['shopee','tiktok']){
  const a=run('2027-01-01',()=>({qty:0,hpp:0,orderCount:0,omzet:0,unmatchedSpecial:2}),{},platform);
  assert.match(a.action,/Jeda/);
  if(platform==='tiktok')assert.doesNotMatch(a.action,/akselerasi/i);
 }
});
test('Akselerasi nonaktif boleh diuji saat sehat, ditahan saat lonjakan biaya atau PO',()=>{
 const off={rapidBoost:'off',target:4000,lossLimit:100000};
 const good=run('2026-12-28',undefined,off);
 assert.match(good.action,/aktifkan akselerasi/);
 for(const change of [{unmatchedSpecial:1},{clicks:20,exhaustedAt:'03:00'}]){
  const r=run('2026-12-28',(d,i)=>i===1?change:{},off);
  assert.doesNotMatch(r.action,/Uji aktifkan/);
 }
 const holiday=run('2027-01-01',undefined,off);
 assert.doesNotMatch(holiday.action,/Uji aktifkan/);
});
test('Pesanan khusus saat event dihitung sekali, tanpa memindahkan belanja iklan',()=>{
 const result=run('2027-01-04',d=>d==='2027-01-01'?{demand:[{qty:1,omzet:220000,special:true,repeat:true}]}:{});
 const {periods,phases}=result.eventReview;
 assert.deepEqual(phases.map(p=>p.days),[3,1,2]);
 assert.deepEqual(periods.map(p=>p.n),[7,14,30]);
 const w=periods[0];
 assert.equal(w.special.orders,1);assert.equal(w.regular.orders,18);assert.equal(w.event.orders,2);
 assert.equal(w.event.roas,11);
 assert.equal(w.regular.spend+w.event.spend,280000);
 assert.equal(w.regular.revenue+w.event.revenue+w.special.revenue,result.week.omzet);
 assert.equal(w.orderGrowth,0);
});
test('Anggaran habis tiga jam lebih awal menahan kenaikan, tidak mematikan hanya karena satu hari',()=>{
 const r=run('2026-12-28',(d,i)=>({exhaustedAt:i===1?'03:00':'20:00'}),{rapidBoost:'off',target:4000});
 const early=r.eventReview.recent[1];
 assert.equal(early.earlier,1020);
 assert.equal(early.warning,true);
 assert.equal(r.action,'Pertahankan akselerasi nonaktif');
});
test('Simpan dan baca ulang jam anggaran pada kedua platform',async()=>{
 const {shopeeAds}=require('../server/shopee-ads.cjs');
 for(const platform of ['shopee','tiktok']){
  const records=[];
  const settingsData={marketplaces:[{id:'1',name:platform}],modelProduk:[{namaModel:'REISHA',id:'a'}]};
  const collection=name=>({doc:id=>({name,id,collection,get:async()=>({data:()=>settingsData})})});
  const db={collection,runTransaction:fn=>fn({get:async()=>({data:()=>({})}),set:(ref,data)=>{if(ref.name===platform+'_ads_daily')records.push(data);}})};
  const input={platform,channelId:'1',adsAction:'save',model:'REISHA',date:'2024-12-31',settings:{...config,minTest:100000,step:10,priorQty:0},condition:'Batas habis sebelum jam 18',exhaustedAt:'03:00',spend:100000};
  await shopeeAds({db,userId:'user',input});
  assert.equal(records.length,1);
  const ctx=ads.adsContext(settingsData,'1',platform);
  const calc=ads.calculateAds({platform,model:input.model,date:input.date,today:'2025-01-01',ctx,transactions:[],reportRows:[],logRows:records});
  assert.equal(calc.rows.at(-1).exhaustedAt,'03:00');
  await assert.rejects(shopeeAds({db,userId:'user',input:{...input,exhaustedAt:'30:15'}}),/Jam anggaran/);
  assert.equal(records.length,1);
 }
});
