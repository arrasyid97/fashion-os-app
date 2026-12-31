const test=require('node:test');
const assert=require('node:assert/strict');
const {jsPDF}=require('jspdf');
const r=require('../server/business-reports.cjs');
const {summary}=require('../server/production-summary.cjs');
const {render}=require('../server/business-pdf.cjs');
const stamp='2026-12-31 12:30';
function pdf(report){
 const doc=render(jsPDF,report,stamp);
 assert.equal(doc.internal.pageSize.width,360);
 assert.equal(doc.output().slice(0,5),'%PDF-');
 return doc;
}
test('Finance distinguishes outflow, income and cash, rejects discrepancies',()=>{
 const entries=[{jenis:'pemasukan_lain',kategori:'Pencairan Shopee',tanggal:{seconds:1798200000},jumlah:840000},{jenis:'biaya',tanggal:'2026-12-25',kategori:'Biaya kirim',amount:15000,catatan:'Ongkir pesanan langsung'}];
 const cash={totalIncome:840000,totalOutflow:15000,operatingOutflow:15000,productionOutflow:0,partnershipOutflow:0,netCashFlow:825000};
 const report=r.finance(entries,'Arus kas usaha','Seluruh catatan',cash);
 assert.equal(report.metrics[0][1],'Rp825.000');pdf(report);
 assert.equal(r.finance(entries.slice(1),'Pengeluaran','Hari ini').metrics[0][1],'Rp15.000');
 assert.throws(()=>r.finance(entries,'Arus kas usaha','', {...cash,totalIncome:0}));
 assert.throws(()=>r.period('by_date_range','',''));
 assert.throws(()=>r.finance([{tanggal:'2026-01-01',jumlah:'abc'}],'Pengeluaran',''));
});
test('Inventory includes zero and negative stock at signed cost',()=>{
 const report=r.inventory([{namaModel:'REISHA',totalStock:1,totalNilaiStok:95000,variants:[3,0,-2].map((stokFisik,i)=>({stokFisik,hpp:95000,warna:'Vanilla',varian:['M','L','XL'][i],sku:'REI-0'+i}))}],'','all');
 assert.deepEqual(report.metrics.map(x=>x[1]),['Rp95.000','1 pcs','3','1','1','0']);
 assert.match(report.sections[0].items[2].lines[0],/-2 pcs/);pdf(report);
});
test('Prices cover all pages, per-store values and missing prices',()=>{
 const products=Array.from({length:65},(_,i)=>({model:'SYIRA',sku:'SY-'+i,hpp:90000,color:'Burgundy',size:'L',hargaJual:{a:175000,b:i?180000:null}}));
 const report=r.prices(products,[{name:'Shopee',id:'a'},{name:'TikTok',id:'b'}],'Semua varian aktif');
 assert.equal(report.sections[0].items.length,65);
 assert.equal(report.metrics[4][1],'1');
 assert.match(report.sections[0].items[64].lines.at(-1),/180.000/);
 assert.ok(pdf(report).getNumberOfPages()>10);
});
test('Production keeps open work separate from QC, unpaid fees and missing rates',()=>{
 const report=summary([{date:'2026-12-01',qty:10,role:'main',cutRate:3000,worker:'A'},{date:'2026-12-02',qty:2,role:'main',cutRate:null}],[
 {status:'reserved',qty:7,workDate:'2026-11-30',model:'REISHA',worker:'B'},
 {status:'finished',finishedDate:'2026-12-10',good:5,reject:1,labor:75000,worker:'C',paid:{amount:75000,date:'2026-12-11'}}],'2026-12-01','2026-12-31');
 const data=r.production({report,scope:'Produksi aktif · Desember 2026',detail:[],losses:[],totals:{main:12,panel:0}});
 assert.deepEqual(data.metrics.slice(0,7).map(x=>x[1]),['7 pcs','5 pcs','1 pcs','Rp30.000','Rp75.000','Rp75.000','Rp30.000']);
 assert.match(data.note,/1 tarif/);pdf(data);
});
test('Long notes paginate and empty selection cannot produce a blank report',()=>{
 const data=r.finance([{jenis:'biaya',jumlah:12000,tanggal:'2026-12-01',catatan:'Catatan '.repeat(900)}],'Pengeluaran','Hari ini');
 assert.ok(pdf(data).getNumberOfPages()>3);
 assert.throws(()=>pdf(r.inventory([],'','all')));
});
