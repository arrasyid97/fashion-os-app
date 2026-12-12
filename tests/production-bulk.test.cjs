const test=require('node:test');
const assert=require('node:assert/strict');
const load=async()=>import('data:text/javascript;base64,'+require('node:fs').readFileSync(require('node:path').join(__dirname,'../src/production-bulk.js')).toString('base64'));
const norm=s=>String(s||'').trim().toLowerCase();
const recipe={mainFabric:'Golden Crush',panelFabric:'Golden Crush',panelColor:'Cream',panelName:'Panel tengah',pattern:'SALFA-V1'};
const variants=[{id:'a',namaModel:'Salfa',warna:'Hitam',ukuran:'L',combinationRecipe:recipe},{id:'b',namaModel:'Salfa',warna:'Mahogany',ukuran:'L',combinationRecipe:recipe},{id:'c',namaModel:'Salfa',warna:'Hitam',ukuran:'XL',combinationRecipe:recipe}];
const key=(m,part)=>part==='main'?'main:'+m.id:'panel:'+m.namaModel+':'+m.ukuran+':'+m.combinationRecipe.pattern;
test('bulk cut deduplicates shared panels but keeps sizes and main colors distinct',async()=>{
  const {bulkCutGroups}=await load();
  const g=bulkCutGroups(variants,['main','panel'],key,norm);
  assert.equal(g.length,3);assert.equal(g.find(x=>x.color==='Cream').components.length,2);
  assert.equal(g.find(x=>x.color==='Hitam').components.length,2);assert.equal(g.flatMap(x=>x.components).length,5);
});
test('candidates use selected compatible rolls, skip duplicates and exhausted stock',async()=>{
  const {bulkCutGroups,bulkCutCandidates}=await load();
  const g=bulkCutGroups(variants,['main'],key,norm),black=g.find(x=>x.color==='Hitam');
  const stock=[{id:'r',namaKain:'Golden Crush',warna:'Hitam',sisaYard:30},{id:'wrong',namaKain:'Golden Crush',warna:'Cream',sisaYard:30},{id:'empty',namaKain:'Golden Crush',warna:'Hitam',sisaYard:0}];
  const queued=[{modelId:'a',role:'main',fabricId:'r'}];
  const rows=bulkCutCandidates(g,{[black.id]:['r','r','wrong','empty']},stock,queued,f=>f.sisaYard,r=>key(variants.find(m=>m.id===r.modelId),r.role),norm);
  assert.deepEqual(rows,[{modelId:'c',role:'main',fabricId:'r'}]);
});
