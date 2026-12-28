<template>
<main class="sales-report">
 <header class="flex flex-wrap items-end justify-between gap-3">
  <div><p class="text-indigo-700 font-semibold text-xs uppercase tracking-widest">Penjualan</p>
   <h1 class="text-2xl font-bold mt-1">Laporan Transaksi</h1>
   <p class="mt-1">Marketplace mengikuti tanggal kirim. Penjualan langsung mengikuti tanggal pembelian.</p>
  </div>
  <div class="flex flex-wrap items-end gap-2">
   <label>Tahun<select v-model.number="year"><option v-for="n in years" :key="n" :value="n">{{n}}</option></select></label>
   <label>Toko atau kanal<select v-model="channel"><option value="">Semua kanal</option><option v-for="[key,name] in data.channels" :key="key" :value="key">{{name}}</option></select></label>
   <button :disabled="busy" @click="reload">Perbarui</button>
  </div>
 </header>
 <p v-if="busy" role="status" class="box">Memuat transaksi dan pencairan…</p>
 <div v-else-if="error" role="alert" class="box text-rose-700">{{error}}</div>
 <template v-else>
  <div class="grid grid-cols-2 gap-3 lg:grid-cols-4">
   <article v-for="[label,value,note] in cards" :key="label" class="box">
    <p>{{label}}</p><strong class="block my-1 text-base sm:text-xl">{{value}}</strong><small>{{note}}</small>
   </article>
  </div>
  <section v-if="alerts.length" class="box text-amber-900">
   <h2>Catatan perhitungan</h2><p v-for="a in alerts" :key="a">{{a}}</p>
   <details v-if="report.issues.length"><summary>Nomor pesanan terkait ({{report.issues.length}})</summary>
    <div v-for="(e,i) in report.issues.slice(0,show)" :key="i" class="row">{{e.day}} · {{e.name}} · {{e.id}} · {{e.reason}}</div>
    <button v-if="report.issues.length>show" @click="show+=25">Tampilkan lagi</button>
   </details>
  </section>
  <div class="grid gap-4 lg:grid-cols-5">
   <section class="box min-w-0 lg:col-span-3">
    <div class="flex flex-wrap items-center justify-between gap-2"><h2>Perkembangan bulanan</h2>
     <select aria-label="Ukuran grafik" v-model="metric"><option value="omzet">Omzet</option><option value="totalQty">Pcs aktif</option><option value="totalOrders">Pesanan</option></select>
    </div>
    <p v-if="!total.totalOrders">Belum ada pesanan pada pilihan ini.</p>
    <div class="bars">
     <button v-for="(m,i) in period" :key="i" :aria-pressed="selected===i" @click="selected=i" :title="months[i]+' · '+val(m[metric])" :aria-label="months[i]+' '+val(m[metric])">
      <span :style="{height:Math.max(2,106*m[metric]/peak)+'px'}"></span>{{months[i].slice(0,3)}}
     </button>
    </div>
    <div class="rounded-xl bg-indigo-50 p-3"><strong>{{months[selected]}} {{year}} · {{val(period[selected][metric])}}</strong>
     <p>{{change(period[selected][metric],priorMonth[metric])}} dibanding {{months[(selected+11)%12]}} {{selected?year:year-1}}</p>
     <small v-if="year===current&&selected===last">Bulan berjalan dibandingkan dengan satu bulan penuh sebelumnya.</small>
    </div>
    <p class="mt-3">{{change(total[metric],report.previous[metric])}} dibanding periode yang sama tahun {{year-1}}.</p>
   </section>
   <section class="box min-w-0 lg:col-span-2">
    <h2>Kontribusi omzet · {{year}}</h2>
    <p v-if="!report.shops.length">Belum ada penjualan.</p>
    <div class="max-h-72 overflow-auto">
     <div v-for="s in report.shops" :key="s.id" class="row">
      <div class="flex flex-wrap justify-between gap-1"><b>{{s.name}}</b><span>{{rp(s.omzet)}} · {{percent(s.omzet,total.omzet)}}</span></div>
      <div class="track"><div :style="{width:(total.omzet?100*s.omzet/total.omzet:0)+'%'}"></div></div>
      <small>{{num(s.totalOrders)}} pesanan · {{num(s.totalQty)}} pcs aktif</small>
     </div>
    </div>
   </section>
  </div>
  <section class="box">
   <h2>Rincian per bulan</h2>
   <p>Pesanan tercatat mencakup seluruh status. Pcs, omzet, dan HPP aktif tidak memasukkan retur, hilang, batal, atau salinan yang bertentangan.</p>
   <div class="overflow-x-auto">
    <table><thead><tr><th>Bulan</th><th v-for="[k,label] in columns" :key="k">{{label}}</th></tr></thead>
     <tbody><tr v-for="(m,i) in period" :key="i" :class="{chosen:i===selected}" @click="selected=i"><th>{{months[i]}}</th>
      <td v-for="[k,,money] in columns" :key="k">{{money?rp(m[k]):num(m[k])}}</td>
     </tr></tbody>
     <tfoot><tr><th>Total {{year}}</th><td v-for="[k,,money] in columns" :key="k">{{money?rp(total[k]):num(total[k])}}</td></tr></tfoot>
    </table>
   </div>
   <small>HPP belum tuntas mencakup pesanan belum cair dan status yang perlu ditinjau. Status mengikuti perkembangan terbaru.</small>
  </section>
  <div class="grid gap-4 md:grid-cols-2">
   <section v-for="[k,label] in ranks" :key="k" class="box min-w-0">
    <h2>{{label}} · {{year}}</h2>
    <p v-if="!report[k].length">Belum ada rincian produk aktif.</p>
    <div v-for="([name,qty],i) in report[k]" :key="name" class="row flex justify-between gap-3">
     <span>{{i+1}}. {{name}}</span><b class="whitespace-nowrap">{{num(qty)}} pcs</b>
    </div>
   </section>
  </div>
  <section class="box">
   <h2>Pencairan dibanding Laporan Keuangan · {{year}}</h2>
   <p>Berdasarkan tanggal dana cair, termasuk pesanan dari tahun sebelumnya. Ongkir penjualan langsung dipisahkan dari omzet produk.</p>
   <p v-if="financeError" class="text-amber-800">Data keuangan belum termuat. Pilih Perbarui untuk mencoba lagi.</p>
   <template v-else>
    <div class="grid gap-3 mt-3 sm:grid-cols-3">
     <div>Dana dari {{rec.count}} pesanan<strong class="block">{{rp(rec.receipts)}}</strong></div>
     <div>Dana di pembukuan<strong class="block">{{rp(rec.book)}}</strong></div>
     <div>Selisih<strong class="block">{{rec.missing||rec.conflicts?'Belum lengkap':rp(rec.delta)}}</strong></div>
    </div>
    <p v-if="rec.deductions" class="mt-3 rounded-lg bg-slate-50 p-3">Potongan marketplace <b class="text-rose-700">−{{rp(rec.deductions)}}</b> · Dana setelah potongan <b>{{rp(rec.receipts-rec.deductions)}}</b>. Potongan sudah masuk biaya operasional.</p>
    <p class="mt-2" :class="rec.missing||rec.conflicts||rec.differences.length?'text-amber-800':'text-emerald-800'">{{rec.missing||rec.conflicts?'Ada tanggal, nominal, atau nomor pesanan yang belum konsisten.':rec.differences.length?'Ada selisih per kanal atau bulan.':'Total pencairan yang tercatat sama.'}}</p>
    <p v-for="(d,i) in rec.differences" :key="i" class="text-amber-800">{{d.month}} · {{d.name}} · {{rp(d.delta)}}</p>
    <small>Jika ringkasan pencairan toko belum ada, pembukuan memakai rincian pesanan yang sama. Perbandingan ini tidak memverifikasi mutasi bank.</small>
   </template>
  </section>
 </template>
</main>
</template>
<script setup>
/* global defineProps */
import {computed,ref,shallowRef,watch,onMounted} from 'vue';
import {loadSalesV4,loadFinanceV4} from '../shared-read-v4.js';
import {reportDate} from '../reporting.js';
import engine from '../../server/transaction-report.cjs';
const props=defineProps({userId:String,stores:Array});
const today=ref(reportDate(new Date())),current=computed(()=>Number(today.value.slice(0,4)));
const year=ref(current.value),channel=ref(''),busy=ref(true),error=ref(''),financeError=ref(false);
const sales=shallowRef([]),finance=shallowRef([]),metric=ref('omzet'),show=ref(25);
const months='Januari Februari Maret April Mei Juni Juli Agustus September Oktober November Desember'.split(' ');
const ranks=[['models','10 model terlaris'],['variants','10 kombinasi model, warna dan ukuran']];
const columns=[['totalOrders','Pesanan'],['totalQty','Pcs aktif'],['omzet','Omzet produk',true],['totalHpp','HPP aktif',true],['successfulOrders','Sudah cair'],['pendingOrders','Belum cair'],['pendingHpp','HPP belum tuntas',true],['returnedOrders','Retur'],['lostOrders','Hilang'],['cancelledOrders','Batal'],['reviewOrders','Perlu cek']];
const data=computed(()=>engine.index(sales.value,props.stores));
const years=computed(()=>[...new Set([current.value,current.value-1,...data.value.years])].filter(y=>y>0&&y<=current.value).sort((a,b)=>b-a));
const report=computed(()=>engine.analyze(data.value,finance.value,year.value,channel.value,today.value));
const total=computed(()=>report.value.total),rec=computed(()=>report.value.reconciliation);
const last=computed(()=>year.value===current.value?Number(today.value.slice(5,7))-1:11);
const selected=ref(last.value),period=computed(()=>report.value.months.slice(0,last.value+1));
watch([year,channel,last],()=>{selected.value=last.value;show.value=25;},{flush:'sync'});
const priorMonth=computed(()=>selected.value?period.value[selected.value-1]:report.value.december);
const peak=computed(()=>Math.max(1,...period.value.map(r=>r[metric.value])));
const num=n=>n.toLocaleString('id-ID'),rp=n=>'Rp '+num(n);
const percent=(a,b)=>b?(100*a/b).toLocaleString('id-ID',{maximumFractionDigits:1})+'%':'—';
const val=n=>metric.value==='omzet'?rp(n):num(n)+(metric.value==='totalQty'?' pcs':' pesanan');
const change=(a,b)=>!b?'Belum ada nilai pembanding':a===b?'Sama':(a>b?'Naik ':'Turun ')+val(Math.abs(a-b))+(b?' ('+percent(Math.abs(a-b),b)+')':'');
const cards=computed(()=>{
 const t=total.value;
 return [['Pesanan tercatat',num(t.totalOrders),num(t.active)+' pesanan aktif'],['Pcs aktif',num(t.totalQty),'HPP '+rp(t.totalHpp)],['Omzet produk',rp(t.omzet),'Termasuk pesanan belum cair'],['Sudah cair',num(t.successfulOrders),percent(t.successfulOrders,t.totalOrders)+' dari pesanan tercatat'],
 ['Belum cair',num(t.pendingOrders),'HPP belum tuntas '+rp(t.pendingHpp)],['Retur',num(t.returnedOrders),percent(t.returnedOrders,t.totalOrders)+' dari pesanan tercatat'],['Batal atau hilang',num(t.cancelledOrders+t.lostOrders),num(t.cancelledOrders)+' batal · '+num(t.lostOrders)+' hilang'],['Perlu cek',num(t.reviewOrders),num(t.copies)+' salinan tidak dihitung ulang']];
});
const alerts=computed(()=>{
 const t=total.value;
 return [t.copies&&t.copies+' salinan tidak dihitung ulang. Identitas pesanan mengikuti toko dan nomor pesanan.',t.conflicts&&t.conflicts+' nomor memiliki isi berbeda. Nilai dan pcs tidak dimasukkan.',t.missingPriceOrders&&t.missingPriceOrders+' pesanan tanpa harga lengkap. Omzet masih sebagian.',t.missingHpp&&t.missingHpp+' pesanan dengan HPP belum lengkap. HPP masih sebagian.',report.value.unplaced&&report.value.unplaced+' catatan tanpa tanggal valid di luar rekap tahunan.',t.reviewOrders>t.conflicts&&'Ada status yang belum selaras.'].filter(Boolean);
});
async function reload(){
 busy.value=true;error.value='';financeError.value=false;
 try{
  const [s,f]=await Promise.allSettled([loadSalesV4(props.userId),loadFinanceV4(props.userId)]);
  if(s.status==='rejected')throw s.reason;
  sales.value=s.value;financeError.value=f.status==='rejected';finance.value=f.value||[];
  today.value=reportDate(new Date());
  if(!years.value.includes(year.value))year.value=current.value;
  if(channel.value&&!data.value.channels.some(([id])=>id===channel.value))channel.value='';
 }catch{error.value='Data transaksi belum dapat dimuat. Pilih Perbarui untuk mencoba lagi.';}
 finally{busy.value=false;}
}
onMounted(reload);
</script>
<style scoped>
.sales-report{max-width:1320px;margin:auto;padding:clamp(12px,2vw,28px);font-size:14px;color:#16263c;display:grid;gap:16px;grid-template-columns:minmax(0,1fr)}
.box{background:white;border:1px solid #dfe6f0;border-radius:16px;padding:16px;overflow-wrap:anywhere;box-shadow:0 3px 10px #16315405}
h2{font-size:16px;font-weight:700;margin-bottom:6px}
p,small,label{font-size:13px;line-height:1.55}small,label{color:#53657a}label{font-weight:600}
select,button{border:1px solid #d1dbea;border-radius:9px;display:block;max-width:100%;background:white;color:#172b47;padding:9px;font-weight:600}
header button{background:#4338ca;color:white}header select{max-width:180px}
.row{border-top:1px solid #edf1f7;padding:10px 0}
.track{height:6px;border-radius:6px;background:#eef2ff;margin:6px 0}.track div{height:100%;border-radius:6px;background:#4f46e5}
.bars{display:flex;gap:3px;align-items:end;margin:18px 0 10px}
.bars button{display:flex;align-items:center;justify-content:end;flex-direction:column;gap:7px;font-size:clamp(9px,1.2vw,12px);background:none;border:0;padding:0;flex:1;min-width:0;height:132px}
.bars span{width:70%;max-width:34px;background:#a5b4fc;border-radius:5px 5px 1px 1px}
.bars button[aria-pressed=true] span,.bars button:hover span{background:#4338ca}
table{min-width:100%;font-size:13px;white-space:nowrap;margin:14px 0}td,th{padding:12px;text-align:right;border-bottom:1px solid #e8edf3}th:first-child{position:sticky;left:0;text-align:left;background:#fff}thead,tfoot{background:#f1f5f9;font-weight:bold}.chosen,.chosen th{background:#eef2ff}tbody tr{cursor:pointer}summary{color:#4338ca;cursor:pointer}
</style>
