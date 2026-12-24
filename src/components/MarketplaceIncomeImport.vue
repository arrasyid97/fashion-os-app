<template>
    <section class="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div>
            <p class="text-sm font-semibold uppercase tracking-wide text-emerald-700">Konfirmasi dana</p>
            <h2 class="mt-1 text-xl font-bold text-slate-900">Konfirmasi Pesanan Berhasil · {{ platform==='shopee'?'Shopee':'TikTok' }}</h2>
            <p class="mt-2 max-w-3xl text-sm text-slate-600">
                Pilih toko dan periode pencairan, tempel data dari Google Sheets, lalu cocokkan dengan transaksi pesanan terkirim.
            </p>
        </div>

        <div class="mt-4 grid gap-4 md:grid-cols-2">
            <label class="block"><span class="mb-1 block text-sm font-medium text-slate-700">Marketplace / nama toko</span><select v-model="selectedMarketplaceId" :disabled="settlementBusy" class="w-full rounded-lg border border-slate-300 p-2 text-sm"><option value="">Pilih marketplace / toko</option><option v-for="marketplace in stores" :key="marketplace.id" :value="marketplace.id">{{ marketplace.name }}</option></select></label>
            <p class="self-end rounded-lg bg-amber-50 p-3 text-xs text-amber-900">Pesanan di luar daftar tetap pada status semula. Pencairan periode disimpan satu kali.</p>
        </div>
        <p v-if="!selectedMarketplaceId" class="mt-2 rounded-lg bg-amber-50 p-3 text-sm text-amber-900">Pilih marketplace / nama toko di atas terlebih dahulu agar tombol pemeriksaan dan penyimpanan pencairan aktif.</p>

        <div class="mt-5 rounded-xl border border-slate-200 p-4 space-y-4">
            <h3 class="font-bold text-slate-900">Tempel data pelepasan dana</h3>
            <p class="text-sm text-slate-600">Salin No Pesanan dan Dana Dilepas dari sheet Siap Impor. Jika menggunakan sheet Shopee, sertakan kolom Lihat berdasarkan agar hanya baris Order yang dihitung. Tanggal dana dilepas boleh ditambahkan per baris.</p>
            <div class="grid gap-3 sm:grid-cols-2">
              <label class="block text-sm font-semibold">Periode pencairan mulai<input v-model="payoutPeriodStart" type="date" :disabled="settlementBusy" class="mt-1 w-full rounded-lg border p-2"></label>
              <label class="block text-sm font-semibold">Periode pencairan selesai<input v-model="payoutPeriodEnd" type="date" :max="localDateKey(new Date())" :disabled="settlementBusy" class="mt-1 w-full rounded-lg border p-2"></label>
            </div>
            <label class="block text-sm font-semibold">Urutan tanggal dana dilepas
<select v-model="dateOrder" :disabled="settlementBusy" class="ml-2 rounded-lg border p-2">
<option value="auto">Otomatis sesuai periode</option><option value="dmy">Hari / Bulan / Tahun</option><option value="mdy">Bulan / Hari / Tahun</option><option value="ymd">Tahun / Bulan / Hari</option><option value="ydm">Tahun / Hari / Bulan</option>
</select></label>
<label class="block text-sm font-semibold">Tempel tabel dari Google Sheets<textarea v-model="payoutText" :disabled="settlementBusy" rows="6" wrap="off" spellcheck="false" placeholder="No Pesanan     Dana Dilepas     Tanggal (opsional)" class="mt-2 block w-full rounded-lg border border-slate-300 bg-slate-50 p-3 font-mono text-sm font-normal"></textarea></label>
            <div class="flex flex-wrap items-center justify-between gap-2"><p class="text-sm font-medium text-indigo-700" v-if="settlementData">{{settlementData.orders.length}} pesanan · {{formatCurrency(settlementData.total)}}</p><button type="button" class="rounded-lg border px-3 py-2 text-sm" @click="payoutText=''" :disabled="settlementBusy||!payoutText">Kosongkan teks</button></div>
            <div v-if="settlementData" class="space-y-2 text-sm">
<p v-if="settlementData.skipped||settlementData.repeated" class="text-slate-600">{{settlementData.skipped}} baris SKU dan {{settlementData.repeated}} baris berulang dilewati.</p>
<label v-if="settlementData.undated" class="block rounded-lg border border-indigo-200 bg-indigo-50 p-3 font-semibold">Tanggal dana dilepas untuk {{settlementData.undated}} pesanan tanpa tanggal
<input type="date" v-model="sharedDay" :min="payoutPeriodStart" :max="payoutPeriodEnd" :disabled="settlementBusy" class="mt-2 block rounded-lg border p-2">
<span class="mt-1 block text-xs font-normal">Pilih satu tanggal jika dana cair bersamaan. Jika berbeda, tambahkan tanggal pada tiap baris.</span></label>
<label v-if="settlementData.outside" class="block rounded-lg border border-amber-300 bg-amber-50 p-3 text-amber-950">
<input type="checkbox" v-model="shiftToDay" :disabled="settlementBusy" class="mr-2">
<strong>Gunakan tanggal {{payoutPeriodStart.split('-').reverse().join('/')}} untuk {{settlementData.outside}} pesanan bertanggal lebih awal</strong>
<span class="block mt-1">Tanggal asal di tabel Google Sheets {{settlementData.originalDates}}. Centang hanya jika tanggal baru benar untuk pencatatan dana dilepas. Perubahan ini memengaruhi laporan laba. Pesanan yang sudah cair di periode lain tidak dipindahkan.</span>
</label>
<p v-if="!datesReady&&(!settlementData.outside||shiftToDay)" class="text-amber-800">Pilih tanggal dana dilepas dalam periode pencairan di atas.</p>
</div>
<label class="block text-sm font-semibold">Total resmi dana dilepas dari ringkasan marketplace<input v-model.number="officialTotal" type="number" min="0" step="1" :disabled="settlementBusy" class="mt-1 w-full rounded-lg border p-2" placeholder="Cocokkan dengan total rincian"></label>
            <p class="text-xs text-slate-500">Tempel seluruh rincian untuk satu periode pencairan (maksimal 400 pesanan). Total resmi harus sama dengan jumlah rincian; penyesuaian, retur atau dana lain perlu diperiksa terpisah. Tidak ada pengurangan stok lagi. Biaya iklan terpakai dibukukan melalui Pendataan Iklan sebagai biaya operasional. Gunakan dana pesanan sebelum potongan iklan/top-up untuk dasar laba; jika data sudah memuat potongan tersebut, rekonsiliasi selisih dahulu agar tidak terhitung dua kali.</p>
            <button type="button" @click="inspectSettlement" :disabled="settlementBusy||!selectedMarketplaceId||!datesReady||!validSettlementPeriod" class="rounded-lg bg-indigo-600 px-4 py-2 font-semibold text-white disabled:bg-slate-300">{{settlementBusy?'Memproses…':'Periksa pesanan di Fashion OS'}}</button>
            <p v-if="settlementError" role="alert" class="whitespace-pre-line rounded-lg bg-red-50 p-3 text-sm text-red-700">{{settlementError}}</p>
            <p v-if="settlementMessage" class="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800">{{settlementMessage}}</p>
            <div v-if="settlementData" class="grid grid-cols-2 gap-3 sm:grid-cols-4 text-sm">
                <div class="rounded-lg bg-slate-50 p-3">Pesanan<br><b>{{settlementData.orders.length}}</b></div>
                <div class="rounded-lg bg-slate-50 p-3">Dana dari teks<br><b>{{formatCurrency(settlementData.total)}}</b></div>
                <div class="rounded-lg bg-slate-50 p-3">Pcs cocok<br><b>{{settlementRows.reduce((s,r)=>s+(r.qty||0),0)}}</b></div>
                <div class="rounded-lg bg-slate-50 p-3">Total HPP cocok<br><b>{{formatCurrency(settlementRows.reduce((s,r)=>s+(r.hpp||0),0))}}</b></div>
            </div>
            <div v-if="settlementRows.length" class="overflow-x-auto rounded-lg border">
                <table class="w-full min-w-[720px] text-left text-sm"><thead class="bg-slate-50"><tr><th class="p-3">No Pesanan</th><th class="p-3">Tanggal dana dilepas</th><th class="p-3">Produk / varian</th><th class="p-3">Qty</th><th class="p-3">HPP</th><th class="p-3">Dana dilepas</th><th class="p-3">Hasil</th></tr></thead>
                <tbody class="divide-y"><tr v-for="r in settlementRows" :key="r.orderId"><td class="p-3 font-mono">{{r.orderId}}</td><td class="p-3 whitespace-nowrap">{{r.releaseDate}}<small v-if="r.sourceDate&&r.sourceDate!==r.releaseDate" class="block text-amber-800">Asal {{r.sourceDate}}</small></td><td class="p-3"><div v-for="(i,k) in r.items||[]" :key="k">{{i.nama||i.sku}} · {{i.warna||i.color}} · {{i.ukuran||i.varian||i.variant}} × {{i.qty}}</div></td><td class="p-3">{{r.qty??'—'}}</td><td class="p-3">{{r.hpp==null?'—':formatCurrency(r.hpp)}}</td><td class="p-3">{{formatCurrency(r.net)}}</td><td class="p-3" :class="r.error?'text-red-700':'text-emerald-700'">{{r.error||(r.already?'Sudah tersimpan':'Cocok')}}</td></tr></tbody></table>
            </div>
            <p v-if="settlementData&&settlementRows.length&&!settlementRows.some(r=>r.error)" class="rounded-lg bg-slate-50 p-3 text-sm">Selisih dana dilepas − HPP: <b>{{formatCurrency(settlementData.total-settlementRows.reduce((s,r)=>s+(r.hpp||0),0))}}</b>. Belum termasuk biaya operasional lain.</p>
            <button type="button" @click="confirmSettlement" :disabled="!canConfirmSettlement" class="rounded-lg bg-emerald-600 px-5 py-3 font-bold text-white disabled:bg-slate-300">Konfirmasi pesanan berhasil &amp; simpan pencairan</button>
        </div>

        <div class="mt-5 rounded-2xl border border-red-100 bg-white p-5">
            <div class="flex flex-wrap items-center justify-between gap-3">
                <div><h3 class="font-bold text-slate-900">Pesanan belum terselesaikan</h3><p class="mt-1 text-sm text-slate-500">Kalender menandai tanggal pesanan yang masih menunggu konfirmasi dana.</p></div>
                <input type="search" v-model="pendingSearch" placeholder="Cari nomor di semua tanggal" class="min-w-64 rounded-lg border p-2 text-sm">
<button type="button" :disabled="pendingLoading" @click="loadPendingTransactions" class="text-sm font-bold text-indigo-700">Perbarui daftar</button>
<input type="month" v-model="calendarMonth" @change="selectFirstPendingDay" class="rounded-lg border border-slate-300 p-2 text-sm">
            </div>
            <div class="mt-4 grid grid-cols-7 gap-1 text-center text-xs font-semibold text-slate-500"><span v-for="day in weekDays" :key="day">{{ day }}</span></div>
            <div class="mt-1 grid grid-cols-7 gap-1">
                <button v-for="day in calendarDays" :key="day.key" type="button" @click="pendingSearch='';selectedPendingDay=day.key" :disabled="!day.key" class="min-h-12 rounded-lg border p-1 text-sm" :class="[day.inMonth ? 'border-slate-200 text-slate-800' : 'border-transparent text-slate-300', day.count ? 'bg-red-50 font-bold text-red-700' : 'bg-white', selectedPendingDay===day.key ? 'ring-2 ring-indigo-500' : '']">
                    <span>{{ day.number }}</span><span v-if="day.count" class="block text-[10px]">{{ day.count }} tertunda</span>
                </button>
            </div>
            <p v-if="pendingLoading" class="mt-3 text-sm text-slate-500">Memuat pesanan tertunda…</p>
            <div v-else class="mt-4">
                <h4 class="font-semibold text-slate-800">{{ pendingSearch.trim()?'Semua tanggal':(selectedPendingDay || 'Pilih tanggal') }} · {{ selectedPendingTransactions.length }} pesanan</h4>
                <div v-if="selectedPendingTransactions.length" class="mt-2 divide-y rounded-lg border border-slate-200">
                    <div v-for="tx in selectedPendingTransactions" :key="tx.id" class="flex flex-wrap items-center justify-between gap-3 p-3">
                        <div><p class="font-mono text-sm font-semibold">{{ tx.marketplaceOrderId || 'ID tidak tersedia' }}</p><p class="text-xs text-slate-500">{{ pendingDateKey(tx) }} · {{ tx.channel || tx.channelId }} · HPP {{ formatCurrency(transactionHpp(tx)) }}</p><p v-for="(item,index) in tx.items" :key="index" class="mt-1 text-xs text-slate-600">{{item.nama||item.sku}} · {{item.warna}} · {{item.ukuran||item.varian}} · {{item.qty}} pcs</p></div>
                        <div class="flex flex-wrap gap-2"><button type="button" class="rounded border border-amber-400 px-3 py-1 text-xs font-semibold text-amber-900 disabled:opacity-50" :disabled="!!cancelling||settlementBusy||!subscriptionActive||!tx.marketplaceOrderId" @click="cancelOrder(tx)">{{ cancelling===tx.id?'Memproses…':'Batalkan pesanan' }}</button><button type="button" :disabled="!!cancelling||settlementBusy" @click="markLost(tx.marketplaceOrderId, tx.channelId)" class="rounded border border-red-300 px-3 py-1 text-xs font-semibold text-red-700">Konfirmasi hilang</button></div>
                    </div>
                </div>
                <p v-else class="mt-2 text-sm text-slate-500">{{pendingSearch.trim()?'Nomor tidak ditemukan di daftar tertunda.':'Tidak ada pesanan tertunda pada tanggal ini.'}}</p>
                <p v-if="cancelError" role="alert" class="mt-3 text-sm text-red-700">{{cancelError}}</p>
<p v-if="resolutionMessage" class="mt-3 rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800">{{ resolutionMessage }}</p>
                <p class="mt-3 text-xs text-slate-500">Batalkan hanya pesanan yang belum diserahkan ke kurir. Retur dicatat melalui Penanganan Pesanan. Pesanan yang sudah diretur otomatis keluar dari daftar konfirmasi ini.</p>
            </div>
        </div>
    </section>
</template>

<script setup>
/* global defineProps, defineEmits */
import { computed, onMounted, onBeforeUnmount, ref, watch } from 'vue';

import { db, auth } from '../firebase.js';

import {isReturnedOrder} from '../order-return.js';
import {markSharedDirty} from '../shared-read-v4.js';
import { doc, runTransaction, getDocsFromServer, query, collection, where } from 'firebase/firestore';

const props = defineProps({
    platform: {type:String,required:true},
    userId: { type: String, default: '' },
    marketplaces: { type: Array, default: () => [] },
    subscriptionActive: { type: Boolean, default: true }
});
const emit = defineEmits(['completed','cancelled']);
const platformOf=value=>/shopee/i.test(value||'')?'shopee':/tiktok|tokopedia/i.test(value||'')?'tiktok':'';
const stores=computed(()=>props.marketplaces.filter(m=>(platformOf(m.platform)||platformOf(m.name))===props.platform));
function matchesPlatform(tx){
    const market=props.marketplaces.find(m=>String(m.id)===String(tx.channelId));
    return (platformOf(tx.platform)||platformOf(market?.platform)||platformOf(market?.name)||platformOf(tx.channel))===props.platform;
}
const cancelling=ref(''),cancelError=ref('');
async function cancelOrder(tx){
    if(cancelling.value||settlementBusy.value||!props.subscriptionActive||!matchesPlatform(tx))return;
    const uid=props.userId,user=auth.currentUser;
    if(!user||user.uid!==uid){cancelError.value='Silakan masuk kembali.';return;}
    const qty=(tx.items||[]).reduce((sum,item)=>sum+Number(item.qty),0);
    if(!window.confirm('Batalkan '+tx.marketplaceOrderId+' di Fashion OS dan kembalikan '+qty+' pcs ke inventaris?\nPastikan pesanan sudah batal di marketplace dan belum diserahkan ke kurir. Untuk paket yang kembali gunakan Penanganan Pesanan.'))return;
    cancelling.value=tx.id;cancelError.value='';resolutionMessage.value='';
    try{
        const token=await user.getIdToken();
        const response=await fetch('/api/confirm-marketplace-dispatch',{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify({action:'cancel_before_shipping',transactionId:tx.id,orderId:String(tx.marketplaceOrderId),channelId:String(tx.channelId||''),confirmUnshipped:true})});
        const result=await response.json();
        if(!response.ok)throw Error(result.message||'Pembatalan gagal.');
        if(uid!==props.userId)return;
        markSharedDirty('sales','products');
        pendingTransactions.value=pendingTransactions.value.filter(row=>row.id!==tx.id);
        settlementRows.value=[];
        emit('cancelled',{...result,transaction:{...tx,...result.transaction,tanggal:tx.tanggal}});
        resolutionMessage.value=result.alreadyCancelled?'Pesanan sudah dibatalkan. Stok tidak ditambah lagi.':'Pesanan '+tx.marketplaceOrderId+' dibatalkan. '+result.restoredQty+' pcs kembali ke inventaris.';
        await loadPendingTransactions();
    }catch(e){cancelError.value=e.message;}
    finally{cancelling.value='';}
}
const selectedMarketplaceId=ref('');
const dateOrder=ref('auto'),shiftToDay=ref(false);
const sharedDay=ref('');
const payoutPeriodStart=ref(localDateKey(new Date())),payoutPeriodEnd=ref(localDateKey(new Date()));
const payoutText=ref(''),settlementData=ref(null),settlementRows=ref([]),settlementBusy=ref(false),settlementError=ref(''),settlementMessage=ref(''),officialTotal=ref('');
const validSettlementPeriod=computed(()=>!!payoutPeriodStart.value&&!!payoutPeriodEnd.value&&payoutPeriodStart.value<=payoutPeriodEnd.value&&payoutPeriodEnd.value<=localDateKey(new Date()));
const canConfirmSettlement=computed(()=>!settlementBusy.value&&props.subscriptionActive&&validSettlementPeriod.value&&datesReady.value&&settlementRows.value.length===settlementData.value.orders.length&&!settlementRows.value.some(r=>r.error)&&officialTotal.value!==''&&Number(officialTotal.value)===settlementData.value.total);
watch([()=>props.userId],()=>{sharedDay.value='';settlementData.value=null;settlementRows.value=[];payoutText.value='';officialTotal.value='';settlementError.value='';settlementMessage.value='';});
watch([selectedMarketplaceId,payoutPeriodStart,payoutPeriodEnd,payoutText,dateOrder],()=>{shiftToDay.value=false;sharedDay.value='';settlementRows.value=[];settlementMessage.value='';officialTotal.value='';});
function releaseDay(raw,format,start,end,line){
 const match=raw.trim().match(/^(\d{1,4})[-/.](\d{1,2})[-/.](\d{1,4})(?:[ T]\d{1,2}:\d{2}(?::\d{2})?(?:\s*[AP]M)?)?$/i);
 const fail=msg=>{throw Error('Baris '+line+' · '+msg);};
 if(!match)fail('Gunakan tanggal dengan tahun empat angka.');
 const values=match.slice(1);
 const yearFirst=values[0].length===4;
 if(yearFirst=== (values[2].length===4))fail('Periksa posisi tahun.');
 const year=yearFirst?values.shift():values.pop();
 const options=(yearFirst?['ymd','ydm']:['dmy','mdy']).filter(f=>format==='auto'||format===f);
 const dates=new Set();
 for(const f of options){
    const [month,day]=f.indexOf('m')<f.indexOf('d')?values:[...values].reverse();
    const iso=year+'-'+month.padStart(2,'0')+'-'+day.padStart(2,'0');
    const d=new Date(iso+'T00:00:00Z');
    if(Number.isFinite(+d)&&d.toISOString().slice(0,10)===iso&&(!start||iso>=start)&&(!end||iso<=end))dates.add(iso);
 }
 if(!dates.size)fail('Periksa tanggal '+raw+', format dan periode pencairan.');
 if(dates.size>1)fail('Tanggal '+raw+' punya dua kemungkinan. Pilih urutan tanggal di atas.');
 return [...dates][0];
}


function parsePayoutText(source,platform,format,start,end,common='',move=false){
 const oneDay=start&&start===end;
 let outside=0;
 const orders=[],seen=new Map(),skuIds=new Set();let total=0,first=true,skipped=0,repeated=0,undated=0;
 const label=s=>String(s||'').toLowerCase().replace(/[^a-z]/g,'');
 let schema=null;
 for(const [index,line] of source.split(/\r\n?|\n/).entries()){
  const clean=line.replace(/[\u200B-\u200D\uFEFF]/g,'');
  if(!clean.trim())continue;
  const cells=clean.split('\t').map(v=>v.trim().replace(/^"(.*)"$/,'$1').trim());
  while(cells.length&&!cells[cells.length-1])cells.pop();
  if(!cells.length)continue;
  const fields=cells.length===1?cells[0].replace(/Rp\s+(?=\d)/i,'Rp').split(/\s+/):cells;
  const row=index+1;
  if(first){
   first=false;
   const names=fields.map(label);
   const id=names.findIndex(n=>['nopesanan','idpesanan','orderid','nomorpesanan'].includes(n));
   const amount=names.findIndex(n=>['danadilepas','totaldanadilepas','jumlahdanadilepas'].includes(n));
   if(id>=0&&amount>=0){
    const type=names.findIndex(n=>['lihatberdasarkan','tipe','jenis','type'].includes(n));
    const date=names.findIndex(n=>/^(tanggal|tgl|waktu|releasedate|payoutdate)/.test(n)&&!n.includes('pesanan'));
    if(type<0&&id>0&&amount>0)throw Error('Sertakan judul Lihat berdasarkan untuk kolom Order dan SKU.');
    schema={id,amount,type,date:date<0&&fields.length===2+(type>=0?1:0)?fields.length:date};
    continue;
   }
   const typed=/^(order|sku)$/i.test(fields[0]);
   schema=typed?{type:0,id:1,amount:2,date:3}:{type:-1,id:0,amount:1,date:2};
  }
  const {type,id:ix,amount:ax,date:dx}=schema;
  const id=(fields[ix]||'').replace(/^'/,'');
  const amount=fields[ax]||'',rawDay=fields[dx]||'';
  const kind=type>=0?label(fields[type]):'order';
  if(!id&&!amount&&(type<0||!kind))continue;
  if(kind==='sku'){skipped++;if(id)skuIds.add(id.toUpperCase());continue;}
  if(kind!=='order'||!/^[a-z0-9_-]{1,120}$/i.test(id)||/^\d+e[+-]?\d+$/i.test(id))throw Error('Baris '+row+' perlu nomor pesanan utuh. Untuk data Order dan SKU, salin juga kolom Lihat berdasarkan.');
  const raw=amount.replace(/^Rp\.?\s*/i,'').replace(/,00$/,'');
  if(!/^(?:\d+|\d{1,3}(?:\.\d{3})+|\d{1,3}(?:,\d{3})+)$/.test(raw))throw Error('Periksa dana pada baris '+row+'. Gunakan rupiah bulat, misalnya 120.000.');
  const net=Number(raw.replace(/[.,]/g,''));
  let original=common;
  if(rawDay){
   try{original=releaseDay(rawDay,format,start,end,row);}
   catch(error){
    if(!oneDay)throw error;
    original=releaseDay(rawDay,format,'','',row);
    if(original>start)throw error;
   }
  }
  const earlier=oneDay&&original&&original<start;
  const releaseDate=earlier&&move?start:original;
  const key=id.toUpperCase(),prior=seen.get(key);
  if(prior){
    if(prior.net!==net||prior.releaseDate!==releaseDate||prior.sourceDate!==original)throw Error('Baris '+row+' · '+id+' memiliki dana atau tanggal berbeda. Salin kolom Lihat berdasarkan agar rincian SKU bisa dipisahkan.');
    repeated++;continue;
  }
  if(!rawDay)undated++;
  if(!Number.isSafeInteger(total+net))throw Error('Jumlah dana terlalu besar.');
  if(earlier)outside++;
  const order={orderId:id,net,releaseDate,sourceDate:original};seen.set(key,order);total+=net;orders.push(order);
 }
 for(const id of skuIds)if(!seen.has(id))throw Error('SKU '+id+' tidak memiliki baris Order. Salin juga baris Order untuk nomor ini.');
 if(!orders.length||orders.length>400)throw Error('Tempel 1 sampai 400 pesanan untuk satu periode.');
 return {orders,total,platform,skipped,repeated,undated,outside,originalDates:[...new Set(orders.filter(o=>o.sourceDate&&o.sourceDate<start).map(o=>o.sourceDate.split('-').reverse().join('/')))].join(', ')};
}
const datesReady=computed(()=>!!settlementData.value&&settlementData.value.orders.every(o=>o.releaseDate&&o.releaseDate>=payoutPeriodStart.value&&o.releaseDate<=payoutPeriodEnd.value));
watch(payoutText,()=>{sharedDay.value='';},{flush:'sync'});
watch([payoutText,dateOrder,payoutPeriodStart,payoutPeriodEnd,sharedDay,shiftToDay],([value,format,start,end,common,move])=>{
 settlementData.value=null;settlementRows.value=[];settlementError.value='';settlementMessage.value='';officialTotal.value='';
 if(!value.trim())return;
 try{settlementData.value=parsePayoutText(value,props.platform,format,start,end,common,move);}
 catch(error){settlementError.value=error.message;}
},{flush:'sync'});
async function settlementRequest(action){
 const user=auth.currentUser;if(!user||user.uid!==props.userId)throw Error('Silakan masuk kembali.');
 const token=await user.getIdToken();
 const response=await fetch('/api/confirm-marketplace-dispatch',{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify({action,platform:settlementData.value.platform,channelId:String(selectedMarketplaceId.value),start:payoutPeriodStart.value,end:payoutPeriodEnd.value,orders:settlementData.value.orders,officialTotal:officialTotal.value})});
 const result=await response.json();if(!response.ok)throw Error(result.message||'Pencairan gagal diproses.');return result;
}
async function inspectSettlement(){
 if(settlementBusy.value||!datesReady.value||!validSettlementPeriod.value)return;
 settlementBusy.value=true;settlementRows.value=[];settlementError.value='';settlementMessage.value='';
 try{const r=await settlementRequest('settlement_check');settlementRows.value=r.rows.map((row,index)=>({...row,sourceDate:settlementData.value.orders[index]?.sourceDate})); if(r.rows.some(x=>x.error))settlementError.value='Perbaiki pesanan yang belum cocok sebelum menyimpan.';}catch(e){settlementError.value=e.message;}finally{settlementBusy.value=false;}
}
async function confirmSettlement(){
 if(!canConfirmSettlement.value)return;
 settlementBusy.value=true;settlementError.value='';settlementMessage.value='';
 try{const r=await settlementRequest('settlement_confirm');const transactions=r.transactions.map(t=>({...t,tanggalPencairan:new Date(t.tanggalPencairan)}));const record={...r.keuanganRecord,tanggal:new Date(r.keuanganRecord.tanggal)};markSharedDirty('sales','finance');emit('completed',{transactions,financeUpdate:true,keuanganRecord:record});settlementMessage.value=r.count+' pesanan terkonfirmasi. Total pencairan '+formatCurrency(r.total)+' tersimpan satu kali; stok tetap.';settlementRows.value=settlementRows.value.map(x=>({...x,already:true}));await loadPendingTransactions();}catch(e){settlementError.value=e.message;}finally{settlementBusy.value=false;}
}
const pendingTransactions = ref([]);
const pendingLoading = ref(false);
const resolutionMessage = ref('');
const calendarMonth = ref(localDateKey(new Date()).slice(0, 7));
const selectedPendingDay = ref(localDateKey(new Date()));
const weekDays = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'];
const calendarDays = computed(() => {
    const [year, month] = calendarMonth.value.split('-').map(Number);
    if (!year || !month) return [];
    const first = new Date(year, month - 1, 1);
    const offset = first.getDay();
    const start = new Date(year, month - 1, 1 - offset);
    const counts = new Map();
    pendingTransactions.value.forEach(tx => {
        const key = pendingDateKey(tx);
        if (key) counts.set(key, (counts.get(key) || 0) + 1);
    });
    return Array.from({ length: 42 }, (_, index) => {
        const date = new Date(start.getFullYear(), start.getMonth(), start.getDate() + index);
        const key = localDateKey(date);
        return { key, number: date.getDate(), inMonth: date.getMonth() === month - 1, count: counts.get(key) || 0 };
    });
});
const pendingSearch=ref('');
const selectedPendingTransactions = computed(() => pendingTransactions.value.filter(tx => pendingSearch.value.trim()?String(tx.marketplaceOrderId||'').toUpperCase().includes(pendingSearch.value.trim().toUpperCase()):pendingDateKey(tx) === selectedPendingDay.value));
const text = value => String(value ?? '').trim();
const norm = value => text(value).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');
function localDateKey(date) { const y = date.getFullYear(); const m = String(date.getMonth() + 1).padStart(2, '0'); const d = String(date.getDate()).padStart(2, '0'); return y + '-' + m + '-' + d; }
function pendingDateKey(tx) {
    if(typeof tx.tanggalPesanan==='string'&&/^\d{4}-\d{2}-\d{2}/.test(tx.tanggalPesanan))return tx.tanggalPesanan.slice(0,10);
    const value = tx.tanggalPesanan || tx.tanggalTerkirim || tx.tanggal || tx.createdAt;
    const date = value?.toDate ? value.toDate() : value instanceof Date ? value : value?.seconds ? new Date(value.seconds * 1000) : value ? new Date(value) : null;
    return date && !Number.isNaN(date.getTime()) ? localDateKey(date) : '';
}
function transactionHpp(tx) {
    return Number(tx.totalHpp) || (tx.items || []).reduce((sum, item) => sum + (Number(item.hpp) || 0) * (Number(item.qty) || 0), 0);
}
function applyPendingSnapshot(all) {
    pendingTransactions.value=all.filter(tx=>matchesPlatform(tx)&&!tx.tanggalPencairan&&!tx.tanggalDanaDilepas&&!tx.deleted&&!tx.isDeleted&&!tx.konfirmasiSuksesCairManual&&!isReturnedOrder(tx)&&![tx.status,tx.orderOutcome,tx.statusDataMarketplace].some(v=>['cancelled','canceled','batal','dibatalkan','hilang','lost','deleted','sudahcair','idsuksesterkonfirmasi'].includes(norm(v)))&&['','belumcair','waiting'].includes(norm(tx.statusPencairan))).sort((a,b)=>(pendingDateKey(a)||'').localeCompare(pendingDateKey(b)||''));
    if(!pendingSearch.value.trim()&&!selectedPendingTransactions.value.length){const first=pendingTransactions.value.map(pendingDateKey).find(key=>key.startsWith(calendarMonth.value));if(first)selectedPendingDay.value=first;}
}
let pendingGeneration=0;
async function loadPendingTransactions() {
    const uid=props.userId,g=++pendingGeneration;
    if(!uid){pendingTransactions.value=[];return;}
    pendingLoading.value=true;
    try{const result=await getDocsFromServer(query(collection(db,'transactions'),where('userId','==',uid)));
        const rows=result.docs.map(d=>({...d.data(),id:d.id}));if(g===pendingGeneration&&uid===props.userId)applyPendingSnapshot(rows);}
    catch(error){if(g===pendingGeneration)resolutionMessage.value=error.message||'Pesanan belum dapat dimuat.';}
    finally{if(g===pendingGeneration)pendingLoading.value=false;}
}
function onPendingFocus(){if(!document.hidden)void loadPendingTransactions();}
watch([()=>props.userId,()=>props.platform],()=>{pendingSearch.value='';pendingTransactions.value=[];void loadPendingTransactions();});
onBeforeUnmount(()=>{pendingGeneration++;window.removeEventListener('focus',onPendingFocus);document.removeEventListener('visibilitychange',onPendingFocus);});
function selectFirstPendingDay() {
    pendingSearch.value='';
    const first = pendingTransactions.value.map(pendingDateKey).find(key => key.startsWith(calendarMonth.value));
    selectedPendingDay.value = first || calendarMonth.value + '-01';
}
async function markLost(orderId, channelId) {
    if (!window.confirm('Konfirmasi barang hilang? Fashion OS akan menutup status tertunda dan mencatat HPP sebagai pengeluaran. Pastikan kamu sudah melacak pesanan ini di marketplace.')) return;
    try {
        const txs = pendingTransactions.value.filter(tx => norm(tx.marketplaceOrderId) === norm(orderId) && norm(tx.channelId) === norm(channelId));
        const hpp = txs.reduce((sum, tx) => sum + transactionHpp(tx), 0);
        if (!txs.length || hpp <= 0) throw new Error('Transaksi tidak ditemukan atau HPP belum diisi. Lengkapi HPP sebelum mencatat barang hilang.');
        await runTransaction(db,async transaction=>{
            const refs=txs.map(tx=>doc(db,'transactions',tx.id));
            const fresh=await Promise.all(refs.map(ref=>transaction.get(ref)));
            for(let i=0;i<fresh.length;i++){
                const t=fresh[i].data();
                if(!t||t.userId!==props.userId||norm(t.marketplaceOrderId)!==norm(orderId)||norm(t.channelId)!==norm(channelId)||isReturnedOrder(t)||!['','belumcair','waiting'].includes(norm(t.statusPencairan))||transactionHpp(t)!==transactionHpp(txs[i]))throw Error('Status pesanan berubah. Muat ulang sebelum mencatat barang hilang.');
            }
            for(let i=0;i<txs.length;i++){
                const tx=txs[i];
                transaction.update(refs[i],{statusPencairan:'Barang Hilang',statusDataMarketplace:'hilang',barangHilangDikonfirmasiManual:true});
                transaction.set(doc(db,'keuangan','marketplace-loss-'+tx.id),{
                    userId:props.userId,jenis:'pengeluaran',kategori:'Kerugian Barang Marketplace',tipeBiaya:'operasional',jumlah:transactionHpp(tx),amount:transactionHpp(tx),
                    tanggal:new Date(),channel:tx.channel||'',channelId:tx.channelId||'',marketplaceOrderId:orderId,transactionId:tx.id,sumber:'marketplace_order_loss',catatan:'Barang hilang. HPP dicatat sebagai pengeluaran.'
                },{merge:true});
            }
        });
        markSharedDirty('sales','finance');
        resolutionMessage.value = 'Pesanan ' + orderId + ' ditandai hilang. Pengeluaran HPP ' + formatCurrency(hpp) + ' sudah dicatat.'; await loadPendingTransactions();
    } catch (error) { resolutionMessage.value = error?.message || 'Pencatatan barang hilang gagal.'; }
}
onMounted(()=>{void loadPendingTransactions();window.addEventListener('focus',onPendingFocus);document.addEventListener('visibilitychange',onPendingFocus);});

function formatCurrency(value) {
    return new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 }).format(Number(value) || 0);
}
</script>
