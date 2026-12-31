const test=require('node:test');
const assert=require('node:assert/strict');
const {totals,activeInventory}=require('../server/inventory-value.cjs');
const {inventory}=require('../server/business-reports.cjs');
const {render}=require('../server/business-pdf.cjs');
const {jsPDF}=require('jspdf');
const models=['REISHA','SYIRA','SEENA','SALFA'].map((namaModel,i)=>({namaModel,modelIds:[i+1]}));
const products=[
 {docId:'p',model_id:'1',stokFisik:295,hpp:100000},
 {docId:'q',model_id:2,stokFisik:12,hpp:100000},
 {docId:'m',model_id:'3',stokFisik:-1,hpp:100000},
 {docId:'z',model_id:'4',stokFisik:0,hpp:0},
 {docId:'s',model_id:'old',nama:'Safeeya',warna:'Hitam',varian:'No.4',stokFisik:65,hpp:50000},
 {docId:'h',model_id:'',nama:'Shanum',warna:'Hitam',varian:'M',stokFisik:0,hpp:50000}
];
test('Historical products outside Settings do not inflate active inventory or appear in any PDF card',()=>{
 const snapshot=activeInventory(models,products);
 assert.deepEqual(snapshot.totals,{value:30600000,qty:306,variants:4,missing:1});
 assert.equal(totals(products).value-snapshot.totals.value,3250000);
 const report=inventory(snapshot.groups,'','all',snapshot.totals);
 assert.equal(report.metrics[0][1],'Rp30.600.000');
 assert.equal(report.sections.length,4);
 assert.doesNotMatch(JSON.stringify(report),/Shanum|Safeeya|3\.250\.000/);
 assert.throws(()=>inventory(snapshot.groups.slice(0,1),'','all',snapshot.totals));
 assert.throws(()=>inventory([snapshot.groups[0],snapshot.groups[0]],'','minus',snapshot.totals));
 const doc=render(jsPDF,report,'2026-12-31 15:00');
 assert.ok(doc.getNumberOfPages()>0);
});
test('Filters only change the subtotal',()=>{
 const snapshot=activeInventory(models,products);
 const report=inventory([snapshot.groups[0]],'REISHA','all',snapshot.totals);
 assert.deepEqual(report.metrics.slice(0,3).map(m=>m[1]),['Rp30.600.000','Rp29.500.000','295 pcs']);
 assert.equal(report.sections.length,1);
});
test('Settings changes, not hardcoded names, control eligibility. Duplicate or missing links never add value',()=>{
 const model={namaModel:'Nama baru',modelIds:['old','old']};
 assert.equal(activeInventory([...models,model],products).totals.value,33850000);
 assert.equal(activeInventory([model,{namaModel:'Other',modelIds:['old']}],products).totals.variants,0);
 assert.equal(activeInventory([],products).totals.variants,0);
 const p={...products[0],hpp:90000};
 assert.equal(activeInventory(models,[p]).totals.value,26550000);
 assert.equal(activeInventory(models,[{...p,nama:'REISHA',model_id:'removed'}]).totals.value,0);
});
