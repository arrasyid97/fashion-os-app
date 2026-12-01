"use strict";
const names=['shopee_ads_daily','shopee_ads_income','tiktok_ads_daily','tiktok_ads_income'];
const validName=n=>names.includes(n);
const rootFor=(db,uid)=>db.collection('settings').doc(uid);
const metaFor=(db,uid)=>rootFor(db,uid).collection('ads_incremental_v4').doc('state');
const eventsFor=(db,uid)=>metaFor(db,uid).collection('changes');
const versionOf=s=>Number(s.data()?.version)||0;
const fail=(message,status=400)=>{throw Object.assign(Error(message),{status});};
const validVersion=v=>Number.isSafeInteger(v)&&v>=0;
async function journalAdsWrite(db,uid,entries){
 if(!entries.length||entries.length>400||entries.some(e=>!validName(e.collectionName)||!e.ref.id))fail('Perubahan iklan tidak valid.');
 const meta=metaFor(db,uid);
 await db.runTransaction(async tx=>{
  const snapshot=await tx.get(meta),version=versionOf(snapshot)+1;
  const changes=entries.map(e=>({collectionName:e.collectionName,documentId:e.ref.id}));
  for(const e of entries)tx.set(e.ref,e.data);
  tx.set(eventsFor(db,uid).doc(String(version)),{version,changes});
  tx.set(meta,{version},{merge:true});
 });
}
async function adsReadV4({db,userId,input}){
 const since=Number(input.sinceVersion);
 if(!validVersion(since))fail('Versi cache iklan tidak valid.');
 const meta=metaFor(db,userId),root=rootFor(db,userId);
 if(input.full===true){
  for(let attempt=0;attempt<3;attempt++){
   const before=versionOf(await meta.get());
   const snaps=await Promise.all(names.map(n=>root.collection(n).get()));
   const after=versionOf(await meta.get());
   if(before!==after)continue;
   const rows=Object.fromEntries(names.map((n,i)=>[n,snaps[i].docs.map(d=>({...d.data(),id:d.id}))]));
   return {currentVersion:after,payload:rows,documentReadCount:snaps.reduce((s,v)=>s+v.size,0)};
  }
  fail('Data iklan sedang berubah. Muat ulang.',409);
 }
 const target=versionOf(await meta.get());
 if(input.metadataOnly===true)return {ready:true,currentVersion:target,changes:[]};
 if(since===target)return {ready:true,currentVersion:target,unchanged:true,changes:[]};
 if(since>target||target-since>500)return {ready:true,currentVersion:target,requiresFullReload:true,changes:[]};
 const snap=await eventsFor(db,userId).where('version','>',since).where('version','<=',target).orderBy('version','asc').limit(501).get();
 const events=snap.docs.map(d=>d.data());
 if(events.length!==target-since||events.some((e,i)=>e.version!==since+i+1||!Array.isArray(e.changes)))return {ready:true,currentVersion:target,requiresFullReload:true,changes:[]};
 const latest=new Map();
 for(const event of events)for(const c of event.changes){
  if(!validName(c.collectionName)||typeof c.documentId!=='string'||!c.documentId||c.documentId.includes('/'))return {ready:true,currentVersion:target,requiresFullReload:true,changes:[]};
  latest.set(c.collectionName+'/'+c.documentId,c);
 }
 if(latest.size>500)return {ready:true,currentVersion:target,requiresFullReload:true,changes:[]};
 const entries=[...latest.values()],docs=[];
 for(let i=0;i<entries.length;i+=100)docs.push(...await db.getAll(...entries.slice(i,i+100).map(c=>root.collection(c.collectionName).doc(c.documentId))));
 const changes=entries.map((c,i)=>({...c,operation:docs[i].exists?'updated':'deleted',data:docs[i].exists?docs[i].data():null}));
 return {ready:true,currentVersion:target,changes,documentReadCount:docs.length,eventCount:events.length};
}
module.exports={journalAdsWrite,adsReadV4};
