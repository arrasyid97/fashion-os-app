<template>
  <div class="register-workspace">
    <header class="register-header">
      <div><p class="kicker">FASHION OS / INVENTARIS</p><h3 class="text-xl font-bold">Tambah Produk Baru</h3><p class="text-sm text-slate-500">Daftarkan banyak varian sekaligus. Stok awal 0, SKU internal dibuat otomatis.</p></div>
      <button type="button" class="secondary" :disabled="busy" @click="close">Tutup</button>
    </header>
    <div class="register-body">
      <div class="summary-grid">
        <div><small>Total varian master</small><strong>{{ rows.length }}</strong></div>
        <div><small>Sudah di inventaris</small><strong class="text-emerald-700">{{ existingCount }}</strong></div>
        <div><small>Belum terdaftar</small><strong>{{ rows.length-existingCount }}</strong></div>
        <div><small>Siap ditambahkan</small><strong class="text-indigo-700">{{ selectedRows.length }}</strong></div>
      </div>
      <p v-if="error" role="alert" class="rounded-lg bg-red-50 text-red-700 p-3 text-sm">{{ error }}</p>
      <p v-if="notice" role="status" class="rounded-lg bg-emerald-50 text-emerald-800 p-3 text-sm">{{ notice }}</p>
      <div v-if="pending" class="rounded-lg bg-amber-50 text-amber-900 p-3 text-sm">Permintaan sebelumnya belum terkonfirmasi. Coba ulang dengan ID operasi yang sama agar tidak ada produk ganda. <button type="button" class="secondary mt-2" :disabled="busy" @click="submit(true)">Coba lagi</button></div>
      <section class="panel">
        <div class="flex flex-wrap justify-between items-center gap-2"><div><p class="kicker">LANGKAH 01</p><h4 class="font-bold">Pilih varian dari master produk</h4></div><button type="button" class="secondary" :disabled="busy||!!pending" @click="load">Muat ulang inventaris</button></div>
        <div class="filter-grid mt-3">
          <label>Model<select v-model="family" :disabled="busy||!!pending"><option value="">Semua model</option><option v-for="v in families" :key="v">{{v}}</option></select></label>
          <label>Warna<select v-model="color" :disabled="busy||!!pending"><option value="">Semua warna</option><option v-for="v in colors" :key="v">{{v}}</option></select></label>
          <label>Ukuran<select v-model="size" :disabled="busy||!!pending"><option value="">Semua ukuran</option><option v-for="v in sizes" :key="v">{{v}}</option></select></label>
          <label>Pencarian<input v-model="search" type="search" placeholder="Salfa hitam M" :disabled="busy||!!pending"></label>
        </div>
        <div class="flex flex-wrap justify-between items-center gap-2 mt-3">
          <div class="flex gap-2 flex-wrap"><button v-for="s in statuses" :key="s.id" type="button" class="secondary" :class="status===s.id?'chosen':''" @click="status=s.id">{{s.label}}</button></div>
          <div class="flex gap-3 text-xs"><button type="button" class="text-indigo-700 font-semibold" :disabled="busy||!!pending||!ready" @click="selectVisible">Pilih semua yang belum ada</button><button type="button" class="text-slate-600" :disabled="busy||!!pending" @click="clearSelection">Kosongkan</button></div>
        </div>
        <p v-if="!ready" class="text-sm text-slate-500 py-4">{{ busy?'Memeriksa data terbaru dari server…':'Daftar belum terverifikasi. Muat ulang inventaris.' }}</p>
        <div v-else class="table-wrap mt-3">
          <table><thead><tr><th>Pilih</th><th>Model / varian</th><th>Status inventaris</th><th>HPP baru / pcs</th></tr></thead><tbody>
            <tr v-for="r in visible" :key="r.modelId" :class="selected.includes(r.modelId)?'selected-row':''">
              <td><input type="checkbox" :checked="selected.includes(r.modelId)" :disabled="busy||!!pending||r.existing.length>0" :aria-label="'Pilih '+r.name+' '+r.color+' '+r.size" @change="toggle(r,$event.target.checked)"></td>
              <td><strong>{{r.name}}</strong><span class="sub">{{r.color}} · {{r.size}}</span></td>
              <td v-if="r.existing.length"><span class="existing">Sudah ada</span><span v-for="p in r.existing" :key="p.id" class="sub">{{p.sku||p.id}} · stok {{p.stock}} · {{money(p.hpp)}}</span><span v-if="r.existing.length>1" class="sub text-amber-700">Ada {{r.existing.length}} catatan lama; periksa inventaris.</span></td>
              <td v-else><span class="missing">Belum terdaftar</span></td>
              <td><input v-if="!r.existing.length" v-model.number="hpp[r.modelId]" type="number" min="1" max="1000000000" step="1" placeholder="Rp" :disabled="busy||!!pending||!selected.includes(r.modelId)" :aria-label="'HPP '+r.name+' '+r.color+' '+r.size"><span v-else class="text-slate-400 text-xs">Tidak diubah</span></td>
            </tr><tr v-if="!visible.length"><td colspan="4" class="text-center text-slate-500 py-4">Tidak ada varian sesuai filter.</td></tr>
          </tbody></table>
        </div>
      </section>
      <section class="panel">
        <p class="kicker">LANGKAH 02</p><h4 class="font-bold">Isi HPP massal</h4><p class="text-xs text-slate-500">Terapkan pada varian terpilih (sesuai seluruh pilihan atau ukuran tertentu), lalu koreksi masing-masing bila diperlukan.</p>
        <div class="flex flex-wrap items-end gap-2 mt-3"><label class="flex-1 min-w-[140px]">HPP per pcs<input v-model.number="bulkHpp" type="number" min="1" step="1" placeholder="Contoh: 96100" :disabled="busy||!!pending"></label><label class="flex-1 min-w-[120px]">Terapkan ke<select v-model="bulkSize" :disabled="busy||!!pending"><option value="">Semua ukuran terpilih</option><option v-for="v in selectedSizes" :key="v">{{v}}</option></select></label><button type="button" class="primary" :disabled="busy||!!pending||!validHpp(bulkHpp)||!selectedRows.length" @click="applyHpp">Terapkan HPP</button></div>
        <details v-if="selectedRows.length" class="mt-3"><summary class="cursor-pointer text-sm font-semibold text-indigo-700">Daftar seluruh {{selectedRows.length}} varian terpilih ({{missingHpp}} belum diisi)</summary><div class="review-list"><div v-for="r in selectedRows" :key="r.modelId" class="review-row"><span>{{r.name}} · {{r.color}} · {{r.size}}</span><input v-model.number="hpp[r.modelId]" type="number" min="1" step="1" placeholder="HPP" :disabled="busy||!!pending"><button type="button" class="text-red-600 text-xs" :disabled="busy||!!pending" @click="toggle(r,false)">Hapus</button></div></div></details>
      </section>
    </div>
    <footer class="register-footer"><div><strong>{{selectedRows.length}} varian baru</strong><p class="text-xs text-slate-500">{{missingHpp?missingHpp+' HPP belum valid':'Stok awal 0 · harga jual diatur di Harga & HPP'}}</p></div><div class="flex flex-wrap gap-2"><button type="button" class="secondary" :disabled="busy" @click="close">Tutup</button><button type="button" class="primary" :disabled="busy||!!pending||!ready||!subscriptionActive||!selectedRows.length||missingHpp>0" @click="submit(false)">{{busy?'Memproses…':'Simpan '+selectedRows.length+' Produk'}}</button></div></footer>
  </div>
</template>
<script setup>
/* global defineProps, defineEmits */
import {computed,ref,watch,onUnmounted} from 'vue';
import {auth} from '../firebase.js';
const props=defineProps({userId:String,subscriptionActive:Boolean});
const emit=defineEmits(['close','created']);
const rows=ref([]),selected=ref([]),hpp=ref({}),family=ref(''),color=ref(''),size=ref(''),search=ref(''),status=ref('all'),bulkHpp=ref(''),bulkSize=ref(''),busy=ref(false),ready=ref(false),error=ref(''),notice=ref(''),pending=ref(null);
const statuses=[{id:'all',label:'Semua'},{id:'missing',label:'Belum terdaftar'},{id:'existing',label:'Sudah ada'}];
const norm=v=>String(v??'').trim().toLocaleLowerCase('id-ID');
const unique=(list,k)=>[...new Set(list.map(r=>r[k]))].sort((a,b)=>a.localeCompare(b,'id',{numeric:true}));
const families=computed(()=>unique(rows.value,'name'));
const byFamily=computed(()=>rows.value.filter(r=>!family.value||r.name===family.value));
const colors=computed(()=>unique(byFamily.value,'color')),sizes=computed(()=>unique(byFamily.value,'size'));
const visible=computed(()=>byFamily.value.filter(r=>(!color.value||r.color===color.value)&&(!size.value||r.size===size.value)&&(status.value==='all'||(status.value==='existing')===!!r.existing.length)&&norm(search.value).split(/\s+/).every(q=>norm([r.name,r.color,r.size].join(' ')).includes(q))));
const existingCount=computed(()=>rows.value.filter(r=>r.existing.length).length);
const selectedRows=computed(()=>rows.value.filter(r=>selected.value.includes(r.modelId)&&!r.existing.length));
const selectedSizes=computed(()=>unique(selectedRows.value,'size'));
const validHpp=v=>v!==''&&Number.isSafeInteger(Number(v))&&Number(v)>0&&Number(v)<=1000000000;
const missingHpp=computed(()=>selectedRows.value.filter(r=>!validHpp(hpp.value[r.modelId])).length);
const money=v=>new Intl.NumberFormat('id-ID',{style:'currency',currency:'IDR',maximumFractionDigits:0}).format(Number(v)||0);
let generation=0;
watch(family,()=>{color.value='';size.value='';});
watch(selectedSizes,v=>{if(bulkSize.value&&!v.includes(bulkSize.value))bulkSize.value='';});
function storageKey(uid){return 'fashion-os-inventory-registration-pending-'+uid;}
async function request(body,uid){
 const user=auth.currentUser;if(!user||user.uid!==uid)throw Error('Silakan masuk kembali.');
 const token=await user.getIdToken();
 const res=await fetch('/api/inventory-registration',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},body:JSON.stringify(body),cache:'no-store'});
 const data=await res.json().catch(()=>({}));
 if(!res.ok){const e=Error(data.message||'Permintaan belum terkonfirmasi.');e.status=res.status;throw e;}return data;
}
async function load(){
 if(busy.value)return;
 const g=++generation,uid=props.userId;busy.value=true;ready.value=false;error.value='';
 try{const data=await request({action:'list'},uid);if(g!==generation||uid!==props.userId)return;
 rows.value=data.rows||[];const ids=new Set(rows.value.filter(r=>!r.existing.length).map(r=>r.modelId));selected.value=selected.value.filter(id=>ids.has(id));ready.value=true;
 if(family.value&&!families.value.includes(family.value))family.value='';
 }catch(e){if(g===generation)error.value=e.message;}finally{if(g===generation)busy.value=false;}
}
watch(()=>props.userId,uid=>{generation++;busy.value=false;ready.value=false;rows.value=[];selected.value=[];hpp.value={};pending.value=null;notice.value='';try{const raw=localStorage.getItem(storageKey(uid));if(raw)pending.value=JSON.parse(raw);}catch(_){/* unavailable */}if(uid)load();},{immediate:true});
onUnmounted(()=>{generation++;});
function toggle(r,checked){if(busy.value||pending.value||r.existing.length)return;if(checked){if(selected.value.length>=60&&!selected.value.includes(r.modelId)){error.value='Maksimal 60 varian per sesi.';return;}selected.value=[...new Set([...selected.value,r.modelId])];}else selected.value=selected.value.filter(id=>id!==r.modelId);}
function selectVisible(){const next=[...new Set([...selected.value,...visible.value.filter(r=>!r.existing.length).map(r=>r.modelId)])];if(next.length>60){error.value='Maksimal 60 varian per sesi. Persempit filter.';return;}selected.value=next;error.value='';}
function clearSelection(){selected.value=[];}
function applyHpp(){if(!validHpp(bulkHpp.value))return;for(const r of selectedRows.value)if(!bulkSize.value||r.size===bulkSize.value)hpp.value[r.modelId]=Number(bulkHpp.value);}
function close(){if(!busy.value&&(!selectedRows.value.length||pending.value||window.confirm('Tutup formulir? Pilihan yang belum disimpan akan hilang.')))emit('close');}
async function submit(retry){
 if(busy.value||!props.subscriptionActive)return;
 if(!retry){if(!ready.value||!selectedRows.value.length||missingHpp.value||pending.value)return;
 if(!window.confirm('Tambahkan '+selectedRows.value.length+' varian baru dengan stok awal 0?'))return;
 pending.value={action:'create',operationId:crypto.randomUUID(),rows:selectedRows.value.map(r=>({modelId:r.modelId,hpp:Number(hpp.value[r.modelId])}))};
 try{localStorage.setItem(storageKey(props.userId),JSON.stringify(pending.value));}catch(_){/* pending in memory */}
 }
 if(!pending.value)return;
 const uid=props.userId,g=++generation;busy.value=true;error.value='';notice.value='';let reload=false;
 try{const data=await request(pending.value,uid);if(g!==generation||props.userId!==uid)return;
 pending.value=null;try{localStorage.removeItem(storageKey(uid));}catch(_){/* unavailable */}
 selected.value=[];hpp.value={};ready.value=false;notice.value=(data.created||[]).length+' produk berhasil ditambahkan. Varian yang sudah ada tidak diubah.';emit('created',data.created||[]);reload=true;
 }catch(e){if(g===generation){error.value=e.message;if(e.status>=400&&e.status<500&&e.status!==408&&e.status!==429){pending.value=null;try{localStorage.removeItem(storageKey(uid));}catch(_){/* unavailable */}ready.value=false;reload=true;}}}
 finally{if(g===generation){busy.value=false;if(reload){const prior=error.value;await load();if(prior&&!error.value)error.value=prior;}}}
}
</script>
<style scoped>
.register-workspace{display:flex;flex-direction:column;width:min(1100px,100%);max-height:90dvh;background:#fff;border-radius:16px;box-shadow:0 18px 50px #0f172a35;overflow:hidden;color:#1e293b}
.register-header,.register-footer{padding:16px 20px;display:flex;gap:12px;justify-content:space-between;align-items:center;flex-wrap:wrap;background:white}
.register-header{border-bottom:1px solid #e2e8f0}.register-footer{border-top:1px solid #e2e8f0}
.register-body{overflow:auto;padding:16px 20px;display:grid;gap:14px;background:#f8fafc;min-height:0}
.kicker{font-size:10px;font-weight:700;letter-spacing:.1em;color:#64748b;margin-bottom:4px}
.summary-grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:8px}.summary-grid>div,.panel{background:white;border:1px solid #e2e8f0;border-radius:12px;padding:14px}
.summary-grid small,.sub{display:block;color:#64748b;font-size:12px}.summary-grid strong{display:block;font-size:23px;margin-top:4px}
.filter-grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:9px}
label{font-size:12px;font-weight:600;color:#475569;display:block}input:not([type=checkbox]),select{display:block;width:100%;min-width:0;border:1px solid #cbd5e1;border-radius:8px;padding:8px;margin-top:4px;background:white;color:#1e293b;font-size:13px}
input[type=checkbox]{width:16px;height:16px;accent-color:#4f46e5}.secondary,.primary{font-size:13px;font-weight:600;padding:8px 12px;border-radius:8px}.secondary{border:1px solid #e2e8f0;background:white;color:#475569}.primary{background:#4f46e5;color:white}.chosen{background:#eef2ff;border-color:#a5b4fc;color:#4338ca}button:disabled,input:disabled{opacity:.5;cursor:not-allowed}
.table-wrap{overflow:auto;max-height:340px;border:1px solid #e2e8f0;border-radius:9px}table{width:100%;border-collapse:collapse;font-size:13px;min-width:540px}th,td{padding:9px;text-align:left;border-bottom:1px solid #e2e8f0;vertical-align:middle}th{position:sticky;top:0;background:#f1f5f9;font-size:12px;color:#475569;z-index:1}td:last-child{width:145px}.selected-row{background:#eef2ff}.existing,.missing{font-size:11px;font-weight:600;border-radius:5px;padding:3px 6px;display:inline-block}.existing{background:#ecfdf5;color:#047857}.missing{background:#f1f5f9;color:#475569}.review-list{max-height:240px;overflow:auto;margin-top:8px}.review-row{display:grid;grid-template-columns:1fr 120px auto;gap:8px;align-items:center;border-top:1px solid #e2e8f0;padding:7px 0;font-size:12px}
@media(max-width:640px){.summary-grid,.filter-grid{grid-template-columns:repeat(2,minmax(0,1fr))}.register-header,.register-footer,.register-body{padding:12px}.panel{padding:10px}.register-workspace{max-height:94dvh}.review-row{grid-template-columns:minmax(0,1fr) 85px auto}}
</style>
