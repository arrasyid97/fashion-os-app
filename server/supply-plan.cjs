'use strict';
const norm=s=>String(s||'').trim().toLowerCase();
function plan(rows,stage,items,packages=1){
 const lines=[];
 for(const r of rows){
  const eligible=stage==='qc'?['sew','zip']:stage==='return'?['zip','pack']:['pack'];
  if(!eligible.includes(r.kind))continue;
  const units=items.reduce((n,i)=>n+(!r.models.length||r.models.some(m=>norm(m)===norm(i.nama))?i.qty:0),0);
  if(!units)continue;
  const qty=r.rate*(r.kind==='pack'?packages:units);
  if(qty)lines.push({id:r.id,name:r.name,kind:r.kind,price:r.price,qty});
 }
 return lines;
}
function cost(lines){return lines.reduce((n,l)=>n+l.qty*l.price,0);}
function balance(rows){return rows.reduce((n,r)=>n+Math.max(0,r.stock)*r.price,0);}
module.exports={plan,cost,balance};
