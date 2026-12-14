const test=require('node:test');const assert=require('node:assert/strict');const {catalog,planRegistration}=require('../server/inventory-registration.cjs');
const models=[{"id":"m1","namaModel":"Salfa","warna":"Hitam","ukuran":"M"},{"id":"m2","namaModel":"Salfa","warna":"Hitam","ukuran":"L"},{"id":"m3","namaModel":"SALFA","warna":" hitam ","ukuran":"m"},{"id":"m4","namaModel":"Syira","warna":"Mocca","ukuran":"M","archived":true}],products=[{"id":"p1","model_id":"old","product_name":"salfa","color":"HITAM","variant":"M","hpp":96100,"physical_stock":3,"sku":"FO-OLD"}];
test('catalog checks existing inventory by ID and normalized identity; excludes archived and duplicate master entries',()=>{const rows=catalog(models,products);assert.equal(rows.length,2);assert.equal(rows.find(r=>r.modelId==='m1').existing[0].sku,'FO-OLD');});
test('valid new variant preserves chosen HPP',()=>assert.equal(planRegistration(models,products,[{modelId:'m2',hpp:97100}])[0].hpp,97100));
test('existing, duplicate, invalid HPP and inactive model all fail',()=>{for(const rows of [[{modelId:'m1',hpp:1}],[{modelId:'m2',hpp:1},{modelId:'m2',hpp:1}],[{modelId:'m2',hpp:0}],[{modelId:'m4',hpp:1}]])assert.throws(()=>planRegistration(models,products,rows));});

test('new registration does not require HPP and starts at zero',()=>assert.equal(planRegistration(models,products,[{modelId:'m2'}])[0].hpp,0));
