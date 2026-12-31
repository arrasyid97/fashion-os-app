'use strict';

// Input is one active products document per row, mapped by mapInventoryProductDocument.
function totals(products){
 let qty=0,value=0,missing=0;
 for(const p of products){
  const stock=Number(p.stokFisik)||0,hpp=Number(p.hpp)||0;
  qty+=stock;
  value+=stock*hpp;
  if(!hpp)missing++;
 }
 return {qty,value,missing,variants:products.length};
}

function assignProducts(models,products){
 const byModel=new Map(),groups=[];
 for(const model of models){
  const group={...model,variants:[]};
  groups.push(group);
  for(const id of model.modelIds){
   const key=String(id);
   if(!byModel.has(key))byModel.set(key,group);
   else if(byModel.get(key)!==group)byModel.set(key,null);
  }
 }
 const unmatched={groupKey:'__unlinked_inventory__',namaModel:'Model belum terhubung',fullModelNames:[],modelIds:[],variants:[],unlinked:true};
 for(const p of products){
  const group=byModel.get(String(p.model_id??''))||unmatched;
  group.variants.push(p);
 }
 if(unmatched.variants.length)groups.push(unmatched);
 return groups.map(g=>{
  const t=totals(g.variants);
  return {...g,totalStock:t.qty,totalNilaiStok:t.value};
 });
}
module.exports={totals,assignProducts};
