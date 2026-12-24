<template>
<section class="mx-auto max-w-7xl space-y-5 p-4 sm:p-8">
<header><h2 class="text-2xl font-bold text-slate-800">Pendataan Iklan {{brand}}</h2><p class="text-sm text-slate-500">Catat pemakaian per model dan tanggal. Pcs, omzet dan HPP mengikuti pesanan yang dikonfirmasi dikirim.</p></header>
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
    <p class="text-xs text-slate-500">Omzet berdasarkan harga dari file marketplace atau harga master saat konfirmasi pengiriman. Harga master bukan omzet diskon aktual. Penjualan organik dan iklan digabung, bukan atribusi ROAS/ROI platform. Tanggal hari ini belum masuk evaluasi 7 hari penuh.</p>
    <p v-if="day.proxyQty||day.unresolved||day.missingPriceQty" class="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">Ada data tanggal, retur, harga atau rincian penghasilan yang belum lengkap. Jangan anggap omzet/laba kosong sebagai nol.</p>
<div class="grid gap-4 lg:grid-cols-2 items-start">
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
            <div class="rounded-lg bg-slate-50 p-3"><p class="font-semibold">Fase produk (otomatis)<button type="button" class="help-btn" aria-label="Bantuan Fase produk otomatis" @click.stop.prevent="openHelp('phase')">?</button></p><p class="text-sm">{{data.analysis.phase}}</p><p class="text-xs text-slate-500 mt-1">Tidak perlu dipilih. Sistem mendeteksi fase dari riwayat dan jumlah penjualan.</p></div>
            <label>Batas biaya tes produk baru<button type="button" class="help-btn" aria-label="Bantuan Batas biaya tes produk baru" @click.stop.prevent="openHelp('test')">?</button><input v-model.number="form.settings.maxTest" class="field" type="number" min="1" required></label>
            <label>Batas rugi aktual<button type="button" class="help-btn" aria-label="Bantuan Batas rugi aktual" @click.stop.prevent="openHelp('loss')">?</button><input v-model.number="form.settings.lossLimit" class="field" type="number" min="1" required></label>
            <label>Target sisa / pcs<button type="button" class="help-btn" aria-label="Bantuan Target sisa / pcs" @click.stop.prevent="openHelp('profitTarget')">?</button><input v-model.number="form.settings.target" class="field" type="number" min="0" required></label>
          </div>
</details><details class="daily-options"><summary>Pengaturan lanjutan<span>Periode tes, batas anggaran dan riwayat penjualan</span></summary><div class="grid gap-3 mt-2 sm:grid-cols-2">
            <label>Hari awal pengujian<button type="button" class="help-btn" aria-label="Bantuan Hari awal pengujian" @click.stop.prevent="openHelp('launchDays')">?</button><input v-model.number="form.settings.launchDays" class="field" type="number" min="3" max="30" required></label>
            <label>Batas maksimal anggaran<button type="button" class="help-btn" aria-label="Bantuan Batas maksimal anggaran" @click.stop.prevent="openHelp('manualCap')">?</button><input v-model.number="form.settings.manualCap" class="field" type="number" min="0"></label>
            <label>Batas kenaikan per evaluasi
<select v-model.number="form.settings.growthLimit" class="field">
<option v-for="v in [10,20,30,40,50]" :key="v" :value="v">Maksimal {{v}}%</option>
</select></label>
<label>Langkah penurunan anggaran dan perubahan target (%)<button type="button" class="help-btn" aria-label="Bantuan langkah perubahan" @click.stop.prevent="openHelp('step')">?</button><input v-model.number="form.settings.step" class="field" type="number" min="1" max="20" required></label>
            <label>Pcs sebelum tercatat di OS<button type="button" class="help-btn" aria-label="Bantuan Pcs sebelum tercatat di OS" @click.stop.prevent="openHelp('prior')">?</button><input v-model.number="form.settings.priorQty" class="field" type="number" min="0" required></label>
</div></details>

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
<div class="panel space-y-3"><p v-if="!day.logged||form.spend!==day.spend||form.condition!==day.condition||(platform==='shopee'&&form.settings.rapidBoost!==(day.settings?.rapidBoost||'unknown'))" class="text-xs text-slate-500">Analisis memakai catatan tersimpan. Simpan perubahan untuk memperbarui hasil.</p>
        <h3 class="font-bold text-lg">Evaluasi GMV<button type="button" class="help-btn" aria-label="Bantuan Saran iklan" @click.stop.prevent="openHelp('advice')">?</button></h3>
<div v-if="review" class="space-y-3">
<p v-if="data.analysis.alert" role="status" class="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">{{data.analysis.alert}}</p>
<p class="text-xs text-slate-600">Sampai {{review.end}} · Hari berjalan hanya untuk pemantauan.</p>
<section v-if="advice.utilization" class="rounded-xl border bg-white p-3 space-y-3 text-sm">
<h4 class="font-semibold">Pemakaian anggaran</h4>
<div class="grid grid-cols-3 gap-2">
<div v-for="u in advice.utilization" :key="u.days" class="min-w-0">
<p class="text-xs text-slate-600">{{u.days}} hari</p>
<strong class="tabular-nums">{{usagePercent(u.ratio)}}</strong>
<div class="h-1.5 rounded-full bg-slate-100 overflow-hidden"><div class="h-full rounded-full" :class="u.over?'bg-amber-500':'bg-indigo-600'" :style="{width:Math.min(100,(u.ratio||0)*100)+'%'}"></div></div>
<p class="mt-1 text-xs">{{u.n}}/{{u.days}} tercatat</p>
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
<p v-if="!i||review.ready14">{{week.qty}} pcs · Iklan/pcs {{rp(week.cpa)}} · Laba {{week.actualComplete?rp(week.profit):'belum lengkap'}} · Laba/pcs {{rp(week.per)}}</p>
</div>
<p class="text-xs text-slate-500">Termasuk penjualan organik. Perbedaan hasil bisa dipengaruhi stok dan promo.</p>
</div></div>
<p class="text-sm font-semibold text-slate-700">Fase otomatis: {{data.analysis.phase}}</p><p v-if="data.analysis.phaseReason" class="text-xs text-slate-500">{{data.analysis.phaseReason}}</p><section v-if="advice.growth" class="rounded-xl border border-indigo-100 bg-indigo-50 p-4 text-sm space-y-3">
<div class="flex justify-between items-center gap-2"><b>Simulasi anggaran</b><span class="text-xs">Maks. +{{advice.growth.limit}}%</span></div>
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
<p>Kebutuhan stok {{advice.choice.stockNeeded}} pcs · Tambahan batas 7 hari {{rp(7*(advice.choice.cap-advice.current.cap))}}</p>
<p>Jika serapan tetap, biaya 7 hari {{rp(advice.choice.projectedSpend)}} dan laba {{rp(advice.choice.projectedProfit)}}.</p>
<p>Jika batas habis, laba 7 hari {{rp(advice.choice.simulated)}} · {{rp(advice.choice.per)}}/pcs</p>
<p class="text-xs text-slate-600">Kedua simulasi memakai penjualan, pencairan dan HPP pekan terakhir. Hasil aktual bisa berbeda.</p>
</div></template>
<details><summary class="cursor-pointer font-semibold text-indigo-800">Syarat tiap kenaikan</summary><p class="mt-2">Uji +50% perlu pertumbuhan pcs minimal 20%, serapan minimal 90% dan laba minimal Rp20.000/pcs di kedua pekan, biaya per pcs tidak naik, serta stok dan laba simulasi yang cukup.</p>
<p v-for="o in advice.growth.options" :key="o.percent" class="mt-1">+{{o.percent}}% · {{rp(o.cap)}}/hari · minimal {{o.stockNeeded}} pcs</p>
<p v-for="o in advice.growth.blocks" :key="o.percent" class="mt-1">+{{o.percent}}% · {{o.block}}</p>
<p class="mt-2 text-xs">Stok diperkirakan dari pcs pekan terakhir ditambah persentase kenaikan. Stok simulasi tidak mengubah inventaris.</p>
</details>
</section>
<strong class="text-indigo-700">{{advice.action}}</strong><p>{{advice.reason}}</p>
        <dl class="grid grid-cols-2 gap-3"><div v-if="platform==='shopee'&&advice.base!==advice.cap"><dt>Anggaran sebelum tambahan</dt><dd>{{rp(advice.base)}}</dd></div><div><dt>{{platform==='shopee'&&advice.base!==advice.cap?'Batas total':'Anggaran harian'}}</dt><dd>{{rp(advice.cap)}}</dd></div><div><dt>{{platform==='shopee'?'Target ROAS':'Target ROI'}}</dt><dd>{{platform==='tiktok'&&form.settings.mode==='max'?'Max Delivery':platform==='shopee'&&review?.boost==='na'?'Tidak tersedia':data.analysis.roas??'Belum diisi'}}</dd></div></dl>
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
      <div class="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm">
        <p class="font-semibold text-emerald-800">Penghasilan otomatis dari Konfirmasi Pesanan Berhasil <button type="button" class="help-btn" aria-label="Bantuan penghasilan otomatis" @click.stop.prevent="openHelp('autoIncome')">?</button></p>
        <p class="mt-1 text-slate-700">Tidak perlu impor penghasilan lagi di sini. Laba diperbarui dari pesanan yang sudah dikonfirmasi cair saat halaman dimuat.</p>
        <p class="mt-1 text-xs text-slate-600">{{data.autoCount||0}} pesanan dengan dana cair tercatat · {{data.mixed||0}} pesanan campuran belum dapat dibagi per model · {{data.payoutMismatch||0}} pesanan dengan selisih sumber dana.</p>
        <button type="button" class="mt-2 rounded-lg border bg-white px-3 py-2 text-sm font-semibold" :disabled="busy" @click="load">Perbarui data pencairan</button>
      </div>
    </div>
    <div class="panel">
      <h3 class="font-bold">Riwayat 30 hari<button type="button" class="help-btn" aria-label="Bantuan Riwayat 30 hari" @click.stop.prevent="openHelp('history')">?</button></h3>
      <p class="mt-1 mb-3 text-xs text-slate-500">Biaya per pesanan dihitung dari seluruh pesanan model yang tercatat, termasuk organik. Tanda — berarti data belum diisi atau pembagi nol. Geser tabel ke samping untuk melihat semua kolom. Klik Catat pengeluaran untuk membukukan biaya iklan terpakai sebagai biaya operasional.</p>
      <div class="overflow-x-auto"><table class="w-full text-sm"><thead><tr>
        <th>Tanggal</th><th v-if="platform==='shopee'">Akselerasi</th><th>Pesanan</th><th>Pcs</th><th>Omzet</th><th>Iklan</th><th>Iklan/pesanan</th><th>Iklan/pcs</th><th>Tayangan</th><th>Klik</th><th>Keranjang</th><th>Laba aktual</th><th>Pengeluaran</th>
      </tr></thead><tbody><tr v-for="r in [...data.rows].reverse()" :key="r.date">
        <td><button class="text-indigo-700 underline" @click="date=r.date">{{r.date}}</button></td><td v-if="platform==='shopee'">{{r.logged?boostLabel(r.settings?.rapidBoost):'—'}}</td>
        <td>{{count(r.orderCount)}}</td><td>{{count(r.qty)}}</td><td>{{rp(r.omzet)}}</td><td>{{r.logged?rp(r.spend):'Belum diisi'}}</td>
        <td>{{rp(r.cpo)}}</td><td>{{r.logged&&r.qty?rp(r.spend/r.qty):'—'}}</td>
        <td>{{count(r.views)}}</td><td>{{count(r.clicks)}}</td><td>{{count(r.cart)}}</td><td>{{r.logged&&r.final?rp(r.profit):'Belum lengkap'}}</td>
        <td>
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
 const saved=data.value?.analysis.current;
 if(!saved)return false;
 const fields=['lossLimit','launchDays','cap','roas','manualCap','target','growthLimit','mode','rapidBoost','base'];
 return form.value.spend!==day.value.spend&&form.value.spend!==''||form.value.condition!==(day.value.condition||'Tidak tahu')||
 fields.some(k=>String(form.value.settings[k]??'')!==String(saved[k]??({launchDays:7,growthLimit:50,mode:'target',rapidBoost:props.platform==='shopee'?'unknown':''}[k]??'')));
});
const advice=computed(()=>data.value?analytics.selectGrowth(data.value.analysis,growthDirty.value?'':stockCheck.value):null);
const review=computed(()=>data.value?.analysis.evaluation);
const usageWeek=computed(()=>data.value?.analysis.utilization?.[0]);
const usagePercent=v=>Number.isFinite(v)?(v*100).toLocaleString('id-ID',{maximumFractionDigits:1})+'%':'—';
const trendDays=ref(7);
const selectedTrend=computed(()=>data.value?.trends?.find(t=>t.n===trendDays.value));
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
    "Langkah penyesuaian",
    "Kenaikan anggaran mengikuti performa dengan batas tersendiri. Penurunan reguler dan penyesuaian ROAS atau ROI dibatasi maksimal 10% per langkah. Pemulihan setelan lama bisa berbeda."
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
    "Simpan catatan toko, model, dan tanggal terpilih. Menyimpan ulang tanggal yang sama memperbarui catatan iklan saja. Gunakan Catat pengeluaran atau Perbarui pengeluaran pada riwayat untuk membukukan biaya."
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
 stockCheck.value='';
 const g=++generation;data.value=null;error.value='';if(!channel.value||!model.value||!date.value||date.value>today){busy.value=false;return;}
 busy.value=true;try{const all=await loadMonitorV4(props.userId);const ctx=analytics.adsContext(props.settingsData,channel.value,props.platform);const r=analytics.calculateAds({ctx,model:model.value,date:date.value,today,platform:props.platform,transactions:all.transactions,logRows:all.logs.filter(r=>r.platform===props.platform),reportRows:all.reports.filter(r=>r.platform===props.platform),expenses:all.expenses});if(g!==generation)return;data.value=r;const d=r.rows.find(x=>x.date===date.value);loadBudget(r.current);form.value={settings:{mode:'target',launchDays:7,...r.current,growthLimit:r.current.growthLimit??50,...(props.platform==='shopee'?{rapidBoost:r.current.rapidBoost||'unknown'}:{}),stage:'auto',margin:null},spend:d?.logged?d.spend:'',condition:d?.condition||'Tidak tahu',views:d?.views??'',clicks:d?.clicks??'',cart:d?.cart??''};}catch(e){if(g===generation)error.value=e.message;}finally{if(g===generation)busy.value=false;}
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
 const section=event.target.closest('details');
 if(section)section.open=true;
}
async function save(){
 if(busy.value||!props.subscriptionActive)return;
 const {base,cap}=form.value.settings;
 if(props.platform==='shopee'&&(!Number.isSafeInteger(base)||base<1||!Number.isSafeInteger(cap)||(hasExtraBudget.value?cap<=base:cap!==base))){
  error.value='Periksa anggaran harian dan batas total di Anggaran dan target.';return;
 }
 const spend=form.value.spend,savedBoost=form.value.settings.rapidBoost;
 if(!Number.isSafeInteger(spend)||spend<0){error.value='Isi biaya dalam rupiah bulat, minimal Rp0.';return;}
 busy.value=true;error.value='';message.value='';
 try{
  const result=await api('save',form.value);
  if(!result.saved)throw Error('Penyimpanan belum terkonfirmasi. Periksa riwayat.');
  markSharedDirty('ads');
  await load();
  if(error.value||!day.value.logged||day.value.spend!==spend|| (props.platform==='shopee'&&((day.value.settings?.rapidBoost||'unknown')!==savedBoost||day.value.settings?.base!==base||day.value.settings?.cap!==cap))){
   error.value='Server menerima catatan. Muat ulang untuk memeriksa nominal sebelum membukukan biaya.';return;
  }
  message.value=model.value+' · '+rp(spend)+' tersimpan untuk '+date.value+'.';
 }catch(e){error.value=e.message;}finally{busy.value=false;}
}
</script>
<style scoped>
.panel{background:#fff;border:1px solid #e2e8f0;border-radius:12px;padding:16px;min-width:0;color:#334155}.panel strong{display:block;font-size:1.2rem;overflow-wrap:anywhere}.panel small{display:block;color:#64748b}.field{display:block;width:100%;min-width:0;border:1px solid #cbd5e1;background:white;color:#1e293b;border-radius:8px;padding:9px;margin-top:4px}.primary{background:#4f46e5;color:white;padding:9px 15px;border-radius:8px;font-weight:600}.primary:disabled{opacity:.5}th,td{text-align:left;padding:8px;border-bottom:1px solid #e2e8f0;white-space:nowrap}dt{font-size:.8rem;color:#64748b}dd{font-weight:600}
.help-btn{display:inline-flex;vertical-align:middle;align-items:center;justify-content:center;width:20px;height:20px;margin-left:5px;border:1px solid #94a3b8;border-radius:50%;background:#f8fafc;color:#475569;font-size:12px;font-weight:700;line-height:1;cursor:pointer}.help-btn:hover,.help-btn:focus-visible{background:#e0e7ff;color:#3730a3;border-color:#6366f1}.help-overlay{position:fixed;inset:0;z-index:1000;display:flex;align-items:center;justify-content:center;padding:16px;background:rgba(15,23,42,.45)}.help-dialog{width:100%;max-width:480px;max-height:85vh;overflow:auto;border-radius:16px;background:white;color:#334155;padding:20px;box-shadow:0 20px 50px rgba(15,23,42,.25)}.help-close{font-size:24px;line-height:1;color:#475569;padding:4px 8px}
.daily-options{border-top:1px solid #e2e8f0;padding-top:12px;font-size:.875rem}.daily-options summary{cursor:pointer;color:#334155;font-weight:600}.daily-options summary span{display:block;font-weight:400;color:#64748b;font-size:.78rem;margin-top:3px}.daily-options[open] summary{color:#4338ca}.field:focus-visible,summary:focus-visible{outline:2px solid #6366f1;outline-offset:2px}
</style>
