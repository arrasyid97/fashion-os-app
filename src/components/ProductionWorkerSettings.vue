<script setup>
/* global defineProps */
import {ref,computed,onMounted,watch} from 'vue';
import {auth} from '../firebase.js';
const props=defineProps({userId:String,subscriptionActive:Boolean});
const rows=ref([]),role=ref('tukang potong'),name=ref(''),busy=ref(false),error=ref(''),notice=ref(''),search=ref('');
const norm=v=>String(v??'').trim().replace(/\s+/g,' ').toLowerCase();
const visible=computed(()=>rows.value.filter(w=>w.role===role.value&&norm(w.name).includes(norm(search.value))));
let generation=0;
async function request(body){const u=auth.currentUser;if(!u||u.uid!==props.userId)throw Error('Silakan masuk kembali.');const token=await u.getIdToken();const res=await fetch('/api/combination-production',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},body:JSON.stringify(body),cache:'no-store'});const data=await res.json();if(!res.ok)throw Error(data.message||'Permintaan gagal.');return data;}
async function load(){const g=++generation;busy.value=true;error.value='';try{const data=await request({action:'workers'});if(g===generation)rows.value=data.workers||[];}catch(e){if(g===generation)error.value=e.message;}finally{if(g===generation)busy.value=false;}}
onMounted(load);watch(()=>props.userId,()=>{rows.value=[];name.value='';load();});
async function save(body){if(busy.value||!props.subscriptionActive)return;busy.value=true;error.value='';notice.value='';try{await request({...body,operationId:crypto.randomUUID()});name.value='';notice.value='Daftar pekerja diperbarui.';await load();}catch(e){error.value=e.message;}finally{busy.value=false;}}
function add(){if(!name.value.trim())return;save({action:'saveWorker',name:name.value,role:role.value});}
function toggle(w){save({action:'setWorkerActive',workerId:w.id,active:w.active===false});}
</script>
<template>
<section class="space-y-4">
 <div><h3 class="text-xl font-bold text-slate-800">Daftar Pekerja Produksi</h3><p class="text-sm text-slate-500 mt-1">Daftarkan nama sekali saja. Pilih nama saat membagikan kain dan batch jahit. Nonaktifkan pekerja tanpa menghapus riwayat produksi.</p></div>
 <div class="flex flex-wrap gap-2"><button v-for="r in ['tukang potong','penjahit','pemaklun']" :key="r" type="button" @click="role=r;name='';search=''" :class="role===r?'bg-indigo-600 text-white':'bg-slate-100 text-slate-700'" class="rounded-lg px-4 py-2 text-sm font-semibold capitalize">{{r}} ({{rows.filter(w=>w.role===r&&w.active!==false).length}})</button></div>
 <form @submit.prevent="add" class="border rounded-xl p-4 bg-white space-y-2"><label class="block text-sm font-semibold capitalize">Nama {{role}}<input v-model="name" required maxlength="120" :disabled="busy||!subscriptionActive" placeholder="Masukkan nama pekerja" class="block w-full border rounded-lg p-2 mt-1"></label><button type="submit" :disabled="busy||!subscriptionActive||!name.trim()" class="bg-indigo-600 text-white rounded-lg px-4 py-2 text-sm font-semibold disabled:opacity-50">+ Tambah nama</button></form>
 <p v-if="error" class="text-sm text-red-700">{{error}}</p><p v-if="notice" class="text-sm text-emerald-700">{{notice}}</p>
 <div class="flex flex-wrap gap-2 items-center justify-between"><input v-model="search" placeholder="Cari nama…" class="border rounded-lg p-2 text-sm"><button type="button" @click="load" :disabled="busy" class="text-indigo-700 text-sm font-semibold">Muat ulang</button></div>
 <div class="border rounded-xl overflow-hidden"><div v-for="w in visible" :key="w.id" class="flex flex-wrap justify-between items-center gap-2 border-b p-3 text-sm"><div><strong>{{w.name}}</strong><p class="text-xs text-slate-500">{{w.active===false?'Nonaktif':'Aktif'}}</p></div><button type="button" :disabled="busy||!subscriptionActive" @click="toggle(w)" class="text-indigo-700 font-semibold text-xs disabled:opacity-50">{{w.active===false?'Aktifkan':'Nonaktifkan'}}</button></div><p v-if="!visible.length" class="p-4 text-sm text-slate-500">{{busy?'Memuat daftar…':'Belum ada nama pada daftar ini.'}}</p></div>
</section>
</template>