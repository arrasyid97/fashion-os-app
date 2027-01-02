'use strict';
const {randomUUID}=require('node:crypto');
const {plan,cost}=require('./supply-plan.cjs');
const fail=(message,status=400)=>{throw Object.assign(new Error(message),{status});};
const integer=(n,min=0,max=100000000)=>Number.isSafeInteger(n)&&n>=min&&n<=max;
const doc=(db,uid)=>db.collection('supply_books').doc(uid);
const empty=()=>({revision:0,config:0,rows:[],extra:{},history:[]});
function save(tx,ref,book,event){
 book.revision++;
 book.history=[{...event,at:Date.now()},...book.history].slice(0,60);
 if(Buffer.byteLength(JSON.stringify(book))>850000)fail('Daftar terlalu besar. Kurangi jumlah model yang dipilih.');
 tx.set(ref,book);
}
async function supplies({db,userId,input}){
 if(!userId)fail('Masuk kembali.',401);
 const ref=doc(db,userId);
 if(input.mode==='adjustments'){
  if(!Array.isArray(input.ids)||input.ids.length>100||!input.ids.every(s=>typeof s==='string'&&/^[a-zA-Z0-9_-]{1,150}$/.test(s)))fail('Referensi tidak valid.');
  const docs=await Promise.all(input.ids.map(id=>db.collection('transactions').doc(id).get()));
  return {rows:docs.filter(s=>s.data()?.userId===userId).map(s=>({id:s.id,value:Math.max(0,-Number(s.data().marketplaceAdjustment?.net||0))}))};
 }
 if(input.mode==='read')return (await ref.get()).data()||empty();
 if(input.mode==='fabric'){
  const snaps=await db.collection('fabric_stock').where('userId','==',userId).select('sisaYard','hargaBeliPerYard','archived','deleted','isDeleted').get();
  return {value:Math.round(snaps.docs.reduce((n,d)=>{const r=d.data();return r.archived||r.deleted||r.isDeleted?n:n+Math.max(0,Number(r.sisaYard)||0)*Math.max(0,Number(r.hargaBeliPerYard)||0);},0))};
 }
 return db.runTransaction(async tx=>{
  const profile=(await tx.get(db.collection('users').doc(userId))).data()||{};
  const end=profile.subscriptionStatus==='trial'?profile.trialEndDate:profile.subscriptionStatus==='active'?profile.subscriptionEndDate:null;
  if(!((end?.toMillis?.()||new Date(end).getTime())>Date.now()))fail('Langganan aktif diperlukan.',403);
  const book=(await tx.get(ref)).data()||empty();
  if(input.revision!==book.revision)fail('Data berubah. Muat ulang sebelum menyimpan.',409);
  const r=input.row||{},old=book.rows.find(x=>x.id===r.id);
  let event;
  if(input.mode==='catalog'){
   const name=String(r.name||'').trim();
   if(!name||name.length>64||!['sew','zip','pack','manual'].includes(r.kind)||!integer(r.price,1,100000000)||!integer(r.rate,1,1000))fail('Isi nama, harga dan jumlah pemakaian dengan angka bulat positif.');
   if(!Array.isArray(r.models)||r.models.length>100||r.models.some(m=>typeof m!=='string'||!m.trim()||m.length>100))fail('Pilihan model tidak valid.');
   if(r.id&&!old)fail('Barang tidak ditemukan.');
   if(!old&&(!integer(r.stock)||book.rows.length>=200))fail('Periksa saldo awal. Maksimal 200 jenis.');
   if(book.rows.some(x=>x!==old&&x.name.toLowerCase()===name.toLowerCase()))fail('Nama sudah digunakan.');
   const row={id:old?.id||randomUUID(),name,price:r.price,stock:old?.stock??r.stock,kind:r.kind,rate:r.rate,models:[...new Set(r.models)]};
   event={label:(old?'Ubah HPP / aturan · ':'Saldo awal · ')+name,detail:row.stock+' pcs · Rp'+row.price+'/pcs'};
   if(old)Object.assign(old,row);else book.rows.push(row);
   book.config++;
  }else if(input.mode==='move'){
   if(!old||!['in','out','count'].includes(r.type)||!integer(r.qty,r.type==='count'?0:1))fail('Periksa barang dan jumlah.');
   const before=old.stock;
   old.stock=r.type==='count'?r.qty:before+(r.type==='in'?r.qty:-r.qty);
   if(!integer(old.stock,-100000000))fail('Jumlah melebihi batas.');
   event={label:({in:'Masuk',out:'Pakai',count:'Opname'})[r.type]+' · '+old.name,detail:before+' → '+old.stock+' pcs · '+String(r.note||'').slice(0,100)};
  }else if(input.mode==='wealth'){
   const extra={};
   for(const key of ['work','receivable','credit','assets','debt','payable','overlap']){
    if(!integer(r[key],0,1e14))fail('Isi dengan rupiah bulat.');
    extra[key]=r[key];
   }
   book.extra={...extra,at:Date.now()};
   event={label:'Posisi aset dan kewajiban',detail:'Diperbarui'};
  }else fail('Tindakan tidak valid.');
  save(tx,ref,book,event);
  return book;
 });
}
// Called after all reads, within the same Firestore transaction as stock updates.
async function consume(db,tx,uid,stage,jobs,label){
 if(!jobs.length)return;
 const ref=doc(db,uid),book=(await tx.get(ref)).data()||empty();
 const changes=new Map();
 for(const job of jobs){
  const {record,items,packages,input}=job;
  let lines=stage==='undo'?(record.packageUsed||[]):plan(book.rows,stage,items,packages);
  if(stage==='return'){
   if(input.supplyConfig!=null&&book.config!==input.supplyConfig)fail('Harga atau aturan kemasan berubah. Muat ulang halaman retur.',409);
   if(input.replacements!=null){
    const edits=input.replacements;
    if(!Array.isArray(edits)||edits.length!==lines.length)fail('Muat ulang rincian kemasan.',409);
    lines=lines.map(l=>{
     const edit=edits.find(e=>e?.id===l.id);
     if(!integer(edit?.qty,0,l.qty))fail('Periksa jumlah pengganti '+l.name+'.');
     return {...l,qty:edit.qty};
    });
   }
   if(lines.length){
    record.packaging={lines,total:cost(lines)};
    if(!Number.isSafeInteger(record.packaging.total))fail('Nilai kemasan terlalu besar.');
   }
  }else if(stage==='ship'&&lines.length)record.packageUsed=lines;
  for(const l of lines)changes.set(l.id,(changes.get(l.id)||0)+(stage==='undo'?l.qty:-l.qty));
 }
 const details=[];
 for(const r of book.rows){
  const delta=changes.get(r.id);
  if(!delta)continue;
  r.stock+=delta;
  if(!integer(r.stock,-100000000))fail('Periksa stok '+r.name+'.');
  details.push(r.name+' '+(delta>0?'+':'')+delta);
 }
 if(details.length)save(tx,ref,book,{label:String(label).slice(0,120),detail:details.join(' · ').slice(0,1500)});
}
module.exports={supplies,consume};
