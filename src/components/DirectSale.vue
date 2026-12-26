<template>
<main class="sale">
 <header class="flex flex-wrap items-center justify-between gap-3">
  <div><p class="text-xs font-bold uppercase tracking-widest text-indigo-600">Penjualan</p><h1 class="text-2xl font-bold">Penjualan Langsung</h1><p class="text-sm text-slate-500">Untuk pesanan yang sudah dibayar penuh.</p></div>
  <button class="outline-btn" @click="emit('history')">Riwayat Transaksi ↗</button>
 </header>
 <section v-if="receipt" class="panel mx-auto max-w-xl">
  <p class="font-semibold text-emerald-700">✓ Penjualan tersimpan · Lunas</p>
  <h2 class="text-xl">{{receipt.marketplaceOrderId}}</h2>
  <p>{{receipt.channel}} · {{receipt.paymentMethod}} · {{receipt.customerName||'Pelanggan umum'}}</p>
  <p class="text-xs">{{showDate(receipt.purchaseDate||reportDate(receipt.tanggal))}}</p>
  <div v-for="r in receipt.items" :key="r.docId" class="line flex justify-between gap-2"><span>{{title(r)}} × {{r.qty}}</span><b>{{rp(r.omzetProduk)}}</b></div>
  <div class="line flex justify-between"><strong>Subtotal · {{receipt.totalQty}} pcs</strong><strong>{{rp(receipt.totalOmzetProduk)}}</strong></div>
  <div class="flex justify-between"><span>Ongkir</span><span>{{rp(receipt.ongkirPembeli||0)}}</span></div>
  <div class="line flex justify-between text-lg text-indigo-800"><strong>Total dibayar</strong><strong>{{rp(receipt.totalPembayaran??receipt.totalOmzetProduk)}}</strong></div>
  <button class="primary" @click="reset">Penjualan baru</button>
 </section>
 <section v-else-if="pending" class="panel mx-auto max-w-xl">
  <h2>{{busy?'Menyimpan penjualan…':'Konfirmasi penyimpanan tertunda'}}</h2>
  <p v-if="pending.purchaseDate">{{showDate(pending.purchaseDate)}}</p>
  <p>{{pending.channel}} · {{pending.method}} · {{rp(cart.quote(pending).payment)}}</p>
  <p v-if="!busy">{{retryMessage}} Coba lagi dengan nomor yang sama agar stok tidak terpotong dua kali.</p>
  <button :disabled="busy" class="primary" @click="send">Coba lagi</button>
 </section>
 <div v-else class="layout">
  <div class="space-y-4 min-w-0">
   <section class="panel">
    <h2>Asal pesanan</h2>
    <div class="flex flex-wrap gap-2"><button v-for="c in channels" :key="c" class="pill" :aria-pressed="channel===c" @click="channel=c">{{c}}</button></div>
    <label>Tanggal pembelian<input type="date" required v-model="purchaseDate" :max="today" @focus="refreshDay"></label>
    <p v-if="!purchaseDate||purchaseDate>today" class="text-rose-700">Pilih tanggal hari ini atau sebelumnya.</p>
    <label>Nama pelanggan <span class="font-normal text-slate-500">(opsional)</span><input v-model.trim="customer" maxlength="100" placeholder="Pelanggan umum"></label>
   </section>
   <section class="panel">
    <div class="flex items-center justify-between gap-2"><h2>Pilih produk</h2><button class="text-indigo-700 font-semibold" @click="emit('refresh')">Muat ulang stok</button></div>
    <input v-model="search" aria-label="Cari produk" placeholder="Cari model, warna, ukuran atau SKU">
    <div class="grid grid-cols-2 gap-2">
     <label class="col-span-2">Model<select v-model="model" @change="color='';size=''"><option value="">Pilih model</option><option v-for="m in names" :key="m">{{m}}</option></select></label>
     <label>Warna<select v-model="color" :disabled="!model" @change="size=''"><option value="">Semua warna</option><option v-for="v in colors" :key="v">{{v}}</option></select></label>
     <label>Ukuran<select v-model="size" :disabled="!model"><option value="">Semua ukuran</option><option v-for="v in sizes" :key="v">{{v}}</option></select></label>
    </div>
    <button v-if="model||search" class="text-indigo-700" @click="clearFilters">Hapus filter</button>
    <div class="max-h-80 overflow-y-auto">
     <div v-for="p in matches.slice(0,60)" :key="p.id" class="line flex items-center justify-between gap-2">
      <div><strong>{{title(p)}}</strong><p class="text-xs text-slate-500">{{p.sku}} · Stok {{p.stock}} pcs</p></div>
      <button class="outline-btn shrink-0" :disabled="!canAdd(p)" @click="add(p)">{{p.stock<=0?'Habis':!p.ready?'HPP kosong':canAdd(p)?'+ Tambah':'Maksimal'}}</button>
     </div>
     <p v-if="!matches.length" class="text-slate-500">{{catalog.length?'Tidak ada varian yang cocok.':'Belum ada produk yang dimuat.'}}</p>
     <p v-if="matches.length>60">Menampilkan 60 varian. Gunakan pencarian untuk mempersempit pilihan.</p>
    </div>
   </section>
  </div>
  <section class="panel self-start min-w-0">
   <div class="flex justify-between"><h2>Keranjang</h2><b class="text-indigo-700">{{lines.length}} varian · {{count}} pcs</b></div>
   <p v-if="!lines.length" class="rounded-xl bg-slate-50 p-5 text-slate-500">Tambahkan produk. Beberapa model, warna, dan ukuran bisa digabung dalam satu pesanan.</p>
   <label>Cara mengisi harga<select v-model="mode" @change="amount=''"><option value="unit">Harga per varian</option><option value="same">Harga sama untuk semua pcs</option><option value="bundle">Total borongan</option></select></label>
   <label v-if="mode!=='unit'">{{mode==='same'?'Harga per pcs (Rp)':'Total produk tanpa ongkir (Rp)'}}<input inputmode="numeric" placeholder="0" :value="display(amount)" @input="amount=money($event)"></label>
   <p v-if="mode==='bundle'" class="text-xs text-slate-500">Harga borongan dibagi rata per pcs. Sisa pembulatan masuk ke barang pertama.</p>
   <div v-for="(row,i) in lines" :key="row.id" class="line">
    <div class="flex justify-between gap-2"><strong>{{title(row)}}</strong><button class="text-rose-700" @click="lines.splice(i,1)">Hapus</button></div>
    <p class="text-xs text-slate-500">{{row.sku}} · Stok {{stock(row)}} pcs</p>
    <div class="flex flex-wrap items-end gap-3 mt-2">
     <label class="w-24">Jumlah<input type="number" min="1" :max="stock(row)" v-model.number="row.qty"></label>
     <label v-if="mode==='unit'" class="flex-1 min-w-32">Harga per pcs (Rp)<input placeholder="0" inputmode="numeric" :value="display(row.price)" @input="row.price=money($event)"></label>
     <b class="pb-2">{{quote?rp(quote.items[i].subtotal):'—'}}</b>
    </div>
    <p v-if="row.qty>stock(row)" class="text-rose-700">Jumlah melebihi stok tersedia.</p>
   </div>
   <div class="line">
    <label>Ongkir dibayar pembeli (Rp) <span class="font-normal text-slate-500">· Opsional</span>
     <input type="text" inputmode="numeric" placeholder="0" :value="display(shipping)" @input="shipping=money($event)">
    </label>
    <p class="mt-1 text-xs text-slate-500">Isi sekali untuk seluruh pesanan. Kosongkan jika pembeli membayar kurir langsung.</p>
   </div>
   <div class="rounded-xl bg-indigo-50 p-4 text-indigo-950">
    <div class="flex justify-between"><span>Subtotal produk</span><span>{{quote?rp(quote.total):'—'}}</span></div>
    <div class="flex justify-between mt-1"><span>Ongkir</span><span>{{rp(shipping||0)}}</span></div>
    <div class="mt-3 border-t border-indigo-200 pt-3"><p>Total pembayaran</p><strong class="text-2xl">{{quote?rp(quote.payment):'—'}}</strong></div>
   </div>
   <div class="flex flex-wrap gap-2"><button v-for="m in methods" :key="m" class="pill" :aria-pressed="method===m" @click="method=m">{{m}}</button></div>
   <label class="flex items-start gap-2"><input type="checkbox" v-model="paid" class="mt-1">Saya sudah menerima pembayaran penuh.</label>
   <p class="text-xs text-slate-500">Stok berkurang saat disimpan. Penjualan dan dana cair dicatat pada {{purchaseDate?showDate(purchaseDate):'tanggal pembelian'}}.</p>
   <p v-if="!subscriptionActive" class="text-amber-800">Langganan aktif diperlukan untuk menyimpan.</p>
   <p v-if="lines.length&&!quote" class="text-amber-800">{{problem}}</p>
   <p v-if="error" role="alert" class="text-rose-700">{{error}}</p>
   <button class="primary" :disabled="!ready" @click="save">Simpan penjualan lunas</button>
  </section>
 </div>
</main>
</template>
<script setup>
/* global defineProps, defineEmits */
import {computed,ref,watch} from 'vue';
import {reportDate} from '../reporting.js';
import {auth} from '../firebase.js';
import cart from '../../server/direct-cart.cjs';
const props=defineProps({products:Array,models:Array,userId:String,subscriptionActive:Boolean});
const emit=defineEmits(['completed','refresh','history']);
const today=ref(reportDate(new Date())),purchaseDate=ref(today.value);
function refreshDay(){today.value=reportDate(new Date());}
const showDate=day=>new Date(day+'T12:00:00+07:00').toLocaleDateString('id-ID',{day:'numeric',month:'long',year:'numeric',timeZone:'Asia/Jakarta'});
const channels=['Offline','WhatsApp','Online lainnya'],methods=['Tunai','Transfer','QRIS'];
const channel=ref('Offline'),method=ref('Tunai'),customer=ref(''),mode=ref('unit'),amount=ref(''),shipping=ref(''),lines=ref([]),paid=ref(false),busy=ref(false),error=ref(''),receipt=ref(null);
const model=ref(''),color=ref(''),size=ref(''),search=ref('');
const key='direct-pending:'+props.userId;
const pending=ref(null),retryMessage=ref('Hasil penyimpanan belum diterima.');
try{const saved=JSON.parse(sessionStorage.getItem(key));if(saved&&cart.quote(saved))pending.value=saved;}catch{ /* storage unavailable */ }
const title=p=>[p.nama,p.warna,p.varian].filter(Boolean).join(' · ');
const display=n=>n?Number(n).toLocaleString('id-ID'):'';
const rp=n=>'Rp '+Number(n).toLocaleString('id-ID');
function money(e){const raw=e.target.value.replace(/\D/g,'');const n=raw?Number(raw):'';e.target.value=display(n);return n;}
const catalog=computed(()=>props.products.filter(p=>p.docId&&(!p.userId||p.userId===props.userId)).map(p=>({...cart.variant(p,props.models),id:p.docId,stock:Number(p.stokFisik??p.physical_stock)||0,ready:Number(p.hpp)>0})));
const lookup=computed(()=>new Map(catalog.value.map(p=>[p.id,p])));
const stock=r=>lookup.value.get(r.id)?.stock||0;
const distinct=arr=>[...new Set(arr.filter(Boolean))].sort((a,b)=>String(a).localeCompare(String(b),'id',{numeric:true}));
const names=computed(()=>distinct(catalog.value.map(p=>p.nama)));
const colors=computed(()=>distinct(catalog.value.filter(p=>p.nama===model.value).map(p=>p.warna)));
const sizes=computed(()=>distinct(catalog.value.filter(p=>p.nama===model.value&&(!color.value||p.warna===color.value)).map(p=>p.varian)));
const matches=computed(()=>catalog.value.filter(p=>(!model.value||model.value===p.nama)&&(!color.value||color.value===p.warna)&&(!size.value||size.value===p.varian)&&search.value.toLowerCase().trim().split(/\s+/).every(w=>(title(p)+' '+p.sku).toLowerCase().includes(w))));
function clearFilters(){search.value=model.value=color.value=size.value='';}
function canAdd(p){return p.ready&&p.stock>(lines.value.find(r=>r.id===p.id)?.qty||0);}
function add(p){const row=lines.value.find(r=>r.id===p.id);if(row)row.qty=Number(row.qty||0)+1;else lines.value.push({...p,qty:1,price:''});}
const count=computed(()=>lines.value.reduce((s,r)=>s+(Number(r.qty)||0),0));
const payload=computed(()=>({purchaseDate:purchaseDate.value,mode:mode.value,amount:amount.value,shipping:shipping.value||0,customer:customer.value,method:method.value,channel:channel.value,lines:lines.value.map(({id,sku,qty,price})=>({id,sku,qty,price}))}));
watch(payload,()=>{paid.value=false;error.value='';},{flush:'sync'});
const problem=computed(()=>{try{cart.quote(payload.value);return '';}catch(e){return e.message;}});
const quote=computed(()=>problem.value?null:cart.quote(payload.value));
const ready=computed(()=>purchaseDate.value&&purchaseDate.value<=today.value&&!busy.value&&props.subscriptionActive&&paid.value&&quote.value&&lines.value.every(r=>r.qty<=stock(r)));
function reset(){refreshDay();purchaseDate.value=today.value;shipping.value='';receipt.value=null;customer.value='';lines.value=[];amount.value='';mode.value='unit';paid.value=false;clearFilters();}
async function save(){
 if(!ready.value||pending.value)return;
 pending.value={...payload.value,paid:true,action:'direct_sale',requestId:crypto.randomUUID()};
 try{sessionStorage.setItem(key,JSON.stringify(pending.value));}catch{ /* retain in memory */ }
 await send();
}
function clearPending(){pending.value=null;try{sessionStorage.removeItem(key);}catch{ /* already cleared */ }}
async function send(){
 if(!pending.value||busy.value)return;
 busy.value=true;
 try{
  const user=auth.currentUser;
  if(user?.uid!==props.userId)throw Error('Akun berubah.');
  const token=await user.getIdToken();
  const response=await fetch('/api/confirm-marketplace-dispatch',{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify({...pending.value,action:'direct_sale'})});
  const result=await response.json();
  if(auth.currentUser?.uid!==props.userId)return;
  if(!response.ok){
   retryMessage.value=response.status===401?'Sesi berakhir. Silakan masuk kembali.':'Hasil penyimpanan belum diterima.';
   if([400,403,409].includes(response.status)){
    const saved=pending.value;
    purchaseDate.value=saved.purchaseDate||today.value;channel.value=saved.channel;customer.value=saved.customer;method.value=saved.method;mode.value=saved.mode;amount.value=saved.amount;shipping.value=saved.shipping||0;
    lines.value=saved.lines.map(r=>({...lookup.value.get(r.id),...r}));
    clearPending();paid.value=false;error.value=result.message;emit('refresh');
   }
   return;
  }
  if(!result.transactions?.[0]?.id)throw Error('Belum ada tanda terima.');
  receipt.value=result.transactions[0];
  clearPending();
  for(const field of ['tanggal','tanggalPesanan','tanggalTerkirim','tanggalPencairan'])receipt.value[field]=new Date(receipt.value[field]);
  emit('completed',result);
  if(result.replayed)emit('refresh');
 }catch{ /* Retry the same ID if the server reply was lost. */ }
 finally{busy.value=false;}
}
</script>
<style scoped>
.sale{max-width:1200px;margin:auto;padding:clamp(12px,3vw,32px);color:#17243b;font-size:14px}
.layout{display:grid;gap:18px;grid-template-columns:minmax(0,1fr) minmax(0,1.1fr)}
.panel{border:1px solid #dfe5ef;border-radius:18px;background:white;padding:clamp(15px,2vw,24px);box-shadow:0 4px 16px #14234a06}
.panel>*+*,.sale>header{margin-bottom:0}.panel>*+*{margin-top:14px}.sale>header{margin-bottom:20px}
h2{font-size:17px;font-weight:700}label{font-weight:600;font-size:13px}label:not(.flex){display:block}
input:not([type=checkbox]),select{display:block;width:100%;background:white;border:1px solid #cdd6e4;border-radius:10px;padding:10px;margin-top:5px;color:#14203b;font-size:16px;font-weight:400}
.pill,.outline-btn,.primary{border:1px solid #dbe2ef;border-radius:10px;padding:10px 13px;font-weight:600}
.pill[aria-pressed=true],.outline-btn{background:#eef2ff;border-color:#a5b4fc;color:#4338ca}
.primary{width:100%;background:#4338ca;color:white;padding:14px}
button:disabled{opacity:.48;cursor:not-allowed}.line{border-top:1px solid #edf0f6;padding:12px 0;overflow-wrap:anywhere}
@media(max-width:850px){.layout{grid-template-columns:minmax(0,1fr)}}
</style>
