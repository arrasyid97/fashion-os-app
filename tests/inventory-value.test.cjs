const test=require('node:test');
const assert=require('node:assert/strict');
const {totals,assignProducts}=require('../server/inventory-value.cjs');
const {inventory}=require('../server/business-reports.cjs');
const {render}=require('../server/business-pdf.cjs');
const {jsPDF}=require('jspdf');
const models=[{namaModel:'REISHA',modelIds:['a','a',2]}];
const products=[
 {docId:'p',model_id:'a',stokFisik:295,hpp:100000},
 {docId:'q',model_id:'old',stokFisik:12,hpp:100000},
 {docId:'m',model_id:'2',stokFisik:-1,hpp:100000},
 {docId:'z',model_id:'',stokFisik:0,hpp:0}
];
test('Full valuation counts all active documents once including disconnected and negative stock',()=>{
 const groups=assignProducts(models,products);
 assert.deepEqual(groups.map(g=>g.totalNilaiStok),[29400000,1200000]);
 assert.deepEqual(totals(products),{value:30600000,qty:306,variants:4,missing:1});
 const report=inventory(groups,'','all',totals(products));
 assert.equal(report.metrics[0][1],'Rp30.600.000');
 assert.match(report.sections[1].title,/belum terhubung/);
 assert.throws(()=>inventory(groups.slice(0,1),'','all',totals(products)));
 assert.throws(()=>inventory([groups[0],groups[0]],'','minus',totals(products)));
});
test('Filtered PDF distinguishes the dashboard total from the selected group subtotal',()=>{
 const groups=assignProducts(models,products);
 const report=inventory([groups[0]],'REISHA','minus',totals(products));
 assert.deepEqual(report.metrics.slice(0,3).map(m=>m[1]),['Rp30.600.000','Rp29.400.000','294 pcs']);
 assert.equal(report.sections.length,1);
 const doc=render(jsPDF,report,'2026-12-31 15:00');
 assert.ok(doc.getNumberOfPages()>0);
});
test('Ambiguous model identifiers never duplicate product value and HPP-only changes take effect',()=>{
 const p={...products[0]};
 const groups=assignProducts([...models,{namaModel:'Other',modelIds:['a']}],[p]);
 assert.equal(groups.filter(g=>g.variants.length).length,1);
 assert.ok(groups.at(-1).unlinked);
 p.hpp=90000;
 const report=inventory(assignProducts(models,[p]),'','all',totals([p]));
 assert.equal(report.metrics[0][1],'Rp26.550.000');
});
