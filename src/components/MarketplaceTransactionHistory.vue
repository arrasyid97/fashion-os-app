<template>
<div class="min-h-screen bg-gradient-to-br from-slate-50 via-white to-indigo-50 p-4 sm:p-8"><div class="mx-auto max-w-7xl space-y-6">
<header><p class="text-sm font-semibold uppercase tracking-wide text-indigo-600">Penjualan</p><h1 class="mt-1 text-3xl font-bold text-slate-900">Riwayat Transaksi</h1><p class="mt-2 max-w-3xl text-sm text-slate-600">Pesanan tampil setelah dana dikonfirmasi. Filter tanggal mengikuti pelepasan dana. Tanda — di kolom pengiriman berarti tanggal kirim belum tercatat.</p></header>
<section class="grid gap-4 sm:grid-cols-2 xl:grid-cols-5"><article class="rounded-xl border bg-white p-4"><p class="text-xs font-semibold uppercase text-slate-500">Transaksi tampil</p><p class="mt-1 text-2xl font-bold">{{ filtered.length }}</p></article><article class="rounded-xl border bg-white p-4"><p class="text-xs font-semibold uppercase text-slate-500">Jumlah barang</p><p class="mt-1 text-2xl font-bold text-indigo-700">{{ totalQty }} pcs</p></article><article class="rounded-xl border bg-white p-4"><p class="text-xs font-semibold uppercase text-slate-500">HPP transaksi tampil</p><p class="mt-1 text-2xl font-bold text-amber-700">{{ formatCurrency(totalHpp) }}</p></article><article class="rounded-xl border bg-white p-4"><p class="text-xs font-semibold uppercase text-slate-500">Dana dilepas</p><p class="mt-1 text-xl font-bold">{{formatCurrency(totalNet)}}</p></article>
<article class="rounded-xl border border-emerald-200 bg-emerald-50 p-4"><p class="text-xs font-semibold uppercase">Laba</p><p class="mt-1 text-xl font-bold" :class="totalProfit<0?'text-red-700':'text-emerald-800'">{{formatCurrency(totalProfit)}}</p><p class="text-xs">Belum dipotong biaya operasional</p></article></section>
<p v-if="missing" class="rounded-lg bg-amber-50 p-3 text-sm">{{missing}} transaksi dengan dana atau HPP belum lengkap tidak dihitung dalam laba. Total dana hanya mencakup nominal yang tersedia.</p>
<section class="rounded-2xl border bg-white p-5 shadow-sm"><div class="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
<label class="block"><span class="mb-1 block text-xs font-medium text-slate-600">Kanal penjualan</span><select v-model="channelFilter" class="w-full rounded-lg border p-2 text-sm"><option value="all">Semua toko</option><option v-for="channel in marketplaces" :key="channel.id" :value="String(channel.id)">{{ channel.name }}</option></select></label>
<label class="text-xs font-medium">Periode pencairan mulai<input type="date" v-model="start" :max="end||undefined" class="mt-1 block w-full rounded-lg border p-2 text-sm"></label>
<label class="text-xs font-medium">Periode pencairan selesai<input type="date" v-model="end" :min="start||undefined" class="mt-1 block w-full rounded-lg border p-2 text-sm"></label>
<label class="block"><span class="mb-1 block text-xs font-medium text-slate-600">Cari ID, resi, SKU, atau produk</span><input v-model="search" type="search" placeholder="Ketik kata pencarian…" class="w-full rounded-lg border p-2 text-sm"></label></div><button v-if="start||end" class="mt-3 text-sm font-semibold text-indigo-700" @click="start='';end=''">Semua periode</button><p v-if="start&&end&&start>end" class="text-red-700">Periode mulai harus sebelum atau sama dengan periode selesai.</p>
<p v-if="loading">Memuat riwayat pencairan…</p><p v-else-if="loadError" role="alert">{{loadError}}</p><p v-else-if="!transactions.length" class="mt-6 rounded-lg bg-amber-50 p-4 text-sm text-amber-900">Belum ada pesanan yang dikonfirmasi cair.</p><div v-else-if="!filtered.length" class="mt-6 rounded-lg bg-slate-50 p-4 text-sm text-slate-600">Tidak ada transaksi yang sesuai dengan filter.</div>
<div v-else class="mt-5 overflow-x-auto rounded-xl border"><table class="w-full min-w-[1130px] text-left text-sm"><thead class="bg-slate-50 text-xs uppercase text-slate-500"><tr><th class="p-3">Pesanan dikirim pada</th><th class="p-3">Dana dilepas pada</th><th class="p-3">Toko</th><th class="p-3">ID Pesanan</th><th class="p-3">Paket / pelanggan</th><th class="p-3">Isi paket</th><th class="p-3">Total HPP</th><th class="p-3">Dana dilepas</th><th class="p-3">Laba<small class="block normal-case font-normal">Belum dipotong biaya operasional</small></th><th class="p-3">Status</th><th class="p-3">Aksi</th></tr></thead><tbody class="divide-y"><tr v-for="tx in filtered" :key="tx.id" class="align-top"><td class="p-3 whitespace-nowrap">{{ shippingKey(tx) ? formatDate(shippingKey(tx)) : '—' }}</td><td class="p-3 whitespace-nowrap">{{ formatDate(releaseKey(tx)) }}<small v-if="!tx.tanggalDanaDilepas && tx.tanggalPencairan" class="block text-slate-500">Tanggal pencairan lama</small></td><td class="p-3">{{ tx.channel || channelName(tx.channelId) || '—' }}</td><td class="p-3 font-mono font-semibold">{{ tx.marketplaceOrderId || '—' }}</td><td class="p-3 font-mono text-xs">{{ packageLabel(tx) }}</td><td class="p-3"><div class="space-y-1"><p v-for="(item,index) in tx.items || []" :key="index">{{ item.nama || item.sku || 'Produk' }}<span v-if="item.warna"> · {{ item.warna }}</span><span v-if="item.ukuran || item.varian"> · {{ item.ukuran || item.varian }}</span> ({{ Number(item.qty)||0 }} pcs)</p></div></td><td class="p-3 font-semibold">{{ hpp(tx)>0?formatCurrency(hpp(tx)):'—' }}</td><td class="p-3">{{net(tx)==null?'—':formatCurrency(net(tx))}}<template v-if="tx.inputSource==='direct_sale' && tx.ongkirPembeli"><small class="block text-slate-500">Ongkir {{formatCurrency(tx.ongkirPembeli)}}</small><small class="block font-semibold">Dibayar {{formatCurrency(tx.totalPembayaran)}}</small></template></td><td class="p-3 font-bold" :class="profit(tx)<0?'text-red-700':'text-emerald-700'">{{profit(tx)==null?'—':formatCurrency(profit(tx))}}</td><td class="p-3"><span class="rounded-full px-2 py-1 text-xs font-semibold" :class="statusClass(tx)">{{ statusLabel(tx) }}</span></td><td class="p-3"><button type="button" @click="deleteOrder(tx)" :disabled="Boolean(deletingId)" class="whitespace-nowrap rounded-lg bg-red-50 px-3 py-2 text-xs font-bold text-red-700 hover:bg-red-100 disabled:opacity-50">{{ deletingId === tx.id ? 'Menghapus…' : 'Hapus pesanan' }}</button></td></tr></tbody></table></div>
<p v-if="deleteError" role="alert" class="mt-4 rounded-lg bg-red-50 p-3 text-sm text-red-700">{{ deleteError }}</p><p v-if="deleteMessage" role="status" class="mt-4 rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800">{{ deleteMessage }}</p></section></div></div>
</template>
<script setup>
/* global defineProps, defineEmits */
import {computed,ref,watch} from 'vue';
import {loadSalesV4} from '../shared-read-v4.js';
import {auth} from '../firebase.js';
import {isReturnedOrder} from '../order-return.js';
const props=defineProps({transactions:{type:Array,default:()=>[]},marketplaces:{type:Array,default:()=>[]},userId:{type:String,default:''}});
const emit=defineEmits(['deleted']);
const deletingId=ref(''),deleteError=ref(''),deleteMessage=ref(''),deletedIds=ref([]);
const search=ref(''),channelFilter=ref('all'),start=ref(''),end=ref(''),norm=v=>String(v??'').trim().toLowerCase().replace(/[^a-z0-9]/g,'');
function dateValue(v){if(v?.toDate)return v.toDate();if(v instanceof Date)return v;if(v?.seconds)return new Date(v.seconds*1000);const d=new Date(v||0);return Number.isNaN(d.getTime())?new Date(0):d}
const history=ref([]),loading=ref(false),loadError=ref('');
let generation=0;
watch(()=>props.userId,async uid=>{
 const current=++generation;
 history.value=[];loadError.value='';loading.value=!!uid;
 if(!uid)return;
 try {const rows=await loadSalesV4(uid);if(current===generation)history.value=rows;}
 catch(e){if(current===generation)loadError.value=e.message||'Riwayat belum dapat dimuat.';}
 finally{if(current===generation)loading.value=false;}
},{immediate:true});
function shippingKey(t){
 // The dispatch form stores the date selected for each row in tanggalPesanan.
 const imported=t.inputSource==='marketplace_shipped_export'||t.confirmationSource==='pending_export_manual_confirmation'||t.importBatchId;
 const v=(imported&&t.tanggalPesanan)||t.tanggalTerkirim;
 if(!v)return '';
 if(typeof v==='string'&&/^\d{2}\/\d{2}\/\d{4}$/.test(v))return v.split('/').reverse().join('-');
 return releaseKey({tanggalDanaDilepas:v?._seconds!=null?new Date(v._seconds*1000):v});
}
function releaseKey(t){
 const v=t.tanggalDanaDilepas||t.tanggalPencairan;
 if(!v)return '';
 if(typeof v==='string'&&/^\d{4}-\d\d-\d\d$/.test(v))return v;
 const d=dateValue(v);
 return d.getTime()?new Date(+d+7*3600000).toISOString().slice(0,10):'';
}
const transactions=computed(()=>history.value.filter(t=>statusKey(t)==='paid'&&!t.deleted&&!t.isDeleted&&!t.deletedAt&&!t.archived&&![t.statusPencairan,t.status,t.statusDataMarketplace,t.orderOutcome].some(v=>['batal','dibatalkan','cancelled','canceled','deleted','dihapus','void','hilang','lost','retur','returned'].includes(norm(v)))).sort((a,b)=>releaseKey(b).localeCompare(releaseKey(a)))),marketplaces=computed(()=>[...props.marketplaces,{id:'direct-offline',name:'Offline'},{id:'direct-wa',name:'WhatsApp'},{id:'direct-online',name:'Online lainnya'}]);
function net(t){const n=t.totalDanaDilepasRincian??t.penghasilanBersihMarketplace;return n==null||n===''||!Number.isFinite(Number(n))?null:Number(n);}
function profit(t){return net(t)==null||!(hpp(t)>0)?null:net(t)-hpp(t);}
const totalNet=computed(()=>filtered.value.reduce((s,t)=>s+(net(t)??0),0));
const totalProfit=computed(()=>filtered.value.reduce((s,t)=>s+(profit(t)??0),0));
const missing=computed(()=>filtered.value.filter(t=>profit(t)==null).length);
function statusKey(tx){if(isReturnedOrder(tx))return'returned';const s=norm(tx.statusPencairan);if(s.includes('retur')||norm(tx.statusDataMarketplace)==='retur')return'returned';if(s.includes('hilang')||norm(tx.statusDataMarketplace)==='hilang')return'lost';if(s==='sudahcair'||tx.konfirmasiSuksesCairManual)return'paid';return'pending'}
function hpp(tx){return Number(tx.totalHpp)||(tx.items||[]).reduce((s,i)=>s+(Number(i.hpp)||0)*(Number(i.qty)||0),0)}
const filtered=computed(()=>{const q=norm(search.value);return transactions.value.filter(tx=>{if(deletedIds.value.includes(tx.id))return false;if(channelFilter.value!=='all'&&String(tx.channelId)!==channelFilter.value)return false;const day=releaseKey(tx);if((start.value||end.value)&&(!day||day<start.value||(end.value&&day>end.value)))return false;if(!q)return true;return[tx.marketplaceOrderId,tx.externalPackageId,tx.trackingNumber,tx.channel,tx.customerName,tx.paymentMethod,...(tx.items||[]).flatMap(i=>[i.nama,i.sku,i.warna,i.ukuran,i.varian])].some(v=>norm(v).includes(q))})});
const totalQty=computed(()=>filtered.value.reduce((s,tx)=>s+(tx.items||[]).reduce((q,i)=>q+(Number(i.qty)||0),0),0)),totalHpp=computed(()=>filtered.value.reduce((s,tx)=>s+hpp(tx),0));
function channelName(id){return props.marketplaces.find(x=>String(x.id)===String(id))?.name||''}
function packageLabel(tx){if(tx.inputSource==='direct_sale')return [tx.customerName,tx.paymentMethod].filter(Boolean).join(' · ');return[tx.externalPackageId,tx.trackingNumber].filter(Boolean).join(' / ')||'—'}
function statusLabel(tx){if(tx.inputSource==='direct_sale'&&statusKey(tx)==='paid')return 'Lunas';if(statusKey(tx)==='paid')return tx.konfirmasiSuksesCairManual?'Dana dilepas · ID dikonfirmasi':'Dana dilepas';if(statusKey(tx)==='returned')return'Retur';if(statusKey(tx)==='lost')return'Hilang';if(norm(tx.statusDataMarketplace)==='cocok')return'Data penghasilan cocok · belum cair';return'Belum selesai'}
function statusClass(tx){return statusKey(tx)==='paid'?'bg-emerald-100 text-emerald-800':statusKey(tx)==='returned'?'bg-amber-100 text-amber-800':statusKey(tx)==='lost'?'bg-red-100 text-red-800':'bg-slate-100 text-slate-700'}
function formatDate(v){const d=dateValue(v);return d.getTime()?new Intl.DateTimeFormat('id-ID',{timeZone:'Asia/Jakarta',day:'2-digit',month:'short',year:'numeric'}).format(d):'—'}
function formatCurrency(v){return new Intl.NumberFormat('id-ID',{style:'currency',currency:'IDR',maximumFractionDigits:0}).format(Number(v)||0)}
async function deleteRequest(body) {
    const user=auth.currentUser;
    if(!user || user.uid!==props.userId)throw new Error('Silakan masuk kembali sebelum menghapus pesanan.');
    const token=await user.getIdToken();
    const response=await fetch('/api/confirm-marketplace-dispatch',{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify(body),cache:'no-store'});
    const data=await response.json().catch(()=>({}));
    if(!response.ok)throw new Error(data.message || 'Penghapusan belum berhasil. Muat ulang Riwayat Transaksi.');
    return data;
}
function forgetDeletedImport(result) {
    const key=norm(result.orderId); if(!key)return;
    for(const platform of result.platform ? [result.platform] : ['shopee','tiktok']) {
        const storageKey='fashion-os-dispatch-v2:'+props.userId+':'+platform;
        const draft=JSON.parse(localStorage.getItem(storageKey)||'null');
        if(!draft || draft.userId!==props.userId || draft.platform!==platform)continue;
        for(const field of ['confirmed','completedHere','deferred'])draft[field]=(draft[field]||[]).filter(id=>id!==key);
        draft.orders=(draft.orders||[]).filter(order=>order.key!==key);
        localStorage.setItem(storageKey,JSON.stringify(draft));
    }
}
async function deleteOrder(tx) {
    if(deletingId.value)return;
    deletingId.value=tx.id; deleteError.value=''; deleteMessage.value='';
    const uid=props.userId,orderId=tx.marketplaceOrderId||tx.id;
    try {
        if(!window.confirm('Konfirmasi 1 dari 2: Hapus pesanan '+orderId+' dari Riwayat Transaksi? Anda akan diminta konfirmasi sekali lagi.'))return;
        const prepared=await deleteRequest({action:'prepare_delete',transactionId:tx.id});
        if(uid!==props.userId)return;
        if(!window.confirm('Konfirmasi 2 dari 2 — terakhir: Hapus pesanan '+prepared.orderId+'? '+prepared.restoreQty+' pcs stok akan dikembalikan ke Inventaris. Pesanan yang dihapus dapat diimpor ulang. Pilih OK untuk menghapus.'))return;
        const result=await deleteRequest({action:'delete',transactionId:tx.id,fingerprint:prepared.fingerprint,confirmationSteps:2});
        if(uid!==props.userId)return;
        deletedIds.value=[...deletedIds.value,tx.id]; emit('deleted',result);
        deleteMessage.value='Pesanan '+orderId+' berhasil dihapus.'+(result.restoredQty ? ' Stok '+result.restoredQty+' pcs sudah dikembalikan.':'');
        try{forgetDeletedImport(result);}catch(_){deleteError.value='Pesanan sudah dihapus, tetapi ingatan impor pada perangkat belum dapat diperbarui.';}
    }catch(error){deleteError.value=error.message || 'Penghapusan belum berhasil. Muat ulang Riwayat Transaksi sebelum mencoba lagi.';}
    finally{deletingId.value='';}
}
</script>
