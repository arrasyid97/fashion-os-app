import {auth} from './firebase.js';
export async function profitRequest(uid,action,params){
 const u=auth.currentUser;if(!u||u.uid!==uid)throw Error('Silakan masuk kembali.');
 const token=await u.getIdToken();
 if(auth.currentUser?.uid!==uid)throw Error('Akun berubah.');
 const res=await fetch('/api/confirm-marketplace-dispatch',{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify({action,...params})});
 const data=await res.json();if(auth.currentUser?.uid!==uid)throw Error('Akun berubah.');
 if(!res.ok)throw Error(data.message||'Validasi server gagal. Tidak ada pencatatan otomatis.');
 return data;
}
export function compareProfit(local,server){
 const fields=[['payoutAmount','Dana dilepas'],['soldHpp','HPP'],['operatingCosts','Operasional'],['advertisingCosts','Iklan dibukukan'],['netProfit','Laba']];
 return fields.map(([key,label])=>({key,label,local:local?.[key]??null,server:server?.[key]??null})).filter(r=>r.local!==r.server);
}
