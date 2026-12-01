<template>
<section class="mx-auto max-w-7xl space-y-5 p-4 sm:p-8">
  <header><h2 class="text-2xl font-bold text-slate-800">Pendataan Iklan {{brand}}</h2><p class="text-sm text-slate-500">Catat biaya iklan; pcs, omzet produk dan HPP otomatis dari pesanan yang dikonfirmasi dikirim.</p></header>
  <p v-if="error" role="alert" class="rounded-lg bg-red-50 p-3 text-red-800 whitespace-pre-line">{{error}}</p>
  <p v-if="message" role="status" class="rounded-lg bg-emerald-50 p-3 text-emerald-800">{{message}}</p>
  <div class="grid gap-3 rounded-xl border bg-white p-4 sm:grid-cols-3">
    <label>Toko<select v-model="channel" class="field" :disabled="busy"><option value="">Pilih {{brand}}</option><option v-for="c in channels" :key="c.id" :value="c.id">{{c.name}}</option></select></label>
    <label>Model<select v-model="model" class="field" :disabled="busy"><option value="">Pilih model</option><option v-for="m in models" :key="m">{{m}}</option></select></label>
    <label>Tanggal<input v-model="date" type="date" :max="today" class="field" :disabled="busy"></label>
  </div>
  <p v-if="busy" role="status">Memuat…</p>
  <p v-else-if="!channels.length">Tambahkan channel {{brand}} di Pengaturan.</p>
  <p v-else-if="!models.length">Tambahkan model produk di Pengaturan.</p>
  <p v-else-if="!channel||!model" class="rounded-xl border border-dashed border-slate-300 bg-white p-6 text-center text-sm text-slate-500">Pilih toko dan model terlebih dahulu untuk melihat catatan dan evaluasi iklan.</p>
  <template v-if="data">
    <div class="grid grid-cols-2 gap-3 lg:grid-cols-4">
      <article class="panel"><small>Total pcs kumulatif</small><strong>{{Number(data.cumulative||0).toLocaleString('id-ID')}} pcs</strong></article>
      <article class="panel"><small>Pcs tanggal ini</small><strong>{{day.qty}}</strong><small>{{count(day.orderCount)}} pesanan · {{day.pendingQty}} pcs belum cair · {{day.settledQty}} pcs cair</small></article>
      <article class="panel"><small>Omzet produk</small><strong>{{rp(day.omzet)}}</strong><small>HPP {{rp(day.hpp)}}</small></article>
      <article class="panel"><small>Biaya iklan / pcs</small><strong>{{day.logged&&day.qty?rp(day.spend/day.qty):'—'}}</strong><small>Biaya/pesanan: {{rp(day.cpo)}}</small><small>Omzet / iklan: {{day.logged&&day.spend&&day.omzet!==null?(day.omzet/day.spend).toFixed(2):'—'}}</small></article>
    </div>
    <p class="text-xs text-slate-500">Omzet setelah diskon produk, sebelum voucher pesanan dan biaya marketplace. Penjualan organik dan iklan digabung, bukan atribusi ROAS/ROI platform. Tanggal hari ini belum masuk evaluasi 7 hari penuh.</p>
    <p v-if="day.proxyQty||day.unresolved||day.missingPriceQty" class="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">Ada data tanggal, retur, harga atau rincian penghasilan yang belum lengkap. Jangan anggap omzet/laba kosong sebagai nol.</p>
    <div class="grid gap-4 lg:grid-cols-2">
      <form class="panel space-y-3" @submit.prevent="save">
        <h3 class="font-bold text-lg">Catatan iklan harian</h3>
        <label>Biaya iklan terpakai (Rp)<input v-model.number="form.spend" class="field" type="number" min="0" step="1" required placeholder="Contoh 25000"></label>
        <label>Kondisi iklan<select v-model="form.condition" class="field" required><option value="">Pilih kondisi</option><option v-for="c in data.conditions.filter(c=>platform==='shopee'||c!=='Tambahan tidak jalan')" :key="c">{{c}}</option></select></label>
        <details :open="!day.logged && form.settings.roas==null"><summary class="cursor-pointer font-semibold">Pengaturan (isi awal / jika berubah)</summary>
          <div class="grid gap-3 mt-3 sm:grid-cols-2">
            <label v-if="platform==='shopee'">Budget awal<input v-model.number="form.settings.base" class="field" type="number" min="1" required></label>
            <label>{{platform==='shopee'?'Batas harian':'Anggaran harian GMV Max'}}<input v-model.number="form.settings.cap" class="field" type="number" min="1" required></label>
            <label v-if="platform==='tiktok'">Mode GMV Max<select v-model="form.settings.mode" class="field"><option value="target">Target ROI</option><option value="max">Max Delivery</option></select></label>
            <label v-if="platform==='shopee'||form.settings.mode!=='max'">{{platform==='shopee'?'Target ROAS':'Target ROI'}}<input v-model.number="form.settings.roas" class="field" type="number" min="0.01" step="0.01"></label>
            <div class="rounded-lg bg-slate-50 p-3"><p class="font-semibold">Fase produk (otomatis)</p><p class="text-sm">{{data.analysis.phase}}</p><p class="text-xs text-slate-500 mt-1">Tidak perlu dipilih. Sistem mendeteksi fase dari riwayat dan jumlah penjualan.</p></div>
            <label>Batas biaya tes produk baru<input v-model.number="form.settings.maxTest" class="field" type="number" min="1" required></label>
            <label>Batas rugi aktual<input v-model.number="form.settings.lossLimit" class="field" type="number" min="1" required></label>
            <label>Target sisa / pcs<input v-model.number="form.settings.target" class="field" type="number" min="0" required></label>
          </div>
          <details class="mt-3"><summary>Lanjutan</summary><div class="grid gap-3 mt-2 sm:grid-cols-2">
            <label>Hari awal pengujian<input v-model.number="form.settings.launchDays" class="field" type="number" min="3" max="30" required></label>
            <label>Batas maksimal anggaran<input v-model.number="form.settings.manualCap" class="field" type="number" min="0"></label>
            <label>Perubahan anggaran (%)<input v-model.number="form.settings.step" class="field" type="number" min="1" max="20" required></label>
            <label>Pcs sebelum tercatat di OS<input v-model.number="form.settings.priorQty" class="field" type="number" min="0" required></label>
          </div></details>
        </details>
        <details><summary>Data tambahan (opsional)</summary><div class="grid gap-3 mt-2 sm:grid-cols-3"><label>Tayangan<input v-model.number="form.views" class="field" type="number" min="0"></label><label>Klik<input v-model.number="form.clicks" class="field" type="number" min="0"></label><label>Keranjang<input v-model.number="form.cart" class="field" type="number" min="0"></label></div></details>
        <button class="primary" :disabled="busy||!subscriptionActive">Simpan catatan</button>
        <p v-if="!subscriptionActive">Langganan aktif diperlukan untuk menyimpan.</p>
      </form>
      <div class="panel space-y-3">
        <h3 class="font-bold text-lg">Saran iklan</h3><p class="text-sm font-semibold text-slate-700">Fase otomatis: {{data.analysis.phase}}</p><p v-if="data.analysis.phaseReason" class="text-xs text-slate-500">{{data.analysis.phaseReason}}</p><strong class="text-indigo-700">{{data.analysis.action}}</strong><p>{{data.analysis.reason}}</p>
        <dl class="grid grid-cols-2 gap-3"><div v-if="platform==='shopee'"><dt>Budget awal</dt><dd>{{rp(data.analysis.base)}}</dd></div><div><dt>{{platform==='shopee'?'Batas harian':'Anggaran harian'}}</dt><dd>{{rp(data.analysis.cap)}}</dd></div><div><dt>{{platform==='shopee'?'Target ROAS':'Target ROI'}}</dt><dd>{{platform==='tiktok'&&form.settings.mode==='max'?'Max Delivery':data.analysis.roas??'Belum diisi'}}</dd></div></dl>
        <p class="text-xs text-slate-500">Saran tidak otomatis mengubah iklan marketplace. Periksa stok dan kelengkapan impor. Batas tes merupakan pengaturan usaha, bukan aturan wajib platform.</p>
        <h4 class="font-semibold">Perbandingan 7 hari</h4>
        <div v-for="(w,i) in [data.analysis.week,data.analysis.previous]" :key="i" class="rounded-lg bg-slate-50 p-3"><b>{{i===0?'7 hari terakhir':'7 hari sebelumnya'}}</b><p>{{w.days}}/7 hari tercatat · {{count(w.orders)}} pesanan · {{w.qty}} pcs · iklan {{rp(w.spend)}}</p><p>Omzet {{rp(w.omzet)}} · biaya/pesanan {{rp(w.cpo)}} · biaya/pcs {{rp(w.cpa)}}</p><p>{{w.complete?'Data catatan lengkap':'Data belum lengkap'}}</p></div>
      </div>
    </div>
    <div class="panel space-y-3">
      <h3 class="font-bold text-lg">Laba aktual per model</h3>
      <p class="text-sm text-slate-500">Periode berdasarkan tanggal pesanan, bukan tanggal dana cair. Hanya periode 7 hari dengan catatan iklan dan rincian penghasilan lengkap yang dibandingkan; belum termasuk operasional umum. Pesanan yang belum tercatat di OS tidak ikut.</p>
      <div class="grid gap-3 sm:grid-cols-2"><article v-for="(w,i) in [data.analysis.actual,data.analysis.actualPrevious]" :key="i" class="rounded-lg border p-3"><small>{{i===0?'Periode aktual terbaru':'Periode aktual sebelumnya'}}</small><template v-if="w"><p>7 hari berakhir {{w.end}}</p><strong :class="w.profit<0?'text-red-700':'text-emerald-700'">{{rp(w.profit)}}</strong><p>{{w.qty}} pcs · {{rp(w.per)}} / pcs</p></template><p v-else>Belum lengkap</p></article></div>
      <details><summary class="cursor-pointer font-semibold">Impor rincian penghasilan {{brand}}</summary>
        <p class="text-sm mt-2">File asli atau format standar (ID Pesanan, Tanggal Pesanan, Tanggal Pencairan, Penghasilan Bersih, Potongan Iklan/Topup sebagai nilai negatif). Untuk format standar, isi total sesuai Summary marketplace. Impor ini tidak mengubah saldo kas atau stok. Pesanan campuran tanpa rincian SKU yang cocok ditandai belum lengkap.</p>
        <label class="block mt-2">Total resmi pencairan file (Rp; wajib jika tanpa Summary)<input v-model.number="expectedTotal" class="field" type="number" step="1"></label>
        <input type="file" accept=".xlsx,.xls,.csv" @change="readIncome" :disabled="busy||!subscriptionActive" class="mt-3 w-full">
        <p v-if="preview" class="mt-2">{{preview.orders.length}} rincian · {{rp(preview.total)}}. <button type="button" class="primary" @click="importIncome" :disabled="busy||!subscriptionActive">Simpan rincian</button></p>
        <p class="text-sm mt-2">{{data.reportCount}} rincian tersimpan · {{data.unmatched}} ID belum cocok · {{data.mixed}} pesanan campuran belum cocok untuk model ini.</p>
      </details>
    </div>
    <div class="panel">
      <h3 class="font-bold">Riwayat 30 hari</h3>
      <p class="mt-1 mb-3 text-xs text-slate-500">Biaya per pesanan dihitung dari seluruh pesanan model yang tercatat, termasuk organik. Tanda — berarti data belum diisi atau pembagi nol. Geser tabel ke samping untuk melihat semua kolom.</p>
      <div class="overflow-x-auto"><table class="w-full text-sm"><thead><tr>
        <th>Tanggal</th><th>Pesanan</th><th>Pcs</th><th>Omzet</th><th>Iklan</th><th>Iklan/pesanan</th><th>Iklan/pcs</th><th>Tayangan</th><th>Klik</th><th>Keranjang</th><th>Laba aktual</th>
      </tr></thead><tbody><tr v-for="r in [...data.rows].reverse()" :key="r.date">
        <td><button class="text-indigo-700 underline" @click="date=r.date">{{r.date}}</button></td>
        <td>{{count(r.orderCount)}}</td><td>{{count(r.qty)}}</td><td>{{rp(r.omzet)}}</td><td>{{r.logged?rp(r.spend):'Belum diisi'}}</td>
        <td>{{rp(r.cpo)}}</td><td>{{r.logged&&r.qty?rp(r.spend/r.qty):'—'}}</td>
        <td>{{count(r.views)}}</td><td>{{count(r.clicks)}}</td><td>{{count(r.cart)}}</td><td>{{r.logged&&r.final?rp(r.profit):'Belum lengkap'}}</td>
      </tr></tbody></table></div>
    </div>
  </template>
</section>
</template>
<script setup>
/* global defineProps */
import {ref,computed,watch,onMounted} from 'vue';
import {auth} from '../firebase.js';
import * as XLSX from 'xlsx';
const props=defineProps({userId:{type:String,default:''},subscriptionActive:{type:Boolean,default:false},platform:{type:String,default:'shopee'}});
const brand=computed(()=>props.platform==='tiktok'?'TikTok':'Shopee');
const p=Object.fromEntries(new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Jakarta',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date()).map(x=>[x.type,x.value]));
const today=p.year+'-'+p.month+'-'+p.day;
const channels=ref([]),models=ref([]),channel=ref(''),model=ref(''),date=ref(today),busy=ref(false),error=ref(''),message=ref(''),data=ref(null),preview=ref(null),expectedTotal=ref('');
const form=ref({settings:{},spend:'',condition:''});
const day=computed(()=>data.value?.rows.find(r=>r.date===date.value)||{});
const rp=v=>v===null||v===undefined?'—':'Rp'+Math.round(v).toLocaleString('id-ID');
const count=v=>v===null||v===undefined?'—':Number(v).toLocaleString('id-ID');
let generation=0;
async function api(action,extra={}){
 const user=auth.currentUser;if(!user||user.uid!==props.userId)throw Error('Silakan masuk kembali.');
 const token=await user.getIdToken();
 const response=await fetch('/api/confirm-marketplace-dispatch',{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify({action:'shopee_ads',platform:props.platform,adsAction:action,channelId:channel.value,model:model.value,date:date.value,...extra})});
 const result=await response.json();if(!response.ok)throw Error(result.message||'Permintaan gagal.');return result;
}
async function load(){
 const g=++generation;data.value=null;preview.value=null;error.value='';if(!channel.value||!model.value||!date.value||date.value>today){busy.value=false;return;}
 busy.value=true;try{const r=await api('load');if(g!==generation)return;data.value=r;const d=r.rows.find(x=>x.date===date.value);form.value={settings:{mode:'target',launchDays:7,...r.current,stage:'auto',margin:null},spend:d?.logged?d.spend:'',condition:d?.logged?d.condition:'',views:d?.views??'',clicks:d?.clicks??'',cart:d?.cart??''};}catch(e){if(g===generation)error.value=e.message;}finally{if(g===generation)busy.value=false;}
}
watch([channel,model,date],load);
onMounted(async()=>{busy.value=true;try{const r=await api('channels');channels.value=r.channels;models.value=r.models;channel.value='';model.value='';}catch(e){error.value=e.message;}finally{busy.value=false;}});
async function save(){if(busy.value||!props.subscriptionActive)return;busy.value=true;error.value='';message.value='';try{await api('save',form.value);await load();if(!error.value)message.value='Catatan tersimpan.';}catch(e){error.value=e.message;}finally{busy.value=false;}}
const norm=v=>String(v??'').toLowerCase().replace(/[^a-z0-9]/g,'');
const num=v=>typeof v==='number'?v:/^-?\d+$/.test(String(v).trim())?Number(v):NaN;
async function readIncome(event){
 preview.value=null;error.value='';message.value='';const file=event.target.files?.[0];if(!file)return;
 try{
  const b=XLSX.read(await file.arrayBuffer(),{type:'array'});const matrix=n=>XLSX.utils.sheet_to_json(b.Sheets[n],{header:1,defval:'',raw:true});
  const summary=b.SheetNames.find(n=>norm(n)==='summary'||norm(n)==='ringkasan');
  const labels=props.platform==='tiktok'?['jumlahpenyelesaianpembayaran','totalsettlementamount']:['totalyangdilepas','totaldanadilepaskan','totaldanadilepas','totaldilepas'];
  const sr=summary?matrix(summary).find(row=>row.some(v=>labels.includes(norm(v)))):null;
  const total=sr?[...sr].reverse().map(num).find(Number.isFinite):num(expectedTotal.value);
  if(!Number.isSafeInteger(total))throw Error('Isi total pencairan resmi dari Summary.');
  const aliases={id:['nopesanan','idpesanan','idpesananpenyesuaian','orderid'],date:['waktupesanandibuat','tanggalpesanan','waktupemesanan','ordertime'],release:['tanggaldanadilepaskan','tanggalpencairan','waktupembayaranpesanan','settlementtime'],net:['totalpenghasilan','penghasilanbersih','jumlahpenyelesaianpembayaran','settlementamount'],kind:['lihatberdasarkan','jenistransaksi'],topup:['biayaisisaldootomatisdaripenghasilan','potonganiklantopup','biayaiklangmvmax'],product:['idproduk','productid'],sku:['idsku','skuid'],related:['idpesananterkait']};
  const getCols=row=>Object.fromEntries(Object.entries(aliases).map(([k,a])=>[k,row.map(norm).findIndex(x=>a.includes(x))]));
  let selected=null;
  for(const n of b.SheetNames){const rows=matrix(n),ix=rows.slice(0,25).findIndex(row=>{const c=getCols(row);return ['id','date','release','net'].every(k=>c[k]>=0)});if(ix>=0){selected={rows,ix,c:getCols(rows[ix])};break;}}
  if(!selected)throw Error('Kolom ID Pesanan, Tanggal Pesanan, Tanggal Pencairan, dan Penghasilan Bersih wajib tersedia.');
  const {rows,ix,c}=selected,groups=new Map();
  for(const r of rows.slice(ix+1)){
    const raw=r[c.id];if(raw===''||raw==null)continue;if(typeof raw==='number'&&!Number.isSafeInteger(raw))throw Error('ID panjang harus disimpan sebagai teks di spreadsheet.');
    const kind=c.kind<0?'':norm(r[c.kind]);if(props.platform==='shopee'&&kind&&!['order','sku'].includes(kind))continue;
    const related=c.related>=0?String(r[c.related]||'').trim():'';const id=props.platform==='tiktok'&&related&&!['/','-'].includes(related)?related:String(raw).trim();
    const net=num(r[c.net]);if(!Number.isSafeInteger(net))throw Error('Penghasilan tidak valid: '+id);
    const topup=c.topup<0||r[c.topup]===''?0:num(r[c.topup]);if(!Number.isSafeInteger(topup)||topup>0)throw Error('Potongan iklan/topup harus angka negatif atau nol.');
    const orderDate=r[c.date],releaseDate=r[c.release],key=id.toUpperCase()+'|'+String(releaseDate);
    if(!groups.has(key))groups.set(key,{orderId:id,orderDate,releaseDate,orders:[],parts:[]});
    const g=groups.get(key);if(String(g.orderDate)!==String(orderDate))throw Error('Tanggal pesanan berbeda untuk ID '+id);
    if(props.platform==='shopee'&&kind==='sku')g.parts.push({productId:c.product<0?'':String(r[c.product]||''),skuId:c.sku<0?'':String(r[c.sku]||''),net,topup});
    else g.orders.push({net,topup});
  }
  const orders=[...groups.values()].map(g=>{
    if(props.platform==='shopee'&&g.orders.length>1)throw Error('Baris Order ganda: '+g.orderId);
    const basis=g.orders.length?g.orders:g.parts,net=basis.reduce((s,r)=>s+r.net,0),topup=basis.reduce((s,r)=>s+r.topup,0);
    if(g.parts.length&&(g.parts.reduce((s,r)=>s+r.net,0)!==net||g.parts.reduce((s,r)=>s+r.topup,0)!==topup))throw Error('Rincian SKU tidak cocok: '+g.orderId);
    return {orderId:g.orderId,orderDate:g.orderDate,releaseDate:g.releaseDate,net,topup,parts:g.parts};
  });
  if(!orders.length||orders.reduce((s,r)=>s+r.net,0)!==total)throw Error('Total rincian tidak sama dengan total pencairan resmi. Periksa file dan potongan duplikat.');
  preview.value={orders,total};
 }catch(e){error.value=e.message;}
}
async function importIncome(){if(!preview.value||busy.value||!props.subscriptionActive)return;busy.value=true;error.value='';message.value='';try{const r=await api('import',preview.value);await load();if(!error.value)message.value=r.count+' rincian penghasilan tersimpan. Total '+rp(r.total);}catch(e){error.value=e.message;}finally{busy.value=false;}}
</script>
<style scoped>
.panel{background:#fff;border:1px solid #e2e8f0;border-radius:12px;padding:16px;min-width:0;color:#334155}.panel strong{display:block;font-size:1.2rem;overflow-wrap:anywhere}.panel small{display:block;color:#64748b}.field{display:block;width:100%;min-width:0;border:1px solid #cbd5e1;background:white;color:#1e293b;border-radius:8px;padding:9px;margin-top:4px}.primary{background:#4f46e5;color:white;padding:9px 15px;border-radius:8px;font-weight:600}.primary:disabled{opacity:.5}th,td{text-align:left;padding:8px;border-bottom:1px solid #e2e8f0;white-space:nowrap}dt{font-size:.8rem;color:#64748b}dd{font-weight:600}
</style>
