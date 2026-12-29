const test=require('node:test'),assert=require('node:assert/strict');
const sheets=require('../server/finished-sheets.cjs');
const {settleOperations}=require('../server/fabric-shopping-operations.cjs');
test('Sheets uses QC day only and preserves text, formats, quantities and rupiah',()=>{
 const item={id:'a',status:'finished',finishedDate:'2026-12-29',workDate:'2026-11-18',model:'=1+2',color:'Navy',size:'L',qty:5,good:4,reject:1,labor:40000,totalCost:400000,hpp:100000};
 const filtered=sheets.finished([item,{...item,id:'b'},{...item,status:'reserved'},{...item,status:'cancelled'},{...item,finishedDate:'2026-12-30'}],'2026-12-01','2026-12-29');
 assert.equal(filtered.length,2);
 const {sheets:[summary,detail]}=JSON.parse(JSON.stringify(sheets.workbook(filtered,'QC')));
 assert.equal(summary.data[0].rowData[1].values[5].userEnteredValue.numberValue,8);
 assert.equal(detail.properties.gridProperties.frozenRowCount,1);
 assert.equal(detail.basicFilter.range.endRowIndex,3);
 const cells=detail.data[0].rowData[1].values;
 assert.deepEqual(cells[1].userEnteredValue,{stringValue:'=1+2'});
 assert.equal(cells[13].userEnteredValue.numberValue,400000);
 assert.match(cells[13].userEnteredFormat.numberFormat.pattern,/Rp/);
 assert.ok(sheets.copyText(filtered).includes("'=1+2"));
 assert.equal(sheets.summary([{...item,totalCost:null}])[1][8],null);
});
test('Rp100 per yard is tracked internally including grouped payment, repeat and correction',async()=>{
 const saved=new Map();
 const db={collection:name=>{
  assert.notEqual(name,'keuangan');
  return {doc:id=>({id}),where(){return this},name};
 },runTransaction:f=>f({get:ref=>ref.name==='fabric_stock'?{docs:[{data:()=>({userId:'u',jumlahBeliYard:60})}]}:{exists:saved.has(ref.id),data:()=>saved.get(ref.id)},set:(r,v)=>saved.set(r.id,v)})};
 const purchases=['a','b'].map(purchaseId=>({purchaseId,yard:60,rate:100}));
 const run=action=>settleOperations({db,userId:'u',input:{action,purchases,date:'2026-12-29'}});
 const result=await run('pay');
 assert.equal(result.recordedAmount,12000);assert.equal(result.expense,null);
 assert.ok(result.records.every(r=>!r.financeRecordId&&r.status==='paid'&&r.amount===6000));
 assert.equal((await run('pay')).alreadyPaid,true);
 assert.ok((await run('reopen_legacy')).records.every(r=>r.status==='unpaid'));
 for(const row of saved.values()){row.status='paid';row.financeRecordId='old';}
 await assert.rejects(run('reopen_legacy'),/Keuangan/);
});
