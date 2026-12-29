const test=require('node:test'),assert=require('node:assert/strict');
const {summary}=require('../server/production-summary.cjs');
const {combinationOperation}=require('../server/combination-production.cjs');
const from='2026-12-01',to='2026-12-26',root='combination_production/u';
const main={userId:'u',model:'A',role:'main',qty:298,cutRate:3000,worker:'Baihaqi',workerId:'x',date:from,workDate:from};
const sew={userId:'u',model:'A',qty:298,worker:'A ibeng',workerId:'y',workDate:from,status:'finished',finishedDate:to,good:298,reject:0,labor:4292000};
function fixture(){
 const rows=new Map([[root,{version:1}],['users/u',{subscriptionStatus:'active',subscriptionEndDate:'2027-01-01'}],[root+'/lots/old',main],[root+'/batches/old',sew],['products/dress',{physical_stock:298}],['fabric_stock/roll',{sisaYard:15}],[root+'/workers/y',{name:'A ibeng'}]]);
 const ref=path=>({path,id:path.split('/').pop(),collection:n=>query(path+'/'+n),get:async()=>({ref:ref(path),id:path.split('/').pop(),data:()=>rows.get(path),exists:rows.has(path)})});
 let serial=0;const query=(p,filters=[])=>({orderBy:()=>query(p,filters),doc:(id='auto'+(++serial))=>ref(p+'/'+id),where:(k,op,v)=>query(p,[...filters,r=>op==='=='?r[k]===v:op==='>='?r[k]>=v:op==='<='?r[k]<=v:r[k]<v]),limit:()=>query(p,filters),get:async()=>{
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

function productionFixture(){
 const {run,rows}=fixture();
 const models=['Hitam','Merah'].map((warna,i)=>({id:'m'+i,namaModel:i?'Salfa':'Syira',ukuran:i?'XL':'M',warna,hargaCutting:3000,biayaProsesLainnya:0,hargaJahit:14000}));
 rows.set('settings/u',{modelProduk:models,fabricCategories:[{namaKain:'Crepe',warna:['Hitam','Merah'],hargaPerYard:22000}]});
 rows.set(root+'/workers/c',{userId:'u',role:'tukang potong',name:'Baihaqi'});
 rows.set(root+'/workers/y',{userId:'u',role:'penjahit',name:'Ibeng'});
 rows.set('products/p',{userId:'u',model_id:'m0',color:'Hitam',variant:'M',sku:'A',physical_stock:10});
 const cuts=models.map(m=>({modelId:m.id,workerId:'c',fabric:'Crepe',color:m.warna,role:'main',rate:22000,qty:5,yard:12.5}));
 return {run,rows,cuts};
}
test('Potong campuran, alokasi jahit, cacat terpisah dan pengiriman ulang',async()=>{
 const {run,rows,cuts}=productionFixture();
 const cut={action:'manualCut',rows:cuts,workDate:from,operationId:'cut'};
 const result=await run(cut);assert.equal(result.lotIds.length,2);
 assert.equal(rows.get(root+'/lots/'+result.lotIds[0]).cost,275000);
 const job={action:'reserveMany',workDate:from,rows:[{modelId:'m0',productId:'p',qty:5,workerId:'y'}],operationId:'job'};
 const {batchIds}=await run(job);
 await assert.rejects(run({...job,operationId:'again'}),/kurang/);
 const before=structuredClone(rows);
 const defect={...cuts[0],date:to,action:'defect',part:'Belakang',batchId:batchIds[0],cm:100,basis:90,operationId:'def1'};
 assert.equal((await run(defect)).cost,24444);
 await run(defect);
 assert.equal((await run({...defect,basis:91.44,operationId:'def2'})).cost,24059);
 const list=await run({action:'list'});
 assert.equal(list.defects.length,2);assert.equal(list.lots.length,1);assert.deepEqual(list.fabric,[]);
 for(const [k,v] of before)if(k!==root)assert.deepEqual(rows.get(k),v);
 assert.deepEqual(rows.get('fabric_stock/roll'),{sisaYard:15});
 assert.equal(rows.get('products/p').physical_stock,10);
 assert.equal([...rows.keys()].some(k=>k.startsWith('fabric_movements/')),false);
});
test('Harga palsu, warna salah, ukuran cm salah dan koreksi yard',async()=>{
 const {run,rows,cuts}=productionFixture();
 const input={action:'manualCut',workDate:to,operationId:'cut'};
 for(const patch of [{rate:1},{color:'Biru'},{fabric:'X'}])await assert.rejects(run({...input,rows:[cuts[1],{...cuts[0],...patch}]}));
 await assert.rejects(run({...cuts[0],action:'defect',part:'Lengan',cm:-1,basis:90,operationId:'bad'}));
 const {lotIds}=await run({...input,rows:[cuts[0]]});
 const patch={action:'correctCut',lotId:lotIds[0],operationId:'corr',expectedVersion:0,expectedQty:5,expectedYard:12.5,qty:5,yard:11.25,reason:'Salah ketik'};
 await run(patch);
 assert.equal(rows.get(root+'/lots/'+lotIds[0]).cost,247500);
 assert.equal(rows.get('fabric_stock/roll').sisaYard,15);
 await assert.rejects(run({...patch,operationId:'retry'}));
});
test('Mulai lagi setelah arsip uji coba menjaga dua arsip dan menolak formulir lama',async()=>{
 const {run,rows,cuts}=productionFixture();
 await run(start);
 await run({action:'manualCut',workDate:from,rows:cuts,operationId:'first',live:true});
 await run({...start,operationId:'restart',version:3,restart:true,live:true});
 const read=archive=>run({action:'report',from,to,archive});
 assert.equal((await read(false)).cuts.length,0);
 assert.equal((await read(true)).cuts.length,2);
 assert.equal((await read('trial')).cuts.length,1);
 await assert.rejects(run({action:'manualCut',rows:cuts,operationId:'stale',live:true}));
 assert.equal(rows.get('fabric_stock/roll').sisaYard,15);
});
test('Stok opname dari halaman Stok Kain tetap dapat memperbarui saldo sendiri',async()=>{
 const {rows,run}=productionFixture();
 rows.set('fabric_stock/roll',{userId:'u',jumlahBeliYard:20,sisaYard:15});
 const before=structuredClone(rows.get(root+'/lots/old'));
 await run({action:'physicalCount',operationId:'count',confirmPhysical:true,rows:[{fabricId:'roll',actualYard:13,expectedYard:15}]});
 assert.equal(rows.get('fabric_stock/roll').sisaYard,13);
 assert.deepEqual(rows.get(root+'/lots/old'),before);
});

test('60 yard dibagi M dan L, termasuk koreksi dan batas roll',async()=>{
 const {run,rows,cuts}=productionFixture();
 const model=rows.get('settings/u').modelProduk;
 model[1]={...model[0],id:'m1',ukuran:'L'};
 const m={...cuts[0],basis:90,roll:1,unit:'yard',capacity:60,perCm:210,qty:10};
 const l={...m,modelId:'m1',perCm:220,qty:15};
 const input={action:'manualCut',unit:'cm',rows:[m,l],workDate:from,operationId:'split'};
 await assert.rejects(run({...input,rows:[m,{...l,perCm:220.01}]}),/melebihi/);
 const {lotIds}=await run(input);
 const lot=rows.get(root+'/lots/'+lotIds[0]);
 assert.equal(lot.measurement.totalCm,2100);
 assert.equal(lot.cost,513333);
 const report=await run({action:'report',from,to});
 assert.equal(report.cuts.reduce((n,c)=>n+(c.measure?.totalCm||0),0),5400);
 assert.equal(report.cuts.reduce((n,c)=>n+(c.measure?.cost||0),0),1320000);
 const edit={action:'correctCut',lotId:lotIds[0],expectedVersion:0,expectedQty:10,expectedYard:lot.yard,qty:10,perCm:211,reason:'Ukur ulang',operationId:'adjust'};
 await assert.rejects(run(edit),/melebihi/);
 await run({...edit,perCm:209.5});
 assert.equal(rows.get(root+'/lots/'+lotIds[0]).measurement.totalCm,2095);
 assert.equal(rows.get('fabric_stock/roll').sisaYard,15);
});
test('Roll berbeda, tiga alokasi, desimal dan konversi standar',()=>{
 const {validateRolls}=require('../server/production-length.cjs');
 const r={fabric:'K',color:'B',basis:91.44,roll:1,unit:'cm',capacity:274.32,perCm:91.44,qty:1,rate:22000};
 assert.equal(validateRolls([r,r,r,{...r,roll:2},{...r,color:'C'}]).reduce((n,m)=>n+m.cost,0),110000);
 assert.throws(()=>validateRolls([r,r,r,r]),/melebihi/);
 for(const perCm of [0,-1,1.111,NaN])assert.throws(()=>validateRolls([{...r,perCm}]));
});
test('Yard per roll, berbagi ukuran dan memisahkan roll baru yang panjangnya sama',()=>{
 const {assignRolls,validateRolls}=require('../server/production-length.cjs');
 const base={fabric:'Golden Crush',color:'Blush pink',qty:8,rate:26100,basis:90,perCm:214};
 const entries=[60,'',55,55,'',55.5].map((yards,index)=>({...base,index,yards,part:'main'}));
 entries[1].perCm=220;
 entries[3].color='Navy';
 const groups=assignRolls(entries);
 assert.deepEqual(groups.map(g=>g.capacity),[60,60,55,55,55,55.5]);
 assert.deepEqual(groups.map(g=>g.roll),[1,1,2,1,2,3]);
 const rows=entries.map((e,i)=>({...e,...groups[i]}));
 const measured=validateRolls(rows);
 assert.equal(measured[0].limitCm-measured[0].totalCm,3688);
 assert.equal(measured[2].limitCm,4950);
 rows[1].qty=17;
 assert.throws(()=>validateRolls(rows),/melebihi/);
});
