const test=require('node:test'),assert=require('node:assert/strict');
const {summary}=require('../server/production-summary.cjs');
const {combinationOperation}=require('../server/combination-production.cjs');
const from='2026-12-01',to='2026-12-26',root='combination_production/u';
const main={userId:'u',model:'A',role:'main',qty:298,cutRate:3000,worker:'Baihaqi',workerId:'x',date:from,workDate:from};
const sew={userId:'u',model:'A',qty:298,worker:'A ibeng',workerId:'y',workDate:from,status:'finished',finishedDate:to,good:298,reject:0,labor:4292000};
function fixture(){
 const rows=new Map([[root,{version:1}],['users/u',{subscriptionStatus:'active',subscriptionEndDate:'2027-01-01'}],[root+'/lots/old',main],[root+'/batches/old',sew],['products/dress',{physical_stock:298}],['fabric_stock/roll',{sisaYard:15}],[root+'/workers/y',{name:'A ibeng'}]]);
 const ref=path=>({path,id:path.split('/').pop(),collection:n=>query(path+'/'+n),get:async()=>({ref:ref(path),id:path.split('/').pop(),data:()=>rows.get(path),exists:rows.has(path)})});
 const query=(p,filters=[])=>({doc:id=>ref(p+'/'+id),where:(k,op,v)=>query(p,[...filters,r=>op==='=='?r[k]===v:op==='>='?r[k]>=v:op==='<='?r[k]<=v:r[k]<v]),limit:()=>query(p,filters),get:async()=>{
 const docs=await Promise.all([...rows.keys()].filter(k=>k.startsWith(p+'/')&&filters.every(f=>f(rows.get(k)))).map(k=>ref(k).get()));return {docs,size:docs.length};
 }});
 const db={collection:query,runTransaction:async fn=>{
 const writes=[];const tx={get:r=>r.get(),set:(r,v,o)=>writes.push(()=>rows.set(r.path,{...o?.merge?rows.get(r.path):{},...v})),update:(r,v)=>writes.push(()=>rows.set(r.path,{...rows.get(r.path),...v}))};
 const result=await fn(tx);writes.forEach(w=>w());return result;
 }};
 return {rows,run:input=>combinationOperation({db,userId:'u',input,now:new Date(to+'T06:00:00Z')})};
}
test('298 set dan 84 panel hanya menagih 298 potongan, QC sekali',()=>{
 const r=summary([main,{...main,role:'panel',qty:84}],[sew],from,to);
 assert.equal(r.totals.cut,894000);assert.equal(r.totals.sew,4292000);assert.equal(r.totals.due,5186000);assert.equal(r.totals.good,298);assert.equal(r.models[0].panel,84);
});
test('Pekerjaan bulan lalu tetap terlihat tanpa menambah tagihan sebelum QC',()=>{
 const r=summary([],[{...sew,status:'reserved',workDate:'2026-11-19',finishedDate:'',suggestedLaborRate:12000}],from,to);
 assert.equal(r.totals.open,298);assert.equal(r.totals.due,0);assert.equal(r.models[0].sent,0);
});
const start={action:'startProduction',confirmArchive:true,version:1,operationId:'fresh'};
test('Arsip memisahkan potongan dan jahit, tanpa menulis stok, kain, atau pekerja',async()=>{
 const {rows,run}=fixture(),before=structuredClone(rows);
 const get=()=>run({action:'report',from,to});
 assert.equal((await get()).sewing.length,1);
 await assert.rejects(run({...start,version:0}));await assert.rejects(run({...start,confirmArchive:false}));
 await run(start);await run(start);
 const r=await get();assert.equal(r.live,true);assert.equal(r.sewing.length+r.cuts.length,0);
 for(const [k,v] of before)if(k!==root)assert.deepEqual(rows.get(k),v);
 assert.equal((await run({action:'report',from,to,archive:true})).cuts.length,1);
 await assert.rejects(run({...start,operationId:'second',version:2}));
 await assert.rejects(run({action:'reserve',operationId:'stale'}),/diarsipkan/);
});
test('Lunas sesuai pekerja, tanggal dan nominal aktual, tidak ganda',async()=>{
 const {run,rows}=fixture();await run(start);
 rows.set(root+'/lots_live/new',main);rows.set(root+'/batches_live/new',sew);
 const pay={action:'recordWages',operationId:'pay',ids:['new'],kind:'cut',live:true,date:to,worker:'Baihaqi',workerId:'x',total:894000};
 await assert.rejects(run({...pay,total:1}));await assert.rejects(run({...pay,worker:'Lain'}));await assert.rejects(run({...pay,date:'2027-01-01'}));
 await run(pay);await run(pay);await assert.rejects(run({...pay,operationId:'again'}));
 await run({...pay,operationId:'pay2',kind:'sew',worker:'A ibeng',workerId:'y',total:4292000});
 const r=await run({action:'report',from,to});
 const {totals}=summary(r.cuts,r.sewing,from,to);assert.equal(totals.due,0);assert.equal(totals.paid,5186000);
 assert.equal(rows.get('products/dress').physical_stock,298);
});
