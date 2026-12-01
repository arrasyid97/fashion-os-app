<template>
<section class="mx-auto max-w-7xl space-y-5 p-4 sm:p-8">
  <header><h2 class="text-2xl font-bold text-slate-800">Pendataan Iklan Shopee</h2><p class="text-sm text-slate-500">Catat iklan. Penjualan dan HPP diambil dari transaksi Fashion OS.</p></header>
  <p v-if="error" role="alert" class="rounded-lg bg-red-50 p-3 text-red-800 whitespace-pre-line">{{ error }}</p>
  <p v-if="message" role="status" class="rounded-lg bg-emerald-50 p-3 text-emerald-800">{{ message }}</p>
  <div class="grid gap-3 rounded-xl border bg-white p-4 sm:grid-cols-3">
    <label>Toko<select v-model="channel" class="field" :disabled="busy"><option value="">Pilih Shopee</option><option v-for="c in channels" :key="c.id" :value="c.id">{{c.name}}</option></select></label>
    <label>Model<select v-model="model" class="field" :disabled="busy"><option value="">Pilih model</option><option v-for="m in models" :key="m">{{m}}</option></select></label>
    <label>Tanggal evaluasi<input v-model="date" type="date" :max="yesterday" class="field" :disabled="busy"></label>
  </div>
  <p v-if="!channels.length && !busy">Tambahkan channel Shopee di Pengaturan.</p>
  <p v-else-if="!models.length && !busy">Tambahkan model produk di Pengaturan.</p>
  <p v-if="busy" role="status">Memuat data…</p>
  <template v-if="data">
    <div class="grid grid-cols-2 gap-3 lg:grid-cols-4">
      <article class="panel"><small>Pcs tercatat kumulatif</small><strong>{{ data.cumulative }} / 10.000</strong><progress class="w-full" :value="Math.min(data.cumulative,10000)" max="10000"></progress></article>
      <article class="panel"><small>Pcs tanggal ini</small><strong>{{ day.qty }}</strong><small>{{day.pendingQty}} belum cair · {{day.settledQty}} cair</small></article>
      <article class="panel"><small>HPP tanggal ini</small><strong>{{rp(day.hpp)}}</strong></article>
      <article class="panel"><small>{{day.final?'Sisa aktual setelah iklan':'Perkiraan sisa setelah iklan'}}</small><strong>{{rp(day.profit)}}</strong><small>Belum dikurangi operasional umum</small></article>
    </div>
    <div v-if="day.proxyQty || day.unresolved" class="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">Ada pesanan dengan tanggal pengiriman sebagai perkiraan, retur, data ganda, atau penghasilan campuran yang belum dapat dipisah. Saran kenaikan ditahan.</div>
    <div class="grid gap-4 lg:grid-cols-2">
      <form class="panel space-y-4" @submit.prevent="save">
        <h3 class="font-bold text-lg">Catatan iklan harian</h3>
        <label>Biaya iklan terpakai (Rp)<input v-model.number="form.spend" class="field" type="number" min="0" step="1" required placeholder="Contoh 76000"></label>
        <label>Kondisi iklan<select v-model="form.condition" class="field" required><option value="">Pilih kondisi</option><option v-for="c in data.conditions" :key="c">{{c}}</option></select></label>
        <details :open="!configured"><summary class="cursor-pointer font-semibold">Pengaturan iklan (isi pertama kali / jika berubah)</summary>
          <div class="grid gap-3 mt-3 sm:grid-cols-2">
            <label>Budget awal<input v-model.number="form.settings.base" class="field" type="number" min="1" step="1" required></label>
            <label>Batas harian<input v-model.number="form.settings.cap" class="field" type="number" min="1" step="1" required></label>
            <label>Target ROAS<input v-model.number="form.settings.roas" class="field" type="number" min="0.01" step="0.01"></label>
            <label>Sisa sebelum iklan / pcs<input v-model.number="form.settings.margin" class="field" type="number" step="1" placeholder="Perkiraan margin"></label>
            <p class="text-xs sm:col-span-2">Saran dari {{data.marginQty}} pcs cair yang cocok: {{rp(data.marginSuggestion)}} <button v-if="data.marginSuggestion!==null" type="button" class="text-indigo-700 underline" @click="form.settings.margin=data.marginSuggestion">Pakai angka ini</button>. Simpan margin sesuai kondisi harga dan voucher.</p>
            <label>Target sisa / pcs<input v-model.number="form.settings.target" class="field" type="number" min="0" step="1" required></label>
            <label>Batas rugi pengujian<input v-model.number="form.settings.lossLimit" class="field" type="number" min="1" step="1" required></label>
            <label>Batas maksimal manual (opsional)<input v-model.number="form.settings.manualCap" class="field" type="number" min="0" step="1"></label>
          </div>
          <details class="mt-3"><summary>Pengaturan lanjutan</summary><div class="grid gap-3 sm:grid-cols-2">
            <label>Perubahan budget (%)<input v-model.number="form.settings.step" class="field" type="number" min="1" max="20" required></label>
            <label>Biaya minimal tes<input v-model.number="form.settings.minTest" class="field" type="number" min="0" required></label>
            <label>Biaya maksimal tes<input v-model.number="form.settings.maxTest" class="field" type="number" min="1" required></label>
            <label>Pcs sebelum tercatat di OS<input v-model.number="form.settings.priorQty" class="field" type="number" min="0" required></label>
          </div></details>
        </details>
        <details><summary class="cursor-pointer font-semibold">Data tambahan (opsional)</summary><div class="grid gap-3 mt-3 sm:grid-cols-2">
          <label>Omzet gabungan<input v-model.number="form.omzet" class="field" type="number" min="0"></label>
          <label>Tayangan<input v-model.number="form.views" class="field" type="number" min="0"></label>
          <label>Klik<input v-model.number="form.clicks" class="field" type="number" min="0"></label>
          <label>Tambah keranjang<input v-model.number="form.cart" class="field" type="number" min="0"></label>
        </div></details>
        <button class="primary" :disabled="busy || !subscriptionActive">Simpan catatan</button>
        <p v-if="!subscriptionActive">Langganan aktif diperlukan untuk menyimpan.</p>
      </form>
      <div class="panel space-y-3">
        <h3 class="font-bold text-lg">Saran iklan</h3>
        <strong class="text-indigo-700">{{data.analysis.action}}</strong><p>{{data.analysis.reason}}</p>
        <dl class="grid grid-cols-2 gap-3"><div><dt>Budget awal</dt><dd>{{rp(data.analysis.base)}}</dd></div><div><dt>Batas harian</dt><dd>{{rp(data.analysis.cap)}}</dd></div><div><dt>Target ROAS</dt><dd>{{data.analysis.roas ?? 'Belum diisi'}}</dd></div><div><dt>Sisa / pcs (7 hari)</dt><dd>{{data.analysis.week.complete ? rp(data.analysis.week.per) : 'Belum lengkap'}}</dd></div></dl>
        <p class="text-xs text-slate-500">Saran tidak mengubah pengaturan di Shopee. Ubah manual setelah memeriksa stok dan penjualan. Angka perkiraan bukan laba final.</p>
        <h4 class="font-semibold">Evaluasi 7 / 14 hari</h4>
        <div v-for="(w,i) in [data.analysis.week,data.analysis.previous]" :key="i" class="rounded-lg bg-slate-50 p-3"><b>{{i===0?'7 hari terakhir':'7 hari sebelumnya'}}</b><p>{{w.days}}/7 hari tercatat · {{w.qty}} pcs · iklan {{rp(w.spend)}}</p><p>Sisa: {{w.complete?rp(w.profit):'Belum lengkap'}} · {{w.final}} hari dengan penghasilan final</p></div>
      </div>
    </div>
    <details class="panel"><summary class="cursor-pointer font-bold">Impor rincian penghasilan Shopee (berkala)</summary><p class="text-sm mt-2">Gunakan file asli dengan tab Summary dan Penghasilan. Baris Order dipakai sekali untuk pencocokan total. Tidak menambah kas, tidak mengubah status konfirmasi, dan tidak mengurangi stok. Pesanan campuran ditandai untuk pemeriksaan.</p><input type="file" accept=".xlsx,.xls" @change="readIncome" :disabled="busy || !subscriptionActive" class="mt-3 w-full"><p v-if="preview" class="mt-2">{{preview.orders.length}} rincian · {{rp(preview.total)}}. <button type="button" class="primary" @click="importIncome" :disabled="busy || !subscriptionActive">Simpan rincian</button></p><p class="text-sm mt-2">{{data.reportCount}} rincian tersimpan · {{data.unmatched}} ID belum cocok · {{data.mixed}} pesanan campuran untuk model ini.</p></details>
    <div class="panel"><h3 class="font-bold">Riwayat 30 hari</h3><div class="overflow-x-auto"><table class="w-full text-sm"><thead><tr><th>Tanggal</th><th>Pcs</th><th>Iklan</th><th>Sisa</th><th>Jenis data</th></tr></thead><tbody><tr v-for="r in [...data.rows].reverse()" :key="r.date"><td><button class="text-indigo-700 underline" @click="date=r.date">{{r.date}}</button></td><td>{{r.qty}}</td><td>{{r.logged?rp(r.spend):'Belum diisi'}}</td><td>{{rp(r.profit)}}</td><td>{{r.final?'Aktual':r.unresolved?'Periksa':'Perkiraan'}}</td></tr></tbody></table></div></div>
  </template>
</section>
</template>
<script setup>
/* global defineProps */
import { ref, computed, watch, onMounted } from 'vue';
import { auth } from '../firebase.js';
import * as XLSX from 'xlsx';
const props=defineProps({userId:{type:String,default:''},subscriptionActive:{type:Boolean,default:false}});
const today=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Jakarta',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date());
const p=Object.fromEntries(today.map(x=>[x.type,x.value]));
const yesterday=new Date(Date.parse(p.year+'-'+p.month+'-'+p.day+'T00:00:00Z')-86400000).toISOString().slice(0,10);
const channels=ref([]),models=ref([]),channel=ref(''),model=ref(''),date=ref(yesterday),busy=ref(false),error=ref(''),message=ref(''),data=ref(null),preview=ref(null);
const form=ref({settings:{},spend:'',condition:''});
const day=computed(()=>data.value?.rows.find(r=>r.date===date.value)||{});
const configured=computed(()=>data.value?.current.roas!==null&&data.value?.current.margin!==null);
const rp=v=>v===null||v===undefined?'—':'Rp'+Math.round(v).toLocaleString('id-ID');
let generation=0;
async function api(action,extra={}){
 const user=auth.currentUser;if(!user||user.uid!==props.userId)throw Error('Silakan masuk kembali.');
 const token=await user.getIdToken();
 const response=await fetch('/api/confirm-marketplace-dispatch',{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify({action:'shopee_ads',adsAction:action,channelId:channel.value,model:model.value,date:date.value,...extra})});
 const result=await response.json();if(!response.ok)throw Error(result.message||'Permintaan gagal.');return result;
}
async function load(){
 const g=++generation;data.value=null;preview.value=null;error.value='';if(!channel.value||!model.value||!date.value||date.value>yesterday){busy.value=false;return;}
 busy.value=true;try{const r=await api('load');if(g!==generation)return;data.value=r;const d=r.rows.find(x=>x.date===date.value);form.value={settings:{...r.current},spend:d?.logged?d.spend:'',condition:d?.logged?d.condition:'',omzet:d?.omzet??'',views:d?.views??'',clicks:d?.clicks??'',cart:d?.cart??''};}catch(e){if(g===generation)error.value=e.message;}finally{if(g===generation)busy.value=false;}
}
watch([channel,model,date],load);
onMounted(async()=>{busy.value=true;try{const r=await api('channels');channels.value=r.channels;models.value=r.models;channel.value=r.channels[0]?.id||'';model.value=r.models[0]||'';}catch(e){error.value=e.message;}finally{busy.value=false;}});
async function save(){if(busy.value||!props.subscriptionActive)return;busy.value=true;error.value='';message.value='';try{await api('save',form.value);await load();if(!error.value)message.value='Catatan tersimpan.';}catch(e){error.value=e.message;}finally{busy.value=false;}}
const norm=v=>String(v??'').toLowerCase().replace(/[^a-z0-9]/g,'');
const num=v=>typeof v==='number'?v:/^-?\d+$/.test(String(v).trim())?Number(v):NaN;
async function readIncome(event){preview.value=null;error.value='';message.value='';const file=event.target.files?.[0];if(!file)return;
try{
 const b=XLSX.read(await file.arrayBuffer(),{type:'array'}),sn=b.SheetNames.find(n=>norm(n)==='summary'),pn=b.SheetNames.find(n=>norm(n)==='penghasilan');if(!sn||!pn)throw Error('Tab Summary dan Penghasilan wajib ada.');
 const matrix=n=>XLSX.utils.sheet_to_json(b.Sheets[n],{header:1,defval:'',raw:true});
 const s=matrix(sn).find(row=>row.some(v=>['totalyangdilepas','totaldanadilepaskan','totaldanadilepas','totaldilepas'].includes(norm(v))));if(!s)throw Error('Total dana dilepas tidak ditemukan di Summary.');
 const total=[...s].reverse().map(num).find(Number.isFinite);if(!Number.isSafeInteger(total))throw Error('Total Summary tidak valid.');
 const rows=matrix(pn),idx=rows.findIndex(r=>r.some(v=>norm(v)==='nopesanan')&&r.some(v=>norm(v)==='totalpenghasilan')&&r.some(v=>norm(v)==='lihatberdasarkan'));if(idx<0)throw Error('Judul kolom Penghasilan tidak sesuai.');
 const h=rows[idx].map(norm),col=k=>h.indexOf(k),ix=['nopesanan','lihatberdasarkan','totalpenghasilan','waktupesanandibuat','tanggaldanadilepaskan'].map(col);if(ix.some(i=>i<0))throw Error('Kolom wajib belum lengkap.');
 const top=col('biayaisisaldootomatisdaripenghasilan'),orders=[];let skuSum=0,skuCount=0;
 for(const r of rows.slice(idx+1)){const kind=norm(r[ix[1]]);if(!['order','sku'].includes(kind))continue;const net=num(r[ix[2]]);if(!Number.isSafeInteger(net))throw Error('Nilai penghasilan tidak valid.');if(kind==='sku'){skuSum+=net;skuCount++;continue;}const topup=top<0||r[top]===''?0:num(r[top]);orders.push({orderId:String(r[ix[0]]).trim(),orderDate:r[ix[3]],releaseDate:r[ix[4]],net,topup});}
 if(!orders.length||orders.reduce((n,r)=>n+r.net,0)!==total)throw Error('Total baris Order tidak cocok dengan Summary. Periksa file asli.');
 if(skuCount&&skuSum!==total)throw Error('Total SKU tidak cocok dengan Summary. Periksa file asli.');
 preview.value={total,orders};
}catch(e){error.value=e.message;}}
async function importIncome(){if(!preview.value||busy.value||!props.subscriptionActive)return;busy.value=true;error.value='';message.value='';try{const r=await api('import',preview.value);await load();if(!error.value)message.value=r.count+' rincian penghasilan tersimpan. Total '+rp(r.total);}catch(e){error.value=e.message;}finally{busy.value=false;}}
</script>
<style scoped>
.panel{background:#fff;border:1px solid #e2e8f0;border-radius:12px;padding:16px;min-width:0;color:#334155}.panel strong{display:block;font-size:1.2rem;overflow-wrap:anywhere}.panel small{display:block;color:#64748b}.field{display:block;width:100%;min-width:0;border:1px solid #cbd5e1;background:white;color:#1e293b;border-radius:8px;padding:9px;margin-top:4px}.primary{background:#4f46e5;color:white;padding:9px 15px;border-radius:8px;font-weight:600}.primary:disabled{opacity:.5}th,td{text-align:left;padding:8px;border-bottom:1px solid #e2e8f0;white-space:nowrap}dt{font-size:.8rem;color:#64748b}dd{font-weight:600}
</style>
