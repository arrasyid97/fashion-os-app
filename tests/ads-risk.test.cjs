const test=require('node:test');
const assert=require('node:assert/strict');
const ads=require('../server/ads-analytics.cjs');
const api=require('../server/shopee-ads.cjs');
const config={base:100000,cap:100000,roas:11,bepRoas:6.5,rapidBoost:'off',mode:'target',target:10000,minTest:100000,maxTest:175000,priorQty:0,step:10};
function run(spends,overrides={},platform='shopee',today='2026-12-10'){
 const settings=Object.freeze({...config,...overrides});
 const rows=spends.map((spend,i)=>({date:'2026-12-0'+(i+1),logged:true,settings,cap:settings.cap,condition:'Lancar',spend,qty:0,hpp:0,omzet:0,orderCount:0,final:false}));
 return ads.analyze(rows,settings,rows.at(-1).date,platform,today);
}
for(const module of [ads,api]){
 test('Batas boleh kosong di '+(module===ads?'evaluasi':'API'),()=>{
  for(const v of [undefined,null,0,'']){
   const s=module.settings({...config,lossLimit:v,manualCap:v});
   assert.equal(s.lossLimit,null);
   assert.equal(s.manualCap,null);
  }
  assert.throws(()=>module.settings({...config,lossLimit:-1}));
  assert.equal(module.settings({...config,manualCap:80000}).manualCap,80000);
 });
}
for(const channel of ['shopee','tiktok']){
 test(channel+' memakai median hari aktif dan mengabaikan hari berjalan',()=>{
  const r=run([15000,20000,100000,0,90000],{},channel,'2026-12-05');
  assert.equal(r.risk.sample,3);
  assert.equal(r.current.lossLimit,20000);
  assert.equal(r.risk.manual,false);
  assert.equal(run([50000,70000],{},channel).current.lossLimit,100000);
  assert.equal(run([120000,180000,130000],{cap:200000},channel).current.lossLimit,100000);
 });
 test(channel+' saran jeda setelah tiga hari dan batas khusus lama tetap berlaku',()=>{
  const r=run([30000,30000,30000],{lossLimit:0},channel);
  assert.equal(r.current.lossLimit,30000);
  assert.match(r.action,/jeda/i);
  const custom=run([30000,30000,30000],{lossLimit:110000,manualCap:120000},channel);
  assert.equal(custom.risk.manual,true);
  assert.equal(custom.current.lossLimit,110000);
  assert.equal(custom.current.manualCap,120000);
  assert.doesNotMatch(custom.action,/jeda/i);
 });
}
