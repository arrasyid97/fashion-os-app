<template>
<section class="ad-workspace mx-auto max-w-7xl space-y-4 p-3 sm:p-6">
<header class="ad-heading"><div><h2>Pendataan iklan</h2><p>Catat biaya harian dan pantau performa per model.</p></div><div class="flex flex-wrap items-center gap-3"><span class="text-sm font-semibold">{{brand}}</span>
<button type="button" class="rounded-xl bg-indigo-700 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-800 disabled:opacity-50" :disabled="busy||exportingAds" @click="exportAds">{{exportingAds?'Menyiapkan Excel…':'Ekspor semua iklan (.xlsx)'}}</button></div></header>
<p class="text-xs text-slate-600" role="status">{{exportNotice||'Ekspor mencakup seluruh riwayat tersimpan Shopee dan TikTok dari semua toko dan model. Simpan perubahan sebelum ekspor.'}}</p>
  <p v-if="error" role="alert" class="rounded-lg bg-red-50 p-3 text-red-800 whitespace-pre-line">{{error}}</p>
  <p v-if="message" role="status" class="rounded-lg bg-emerald-50 p-3 text-emerald-800">{{message}}</p>
  <div class="ad-filter grid gap-3 rounded-xl border bg-white p-4 sm:grid-cols-3">
    <label>Toko<button type="button" class="help-btn" aria-label="Bantuan Toko" @click.stop.prevent="openHelp('shop')">?</button><select v-model="channel" class="field" :disabled="busy"><option value="">Pilih {{brand}}</option><option v-for="c in channels" :key="c.id" :value="c.id">{{c.name}}</option></select></label>
    <label>Model<button type="button" class="help-btn" aria-label="Bantuan Model" @click.stop.prevent="openHelp('model')">?</button><select v-model="model" class="field" :disabled="busy"><option value="">Pilih model</option><option v-for="m in models" :key="m">{{m}}</option></select></label>
    <label>Tanggal<button type="button" class="help-btn" aria-label="Bantuan Tanggal" @click.stop.prevent="openHelp('date')">?</button><input v-model="date" type="date" :max="today" class="field" :disabled="busy"></label>
  </div>
  <p v-if="busy" role="status">Memuat…</p>
  <p v-else-if="!channels.length">Tambahkan channel {{brand}} di Pengaturan.</p>
  <p v-else-if="!models.length">Tambahkan model produk di Pengaturan.</p>
  <p v-else-if="!channel||!model" class="rounded-xl border border-dashed border-slate-300 bg-white p-6 text-center text-sm text-slate-500">Pilih toko dan model terlebih dahulu untuk melihat catatan dan evaluasi iklan.</p>
  <template v-if="data">
    <div class="ad-metrics grid grid-cols-2 gap-3 lg:grid-cols-4">
      <article class="panel"><small>Total pcs kumulatif<button type="button" class="help-btn" aria-label="Bantuan Total pcs kumulatif" @click.stop.prevent="openHelp('total')">?</button></small><strong>{{Number(data.cumulative||0).toLocaleString('id-ID')}} pcs</strong></article>
      <article class="panel"><small>Pcs menurut tanggal pesanan<button type="button" class="help-btn" aria-label="Bantuan Pcs tanggal ini" @click.stop.prevent="openHelp('qty')">?</button></small><strong>{{day.qty}}</strong><small>{{count(day.orderCount)}} pesanan · {{day.pendingQty}} pcs belum cair · {{day.settledQty}} pcs cair</small></article>
      <article class="panel"><small>Omzet produk<button type="button" class="help-btn" aria-label="Bantuan Omzet produk" @click.stop.prevent="openHelp('revenue')">?</button></small><strong>{{rp(day.omzet)}}</strong><small>HPP {{day.missingCost?'belum lengkap':rp(day.hpp)}}</small></article>
      <article class="panel"><small>Biaya iklan / pcs<button type="button" class="help-btn" aria-label="Bantuan Biaya iklan / pcs" @click.stop.prevent="openHelp('cpa')">?</button></small><strong>{{day.logged&&day.qty?rp(day.spend/day.qty):'—'}}</strong><small>Biaya/pesanan: {{rp(day.cpo)}}<button type="button" class="help-btn" aria-label="Bantuan Biaya iklan / pesanan" @click.stop.prevent="openHelp('cpo')">?</button></small><small>ROAS aktual {{actualRoas(day)}}<button type="button" class="help-btn" aria-label="Bantuan ROAS aktual" @click.stop.prevent="openHelp('ratio')">?</button></small></article>
    </div>
<div v-if="day.shipDateQty||day.missingCost||day.duplicate||!day.qty||data.shippedDates?.some(x=>x.date!==date)" class="rounded-xl bg-indigo-50 px-4 py-3 text-sm text-indigo-950">
      <p v-if="day.shipDateQty">{{day.shipDateQty}} pcs memakai tanggal kirim karena tanggal pesanan belum tersedia.</p>
      <p v-if="day.missingCost">Pcs sudah dihitung. Lengkapi HPP untuk menghitung laba.</p>
      <p v-if="data.shippedDates?.some(x=>x.date!==date)">Dikirim pada tanggal ini dan dihitung pada tanggal pesanan berikut
        <span v-for="x in data.shippedDates.filter(x=>x.date!==date)" :key="x.date" class="ml-2 font-semibold inline-block">{{x.date.split('-').reverse().join('/')}} · {{x.qty}} pcs</span>
      </p>
      <p v-else-if="!day.qty && !day.unresolved && !day.duplicate">Belum ada pesanan terkirim yang cocok. Periksa toko, model, tanggal pesanan dan konfirmasi pengiriman di riwayat pesanan.</p>
      <p v-if="day.duplicate">Ada nomor pesanan ganda. Periksa riwayat pesanan agar jumlahnya tidak dihitung dua kali.</p>
    </div>
    <p v-if="day.proxyQty||day.unresolved||day.missingPriceQty" class="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">Ada data tanggal, retur, harga atau rincian penghasilan yang belum lengkap. Jangan anggap omzet/laba kosong sebagai nol.</p>
<div class="ad-columns">
<form class="panel space-y-4" @submit.prevent="save" @invalid.capture="showInvalid" :key="JSON.stringify([channel,model,date])">
<div class="flex items-center justify-between gap-2"><h3 class="font-bold text-lg">Biaya harian</h3><span class="rounded-full bg-indigo-50 px-3 py-1 text-xs font-semibold text-indigo-800">{{day.logged?'Tersimpan · '+rp(day.spend):'Belum dicatat'}}</span></div>
<fieldset :disabled="busy" class="min-w-0 space-y-3">
<div class="rounded-xl bg-slate-50 p-3">
<label class="block font-semibold text-slate-800" for="daily-spend">Biaya iklan terpakai (Rp)</label>
<p class="text-xs text-slate-600 mt-1" id="spend-hint">Salin biaya {{model}} dari laporan {{brand}} untuk tanggal ini. Jangan masukkan nominal top-up atau anggaran.</p>
<div class="flex items-end gap-2 mt-2"><input id="daily-spend" aria-describedby="spend-hint" v-model.number="form.spend" class="field text-xl font-semibold" type="number" inputmode="numeric" min="0" step="1" required placeholder="Contoh 25000">
<button type="button" class="rounded-lg border bg-white px-3 py-3 text-sm font-semibold whitespace-nowrap" @click="form.spend=0">Rp0</button></div>
<p v-if="Number.isSafeInteger(form.spend)&&form.spend>=0&&form.settings.cap>0" class="mt-2 text-xs font-semibold" :class="form.spend>form.settings.cap?'text-amber-800':'text-indigo-700'">Serapan {{usagePercent(form.spend/form.settings.cap)}} dari batas {{rp(form.settings.cap)}} · {{form.spend>form.settings.cap?'Periksa batas di Anggaran dan target':'Sisa batas '+rp(form.settings.cap-form.spend)}}</p>
<p class="text-xs mt-2 text-slate-600" aria-live="polite">{{form.spend===0?'Tidak ada biaya iklan pada tanggal ini.':Number.isSafeInteger(form.spend)&&form.spend>0?rp(form.spend)+(day.qty?' · '+rp(form.spend/day.qty)+' per pcs terjual':''):'Pilih Rp0 hanya jika memang tidak ada pemakaian.'}}</p>
</div>
<div><div class="flex items-center justify-between gap-2"><label for="daily-condition" class="text-sm font-semibold">Kondisi iklan</label>
<button type="button" class="text-sm text-indigo-700 font-semibold" @click="form.condition='Lancar'">Tandai lancar</button></div>
<select id="daily-condition" v-model="form.condition" class="field" required><option v-for="c in data.conditions.filter(c=>platform==='shopee'||c!=='Tambahan tidak jalan')" :key="c" :value="c">{{c==='Tidak tahu'?'Belum dicek':c}}</option></select>
<p v-if="form.condition==='Tidak tahu'" class="mt-1 text-xs text-slate-500">Biaya tetap tercatat. Saran performa terbatas sampai kondisi dipilih.</p></div>
<div v-if="platform==='shopee'" class="daily-options">
<label class="font-semibold">Akselerasi Performa · GMV Max ROAS
<select v-model="form.settings.rapidBoost" class="field">
<option value="unknown">Belum dicek</option><option value="on">Aktif</option><option value="off">Nonaktif</option><option value="na">Tidak tersedia / GMV Max Auto</option>
</select></label>
<p class="text-xs text-slate-600 mt-2">Catat sesuai Shopee. Setelan terakhir dipakai untuk hari baru sampai kamu mengubahnya. Ini tidak mengubah iklan di Shopee.</p>
<p v-if="form.settings.rapidBoost==='on' && form.settings.roas>0" class="mt-2 text-xs text-indigo-800">Target {{form.settings.roas}} dapat disesuaikan hingga {{Number((form.settings.roas*0.7).toFixed(2))}} oleh Shopee. Hasil aktual bisa berbeda.</p>
</div>
<details v-if="platform==='shopee'" class="daily-options">
 <summary>Seragaman atau pre-order · opsional<span>{{day.specialOrders?.length||0}} nomor</span></summary>
 <label class="block mt-2 text-sm">Nomor pesanan khusus untuk model dan tanggal ini
 <textarea class="field" rows="3" v-model="form.specialOrders" placeholder="Tempel satu kolom nomor pesanan tanpa judul"></textarea></label>
 <p class="text-xs text-slate-600">Tempel hanya nomor seragaman atau PO yang perlu ditandai, lalu simpan biaya harian. Pengiriman dicocokkan otomatis dari nomor pesanan. Penanda ini tidak menambah omzet atau mengurangi stok. Hapus nomor jika batal.</p>
</details>
<details class="daily-options"><summary>Anggaran dan target<span>{{hasExtraBudget?'Batas total':'Anggaran harian'}} {{form.settings.cap===''?'belum diisi':rp(form.settings.cap)}} · {{platform==='shopee'?'ROAS':form.settings.mode==='max'?'Max Delivery':'ROI'}} {{platform==='tiktok'&&form.settings.mode==='max'?'':form.settings.roas||'belum diatur'}}</span></summary>
<p class="text-xs text-slate-500 mt-2">Periksa saat pertama kali mencatat atau jika ada perubahan. Nilai awal mengikuti riwayat atau setelan bawaan aplikasi. Pengaturan ini hanya untuk analisis.</p>
          <div class="grid gap-3 mt-3 sm:grid-cols-2">
<div v-if="platform==='shopee'" class="sm:col-span-2 space-y-3">
<label class="block font-semibold">Anggaran harian Shopee (Rp)
<input v-model.number="dailyBudget" type="number" inputmode="numeric" min="1" step="1" required class="field" placeholder="Contoh 100000"></label>
<p class="text-xs text-slate-600">Isi sesuai anggaran di Shopee. Ubah hanya jika anggaran berubah. Biaya terpakai tetap dicatat terpisah.</p>
<label class="flex items-center gap-2 text-sm cursor-pointer">
<input type="checkbox" class="h-4 w-4 accent-indigo-600" :checked="hasExtraBudget" @change="toggleExtraBudget($event.target.checked)">
Saya memakai tambahan anggaran otomatis di Shopee</label>
<div v-if="hasExtraBudget" class="rounded-lg bg-indigo-50 p-3 space-y-2">
<label class="block font-semibold">Batas total setelah tambahan (Rp)
<input v-model.number="form.settings.cap" class="field" type="number" inputmode="numeric" :min="(dailyBudget||0)+1" step="1" required placeholder="Contoh 150000"></label>
<p class="text-xs">Masukkan batas total, termasuk anggaran awal. Misalnya Rp100.000 ditambah Rp50.000, isi 150000. Serapan dihitung dari batas total.</p>
<p v-if="form.settings.cap!==''&&form.settings.cap<=dailyBudget" class="text-red-700 text-xs">Batas total harus lebih besar dari anggaran harian.</p>
</div>
</div>
<label v-else>Anggaran harian GMV Max<button type="button" class="help-btn" aria-label="Bantuan anggaran GMV Max" @click.stop.prevent="openHelp('cap')">?</button><input v-model.number="form.settings.cap" class="field" type="number" min="1" required></label>
            <label v-if="platform==='tiktok'">Mode GMV Max<button type="button" class="help-btn" aria-label="Bantuan Mode GMV Max" @click.stop.prevent="openHelp('mode')">?</button><select v-model="form.settings.mode" class="field"><option value="target">Target ROI</option><option value="max">Max Delivery</option></select></label>
            <label v-if="platform==='shopee'?form.settings.rapidBoost!=='na':form.settings.mode!=='max'">{{platform==='shopee'?'Target ROAS':'Target ROI'}}<button type="button" class="help-btn" aria-label="Bantuan Target ROAS / ROI" @click.stop.prevent="openHelp('target')">?</button><input v-model.number="form.settings.roas" class="field" type="number" min="0.01" step="0.01"></label>
            <label>ROAS impas (BEP)
              <input v-model="form.settings.bepRoas" type="text" inputmode="decimal" class="field" placeholder="Contoh 4,50" maxlength="10">
              <small class="block text-xs text-slate-600">Isi batas impas model ini. Gunakan angka tanpa tanda ×.</small>
              <small v-if="Number.isNaN(bepInput)" class="text-xs text-red-700">Masukkan 0,01–1000, maksimal dua angka desimal.</small>
              <small v-else-if="bepInput && activeTarget && activeTarget<=bepInput" class="text-xs text-amber-800">Target belum di atas batas impas.</small>
            </label>
            <div class="rounded-lg bg-slate-50 p-3"><p class="font-semibold">Fase produk (otomatis)<button type="button" class="help-btn" aria-label="Bantuan Fase produk otomatis" @click.stop.prevent="openHelp('phase')">?</button></p><p class="text-sm">{{data.analysis.phase}}</p><p class="text-xs text-slate-500 mt-1">Tidak perlu dipilih. Sistem mendeteksi fase dari riwayat dan jumlah penjualan.</p></div>
            <label>Target sisa / pcs<button type="button" class="help-btn" aria-label="Bantuan Target sisa / pcs" @click.stop.prevent="openHelp('profitTarget')">?</button><input v-model.number="form.settings.target" class="field" type="number" min="0" required></label>
          </div>
<details class="mt-3 text-sm">
 <summary class="cursor-pointer font-medium text-slate-600">Pengaturan lanjutan</summary>
 <p class="my-2 text-xs text-slate-600">Kosongkan untuk evaluasi otomatis. Angka yang tersimpan tetap berlaku sampai Anda menghapusnya dan menyimpan catatan.</p>
 <div class="grid gap-3 sm:grid-cols-2">
  <label>Ambang saran jeda (Rp)<input v-model.number="form.settings.lossLimit" class="field" type="number" min="1" inputmode="numeric" placeholder="Otomatis"></label>
  <label>Batas total saran anggaran per hari (Rp)<input v-model.number="form.settings.manualCap" class="field" type="number" min="1" inputmode="numeric" placeholder="Otomatis"></label>
 </div>
 <p class="mt-2 text-xs text-slate-600">Jika batas anggaran sudah tercapai, sistem tidak menyarankan kenaikan. Setelan di marketplace tetap Anda kendalikan.</p>
</details>
</details>
<details class="daily-options"><summary>Metrik tambahan · opsional<span>Tayangan, klik dan keranjang</span></summary><div class="grid gap-3 mt-2 sm:grid-cols-3"><label>Tayangan<button type="button" class="help-btn" aria-label="Bantuan Tayangan" @click.stop.prevent="openHelp('views')">?</button><input v-model.number="form.views" class="field" type="number" min="0"></label><label>Klik<button type="button" class="help-btn" aria-label="Bantuan Klik" @click.stop.prevent="openHelp('clicks')">?</button><input v-model.number="form.clicks" class="field" type="number" min="0"></label><label>Keranjang<button type="button" class="help-btn" aria-label="Bantuan Keranjang" @click.stop.prevent="openHelp('cart')">?</button><input v-model.number="form.cart" class="field" type="number" min="0"></label></div></details></fieldset>
<div class="flex flex-wrap items-center gap-2"><button class="primary flex-1" :disabled="busy||!subscriptionActive">{{day.logged?'Simpan perubahan':'Simpan biaya harian'}}</button></div>
<div v-if="day.logged" class="rounded-lg border p-3 text-sm">
<div class="font-semibold">Keuangan · {{rp(day.spend)}}</div>
<p v-if="form.spend!==day.spend">Simpan perubahan nominal sebelum memperbarui Keuangan.</p>
<p v-else-if="day.expensePosted && day.expenseAmount===day.spend" class="text-emerald-700">Sudah dibukukan</p>
<p v-else-if="!day.expensePosted && !day.spend">Tidak ada pengeluaran.</p>
<button v-else type="button" class="mt-2 font-semibold text-indigo-700 disabled:opacity-50" :disabled="busy||!subscriptionActive" @click="postExpense(day)">{{day.expensePosted?(day.spend===0?'Hapus pengeluaran terkait':'Perbarui pengeluaran'):'Catat pengeluaran di Keuangan'}}</button>
</div>
        <p v-if="!subscriptionActive">Langganan aktif diperlukan untuk menyimpan.</p>
      </form>
<aside class="ad-insights">
<section class="panel ad-summary">
<div class="ad-title"><h3 class="font-bold text-lg">Evaluasi iklan<button type="button" class="help-btn" aria-label="Bantuan Saran iklan" @click.stop.prevent="openHelp('advice')">?</button></h3><span class="phase">{{data.analysis.phase}}</span></div>
<p v-if="!day.logged||form.spend!==day.spend||form.condition!==day.condition||(platform==='shopee'&&form.settings.rapidBoost!==(day.settings?.rapidBoost||'unknown'))" class="text-xs text-slate-500">Evaluasi memakai data yang sudah disimpan.</p>
<details v-if="advice?.risk" class="my-2 text-xs text-slate-600">
 <summary class="cursor-pointer font-semibold">Cara sistem menyarankan jeda</summary>
 <p class="mt-2">Ambang saran jeda {{rp(advice.current.lossLimit)}} · {{advice.risk.manual?'sesuai pengaturan tersimpan':'otomatis'}}. Ini batas peringatan, bukan jumlah kerugian.</p>
 <p v-if="!advice.risk.manual">{{advice.risk.typical==null?'Sementara memakai anggaran dasar sehari sampai tersedia 3 hari pemakaian yang valid.':'Menggunakan nilai tengah biaya harian dari '+advice.risk.sample+' hari aktif dengan setelan sama dalam 7 hari terakhir, maksimal anggaran dasar sehari.'}}</p>
 <p>Evaluasi memeriksa kerugian atau perkiraan kekurangan selama 3 atau 7 hari penuh jika data cukup. Fashion OS hanya memberi saran.</p>
</details>
<section v-if="bepInput>0" class="my-3 space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-3 text-sm">
 <strong>ROAS impas {{multiple(bepInput)}}</strong>
 <p v-if="!day.logged||growthDirty" class="text-xs text-amber-800">Simpan biaya harian untuk memperbarui evaluasi. Saran di bawah memakai data tersimpan.</p>
 <p v-if="dailyBep?.actual!=null">Tanggal dipilih · {{multiple(dailyBep.actual)}} · {{dailyBep.label}}</p>
 <p v-if="!advice.breakEven" class="text-xs">Simpan ROAS impas untuk membandingkan tujuh hari penuh.</p>
 <template v-else>
  <p class="font-semibold" :class="advice.breakEven.state==='below'?'text-rose-700':advice.breakEven.actual>advice.breakEven.bep?'text-emerald-700':'text-slate-700'">7 hari · {{advice.breakEven.label}}</p>
  <div class="grid grid-cols-3 gap-1 text-xs">
   <span>Aktual<strong class="block text-sm">{{multiple(advice.breakEven.actual)}}</strong></span>
   <span>Impas<strong class="block text-sm">{{multiple(advice.breakEven.bep)}}</strong></span>
   <span>Target<strong class="block text-sm">{{multiple(advice.breakEven.target)}}</strong></span>
  </div>
  <div v-if="advice.outlook && !growthDirty" class="mt-3 border-t border-slate-200 pt-3 space-y-2">
   <p class="font-semibold">Perkembangan ROAS</p>
   <div v-for="[label,r] in [['Pekan sebelumnya',advice.outlook.prior],['14 hari',advice.outlook.fortnight],['30 hari',advice.outlook.month]]" :key="label" class="flex justify-between gap-3 text-xs">
    <span>{{label}}</span><span class="text-right" :class="r.state==='below'?'text-rose-700':''">{{r.actual===null?(r.valid===r.n?'Tanpa biaya':r.valid+' dari '+r.n+' hari valid'):multiple(r.actual)+' · '+r.label}}</span>
   </div>
   <p v-if="advice.outlook.trend!=null" class="text-xs">ROAS 7 hari dibanding pekan sebelumnya {{signedTrend(advice.outlook.trend)}}</p>
   <p v-if="advice.outlook.longTrend!=null" class="text-xs">ROAS 30 hari dibanding 30 hari sebelumnya {{signedTrend(advice.outlook.longTrend)}}</p>
   <p class="text-xs text-slate-500">Semua periode memakai BEP saat ini. ROAS dihitung dari total omzet dibagi total biaya iklan.</p>
   <p v-if="!guide">{{advice.outlook.next}}</p>
   <p v-if="!guide?.paused" class="text-xs">Pantau hasil mingguan setelah {{adPeriod(advice.outlook.reviewDate,advice.outlook.reviewDate)}}.</p>
  </div>
  <p v-if="advice.breakEven.shortfall>0">Omzet kurang {{rp(advice.breakEven.shortfall)}} untuk impas pada biaya iklan yang sama.</p>
  <p v-if="advice.breakEven.target && advice.breakEven.target<=advice.breakEven.bep" class="text-xs text-amber-800">Target tersimpan belum di atas impas.</p>
 </template>
 <p class="text-xs text-slate-600">Omzet mencakup pesanan organik. Laba bersih mengikuti dana cair dan biaya aktual.</p>
</section>
<p v-else class="text-xs text-slate-600">Isi ROAS impas di Anggaran dan target untuk mengevaluasi batas laba.</p>
<div v-if="review && !growthDirty" class="my-3 rounded-xl bg-slate-50 p-3 space-y-2 text-sm">
 <div class="flex flex-wrap items-center justify-between gap-2"><b>Pesanan terkirim</b>
 <span class="text-xs text-indigo-800">{{review.estimated?'Estimasi dari pengiriman':'Pencairan lengkap'}}</span></div>
 <p v-if="review.recent" class="text-xs">3 hari terakhir · {{review.recent.orders}} pesanan · Iklan {{rp(review.recent.spend)}}<span v-if="review.recent.gap>0" class="text-rose-700"> · Kurang {{rp(review.recent.gap)}} untuk impas {{review.recent.final?'(aktual)':'(estimasi)'}}</span></p>
 <div v-if="review.ready7" class="grid grid-cols-2 gap-3 text-xs">
  <span>7 hari terakhir<strong class="block text-sm">{{advice.week.orders}} pesanan · {{advice.week.qty}} pcs</strong></span>
  <span>Biaya per pesanan<strong class="block text-sm">{{rp(advice.week.cpo)}}</strong></span>
  <span>Omzet terkirim<strong class="block text-sm">{{rp(advice.week.omzet)}}</strong></span>
  <span>{{review.estimated?'Estimasi sisa setelah iklan':'Laba setelah pencairan'}}<strong class="block text-sm" :class="advice.week.signal<0?'text-rose-700':''">{{rp(advice.week.signal)}}</strong></span>
 </div>
 <p v-if="review.estimated" class="text-xs text-slate-600">Saran memakai pesanan terkirim termasuk organik. Retur dan potongan berikutnya bisa mengubah hasil. Laba aktual tetap terpisah.</p>
</div>
<div class="ad-tip">
<div class="tip-label"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M3 17l6-6 4 4 8-9M14 6h7v7"/></svg> Saran untuk {{model}}</div>
<h4 v-if="growthDirty">Simpan perubahan untuk melihat saran terbaru</h4><template v-else><h4>{{advice.action}}</h4>
<div v-if="guide?.target && advice.roas && advice.roas!==guide.target" class="target-move">
 <b>{{platform==='shopee'?'Target ROAS':'Target ROI'}} {{multiple(guide.target)}} → {{multiple(advice.roas)}} · {{signedTrend(100*(advice.roas/guide.target-1))}}</b>
 <p v-if="review.baseline && review.baseline.target===advice.roas">Pesanan sebelum uji {{review.baseline.orders}} · Pekan 1 {{advice.previous.orders}} · Pekan 2 {{advice.week.orders}}</p>
 <p v-else-if="guide.orders">Pesanan {{guide.orders[0]}} → {{guide.orders[1]}} · ROAS 7 hari {{actualRoas(advice.week,7)}}<span v-if="advice.outlook?.month.actual!=null"> · 30 hari {{multiple(advice.outlook.month.actual)}}</span></p>
</div>
<p>{{advice.reason}}</p>
<p v-if="guide?.target && advice.roas!==guide.target" class="mt-2 font-semibold">{{guide.follow}}</p>
<p v-if="guide?.paused">Batas tes awal {{rp(advice.current.maxTest)}}</p>
<p v-if="advice.cap<advice.current.cap">Batas harian {{rp(advice.current.cap)}} → {{rp(advice.cap)}} ({{signedTrend(100*(advice.cap/advice.current.cap-1))}})</p><p v-if="!guide && advice.roas && advice.roas!==advice.current.roas">Usulan target {{multiple(advice.roas)}}</p></template></div>
<section v-if="guide && !growthDirty" class="my-3 rounded-xl border border-indigo-100 bg-white p-4 text-sm space-y-2">
 <h4 class="font-bold text-indigo-900">{{platform==='shopee'?'Strategi Shopee · ROAS':advice.current.mode==='max'?'TikTok · Max Delivery':'TikTok · Target ROI'}}</h4>
 <p v-if="guide.target && advice.roas===guide.target" class="text-base font-semibold">Target saat ini {{multiple(guide.target)}}</p>
 <p v-if="platform==='shopee' && guide.boostLow!=null" class="rounded-lg bg-indigo-50 p-2">Akselerasi aktif. Jika Shopee menyesuaikan target turun 30%, nilainya menjadi <b>{{multiple(guide.boostLow)}}</b><span v-if="advice.breakEven && guide.boostLow<=advice.breakEven.bep">, sudah menyentuh atau di bawah impas</span>. Hasil aktual bisa berbeda.</p>
 <p v-else-if="platform==='shopee'">Akselerasi {{boostLabel(review.boost).toLowerCase()}}.</p>
 <div v-if="platform==='shopee' && review.demand" class="space-y-2 rounded-lg bg-slate-50 p-3 text-xs">
  <p v-if="['on','off'].includes(review.boost)" class="font-semibold">Setelan tetap · {{review.streak}}/14 hari penuh</p>
  <p v-if="review.boost==='off'">Hari ke-7 untuk pemantauan. Setelah 14 hari nonaktif, sistem menilai serapan anggaran, pesanan, biaya per pesanan dan sisa per pcs sebelum menyarankan aktivasi.</p>
  <p v-if="review.boost==='off' && review.ready14">Serapan pekan lalu {{usagePercent(advice.previous.serapan)}} → pekan ini {{usagePercent(advice.week.serapan)}} · Skenario target turun 30% {{multiple(guide.target?guide.target*0.7:null)}} · Impas {{multiple(advice.current.bepRoas)}}</p>
  <p class="font-semibold">Pembeli dan checkout · 14 hari terakhir</p>
  <p>{{review.demand.orders}} checkout terkirim · {{review.demand.known}} memiliki kode pembeli · {{review.demand.accounts}} akun teridentifikasi.</p>
  <p v-if="review.demand.repeat">{{review.demand.repeat}} checkout berasal dari akun yang juga memesan pada hari yang sama atau berdekatan.</p>
  <p v-if="review.demand.pending" class="text-amber-800">{{review.demand.pending}} nomor khusus belum cocok dengan pengiriman. Belum masuk omzet dari penanda ini.</p>
  <p v-if="review.demand.marked" class="text-amber-800">{{review.demand.marked}} checkout khusus atau terkonsentrasi · {{review.demand.qty}} pcs. Omzet tetap dihitung penuh.<span v-if="review.demand.regularRoas!=null"> Simulasi ROAS tanpa kelompok ini dengan biaya tetap {{multiple(review.demand.regularRoas)}}.</span></p>
  <details><summary class="cursor-pointer text-indigo-700">Cara membaca pembelian berulang</summary>
   <p class="mt-1">Sistem menandai pembelian berulang dari kode yang sama pada hari yang sama atau berurutan, pembelian minimal 5 pcs per akun atau pesanan, serta nomor yang Anda tandai. Ini indikasi, belum tentu seragaman. Checkout tanpa kode tidak dianggap pembeli unik.</p>
   <p class="mt-1">Kenaikan ditahan bila kelompok ini mencapai 20% dari pcs, ada pembelian minimal 5 pcs per akun atau pesanan, atau ada nomor khusus. Untuk pesanan lama atau identitas tersamar, buka Seragaman atau pre-order pada tanggal pemesanan.</p>
  </details>
 </div>
 <p v-else-if="advice.current.mode==='max'">Tidak ada target ROI manual. Pantau batas biaya, laba per pcs dan konten yang menghasilkan pesanan.</p>
 <p v-else>Bandingkan dengan ROI produk non-LIVE di GMV Max. Pesanan organik dapat ikut terhitung. Periksa performa video dan afiliasi sebelum mengubah target.</p>
 <div v-if="guide.orders" class="rounded-lg bg-slate-50 p-3 space-y-1 text-xs">
  <p class="font-semibold">Pekan sebelumnya → 7 hari terakhir</p>
  <p>Pesanan {{guide.orders[0]}} → {{guide.orders[1]}}<span v-if="guide.cpo!=null"> · Biaya per pesanan {{signedTrend(guide.cpo)}}</span></p>
  <p v-if="guide.traffic!=null">Klik iklan {{signedTrend(guide.traffic)}}</p>
  <p v-if="advice.week.actualComplete && advice.previous.actualComplete">Laba setelah pencairan {{rp(advice.previous.profit)}} → {{rp(advice.week.profit)}}</p>
  <p v-else-if="advice.week.scored && advice.previous.scored">Estimasi sisa setelah iklan {{rp(advice.previous.signal)}} → {{rp(advice.week.signal)}}</p>
 </div>
 <p v-if="guide.saving>0 && guide.saving<100">Pada volume dan hasil penjualan yang sama, biaya iklan perlu turun hingga {{count(guide.saving)}}% agar kedua pekan impas. Perubahan target tidak menjamin penghematan sebesar itu.</p>
 <p v-if="guide.change!=null">Pcs {{signedTrend(guide.change)}}<span v-if="guide.costChange!=null"> · Biaya per pcs {{signedTrend(guide.costChange)}}</span> dibanding pekan sebelumnya.</p>
 <p v-if="guide.diagnosis && guide.diagnosis!==advice.reason">{{guide.diagnosis}}</p>
 <details v-if="guide.floor!=null && guide.floor<=1000" class="rounded-lg bg-slate-50 p-2">
  <summary class="cursor-pointer font-semibold">Acuan minimum usaha {{multiple(guide.floor)}}</summary>
  <p class="mt-2 text-xs">Batas biaya tiap pekan dihitung dari {{review.estimated?'estimasi ruang biaya sebelum iklan':'dana cair dikurangi HPP'}} dikurangi sasaran sisa {{rp(advice.current.target)}} per pcs. Omzet dibagi batas itu. Dipakai hasil yang lebih tinggi dari dua pekan dan harus melewati impas. {{guide.boostLow!=null?'Acuan sudah memperhitungkan penyesuaian 30%.':''}} Ini simulasi pada volume tetap. Cocokkan dengan angka di marketplace sebelum mengubah target.</p>
 </details>
 <p v-else-if="guide.target && !guide.paused && !guide.stable" class="text-xs">Setelan ini tercatat {{review.streak}} dari 14 hari berturut-turut. Jika data lengkap dan setelan tetap, evaluasi target setelah {{adPeriod(review.eligibleOn,review.eligibleOn)}}.</p>
 <p v-else-if="guide.target && !guide.paused && !guide.sampleReady" class="text-xs">Acuan target perlu ROAS impas, biaya iklan, minimal 5 pesanan terkirim dan 3 hari penjualan tiap pekan.</p>
 <p v-if="!guide.target || advice.roas===guide.target" class="text-xs text-slate-600">{{guide.follow}}</p>
 <details v-if="platform==='shopee' && guide.target" class="text-xs">
  <summary class="cursor-pointer font-semibold text-indigo-700">Kapan target dinaikkan atau dikembalikan?</summary>
  <p class="mt-2">Untuk penjualan sehat, Fashion OS menguji +3% jika pesanan dan laba terjaga, atau +5% jika pesanan tumbuh minimal 10%, laba naik dan tren 30 hari mendukung. Syarat lain termasuk biaya per pesanan, impas dan serapan iklan. Ini aturan uji internal. Trafik dan pesanan bisa turun.</p>
  <p class="mt-2">Jika hanya target yang berubah, bandingkan setiap pekan uji dengan pekan sebelumnya saat target lama berlaku. Jika pesanan turun minimal 10% dan laba total turun di kedua pekan, pertimbangkan kembali target lama selama margin masih cukup.</p>
 </details>
</section>
<div v-if="review" class="week-label"><b>Evaluasi 7 hari</b><span>{{adPeriod(review.start,review.end)}}</span></div>
        <dl class="ad-kpis"><div v-if="platform==='shopee'&&advice.base!==advice.cap"><dt>Anggaran awal</dt><dd>{{rp(advice.base)}}</dd></div><div><dt>{{platform==='shopee'&&advice.base!==advice.cap?'Batas total':'Anggaran harian'}}</dt><dd>{{rp(advice.cap)}}</dd></div><div><dt>{{platform==='shopee'?'Target ROAS':'Target ROI'}}</dt><dd>{{platform==='tiktok'&&form.settings.mode==='max'?'Max Delivery':platform==='shopee'&&review?.boost==='na'?'Tidak tersedia':data.analysis.current.roas??'Belum diisi'}}</dd></div><div><dt>Omzet model ÷ iklan</dt><dd class="text-indigo-700">{{actualRoas(advice.week,7)}}</dd></div></dl>
<p v-if="data.analysis.alert" role="status" class="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">{{data.analysis.alert}}</p>
<details class="ad-more"><summary>Dasar rekomendasi dan cara hitung</summary>
<p v-if="review?.estimated">Untuk membandingkan dua pekan, Fashion OS mengambil nilai lebih rendah antara omzet terkirim ÷ ROAS impas dan omzet terkirim dikurangi HPP. Biaya iklan dikurangi dari nilai itu untuk mengestimasi sisa. Pastikan ROAS impas mencerminkan potongan toko. Estimasi tidak dicatat sebagai dana cair.</p>
<p v-if="data.analysis.phaseReason">{{data.analysis.phaseReason}}</p>
        <p class="text-xs text-slate-600">ROAS aktual = omzet produk terkirim ÷ biaya iklan terpakai. Termasuk penjualan organik. Tanda — muncul jika data belum lengkap atau biaya iklan nol.</p>
        <p class="text-xs text-slate-500">Saran tidak otomatis mengubah iklan marketplace. Periksa stok dan kelengkapan impor. Batas tes merupakan pengaturan usaha, bukan aturan wajib platform.</p>
      <p>Pesanan yang dikonfirmasi dikirim langsung dihitung meski belum cair. Laba aktual mengikuti pencairan.</p>
    <p class="text-xs text-slate-500">Omzet berdasarkan harga dari file marketplace atau harga master saat konfirmasi pengiriman. Harga master bukan omzet diskon aktual. Penjualan organik dan iklan digabung, bukan atribusi ROAS/ROI platform. Tanggal hari ini belum masuk evaluasi 7 hari penuh.</p>
</details>
<section v-if="advice.growth" class="rounded-xl border border-indigo-100 bg-indigo-50 p-4 text-sm space-y-3">
<div class="flex justify-between items-center gap-2"><b>Simulasi anggaran</b><span class="text-xs">Berdasarkan performa</span></div>
<div class="grid grid-cols-2 gap-2">
<div><small>Penjualan mingguan</small><b>{{pct(advice.growth.growthPct)}}</b></div>
<div><small>Serapan pekan ini</small><b>{{(advice.week.serapan*100).toFixed(1)}}%</b></div>
</div>
<p v-if="growthDirty" class="text-amber-900">Simpan perubahan untuk memperbarui simulasi.</p>
<template v-else-if="advice.growth.options.length">
<p>Untuk uji +{{advice.growth.options[0].percent}}% siapkan minimal {{advice.growth.options[0].stockNeeded}} pcs selama 7 hari, termasuk ukuran dan warna yang laku.</p>
<label class="block font-semibold">Stok siap jual untuk toko ini (pcs)
<input v-model.number="stockCheck" type="number" min="0" step="1" inputmode="numeric" class="field" placeholder="Hanya untuk simulasi" :disabled="busy"></label>
<p v-if="stockCheck!==''&&(!Number.isSafeInteger(stockCheck)||stockCheck<0)" class="text-red-700">Masukkan jumlah pcs bulat minimal 0.</p>
<div v-if="advice.choice" class="bg-white rounded-lg p-3 space-y-1">
<small>Anggaran harian saat ini → usulan</small>
<strong class="text-indigo-800">{{rp(advice.current.cap)}} → {{rp(advice.choice.cap)}}</strong>
<p>Siapkan hingga {{advice.choice.stockNeeded}} pcs untuk 7 hari, sekitar {{Math.ceil(advice.choice.stockNeeded/7)}} pcs per hari. Tambahan {{advice.choice.stockNeeded-advice.week.qty}} pcs dibanding pekan terakhir adalah simulasi kapasitas, bukan pesanan pasti.</p>
<p>Tambahan batas 7 hari {{rp(7*(advice.choice.cap-advice.current.cap))}}</p>
<p>Jika serapan tetap, biaya 7 hari {{rp(advice.choice.projectedSpend)}} dan simulasi sisa {{rp(advice.choice.projectedProfit)}}.</p>
<p v-if="advice.outlook">ROAS jika batas habis dan omzet tetap {{multiple(advice.choice.fullRoas)}}</p>
<p>Jika batas habis, simulasi sisa 7 hari {{rp(advice.choice.simulated)}} · {{rp(advice.choice.per)}}/pcs</p>
<p class="text-xs text-slate-600">Simulasi memakai volume pekan terakhir. Hasil aktual bisa berbeda.</p>
</div></template>
<details><summary class="cursor-pointer font-semibold text-indigo-800">Syarat tiap kenaikan</summary>
<p v-if="review.estimated" class="mt-2">Saat memakai estimasi, uji +10% atau +20% harus tetap memenuhi sasaran sisa per pcs jika ruang biaya menyusut 10% dan anggaran habis. Uji +20% juga memerlukan data 30 hari yang mendukung dan kenaikan pesanan minimal 10%.</p>
<p v-else class="mt-2">Uji +50% perlu pertumbuhan pcs minimal 20%, serapan minimal 90% dan laba minimal Rp20.000/pcs di kedua pekan, biaya per pcs tidak naik, serta stok dan laba simulasi yang cukup.</p>
<p v-for="o in advice.growth.options" :key="o.percent" class="mt-1">+{{o.percent}}% · {{rp(o.cap)}}/hari · minimal {{o.stockNeeded}} pcs<span v-if="advice.outlook"> · ROAS {{multiple(o.fullRoas)}} jika anggaran habis dan omzet tetap</span></p>
<p v-for="o in advice.growth.blocks" :key="o.percent" class="mt-1">+{{o.percent}}% · {{o.block}}</p>
<p class="mt-2 text-xs">Stok diperkirakan dari pcs pekan terakhir ditambah persentase kenaikan. Stok simulasi tidak mengubah inventaris.</p>
</details>
</section>
</section>
<section class="panel ad-comparison">
        <h4 class="font-semibold">Perbandingan performa<button type="button" class="help-btn" aria-label="Bantuan periode evaluasi" @click.stop.prevent="openHelp('periods')">?</button></h4>
        <div v-if="data.trends?.length" class="space-y-3">
          <div class="ad-tabs" role="group" aria-label="Periode evaluasi">
            <button v-for="t in data.trends" :key="t.n" type="button"  :aria-pressed="trendDays===t.n" @click="trendDays=t.n">{{t.n===1?'Harian':t.n+' hari'}}</button>
          </div>
          <template v-if="selectedTrend">
<table class="period-table" aria-label="Perbandingan performa iklan">
<thead><tr><th scope="col">{{trendDays===1?'Harian':trendDays+' hari'}}</th>
<th v-for="(w,i) in trendPair" :key="i" scope="col">{{i?'Sebelumnya':'Terpilih'}}<span>{{adPeriod(w.start,w.end)}}</span>
<em :class="{partial:w.days!==selectedTrend.n||w.todayPartial||!w.complete}">{{w.todayPartial?'Berjalan':w.days+'/'+selectedTrend.n+' hari'}}</em></th></tr></thead>
<tbody>
<tr v-for="metric in adComparison" :key="metric.label" :class="{focusMetric:metric.primary}">
<th scope="row">{{metric.label}}</th><td v-for="(cell,i) in metric.cells" :key="i" :class="{'muted-cell':cell==='—'}">{{cell}}<small v-if="(metric.primary || (metric.costRatio && !trendPair[i].complete)) && cell!=='—'" class="ratio-state" :class="{temporary:!trendPair[i].complete}">{{trendPair[i].complete?'Lengkap':'Sementara'}}</small></td>
</tr>
</tbody></table>
<p class="period-note" :class="{incomplete:!selectedTrend.comparable}">{{selectedTrend.note}}</p>
<details v-if="trendPair.some(w=>w.missingDates?.length)" class="ad-more">
 <summary>Tanggal tanpa catatan biaya</summary>
 <div v-for="(w,i) in trendPair" :key="w.start">
  <p v-if="w.missingDates?.length" class="mt-2 font-semibold">{{i?'Sebelumnya':'Terpilih'}} · {{w.missingDates.length}} hari</p>
  <button v-for="d in w.missingDates" :key="d" type="button" class="mr-2 mb-1 text-indigo-700 underline" :disabled="busy || growthDirty" @click="date=d">{{adPeriod(d,d)}}</button>
 </div>
 <p class="text-xs">{{growthDirty?'Simpan perubahan sebelum berpindah tanggal.':'Pilih tanggal untuk membuka catatan. Isi Rp0 hanya jika memang tidak ada biaya.'}}</p>
</details>
<details class="ad-more"><summary>{{selectedTrend.growth?'Perubahan dan detail periode':'Detail periode'}}</summary>
            <p class="text-xs text-slate-500">{{periodPurpose[trendDays]}}</p>
<p v-for="(w,i) in trendPair" :key="i">{{i?'Sebelumnya':'Terpilih'}} · {{w.days}}/{{selectedTrend.n}} hari tercatat · {{w.todayPartial?'Hari masih berjalan':w.complete?'Catatan tersedia':'Data belum lengkap'}}</p>
<p>ROAS memakai omzet termasuk penjualan organik. Tanda — berarti data belum cukup atau pembagi nol. Laba aktual menunggu pencairan lengkap.</p>
            <div v-if="selectedTrend.growth" class="rounded-lg border p-3 text-sm">
              <b>Perubahan antarperiode</b><p>Penjualan pcs {{pct(selectedTrend.growth.qty)}} · Pesanan {{pct(selectedTrend.growth.orders)}}</p><p>Biaya iklan {{pct(selectedTrend.growth.spend)}} · Biaya/pcs {{pct(selectedTrend.growth.cpa)}}</p><p>Perubahan laba aktual {{rp(selectedTrend.profitGrowth)}}</p>
            </div>
</details>
          </template>
        </div>
        <div v-else v-for="(w,i) in [data.analysis.week,data.analysis.previous]" :key="i" class="rounded-lg bg-slate-50 p-3"><b>{{i===0?'7 hari terakhir':'7 hari sebelumnya'}}</b><p>{{w.days}}/7 hari tercatat · {{count(w.orders)}} pesanan · {{w.qty}} pcs · iklan {{rp(w.spend)}}</p><p>Omzet {{rp(w.omzet)}} · biaya/pesanan {{rp(w.cpo)}} · biaya/pcs {{rp(w.cpa)}}</p></div>
</section>
<section v-if="review" class="panel ad-checks">
<details class="ad-more"><summary>Pemakaian anggaran <span v-if="usageWeek?.n">{{usagePercent(usageWeek.ratio)}} · 7 hari</span></summary>
<section v-if="advice.utilization" class="rounded-xl border bg-white p-3 space-y-3 text-sm">
<h4 class="font-semibold">Pemakaian anggaran sampai {{review.end}}</h4><p class="text-xs text-slate-600">Semua rentang dihitung mundur dari tanggal yang sama. Hari ini belum dihitung. Persentase hanya memakai hari yang tercatat.</p>
<div class="grid grid-cols-3 gap-2">
<div v-for="u in advice.utilization" :key="u.days" class="min-w-0">
<p class="text-xs text-slate-600">{{u.days}} hari terakhir</p><p class="text-xs">{{adPeriod(u.start,u.end)}}</p>
<strong class="tabular-nums">{{usagePercent(u.ratio)}}</strong>
<div class="h-1.5 rounded-full bg-slate-100 overflow-hidden"><div class="h-full rounded-full" :class="u.over?'bg-amber-500':'bg-indigo-600'" :style="{width:Math.min(100,(u.ratio||0)*100)+'%'}"></div></div>
<p class="mt-1 text-xs">{{u.n}} dari {{u.days}} hari tercatat</p>
</div></div>
<div v-if="usageWeek?.n" class="bg-slate-50 p-3 rounded-lg space-y-1 text-xs">
<p class="font-medium">Rata-rata harian · 7 hari terakhir</p>
<strong>{{rp(usageWeek.avg)}} dari {{rp(usageWeek.avgLimit)}}</strong>
<p>Terendah {{rp(usageWeek.min)}} · Tertinggi {{rp(usageWeek.max)}}</p>
<p>Serapan ≥90% pada {{usageWeek.near}} dari {{usageWeek.n}} hari tercatat</p>
<p v-if="!usageWeek.over">Sisa batas rata-rata {{rp((usageWeek.limit-usageWeek.paid)/usageWeek.n)}} per hari</p>
</div>
<p>{{advice.usageNote}}</p>
<details class="text-xs"><summary class="font-semibold text-indigo-700 cursor-pointer">Rincian biaya dan simulasi</summary>
<div v-for="u in advice.utilization" :key="u.days" class="border-b py-2">
<b>{{u.days}} hari · {{u.n}} tercatat</b>
<p>Total terpakai {{rp(u.n?u.paid:null)}} dari {{rp(u.n?u.limit:null)}}</p>
<p>Rata-rata {{rp(u.avg)}}/hari · {{u.zeros}} hari Rp0</p>
</div>
<p class="mt-2">Serapan = total pemakaian ÷ total batas pada hari tercatat. Hari kosong dilewati. Sisa batas bukan saldo akun.</p>
<p v-if="advice.trial" class="mt-2">Jika biaya aktual naik 10% hingga batas yang ada, biaya 7 hari menjadi {{rp(advice.trial.paid)}}. Dengan penjualan dan HPP tetap, simulasi laba {{rp(advice.trial.profit)}} atau {{rp(advice.trial.per)}}/pcs. Ini hanya simulasi.</p>
</details></section>
</details>
<details class="ad-more"><summary>Kelengkapan data <span>{{review.valid14}}/14 hari</span></summary>
<p class="text-xs text-slate-600">Sampai {{review.end}} · Hari berjalan hanya untuk pemantauan.</p>
<div class="grid grid-cols-2 gap-2">
<div v-for="n in [7,14]" :key="n" class="rounded-lg p-3 text-sm" :class="review['ready'+n]?'bg-emerald-50 text-emerald-900':'bg-slate-50'">
<b>{{n===7?'Evaluasi awal':'Dua pekan'}}</b>
<p>{{review['valid'+n]}} / {{n}} hari lengkap</p>
<progress class="w-full accent-indigo-600" :value="review['valid'+n]" :max="n"></progress>
<p class="text-xs">{{review['ready'+n]?'Setelan konsisten per pekan':'Cek kelengkapan dan setelan'}}</p>
</div></div>
<details v-if="review.issues.length" class="text-xs"><summary class="cursor-pointer font-semibold text-indigo-700">Lihat tanggal yang perlu dicek</summary>
<button v-for="item in review.issues" :key="item.date" type="button" class="block py-1.5 text-left underline" :disabled="busy" @click="date=item.date">{{item.date}} · {{item.why}}</button>
<p>Jika setelan memang berubah, tunggu periode baru yang konsisten.</p></details>
<div v-if="review.ready7" class="space-y-2">
<div v-for="(week,i) in [data.analysis.week,data.analysis.previous]" :key="i" class="rounded-lg border p-3 text-xs">
<b>{{i?review.previousStart:review.start}} – {{i?review.previousEnd:review.end}}</b>
<p v-if="platform==='shopee'">Akselerasi · {{i&&!review.ready14?'Belum dapat dibandingkan':boostLabel(i?review.priorBoost:review.boost)}}</p>
<p v-if="!i||review.ready14">{{week.qty}} pcs · Iklan/pcs {{rp(week.cpa)}} · {{review.estimated?'Estimasi sisa':'Laba'}} {{rp(week.signal)}} · Per pcs {{rp(week.unit)}}</p>
</div>
<p class="text-xs text-slate-500">Termasuk penjualan organik. Perbedaan hasil bisa dipengaruhi stok dan promo.</p>
</div></details>
</section>
</aside>
</div>
    <div class="panel space-y-3">
      <h3 class="font-bold text-lg">Laba aktual per model<button type="button" class="help-btn" aria-label="Bantuan Laba aktual per model" @click.stop.prevent="openHelp('actual')">?</button></h3>
      <p class="text-sm text-slate-500">Periode berdasarkan tanggal pesanan, bukan tanggal dana cair. Hanya periode 7 hari dengan catatan iklan dan rincian penghasilan lengkap yang dibandingkan; belum termasuk operasional umum. Pesanan yang belum tercatat di OS tidak ikut.</p>
      <div class="grid gap-3 sm:grid-cols-2"><article v-for="(w,i) in [data.analysis.actual,data.analysis.actualPrevious]" :key="i" class="rounded-lg border p-3"><small>{{i===0?'Periode aktual terbaru':'Periode aktual sebelumnya'}}</small><template v-if="w"><p>7 hari berakhir {{w.end}}</p><strong :class="w.profit<0?'text-red-700':'text-emerald-700'">{{rp(w.profit)}}</strong><p>{{w.qty}} pcs · {{rp(w.per)}} / pcs</p></template><p v-else>Belum lengkap</p></article></div>
      <div class="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm">
        <p class="font-semibold text-emerald-800">Penghasilan otomatis dari Konfirmasi Pesanan Berhasil <button type="button" class="help-btn" aria-label="Bantuan penghasilan otomatis" @click.stop.prevent="openHelp('autoIncome')">?</button></p>
        <p class="mt-1 text-slate-700">Tidak perlu impor penghasilan lagi di sini. Laba diperbarui dari pesanan yang sudah dikonfirmasi cair saat halaman dimuat.</p>
        <p class="mt-1 text-xs text-slate-600">{{data.autoCount||0}} pesanan dengan dana cair tercatat · {{data.mixed||0}} pesanan campuran belum dapat dibagi per model · {{data.payoutMismatch||0}} pesanan dengan selisih sumber dana.</p>
      </div>
    </div>
    <div class="panel">
      <h3 class="font-bold">Riwayat 30 hari<button type="button" class="help-btn" aria-label="Bantuan Riwayat 30 hari" @click.stop.prevent="openHelp('history')">?</button></h3>
      <div class="my-2 text-sm text-slate-700">
        <p><b>Estimasi laba dari omzet</b> = omzet harga jual − HPP − biaya iklan. Potongan marketplace belum dihitung.</p>
        <p><b>Laba aktual</b> = dana dilepas yang sudah dikonfirmasi − HPP − biaya iklan. Tampil setelah semua pesanan hari itu lengkap dan hari berakhir.</p>
      </div>
      <p class="mt-1 mb-3 text-xs text-slate-500">Biaya per pesanan dihitung dari seluruh pesanan model yang tercatat, termasuk organik. Tanda — berarti data belum diisi atau pembagi nol. Klik Catat pengeluaran untuk membukukan biaya iklan terpakai sebagai biaya operasional.</p>
      <div class="ads-history"><table><thead><tr>
        <th>Tanggal</th><th>Penjualan</th><th>Omzet / ROAS aktual</th><th>Iklan</th><th>Biaya iklan</th><th>Interaksi</th><th>Estimasi laba dari omzet</th><th>Laba aktual</th><th>Pengeluaran</th>
      </tr></thead><tbody><tr v-for="r in [...data.rows].reverse()" :key="r.date">
        <td data-title="Tanggal"><button class="text-indigo-700 underline" @click="date=r.date">{{r.date.split('-').reverse().join('/')}}</button><small v-if="platform==='shopee'&&r.logged">Akselerasi {{boostLabel(r.settings?.rapidBoost)}}</small></td>
        <td data-title="Penjualan">{{count(r.orderCount)}} pesanan<small>{{count(r.qty)}} pcs</small></td>
        <td data-title="Omzet">{{rp(r.omzet)}}<small>ROAS {{actualRoas(r)}}</small><small v-if="r.settings?.bepRoas">Impas {{multiple(r.settings.bepRoas)}}</small></td>
        <td data-title="Iklan">{{r.logged?rp(r.spend):'Belum diisi'}}</td>
        <td data-title="Biaya iklan">{{rp(r.cpo)}} / pesanan<small>{{r.logged&&r.qty?rp(r.spend/r.qty):'—'}} / pcs</small></td>
        <td data-title="Interaksi">{{count(r.views)}} tayangan<small>{{count(r.clicks)}} klik · {{count(r.cart)}} keranjang</small></td>
        <td data-title="Estimasi laba dari omzet">{{rp(r.estimatedProfit)}}</td>
        <td data-title="Laba aktual">{{r.pendingQty ? r.pendingQty+' pcs belum cair' : r.missingPayout ? 'Nominal belum ada' : !r.logged ? 'Iklan belum diisi' : !r.qty ? '—' : r.final ? rp(r.profit) : r.date===today ? 'Hari berjalan' : 'Periksa rincian'}}</td>
        <td data-title="Pengeluaran">
          <span v-if="!r.logged" class="text-slate-400">—</span>
          <span v-else-if="r.expensePosted&&r.expenseAmount===r.spend" class="text-xs font-semibold text-emerald-700">Sudah dicatat</span>
          <span v-else-if="!r.expensePosted&&r.spend===0" class="text-xs text-slate-500">Tidak ada biaya</span>
          <button v-else type="button" class="rounded-md border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-xs font-semibold text-indigo-700 disabled:opacity-50" :disabled="busy||!subscriptionActive" @click="postExpense(r)">{{r.expensePosted?(r.spend===0?'Hapus pengeluaran':'Perbarui pengeluaran'):'Catat pengeluaran'}}</button>
        </td>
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
/* global defineProps, defineEmits */
import {ref,computed,watch,onMounted,nextTick} from 'vue';
import {auth} from '../firebase.js';
import {loadMonitorV4, markSharedDirty} from '../shared-read-v4.js';
import bepPolicy from '../../server/roas-bep.cjs';
import analytics from '../../server/ads-analytics.cjs';
const props=defineProps({userId:{type:String,default:''},subscriptionActive:{type:Boolean,default:false},platform:{type:String,default:'shopee'},settingsData:{type:Object,default:()=>({})}});
const emit=defineEmits(['expense-updated']);
const brand=computed(()=>props.platform==='tiktok'?'TikTok':'Shopee');
const p=Object.fromEntries(new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Jakarta',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date()).map(x=>[x.type,x.value]));
const today=p.year+'-'+p.month+'-'+p.day;
const channels=ref([]),models=ref([]),channel=ref(''),model=ref(''),date=ref(today),busy=ref(false),error=ref(''),message=ref(''),data=ref(null);
const form=ref({settings:{},spend:'',condition:''});
const hasExtraBudget=ref(false);
const previousCap=ref(null);
function loadBudget(settings){
 hasExtraBudget.value=props.platform==='shopee'&&Number(settings.cap)>Number(settings.base);
 previousCap.value=hasExtraBudget.value?settings.cap:null;
}
const dailyBudget=computed({
 get:()=>form.value.settings.base,
 set:value=>{
  form.value.settings.base=value;
  if(!hasExtraBudget.value)form.value.settings.cap=value;
 }
});
function toggleExtraBudget(enabled){
 const settings=form.value.settings;
 if(!enabled){
  previousCap.value=settings.cap;
  settings.cap=settings.base;
 }else{
  settings.cap=previousCap.value>settings.base?previousCap.value:'';
 }
 hasExtraBudget.value=enabled;
}

const day=computed(()=>data.value?.rows.find(r=>r.date===date.value)||{});
const rp=v=>v===null||v===undefined?'—':'Rp'+Math.round(v).toLocaleString('id-ID');
const count=v=>v===null||v===undefined?'—':Number(v).toLocaleString('id-ID');
const boostLabel=v=>({on:'Aktif',off:'Nonaktif',na:'Tidak tersedia'})[v]||'Belum dicek';
const stockCheck=ref('');
const growthDirty=computed(()=>{
 const current=data.value?.current;
 if(!current)return false;
 const saved={...current,lossLimit:current.lossLimit||null,manualCap:current.manualCap||null};
 const fields=['lossLimit','manualCap','cap','bepRoas','roas','target','mode','rapidBoost','base'];
 return (form.value.specialOrders||'')!==(day.value.specialOrders||[]).join('\n')||['views','clicks'].some(k=>String(form.value[k]??'')!==String(day.value[k]??''))||form.value.spend!==day.value.spend&&form.value.spend!==''||form.value.condition!==(day.value.condition||'Tidak tahu')||
 fields.some(k=>String(form.value.settings[k]??'')!==String(saved[k]??({mode:'target',rapidBoost:props.platform==='shopee'?'unknown':''}[k]??'')));
});
const advice=computed(()=>data.value?analytics.selectGrowth(data.value.analysis,growthDirty.value?'':stockCheck.value):null);
const guide=computed(()=>advice.value?.targetGuide);
const bepInput=computed(()=>bepPolicy.readBep(form.value.settings.bepRoas));
const activeTarget=computed(()=>(props.platform==='shopee'?form.value.settings.rapidBoost==='na':form.value.settings.mode==='max')?null:form.value.settings.roas);
const dailyBep=computed(()=>bepPolicy.compare(day.value,bepInput.value,activeTarget.value));
const signedTrend=n=>n.toLocaleString('id-ID',{maximumFractionDigits:1,signDisplay:'exceptZero'})+'%';
const multiple=n=>Number.isFinite(n)?n.toLocaleString('id-ID',{minimumFractionDigits:2,maximumFractionDigits:4})+'×':'—';
const review=computed(()=>data.value?.analysis.evaluation);
const usageWeek=computed(()=>data.value?.analysis.utilization?.[0]);
const usagePercent=v=>Number.isFinite(v)?(v*100).toLocaleString('id-ID',{maximumFractionDigits:1})+'%':'—';
const trendDays=ref(7);
function actualRoas(row,days=1){
 if(!row||row.duplicate||row.missingPriceQty||!Number.isFinite(row.omzet)||!(row.spend>0))return '—';
 if(row.days!=null?row.days!==days:!row.logged)return '—';
 return (row.omzet/row.spend).toLocaleString('id-ID',{minimumFractionDigits:2,maximumFractionDigits:2})+'×';
}
function adPeriod(start,end){
 if(!start||!end)return '—';
 const fmt=d=>new Intl.DateTimeFormat('id-ID',{day:'numeric',month:'short',timeZone:'UTC'}).format(new Date(d+'T00:00:00Z'));
 if(start===end)return fmt(start);
 return (start.slice(0,7)===end.slice(0,7)?Number(start.slice(-2)):fmt(start))+'–'+fmt(end);
}
const selectedTrend=computed(()=>data.value?.trends?.find(t=>t.n===trendDays.value));
const trendPair=computed(()=>selectedTrend.value?[selectedTrend.value.current,selectedTrend.value.previous]:[]);
const adComparison=computed(()=>[
 ['ROAS aktual',w=>Number.isFinite(w.roas)?w.roas.toLocaleString('id-ID',{minimumFractionDigits:2,maximumFractionDigits:2})+'×':'—'],['Omzet',w=>rp(w.omzet)],['Biaya iklan',w=>rp(w.spend)],
 ['Pesanan',w=>count(w.orders)],['Terjual',w=>count(w.qty)+' pcs'],['Iklan / pcs',w=>rp(w.cpa)],
 ['Iklan / pesanan',w=>rp(w.cpo)],['Laba aktual',w=>rp(w.profit)]
].map(([label,format],i)=>({label,primary:i===0,costRatio:i===5||i===6,cells:trendPair.value.map(format)})));
const periodPurpose={1:'Pantau biaya, pesanan dan kondisi hari terpilih.',3:'Deteksi awal perubahan; bukan alasan langsung mengubah target.',7:'Dasar utama evaluasi strategi, dibandingkan tujuh hari sebelumnya.',14:'Bandingkan dua minggu dengan dua minggu sebelumnya.',30:'Pantau arah perkembangan satu bulan dibandingkan 30 hari sebelumnya.'};
const pct=v=>Number.isFinite(v)?(v>0?'+':'')+v.toLocaleString('id-ID',{maximumFractionDigits:1})+'%':'—';
const helpTexts={"autoIncome":["Penghasilan otomatis","Dana dilepas dibaca dari transaksi yang sudah dikonfirmasi cair. Untuk pesanan satu model, laba aktual = dana dilepas − HPP − biaya iklan harian. Tidak perlu centang apa pun saat konfirmasi pesanan. Pesanan campuran yang belum dapat dialokasikan per model tetap ditandai belum lengkap. Rumus memakai dana sebelum potongan iklan/top-up; periksa rincian jika dana sudah dipotong. Catatan penghasilan lama tetap dibaca bila tersedia. Pencatatan biaya ke Keuangan hanya dilakukan melalui tombol Catat pengeluaran."],"periods":["Perbandingan periode","Pilih Harian, 3, 7, 14 atau 30 hari. Setiap periode dibandingkan dengan periode sebelumnya yang sama panjang. Untuk 3 hari ke atas, hari ini yang belum selesai dikeluarkan. Data belum lengkap tidak dianggap nol. Rekomendasi perubahan iklan tetap menggunakan evaluasi utama tujuh hari dan pengaman laba aktual."],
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
    "Jumlah pcs dari pesanan valid di toko ini hingga tanggal yang dipilih. Pesanan yang belum diimpor belum terhitung."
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
    "ROAS aktual",
    "Omzet seluruh penjualan tercatat dibagi biaya iklan. Bukan ROAS atau ROI resmi marketplace karena termasuk penjualan organik."
  ],
  "daily": [
    "Catatan iklan harian",
    "Isi biaya terpakai setiap hari. Pilih kondisi jika sudah diketahui. Pengaturan cukup diisi pertama kali atau ketika berubah. Simpan setelah memeriksa tanggal, toko, dan model."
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
  "profitTarget": [
    "Target sisa / pcs",
    "Target sisa dari penghasilan bersih marketplace dikurangi HPP dan biaya iklan per pcs, sebelum operasional umum. Contoh Rp10.000. Hanya target evaluasi, bukan potongan keuangan."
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
    "Simpan catatan toko, model, dan tanggal terpilih. Menyimpan ulang tanggal yang sama memperbarui catatan iklan saja. Gunakan Catat pengeluaran atau Perbarui pengeluaran pada riwayat untuk membukukan biaya."
  ],
  "advice": [
    "Saran iklan",
    "Rekomendasi memakai pesanan terkirim, biaya, ROAS impas dan setelan iklan. Pencairan lengkap memperbarui penilaian. Sistem tidak otomatis mengubah iklan marketplace. Periksa stok dan data sebelum menerapkannya."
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
 stockCheck.value='';
 const g=++generation;data.value=null;error.value='';if(!channel.value||!model.value||!date.value||date.value>today){busy.value=false;return;}
 busy.value=true;try{const all=await loadMonitorV4(props.userId);const ctx=analytics.adsContext(props.settingsData,channel.value,props.platform);const r=analytics.calculateAds({ctx,model:model.value,date:date.value,today,platform:props.platform,transactions:all.transactions,logRows:all.logs.filter(r=>r.platform===props.platform),reportRows:all.reports.filter(r=>r.platform===props.platform),expenses:all.expenses});if(g!==generation)return;data.value=r;const d=r.rows.find(x=>x.date===date.value);loadBudget(r.current);form.value={settings:{mode:'target',...r.current,lossLimit:r.current.lossLimit>0?r.current.lossLimit:null,manualCap:r.current.manualCap>0?r.current.manualCap:null,step:10,growthLimit:50,...(props.platform==='shopee'?{rapidBoost:r.current.rapidBoost||'unknown'}:{}),stage:'auto',margin:null},spend:d?.logged?d.spend:'',condition:d?.condition||'Tidak tahu',views:d?.views??'',clicks:d?.clicks??'',cart:d?.cart??'',specialOrders:(d?.specialOrders||[]).join('\n')};}catch(e){if(g===generation)error.value=e.message;}finally{if(g===generation)busy.value=false;}
}
watch([channel,model,date],()=>{message.value='';load();});
onMounted(async()=>{busy.value=true;try{const r=await api('channels');channels.value=r.channels;models.value=r.models;channel.value=r.channels.length===1?r.channels[0].id:'';model.value=r.models.length===1?r.models[0]:'';}catch(e){error.value=e.message;}finally{busy.value=false;}});
async function postExpense(row){
 if(busy.value||!props.subscriptionActive||!row.logged)return;
 const name=brand.value,shop=channels.value.find(c=>c.id===channel.value)?.name||channel.value;
 const prompt=row.spend===0?'Hapus pengeluaran iklan yang terhubung dengan tanggal ini?':(row.expensePosted?'Perbarui':'Catat')+' biaya iklan '+name+' / '+shop+' / '+model.value+' tanggal '+row.date+' sebesar '+rp(row.spend)+' sebagai pengeluaran operasional? Pastikan biaya ini belum dicatat manual atau dipotong sebagai biaya iklan pada dana dilepas agar tidak dihitung dua kali.';
 if(!window.confirm(prompt))return;
 const g=generation;
 busy.value=true;error.value='';message.value='';
 try{
  const result=await api('post_expense',{date:row.date,expectedSpend:row.spend});
  markSharedDirty('finance');emit('expense-updated',result);
  if(g!==generation)return;
  row.expensePosted=!result.removed;
  row.expenseAmount=result.removed?null:row.spend;
  message.value=result.removed?'Pengeluaran iklan dihapus.':result.already?'Pengeluaran sudah tercatat.':'Pengeluaran operasional iklan berhasil disimpan di Keuangan.';
 }catch(e){if(g===generation)error.value=e.message;}finally{if(g===generation)busy.value=false;}
}
function showInvalid(event){
 let section=event.target.closest('details');
 while(section){section.open=true;section=section.parentElement?.closest('details');}
}
async function save(){
 if(busy.value||!props.subscriptionActive)return;
 const savedBep=bepInput.value;
 if(Number.isNaN(savedBep)){error.value='Periksa ROAS impas di Anggaran dan target.';return;}
 const {base,cap}=form.value.settings;
 if(props.platform==='shopee'&&(!Number.isSafeInteger(base)||base<1||!Number.isSafeInteger(cap)||(hasExtraBudget.value?cap<=base:cap!==base))){
  error.value='Periksa anggaran harian dan batas total di Anggaran dan target.';return;
 }
 const spend=form.value.spend,savedBoost=form.value.settings.rapidBoost;
 const lossLimit=form.value.settings.lossLimit||null,manualCap=form.value.settings.manualCap||null;
 if(!Number.isSafeInteger(spend)||spend<0){error.value='Isi biaya dalam rupiah bulat, minimal Rp0.';return;}
 busy.value=true;error.value='';message.value='';
 try{
  const result=await api('save',{...form.value,settings:{...form.value.settings,bepRoas:savedBep,launchDays:7,priorQty:0,lossLimit,manualCap}});
  if(!result.saved)throw Error('Penyimpanan belum terkonfirmasi. Periksa riwayat.');
  markSharedDirty('ads');
  await load();
  if(error.value||!day.value.logged||day.value.spend!==spend||(day.value.settings?.lossLimit??null)!==lossLimit||(day.value.settings?.manualCap??null)!==manualCap||(day.value.settings?.bepRoas??null)!==savedBep|| (props.platform==='shopee'&&((day.value.settings?.rapidBoost||'unknown')!==savedBoost||day.value.settings?.base!==base||day.value.settings?.cap!==cap))){
   error.value='Server menerima catatan. Muat ulang untuk memeriksa nominal sebelum membukukan biaya.';return;
  }
  message.value=model.value+' · '+rp(spend)+' tersimpan untuk '+date.value+'.';
 }catch(e){error.value=e.message;}finally{busy.value=false;}
}
const exportingAds=ref(false),exportNotice=ref('');
async function exportAds(){
 if(exportingAds.value)return;
 exportingAds.value=true;
 exportNotice.value='Menyiapkan laporan semua toko dan model…';
 try{
  const uid=props.userId;
  const [all,X]=await Promise.all([loadMonitorV4(uid),import('xlsx')]);
  if(!uid||uid!==props.userId)throw Error('Akun berubah. Silakan buka ulang halaman.');
  if(!all.logs.length){exportNotice.value='Belum ada catatan iklan tersimpan.';return;}
  const groups=new Map(),dailyRows=[],summaryRows=[],raw=[];
  const ratio=(a,b)=>Number.isFinite(a)&&b>0?a/b:null;
  const pct=(a,b)=>ratio(a,b)===null?null:100*a/b;
  for(const log of all.logs){
   const key=JSON.stringify([log.platform,String(log.channelId),log.model]);
   if(!groups.has(key))groups.set(key,[]);
   groups.get(key).push(log);
  }
  for(const logs of groups.values()){
   logs.sort((a,b)=>a.date.localeCompare(b.date));
   const {platform,channelId,model}=logs[0],ctx=analytics.adsContext(props.settingsData,String(channelId),platform);
   const id=[platform==='shopee'?'Shopee':'TikTok',ctx.channel?.name||String(channelId),model];
   const byDate=new Map(logs.map(l=>[l.date,l]));
   for(const l of logs){
    const s=l.settings||{};
    raw.push([...id,l.date,l.spend,l.views,l.clicks,l.cart,l.condition,s.base,s.cap,s.mode,s.roas,s.bepRoas??null,s.rapidBoost,s.target,s.margin,s.lossLimit,s.minTest,s.maxTest,String(channelId)]);
   }
   const first=logs[0].date,last=logs[logs.length-1].date;
   if(!ctx.channel||!ctx.models.includes(model)||byDate.size!==logs.length){
    summaryRows.push([...id,first,last,logs.length,'Cek data asli • toko/model tidak aktif atau tanggal ganda']);continue;
   }
   const rows=[];
   const reportRows=all.reports.filter(l=>l.platform===platform);
   for(let end=last>today?last:today;end>=first;){
    const result=analytics.calculateAds({ctx,model,date:end,today,platform,transactions:all.transactions,logRows:logs,reportRows,expenses:all.expenses});
    const start=result.rows.reduce((d,r)=>r.date<d?r.date:d,end);
    rows.push(...result.rows.filter(r=>r.date>=first));
    const next=new Date(start+'T00:00:00Z');
    next.setUTCDate(next.getUTCDate()-1);
    end=next.toISOString().slice(0,10);
    await new Promise(resolve=>setTimeout(resolve,0));
   }
   rows.sort((a,b)=>a.date.localeCompare(b.date));
   const recorded=rows.filter(r=>r.logged);
   if(recorded.length!==logs.length)throw Error('Jumlah catatan tidak cocok. Coba muat ulang.');
   const sum=k=>recorded.every(r=>Number.isFinite(r[k]))?recorded.reduce((n,r)=>n+r[k],0):null;
   const spend=sum('spend'),clicks=sum('clicks'),qty=sum('qty'),revenue=recorded.some(r=>r.duplicate)?null:sum('omzet');
   summaryRows.push([...id,first,last,logs.length,rows.length-logs.length+' hari belum diisi',spend,sum('views'),clicks,ratio(spend,clicks),sum('cart'),sum('orderCount'),qty,revenue,ratio(revenue,spend),ratio(spend,qty),sum('pendingQty'),sum('settledQty')]);
   for(const r of rows){
    const s=r.settings,cost=r.logged?r.spend:null;
    const status=[!r.logged&&'Belum diisi',r.date===today&&'Hari berjalan',r.pendingQty&&'Belum cair',r.missingPayout&&'Dana belum lengkap',r.missingPriceQty&&'Harga belum lengkap',r.missingCost&&'HPP belum lengkap',r.duplicate&&'Duplikat',r.unresolved&&'Perlu diperiksa',r.shipDateQty&&'Pakai tanggal kirim'].filter(Boolean).join(' • ');
    dailyRows.push([...id,r.date,status||'Tercatat',cost,r.views,r.clicks,ratio(cost,r.clicks),pct(r.clicks,r.views),r.cart,r.orderCount,r.qty,r.omzet,r.duplicate?null:ratio(r.omzet,cost),r.cpo,ratio(cost,r.qty),r.pendingQty,r.settledQty,r.missingCost?null:r.hpp,r.estimatedProfit,r.final&&r.qty&&r.valid?r.profit:null,r.condition,s.base,s.cap,pct(cost,s.cap),s.mode,s.roas,s.bepRoas??null,platform==='shopee'?boostLabel(s.rapidBoost):null,r.expensePosted?r.expenseAmount:null,r.actualCount?r.actualNet:null,r.actualCount]);
   }
  }
  const book=X.utils.book_new(),keys=['Platform','Toko','Model'];
  const sheet=(name,head,body)=>{
   const ws=X.utils.aoa_to_sheet([head,...body]);
   ws['!cols']=head.map((h,i)=>({wch:Math.min(60,Math.max(15,h.length+3,...body.slice(0,100).map(row=>String(row[i]??'').length+2)))}));
   ws['!autofilter']={ref:ws['!ref']};
   for(const v of Object.values(ws))if(v.t==='n')v.z=Number.isInteger(v.v)?'#,##0':'#,##0.00';
   X.utils.book_append_sheet(book,ws,name);
  }
  sheet('Ringkasan',[...keys,'Mulai','Catatan terakhir','Hari diisi','Cakupan s.d. '+today,'Biaya iklan','Tayangan','Klik','CPC','Keranjang','Pesanan','Pcs','Omzet','ROAS aktual','Iklan per pcs','Pcs belum cair','Pcs cair'],summaryRows);
  sheet('Harian',[...keys,'Tanggal','Status','Biaya iklan','Tayangan','Klik','CPC','CTR (%)','Keranjang','Pesanan','Pcs','Omzet','ROAS aktual','Iklan per pesanan','Iklan per pcs','Pcs belum cair','Pcs cair','HPP','Estimasi laba','Laba aktual','Kondisi','Anggaran awal','Batas harian','Serapan (%)','Mode','Target ROAS atau ROI','ROAS impas','Akselerasi','Iklan dibukukan','Dana teralokasi','Pesanan teralokasi'],dailyRows);
  sheet('Data asli',[...keys,'Tanggal','Biaya iklan','Tayangan','Klik','Keranjang','Kondisi','Anggaran awal','Batas harian','Mode','Target ROAS atau ROI','ROAS impas','Kode akselerasi','Target laba per pcs','Margin','Batas rugi','Tes minimum','Tes maksimum','ID toko'],raw);
  sheet('Panduan',['Keterangan','Cara membaca laporan Fashion OS'],[
   ['Tanggal laporan',today],['Ringkasan','Hanya hari yang diisi, termasuk hari ini jika dicatat.'],
   ['Harian','Sejak catatan pertama tiap model di toko sampai hari ini.'],
   ['Data asli','Semua catatan tersimpan termasuk toko atau model lama.'],
   ['Sel kosong','Tidak tersedia, belum lengkap atau pembagi nol.'],
   ['Mata uang','Semua nominal dalam rupiah. CTR dan serapan dalam persen.'],
   ['ROAS aktual','Omzet terkirim termasuk organik dibagi biaya iklan.'],
   ['CPC dan CTR','Biaya dibagi klik. CTR adalah klik dibagi tayangan × 100.'],
   ['Estimasi laba','Omzet dikurangi HPP dan iklan sebelum potongan platform.'],
   ['Laba aktual','Dana teralokasi dikurangi HPP dan iklan setelah lengkap.'],
   ['Dana teralokasi','Bisa parsial. Periksa jumlah pesanan dan pcs belum cair.'],
   ['Tanggal','Tanggal pesanan atau tanggal kirim jika tidak tersedia.']
  ]);
  if(uid!==props.userId)throw Error('Akun berubah. Buka ulang halaman.');
  X.writeFile(book,'Fashion-OS-Iklan-'+today+'.xlsx',{compression:true});
  exportNotice.value='Laporan siap diunduh • '+raw.length+' catatan tersimpan dari '+groups.size+' kombinasi toko dan model.';
 }catch(e){exportNotice.value='Ekspor gagal. '+e.message;}
 finally{exportingAds.value=false;}
}
</script>
<style scoped>
.panel{background:#fff;border:1px solid #e2e8f0;border-radius:12px;padding:16px;min-width:0;color:#334155}.panel strong{display:block;font-size:1.2rem;overflow-wrap:anywhere}.panel small{display:block;color:#64748b}.field{display:block;width:100%;min-width:0;border:1px solid #cbd5e1;background:white;color:#1e293b;border-radius:8px;padding:9px;margin-top:4px}.primary{background:#4f46e5;color:white;padding:9px 15px;border-radius:8px;font-weight:600}.primary:disabled{opacity:.5}th,td{text-align:left;padding:8px;border-bottom:1px solid #e2e8f0;white-space:nowrap}dt{font-size:.8rem;color:#64748b}dd{font-weight:600}
.help-btn{display:inline-flex;vertical-align:middle;align-items:center;justify-content:center;width:20px;height:20px;margin-left:5px;border:1px solid #94a3b8;border-radius:50%;background:#f8fafc;color:#475569;font-size:12px;font-weight:700;line-height:1;cursor:pointer}.help-btn:hover,.help-btn:focus-visible{background:#e0e7ff;color:#3730a3;border-color:#6366f1}.help-overlay{position:fixed;inset:0;z-index:1000;display:flex;align-items:center;justify-content:center;padding:16px;background:rgba(15,23,42,.45)}.help-dialog{width:100%;max-width:480px;max-height:85vh;overflow:auto;border-radius:16px;background:white;color:#334155;padding:20px;box-shadow:0 20px 50px rgba(15,23,42,.25)}.help-close{font-size:24px;line-height:1;color:#475569;padding:4px 8px}
.daily-options{border-top:1px solid #e2e8f0;padding-top:12px;font-size:.875rem}.daily-options summary{cursor:pointer;color:#334155;font-weight:600}.daily-options summary span{display:block;font-weight:400;color:#64748b;font-size:.78rem;margin-top:3px}.daily-options[open] summary{color:#4338ca}.field:focus-visible,summary:focus-visible{outline:2px solid #6366f1;outline-offset:2px}

.ads-history{container-type:inline-size;min-width:0}
.ads-history table{width:100%;table-layout:fixed;font-size:13px;line-height:1.45;font-variant-numeric:tabular-nums}
.ads-history th,.ads-history td{white-space:normal;padding:10px 5px;vertical-align:top;overflow-wrap:anywhere}
.ads-history th{background:#f1f5f9;color:#334155}
.ads-history small{font-size:12px;margin-top:3px}
.ads-history button{white-space:normal;max-width:100%;padding-inline:4px;overflow-wrap:anywhere}
.ads-history tr:nth-child(even){background:#f8fafc}
@container (max-width:1050px){
.ads-history table,.ads-history tbody{display:block}
.ads-history thead{display:none}
.ads-history tr{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));border:1px solid #dbe3ed;border-radius:10px;margin-bottom:12px;padding:6px}
.ads-history td{border:0;padding:6px}
.ads-history td::before{content:attr(data-title);display:block;font-weight:600;font-size:12px;color:#475569;margin-bottom:3px}
}
@container (max-width:520px){.ads-history tr{grid-template-columns:repeat(2,minmax(0,1fr))}.ads-history td:last-child{grid-column:1/-1}}

.ad-workspace{container-type:inline-size;color:#17243b;font-variant-numeric:tabular-nums}
.ad-heading,.ad-title,.week-label{display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px}
.ad-heading h2{font-size:24px;font-weight:750;letter-spacing:-.03em}
.ad-heading p,.week-label span,.ad-kpis dt{font-size:13px;color:#57677d}
.ad-heading>span,.phase{padding:5px 11px;border-radius:20px;background:#eef2ff;color:#4338ca;font-size:12px;font-weight:600}
.ad-columns{display:grid;grid-template-columns:minmax(0,.94fr) minmax(0,1.06fr);align-items:start;gap:18px}
.ad-insights{display:grid;gap:16px;min-width:0;grid-template-columns:minmax(0,1fr)}
.ad-workspace .panel,.ad-filter{border-radius:16px;box-shadow:0 2px 5px #17243b05}
.ad-metrics .panel strong{margin:5px 0;color:#142039}
.ad-insights>.panel{padding:20px;font-size:14px;line-height:1.55}
.ad-summary> *+*,.ad-comparison> *+*{margin-top:14px}
.ad-tip{background:linear-gradient(110deg,#eef2ff,#f6f8ff);padding:16px;border-radius:12px}
.tip-label{display:flex;gap:6px;align-items:center;font-weight:600;font-size:12px;color:#483ac3}
.ad-tip h4,.ad-comparison>h4{font-size:18px;font-weight:700;letter-spacing:-.02em;color:#192440}
.ad-tip h4{margin:6px 0}
.target-move{margin:8px 0;padding:10px 12px;background:white;border-radius:9px;color:#3730a3}
.target-move p{font-size:12px;margin-top:4px}
.ratio-state{display:block;font-size:11px;font-weight:600;color:#04745d}
.ratio-state.temporary{color:#92400e}
.ad-tip p{color:#40516a}
.ad-kpis{display:grid;grid-template-columns:repeat(auto-fit,minmax(110px,1fr));gap:10px}
.ad-kpis dd{font-weight:700;font-size:17px;overflow-wrap:anywhere}
.ad-more{border-top:1px solid #e6ebf2;padding-top:13px;font-size:13px}
.ad-more>summary{cursor:pointer;font-weight:600;color:#4244ae}
.ad-more>summary span{float:right;color:#475569}
.ad-more>*+*{margin-top:10px}
.ad-checks .ad-more:first-child{border:0;padding:0 0 14px}
.ad-tabs{display:grid;grid-template-columns:repeat(5,1fr);background:#f1f4f9;border-radius:11px;padding:4px}
.ad-tabs button{border-radius:8px;padding:8px 0;font-weight:600;color:#475569;font-size:13px}
.ad-tabs button:hover{background:#e2e8f0}
.ad-tabs button[aria-pressed=true]{background:#4941cc;color:white;box-shadow:0 2px 4px #312e8126}
.ad-comparison{container-type:inline-size}
.period-table{width:100%;table-layout:fixed;border-collapse:collapse;font-size:14px}
.period-table :is(th,td){padding:10px 6px;text-align:right;border-bottom:1px solid #e8edf4;white-space:normal;overflow-wrap:anywhere;color:#475569;background:white}
.period-table th:first-child{width:30%;text-align:left;font-weight:500}
.period-table thead th{vertical-align:top;font-size:13px}
.period-table thead span{display:block;font-size:12px;font-weight:400;margin:3px 0}
.period-table em{display:inline-block;font-style:normal;color:#04745d;background:#e5f8f1;border-radius:10px;padding:1px 8px;font-size:11px}
.period-table em.partial{background:#fff2d6;color:#8f4b0e}
.period-table tr>:nth-child(2){color:#192440;font-weight:650}
.period-table .focusMetric>*{background:#f1f3ff;color:#3931ae;font-weight:700}
.period-table .focusMetric td:nth-child(2){font-size:17px;color:#4035bf}
.period-table tr .muted-cell{color:#748299}
.period-note{padding:11px 13px;border-radius:10px;background:#f5f7fa;font-size:13px}
.period-note.incomplete{background:#fff7e7;color:#824510}
@container (max-width:880px){.ad-columns{grid-template-columns:minmax(0,1fr)}}
@container (max-width:490px){.ad-insights>.panel,.ad-metrics .panel{padding:12px}.ad-metrics .panel strong{font-size:16px}.ad-kpis{grid-template-columns:repeat(auto-fit,minmax(88px,1fr))}.ad-kpis dd{font-size:15px}.ad-kpis dt{font-size:12px}}
@container (max-width:395px){.period-table,.period-table thead th,.ad-tabs button{font-size:12px}.period-table :is(th,td){padding:9px 2px}.period-table thead span{font-size:11px}}
</style>
