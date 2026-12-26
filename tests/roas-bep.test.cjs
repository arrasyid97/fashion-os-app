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
 assert.equal(run().outlook.week.actual,5);assert.equal(run().outlook.reviewDate,'2026-12-14');assert.equal(run().outlook.month.actual,null);
 assert.match(run().reason,/belum mencapai target/);
 rows[0].omzet=0;rows[1].omzet=0;
 assert.equal(run().breakEven.shortfall,30000);
 rows.pop();
 assert.equal(run().breakEven.state,'waiting');
 });
}
const {outlook,growthBlock}=require('../server/roas-bep.cjs');
const history=(n,ratio=10)=>Array.from({length:n},()=>({spend:10000,omzet:ratio*10000}));
const plan=days=>outlook(days,4,6,true,true);
test('Tren ROAS tertimbang dengan periode terpisah',()=>{
 const p=plan([...history(7,9),...history(7,6),...history(16,7),...history(30,10)]);
 assert.equal(p.trend,50);
 assert.equal(p.fortnight.actual,7.5);
 assert.ok(p.longTrend<0);
 assert.ok(growthBlock(p,20,630000,12000));
 const days=history(30);days[0]={spend:40000,omzet:100000};
 assert.equal(plan(days).week.actual,7);
 days[15]=null;
 assert.equal(plan(days).month.actual,null);
});
test('Uji kenaikan sesuai panjang riwayat dan ROAS simulasi',()=>{
 const p=plan(history(14));
 assert.equal(growthBlock(p,20,700000,12000),null);
 assert.ok(growthBlock(p,30,700000,13000));
 assert.equal(growthBlock(plan(history(30)),50,700000,15000),null);
 assert.ok(growthBlock(p,10,450000,11000));
 assert.ok(growthBlock(plan([...history(7),...history(7,4)]),10,700000,11000));
 assert.ok(growthBlock(plan([...history(14,7),...history(16,1)]),10,490000,11000));
 assert.match(plan(history(14,3)).next,/Dua pekan/);
});
