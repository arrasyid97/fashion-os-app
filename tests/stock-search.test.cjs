const test=require('node:test');
const assert=require('node:assert/strict');
const lookup=require('../server/stock-search.cjs');
const {activeInventory}=require('../server/inventory-value.cjs');
const {inventory}=require('../server/business-reports.cjs');
const models=['REISHA','SYIRA'].map((namaModel,i)=>({namaModel,groupKey:namaModel,modelIds:[i+1]}));
const stock=activeInventory(models,[
 [1,'Blush Pink','M',2],[1,'Blush Pink','XL',-1],[1,'Vanilla','L',0],
 [2,'Vanilla','M',4],[2,'Vanilla','XXL',5],[3,'Vanilla','M',65]
].map(([model_id,warna,varian,stokFisik],i)=>({docId:String(i),model_id,warna,varian,stokFisik,hpp:100000,sku:'FO-XLM'+i})));
const pick=f=>lookup.select(stock.groups,f,2);
const ids=f=>pick(f).flatMap(g=>g.variants.map(p=>p.docId));
test('Mixed keywords match one variant in any order, exact size and SKU',()=>{
 assert.deepEqual(ids({query:' pink   M reisha '}),['0']);
 assert.deepEqual(ids({query:'l'}),['2']);
 assert.deepEqual(ids({query:'Vanilla M'}),['3']);
 assert.deepEqual(ids({query:'XL'}),['1']);
 assert.deepEqual(ids({query:'fo-xlm4'}),['4']);
 assert.deepEqual(ids({query:'REISHA Vanilla XL'}),[]);
});
test('Options depend on active model and color, exclude unrelated history',()=>{
 assert.deepEqual(lookup.choices(stock.groups,'REISHA','Blush Pink'),{models:['REISHA','SYIRA'],colors:['Blush Pink','Vanilla'],sizes:['M','XL']});
 assert.deepEqual(ids({model:'SYIRA',color:'vanilla',size:'M'}),['3']);
 assert.deepEqual(ids({}),['0','1','2','3','4']);
});
test('Stock state applies to each SKU including zero and negative quantities',()=>{
 for(const [status,expected] of Object.entries({minus:['1'],habis:['2'],menipis:['0'],aman:['3','4']}))assert.deepEqual(ids({status}),expected);
 const [row]=lookup.cards(pick({model:'REISHA',color:'Blush Pink'}));
 assert.equal(row.qty,1);assert.equal(row.items.length,2);
});
test('PDF filter shares matched rows, unfiltered total stays unchanged',()=>{
 const groups=pick({query:'pink xl'});
 const report=inventory(groups,'pink xl','all',stock.totals);
 assert.equal(groups[0].totalNilaiStok,-100000);
 assert.equal(report.sections[0].items.length,1);
 assert.equal(report.metrics[0][1],'Rp1.000.000');
 assert.equal(report.metrics[1][1],'Rp-100.000');
 assert.equal(stock.groups[0].variants.length,3);
});
