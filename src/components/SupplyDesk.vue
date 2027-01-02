<template>
<section class="desk rounded-2xl border bg-white p-4 shadow-sm sm:p-6">
 <header class="flex flex-wrap items-center justify-between gap-3">
  <div><p class="text-xs font-bold uppercase tracking-widest text-indigo-600">{{wealth?'Dashboard · Posisi terkini':settings?'Pengaturan':'Produksi'}}</p>
  <h2 class="text-xl font-bold text-slate-900">{{wealth?'Neraca kekayaan bisnis':settings?'HPP satuan & pemakaian':'Stok aksesori & perlengkapan'}}</h2></div>
  <button type="button" :disabled="busy" @click="load">{{busy?'Memuat…':'Muat ulang'}}</button>
 </header>
 <p v-if="error" role="alert" class="my-3 rounded-lg bg-amber-50 p-3 text-amber-900">{{error}}</p>
 <p v-if="message" role="status" class="mt-3 text-emerald-700">{{message}}</p>
 <template v-if="book">
  <template v-if="wealth">
   <div class="mt-4 grid gap-2 sm:grid-cols-3">
    <div v-for="(title,i) in ['Aset tercatat','Kewajiban tercatat','Estimasi kekayaan bersih']" :key="title" class="rounded-xl p-4" :class="i===2?'bg-indigo-700 text-white':'bg-slate-50'">
     {{title}}<p class="mt-1 break-words text-xl font-bold">{{i===1?rp(debt):ready?rp(i?assets-debt:assets):'Belum lengkap'}}</p>
    </div>
   </div>
   <details class="mt-3">
    <summary>Rincian aset & kewajiban · {{book.extra.at?'data tambahan '+date(book.extra.at):'belum ada data tambahan'}}</summary>
    <div v-for="[key,value] in parts" :key="key" class="flex justify-between gap-3 border-b py-2"><span>{{key}}</span><b>{{value==null?'Belum tersedia':rp(value)}}</b></div>
    <p class="mt-3">Kas mengikuti Saldo Kas Berjalan, termasuk uang bank yang sudah dicatat. Jangan jumlahkan lagi saldo ATM. Isi hanya aset dan kewajiban yang belum tercakup. Kain tidak otomatis berkurang saat produksi.</p>
    <p v-if="stock?.missing||negative" class="text-amber-800">Nilai baju mengikuti Inventaris, termasuk stok minus. {{stock?.missing}} varian tanpa HPP.</p>
    <p v-if="over" class="text-amber-800">Koreksi kain melebihi nilai stok kain.</p>
    <form @submit.prevent="save('wealth',extra)" class="mt-3">
     <div class="grid gap-3 sm:grid-cols-2"><label v-for="(label,k) in fields" :key="k">{{label}} (Rp)<input type="number" min="0" required v-model.number="extra[k]"></label></div>
     <button class="primary mt-3" :disabled="busy">Simpan posisi tambahan</button>
    </form>
   </details>
   <p class="mt-2 text-xs">Perkiraan saat ini di luar filter tanggal. Nilai perlengkapan memakai HPP satuan terbaru. Pos tambahan dan utang hanya dihitung jika diisi.</p>
  </template>
  <template v-else>
   <div class="my-4 flex flex-wrap items-center justify-between gap-3 rounded-xl bg-indigo-50 p-4">
    <div>Nilai sisa · {{book.rows.length}} jenis<p class="text-2xl font-bold text-indigo-950">{{rp(balance(book.rows))}}</p></div>
    <button class="primary" type="button" @click="edit()">+ Tambah barang</button>
   </div>
   <p>Masukkan sisa fisik saat ini sekali saja. Pemakaian otomatis mulai dari transaksi baru. HPP baju dan kas tidak berubah. Pastikan HPP baju sudah mencakup bahan yang dipakai. Catat pembayaran pembelian sekali di Keuangan.</p>
   <div v-if="!draft" class="my-3 flex flex-wrap gap-2">
    <button v-for="v in suggestions" :key="v.name" type="button" @click="edit(v)">+ {{v.name}}</button>
   </div>
   <form v-if="draft" ref="editor" class="my-4 space-y-3 rounded-xl border p-4" @submit.prevent="save(moving?'move':'catalog',draft)">
    <h3 class="font-bold text-slate-900">{{moving?draft.name:draft.id?'Ubah aturan':'Barang baru'}}</h3>
    <div class="grid gap-3 sm:grid-cols-2">
     <template v-if="moving">
      <label>Transaksi<select v-model="draft.type"><option value="in">Tambah stok</option><option value="out">Pemakaian manual / rusak</option><option value="count">Opname · ganti sisa fisik</option></select></label>
      <label>{{draft.type==='count'?'Sisa sebenarnya':'Jumlah'}} (pcs)<input type="number" required :min="draft.type==='count'?0:1" v-model.number="draft.qty"></label>
      <label>Catatan<input v-model="draft.note" maxlength="100"></label>
     </template>
     <template v-else>
      <label>Nama barang<input v-model.trim="draft.name" required maxlength="64" placeholder="Contoh: Emblem BNS"></label>
      <label>HPP satuan (Rp/pcs)<input type="number" required min="1" v-model.number="draft.price"></label>
      <label v-if="!draft.id">Sisa awal (pcs)<input type="number" required min="0" v-model.number="draft.stock"></label>
      <label>Waktu pemakaian<select v-model="draft.kind"><option v-for="(label,k) in kinds" :key="k" :value="k">{{label}}</option></select></label>
      <label v-if="draft.kind!=='manual'">Jumlah per {{draft.kind==='pack'?'paket':'baju'}}<input type="number" required min="1" max="1000" v-model.number="draft.rate"></label>
     </template>
    </div>
    <template v-if="!moving&&draft.kind!=='manual'">
     <p class="font-semibold">{{draft.models.length?'Khusus model terpilih':'Semua model'}} · pilih jika berbeda</p>
     <div class="flex flex-wrap gap-2"><label class="rounded-lg border px-3 py-2" v-for="m in available" :key="m"><input type="checkbox" :value="m" v-model="draft.models"> {{m}}</label></div>
     <p v-if="draft.kind==='pack'">Satu kali per paket pengiriman marketplace atau transaksi WA/online. Jika beberapa aturan cocok, semuanya dipakai.</p>
     <p v-if="['zip','pack'].includes(draft.kind)">Retur menyarankan penggantian kemasan ini. Atur jumlah pada retur satuan.</p>
    </template>
    <div class="flex gap-2"><button class="primary" :disabled="busy">Simpan</button><button type="button" @click="draft=null" :disabled="busy">Batal</button></div>
   </form>
   <input class="my-3" type="search" placeholder="Cari aksesori atau kemasan" v-model="search">
   <div v-for="r in visible" :key="r.id" class="flex flex-wrap items-center justify-between gap-3 border-t py-4">
    <div class="min-w-0 flex-1 basis-48 break-words"><b class="text-base text-slate-900">{{r.name}}</b><p>{{rp(r.price)}} / pcs · {{r.kind==='manual'?'':r.rate+' × '}}{{kinds[r.kind]}}</p><small v-if="r.kind!=='manual'">{{r.models.join(', ')||'Semua model'}}</small></div>
    <div class="text-right"><b :class="r.stock<0?'text-red-700':'text-slate-900'">{{r.stock}} pcs</b><p>{{rp(balance([r]))}}</p></div>
    <div class="flex gap-2"><button type="button" @click="edit(r)">Atur HPP</button><button type="button" class="primary" @click="edit(r,true)">Ubah stok</button></div>
   </div>
   <p v-if="!visible.length">Belum ada barang yang cocok.</p>
   <details v-if="book.history.length"><summary>Riwayat terbaru · {{book.history.length}}</summary>
    <div v-for="(e,i) in book.history" :key="i" class="border-b py-3"><small>{{date(e.at)}}</small><p class="font-bold">{{e.label}}</p>{{e.detail}}</div>
   </details>
  </template>
  <p class="mt-2 text-amber-800" v-if="book.rows.some(r=>r.stock<0)">Ada stok perlengkapan minus. Nilainya sementara dihitung Rp0 sampai stok diperbarui.</p>
 </template>
</section>
</template>
<script setup>
/* global defineProps */
import {computed,ref,nextTick,onMounted} from 'vue';
import {supplyApi,rupiah as rp} from '../supplyApi.js';
import planner from '../../server/supply-plan.cjs';
const {balance}=planner;
const props=defineProps({uid:String,models:Array,wealth:Boolean,settings:Boolean,cash:Number,stock:Object,negative:Boolean});
const kinds={sew:'Aksesori · lolos QC',zip:'Zipper · lolos QC',pack:'Plastik luar · pengiriman',manual:'Manual'};
const fields={overlap:'Kain terpakai yang masih tercatat di Stok Kain',work:'Barang dalam proses',receivable:'Hak tagih belum masuk kas',credit:'Sisa saldo iklan',assets:'Aset lain setelah penyusutan',debt:'Utang usaha',payable:'Kewajiban lain termasuk bagi hasil terutang'};
const book=ref(null),extra=ref({}),fabric=ref(null),busy=ref(false),message=ref(''),error=ref(''),draft=ref(null),moving=ref(false),editor=ref(null),search=ref('');
const date=n=>new Date(n).toLocaleString('id-ID',{timeZone:'Asia/Jakarta'});
const available=computed(()=>[...new Set([...(props.models||[]).map(m=>m.namaModel).filter(Boolean),...draft.value.models])].sort());
const suggestions=computed(()=>[['Emblem','sew'],['Kancing','sew'],['Plastik zipper','zip'],['Plastik packing','pack']].filter(([name])=>!book.value.rows.some(r=>r.name.toLowerCase()===name.toLowerCase())).map(([name,kind])=>({name,kind,price:'',stock:0,rate:1,models:[]})));
const visible=computed(()=>book.value.rows.filter(r=>r.name.toLowerCase().includes(search.value.trim().toLowerCase())));
const parts=computed(()=>[['Saldo kas berjalan',props.cash],['Baju jadi · HPP',props.stock?.value],['Aksesori dan perlengkapan',balance(book.value.rows)],['Stok kain',fabric.value],...Object.entries(fields).map(([k,label])=>[label,(book.value.extra[k]||0)*(['overlap','debt','payable'].includes(k)?-1:1)])]);
const over=computed(()=>book.value.extra.overlap>fabric.value);
const ready=computed(()=>!over.value&&parts.value.every(([,n])=>Number.isFinite(n)));
const assets=computed(()=>parts.value.slice(0,-2).reduce((n,[,v])=>n+v,0));
const debt=computed(()=>(book.value.extra.debt||0)+(book.value.extra.payable||0));
async function edit(row,move=false){
 message.value='';error.value='';moving.value=move;
 draft.value=row?{...row,models:[...row.models],type:'in',qty:'',note:''}:{name:'',price:'',stock:0,rate:1,kind:'sew',models:[]};
 await nextTick();editor.value?.scrollIntoView({block:'center'});
}
async function load(){
 busy.value=true;error.value='';message.value='';draft.value=null;book.value=null;
 try{
  if(props.wealth)fabric.value=(await supplyApi(props.uid,'fabric')).value;
  book.value=await supplyApi(props.uid,'read');
  extra.value=Object.fromEntries(Object.keys(fields).map(k=>[k,book.value.extra[k]||0]));
 }catch(e){error.value=e.message;}finally{busy.value=false;}
}
async function save(mode,row){
 if(busy.value)return;
 busy.value=true;error.value='';message.value='';
 try{
  book.value=await supplyApi(props.uid,mode,{row,revision:book.value.revision});
  draft.value=null;message.value='Tersimpan.';
 }catch(e){error.value=e.message;}finally{busy.value=false;}
}
onMounted(load);
</script>
<style scoped>
.desk{color:#475569;font-size:14px;line-height:1.55}
button,summary{font-weight:650;color:#4338ca;cursor:pointer}
button{border:1px solid #dbe1ee;padding:8px 12px;border-radius:10px;background:white}
.primary{background:#4338ca;border-color:#4338ca;color:white}
button:disabled{opacity:.55}
summary{padding:12px 0}
input:not([type=checkbox]),select{display:block;width:100%;margin-top:5px;border:1px solid #cbd5e1;border-radius:9px;padding:10px}
</style>
