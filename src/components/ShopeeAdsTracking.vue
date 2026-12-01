<template>
<section class="mx-auto max-w-7xl space-y-5 p-4 sm:p-8">
  <header><h2 class="text-2xl font-bold text-slate-800">Pendataan Iklan {{brand}}</h2><p class="text-sm text-slate-500">Catat biaya iklan; pcs, omzet produk dan HPP otomatis dari pesanan yang dikonfirmasi dikirim.</p></header>
  <p v-if="error" role="alert" class="rounded-lg bg-red-50 p-3 text-red-800 whitespace-pre-line">{{error}}</p>
  <p v-if="message" role="status" class="rounded-lg bg-emerald-50 p-3 text-emerald-800">{{message}}</p>
  <div class="grid gap-3 rounded-xl border bg-white p-4 sm:grid-cols-3">
    <label>Toko<button type="button" class="help-btn" aria-label="Bantuan Toko" @click.stop.prevent="openHelp('shop')">?</button><select v-model="channel" class="field" :disabled="busy"><option value="">Pilih {{brand}}</option><option v-for="c in channels" :key="c.id" :value="c.id">{{c.name}}</option></select></label>
    <label>Model<button type="button" class="help-btn" aria-label="Bantuan Model" @click.stop.prevent="openHelp('model')">?</button><select v-model="model" class="field" :disabled="busy"><option value="">Pilih model</option><option v-for="m in models" :key="m">{{m}}</option></select></label>
    <label>Tanggal<button type="button" class="help-btn" aria-label="Bantuan Tanggal" @click.stop.prevent="openHelp('date')">?</button><input v-model="date" type="date" :max="today" class="field" :disabled="busy"></label>
  </div>
  <p v-if="busy" role="status">Memuat…</p>
  <p v-else-if="!channels.length">Tambahkan channel {{brand}} di Pengaturan.</p>
  <p v-else-if="!models.length">Tambahkan model produk di Pengaturan.</p>
  <p v-else-if="!channel||!model" class="rounded-xl border border-dashed border-slate-300 bg-white p-6 text-center text-sm text-slate-500">Pilih toko dan model terlebih dahulu untuk melihat catatan dan evaluasi iklan.</p>
  <template v-if="data">
    <div class="grid grid-cols-2 gap-3 lg:grid-cols-4">
      <article class="panel"><small>Total pcs kumulatif<button type="button" class="help-btn" aria-label="Bantuan Total pcs kumulatif" @click.stop.prevent="openHelp('total')">?</button></small><strong>{{Number(data.cumulative||0).toLocaleString('id-ID')}} pcs</strong></article>
      <article class="panel"><small>Pcs tanggal ini<button type="button" class="help-btn" aria-label="Bantuan Pcs tanggal ini" @click.stop.prevent="openHelp('qty')">?</button></small><strong>{{day.qty}}</strong><small>{{count(day.orderCount)}} pesanan · {{day.pendingQty}} pcs belum cair · {{day.settledQty}} pcs cair</small></article>
      <article class="panel"><small>Omzet produk<button type="button" class="help-btn" aria-label="Bantuan Omzet produk" @click.stop.prevent="openHelp('revenue')">?</button></small><strong>{{rp(day.omzet)}}</strong><small>HPP {{rp(day.hpp)}}</small></article>
      <article class="panel"><small>Biaya iklan / pcs<button type="button" class="help-btn" aria-label="Bantuan Biaya iklan / pcs" @click.stop.prevent="openHelp('cpa')">?</button></small><strong>{{day.logged&&day.qty?rp(day.spend/day.qty):'—'}}</strong><small>Biaya/pesanan: {{rp(day.cpo)}}<button type="button" class="help-btn" aria-label="Bantuan Biaya iklan / pesanan" @click.stop.prevent="openHelp('cpo')">?</button></small><small>Omzet / iklan: {{day.logged&&day.spend&&day.omzet!==null?(day.omzet/day.spend).toFixed(2):'—'}}<button type="button" class="help-btn" aria-label="Bantuan Omzet / iklan" @click.stop.prevent="openHelp('ratio')">?</button></small></article>
    </div>
    <p class="text-xs text-slate-500">Omzet setelah diskon produk, sebelum voucher pesanan dan biaya marketplace. Penjualan organik dan iklan digabung, bukan atribusi ROAS/ROI platform. Tanggal hari ini belum masuk evaluasi 7 hari penuh.</p>
    <p v-if="day.proxyQty||day.unresolved||day.missingPriceQty" class="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">Ada data tanggal, retur, harga atau rincian penghasilan yang belum lengkap. Jangan anggap omzet/laba kosong sebagai nol.</p>
    <div class="grid gap-4 lg:grid-cols-2">
      <form class="panel space-y-3" @submit.prevent="save">
        <h3 class="font-bold text-lg">Catatan iklan harian<button type="button" class="help-btn" aria-label="Bantuan Catatan iklan harian" @click.stop.prevent="openHelp('daily')">?</button></h3>
        <label>Biaya iklan terpakai (Rp)<button type="button" class="help-btn" aria-label="Bantuan Biaya iklan terpakai" @click.stop.prevent="openHelp('spend')">?</button><input v-model.number="form.spend" class="field" type="number" min="0" step="1" required placeholder="Contoh 25000"></label>
        <label>Kondisi iklan<button type="button" class="help-btn" aria-label="Bantuan Kondisi iklan" @click.stop.prevent="openHelp('condition')">?</button><select v-model="form.condition" class="field" required><option value="">Pilih kondisi</option><option v-for="c in data.conditions.filter(c=>platform==='shopee'||c!=='Tambahan tidak jalan')" :key="c">{{c}}</option></select></label>
        <details :open="!day.logged && form.settings.roas==null"><summary class="cursor-pointer font-semibold">Pengaturan (isi awal / jika berubah)<button type="button" class="help-btn" aria-label="Bantuan Pengaturan iklan" @click.stop.prevent="openHelp('settings')">?</button></summary>
          <div class="grid gap-3 mt-3 sm:grid-cols-2">
            <label v-if="platform==='shopee'">Budget awal<button type="button" class="help-btn" aria-label="Bantuan Budget awal" @click.stop.prevent="openHelp('base')">?</button><input v-model.number="form.settings.base" class="field" type="number" min="1" required></label>
            <label>{{platform==='shopee'?'Batas harian':'Anggaran harian GMV Max'}}<button type="button" class="help-btn" aria-label="Bantuan Batas harian / anggaran GMV Max" @click.stop.prevent="openHelp('cap')">?</button><input v-model.number="form.settings.cap" class="field" type="number" min="1" required></label>
            <label v-if="platform==='tiktok'">Mode GMV Max<button type="button" class="help-btn" aria-label="Bantuan Mode GMV Max" @click.stop.prevent="openHelp('mode')">?</button><select v-model="form.settings.mode" class="field"><option value="target">Target ROI</option><option value="max">Max Delivery</option></select></label>
            <label v-if="platform==='shopee'||form.settings.mode!=='max'">{{platform==='shopee'?'Target ROAS':'Target ROI'}}<button type="button" class="help-btn" aria-label="Bantuan Target ROAS / ROI" @click.stop.prevent="openHelp('target')">?</button><input v-model.number="form.settings.roas" class="field" type="number" min="0.01" step="0.01"></label>
            <div class="rounded-lg bg-slate-50 p-3"><p class="font-semibold">Fase produk (otomatis)<button type="button" class="help-btn" aria-label="Bantuan Fase produk otomatis" @click.stop.prevent="openHelp('phase')">?</button></p><p class="text-sm">{{data.analysis.phase}}</p><p class="text-xs text-slate-500 mt-1">Tidak perlu dipilih. Sistem mendeteksi fase dari riwayat dan jumlah penjualan.</p></div>
            <label>Batas biaya tes produk baru<button type="button" class="help-btn" aria-label="Bantuan Batas biaya tes produk baru" @click.stop.prevent="openHelp('test')">?</button><input v-model.number="form.settings.maxTest" class="field" type="number" min="1" required></label>
            <label>Batas rugi aktual<button type="button" class="help-btn" aria-label="Bantuan Batas rugi aktual" @click.stop.prevent="openHelp('loss')">?</button><input v-model.number="form.settings.lossLimit" class="field" type="number" min="1" required></label>
            <label>Target sisa / pcs<button type="button" class="help-btn" aria-label="Bantuan Target sisa / pcs" @click.stop.prevent="openHelp('profitTarget')">?</button><input v-model.number="form.settings.target" class="field" type="number" min="0" required></label>
          </div>
          <details class="mt-3"><summary>Lanjutan<button type="button" class="help-btn" aria-label="Bantuan Lanjutan" @click.stop.prevent="openHelp('advanced')">?</button></summary><div class="grid gap-3 mt-2 sm:grid-cols-2">
            <label>Hari awal pengujian<button type="button" class="help-btn" aria-label="Bantuan Hari awal pengujian" @click.stop.prevent="openHelp('launchDays')">?</button><input v-model.number="form.settings.launchDays" class="field" type="number" min="3" max="30" required></label>
            <label>Batas maksimal anggaran<button type="button" class="help-btn" aria-label="Bantuan Batas maksimal anggaran" @click.stop.prevent="openHelp('manualCap')">?</button><input v-model.number="form.settings.manualCap" class="field" type="number" min="0"></label>
            <label>Perubahan anggaran (%)<button type="button" class="help-btn" aria-label="Bantuan Perubahan anggaran (%)" @click.stop.prevent="openHelp('step')">?</button><input v-model.number="form.settings.step" class="field" type="number" min="1" max="20" required></label>
            <label>Pcs sebelum tercatat di OS<button type="button" class="help-btn" aria-label="Bantuan Pcs sebelum tercatat di OS" @click.stop.prevent="openHelp('prior')">?</button><input v-model.number="form.settings.priorQty" class="field" type="number" min="0" required></label>
          </div></details>
        </details>
        <details><summary>Data tambahan (opsional)<button type="button" class="help-btn" aria-label="Bantuan Data tambahan" @click.stop.prevent="openHelp('extra')">?</button></summary><div class="grid gap-3 mt-2 sm:grid-cols-3"><label>Tayangan<button type="button" class="help-btn" aria-label="Bantuan Tayangan" @click.stop.prevent="openHelp('views')">?</button><input v-model.number="form.views" class="field" type="number" min="0"></label><label>Klik<button type="button" class="help-btn" aria-label="Bantuan Klik" @click.stop.prevent="openHelp('clicks')">?</button><input v-model.number="form.clicks" class="field" type="number" min="0"></label><label>Keranjang<button type="button" class="help-btn" aria-label="Bantuan Keranjang" @click.stop.prevent="openHelp('cart')">?</button><input v-model.number="form.cart" class="field" type="number" min="0"></label></div></details>
        <button class="primary" :disabled="busy||!subscriptionActive">Simpan catatan</button><button type="button" class="help-btn" aria-label="Bantuan Simpan catatan" @click.stop.prevent="openHelp('save')">?</button>
        <p v-if="!subscriptionActive">Langganan aktif diperlukan untuk menyimpan.</p>
      </form>
      <div class="panel space-y-3">
        <h3 class="font-bold text-lg">Saran iklan<button type="button" class="help-btn" aria-label="Bantuan Saran iklan" @click.stop.prevent="openHelp('advice')">?</button></h3><p class="text-sm font-semibold text-slate-700">Fase otomatis: {{data.analysis.phase}}</p><p v-if="data.analysis.phaseReason" class="text-xs text-slate-500">{{data.analysis.phaseReason}}</p><strong class="text-indigo-700">{{data.analysis.action}}</strong><p>{{data.analysis.reason}}</p>
        <dl class="grid grid-cols-2 gap-3"><div v-if="platform==='shopee'"><dt>Budget awal</dt><dd>{{rp(data.analysis.base)}}</dd></div><div><dt>{{platform==='shopee'?'Batas harian':'Anggaran harian'}}</dt><dd>{{rp(data.analysis.cap)}}</dd></div><div><dt>{{platform==='shopee'?'Target ROAS':'Target ROI'}}</dt><dd>{{platform==='tiktok'&&form.settings.mode==='max'?'Max Delivery':data.analysis.roas??'Belum diisi'}}</dd></div></dl>
        <p class="text-xs text-slate-500">Saran tidak otomatis mengubah iklan marketplace. Periksa stok dan kelengkapan impor. Batas tes merupakan pengaturan usaha, bukan aturan wajib platform.</p>
        <h4 class="font-semibold">Perbandingan performa<button type="button" class="help-btn" aria-label="Bantuan periode evaluasi" @click.stop.prevent="openHelp('periods')">?</button></h4>
        <div v-if="data.trends?.length" class="space-y-3">
          <div class="flex flex-wrap gap-2" role="group" aria-label="Periode evaluasi">
            <button v-for="t in data.trends" :key="t.n" type="button" class="rounded-lg border px-3 py-2 text-sm font-semibold" :class="trendDays===t.n?'bg-indigo-600 text-white border-indigo-600':'bg-white text-slate-700 border-slate-200'" :aria-pressed="trendDays===t.n" @click="trendDays=t.n">{{t.n===1?'Harian':t.n+' hari'}}</button>
          </div>
          <template v-if="selectedTrend">
            <p class="text-xs text-slate-500">{{periodPurpose[trendDays]}}</p>
            <div v-for="(w,i) in [selectedTrend.current,selectedTrend.previous]" :key="i" class="rounded-lg bg-slate-50 p-3">
              <b>{{i===0?'Periode terpilih':'Periode sebelumnya'}}</b>
              <p class="text-xs text-slate-500">{{w.start}} — {{w.end}}</p>
              <p>{{w.days}}/{{w.n}} hari tercatat · {{count(w.orders)}} pesanan · {{count(w.qty)}} pcs</p>
              <p>Omzet {{rp(w.omzet)}} · Iklan {{rp(w.spend)}}</p>
              <p>Biaya/pesanan {{rp(w.cpo)}} · Biaya/pcs {{rp(w.cpa)}}</p>
              <p>Laba aktual {{rp(w.profit)}}</p>
              <p class="text-xs mt-1">{{w.todayPartial?'Hari masih berjalan':w.complete?'Catatan tersedia':'Data belum lengkap'}}</p>
            </div>
            <div v-if="selectedTrend.growth" class="rounded-lg border p-3 text-sm">
              <b>Perubahan antarperiode</b><p>Penjualan pcs {{pct(selectedTrend.growth.qty)}} · Pesanan {{pct(selectedTrend.growth.orders)}}</p><p>Biaya iklan {{pct(selectedTrend.growth.spend)}} · Biaya/pcs {{pct(selectedTrend.growth.cpa)}}</p><p>Perubahan laba aktual {{rp(selectedTrend.profitGrowth)}}</p>
            </div>
            <p class="text-sm">{{selectedTrend.note}}</p>
          </template>
        </div>
        <div v-else v-for="(w,i) in [data.analysis.week,data.analysis.previous]" :key="i" class="rounded-lg bg-slate-50 p-3"><b>{{i===0?'7 hari terakhir':'7 hari sebelumnya'}}</b><p>{{w.days}}/7 hari tercatat · {{count(w.orders)}} pesanan · {{w.qty}} pcs · iklan {{rp(w.spend)}}</p><p>Omzet {{rp(w.omzet)}} · biaya/pesanan {{rp(w.cpo)}} · biaya/pcs {{rp(w.cpa)}}</p></div>
      </div>
    </div>
    <div class="panel space-y-3">
      <h3 class="font-bold text-lg">Laba aktual per model<button type="button" class="help-btn" aria-label="Bantuan Laba aktual per model" @click.stop.prevent="openHelp('actual')">?</button></h3>
      <p class="text-sm text-slate-500">Periode berdasarkan tanggal pesanan, bukan tanggal dana cair. Hanya periode 7 hari dengan catatan iklan dan rincian penghasilan lengkap yang dibandingkan; belum termasuk operasional umum. Pesanan yang belum tercatat di OS tidak ikut.</p>
      <div class="grid gap-3 sm:grid-cols-2"><article v-for="(w,i) in [data.analysis.actual,data.analysis.actualPrevious]" :key="i" class="rounded-lg border p-3"><small>{{i===0?'Periode aktual terbaru':'Periode aktual sebelumnya'}}</small><template v-if="w"><p>7 hari berakhir {{w.end}}</p><strong :class="w.profit<0?'text-red-700':'text-emerald-700'">{{rp(w.profit)}}</strong><p>{{w.qty}} pcs · {{rp(w.per)}} / pcs</p></template><p v-else>Belum lengkap</p></article></div>
      <details><summary class="cursor-pointer font-semibold">Impor rincian penghasilan {{brand}}<button type="button" class="help-btn" aria-label="Bantuan Impor rincian penghasilan" @click.stop.prevent="openHelp('import')">?</button></summary>
        <p class="text-sm mt-2">File asli atau format standar (ID Pesanan, Tanggal Pesanan, Tanggal Pencairan, Penghasilan Bersih, Potongan Iklan/Topup sebagai nilai negatif). Untuk format standar, isi total sesuai Summary marketplace. Impor ini tidak mengubah saldo kas atau stok. Pesanan campuran tanpa rincian SKU yang cocok ditandai belum lengkap.</p>
        <label class="block mt-2">Total resmi pencairan file (Rp; wajib jika tanpa Summary)<button type="button" class="help-btn" aria-label="Bantuan Total resmi pencairan" @click.stop.prevent="openHelp('expected')">?</button><input v-model.number="expectedTotal" class="field" type="number" step="1"></label>
        <input type="file" accept=".xlsx,.xls,.csv" @change="readIncome" :disabled="busy||!subscriptionActive" class="mt-3 w-full">
        <p v-if="preview" class="mt-2">{{preview.orders.length}} rincian · {{rp(preview.total)}}. <button type="button" class="primary" @click="importIncome" :disabled="busy||!subscriptionActive">Simpan rincian</button></p>
        <p class="text-sm mt-2">{{data.reportCount}} rincian tersimpan · {{data.unmatched}} ID belum cocok · {{data.mixed}} pesanan campuran belum cocok untuk model ini.</p>
      </details>
    </div>
    <div class="panel">
      <h3 class="font-bold">Riwayat 30 hari<button type="button" class="help-btn" aria-label="Bantuan Riwayat 30 hari" @click.stop.prevent="openHelp('history')">?</button></h3>
      <p class="mt-1 mb-3 text-xs text-slate-500">Biaya per pesanan dihitung dari seluruh pesanan model yang tercatat, termasuk organik. Tanda — berarti data belum diisi atau pembagi nol. Geser tabel ke samping untuk melihat semua kolom.</p>
      <div class="overflow-x-auto"><table class="w-full text-sm"><thead><tr>
        <th>Tanggal<button type="button" class="help-btn" aria-label="Bantuan Tanggal" @click.stop.prevent="openHelp('date')">?</button></th><th>Pesanan<button type="button" class="help-btn" aria-label="Bantuan Pesanan" @click.stop.prevent="openHelp('orders')">?</button></th><th>Pcs<button type="button" class="help-btn" aria-label="Bantuan Pcs" @click.stop.prevent="openHelp('pcs')">?</button></th><th>Omzet<button type="button" class="help-btn" aria-label="Bantuan Omzet produk" @click.stop.prevent="openHelp('revenue')">?</button></th><th>Iklan<button type="button" class="help-btn" aria-label="Bantuan Biaya iklan terpakai" @click.stop.prevent="openHelp('spend')">?</button></th><th>Iklan/pesanan<button type="button" class="help-btn" aria-label="Bantuan Biaya iklan / pesanan" @click.stop.prevent="openHelp('cpo')">?</button></th><th>Iklan/pcs<button type="button" class="help-btn" aria-label="Bantuan Biaya iklan / pcs" @click.stop.prevent="openHelp('cpa')">?</button></th><th>Tayangan<button type="button" class="help-btn" aria-label="Bantuan Tayangan" @click.stop.prevent="openHelp('views')">?</button></th><th>Klik<button type="button" class="help-btn" aria-label="Bantuan Klik" @click.stop.prevent="openHelp('clicks')">?</button></th><th>Keranjang<button type="button" class="help-btn" aria-label="Bantuan Keranjang" @click.stop.prevent="openHelp('cart')">?</button></th><th>Laba aktual<button type="button" class="help-btn" aria-label="Bantuan Laba aktual harian" @click.stop.prevent="openHelp('incomeRow')">?</button></th>
      </tr></thead><tbody><tr v-for="r in [...data.rows].reverse()" :key="r.date">
        <td><button class="text-indigo-700 underline" @click="date=r.date">{{r.date}}</button></td>
        <td>{{count(r.orderCount)}}</td><td>{{count(r.qty)}}</td><td>{{rp(r.omzet)}}</td><td>{{r.logged?rp(r.spend):'Belum diisi'}}</td>
        <td>{{rp(r.cpo)}}</td><td>{{r.logged&&r.qty?rp(r.spend/r.qty):'—'}}</td>
        <td>{{count(r.views)}}</td><td>{{count(r.clicks)}}</td><td>{{count(r.cart)}}</td><td>{{r.logged&&r.final?rp(r.profit):'Belum lengkap'}}</td>
      </tr></tbody></table></div>
    </div>
  </template>
  <div v-if="activeHelp" class="help-overlay" @click.self="closeHelp" @keydown.esc.stop="closeHelp">
    <section class="help-dialog" role="dialog" aria-modal="true" aria-labelledby="ads-help-title">
      <div class="flex items-center justify-between gap-3"><h3 id="ads-help-title" class="text-lg font-bold">{{activeHelp[0]}}</h3><button ref="helpCloseButton" type="button" class="help-close" aria-label="Tutup bantuan" @click="closeHelp">×</button></div>
      <p class="mt-3 text-sm leading-relaxed whitespace-pre-line">{{activeHelp[1]}}</p>
      <button type="button" class="primary mt-4" @click="closeHelp">Mengerti</button>
    </section>
  </div>
</section>
</template>
<script setup>
/* global defineProps */
import {ref,computed,watch,onMounted,nextTick} from 'vue';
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
const trendDays=ref(7);
const selectedTrend=computed(()=>data.value?.trends?.find(t=>t.n===trendDays.value));
const periodPurpose={1:'Pantau biaya, pesanan dan kondisi hari terpilih.',3:'Deteksi awal perubahan; bukan alasan langsung mengubah target.',7:'Dasar utama evaluasi strategi, dibandingkan tujuh hari sebelumnya.',14:'Bandingkan dua minggu dengan dua minggu sebelumnya.',30:'Pantau arah perkembangan satu bulan dibandingkan 30 hari sebelumnya.'};
const pct=v=>Number.isFinite(v)?(v>0?'+':'')+v.toLocaleString('id-ID',{maximumFractionDigits:1})+'%':'—';
const helpTexts={"periods":["Perbandingan periode","Pilih Harian, 3, 7, 14 atau 30 hari. Setiap periode dibandingkan dengan periode sebelumnya yang sama panjang. Untuk 3 hari ke atas, hari ini yang belum selesai dikeluarkan. Data belum lengkap tidak dianggap nol. Rekomendasi perubahan iklan tetap menggunakan evaluasi utama tujuh hari dan pengaman laba aktual."],
  "shop": [
    "Toko",
    "Pilih toko yang ingin dievaluasi. Catatan iklan setiap toko dipisahkan."
  ],
  "model": [
    "Model",
    "Pilih model produk. Data pesanan diambil dari varian SKU model ini yang sudah dikonfirmasi dikirim di Fashion OS."
  ],
  "date": [
    "Tanggal",
    "Pilih tanggal biaya iklan terpakai, bukan tanggal dana cair. Sebaiknya catat kemarin setelah satu hari penuh berakhir. Klik tanggal dalam riwayat untuk membuka catatannya."
  ],
  "total": [
    "Total pcs kumulatif",
    "Jumlah pcs model yang tercatat hingga tanggal pilihan, ditambah jumlah pcs sebelum dicatat di OS. Tidak ada batas 10.000 pcs."
  ],
  "qty": [
    "Pcs tanggal ini",
    "Jumlah baju dari pesanan yang dikonfirmasi dikirim, menurut tanggal pesanan. Pesanan yang belum diimpor belum dihitung. Satu pesanan bisa berisi beberapa pcs."
  ],
  "revenue": [
    "Omzet produk",
    "Jumlah harga produk setelah diskon produk dari ekspor pesanan. Belum dikurangi biaya marketplace. HPP adalah modal produk yang tersimpan saat transaksi dikonfirmasi."
  ],
  "cpa": [
    "Biaya iklan / pcs",
    "Biaya iklan yang benar-benar terpakai dibagi total pcs tercatat, termasuk penjualan organik. Misalnya Rp36.000 / 8 pcs = Rp4.500 per pcs."
  ],
  "cpo": [
    "Biaya iklan / pesanan",
    "Biaya iklan terpakai dibagi jumlah ID pesanan unik untuk model ini. Contoh Rp36.000 / 5 pesanan = Rp7.200. Ini rata-rata seluruh pesanan, bukan biaya konversi iklan murni dari marketplace."
  ],
  "ratio": [
    "Omzet / iklan",
    "Omzet seluruh penjualan tercatat dibagi biaya iklan. Bukan ROAS atau ROI resmi marketplace karena termasuk penjualan organik."
  ],
  "daily": [
    "Catatan iklan harian",
    "Isi biaya iklan terpakai dan kondisi iklan setiap hari. Pengaturan cukup diisi pertama kali atau ketika berubah. Simpan setelah memeriksa tanggal, toko, dan model."
  ],
  "spend": [
    "Biaya iklan terpakai",
    "Isi angka aktual yang habis dipakai iklan, bukan budget, bukan saldo yang diisi ulang. Jika batas Rp100.000 tetapi terpakai Rp36.000, isi 36000. Jika tidak beriklan, isi 0."
  ],
  "condition": [
    "Kondisi iklan",
    "Lancar: iklan aktif normal, meskipun biaya kecil atau penjualan rendah. Batas habis sebelum jam 18: mencapai batas harian sebelum pukul 18. Batas habis malam: mencapai batas mulai pukul 18. Tambahan tidak jalan (Shopee): tambahan otomatis gagal. Saldo habis: iklan terhenti karena saldo kosong. Dijeda / stok / promo berubah: iklan dijeda atau stok/promo mengalami perubahan penting. Tidak tahu: kondisi tidak bisa dipastikan."
  ],
  "settings": [
    "Pengaturan iklan",
    "Masukkan pengaturan yang benar-benar berlaku di marketplace pada tanggal pilihan. Jangan memasukkan angka saran sebelum kamu benar-benar menerapkannya."
  ],
  "base": [
    "Budget awal",
    "Shopee: budget dasar sebelum penambahan otomatis. Contoh Rp25.000, sementara batas hariannya Rp100.000."
  ],
  "cap": [
    "Batas harian / anggaran GMV Max",
    "Shopee: batas total pengeluaran harian setelah tambahan. TikTok: anggaran harian yang ditetapkan. Ini bukan biaya aktual dan tidak perlu diubah jika pengaturan masih sama."
  ],
  "mode": [
    "Mode GMV Max",
    "Target ROI mengejar target pengembalian iklan yang kamu tetapkan. Max Delivery lebih mengutamakan penayangan dan penjualan dengan anggaran tersedia; sistem tidak menyarankan perubahan target ROI dalam mode Max Delivery."
  ],
  "target": [
    "Target ROAS / ROI",
    "Isi target yang ditetapkan di marketplace. Target lebih tinggi umumnya lebih selektif, target lebih rendah memberi ruang penayangan lebih besar. Target bukan jaminan laba. Jangan menyamakan angka TikTok dan Shopee."
  ],
  "phase": [
    "Fase produk otomatis",
    "Sistem menilai fase produk dari usia riwayat, jumlah penjualan, dan tren. Produk baru mendapat kesempatan pengujian dengan batas risiko. Fase berikutnya: validasi/adaptasi, pertumbuhan, stabil, atau penurunan. Tidak perlu dipilih sendiri."
  ],
  "test": [
    "Batas biaya tes produk baru",
    "Jumlah maksimal biaya iklan yang kamu izinkan untuk pengujian awal. Misalnya Rp175.000. Ini bukan jumlah kerugian bersih; jika batas tercapai, sistem menyarankan pemeriksaan sebelum menambah pengeluaran."
  ],
  "loss": [
    "Batas rugi aktual",
    "Batas kerugian yang kamu toleransi pada periode evaluasi. Jika laba aktual lengkap menunjukkan kerugian melampaui batas, sistem menyarankan jeda dan pemeriksaan. Bukan otomatis mematikan iklan."
  ],
  "profitTarget": [
    "Target sisa / pcs",
    "Target sisa dari penghasilan bersih marketplace dikurangi HPP dan biaya iklan per pcs, sebelum operasional umum. Contoh Rp10.000. Hanya target evaluasi, bukan potongan keuangan."
  ],
  "advanced": [
    "Lanjutan",
    "Pengaturan opsional untuk mengendalikan pengujian dan perubahan anggaran. Tidak harus diisi ulang setiap hari."
  ],
  "launchDays": [
    "Hari awal pengujian",
    "Patokan waktu awal memberi kesempatan produk baru. Lewat batas ini tidak otomatis berarti produk sudah matang; jumlah penjualan dan data juga diperiksa."
  ],
  "manualCap": [
    "Batas maksimal anggaran",
    "Batas tertinggi anggaran harian yang kamu izinkan untuk rekomendasi. Kosongkan bila tidak menetapkan batas tambahan. Berbeda dari batas harian yang sedang berlaku."
  ],
  "step": [
    "Perubahan anggaran (%)",
    "Ukuran langkah perubahan pengaturan yang kamu inginkan. Mesin evaluasi sekarang membatasi saran perubahan normal hingga 10% per langkah untuk mengurangi risiko. Saran kembali ke pengaturan sebelumnya bisa berbeda."
  ],
  "prior": [
    "Pcs sebelum tercatat di OS",
    "Masukkan jumlah pcs model ini yang terjual sebelum dicatat di Fashion OS untuk toko terpilih. Isi 0 jika tidak ada. Jangan menghitung dua kali penjualan yang sudah ada."
  ],
  "extra": [
    "Data tambahan",
    "Opsional. Ambil angka tayangan, klik dan keranjang dari laporan iklan model dan tanggal yang sama. Jika tidak tahu, kosongkan; bukan 0."
  ],
  "views": [
    "Tayangan",
    "Jumlah iklan ditampilkan, bukan jumlah orang unik. Ambil angka dari laporan iklan produk pada tanggal yang dipilih."
  ],
  "clicks": [
    "Klik",
    "Jumlah klik iklan pada laporan yang sama. Tidak selalu menjadi pesanan. Jangan gunakan angka klik dari periode berbeda."
  ],
  "cart": [
    "Keranjang",
    "Jumlah tambah ke keranjang yang dilaporkan marketplace untuk iklan tersebut. Tidak sama dengan pesanan berhasil. Gunakan definisi laporan marketplace yang sama setiap hari."
  ],
  "save": [
    "Simpan catatan",
    "Simpan catatan toko, model, dan tanggal terpilih. Menyimpan ulang tanggal yang sama memperbarui catatan, tidak membuat pengeluaran di Keuangan."
  ],
  "advice": [
    "Saran iklan",
    "Rekomendasi berdasarkan riwayat penjualan, biaya, pengaturan, dan penghasilan aktual jika tersedia. Sistem tidak otomatis mengubah iklan marketplace. Periksa stok dan data sebelum menerapkannya."
  ],
  "week": [
    "Perbandingan 7 hari",
    "Membandingkan tujuh hari penuh terakhir dengan tujuh hari sebelumnya. Jika memilih hari ini, hari ini belum dihitung. Dibutuhkan 14 hari catatan lengkap untuk pembanding. Satu hari buruk bukan alasan langsung mengubah pengaturan."
  ],
  "actual": [
    "Laba aktual per model",
    "Penghasilan bersih marketplace yang cocok dengan pesanan, dikurangi HPP dan biaya iklan aktual. Belum termasuk operasional umum. Periode lengkap mengikuti tanggal pesanan, bukan tanggal pencairan. Belum lengkap bukan berarti rugi."
  ],
  "import": [
    "Impor rincian penghasilan",
    "Impor ekspor penghasilan secara berkala untuk mencocokkan ID pesanan dan memperbarui laba evaluasi. Tidak membuat pemasukan atau pengeluaran Keuangan dan tidak mengubah stok."
  ],
  "expected": [
    "Total resmi pencairan",
    "Isi total pencairan sesuai laporan marketplace jika file tidak memiliki Summary yang dikenali. Ini dipakai untuk memeriksa apakah jumlah rincian sesuai, bukan menambah saldo."
  ],
  "history": [
    "Riwayat 30 hari",
    "Riwayat catatan selama 30 hari hingga tanggal pilihan. Klik tanggal untuk membuka catatan. Tanda — berarti belum tersedia atau pembagi nol; bukan selalu angka nol."
  ],
  "orders": [
    "Pesanan",
    "Jumlah ID pesanan unik untuk model ini yang tercatat dan tidak ditandai retur. Satu pesanan bisa berisi beberapa pcs. Pesanan campuran dapat muncul pada masing-masing model yang dibeli."
  ],
  "pcs": [
    "Pcs",
    "Jumlah unit produk model yang tercatat, bukan jumlah pesanan."
  ],
  "incomeRow": [
    "Laba aktual harian",
    "Tampil jika catatan iklan dan penghasilan yang diperlukan lengkap. Belum lengkap bukan nol atau rugi."
  ]
};
const activeHelp=ref(null),helpCloseButton=ref(null);
let previousHelpFocus=null;
function openHelp(key){previousHelpFocus=document.activeElement;activeHelp.value=helpTexts[key]||null;nextTick(()=>helpCloseButton.value?.focus());}
function closeHelp(){activeHelp.value=null;nextTick(()=>previousHelpFocus?.focus());}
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
.help-btn{display:inline-flex;vertical-align:middle;align-items:center;justify-content:center;width:20px;height:20px;margin-left:5px;border:1px solid #94a3b8;border-radius:50%;background:#f8fafc;color:#475569;font-size:12px;font-weight:700;line-height:1;cursor:pointer}.help-btn:hover,.help-btn:focus-visible{background:#e0e7ff;color:#3730a3;border-color:#6366f1}.help-overlay{position:fixed;inset:0;z-index:1000;display:flex;align-items:center;justify-content:center;padding:16px;background:rgba(15,23,42,.45)}.help-dialog{width:100%;max-width:480px;max-height:85vh;overflow:auto;border-radius:16px;background:white;color:#334155;padding:20px;box-shadow:0 20px 50px rgba(15,23,42,.25)}.help-close{font-size:24px;line-height:1;color:#475569;padding:4px 8px}
</style>
