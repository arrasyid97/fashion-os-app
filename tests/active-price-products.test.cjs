const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const load=()=>import('data:text/javascript;base64,'+fs.readFileSync(path.join(__dirname,'../src/active-price-products.js')).toString('base64'));
const models=[{"id":"salfa-m","namaModel":"Salfa"},{"id":"old","namaModel":"Old","archived":true},{"id":"syira-m","namaModel":"SYIRA"}];
const products=[{"docId":"a","model_id":"salfa-m","userId":"u"},{"docId":"b","model_id":"safeeya","nama":"Safeeya","userId":"u"},{"docId":"c","model_id":"shanum","nama":"Shanum","userId":"u"},{"docId":"d","modelId":"syira-m","userId":"u"},{"docId":"e","model_id":"old","userId":"u"},{"docId":"f","model_id":"salfa-m","deleted":true,"userId":"u"},{"docId":"g","nama":"Salfa","userId":"u"},{"docId":"h","model_id":"salfa-m","userId":"other"}];
test('price editor excludes missing, archived, deleted, unlinked and other-account products',async()=>{
 const {activePriceProducts}=await load();
 assert.deepEqual(activePriceProducts(products,models,'u').map(p=>p.docId),['a','d']);
});
test('empty model master does not expose orphaned inventory',async()=>{
 const {activePriceProducts}=await load();
 assert.deepEqual(activePriceProducts(products,[],'u'),[]);
});
test('removing a model immediately excludes its variants without modifying inventory records',async()=>{
 const {activePriceProducts}=await load();
 assert.deepEqual(activePriceProducts(products,models.filter(m=>m.id!=='salfa-m'),'u').map(p=>p.docId),['d']);
 assert.equal(products.length,8);
});

test('hidden model names suppress all matching variants while preserving other models',async()=>{
 const {activePriceProducts}=await load();
 assert.deepEqual(activePriceProducts(products,models,'u',[' SALFA ']).map(p=>p.docId),['d']);
 assert.deepEqual(activePriceProducts(products,models,'u',[]).map(p=>p.docId),['a','d']);
});
