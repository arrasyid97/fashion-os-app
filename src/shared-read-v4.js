import { auth, db, functions } from './firebase.js';
import { collection, query, where, getDocsFromServer, getDocFromServer, doc } from 'firebase/firestore';
import { syncIncrementalModuleV4, finalizeFullReloadV4 } from './incremental-read-v4.js';
import { readModuleCacheSnapshot, writeIncrementalModuleCache, invalidateModuleCache } from './app-read-cache.js';
import { validateSalesPayloadV4, mergeSalesChangesV4, validateFinancePayloadV4, mergeFinanceChangesV4 } from './incremental-adapters-v4.js';
const requests=new Map();
const names=['shopee_ads_daily','shopee_ads_income','tiktok_ads_daily','tiktok_ads_income'];
function user(uid){const u=auth.currentUser;if(!u||u.uid!==uid)throw Error('Silakan masuk kembali.');return u;}
function once(key,work){if(requests.has(key))return requests.get(key);const promise=Promise.resolve().then(work).finally(()=>requests.delete(key));requests.set(key,promise);return promise;}
async function adsRequest(uid,params){
 const u=user(uid),token=await u.getIdToken();user(uid);
 const response=await fetch('/api/confirm-marketplace-dispatch',{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify({action:'ads_read_v4',...params})});
 const result=await response.json();user(uid);if(!response.ok)throw Error(result.message||'Sinkronisasi iklan gagal.');return result;
}
const validAds=p=>!!p&&names.every(n=>Array.isArray(p[n]));
function mergeAds(payload,changes){
 const maps=Object.fromEntries(names.map(n=>[n,new Map(payload[n].map(r=>[r.id,r]))]));
 for(const c of changes){const map=maps[c.collectionName];if(!map)continue;if(c.operation==='deleted'||!c.data)map.delete(c.documentId);else map.set(c.documentId,{...c.data,id:c.documentId});}
 return Object.fromEntries(names.map(n=>[n,[...maps[n].values()]]));
}
export function loadAdsV4(uid){
 return once(uid+'/ads',async()=>{
  user(uid);
  const options={firebaseFunctions:functions,moduleName:'ads',cacheKey:'all-ads-v4',validatePayload:validAds,mergeChanges:mergeAds,expectedUserId:uid,transport:params=>adsRequest(uid,params)};
  const sync=await syncIncrementalModuleV4(options);user(uid);
  if(sync.payload)return sync.payload;
  const full=await adsRequest(uid,{sinceVersion:0,full:true});
  if(!validAds(full.payload))throw Error('Data iklan tidak lengkap.');
  user(uid);await writeIncrementalModuleCache('ads','all-ads-v4',full.payload,full.currentVersion,uid);
  return full.payload;
 });
}
function loadModule(uid,moduleName){
 return once(uid+'/'+moduleName,async()=>{
  user(uid);
  const sales=moduleName==='sales';
  const cacheKey=sales?'all-sales':'all-finance';
  const valid=sales?validateSalesPayloadV4:validateFinancePayloadV4;
  const mergeChanges=sales?mergeSalesChangesV4:mergeFinanceChangesV4;
  const validatePayload=p=>valid(p)&&(sales?[...p.transactions,...p.returns]:p.rows).every(r=>!r.userId||r.userId===uid);
  const options={firebaseFunctions:functions,moduleName,cacheKey,validatePayload,mergeChanges,expectedUserId:uid};
  let baseline=0;
  try{const sync=await syncIncrementalModuleV4(options);user(uid);if(sync.payload)return sync.payload;baseline=sync.baselineVersion||0;}catch(e){user(uid);console.warn('[V4] Fallback '+moduleName,e);}
  const collections=sales?['transactions','returns']:['keuangan'];
  const snapshots=await Promise.all(collections.map(n=>getDocsFromServer(query(collection(db,n),where('userId','==',uid)))));
  user(uid);
  const changes=snapshots.flatMap((snap,i)=>snap.docs.map(d=>({collectionName:collections[i],documentId:d.id,operation:'created',data:d.data()})));
  const payload=mergeChanges(sales?{transactions:[],returns:[]}:{rows:[]},changes);
  const result=await finalizeFullReloadV4({...options,payload,baselineVersion:baseline});
  user(uid);return result.payload;
 });
}
export async function loadSalesV4(uid){return (await loadModule(uid,'sales')).transactions;}
export async function loadFinanceV4(uid){return (await loadModule(uid,'finance')).rows;}
export async function loadMonitorV4(uid){
 const [sales,expenses,ads]=await Promise.all([loadModule(uid,'sales'),loadFinanceV4(uid),loadAdsV4(uid)]);
 const byOrder=new Map();
 for(const record of sales.returns||[]){
  if(!record.originalTransactionId||record.deleted||record.isDeleted||record.cancelled||!Array.isArray(record.items))continue;
  const key=String(record.originalTransactionId);
  if(!byOrder.has(key))byOrder.set(key,[]);
  byOrder.get(key).push(...record.items);
 }
 const transactions=sales.transactions.map(t=>{
  const lines=byOrder.get(String(t.id||t.docId));
  return lines?.length&&!t.returnedBySku?{...t,returnedBySku:lines}:t;
 });
 return {transactions,expenses,logs:[...ads.shopee_ads_daily.map(r=>({...r,platform:'shopee'})),...ads.tiktok_ads_daily.map(r=>({...r,platform:'tiktok'}))],reports:[...ads.shopee_ads_income.map(r=>({...r,platform:'shopee'})),...ads.tiktok_ads_income.map(r=>({...r,platform:'tiktok'}))]};
}
export function loadPartnershipV3(uid,fresh=false){
 const read=async()=>{
  user(uid);
  const readVersion=async()=>Number((await getDocFromServer(doc(db,'user_sync',uid))).data()?.module_investment_version)||0;
  const version=await readVersion(),snap=await readModuleCacheSnapshot('investment','partnership-v3',uid);
  const cached=snap?.payload;
  if(!fresh&&!snap?.dirty&&cached?.version===version&&Array.isArray(cached.partners)&&Array.isArray(cached.records)){user(uid);return cached;}
  const [partners,records]=await Promise.all(['investors','investor_payments'].map(n=>getDocsFromServer(query(collection(db,n),where('userId','==',uid)))));
  const value={version,partners:partners.docs.map(d=>({...d.data(),id:d.id})),records:records.docs.map(d=>({...d.data(),id:d.id}))};
  user(uid);
  if(await readVersion()===version){user(uid);await writeIncrementalModuleCache('investment','partnership-v3',value,version,uid);}
  return value;
 };
 return fresh?read():once(uid+'/partnership',read);
}
export function markSharedDirty(...modules){for(const m of modules)invalidateModuleCache(m);}
export function summarizeAdsYear(ads,year){
 const months=Array.from({length:12},()=>({shopee:0,tiktok:0,shopeeCount:0,tiktokCount:0}));
 for(const platform of ['shopee','tiktok'])for(const row of ads[platform+'_ads_daily']){
  if(String(row.date||'').slice(0,4)!==String(year)||!Number.isFinite(row.spend)||row.spend<0)continue;
  const month=months[Number(String(row.date).slice(5,7))-1];if(!month)continue;
  month[platform]+=row.spend;month[platform+'Count']++;
 }
 return months;
}
