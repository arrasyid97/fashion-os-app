const test=require('node:test');
const assert=require('node:assert/strict');
const {compare,evaluate,readBep}=require('../server/roas-bep.cjs');
test('BEP opsional dan desimal Indonesia',()=>{
 assert.equal(readBep('4,25'),4.25);
 assert.equal(readBep(''),null);
 for(const x of ['a',0,-2,1001,1.001])assert.ok(Number.isNaN(readBep(x)));
});
test('Bandingkan omzet asli sebelum pembulatan',()=>{
 for(const [omzet,state] of [[0,'below'],[39999,'below'],[40000,'even'],[50000,'between'],[60000,'target']])
  assert.equal(compare({omzet,spend:10000},4,6).state,state);
 for(const row of [{spend:0},{duplicate:true},{days:6},{omzet:null}])
  assert.equal(compare({omzet:50000,spend:10000,...row},4,6).state,'waiting');
});
test('Jaga batas rugi dan saran anggaran',()=>{
 const r={current:{cap:25000,base:25000,roas:6,bepRoas:4},week:{omzet:50000,spend:10000},evaluation:{ready7:true},growth:{},cap:35000,base:35000,action:'Naik'};
 assert.equal(evaluate(r,'shopee').growth,null);
 assert.equal(evaluate(r,'shopee').cap,25000);
 assert.equal(evaluate({...r,action:'Jeda dan evaluasi'},'shopee').action,'Jeda dan evaluasi');
 assert.equal(evaluate({...r,current:{...r.current,bepRoas:null}},'shopee').action,'Naik');
 assert.equal(evaluate({...r,week:{...r.week,omzet:70000}},'shopee').action,'Naik');
});
for(const engine of ['ads-analytics','shopee-ads'])for(const platform of ['shopee','tiktok']){
 test(engine+' '+platform+' evaluasi 7 hari',()=>{
 const api=require('../server/'+engine+'.cjs');
 const s=api.settings({step:10,priorQty:0,launchDays:7,base:25000,cap:25000,mode:'target',roas:6,bepRoas:'4,00',rapidBoost:'off',target:10000,lossLimit:25000,manualCap:null,minTest:100000,maxTest:175000});
 const rows=Array.from({length:7},(_,i)=>({date:'2026-12-0'+(i+1),logged:true,settings:s,cap:s.cap,qty:1,spend:10000,omzet:50000,hpp:10000,condition:'Lancar',orderCount:1,final:false}));
 const run=()=>api.analyze(rows,s,'2026-12-07',platform,'2026-12-08');
 assert.equal(run().breakEven.state,'between');
 assert.match(run().reason,/belum mencapai target/);
 rows[0].omzet=0;rows[1].omzet=0;
 assert.equal(run().breakEven.shortfall,30000);
 rows.pop();
 assert.equal(run().breakEven.state,'waiting');
 });
}
