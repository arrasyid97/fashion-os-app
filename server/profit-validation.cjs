"use strict";
const {createHash}=require('node:crypto');
const R=require('./reporting-core.cjs');
const {assess,validDate,money}=require('./profit-checks.cjs');
const hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
const fail=(message,status=409)=>{throw Object.assign(Error(message),{status});};
function periodOf(input){
 const {start,end}=input,today=R.reportDate(new Date());
 if(!validDate(start)||!validDate(end)||start>end||end>=today||(Date.parse(end)-Date.parse(start))/86400000>365)fail('Pilih periode yang sudah berakhir, maksimal 366 hari.',400);
 return {start,end,today};
}
function subscription(profile){
 const d=profile.subscriptionStatus==='trial'?profile.trialEndDate:profile.subscriptionStatus==='active'?profile.subscriptionEndDate:null;
 const ms=d?.toMillis?d.toMillis():d?.seconds!==undefined?d.seconds*1000:new Date(d||0).getTime();
 if(!(ms>Date.now()))fail('Langganan tidak aktif.',403);
}
async function snapshot(db,tx,uid,period,options){
 let first=period.start;
 if(options){
  const saved=await tx.get(db.collection('investor_payments').where('userId','==',uid));
  first=require('./profit-allocation.cjs').baseline(saved.docs.map(d=>d.data()),period.start);
 }
 const root=db.collection('settings').doc(uid),user=db.collection('users').doc(uid);
 const queries=[
  ['transactions',db.collection('transactions').where('userId','==',uid)],
  ['finance',db.collection('keuangan').where('userId','==',uid)],
  ['partners',db.collection('investors').where('userId','==',uid)],
  ['records',db.collection('investor_payments').where('userId','==',uid)],
  ['returns',db.collection('returns').where('userId','==',uid)],
  ...['shopee','tiktok'].flatMap(p=>[[p+'_ads',root.collection(p+'_ads_daily').where('date','>=',first).where('date','<=',period.end)],[p+'_income',root.collection(p+'_ads_income').where('release','>=',first).where('release','<=',period.end)]])
 ];
 const [settings,profile,...snaps]=await Promise.all([tx.get(root),tx.get(user),...queries.map(([,q])=>tx.get(q))]);
 const data=Object.fromEntries(queries.map(([k],i)=>[k,snaps[i].docs.map(d=>({...d.data(),id:d.id}))]));
 const versions=queries.map(([k],i)=>[k,snaps[i].docs.map(d=>[d.id,d.updateTime?.seconds??null,d.updateTime?.nanoseconds??null]).sort((a,b)=>a[0].localeCompare(b[0]))]);
 const digest=hash([options?[options.actual,options.cash,options.reserve,options.openingLoss,options.splits]:null,uid,period.start,period.end,settings.updateTime?.seconds??null,settings.updateTime?.nanoseconds??null,versions]);
 return {data:{...data,allocationOptions:options,settings:settings.data()||{},ads:['shopee','tiktok'].flatMap(p=>data[p+'_ads'].map(r=>({...r,platform:p}))),income:[...data.shopee_income,...data.tiktok_income],...period},digest,profile:profile.data()||{}};
}
async function validateProfit({db,userId,input}){
 const period=periodOf(input);
 return db.runTransaction(async tx=>{
  const s=await snapshot(db,tx,userId,period,input.allocation);
  return {...assess(s.data),digest:s.digest,validatedAt:new Date().toISOString(),start:period.start,end:period.end};
 },{readOnly:true});
}
function assertAttested(input){
 if(input.attested!==true||!/^[a-f0-9]{64}$/.test(input.digest||''))fail('Validasi dan persetujuan rekonsiliasi belum lengkap.',400);
}
async function closeProfitReport({db,userId,input}){
 const period=periodOf(input);assertAttested(input);
 const ref=db.collection('settings').doc(userId).collection('finance_validations_v1').doc(hash([period.start,period.end,input.digest]));
 return db.runTransaction(async tx=>{
  const existing=await tx.get(ref);
  if(existing.exists)return {id:ref.id,already:true,...existing.data()};
  const s=await snapshot(db,tx,userId,period);subscription(s.profile);
  const result=assess(s.data);
  if(s.digest!==input.digest||!result.financeOk)fail('Data berubah atau rekonsiliasi belum lulus. Validasi ulang.');
  const record={start:period.start,end:period.end,digest:s.digest,calculation:result.calculation,checks:result.checks,validatedAt:new Date().toISOString(),externalReconciliationAttested:true};
  tx.create(ref,record);
  return {id:ref.id,...record};
 });
}
async function recordProfit({db,userId,input}){
 const period=periodOf(input);assertAttested(input);
 const beneficiary=String(input.beneficiary||''),value=input.amount,date=input.paymentDate,method=input.method;
 if(!beneficiary||!money(value)||value<=0||!validDate(date)||date<period.end||date>period.today||!['transfer','tunai'].includes(method))fail('Data pembayaran tidak valid.',400);
 if(!input.allocation)fail("Muat ulang halaman dan validasi alokasi iklan.");
 const requestId=hash([userId,input.digest,beneficiary,value,date,method,period.start,period.end]);
 const paymentRef=db.collection('investor_payments').doc('validated-'+requestId),financeRef=db.collection('keuangan').doc('validated-'+requestId);
 const lock=db.collection('settings').doc(userId).collection('profit_validation_v1').doc('payment_lock');
 return db.runTransaction(async tx=>{
  const [existing,existingFinance,lockSnap]=await Promise.all([tx.get(paymentRef),tx.get(financeRef),tx.get(lock)]);
  if(existing.exists&&existing.data().partnershipTest)fail("Pembayaran ditandai sebagai data uji. Validasi ulang.");
  if(existing.exists&&existingFinance.exists&&existing.data().userId===userId&&existingFinance.data().userId===userId)return {payment:{...existing.data(),id:paymentRef.id},finance:{...existingFinance.data(),id:financeRef.id},already:true};
  if(existing.exists||existingFinance.exists)fail('Catatan pembayaran tidak konsisten. Periksa riwayat.');
  const s=await snapshot(db,tx,userId,period,input.allocation);subscription(s.profile);
  const result=assess(s.data);
  if(s.digest!==input.digest)fail('Data berubah setelah validasi. Validasi ulang sebelum mencatat pembayaran.');
  if(!result.ok)fail('Rekonsiliasi belum lulus. Pembayaran diblokir.');
  const share=result.beneficiaries.find(p=>p.id===beneficiary);
  if(!share||value>share.remaining)fail('Nominal melebihi sisa bagian laba terverifikasi.');
  const owner=beneficiary==='owner',c=result.calculation,at=new Date(date+'T12:00:00+07:00');
  const label=period.start+' s/d '+period.end;
  const payment={allocationV2:result.allocation.snapshot,cashVerified:input.allocation.cash,id:paymentRef.id,userId,recordType:owner?'owner_profit_share':'profit_share',...(owner?{beneficiaryType:'owner_operator',beneficiaryName:share.name}:{investorId:share.id,investorName:share.name,investorShare:value}),period:label,periodStart:period.start,periodEnd:period.end,payoutTotal:c.payoutAmount,hppTotal:c.soldHpp,operatingExpenses:c.operatingCosts,profitBasis:c.netProfit,profitSharePercentage:share.percent,shareDue:share.due,amountPaid:value,totalPayment:value,paymentDate:at,paymentMethod:method,note:'Pembayaran bagi hasil terverifikasi · '+label,validationDigest:s.digest,validatedAt:new Date().toISOString(),externalReconciliationAttested:true,financeRecordId:financeRef.id};
  const finance={id:financeRef.id,userId,jenis:'pengeluaran',kategori:owner?'Pembayaran Bagian Pengelola':'Pembayaran Bagi Hasil',jumlah:value,amount:value,tanggal:at,catatan:share.name+' · '+label,sumber:'kerja_sama_modal_bagi_hasil',...(owner?{isOwnerProfitDistribution:true}:{investorId:share.id}),isCapitalPartnershipTransfer:true,excludeFromProfitCalculation:true,isProfitDistribution:true,periodeLabaTahun:Number(period.end.slice(0,4)),periodeLabaBulan:Number(period.end.slice(5,7)),periodeMulai:period.start,periodeSelesai:period.end,paymentRecordId:paymentRef.id,validationDigest:s.digest};
  tx.create(paymentRef,payment);tx.create(financeRef,finance);tx.set(lock,{revision:(Number(lockSnap.data()?.revision)||0)+1,updatedAt:new Date()},{merge:true});
  return {payment,finance,already:false};
 });
}
module.exports={validateProfit,closeProfitReport,recordProfit};

// Test distributions are kept for review and can be restored explicitly.
async function markTestDistribution({db,userId,input}){
 const id=input.paymentId,archive=input.archive;
 if(!userId||typeof id!=='string'||!id||id.includes('/')||typeof archive!=='boolean'||input.confirmed!==true)fail('Pilih satu pembayaran dan konfirmasi perubahan.',400);
 const ref=db.collection('investor_payments').doc(id);
 const lock=db.collection('settings').doc(userId).collection('profit_validation_v1').doc('payment_lock');
 return db.runTransaction(async tx=>{
  const [snap,profile,guard]=await Promise.all([tx.get(ref),tx.get(db.collection('users').doc(userId)),tx.get(lock)]);
  subscription(profile.data()||{});
  const p=snap.data();
  const eligible=r=>r&&r.userId===userId&&(archive?R.reportIsActive(r)&&!r.partnershipTest:r.partnershipTest===true&&r.status==='nonaktif');
  if(!eligible(p)||!(['profit_share','owner_profit_share'].includes(p.recordType)||(!p.recordType&&p.investorId&&p.investorShare!=null)))fail('Pembayaran tidak tersedia atau sudah berubah.');
  if((p.periodStart||'')!==input.start||(p.periodEnd||'')!==input.end||Number(p.amountPaid??p.investorShare??p.totalPayment)!==input.amount||String(p.investorId||'')!==input.investorId)fail('Rincian berubah. Muat ulang data.');
  const fId=p.financeRecordId||'';
  if(fId!==input.financeId||typeof fId!=='string'||fId.includes('/'))fail('Tautan Keuangan berubah.');
  const now=new Date();
  const patch=r=>archive?{status:'nonaktif',partnershipTest:true,originalTestStatus:r.status||'aktif',testMarkedAt:now}:{status:r.originalTestStatus||'aktif',partnershipTest:false,testRestoredAt:now};
  if(fId){
   const fRef=db.collection('keuangan').doc(fId),f=(await tx.get(fRef)).data();
   if(!eligible(f)||f.paymentRecordId!==id||!f.isProfitDistribution||f.jenis!=='pengeluaran'||Number(f.jumlah??f.amount)!==input.amount)fail('Tautan pembayaran dan Keuangan tidak cocok. Tidak ada data diubah.');
   tx.update(fRef,patch(f));
  }
  tx.update(ref,patch(p));
  tx.set(lock,{revision:(Number(guard.data()?.revision)||0)+1,updatedAt:now},{merge:true});
  return {id,financeId:fId,archive};
 });
}
module.exports.markTestDistribution=markTestDistribution;

async function removePartnershipEntry({db,userId,input}){
 const {paymentId,confirmed,amount,investorId,kind}=input;
 const preview=input.preview===true;
 if(!userId||(!preview&&confirmed!==true)||typeof paymentId!=='string'||!paymentId||paymentId.includes('/')||!money(amount)||!['initial','test'].includes(kind))fail('Pilih catatan yang ingin dihapus.',400);
 const ref=db.collection('investor_payments').doc(paymentId);
 const lock=db.collection('settings').doc(userId).collection('profit_validation_v1').doc('payment_lock');
 return db.runTransaction(async tx=>{
  const [row,user,guard]=await Promise.all([tx.get(ref),tx.get(db.collection('users').doc(userId)),tx.get(lock)]);
  subscription(user.data()||{});
  const r=row.data();
  if(r?.userId===userId&&r.deleted)return {removed:paymentId,already:true};
  if(!r||r.userId!==userId||String(r.investorId||'')!==investorId||Number(r.amountPaid??r.investorShare??r.amount??r.totalPayment)!==amount||dayOf(r)!==input.date)fail('Catatan telah berubah. Muat ulang data.');
  const removed={deleted:true,status:'deleted',deletedAt:new Date(),partnershipTest:false};
  if(kind==='test'){
   if(!r.partnershipTest||r.status!=='nonaktif'||r.recordType==='capital_contribution'||r.recordType==='principal_return')fail('Hanya pembayaran uji yang sudah dikecualikan dapat dihapus.');
   if(preview)return {detail:'Hapus pembayaran uji dari daftar? '+(r.financeRecordId?'Catatan uji terkait di Keuangan ikut dihapus.':'Tidak ada perubahan di Keuangan.'),financeId:r.financeRecordId||''};
   if((r.financeRecordId||'')!==input.financeId)fail('Tautan berubah. Buka ulang catatan.');
   if(r.financeRecordId){
    const fRef=db.collection('keuangan').doc(r.financeRecordId),f=(await tx.get(fRef)).data();
    if(!f||f.userId!==userId||!f.partnershipTest||f.status!=='nonaktif'||f.paymentRecordId!==paymentId||!f.isProfitDistribution||Number(f.jumlah??f.amount)!==amount)fail('Catatan Keuangan terkait tidak cocok.');
    tx.update(fRef,removed);
   }
  }else{
   if(!investorId||investorId.includes('/')||!R.reportIsActive(r)||r.recordType!=='capital_contribution'||r.note!=='Modal awal kerja sama'||!amount)fail('Modal awal tidak sesuai.');
   const partner=db.collection('investors').doc(investorId);
   const [snap,payments,finance]=await Promise.all([tx.get(partner),...['investor_payments','keuangan'].map(c=>tx.get(db.collection(c).where('userId','==',userId)))]);
   const p=snap.data();
   const active=payments.docs.map(d=>d.data()).filter(x=>x.investorId===investorId&&R.reportIsActive(x));
   if(p && p.userId!==userId)fail('Profil pemodal tidak dapat diakses.',403);
   const reset=!!p && Number(p.amount)===amount;
   const balance=p && p.amount!=null && money(Number(p.amount))
    ? 'Rp'+Number(p.amount).toLocaleString('id-ID') : 'tidak teridentifikasi';
   const effect=!p ? 'Profil pemodal sudah tidak ada. Profil lain tidak akan diubah.'
    : reset ? 'Modal awal pada profil menjadi Rp0. Profil dan persentase bagi hasil tetap.'
    : 'Saldo awal pada profil ('+balance+') berbeda dan tetap dipertahankan. Catatan lama ini akan dihapus dari riwayat.';
   if(active.some(x=>x.recordType==='principal_return'))fail('Modal sudah pernah dikembalikan. Periksa pengembalian sebelum menghapus modal awal.');
   if(active.filter(x=>x.recordType==='capital_contribution'&&(x.paymentMethod==='modal_awal'||x.note==='Modal awal kerja sama')).length!==1)fail('Periksa saldo modal, tanggal atau pengembalian modal terlebih dahulu.');
   const linked=finance.docs.filter(d=>{
    const x=d.data();
    return R.reportIsActive(x)&&x.investorId===investorId&&(String(x.catatan||'').startsWith('Modal awal dari ')||d.id===r.financeRecordId);
   });
   if(linked.length>1)fail('Ada beberapa pemasukan modal awal yang terhubung. Periksa duplikat di Keuangan.');
   const target=linked[0],f=target?.data();
   if(target&&(f.userId!==userId||f.jenis!=='pemasukan'||!f.isCapitalPartnershipTransfer||Number(f.jumlah??f.amount)!==amount||R.reportDate(f.tanggal)!==input.date))fail('Tanggal atau nominal pemasukan modal tidak sesuai. Periksa Keuangan.');
   if(r.financeRecordId && target && target.id!==r.financeRecordId)fail('Tautan pemasukan berbeda. Periksa Keuangan.');
   const reviewKey=hash([userId,paymentId,investorId,input.date,amount,!!p,p?.amount,reset,target?.id||'']);
   const detail=effect+' '+(target?'Pemasukan terkait sebesar Rp'+amount.toLocaleString('id-ID')+' juga dihapus dari Keuangan.':'Tidak ada pemasukan terkait yang ditemukan. Keuangan tidak diubah.');
   if(preview)return {financeId:target?.id||'',reviewKey,detail};
   if((target?.id||'')!==input.financeId || input.reviewKey!==reviewKey)fail('Data berubah atau aplikasi belum diperbarui. Muat ulang halaman dan periksa kembali sebelum menghapus.');
   if(target)tx.update(target.ref,removed);
   if(reset)tx.update(partner,{amount:0,initialCapitalRemoved:true});
  }
  tx.update(ref,removed);
  tx.set(lock,{revision:(Number(guard.data()?.revision)||0)+1,updatedAt:new Date()},{merge:true});
  return {removed:paymentId};
 });
 function dayOf(r){return R.reportDate(r.paymentDate||r.requestDate);}
}
module.exports.removePartnershipEntry=removePartnershipEntry;
