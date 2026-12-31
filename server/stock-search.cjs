'use strict';
const norm=v=>String(v??'').trim().toLowerCase().replace(/\s+/g,' ');
const sizes=['xxs','xs','s','m','l','xl','xxl','xxxl','xxxxl','xxxxxl'];
const compare=(a,b)=>a.localeCompare(b,'id',{numeric:true,sensitivity:'base'});
function sizeOrder(a,b){
 const rank=s=>{const n=sizes.indexOf(norm(s));return n<0?99:n;};
 return rank(a)-rank(b)||compare(a,b);
}
function choices(groups,model,color){
 const models=[],colors=new Map(),available=new Map();
 for(const g of groups){
  if(!g.variants.length)continue;
  models.push(g.namaModel);
  if(model&&model!==g.namaModel)continue;
  for(const p of g.variants){
   const c=norm(p.warna),s=norm(p.varian);
   if(c)colors.set(c,String(p.warna).trim());
   if(s&&(!color||norm(color)===c))available.set(s,String(p.varian).trim());
  }
 }
 return {models:models.sort(compare),colors:[...colors.values()].sort(compare),sizes:[...available.values()].sort(sizeOrder)};
}
function enabled(f){
 return !!(norm(f.query)||f.model||f.color||f.size||f.status&&f.status!=='all');
}
function matchesStock(q,status,min){
 switch(status){
  case 'minus':return q<0;
  case 'habis':return q===0;
  case 'menipis':return q>0&&q<=min;
  case 'aman':return q>min;
  default:return true;
 }
}
function select(groups,f,min){
 const tokens=norm(f.query).split(/[\s,·/]+/).filter(Boolean);
 const active=enabled(f),result=[];
 for(const g of groups){
  if(f.model&&g.namaModel!==f.model)continue;
  const variants=[];
  let totalStock=0,totalNilaiStok=0;
  for(const p of g.variants){
   const color=norm(p.warna),size=norm(p.varian),q=Number(p.stokFisik)||0;
   if(f.color&&norm(f.color)!==color||f.size&&norm(f.size)!==size||!matchesStock(q,f.status,min))continue;
   if(tokens.length){
    const sku=norm(p.sku),haystack=[norm(g.namaModel),color,size];
    if(!tokens.every(t=>sizes.includes(t)||/^\d+$/.test(t)?size===t||sku===t:haystack.some(v=>v.includes(t))||sku===t||t.length>=4&&sku.includes(t)))continue;
   }
   variants.push(p);totalStock+=q;totalNilaiStok+=q*(Number(p.hpp)||0);
  }
  if(!active||variants.length)result.push({...g,variants,totalStock,totalNilaiStok});
 }
 return result;
}
function cards(groups){
 const byColor=new Map();
 for(const g of groups)for(const p of g.variants){
  const key=JSON.stringify([g.groupKey,norm(p.warna)]);
  if(!byColor.has(key))byColor.set(key,{key,model:g.namaModel,color:p.warna||'Tanpa warna',items:[],qty:0,sizeCounts:new Map()});
  const row=byColor.get(key);
  row.sizeCounts.set(p.varian,(row.sizeCounts.get(p.varian)||0)+1);
  row.items.push(p);row.qty+=Number(p.stokFisik)||0;
 }
 return [...byColor.values()];
}
module.exports={select,choices,cards,enabled};
