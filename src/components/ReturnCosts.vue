<template>
<section v-if="orders.length" class="mb-5 rounded-xl border border-amber-100 bg-amber-50 p-4 text-sm text-slate-800">
 <h3 class="font-bold">Kerugian retur · {{orders.length}} pesanan dalam filter</h3>
 <div class="my-3 grid gap-3 sm:grid-cols-3">
  <div>Kemasan pengganti<p class="text-lg font-bold">{{rp(total)}}</p></div>
  <div>Potongan marketplace<p class="text-lg font-bold">{{complete?rp(fees):'—'}}</p></div>
  <div>Total teridentifikasi<p class="text-lg font-bold">{{complete?rp(total+fees):'—'}}</p></div>
 </div>
 <p v-if="unknown" class="mb-2">{{unknown}} catatan tanpa rincian kemasan. Nilainya belum termasuk.</p>
 <p class="text-xs">Kemasan dihitung sekali per retur. Potongan negatif mengikuti nomor pesanan, termasuk yang cair di tanggal berbeda. Jangan jumlahkan potongan pesanan yang sama antarfilter. Tidak ada pengeluaran kas baru.</p>
 <button type="button" class="my-2 font-semibold text-indigo-700" :disabled="busy" @click="load">{{busy?'Membaca potongan…':complete?'Perbarui potongan':'Lihat total termasuk potongan marketplace'}}</button>
 <p v-if="error">{{error}}</p>
 <details><summary class="cursor-pointer font-bold">Rincian per pesanan</summary>
  <div v-for="o in orders" :key="o.id" class="mt-2 rounded-lg bg-white p-3">
   <div class="flex flex-wrap justify-between gap-2"><b>{{o.name}}</b><b>{{rp(o.total+(values?.get(o.id)||0))}}</b></div>
   <div v-for="r in o.returns" :key="r.returnDocId">
    <p v-if="!r.packaging">Kemasan belum tercatat</p>
    <p v-for="l in r.packaging?.lines" :key="l.id">{{l.name}} · {{l.qty}} × {{rp(l.price)}} = {{rp(l.qty*l.price)}}</p>
   </div>
   <p v-if="complete">Potongan tercatat · {{rp(values.get(o.id))}}</p>
  </div>
 </details>
</section>
</template>
<script setup>
/* global defineProps */
import {computed,ref,watch,onMounted} from 'vue';
import {supplyApi,rupiah as rp} from '../supplyApi.js';
const props=defineProps({uid:String,rows:Array});
const unique=computed(()=>[...new Map(props.rows.map(r=>[r.returnDocId,r])).values()]);
const unknown=computed(()=>unique.value.filter(r=>!r.packaging).length);
const orders=computed(()=>{
 const map=new Map();
 for(const r of unique.value){
  const id=r.originalTransactionId||r.returnDocId;
  if(!map.has(id))map.set(id,{id,name:r.marketplaceOrderId||id,total:0,returns:[]});
  const o=map.get(id);o.total+=r.packaging?.total||0;o.returns.push(r);
 }
 return [...map.values()];
});
const values=ref(null),busy=ref(false),error=ref('');
const total=computed(()=>orders.value.reduce((n,o)=>n+o.total,0));
const complete=computed(()=>values.value&&orders.value.every(o=>values.value.has(o.id)));
const fees=computed(()=>orders.value.reduce((n,o)=>n+values.value.get(o.id),0));
let version=0;
watch(orders,()=>{version++;values.value=null;error.value='';busy.value=false;});
onMounted(()=>{if(orders.value.length&&orders.value.length<=30)load();});
async function load(){
 const v=++version,ids=orders.value.map(o=>o.id),results=new Map();
 busy.value=true;error.value='';values.value=null;
 try{
  for(let i=0;i<ids.length;i+=100){
   const data=await supplyApi(props.uid,'adjustments',{ids:ids.slice(i,i+100)});
   if(version!==v)return;
   data.rows.forEach(r=>results.set(r.id,r.value));
  }
  if(results.size!==ids.length)throw Error('Sebagian transaksi asal tidak tersedia. Total belum lengkap.');
  values.value=results;
 }catch(e){if(version===v)error.value=e.message;}finally{if(version===v)busy.value=false;}
}
</script>
