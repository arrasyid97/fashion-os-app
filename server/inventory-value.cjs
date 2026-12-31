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

 for(const p of products){
  const group=byModel.get(String(p.model_id??''));
  if(group)group.variants.push(p);
 }

 return groups.map(g=>{
  const t=totals(g.variants);
  return {...g,totalStock:t.qty,totalNilaiStok:t.value};
 });
}
// Product history can outlive the model. Never reattach it by name alone.
function activeInventory(models,products){
 const groups=assignProducts(models,products);
 return {groups,totals:totals(groups.flatMap(g=>g.variants))};
}
module.exports={totals,assignProducts,activeInventory};
