import {auth} from './firebase.js';
export async function supplyApi(uid, mode, options={}){
 const user=auth.currentUser;
 if(!uid||user?.uid!==uid)throw Error('Silakan masuk kembali.');
 const res=await fetch('/api/confirm-marketplace-dispatch',{
  method:'POST',cache:'no-store',headers:{Authorization:'Bearer '+await user.getIdToken(),'Content-Type':'application/json'},
  body:JSON.stringify({action:'supplies',mode,...options})
 });
 const data=await res.json();
 if(auth.currentUser?.uid!==uid)throw Error('Akun berubah.');
 if(!res.ok)throw Error(data.message||'Data belum tersimpan.');
 return data;
}
export const rupiah=n=>'Rp'+Math.round(n).toLocaleString('id-ID');
