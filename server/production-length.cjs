'use strict';
const clean=s=>String(s||'').trim().replace(/\s+/g,' ').toLowerCase();
function rollKey(r){return JSON.stringify([clean(r.fabric),clean(r.color),r.roll]);}
function check(ok,message){if(!ok)throw Object.assign(Error(message),{status:400});}
function units(n){
 check(Number.isFinite(n)&&n>0&&n<=100000000&&Number(n.toFixed(2))===n,'Isi panjang positif dengan maksimal dua desimal.');
 return Math.round(n*100);
}
function measure(r){
 check([90,91.44].includes(r.basis),'Pilih panjang satu yard.');
 check(Number.isSafeInteger(r.qty)&&r.qty>0&&r.qty<=1000000,'Isi jumlah pcs bulat dan positif.');
 check(Number.isSafeInteger(r.roll)&&r.roll>=1&&r.roll<=9999,'Nomor roll antara 1 dan 9999.');
 check(Number.isSafeInteger(r.rate)&&r.rate>0&&r.rate<=1e9,'Harga kain tidak valid.');
 const divisor=units(r.basis),length=units(r.perCm)*r.qty;
 check(length<=divisor*1000000,'Panjang melebihi batas.');
 const capacity=r.capacity===''?null:units(r.capacity);
 check(['cm','yard'].includes(r.unit),'Satuan roll tidak valid.');
 const limit=capacity===null?null:r.unit==='yard'?Math.round(capacity*divisor/100):capacity;
 const cost=Number((BigInt(length)*BigInt(r.rate)+BigInt(divisor/2))/BigInt(divisor));
 return {method:'perPiece',basis:r.basis,perCm:r.perCm,totalCm:length/100,roll:r.roll,group:rollKey(r),limitCm:limit===null?null:limit/100,yard:Math.round(length/divisor*1e6)/1e6,cost};
}
function validateRolls(rows){
 const groups=new Map();
 return rows.map(r=>{
  const m=measure(r),g=groups.get(m.group)||{used:0,limit:m.limitCm,basis:m.basis};
  check(g.limit===m.limitCm&&g.basis===m.basis,'Panjang roll berbeda dalam satu kelompok.');
  g.used+=Math.round(m.totalCm*100);
  check(g.limit===null||g.used<=Math.round(g.limit*100),'Pemakaian melebihi panjang roll '+r.roll+' · '+r.fabric+' '+r.color+'.');
  groups.set(m.group,g);
  return m;
 });
}
module.exports={measure,validateRolls,rollKey};

// A filled yard field starts a physical roll, even if another roll has the same length.
// Blank fields continue the last matching fabric and color within this cut session.
function assignRolls(entries){
 const current=new Map();
 return entries.map(entry=>{
  const key=rollKey({...entry,roll:0});
  let group=current.get(key);
  if(!group||entry.yards!==''){
   group={roll:(group?.roll||0)+1,capacity:entry.yards,unit:'yard',owner:entry.index,part:entry.part};
   current.set(key,group);
  }
  return group;
 });
}
module.exports.assignRolls=assignRolls;
