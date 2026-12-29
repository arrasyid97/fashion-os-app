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
  for(const edit of [i=>i===0?{final:false}:{},i=>i===2?{logged:false}:{},(i,s)=>i<7?{settings:{...s,rapidBoost:'off'}}:{}]){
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
