const test=require('node:test');
const assert=require('node:assert/strict');
const {buildAdsBook}=require('../server/ads-export.cjs');
const analytics=require('../server/ads-analytics.cjs');
// Capture the exact arrays passed to SheetJS, without browser file downloads.
const X={utils:{book_new:()=>({}),aoa_to_sheet:rows=>({rows}),book_append_sheet:(book,ws,name)=>{book[name]=ws.rows;}}};
const settingsData={marketplaces:[{id:'1',name:'Shopee A'},{id:'2',name:'Shopee B'},{id:'3',name:'TikTok'}],modelProduk:[{id:'a',namaModel:'REISHA'},{id:'b',namaModel:'SYIRA'}]};
const settings={base:100000,cap:100000,roas:11,bepRoas:6.5,rapidBoost:'on',mode:'target',target:10000,lossLimit:25000,maxTest:175000};
const day=n=>'2026-12-'+String(n).padStart(2,'0');
const selection={platform:'shopee',channelId:'1',model:'REISHA',date:day(31)};
const params={X,settingsData,selection,today:day(31)};
const log={...selection,settings,condition:'Lancar',spend:50000};
const order={channelId:'1',tanggalPesanan:day(28),tanggalTerkirim:day(30),items:[{modelId:'a',qty:1,omzetProduk:200000,hpp:80000}]};
const all={logs:[...Array.from({length:31},(_,i)=>({...log,date:day(i+1),specialOrders:i===27?['00123','PO2']:[]})),
 {...log,channelId:'2',specialOrders:['OTHER']},{...log,model:'SYIRA'},{...log,platform:'tiktok',channelId:'3'}],
 transactions:[{...order,marketplaceOrderId:'00123',adsBuyerKey:'secret'},{...order,marketplaceOrderId:'002',adsBuyerKey:'secret'},
 {...order,marketplaceOrderId:'003',adsBuyerKey:'another'},{...order,channelId:'2',marketplaceOrderId:'PO2'}],expenses:[],reports:[]};
test('Selected workbook isolates store, platform, model, all history pages and matching markers',async()=>{
 const {book,filename,count}=await buildAdsBook({...params,all});
 assert.equal(count,31);
 assert.equal(filename,'Fashion-OS-Shopee-REISHA-2026-12-31.xlsx');
 assert.equal(book.Harian.length,32);
 for(const [k,rows] of Object.entries(book))for(const r of rows.slice(1)){
  assert.equal(r.length,rows[0].length,k);
  if(k!=='Panduan')assert.deepEqual(r.slice(0,3),['Shopee','Shopee A','REISHA']);
 }
 assert.doesNotMatch(JSON.stringify(book),/secret|another|OTHER|SYIRA/);
 assert.deepEqual(book['Seragaman dan PO'].slice(1).map(r=>r.slice(4)),[['00123','Cocok dengan pengiriman',day(28)],['PO2','Belum cocok',null]]);
 const d=book['Pembeli Shopee'][1];
 assert.deepEqual(d.slice(5,13),[3,3,2,2,2,2,400000,1]);
 assert.equal(d.at(-1),200000/784000);
 assert.equal(d.at(-2),600000/784000);
 const result=analytics.calculateAds({ctx:analytics.adsContext(settingsData,'1','shopee'),model:'REISHA',platform:'shopee',date:day(31),today:day(31),logRows:all.logs.filter(l=>l.platform==='shopee'),reportRows:[],transactions:all.transactions});
 assert.deepEqual(book.Evaluasi[1].slice(6,8),[result.analysis.action,result.analysis.reason]);
});
test('All stores still available, TikTok does not inherit Shopee acceleration or PO rows',async()=>{
 const full=await buildAdsBook({...params,all,selection:null});
 assert.equal(full.groups,4);
 const {book}=await buildAdsBook({...params,all,selection:{...selection,platform:'tiktok',channelId:'3'}});
 assert.equal(book.Evaluasi[1][9],null);
 assert.equal(book['Pembeli Shopee'],undefined);
 assert.equal(book['Seragaman dan PO'],undefined);
});
test('Historical cutoff, no fallback to entire account when missing',async()=>{
 const result=await buildAdsBook({...params,all,selection:{...selection,date:day(27)}});
 assert.equal(result.count,27);
 assert.equal(result.book['Seragaman dan PO'],undefined);
 await assert.rejects(buildAdsBook({...params,all,selection:{...selection,model:'Missing'}}),/Belum ada catatan/);
});
test('Mobile PDF shares selected daily figures and keeps every date on one page',async()=>{
 const {collectAdsReport}=require('../server/ads-export.cjs');
 const {renderAdsPdf}=require('../server/ads-pdf.cjs');
 const {jsPDF}=require('jspdf');
 for(const choice of [selection,{...selection,platform:'tiktok',channelId:'3'}]){
  const report=await collectAdsReport({...params,all,selection:choice});
  const {book}=await buildAdsBook({...params,all,selection:choice});
  assert.deepEqual(report.dailyRows,book.Harian.slice(1));
  assert.deepEqual(report.summaryRows,book.Ringkasan.slice(1));
  const doc=renderAdsPdf(jsPDF,report);
  assert.equal(doc.internal.pageSize.width,360);
  assert.ok(doc.getNumberOfPages()>=2+Math.ceil(report.dailyRows.length/4));
  assert.equal(doc.output().slice(0,5),'%PDF-');
 }
});
test('Single after-cost ROAS on Shopee and TikTok, while cap, CPC and stored spend stay nominal',async()=>{
 for(const [platform,channelId] of [['shopee','1'],['tiktok','3']]){
  const chosen={...selection,platform,channelId,date:day(30)};
  const logs=Array.from({length:30},(_,i)=>({...log,...chosen,date:day(i+1),spend:100000,clicks:100,views:1000}));
  const transactions=logs.map(l=>({...order,channelId,marketplaceOrderId:'paid-'+l.date,tanggalPesanan:l.date,tanggalTerkirim:l.date,items:[{modelId:'a',qty:1,hpp:400000,omzetProduk:700000}]}));
  const sample={logs,transactions,expenses:[],reports:[]};
  const calculate=()=>analytics.calculateAds({...chosen,ctx:analytics.adsContext(settingsData,channelId,platform),today:day(31),transactions,logRows:logs,reportRows:[]});
  const result=calculate(),last=result.rows.at(-1);
  assert.deepEqual([last.spend,last.tax,last.admin,last.totalCost,last.cpo,last.estimatedProfit],[100000,11000,1000,112000,112000,188000]);
  assert.equal(result.analysis.week.ratio,6.25);
  assert.equal(result.analysis.outlook.month.actual,6.25);
  assert.equal(result.analysis.week.serapan,1);
  assert.equal(result.analysis.utilization[0].ratio,1);
  assert.ok(result.analysis.week.signal<0);
  for(const trend of result.trends)assert.equal(trend.current.roas,6.25);
  assert.equal(calculate().rows.at(-1).totalCost,112000);
  const {book}=await buildAdsBook({...params,selection:chosen,all:sample});
  assert.equal(book.Ringkasan[1][15],6.25);
  assert.equal(book.Ringkasan[1][10],1000);
  assert.deepEqual(book.Ringkasan[1].slice(-3),[3000000,330000,30000]);
  assert.equal(book.Harian[1][14],6.25);
  assert.equal(book.Harian[1][25],100);
  assert.equal(book['Data asli'][1][4],100000);
  assert.equal(logs[0].spend,100000);
 }
});
test('Proportional admin is shared across small spends, not a fixed daily charge',()=>{
 const {breakdown}=require('../server/ad-evaluation-cost.cjs');
 assert.deepEqual(breakdown(34000),{tax:3740,admin:340,totalCost:38080});
 assert.equal(breakdown(34000).admin+breakdown(66000).admin,1000);
 assert.deepEqual(breakdown(2000000),{tax:220000,admin:20000,totalCost:2240000});
 assert.equal(breakdown(0).totalCost,0);
});
