const test=require('node:test');
const assert=require('node:assert/strict');
for(const engine of ['ads-analytics','shopee-ads']){
 const {analyze}=require('../server/'+engine+'.cjs');
 function run(platform='shopee',settings={},edit=()=>{}){
  const s={base:25000,cap:25000,roas:5,bepRoas:4,rapidBoost:'on',mode:'target',target:10000,lossLimit:100000,maxTest:500000,...settings};
  const days=Array.from({length:14},(_,i)=>({date:'2026-12-'+String(i+1).padStart(2,'0'),settings:s,logged:true,cap:s.cap,condition:'Lancar',qty:2,orderCount:2,omzet:120000,spend:20000,hpp:40000,profit:30000,final:true,views:500,clicks:20,...edit(i,s)}));
  return analyze(days,s,'2026-12-14',platform,'2026-12-15',{stock:999});
 }
 test(engine+' simulasi akselerasi terpisah dari TikTok',()=>{
  const a=run(),b=run('tiktok');
  assert.equal(a.targetGuide.boostLow,3.5);
  assert.equal(a.targetGuide.floor,5.72);
  assert.match(a.action,/matikan akselerasi/);
  assert.equal(b.targetGuide.boostLow,null);
  assert.equal(b.targetGuide.floor,4.01);
  assert.doesNotMatch(b.action,/akselerasi/);
  const max=run('tiktok',{mode:'max'});
  assert.equal(max.targetGuide.target,null);
  assert.equal(max.targetGuide.floor,null);
 });
 test(engine+' jeda saat rugi berulang meski volume meningkat',()=>{
  const r=run('shopee',{},i=>({profit:-5000,qty:i<7?2:3}));
  assert.match(r.action,/Jeda/);
  assert.equal(r.growth,null);
  assert.equal(r.roas,5);
 });
 test(engine+' target tidak diubah jika data belum siap atau mode berubah',()=>{
  for(const edit of [i=>i===0?{duplicate:true}:{},i=>i===2?{logged:false}:{},(i,s)=>i<7?{settings:{...s,rapidBoost:'off'}}:{}]){
   const r=run('shopee',{},edit);
   assert.equal(r.targetGuide.floor,null);
   assert.equal(r.roas,5);
  }
 });
 test(engine+' evaluasi konten berbeda dan tanpa klik rekaan',()=>{
  const edit=i=>({views:i<7?500:1000});
  assert.match(run('tiktok',{},edit).targetGuide.diagnosis,/video/);
  assert.match(run('shopee',{},edit).targetGuide.diagnosis,/foto/);
  assert.equal(run('tiktok',{},i=>i===0?{clicks:null}:edit(i)).targetGuide.diagnosis,null);
 });
 test(engine+' simulasi sisa per pcs dan kenaikan kecil',()=>{
  const r=run('tiktok',{roas:6},()=>({profit:19500}));
  assert.equal(r.targetGuide.floor,6.16);
  assert.equal(r.roas,6.16);
  assert.equal(r.cap,25000);
 });
}

for(const engine of ['ads-analytics','shopee-ads']){
 const {analyze}=require('../server/'+engine+'.cjs');
 function simulate(edit=()=>({}),n=30){
  const s={base:25000,cap:25000,roas:5,bepRoas:4,rapidBoost:'off',mode:'target',target:10000,lossLimit:100000,maxTest:500000};
  const rows=Array.from({length:n},(_,i)=>{
   const d=n-i;
   return {date:'2026-12-'+String(31-d).padStart(2,'0'),settings:s,logged:true,cap:s.cap,condition:'Lancar',qty:2,orderCount:2,omzet:120000,spend:20000,hpp:40000,profit:30000,final:true,views:500,clicks:20,...edit(d,s)};
  });
  return analyze(rows,s,'2026-12-30','shopee','2026-12-31',{stock:999});
 }
 test(engine+' volume terjaga +3%, pertumbuhan dan 30 hari +5%',()=>{
  const r=simulate();
  assert.equal(r.roas,5.15);
  assert.equal(r.growth,null);
  assert.equal(r.cap,25000);
  const better=d=>d<=7?{orderCount:3,qty:3,profit:50000,omzet:180000}:{};
  assert.equal(simulate(better).roas,5.25);
  assert.equal(simulate(better,14).roas,5.15);
  assert.equal(simulate(d=>d<=7?{clicks:15}:{}).roas,5);
  assert.equal(simulate(d=>d===1?{orderCount:1}:{}).roas,5);
 });
 test(engine+' jeda risiko besar, uji terbatas untuk rugi tipis dan data kuat',()=>{
  const loss=simulate(d=>d<=14?{profit:-800}:{});
  assert.equal(loss.roas,5.25);
  assert.equal(loss.targetGuide.saving,4);
  assert.match(simulate(()=>({profit:-15000})).action,/Jeda/);
  assert.equal(simulate((d,s)=>d>14?{settings:{...s,roas:4.8}}:{profit:-800}).targetGuide.paused,true);
 });
 test(engine+' target lama setelah 14 hari kehilangan pesanan dan laba',()=>{
  const earlier=(d,s)=>d>14?{settings:{...s,roas:4.8},orderCount:3,qty:3,profit:40000}:{};
  assert.equal(simulate(earlier).roas,4.8);
  const mixed=simulate((d,s)=>d>7?earlier(15,s):{});
  assert.equal(mixed.roas,5);
  assert.equal(mixed.evaluation.streak,7);
  assert.equal(mixed.evaluation.eligibleOn,'2027-01-06');
  assert.equal(simulate((d,s)=>d>14?{...earlier(d,s),final:false}:{}).roas,5);
 });
}

const analytics=require('../server/ads-analytics.cjs');
const config={base:100000,cap:100000,roas:6,bepRoas:4,rapidBoost:'off',mode:'target',target:10000,lossLimit:100000,maxTest:175000};
function pending(n,settings={},edit=()=>({}),platform='shopee'){
 const s={...config,...settings};
 const rows=Array.from({length:n},(_,i)=>({
  date:'2026-12-'+String(31-n+i).padStart(2,'0'),settings:s,logged:true,cap:s.cap,condition:'Lancar',
  qty:5,orderCount:5,omzet:900000,spend:80000,hpp:400000,profit:null,final:false,pendingQty:5,...edit(n-i,s)
 }));
 return analytics.analyze(rows,s,'2026-12-30',platform,'2026-12-31');
}
test('14 hari belum cair tetap menghasilkan target tanpa membuat laba aktual',()=>{
 const a=pending(14);
 assert.equal(a.roas,6.18);
 assert.equal(a.week.signal,145000*7);
 assert.equal(a.week.profit,null);
 assert.equal(a.actual,null);
 assert.equal(a.week.actualComplete,false);
 assert.equal(a.evaluation.estimated,true);
 assert.equal(a.targetGuide.sampleReady,true);
 assert.equal(pending(14,{bepRoas:null}).roas,6);
 assert.equal(pending(14,{},d=>d===3?{duplicate:true}:{}).roas,6);
});
test('uji akselerasi hanya di Shopee, penjualan terkirim cukup',()=>{
 const low=()=>({spend:40000});
 assert.match(pending(14,{roas:8},low).action,/aktifkan akselerasi/);
 assert.match(pending(7,{rapidBoost:'on'},()=>({omzet:310000,hpp:150000})).action,/matikan akselerasi/);
 assert.doesNotMatch(pending(14,{roas:8},low,'tiktok').action,/akselerasi/);
 assert.equal(pending(14,{mode:'max'},low,'tiktok').targetGuide.target,null);
});
test('kenaikan bertahap, sisa di bawah tekanan, batas dan stok',()=>{
 const grow=d=>({spend:100000,...(d<=7?{qty:6,orderCount:6,omzet:1080000}:{})});
 const r=pending(30,{},grow);
 assert.equal(r.roas,6);
 assert.equal(r.cap,100000);
 assert.equal(analytics.selectGrowth(r,40).choice,null);
 assert.equal(analytics.selectGrowth(r,47).cap,110000);
 assert.equal(analytics.selectGrowth(r,51).cap,120000);
 assert.equal(analytics.selectGrowth(pending(30,{manualCap:110000},grow),100).cap,110000);
 assert.equal(analytics.selectGrowth(pending(14,{},grow),100).cap,110000);
 assert.equal(analytics.selectGrowth(pending(30,{},d=>({...grow(d),omzet:660000})),100).cap,100000);
});
test('risiko tiga hari ditangkap tanpa menunggu pencairan',()=>{
 const a=pending(3,{},()=>({qty:0,orderCount:0,omzet:0,hpp:0}));
 assert.match(a.action,/Jeda/);
 assert.equal(a.evaluation.recent.gap,240000);
 assert.equal(a.targetGuide.paused,true);
});
test('pengiriman valid, order belum dikirim, batal, retur penuh dan parsial',()=>{
 const ctx={channel:{id:'1'},modelById:new Map([['a','Dress']]),models:['Dress']};
 const day='2026-12-30';
 const sale={channelId:'1',tanggalPesanan:day,tanggalTerkirim:day,items:[{sku:'D',modelId:'a',qty:2,hpp:50000,omzetProduk:300000}]};
 const transactions=[{},{status:'Batal'},{returnCompleted:true},{returnedBySku:[{sku:'D',qty:1}]},{status:'Dikemas',tanggalTerkirim:null},{stockDeductionApplied:false}].map((t,i)=>({...sale,...t,marketplaceOrderId:String(i)}));
 const data=analytics.calculateAds({ctx,model:'Dress',date:day,today:'2026-12-31',platform:'shopee',transactions,reportRows:[],logRows:[{date:day,settings:config,channelId:'1',model:'Dress',spend:10000,condition:'Lancar'}]});
 const r=data.rows.at(-1);
 assert.equal(r.orderCount,2);
 assert.equal(r.qty,3);
 assert.equal(r.omzet,450000);
 assert.equal(r.hpp,150000);
 assert.equal(r.unresolved,false);
 assert.equal(r.final,false);
 assert.equal(data.analysis.evaluation.valid7,1);
});
test('batas rugi, sampel, HPP dan data parsial mencegah saran kenaikan yang tidak aman',()=>{
 for(const edit of [d=>d===1?{hpp:0}:{},()=>({orderCount:0}),d=>d>7?{final:true,profit:-1000}:{},d=>d===1?{condition:'Iklan dijeda'}:{}]){
  const r=pending(14,{},edit);
  assert.equal(r.roas,6);
  assert.equal(r.cap,100000);
  assert.ok(!r.growth?.options?.length);
 }
});
test('perbandingan dua mode akselerasi dari pesanan yang seluruhnya belum cair',()=>{
 const r=pending(14,{roas:8},(d,s)=>d>7?{settings:{...s,rapidBoost:'on'},spend:85000}:{});
 assert.match(r.action,/nonaktif/);
 assert.equal(r.week.profit,null);
 assert.equal(r.previous.profit,null);
});
