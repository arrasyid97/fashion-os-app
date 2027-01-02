<template>
<section class="rounded-xl border border-indigo-100 bg-white p-3 sm:p-4 space-y-3">
 <div><h3 class="text-sm font-bold text-slate-900">Tempel nomor pesanan massal</h3><p class="mt-1 text-xs text-slate-500">Salin kolom ID pesanan lengkap dari Shopee, TikTok atau spreadsheet. Daftar panjang dicari bertahap secara otomatis, tanpa perlu membagi daftar secara manual. Satu ID per baris atau pisahkan dengan spasi, tab, koma, titik koma.</p></div>
 <textarea v-model="raw" :disabled="busy" rows="5" placeholder="Contoh:&#10;251201ABC123&#10;251201DEF456&#10;251201GHI789" class="block w-full rounded-lg border border-slate-300 p-3 text-sm font-mono"></textarea>
 <div class="flex flex-wrap gap-2 items-center"><button type="button" @click="preview" :disabled="busy||!raw.trim()" class="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-bold text-white disabled:opacity-50">{{busy?'Memproses…':'Cari semua pesanan'}}</button><span class="text-xs text-slate-500">{{parsed.ids.length}} ID unik<span v-if="parsed.duplicates"> · {{parsed.duplicates}} duplikat diabaikan</span></span></div>
 <p v-if="error" class="rounded-lg bg-red-50 p-3 text-sm text-red-700" role="alert">{{error}}</p>
 <template v-if="rows.length">
  <div class="grid grid-cols-2 gap-2 sm:grid-cols-4 text-xs"><div class="rounded-lg bg-emerald-50 p-2">Siap: <strong>{{ready.length}}</strong></div><div class="rounded-lg bg-slate-100 p-2">Sudah tercatat: <strong>{{rows.filter(r=>['already','saved'].includes(r.status)).length}}</strong></div><div class="rounded-lg bg-amber-50 p-2">Perlu cek: <strong>{{rows.filter(r=>!['ready','already','saved'].includes(r.status)).length}}</strong></div><div class="rounded-lg bg-indigo-50 p-2">Dipilih: <strong>{{selectedRows.length}}</strong></div></div>
  <label class="flex items-center gap-2 text-sm font-medium"><input type="checkbox" :checked="ready.length>0&&selectedRows.length===ready.length" :disabled="busy||!ready.length" @change="toggleAll"> Pilih semua pesanan yang siap</label>
  <div class="max-h-[32rem] overflow-auto rounded-lg border"><table class="w-full min-w-[620px] text-left text-xs"><thead class="sticky top-0 bg-slate-100"><tr><th class="p-2">Pilih</th><th class="p-2">ID / toko</th><th class="p-2">Isi pesanan</th><th class="p-2">Qty</th><th class="p-2">Status</th></tr></thead><tbody class="divide-y"><tr v-for="r in rows" :key="r.orderId"><td class="p-2"><input type="checkbox" :checked="chosen.includes(r.transactionId)" :disabled="busy||r.status!=='ready'" @change="toggle(r.transactionId)" :aria-label="'Pilih '+r.orderId"></td><td class="p-2"><p class="break-all font-mono font-semibold">{{r.orderId}}</p><p>{{r.channel}}</p></td><td class="p-2"><p v-for="(item,i) in r.items||[]" :key="i">{{item.nama||item.sku}} · {{item.warna}} {{item.ukuran}} × {{item.qty}}</p></td><td class="p-2">{{r.qty??'—'}}</td><td class="p-2"><span :class="['ready','saved','already'].includes(r.status)?'text-emerald-700':'text-amber-800'">{{r.message}}</span></td></tr></tbody></table></div>
  <div class="grid gap-2 sm:grid-cols-2"><label class="text-xs font-semibold">Tanggal diterima<input v-model="date" type="date" :max="today()" :disabled="busy" class="mt-1 w-full rounded-lg border p-2 text-sm"></label><label class="text-xs font-semibold">Catatan bersama (opsional)<input v-model="reason" :disabled="busy" maxlength="1000" class="mt-1 w-full rounded-lg border p-2 text-sm"></label></div>
  <p class="text-xs text-amber-800">Centang hanya pesanan yang seluruh barangnya sudah diterima dan layak kembali ke stok. Tetap buka halaman ini selama pemrosesan. Jika ada retur sebagian atau barang rusak, periksa satuan. Qty tabel adalah qty pesanan; server mengurangi retur yang sudah pernah dicatat.</p>
  <label class="flex items-start gap-2 text-sm"><input v-model="confirmed" type="checkbox" :disabled="busy" class="mt-1"><span>Saya telah memeriksa barang fisik seluruh pesanan terpilih dan mengonfirmasi pengembalian ke stok.</span></label>
  <button type="button" @click="save" :disabled="busy||!subscriptionActive||!confirmed||!date||date>today()||!selectedRows.length" class="rounded-lg bg-indigo-600 px-4 py-3 text-sm font-bold text-white disabled:opacity-50">Catat retur {{selectedRows.length}} pesanan & kembalikan stok</button>
 </template>
 <p v-if="progress" role="status" class="text-sm font-medium text-indigo-700">{{progress}}</p>
</section>
</template>
<script setup>
/* global defineProps, defineEmits */
import {computed,ref,watch,onBeforeUnmount} from 'vue';
import {auth} from '../firebase.js';
import {parseBulkOrderIds,previewAllBulkOrders} from '../bulk-return.js';
const props=defineProps({supplyConfig:Number,userId:String,subscriptionActive:Boolean,initialText:{type:String,default:''}});
const emit=defineEmits(['completed','busy']);
const raw=ref(props.initialText),rows=ref([]),chosen=ref([]),busy=ref(false),confirmed=ref(false),error=ref(''),progress=ref('');
const today=()=>{const d=new Date();const p=Object.fromEntries(new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Jakarta',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(d).map(x=>[x.type,x.value]));return p.year+'-'+p.month+'-'+p.day;};
const date=ref(today()),reason=ref('');
const parsed=computed(()=>parseBulkOrderIds(raw.value)),ready=computed(()=>rows.value.filter(r=>r.status==='ready')),selectedRows=computed(()=>ready.value.filter(r=>chosen.value.includes(r.transactionId)));
watch(raw,()=>{rows.value=[];chosen.value=[];confirmed.value=false;error.value='';progress.value='';});
watch(()=>props.initialText,v=>{if(!busy.value)raw.value=v;});
watch(()=>props.userId,()=>{raw.value='';rows.value=[];chosen.value=[];confirmed.value=false;});
watch(busy,v=>emit('busy',v));
let mounted=true;
onBeforeUnmount(()=>{mounted=false;});
watch([date,reason],()=>{confirmed.value=false;});
function toggle(id){chosen.value=chosen.value.includes(id)?chosen.value.filter(x=>x!==id):[...chosen.value,id];confirmed.value=false;}
function toggleAll(){chosen.value=selectedRows.value.length===ready.value.length?[]:ready.value.map(r=>r.transactionId);confirmed.value=false;}
async function request(uid,body){
 const u=auth.currentUser;if(!u||u.uid!==uid)throw Error('Silakan masuk kembali.');
 const token=await u.getIdToken();if(auth.currentUser?.uid!==uid)throw Error('Akun berubah.');
 const controller=new AbortController(),timer=window.setTimeout(()=>controller.abort(),60000);
 try{const res=await fetch('/api/confirm-marketplace-dispatch',{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify(body),signal:controller.signal,cache:'no-store'});const data=await res.json().catch(()=>({}));if(auth.currentUser?.uid!==uid)throw Error('Akun berubah.');if(!res.ok)throw Error(data.message||'Permintaan gagal.');return data;}
 finally{window.clearTimeout(timer);}
}
async function preview(){
 if(busy.value)return;error.value='';progress.value='';rows.value=[];chosen.value=[];confirmed.value=false;
 if(parsed.value.invalid.length||!parsed.value.ids.length){error.value='Gunakan ID lengkap, tanpa judul kolom atau karakter lain. ID tidak valid: '+parsed.value.invalid.slice(0,3).join(', ');return;}
 const uid=props.userId;busy.value=true;
 try{const ids=[...parsed.value.ids];const result=await previewAllBulkOrders(ids,orderIds=>request(uid,{action:'return_bulk_preview',orderIds}),(done,total)=>{progress.value='Mencari '+done+' dari '+total+' ID…';},()=>mounted&&uid===props.userId&&auth.currentUser?.uid===uid);if(!mounted||uid!==props.userId)return;rows.value=result;chosen.value=[];progress.value=result.length+' ID selesai diperiksa.';}
 catch(e){error.value=e.name==='AbortError'?'Pencarian melewati batas waktu. Coba lagi.':e.message;}finally{busy.value=false;}
}
function asDate(v){const sec=v?.seconds??v?._seconds;return sec!=null?new Date(sec*1000):v?new Date(v):null;}
async function save(){
 if(busy.value||!props.subscriptionActive||!confirmed.value||!selectedRows.value.length||!date.value||date.value>today())return;
 const jobs=[...selectedRows.value],uid=props.userId,day=date.value,note=reason.value;
 if(!window.confirm('Catat retur '+jobs.length+' pesanan terpilih? Setiap pesanan diproses secara atomik dan stok hanya dikembalikan satu kali.'))return;
 busy.value=true;error.value='';let success=0,failed=0,already=0,qty=0;
 try{for(let i=0;i<jobs.length;i++){
  if(!mounted||uid!==props.userId||auth.currentUser?.uid!==uid)break;
  const r=jobs[i];progress.value='Memproses '+(i+1)+' dari '+jobs.length+' pesanan…';
  try{const data=await request(uid,{action:'return_bulk_save',supplyConfig:props.supplyConfig,transactionId:r.transactionId,orderId:r.orderId,channelId:r.channelId,returnDate:day,reason:note});if(uid!==props.userId)break;
   for(const k of ['tanggal','tanggalTerkirim','tanggalPencairan','tanggalRetur','returnCompletedAt'])if(data.transaction[k])data.transaction[k]=asDate(data.transaction[k]);
   if(data.returnRecord)for(const k of ['tanggal','createdAt'])if(data.returnRecord[k])data.returnRecord[k]=asDate(data.returnRecord[k]);
   emit('completed',data);r.status=data.alreadyReturned?'already':'saved';r.message=data.alreadyReturned?'Sudah tercatat — stok tidak ditambah lagi.':'Retur tersimpan · '+(data.restoredQty||0)+' pcs kembali';if(data.alreadyReturned)already++;else{success++;qty+=data.restoredQty||0;}
   if(data.returnRecord?.packaging)r.message+=' Kemasan Rp'+data.returnRecord.packaging.total.toLocaleString('id-ID')+'.';
  }catch(e){failed++;r.status='review';r.message=e.name==='AbortError'?'Hasil belum pasti. Cari ulang sebelum mencoba kembali.':e.message; if(e.name==='AbortError')break;}
 }
 progress.value=success+' berhasil, '+already+' sudah tercatat, '+failed+' perlu diperiksa. '+qty+' pcs dikembalikan. Pesanan yang belum diproses tetap berstatus siap.';
 }finally{busy.value=false;confirmed.value=false;chosen.value=[];}
}
</script>
