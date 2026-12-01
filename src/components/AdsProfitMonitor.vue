<template>
<section class="mx-auto max-w-7xl space-y-5 p-4 sm:p-8">
 <header><h2 class="text-2xl font-bold text-slate-800">Monitoring Iklan &amp; Profit</h2><p class="mt-1 text-sm text-slate-500">Seluruh model Shopee dan TikTok dalam satu halaman. Hanya monitoring; tidak mengubah stok, dana, atau pengeluaran.</p></header>
 <div class="grid gap-3 rounded-xl border bg-white p-4 sm:grid-cols-2 lg:grid-cols-4">
  <label class="text-sm font-medium">Mulai<input v-model="start" type="date" :max="today" class="field"></label>
  <label class="text-sm font-medium">Selesai<input v-model="end" type="date" :max="today" class="field"></label>
  <label class="text-sm font-medium">Marketplace<select v-model="platform" class="field"><option value="">Semua marketplace</option><option value="shopee">Shopee</option><option value="tiktok">TikTok</option></select></label>
  <label class="text-sm font-medium">Toko<select v-model="channel" class="field"><option value="">Semua toko</option><option v-for="c in channels" :key="c.channelId" :value="c.channelId">{{c.channel}}</option></select></label>
  <div class="flex flex-wrap items-center gap-2 sm:col-span-2 lg:col-span-4">
   <button v-for="n in [1,7,14,30,90]" :key="n" type="button" class="rounded-md border px-3 py-2 text-xs font-semibold hover:bg-slate-50" :disabled="loading" @click="preset(n)">{{n===1?'Kemarin':n+' hari'}}</button>
   <button type="button" class="rounded-md bg-indigo-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50" :disabled="loading" @click="load">{{loading?'Memuat…':'Tampilkan / Muat ulang'}}</button>
  </div>
 </div>
 <p v-if="error" role="alert" class="rounded-lg bg-red-50 p-3 text-sm text-red-800">{{error}}</p>
 <p v-if="loading" class="rounded-lg bg-white p-4 text-sm text-slate-500">Membaca penjualan, pencairan dan biaya iklan semua model…</p>
 <template v-if="result">
  <p class="text-xs text-slate-500">Periode data: {{result.start}} s.d. {{result.end}} • berdasarkan tanggal pesanan dan tanggal iklan, bukan tanggal pencairan. Harga master saat impor dapat berupa estimasi omzet.</p>
  <div class="grid grid-cols-2 gap-3 lg:grid-cols-4">
   <article class="metric"><small>Pcs terjual tercatat</small><strong>{{count(totals.qty)}}</strong><small>Pesanan aktif, tidak termasuk retur</small></article>
   <article class="metric"><small>Omzet tercatat</small><strong>{{rp(totals.omzet)}}</strong><small v-if="totals.missingPrice">{{totals.missingPrice}} rincian tanpa harga</small><small v-else>Omzet seluruh penjualan</small></article>
   <article class="metric"><small>Iklan terpakai tercatat</small><strong>{{rp(totals.spend)}}</strong><small>Sudah dibukukan: {{rp(totals.postedSpend)}}</small></article>
   <article class="metric"><small>Laba setelah iklan (data lengkap)</small><strong :class="totals.profit<0?'text-red-700':'text-emerald-700'">{{totals.completeRows?rp(totals.profit):'Belum lengkap'}}</strong><small>{{totals.completeRows}} baris lengkap · {{totals.incompleteRows}} belum lengkap</small></article>
  </div>
  <div class="grid grid-cols-2 gap-3 lg:grid-cols-4">
   <article class="metric"><small>Menguntungkan</small><strong class="text-emerald-700">{{counts.profit}}</strong></article>
   <article class="metric"><small>Merugikan</small><strong class="text-red-700">{{counts.loss}}</strong></article>
   <article class="metric"><small>Impas</small><strong>{{counts.break_even}}</strong></article>
   <article class="metric"><small>Data belum lengkap</small><strong class="text-amber-700">{{counts.incomplete}}</strong></article>
  </div>
  <div class="rounded-xl border bg-white p-4 space-y-3">
   <div class="flex flex-wrap items-end justify-between gap-3">
    <div><h3 class="font-bold text-slate-800">Performa produk</h3><p class="text-xs text-slate-500">Laba produk = penghasilan marketplace − HPP − iklan aktual, sebelum operasional umum.</p></div>
    <label class="text-sm">Tampilan<select v-model="groupBy" class="field"><option value="model">Gabungan per model</option><option value="shop">Model per toko</option></select></label>
   </div>
   <div class="grid gap-3 sm:grid-cols-3">
    <label class="text-sm">Cari model<input v-model="search" placeholder="Nama model" class="field"></label>
    <label class="text-sm">Status<select v-model="statusFilter" class="field"><option value="">Semua status</option><option value="profit">Menguntungkan</option><option value="loss">Merugikan</option><option value="break_even">Impas</option><option value="incomplete">Belum lengkap</option><option value="empty">Belum ada aktivitas</option></select></label>
    <label class="text-sm">Urutkan<select v-model="sort" class="field"><option value="profit">Laba tertinggi</option><option value="loss">Laba terendah</option><option value="spend">Iklan terbesar</option><option value="omzet">Omzet terbesar</option><option value="qty">Pcs terbanyak</option><option value="name">Nama model</option></select></label>
   </div>
   <label class="flex items-center gap-2 text-sm"><input type="checkbox" v-model="showEmpty"> Tampilkan model tanpa aktivitas</label>
   <AdsProfitCharts :rows="visible" :group-by="groupBy" />
   <div class="overflow-x-auto"><table class="w-full min-w-[1260px] text-sm">
    <thead><tr><th>Model</th><th v-if="groupBy==='shop'">Marketplace / toko</th><th>Pesanan</th><th>Pcs</th><th>Omzet</th><th>Dana cocok</th><th>HPP</th><th>Iklan terpakai</th><th>Iklan dibukukan</th><th>Iklan / pcs</th><th>Omzet / iklan</th><th>Laba setelah iklan</th><th>Laba / pcs</th><th>Status</th></tr></thead>
    <tbody><tr v-for="r in visible" :key="r.id">
      <td class="font-semibold">{{r.model}}</td><td v-if="groupBy==='shop'">{{r.channel}}<small class="block text-slate-500">{{r.platform==='shopee'?'Shopee':'TikTok'}}</small></td>
      <td>{{count(r.orders)}}</td><td>{{count(r.qty)}}<small v-if="r.pendingQty" class="block text-amber-700">{{count(r.pendingQty)}} belum cocok dana</small></td>
      <td>{{rp(r.omzet)}}<small v-if="r.missingPrice||r.proxyPrice" class="block text-amber-700">{{r.missingPrice?'Harga belum lengkap':'Harga master'}}</small></td>
      <td>{{rp(r.net)}}<small v-if="r.missingIncome" class="block text-amber-700">Sebagian</small></td><td>{{rp(r.hpp)}}<small v-if="r.missingHpp" class="block text-amber-700">Belum lengkap</small></td>
      <td>{{r.loggedDays?rp(r.spend):'—'}}<small v-if="r.missingDays" class="block text-amber-700">{{r.missingDays}} hari/toko belum diisi</small></td>
      <td>{{rp(r.postedSpend)}}<small v-if="r.unpostedDays||r.postingMismatch" class="block text-amber-700">Perlu rekonsiliasi</small></td>
      <td>{{r.active&&r.loggedDays&&!r.missingDays&&r.qty?rp(r.spend/r.qty):'—'}}</td><td>{{r.spend>0&&!r.missingDays&&!r.missingPrice?(r.omzet/r.spend).toFixed(2)+'x':'—'}}</td>
      <td :class="r.profit===null?'text-slate-500':r.profit<0?'text-red-700 font-bold':'text-emerald-700 font-bold'">{{r.profit===null?'—':rp(r.profit)}}</td><td>{{r.profit!==null&&r.qty?rp(r.profit/r.qty):'—'}}</td>
      <td><span class="rounded-full px-2 py-1 text-xs font-semibold" :class="statusClass(r.status)">{{statusLabel(r.status)}}</span><small v-if="r.status==='incomplete'" class="mt-1 block max-w-[230px] whitespace-normal text-slate-500">{{reason(r)}}</small></td>
    </tr><tr v-if="!visible.length"><td colspan="14" class="py-8 text-center text-slate-500">Belum ada model sesuai filter.</td></tr></tbody>
   </table></div>
   <p class="text-xs leading-5 text-slate-500">Omzet / iklan mencakup penjualan organik, bukan ROAS atribusi resmi marketplace. Pesanan campuran belum dibagi tanpa rincian dana yang cocok. Status belum lengkap juga mencakup retur/hilang yang perlu pemeriksaan, tanggal pesanan tidak diketahui, hari berjalan, dan catatan iklan kosong (isi 0 di Pendataan Iklan jika memang tidak beriklan). Laba di halaman ini tidak sama dengan laba bersih usaha berdasarkan tanggal pencairan.</p>
   <p class="text-xs text-amber-800">Gunakan dana sebelum potongan iklan/top-up untuk menghindari penghitungan ganda. Nilai iklan dibukukan hanya pembanding, tidak dikurangkan lagi dari laba produk.</p>
  </div>
 </template>
</section>
</template>
<script setup>
/* global defineProps */
import {ref,computed,watch} from 'vue';
import {auth} from '../firebase.js';
import AdsProfitCharts from './AdsProfitCharts.vue';
const props=defineProps({userId:{type:String,default:''}});
const day=d=>new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Jakarta',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(d).filter(p=>p.type!=='literal').reduce((a,p)=>(a[p.type]=p.value,a),{});
const p=day(new Date()),today=p.year+'-'+p.month+'-'+p.day;
const shift=(d,n)=>new Date(Date.parse(d+'T00:00:00Z')+n*86400000).toISOString().slice(0,10);
const start=ref(shift(today,-7)),end=ref(shift(today,-1)),platform=ref(''),channel=ref(''),groupBy=ref('model'),search=ref(''),statusFilter=ref(''),sort=ref('profit'),showEmpty=ref(true),loading=ref(false),error=ref(''),result=ref(null);
const rp=v=>v===null||v===undefined?'—':'Rp'+Math.round(v).toLocaleString('id-ID');
const count=v=>Number(v||0).toLocaleString('id-ID');
const channels=computed(()=>[...new Map((result.value?.rows||[]).filter(r=>!platform.value||r.platform===platform.value).map(r=>[r.channelId,r])).values()].sort((a,b)=>a.channel.localeCompare(b.channel,'id')));
watch(platform,()=>{channel.value='';});
const selected=computed(()=>(result.value?.rows||[]).filter(r=>(!platform.value||r.platform===platform.value)&&(!channel.value||r.channelId===channel.value)));
const fields=['qty','orders','settledQty','pendingQty','omzet','hpp','net','spend','postedSpend','loggedDays','missingDays','missingPrice','missingHpp','missingIncome','proxyDate','proxyPrice','returned','duplicate','invalidLog','unpostedDays','postingMismatch'];
const combined=computed(()=>{
 if(groupBy.value==='shop')return selected.value;
 const map=new Map();
 for(const r of selected.value){if(!map.has(r.model))map.set(r.model,[]);map.get(r.model).push(r);}
 return [...map].map(([model,rows])=>{
  const active=rows.filter(r=>r.active);
  const out={id:model,model,active:!!active.length};
  for(const k of fields)out[k]=active.reduce((n,r)=>n+(r[k]||0),0);
  out.profit=active.length&&active.every(r=>r.profit!==null)?active.reduce((n,r)=>n+r.profit,0):null;
  out.status=!out.active?'empty':out.profit===null?'incomplete':out.profit>0?'profit':out.profit<0?'loss':'break_even';
  return out;
 });
});
const matched=computed(()=>combined.value.filter(r=>!search.value||r.model.toLowerCase().includes(search.value.trim().toLowerCase())));
const visible=computed(()=>matched.value.filter(r=>(showEmpty.value||r.active)&&(!statusFilter.value||r.status===statusFilter.value)).slice().sort((a,b)=>{
 if(sort.value==='name')return a.model.localeCompare(b.model,'id');
 if(sort.value==='profit'||sort.value==='loss'){if(a.profit===null&&b.profit!==null)return 1;if(b.profit===null&&a.profit!==null)return -1;return sort.value==='profit'?(b.profit||0)-(a.profit||0):(a.profit||0)-(b.profit||0);}
 return (b[sort.value]||0)-(a[sort.value]||0);
}));
const totals=computed(()=>{const rows=selected.value.filter(r=>r.active),complete=rows.filter(r=>r.profit!==null);return {...Object.fromEntries(['qty','omzet','spend','postedSpend','missingPrice'].map(k=>[k,rows.reduce((n,r)=>n+(r[k]||0),0)])),profit:complete.reduce((n,r)=>n+r.profit,0),completeRows:complete.length,incompleteRows:rows.length-complete.length};});
const counts=computed(()=>Object.fromEntries(['profit','loss','break_even','incomplete'].map(k=>[k,matched.value.filter(r=>r.status===k).length])));
const statusLabel=k=>({profit:'Untung',loss:'Rugi',break_even:'Impas',incomplete:'Belum lengkap',empty:'Belum ada aktivitas'})[k];
const statusClass=k=>({profit:'bg-emerald-50 text-emerald-700',loss:'bg-red-50 text-red-700',break_even:'bg-slate-100 text-slate-700',incomplete:'bg-amber-50 text-amber-800',empty:'bg-slate-100 text-slate-500'})[k];
function reason(r){return [r.missingDays?'Catatan iklan kurang':'',r.missingIncome?'Dana belum cocok':'',r.missingHpp?'HPP belum lengkap':'',r.proxyDate?'Tanggal pesanan belum jelas':'',r.returned?'Retur/hilang/batal perlu cek':'',r.duplicate?'ID ganda':'',r.invalidLog?'Catatan iklan tidak valid':'',result.value?.end>=today?'Hari ini belum selesai':''].filter(Boolean).join(' · ')||'Perlu pemeriksaan';}
function preset(n){start.value=shift(today,-n);end.value=shift(today,-1);load();}
let generation=0;
async function load(){
 const g=++generation;error.value='';result.value=null;
 if(!props.userId){loading.value=false;return;}
 if(!start.value||!end.value||start.value>end.value||end.value>today){error.value='Periode tidak valid.';loading.value=false;return;}
 loading.value=true;
 try{
  const user=auth.currentUser;if(!user||user.uid!==props.userId)throw Error('Silakan masuk kembali.');
  const token=await user.getIdToken();
  const response=await fetch('/api/confirm-marketplace-dispatch',{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify({action:'ads_profit_monitor',start:start.value,end:end.value})});
  const data=await response.json();if(!response.ok)throw Error(data.message||'Gagal membaca monitoring.');
  if(g===generation)result.value=data;
 }catch(e){if(g===generation)error.value=e.message||'Gagal membaca monitoring.';}finally{if(g===generation)loading.value=false;}
}
watch(()=>props.userId,load,{immediate:true});
</script>
<style scoped>
.field{display:block;width:100%;min-width:0;border:1px solid #cbd5e1;border-radius:8px;background:white;padding:8px;margin-top:4px}.metric{min-width:0;border:1px solid #e2e8f0;border-radius:12px;background:white;padding:14px;color:#334155}.metric small{display:block;color:#64748b;font-size:.75rem}.metric strong{display:block;overflow-wrap:anywhere;font-size:1.15rem;margin:4px 0}th,td{text-align:left;white-space:nowrap;padding:10px;border-bottom:1px solid #e2e8f0;vertical-align:top}th{color:#475569;background:#f8fafc;font-size:.75rem}
</style>
