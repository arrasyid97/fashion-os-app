<template>
<section class="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 space-y-3">
 <h3 class="font-bold text-slate-900">Validasi & tutup laporan keuangan</h3>
 <p class="text-sm text-slate-600">Laporan harian memakai cache Incremental V4. Pemeriksaan akhir membaca langsung Firebase dan menyimpan snapshot laporan, tanpa mengubah transaksi atau mengunci riwayat.</p>
 <div class="grid gap-3 sm:grid-cols-2">
  <label class="text-xs font-semibold">Periode mulai<input v-model="start" type="date" :max="yesterday" class="mt-1 w-full rounded-lg border p-2 text-sm"></label>
  <label class="text-xs font-semibold">Periode selesai<input v-model="end" type="date" :max="yesterday" class="mt-1 w-full rounded-lg border p-2 text-sm"></label>
 </div>
 <button type="button" @click="validate" :disabled="busy||!start||!end||start>end||end>yesterday" class="rounded-lg bg-indigo-700 px-4 py-2 text-sm font-semibold text-white disabled:bg-slate-300">{{busy?'Memeriksa…':'Validasi langsung ke Firebase'}}</button>
 <p v-if="error" class="text-sm text-red-700">{{error}}</p>
 <template v-if="result">
  <p class="text-xs text-slate-500">Diperiksa: {{new Date(result.validatedAt).toLocaleString('id-ID')}}</p>
  <div class="grid grid-cols-2 gap-2 sm:grid-cols-4">
   <div v-for="item in metrics" :key="item.key" class="min-w-0 rounded-lg bg-slate-50 p-3"><p class="text-xs text-slate-500">{{item.label}}</p><p class="font-bold break-words">{{rp(result.calculation[item.key])}}</p></div>
  </div>
  <div v-for="check in result.checks" :key="check.id" class="text-xs rounded-lg border p-2"><p class="font-semibold" :class="check.ok?'text-emerald-700':'text-red-700'">{{check.ok?'✓':'✕'}} {{check.label}} <span v-if="!check.ok">({{check.issues}} masalah)</span></p><p class="mt-1 text-slate-600">{{check.detail}}</p></div>
  <div v-if="result.differences.length" class="rounded-lg bg-amber-50 p-3 text-xs text-amber-900"><p class="font-bold">Cache berbeda dari Firebase. Tutup laporan diblokir.</p><p v-for="d in result.differences" :key="d.key">{{d.label}}: cache {{rp(d.local)}} / server {{rp(d.server)}}</p><button type="button" @click="refresh" :disabled="busy" class="mt-2 font-bold underline">Sinkronkan ulang</button></div>
  <p v-if="!result.ok" class="text-xs text-amber-800">Pemeriksaan bagi hasil belum lulus; penutupan laporan hanya memeriksa data keuangan.</p>
  <label v-if="ready&&!closed" class="flex items-start gap-2 text-sm"><input type="checkbox" v-model="attested" class="mt-1"><span>Saya sudah mencocokkan laporan marketplace, refund, top-up, iklan, dan seluruh bukti pengeluaran. Data periode ini lengkap.</span></label>
  <button v-if="!closed" type="button" :disabled="busy||!ready||!attested||!subscriptionActive" @click="close" class="rounded-lg bg-emerald-700 px-4 py-2 text-sm font-semibold text-white disabled:bg-slate-300">Simpan snapshot penutupan</button>
  <p v-if="closed" class="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800">Snapshot laporan tersimpan ({{closed.start}} s.d. {{closed.end}}). Jika data berubah, lakukan validasi dan penutupan ulang.</p>
 </template>
</section>
</template>
<script setup>
/* global defineProps */
import {ref,computed,watch} from 'vue';
import monthlyFinance from '../../server/monthly-finance.cjs';
import {loadAdsV4,loadPartnershipV3} from '../shared-read-v4.js';
import {reportDate} from '../reporting.js';
import {profitRequest,compareProfit} from '../profit-validation.js';
const props=defineProps({userId:String,subscriptionActive:Boolean,transactions:{type:Array,default:()=>[]},finance:{type:Array,default:()=>[]},categoryType:Function,refreshData:Function});
const now=reportDate(new Date()),yesterday=new Date(Date.parse(now+'T00:00:00Z')-86400000).toISOString().slice(0,10);
const start=ref(yesterday.slice(0,7)+'-01'),end=ref(yesterday),busy=ref(false),error=ref(''),result=ref(null),attested=ref(false),closed=ref(null);
const metrics=[{label:'Dana dilepas',key:'payoutAmount'},{label:'HPP',key:'soldHpp'},{label:'Operasional',key:'operatingCosts'},{label:'Laba bersih',key:'netProfit'}];
const rp=v=>v===null||v===undefined?'Belum lengkap':'Rp'+Math.round(v).toLocaleString('id-ID');
const ready=computed(()=>result.value?.financeOk===true&&!result.value.differences.length&&result.value.start===start.value&&result.value.end===end.value);
let generation=0;
function reset(){generation++;result.value=null;closed.value=null;attested.value=false;error.value='';busy.value=false;}
watch([start,end,()=>props.userId,()=>props.transactions,()=>props.finance],reset);
async function validate(){
 reset();const g=generation,uid=props.userId,a=start.value,b=end.value;busy.value=true;
 try{const r=await profitRequest(uid,'profit_validate',{start:a,end:b});if(g!==generation)return;const [ads,investment]=await Promise.all([loadAdsV4(uid),loadPartnershipV3(uid,true)]);if(g!==generation)return;const local=monthlyFinance.period(monthlyFinance.prepare(props.finance,ads,investment.records),props.transactions,a,b,props.categoryType);result.value={...r,differences:compareProfit(local,r.calculation)};}
 catch(e){if(g===generation)error.value=e.message;}finally{if(g===generation)busy.value=false;}
}
async function refresh(){try{await props.refreshData?.();await validate();}catch(e){error.value=e.message;}}
async function close(){
 if(!ready.value||!attested.value||busy.value)return;
 const g=generation,r=result.value;busy.value=true;error.value='';
 try{const value=await profitRequest(props.userId,'profit_close',{start:r.start,end:r.end,digest:r.digest,attested:true});if(g===generation)closed.value=value;}
 catch(e){if(g===generation){error.value=e.message;result.value=null;attested.value=false;}}finally{if(g===generation)busy.value=false;}
}
</script>
