<template>
<Teleport to="body">
<div v-if="removal" class="fixed inset-0 flex items-center justify-center bg-slate-900/60 p-4" style="z-index:99999">
<section role="dialog" aria-modal="true" aria-label="Hapus catatan" class="max-w-md w-full max-h-[90vh] overflow-y-auto rounded-2xl bg-white text-slate-900 shadow-xl p-5 space-y-4">
<div>
<p class="text-xs font-semibold uppercase tracking-wide text-indigo-700">Kerja Sama Modal</p>
<h3 class="text-xl font-bold mt-1">{{removal.title}}</h3>
</div>
<div v-if="removal.payload.kind==='history'" class="rounded-xl bg-slate-50 border border-slate-200 p-4">
<div class="font-semibold break-words">{{removal.name}}</div>
<div class="text-sm text-slate-600">{{removal.typeLabel}} · {{removal.dateLabel}}</div>
<div class="mt-1 text-2xl font-bold tabular-nums">{{currency(removal.payload.amount)}}</div>
</div>
<p v-else class="text-sm">{{removal.label}}</p>
<div v-if="removal.ready && removal.payload.kind==='history'" class="space-y-2 text-sm">
<h4 class="font-semibold">Dampak penghapusan</h4>
<dl class="divide-y rounded-xl border px-3">
<div class="py-2 flex justify-between gap-3"><dt>Riwayat</dt><dd class="font-semibold text-red-700">Catatan dihapus</dd></div>
<div class="py-2 flex justify-between gap-3"><dt>Keuangan</dt><dd class="font-semibold text-right">Tidak berubah</dd></div>
</dl>
</div>
<p class="text-sm leading-relaxed text-slate-700" role="status">{{removal.detail}}</p>
<p v-if="removal.error" role="alert" class="text-red-700 text-sm">{{removal.error}}</p>
<div class="flex gap-2 justify-end"><button type="button" class="rounded-lg border px-4 py-2" :disabled="saving" @click="removal=null">{{removal.ready?'Batal':'Tutup'}}</button>
<button v-if="removal.ready" type="button" class="bg-red-700 text-white rounded-lg px-4 py-2" :disabled="saving" @click="requestRemoval(false)">{{removal.payload.kind==='history'?'Hapus dari riwayat':'Hapus data uji'}}</button></div>
</section></div>
</Teleport>
    <div class="min-h-screen bg-slate-50 p-4 sm:p-8" @click.capture="resetGuardedAction">
        <div class="mx-auto max-w-7xl space-y-6">
            <header>
                <p class="text-sm font-semibold uppercase tracking-wide text-indigo-600">Keuangan dan kepemodalan</p>
                <h1 class="mt-1 text-3xl font-bold text-slate-900">Kerja Sama Modal &amp; Bagi Hasil</h1>
                <p class="mt-2 max-w-3xl text-sm text-slate-600">Catat modal pemodal secara terpisah dari penjualan, hitung laba dari pencairan yang tersimpan, lalu rekam pembayaran bagi hasil atau pengembalian modal.</p>
            </header>

            <div v-if="loadError" class="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">{{ loadError }}</div>
            <div v-if="successMessage" class="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-800">{{ successMessage }}</div>

            <section class="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
                <div class="mb-4 flex flex-wrap items-start justify-between gap-3">
                    <div>
                        <div class="flex items-center gap-2"><h2 class="text-lg font-bold text-slate-900">Pemodal</h2><details class="group relative inline-block align-middle">
                        <summary aria-label="Informasi pemodal" class="flex h-6 w-6 cursor-pointer list-none items-center justify-center rounded-full border border-slate-300 bg-white text-xs font-bold text-slate-500 hover:border-indigo-400 hover:text-indigo-700 focus:outline-none focus:ring-2 focus:ring-indigo-300">?</summary>
                        <div class="absolute left-0 top-8 z-30 w-64 rounded-xl border border-slate-200 bg-white p-3 text-xs font-normal leading-5 text-slate-600 shadow-xl">Data pemodal memuat modal yang disetor dan porsi bagi hasil sesuai kesepakatan. Setoran modal dicatat sebagai arus kas modal, terpisah dari penghasilan penjualan.</div>
                    </details></div>
                        <p class="mt-1 text-sm text-slate-500">Kelola setoran modal dan porsi bagi hasil sesuai kesepakatan bersama.</p>
                    </div>
                    <span v-if="loading" class="text-sm text-slate-500">Memuat catatan…</span>
                </div>
                <div v-if="partners.length" class="overflow-x-auto">
                    <table class="w-full min-w-[820px] text-left text-sm">
                        <thead class="bg-slate-50 text-xs uppercase text-slate-500"><tr><th class="p-3">Nama pemodal</th><th class="p-3 text-right">Modal awal</th><th class="p-3 text-right">Tambahan modal</th><th class="p-3 text-right">Modal belum kembali</th><th class="p-3">Bagi hasil</th><th class="p-3 text-right">Sudah dibayar</th><th class="p-3 text-right">Aksi</th></tr></thead>
                        <tbody class="divide-y divide-slate-100">
                            <tr v-for="partner in partners" :key="partner.id">
                                <td class="p-3 font-semibold text-slate-800">{{ partner.name }}<span class="mt-1 block text-xs font-normal text-slate-500">Mulai {{ displayDate(partner.startDate) }}</span></td>
                                <td class="p-3 text-right">{{ currency(partner.amount) }}</td>
                                <td class="p-3 text-right">{{ currency(totalAddedCapital(partner.id)) }}</td>
                                <td class="p-3 text-right font-semibold">{{ currency(outstandingCapital(partner)) }}</td>
                                <td class="p-3">{{ amount(partner.profitShare) }}%</td>
                                <td class="p-3 text-right">{{ currency(totalProfitPaid(partner.id)) }}</td>
                                <td class="p-3 text-right">
                                    <div class="inline-flex gap-2">
                                        <button type="button" data-guard-action @click="guardPartnerAction(partner, 'edit')" :disabled="saving || !subscriptionActive" class="rounded-lg border border-indigo-200 px-3 py-1.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-50 disabled:opacity-50">{{ isGuarded(partner, 'edit') ? 'Klik lagi untuk edit' : 'Edit' }}</button>
                                        <button type="button" data-guard-action @click="guardPartnerAction(partner, 'delete')" :disabled="saving || !subscriptionActive" class="rounded-lg border border-red-200 px-3 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-50 disabled:opacity-50">{{ isGuarded(partner, 'delete') ? 'Hapus permanen' : 'Hapus' }}</button>
                                    </div>
                                    <p v-if="isGuarded(partner, 'edit') || isGuarded(partner, 'delete')" class="mt-1 text-xs text-slate-500">Klik tombol yang sama sekali lagi untuk melanjutkan.</p>
                                </td>
                            </tr>
                        </tbody>
                    </table>
                </div>
                <p v-else class="rounded-lg bg-slate-50 p-4 text-sm text-slate-600">Belum ada pemodal. Tambahkan data kesepakatan pertama di formulir bawah.</p>

                <form @submit.prevent="createPartner" class="mt-5 rounded-xl border border-indigo-100 bg-indigo-50/60 p-4">
                    <div class="flex items-center gap-2"><h3 class="font-semibold text-slate-900">Tambah pemodal dan catat modal awal</h3><details class="group relative inline-block align-middle">
                        <summary aria-label="Informasi modal awal" class="flex h-6 w-6 cursor-pointer list-none items-center justify-center rounded-full border border-slate-300 bg-white text-xs font-bold text-slate-500 hover:border-indigo-400 hover:text-indigo-700 focus:outline-none focus:ring-2 focus:ring-indigo-300">?</summary>
                        <div class="absolute left-0 top-8 z-30 w-64 rounded-xl border border-slate-200 bg-white p-3 text-xs font-normal leading-5 text-slate-600 shadow-xl">Gunakan formulir ini untuk mencatat pemodal, setoran awal, tanggal dana diterima, dan porsi bagi hasil yang disepakati. Modal awal masuk ke arus kas modal, bukan pendapatan penjualan.</div>
                    </details></div>
                    <p class="mt-1 text-xs text-slate-600">Catat nama, setoran awal, tanggal penerimaan, dan porsi bagi hasil yang disepakati.</p>
                    <div class="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                        <label class="block"><span class="mb-1 block text-xs font-medium">Nama pemodal</span><input v-model.trim="partnerForm.name" class="w-full rounded-lg border border-slate-300 p-2 text-sm" required></label>
                        <label class="block"><span class="mb-1 block text-xs font-medium">Modal awal (Rp)</span><input v-model.number="partnerForm.amount" type="number" min="1" step="1" class="w-full rounded-lg border border-slate-300 p-2 text-sm" required></label>
                        <label class="block"><span class="mb-1 block text-xs font-medium">Porsi bagi hasil (%)</span><input v-model.number="partnerForm.profitShare" type="number" min="0" max="100" step="0.1" class="w-full rounded-lg border border-slate-300 p-2 text-sm" required></label>
                        <label class="block"><span class="mb-1 block text-xs font-medium">Tanggal modal masuk</span><input v-model="partnerForm.date" type="date" class="w-full rounded-lg border border-slate-300 p-2 text-sm" required></label>
                    </div>
                    <button type="submit" :disabled="saving || !subscriptionActive" class="mt-3 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white disabled:bg-slate-300">{{ saving ? 'Menyimpan…' : 'Simpan pemodal dan modal awal' }}</button>
                </form>
            </section>

            <section>
                <form @submit.prevent="addCapital" class="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
                    <div class="flex items-center gap-2"><h2 class="text-lg font-bold text-slate-900">Catat tambahan modal</h2><details class="group relative inline-block align-middle">
                        <summary aria-label="Informasi tambahan modal" class="flex h-6 w-6 cursor-pointer list-none items-center justify-center rounded-full border border-slate-300 bg-white text-xs font-bold text-slate-500 hover:border-indigo-400 hover:text-indigo-700 focus:outline-none focus:ring-2 focus:ring-indigo-300">?</summary>
                        <div class="absolute left-0 top-8 z-30 w-64 rounded-xl border border-slate-200 bg-white p-3 text-xs font-normal leading-5 text-slate-600 shadow-xl">Catat setiap setoran setelah modal awal. Setoran ini menambah jumlah modal yang dikelola dan tidak dihitung sebagai omzet atau laba.</div>
                    </details></div>
                    <p class="mt-1 text-sm text-slate-500">Setiap setoran modal disimpan sebagai catatan tersendiri dan menambah saldo modal yang masih berputar.</p>
                    <div class="mt-4 grid gap-3 sm:grid-cols-2">
                        <label class="block sm:col-span-2"><span class="mb-1 block text-xs font-medium">Pemodal</span><select v-model="capitalForm.partnerId" class="w-full rounded-lg border border-slate-300 p-2 text-sm" required><option value="">Pilih pemodal</option><option v-for="partner in partners" :key="partner.id" :value="partner.id">{{ partner.name }}</option></select></label>
                        <label class="block"><span class="mb-1 block text-xs font-medium">Jumlah modal (Rp)</span><input v-model.number="capitalForm.amount" type="number" min="1" step="1" class="w-full rounded-lg border border-slate-300 p-2 text-sm" required></label>
                        <label class="block"><span class="mb-1 block text-xs font-medium">Tanggal masuk</span><input v-model="capitalForm.date" type="date" class="w-full rounded-lg border border-slate-300 p-2 text-sm" required></label>
                        <label class="block sm:col-span-2"><span class="mb-1 block text-xs font-medium">Keterangan</span><input v-model.trim="capitalForm.note" class="w-full rounded-lg border border-slate-300 p-2 text-sm" placeholder="Contoh: tambahan modal pembelian stok"></label>
                    </div>
                    <button type="submit" :disabled="saving || !subscriptionActive || !partners.length" class="mt-3 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white disabled:bg-slate-300">Simpan tambahan modal</button>
                </form>


            </section>

            

            <section class="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
                <div>
                    <div class="flex items-center gap-2"><h2 class="text-lg font-bold text-slate-900">Hitung laba dan bagian pemodal</h2><details class="group relative inline-block align-middle">
                        <summary aria-label="Informasi perhitungan laba" class="flex h-6 w-6 cursor-pointer list-none items-center justify-center rounded-full border border-slate-300 bg-white text-xs font-bold text-slate-500 hover:border-indigo-400 hover:text-indigo-700 focus:outline-none focus:ring-2 focus:ring-indigo-300">?</summary>
                        <div class="absolute left-0 top-8 z-30 w-64 rounded-xl border border-slate-200 bg-white p-3 text-xs font-normal leading-5 text-slate-600 shadow-xl">Laba periode dihitung dari total pencairan tersimpan dikurangi HPP pesanan yang berhasil cair dan biaya operasional pada periode tersebut. Bagian pemodal dihitung dari laba positif sesuai persentase kesepakatan; bagian pengelola adalah sisa dari 100%.</div>
                    </details></div>
<p class="text-sm text-slate-600">Laba setelah alokasi iklan dan bagian masing-masing muncul setelah data periode ini lolos validasi.</p>
                </div>
<section class="mt-4 rounded-2xl border border-slate-200 bg-white p-4">
 <div class="flex flex-wrap items-center justify-between gap-2">
  <h3 class="font-bold text-slate-900">Kalender bagi hasil</h3>
  <input aria-label="Bulan penjualan" type="month" :value="calMonth" @change="changeMonth($event.target.value)" class="rounded-lg border border-slate-300 p-2 text-sm">
 </div>
 <div class="mt-3 grid grid-cols-2 gap-2">
  <button v-for="(label,i) in ['Awal periode','Akhir periode']" :key="label" type="button" class="rounded-xl border p-3 text-left text-xs" :class="selectEnd===!!i?'border-indigo-600 bg-indigo-50':'border-slate-200'" @click="selectEnd=!!i;calMonth=(i?periodEnd:periodStart).slice(0,7)">
   {{label}}<strong class="block text-sm">{{shortDay(i?periodEnd:periodStart)}}</strong>
  </button>
 </div>
 <p class="mt-2 text-sm text-slate-600">{{selectEnd?'Pilih minggu terakhir. Untuk satu minggu, pilih minggu yang sama.':'Pilih minggu pertama lalu minggu terakhir. Beberapa minggu bisa digabung.'}}</p>
 <button type="button" class="mt-2 text-sm font-semibold text-indigo-700 underline" @click="selectDue">Pilih otomatis sampai minggu terakhir yang jatuh tempo</button>
 <div class="mt-3 grid grid-cols-7 gap-1 text-center text-xs">
  <span v-for="name in ['Sen','Sel','Rab','Kam','Jum','Sab','Min']" :key="name" class="py-2 font-semibold text-slate-500">{{ name }}</span>
  <div v-for="i in calOffset" :key="'gap'+i"></div>
  <button v-for="d in calDays" :key="d.date" type="button" @click="pickWeek(d.date)" :title="d.title" :aria-label="d.date+' '+d.title" :aria-pressed="d.selected"
   class="rounded-lg py-3 font-bold" :class="[d.color,d.selected?'ring-2 ring-inset ring-indigo-600':'']">{{d.n}}</button>
 </div>
 <div class="mt-3 flex flex-wrap gap-3 text-xs font-semibold"><span class="text-emerald-700">● Terkunci</span><span class="text-indigo-700">● Bisa divalidasi</span><span class="text-amber-700">● Menunggu</span><span class="text-blue-700">● Berjalan</span></div>
 <div v-if="weekView" class="mt-4 rounded-xl bg-slate-50 p-3 text-sm">
  <strong>Periode bagi hasil · Penjualan dan iklan {{shortDay(periodStart)}} – {{shortDay(periodEnd)}}</strong>
  <p>Bisa dibagikan mulai {{shortDay(weekView.due)}} · Dana dilepas sampai {{shortDay(weekView.cutoff)}}</p>
  <p v-if="!priorAlloc && periodStart.slice(-2)!=='01'" class="mt-2 text-amber-900">Biaya sebelum {{shortDay(periodStart)}} tidak masuk periode pertama ini. Pilih tanggal 1 jika ingin menghitung sejak awal bulan.</p>
  <p v-if="frozenAlloc" class="font-semibold text-emerald-700">Terkunci · Lihat sisa pembayaran di bawah.</p>
  <p v-else-if="weekView.due>today" class="text-amber-800">Angka sementara. Validasi dibuka pada jadwal bagi hasil.</p>
  <div class="my-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
   <div v-for="[name,count] in weekCounts" :key="name" class="rounded-lg bg-white p-3 text-xs text-slate-600">{{name}}<strong class="block text-xl text-slate-900">{{count}}</strong></div>
  </div>
  <p class="text-xs">Total dihitung = cair periode ini + susulan. Iklan dipotong sesuai tanggal pemakaian. Pesanan yang belum cair menunggu periode berikutnya.</p>
  <details v-for="[label,list] in weekLists" :key="label" class="mt-2">
   <summary class="cursor-pointer font-semibold text-indigo-700">{{label}} ({{list.length}})</summary>
   <div class="max-h-56 overflow-auto"><div v-for="t in list" :key="t.id" class="border-b py-2 text-xs break-words">{{t.channel || t.platform}} · {{t.marketplaceOrderId}} · Pesan {{shortDay(sale(t))}} · {{t.tanggalPencairan?'Cair '+shortDay(reportDate(t.tanggalPencairan)):'Belum cair'}}</div></div>
  </details>
  <p v-for="msg in weekView.issues" :key="msg" class="text-rose-700">{{msg}}</p>
 </div>
 <p v-else class="mt-3 text-sm">Periode lama · {{periodStart}} – {{periodEnd}}</p>
</section>
                <div class="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                    <label class="block"><span class="mb-1 block text-xs font-medium">Pemodal</span><select v-model="reportPartnerId" class="w-full rounded-lg border border-slate-300 p-2 text-sm"><option value="">Pilih pemodal</option><option v-for="partner in partners" :key="partner.id" :value="partner.id">{{ partner.name }}</option></select></label>
                    <div class="flex items-end text-sm text-slate-500">Bagi hasil sesuai kesepakatan: {{ selectedPartner ? selectedPartner.profitShare : 0 }}%</div>
                </div>
                <div v-if="reportPartnerId && periodStart && periodEnd && periodStart <= periodEnd" class="mt-5">
                    <div class="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                        <div class="rounded-xl bg-emerald-50 p-4"><p class="text-xs text-slate-600">Dana real cair</p><p class="mt-1 text-lg font-bold text-emerald-800">{{ currency(profitSummary.payout) }}</p></div>
                        <div class="rounded-xl bg-indigo-50 p-4"><p class="text-xs text-slate-600">HPP pesanan sukses cair</p><p class="mt-1 text-lg font-bold text-indigo-800">{{ currency(profitSummary.hpp) }}</p></div>
<div class="rounded-xl p-4 bg-slate-50 text-sm">Omzet pesanan cair<strong class="block text-lg">{{grossPaid===null?'Belum lengkap':currency(grossPaid)}}</strong></div>
<div class="rounded-xl p-4 bg-slate-50 text-sm">Iklan terpakai · Semua toko<strong class="block text-lg">{{adTotal===null?'Belum terbaca':currency(adTotal)}}</strong><span class="text-xs">{{useDaily?'Pendataan Iklan':'Periode lama terkunci'}}</span></div>
<div v-for="[label,value] in summaryRows" :key="label" class="rounded-xl p-4 bg-indigo-50 text-sm">{{label}}<strong class="block text-lg">{{currency(value)}}</strong></div>
<div v-if="!summaryRows.length" class="rounded-xl p-4 bg-amber-50 text-sm">
<template v-if="periodEnd>=today || (weekView && weekView.due>today)"><strong>Menunggu jadwal bagi hasil</strong></template>
<template v-else><strong>{{verifying?'Memeriksa data…':verificationError?'Validasi gagal':verification?'Periksa hasil validasi':'Laba bersih belum divalidasi'}}</strong><p class="text-xs">Periksa rincian lalu klik Hitung bagi hasil.</p><a href="#audit-iklan" class="block underline">Hitung bagi hasil</a></template></div>
                    </div>

<section v-if="weekView" class="mt-4 rounded-xl border border-slate-200 bg-white p-3 sm:p-4">
 <h4 class="text-sm font-bold text-slate-900">Pesanan cair per toko</h4>
 <div class="mt-3 grid grid-cols-3 gap-2">
  <div v-for="[label,n] in [['Pesanan cair',byShop.orders],['Total pcs',byShop.pcs],['Toko dengan pesanan cair',byShop.stores]]" :key="label" class="rounded-lg bg-slate-50 p-3">
   <span class="text-xs text-slate-600">{{label}}</span><strong class="block text-lg text-slate-900">{{n??'Belum lengkap'}}</strong>
  </div>
 </div>
 <p class="my-3 text-xs text-slate-600">Termasuk pesanan susulan yang dihitung di periode ini. Toko dengan iklan tetap tampil meski belum ada pesanan cair.</p>
 <div class="overflow-x-auto">
  <table class="w-full whitespace-nowrap text-right text-xs">
   <thead class="bg-slate-50"><tr><th v-for="h in ['Toko','Pesanan','Pcs','Dana cair','HPP','Omzet','Iklan terpakai']" :key="h" class="p-3 first:text-left">{{h}}</th></tr></thead>
   <tbody><tr v-for="g in byShop.list" :key="g.key" class="border-b">
    <th class="p-3 text-left">{{g.name}}<span class="block font-normal text-slate-500">{{g.platform}}</span></th>
    <td class="p-3">{{g.orders}}</td><td class="p-3">{{g.pcs??'—'}}</td>
    <td v-for="k in ['paid','hpp','gross','ads']" :key="k" class="p-3">{{g[k]===null?'—':currency(g[k])}}</td>
   </tr></tbody>
  </table>
 </div>
</section>
                    <p v-if="profitSummary.missingSummary" class="mt-2 rounded-lg bg-amber-50 p-3 text-sm text-amber-800">Data pencairan pesanan belum lengkap. Pembagian laba dinonaktifkan.</p>
                    <p v-if="profitSummary.overlapping" class="mt-2 rounded-lg bg-amber-50 p-3 text-sm text-amber-800">Rentang ini bertumpang tindih dengan periode bagi hasil yang sudah dicatat. Gunakan rentang yang sama persis atau periode baru yang tidak tumpang tindih.</p>
                    <details :open="profitSummary.overlapping||!!reviewNotice" class="mt-4 space-y-3 rounded-xl border border-slate-200 p-4 text-sm"><summary class="cursor-pointer font-semibold">Rincian transaksi dan pembayaran sebelumnya</summary><div>
<button type="button" class="rounded-lg border px-3 py-2 font-semibold text-indigo-700" :disabled="saving||loading||verifying" @click="reloadPeriod">Muat ulang data</button></div>
<p>Laba sebelum biaya operasional <strong>{{profitSummary.missingSummary?'Belum lengkap':currency(profitSummary.payout-profitSummary.hpp)}}</strong></p>
<div v-if="periodPayments.length" class="space-y-2">
<p class="font-semibold">Pembayaran bagi hasil yang berkaitan</p>
<div v-for="row in periodPayments" :key="row.id" class="rounded-lg border p-3" :class="conflicts(row)?'bg-amber-50 border-amber-300':''">
<p class="font-semibold">{{row.beneficiaryName||row.investorName||partnerName(row.investorId)}} · {{currency(row.amountPaid??row.investorShare??row.totalPayment)}}</p>
<p>{{row.periodStart||row.period||'Periode tidak lengkap'}} {{row.periodEnd?'sampai '+row.periodEnd:''}} · Dibayar {{displayDate(row.paymentDate)}}</p>
<p v-if="conflicts(row)" class="font-semibold text-amber-800">Periode bertumpang tindih</p>
<div class="mt-2 flex flex-wrap gap-3"><button type="button" v-if="row.periodStart&&row.periodEnd" class="font-semibold text-indigo-700" @click="setRange(row.periodStart,row.periodEnd)">Gunakan periode ini</button>
<button type="button" class="font-semibold text-amber-900 underline" :disabled="saving||loading||verifying||!subscriptionActive" @click="changeTest(row,true)">Tandai sebagai data uji</button></div></div></div>
<details v-if="periodAds.length"><summary class="cursor-pointer font-semibold">Rincian biaya iklan · {{periodAds.length}} catatan · {{currency(profitSummary.advertisingCosts)}}</summary>
<p class="mt-2 text-xs text-slate-600">Cocokkan pemakaian per tanggal, platform dan model di Pendataan Iklan.</p>
<div class="mt-2 max-h-72 divide-y overflow-auto"><div v-for="e in periodAds" :key="e.id" class="py-2">
<p>{{reportDate(e.tanggal)}} · {{e.kategori}} · <strong>{{currency(e.jumlah??e.amount??e.nominal)}}</strong></p>
<p class="text-xs text-slate-600">{{e.catatan||e.model||e.channel}}</p>
</div></div></details>
<details v-if="testPayments.length"><summary class="cursor-pointer">Bagi hasil uji yang dikecualikan ({{testPayments.length}})</summary>
<div v-for="row in testPayments" :key="row.id" class="mt-2 flex flex-wrap justify-between gap-2"><span>{{row.beneficiaryName||row.investorName||partnerName(row.investorId)}} · {{row.period||row.periodStart}} · {{currency(row.amountPaid??row.investorShare??row.totalPayment)}}</span><button type="button" :disabled="saving||loading||verifying||!subscriptionActive" class="font-semibold text-indigo-700" @click="changeTest(row,false)">Pulihkan</button><button type="button" :disabled="saving||loading||verifying||!subscriptionActive" class="text-red-700 font-semibold" @click="removeEntry(row,'testHistory')">Hapus data uji</button></div></details>
<p v-if="reviewNotice" role="status" class="rounded-lg bg-slate-100 p-2">{{reviewNotice}}</p>
</details>
<p v-if="!profitSummary.validPeriod && !weekView" class="mt-2 text-sm text-amber-800">Pilih tanggal periode yang valid dan tidak melebihi hari ini.</p>
                    <p class="mt-3 rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs leading-5 text-slate-600">Ringkasan di atas tetap menampilkan total pencairan, HPP, biaya, dan laba periode setelah pembayaran dicatat. Pembayaran mengurangi sisa bagian yang belum dibayarkan, bukan laba periode. Setelah berhasil disimpan, kolom nominal dikosongkan agar pembayaran tidak tercatat dua kali.</p>
                    <div class="mt-4 rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-3">
<h3 id="audit-iklan" class="font-bold text-slate-800">Hitung bagi hasil</h3>
<section class="rounded-xl border bg-white p-4 space-y-3 text-sm">
<div v-if="adTotal!==null" class="space-y-2">
 <h4 class="font-bold">{{useDaily?'Pendataan Iklan':'Riwayat iklan terkunci'}} · {{shortDay(periodStart)}} – {{shortDay(periodEnd)}}</h4>
 <div class="flex flex-wrap justify-between gap-2 rounded-lg p-3 font-bold" :class="ledgerSpend.length?'bg-emerald-50 text-emerald-900':'bg-slate-50'">
  <span>{{useDaily && ledgerSpend.length?'Pemakaian iklan terbaca':'Total pemakaian'}}</span>
  <span>{{currency(adTotal)}}</span>
 </div>
 <template v-if="creditCosts">
  <p class="text-xs text-slate-600">Biaya pemakaian berasal dari Pendataan Iklan. Fashion OS memakai riwayat top-up di Keuangan untuk menghitung bagian PPN dan admin.</p>
  <div v-if="creditCosts.missing || creditCosts.invalid" class="space-y-3 rounded-xl border border-indigo-100 bg-indigo-50 p-4 text-slate-800">
   <template v-if="firstGap">
    <strong class="block">Saldo mana yang dipakai pada {{shortDay(firstGap.date)}}?</strong>
    <p>{{storeLabel(firstGap)}} memakai {{currency(firstGap.amount)}} yang sudah termasuk dalam total iklan. Saldo yang tercatat sampai tanggal itu belum cukup. Tidak perlu input ulang biaya iklan.</p>
    <div v-if="candidate" class="space-y-2 rounded-lg bg-white p-3">
     <select v-if="receiptOptions.length>1" aria-label="Pilih transaksi lama" class="block w-full rounded border p-2" :value="candidate.id" @change="receiptId=$event.target.value;receiptInput=null">
      <option v-for="option in receiptOptions" :key="option.id" :value="option.id">{{shortDay(option.date)}} · {{currency(option.paid)}}</option>
     </select>
     <strong>Periksa top-up lama · {{shortDay(candidate.date)}}</strong>
     <p>Keuangan mencatat pembayaran {{currency(candidate.paid)}} termasuk admin {{currency(candidate.fee)}}.</p>
     <label class="block text-xs font-semibold">Saldo yang benar-benar masuk (Rp)
      <input :value="receiptSize" type="number" min="1" :max="candidate.paid" @input="receiptInput=Number($event.target.value)" class="mt-1 w-full rounded-lg border p-2 text-base">
     </label>
     <p class="text-xs">{{receiptInput===null?'Perkiraan dari total pembayaran. Periksa bukti sebelum mengonfirmasi.':''}}</p>
     <p v-if="receiptValid" class="text-xs">PPN {{currency(receiptTax)}} · Biaya lain {{currency(receiptOther)}}</p>
     <p v-else class="text-xs text-rose-800">Masukkan saldo sebelum pajak dan admin sesuai bukti.</p>
     <button type="button" :disabled="!receiptValid||saving||verifying" @click="applySource(false)" class="w-full rounded-lg bg-indigo-700 p-2 font-semibold text-white disabled:opacity-40">Konfirmasi saldo top-up</button>
    </div>
    <details v-if="canOpen" :key="firstGap.date+firstGap.platform" class="rounded-lg bg-white p-3">
     <summary class="cursor-pointer font-semibold text-indigo-800">{{candidate?'Saya memakai saldo sebelumnya':'Gunakan saldo awal'}}</summary>
     <p class="my-2 text-xs">Hanya untuk sisa satu top-up yang belum tercatat di Keuangan. Ambil nominal dari riwayat {{firstGap.platform==='shopee'?'Shopee':'TikTok'}} sebelum iklan {{shortDay(firstGap.date)}} berjalan. Jangan masukkan biaya pemakaian sebagai saldo.</p>
     <label class="block text-xs">Nominal top-up asal sebelum PPN (Rp)<input v-model.number="opening.size" class="mb-2 block w-full rounded border p-2 text-sm" type="number" min="1"></label>
     <label class="block text-xs">Sisa saldo dari top-up itu (Rp)<input v-model.number="opening.left" class="mb-2 block w-full rounded border p-2 text-sm" type="number" min="1"></label>
     <label class="block text-xs">Admin transfer (Rp)<input v-model.number="opening.fee" class="mb-2 block w-full rounded border p-2 text-sm" type="number" min="0"></label>
     <p class="mb-2 text-xs">PPN dihitung 11%. Sisa saldo tidak boleh melebihi nominal top-up asal.</p>
     <button type="button" :disabled="!openingOK||saving||verifying" @click="applySource(true)" class="w-full rounded-lg bg-indigo-700 p-2 font-semibold text-white disabled:opacity-40">Gunakan saldo awal</button>
    </details>
    <p v-else-if="!candidate" class="text-xs">Saldo awal sudah digunakan. Periksa top-up yang belum tercatat untuk tanggal ini atau sebelumnya di Keuangan.</p>
    <p class="text-xs">Pilihan disimpan bersama pembayaran bagi hasil. Tidak ada pengeluaran baru di Keuangan.</p>
   </template>
   <p v-if="creditCosts.invalid">{{creditCosts.invalid}} catatan saldo belum lengkap. Periksa nominal, tanggal dan platform di Keuangan.</p>
  </div>
  <template v-else>
   <div class="flex justify-between"><span>PPN terpakai</span><strong>{{currency(creditCosts.tax)}}</strong></div>
   <div class="flex justify-between"><span>Admin terpakai</span><strong>{{currency(creditCosts.admin)}}</strong></div>
   <div v-if="creditCosts.other" class="flex justify-between"><span>Biaya lain dari top-up lama</span><strong>{{currency(creditCosts.other)}}</strong></div>
   <div class="flex justify-between rounded-lg bg-indigo-50 p-3 font-bold text-indigo-900"><span>Total biaya iklan</span><span>{{currency(adTotal+creditCosts.total)}}</span></div>
  </template>
  <div v-if="creditSources.length&&!frozenAlloc" class="flex flex-wrap justify-between gap-2 rounded-lg bg-slate-50 p-2 text-xs"><span>Saldo diterapkan untuk perhitungan ini. Tersimpan saat pembayaran dicatat.</span><button type="button" :disabled="saving||verifying" class="font-semibold text-indigo-700 underline" @click="undoSource">Batalkan pilihan terakhir</button></div>
  <details class="text-xs text-slate-600"><summary class="cursor-pointer font-semibold">Riwayat dan rincian saldo</summary>
  <details v-if="creditCosts.legacy?.length" class="rounded-lg bg-slate-50 p-3 text-xs">
   <summary class="cursor-pointer font-semibold">{{creditCosts.legacy.length}} top-up format lama terbaca · Lihat rincian</summary>
   <p class="my-2">Saldo dihitung dari total setelah admin dengan PPN 11%. Jika admin transfer tidak tercatat, asumsi Rp1.000. Cocokkan dengan bukti top-up.</p>
   <div class="max-h-44 overflow-auto"><p class="border-t py-2" v-for="(l,i) in creditCosts.legacy" :key="i">{{shortDay(l.date)}} · {{l.platform}} · Saldo {{currency(l.size)}} + PPN {{currency(l.vat)}} + admin {{currency(l.fee)}}<span v-if="l.other"> + biaya lain {{currency(l.other)}}</span> = {{currency(l.size+l.vat+l.fee+(l.other||0))}}</p></div>
  </details>
  <details v-if="creditCosts.review?.length" class="rounded-lg bg-amber-50 p-3 text-xs text-amber-900">
   <summary class="cursor-pointer font-semibold">{{creditCosts.review.length}} biaya lama belum dikenali sebagai top-up</summary>
   <p v-for="(r,i) in creditCosts.review" :key="i" class="py-1">{{shortDay(r.date)}} · {{r.platform||'Platform belum diketahui'}} · {{currency(r.paid)}}</p>
  </details>
  <details v-if="creditCosts.gaps?.length" class="text-xs text-amber-900">
   <summary class="cursor-pointer font-semibold">Penggunaan sebelum saldo tersedia</summary>
   <div class="max-h-44 overflow-auto"><p v-for="(gap,i) in creditCosts.gaps" :key="i" class="py-1">{{shortDay(gap.date)}} · {{gap.platform}} · {{stores.find(s=>String(s.id)===String(gap.store))?.name||gap.store}} · {{currency(gap.amount)}}</p></div>
  </details>
  <details v-if="creditCosts.used?.length">
   <summary class="cursor-pointer font-semibold text-indigo-700">Lihat pembagian per top-up</summary>
   <div class="max-h-56 overflow-auto">
    <div v-for="(part,i) in creditCosts.used" :key="i" class="border-b py-2 text-xs">
     <strong>{{shortDay(part.date)}} · {{part.platform==='shopee'?'Shopee':'TikTok'}} · {{currency(part.spend)}}</strong>
     <p>Top-up {{shortDay(part.topup)}} sebesar {{currency(part.size)}} · PPN {{currency(part.tax)}} · Admin {{currency(part.admin)}}<span v-if="part.other"> · Biaya lain {{currency(part.other)}}</span></p>
    </div>
   </div>
  </details>
  </details>
 </template>
 <p v-if="!ledgerSpend.length" class="rounded-lg bg-amber-50 p-2 text-amber-900">Tidak ada pemakaian tercatat. Pastikan periode ini memang tanpa iklan sebelum membagi laba.</p>
 <div class="flex justify-between" v-for="[name,value] in platformSpend" :key="name"><span>{{name}}</span><strong>{{currency(value)}}</strong></div>
 <details :key="periodStart+periodEnd" class="rounded-lg bg-slate-50 p-3">
  <summary class="cursor-pointer font-semibold text-indigo-700">Lihat detail biaya iklan</summary>
  <div class="max-h-48 overflow-auto text-xs">
   <div v-for="e in ledgerSpend" :key="e.id" class="flex justify-between gap-2 border-b py-2"><span>{{shortDay(reportDate(e.tanggal))}} · {{e.platform}} · {{e.model || "Semua toko"}}</span><span>{{currency(spendValue(e))}}</span></div>
  </div>
  <template v-if="!useDaily && verifiedCosts">
   <div class="mt-2 flex justify-between"><span>Pajak, admin dan biaya langsung</span><strong>{{currency(verifiedCosts.manualFees)}}</strong></div>
   <div class="mt-2 flex justify-between border-t pt-2 font-bold"><span>Total biaya iklan</span><span>{{currency(verifiedCosts.total)}}</span></div>
  </template>
  <p v-else-if="!useDaily" class="mt-2 text-xs text-slate-600">Pajak dan admin mengikuti saldo yang terpakai. Total muncul setelah perhitungan berhasil.</p>
 </details>
</div>
<p v-if="adTotal===null" class="text-red-700">Data iklan belum terbaca. <button type="button" class="underline" @click="loadData">Muat ulang data</button></p>
<details class="rounded-lg bg-slate-50 p-3">
<summary class="cursor-pointer font-semibold">Pengaturan opsional · kas, cadangan dan kerugian awal</summary>
<div class="mt-3 grid gap-3 sm:grid-cols-2">
<label>Kas bebas setelah menyisihkan modal dan cadangan (Rp)
<input v-model.number="audit.cash" class="mt-1 w-full rounded-lg border p-2" type="number" min="0" step="1" placeholder="Konfirmasi saat pembayaran"></label>
<label v-if="!frozenAlloc">Cadangan yang ditahan (Rp)<input v-model.number="audit.reserve" class="mt-1 w-full rounded-lg border p-2" type="number" min="0" step="1"></label>
<p v-else>Cadangan terkunci {{currency(frozenAlloc.reserve)}}</p>
<label v-if="!priorAlloc">Kerugian sebelum periode pertama (Rp)<input v-model.number="audit.openingLoss" class="mt-1 w-full rounded-lg border p-2" type="number" min="0" step="1"></label>
<p v-else>Kerugian awal sudah diperhitungkan otomatis.</p>
</div></details>
<details v-if="legacyGroups.length" :key="periodStart+'review'+periodEnd" ref="creditPanel" class="space-y-3 rounded-lg p-3" :class="topupConfirmed?'bg-slate-50':'bg-amber-50'">
<summary class="cursor-pointer font-semibold">{{topupConfirmed?'Saldo sudah diperiksa · Lihat detail':'Periksa '+topupSummary.count+' top-up lama sebelum menghitung'}}</summary>
<p class="text-xs text-slate-700">{{topupConfirmed?'Saldo ini sudah dikonfirmasi.':'Cocokkan saldo dengan bukti top-up. Jika sudah benar, langsung konfirmasi di bawah.'}}</p>
<div v-for="g in legacyGroups" :key="g.key" class="rounded-xl border bg-white p-4 space-y-2">
<div class="flex flex-wrap items-center justify-between gap-2">
<strong class="capitalize">{{g.category}}</strong><span class="text-xs">{{currency(g.total)}} × {{g.entries.length}} transaksi</span></div>
<p v-for="e in g.entries" :key="e.id" class="flex flex-wrap justify-between gap-1 text-xs"><span>{{shortDay(reportDate(e.tanggal))}}</span><strong>{{creditLabel(g,e)}}</strong></p>
<details>
<summary class="cursor-pointer text-xs font-semibold text-indigo-700">{{groupValues[g.key]===''?'Isi atau ubah saldo':'Ubah saldo'}}</summary>
<label class="block text-xs font-medium">Saldo masuk per transaksi (Rp)
<input type="number" min="0" :max="g.total-g.admin" v-model.number="groupValues[g.key]" @input="editCredit" placeholder="Isi sesuai bukti" class="mt-1 w-full rounded-lg border p-2 text-base font-semibold"></label>
<p v-if="Number.isSafeInteger(groupValues[g.key]) && groupValues[g.key]>=0 && groupValues[g.key]<=g.total-g.admin" class="text-xs text-slate-600">Admin {{currency(g.admin)}} · Pajak dan biaya lain {{currency(g.total-g.admin-groupValues[g.key])}} per transaksi sebelum koreksi</p>
<details><summary class="cursor-pointer text-indigo-700 text-xs">Lihat tanggal atau koreksi satu transaksi</summary>
<label v-for="e in g.entries" :key="e.id" class="block text-xs my-2">{{reportDate(e.tanggal)}} · {{e.catatan}}
<input type="number" min="0" :max="g.total-g.admin" v-model.number="overrides[e.id]" @input="editCredit" :placeholder="String(groupValues[g.key]??'Ikuti kelompok')" class="block w-full rounded border p-2"></label></details>
<p v-if="g.entries.some(e=>Number.isSafeInteger(overrides[e.id]))" class="text-xs text-indigo-700">Ada koreksi per tanggal. Total di bawah sudah mengikuti koreksi.</p>
</details></div>
<div v-if="topupSummary.valid" class="rounded-xl bg-indigo-50 p-4 space-y-2 text-sm text-indigo-950">
<div class="flex justify-between"><span>Total dibayar</span><strong>{{currency(topupSummary.paid)}}</strong></div>
<div class="flex justify-between"><span>Saldo masuk</span><strong>{{currency(topupSummary.credit)}}</strong></div>
<div class="flex justify-between"><span>Admin</span><span>{{currency(topupSummary.admin)}}</span></div>
<div class="flex justify-between"><span>Pajak dan biaya lain</span><span>{{currency(topupSummary.paid-topupSummary.credit-topupSummary.admin)}}</span></div>
<p class="text-xs">Saldo masuk tidak dipotong lagi. Pajak dan admin atas saldo yang belum dipakai ditunda. Transaksi tanpa saldo masuk dihitung sebagai biaya langsung.</p>
</div>
<p v-else class="text-xs text-red-700">Lengkapi saldo dalam rupiah bulat dari 0 sampai total dibayar dikurangi admin. Periksa juga koreksi per tanggal.</p>
<button type="button" v-if="!topupConfirmed" :disabled="!topupSummary.valid || loading || saving || verifying" @click="confirmCredits" class="w-full rounded-lg bg-indigo-700 py-2 font-semibold text-white disabled:bg-slate-400">Saldo sudah sesuai</button>
<p v-if="topupNotice" role="status" class="text-xs font-semibold text-emerald-800">{{topupNotice}}</p>
</details>
</section>
                        <button type="button" @click="validatePeriod" :disabled="(weekView && weekView.due>today) || verifying || saving || loading || !periodStart || !periodEnd || periodStart > periodEnd || periodEnd >= today" class="rounded-lg bg-indigo-700 px-4 py-2 text-sm font-semibold text-white disabled:bg-slate-300">{{ verifying ? 'Memeriksa server…' : needsCredits ? 'Periksa saldo iklan' : 'Hitung bagi hasil' }}</button>
                        <p v-if="periodEnd >= today" class="text-xs text-amber-800">Pilih periode yang telah berakhir (maksimal kemarin).</p>
                        <p v-if="verificationError" class="text-sm text-red-700">{{verificationError}}</p>
                        <template v-if="verification"><section v-if="alloc" class="rounded-xl border bg-white p-4 space-y-3">
<h4 class="font-bold">{{verification.ok?'Perhitungan bagi hasil':'Simulasi · belum lolos pemeriksaan'}} {{verification.allocation.locked?'· periode terkunci':''}}</h4>
<div class="grid gap-3 sm:grid-cols-2" v-if="verification.ok&&!verification.differences.length">
<div class="rounded-xl bg-indigo-50 p-4" v-for="b in verification.beneficiaries" :key="b.id">
<p class="text-sm">{{b.name}} · {{b.percent}}%</p><strong class="block text-xl">{{currency(b.due)}}</strong>
<p class="text-xs">Sudah dibayar {{currency(b.paid)}} · Sisa {{currency(b.remaining)}}</p>
</div></div>
<details v-if="!useDaily && alloc.fees" class="space-y-2 rounded-xl bg-slate-50 p-3 text-sm">
<summary class="cursor-pointer font-semibold">Rincian pajak dan admin top-up</summary>
<div class="grid gap-2 sm:grid-cols-3">
<div class="rounded-lg bg-white p-3">Dibebankan periode ini<strong class="block text-emerald-800">{{currency(alloc.fees.charged)}}</strong></div>
<div class="rounded-lg bg-white p-3">Menunggu pesanan cair<strong class="block text-amber-800">{{currency(alloc.fees.pending)}}</strong></div>
<div class="rounded-lg bg-white p-3">Saldo belum terpakai<strong class="block text-indigo-800">{{currency(alloc.fees.unused)}}</strong></div>
</div>
<p class="text-xs">Rincian biaya untuk iklan periode ini {{currency(alloc.fees.paid)}}, retur, batal atau hilang {{currency(alloc.fees.loss)}} dan iklan tanpa penjualan {{currency(alloc.fees.empty)}}.</p>
</details>
<p v-if="!useDaily && alloc.fees?.unmatchedSpend" class="text-xs text-amber-800">Pemakaian {{currency(alloc.fees.unmatchedSpend)}} belum memiliki pasangan top-up. Periksa saldo awal dan tanggal isi ulang. Tidak ada tambahan pajak atau admin perkiraan untuk bagian ini.</p>
<p v-if="!alloc.fees" class="text-xs">Periode ini sudah dikunci dengan perhitungan sebelumnya.</p>
<details><summary class="cursor-pointer text-sm font-semibold">Rincian perhitungan iklan dan laba</summary>
<p class="text-xs">Mulai {{alloc.origin}} · Alokasi rata-rata per pcs. Selisih pembulatan dibagi satu rupiah per pcs secara berurutan.</p>
<dl class="grid gap-2 sm:grid-cols-2">
<div v-for="[label,value] in allocationLines" :key="label" class="flex justify-between gap-2 rounded-lg bg-slate-50 p-2 text-sm"><dt>{{label}}</dt><dd class="font-semibold">{{currency(value)}}</dd></div>
</dl></details>
<div class="rounded-lg bg-indigo-50 p-3 font-bold text-indigo-900">{{verification.ok?'Dasar pembagian terverifikasi':'Dasar pembagian sementara'}} · {{currency(verification.allocation.basis)}}</div>
<details><summary class="cursor-pointer text-sm font-semibold">Telusuri alokasi per pesanan saat ini</summary>
<div class="max-h-72 overflow-auto text-xs">
<div v-for="(g,i) in verification.allocation.rows" :key="i" class="border-b py-2"><strong>{{g.date}} · {{g.platform}} · {{g.channelId}} · {{g.model}} · {{g.qty}} pcs · {{currency(g.spend)}}</strong>
<p v-if="!g.qty">Tanpa penjualan</p>
<p v-for="(l,j) in g.lines" :key="j">{{l.id}} · {{l.qty}} pcs · Iklan {{currency(l.cost)}} <span v-if="!useDaily && alloc.fees">+ pajak dan admin {{currency(l.fee)}}</span> · {{bucketNames[l.bucket]}}</p></div>
</div></details>
</section>
                            <p class="font-bold">Pembayaran untuk {{shortDay(periodStart)}} – {{shortDay(periodEnd)}}</p>
<p class="text-sm font-semibold" :class="verificationReady?'text-emerald-700':'text-amber-800'">{{verificationReady?'Siap mencatat pembayaran':verification.ok&&!verification.differences.length?'Periksa dan konfirmasi sebelum membayar':'Periksa data di bawah ini'}}</p>
                            <p class="text-xs text-slate-600">Waktu pemeriksaan: {{new Date(verification.validatedAt).toLocaleString('id-ID')}}</p>
                            <div v-for="check in verification.checks.filter(item=>!item.ok)" :key="check.id" class="rounded-lg bg-white border p-2 text-xs">
                                <p :class="check.ok?'text-emerald-700':'text-red-700'" class="font-semibold">{{check.ok?'✓':'✕'}} {{check.label}} <span v-if="!check.ok">({{check.issues}} masalah)</span></p><p class="mt-1 text-slate-600">{{check.detail}}</p>
                            </div>
                            <div v-if="verification.differences.length" class="text-xs text-red-700"><p class="font-semibold">Cache berbeda dari server. Muat ulang data, lalu validasi ulang.</p><p v-for="d in verification.differences" :key="d.key">{{d.label}}: cache {{currency(d.local)}} / server {{currency(d.server)}}</p><button type="button" class="mt-2 underline" @click="refreshForValidation">Sinkronkan data ulang</button></div>
                            <label v-if="verification.ok && !verification.differences.length" class="flex items-start gap-2 text-sm"><input type="checkbox" v-model="attested" class="mt-1"><span>Saya sudah memeriksa pencairan, retur, kelengkapan biaya di Pendataan Iklan dan biaya lain. Saya memastikan kas bebas setelah modal kerja dan cadangan tersedia minimal {{currency(requiredCash)}} untuk seluruh sisa pembayaran. Kerugian awal dan cadangan sudah sesuai.</span></label>
                        </template>
                    </div>
                    <div class="mt-4 flex flex-col gap-4 rounded-xl border border-slate-200 p-4 lg:flex-row lg:items-end lg:justify-between">
                        <div><p class="text-sm font-semibold text-slate-800">Bagian pemodal terpilih: {{ !verification?.ok ? 'Menunggu validasi' : currency(profitSummary.shareDue) }}</p><p class="mt-1 text-xs text-slate-500">Sudah dibayarkan: {{ currency(profitSummary.paid) }} · Sisa bagian pemodal ini: {{ profitSummary.missingSummary ? '—' : currency(profitSummary.remaining) }}</p><p v-if="!profitSummary.payout" class="mt-1 text-xs text-amber-700">Belum ada dana pencairan positif pada rentang ini. Periksa data pencairan sebelum membagi laba.</p></div>
                        <div class="grid gap-3 sm:grid-cols-3">
                            <label class="block"><span class="mb-1 block text-xs font-medium">Nominal dibayarkan (Rp)</span><input v-model.number="profitPaymentForm.amount" type="number" min="1" :max="profitSummary.remaining" step="1" class="w-full rounded-lg border border-slate-300 p-2 text-sm" :placeholder="String(Math.floor(profitSummary.remaining))"></label>
                            <label class="block"><span class="mb-1 block text-xs font-medium">Tanggal pembayaran</span><input v-model="profitPaymentForm.date" type="date" class="w-full rounded-lg border border-slate-300 p-2 text-sm"></label>
                            <label class="block"><span class="mb-1 block text-xs font-medium">Metode</span><select v-model="profitPaymentForm.method" class="w-full rounded-lg border border-slate-300 p-2 text-sm"><option value="transfer">Transfer</option><option value="tunai">Tunai</option></select></label>
                            <button type="button" @click="recordProfitPayment" :disabled="saving || !subscriptionActive || !profitSummary.ready || profitSummary.remaining <= 0 || !reportPartnerId" class="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white disabled:bg-slate-300 sm:col-span-3">Catat pembayaran bagi hasil kepada pemodal</button>
                        </div>
                    </div>
                    <div class="mt-3 rounded-xl border border-indigo-100 bg-indigo-50/70 p-4">
                        <div class="flex flex-wrap items-center justify-between gap-2">
                            <div><h3 class="font-semibold text-slate-900">Bagian pengelola (Anda)</h3><p class="mt-1 text-xs text-slate-600">Porsi pengelola adalah sisa dari 100% setelah seluruh porsi pemodal. Bagian ini dicatat saat laba benar-benar diambil dari kas usaha.</p></div>
                            <span class="rounded-full bg-white px-3 py-1 text-sm font-semibold text-indigo-700">{{ profitSummary.ownerSharePercent }}% bagian pengelola</span>
                        </div>
                        <div class="mt-3 grid gap-3 sm:grid-cols-2">
                            <div class="rounded-lg bg-white p-3 text-sm"><p class="text-slate-600">Bagian pengelola dari laba periode</p><p class="mt-1 font-bold text-slate-900">{{ !verification?.ok ? 'Menunggu validasi' : currency(profitSummary.ownerShareDue) }}</p><p class="mt-1 text-xs text-slate-500">Sudah dicatat: {{ currency(profitSummary.ownerPaid) }} · Sisa belum dibayar: {{ profitSummary.missingSummary ? '—' : currency(profitSummary.ownerRemaining) }}</p></div>
                            <div class="grid gap-3 sm:grid-cols-3">
                                <label class="block"><span class="mb-1 block text-xs font-medium">Nominal diambil (Rp)</span><input v-model.number="ownerProfitPaymentForm.amount" type="number" min="1" :max="profitSummary.ownerRemaining" step="1" class="w-full rounded-lg border border-slate-300 p-2 text-sm" :placeholder="String(Math.floor(profitSummary.ownerRemaining))"></label>
                                <label class="block"><span class="mb-1 block text-xs font-medium">Tanggal</span><input v-model="ownerProfitPaymentForm.date" type="date" class="w-full rounded-lg border border-slate-300 p-2 text-sm"></label>
                                <label class="block"><span class="mb-1 block text-xs font-medium">Metode</span><select v-model="ownerProfitPaymentForm.method" class="w-full rounded-lg border border-slate-300 p-2 text-sm"><option value="transfer">Transfer</option><option value="tunai">Tunai</option></select></label>
                                <button type="button" @click="recordOwnerProfitPayment" :disabled="saving || !subscriptionActive || !profitSummary.ready || profitSummary.ownerRemaining <= 0" class="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white disabled:bg-slate-300 sm:col-span-3">Catat pembayaran bagian pengelola</button>
                            </div>
                        </div>
                        <p v-if="profitSummary.partnerSharePercentTotal > 100" class="mt-2 text-xs font-medium text-red-700">Total porsi pemodal melebihi 100%. Periksa kesepakatan pemodal; bagian pengelola sementara dihitung 0%.</p>
                    </div>
                </div>
                <p v-else class="mt-4 rounded-lg bg-slate-50 p-4 text-sm text-slate-500">Pilih pemodal dan rentang tanggal yang valid untuk melihat perhitungan.</p>
                <p class="mt-3 text-xs text-slate-500">Bagian pemodal hanya dihitung dari laba positif setelah seluruh pencairan dan biaya periode dicatat. Pastikan periode ini memang sudah selesai direkonsiliasi sebelum membayar.</p>
            </section>

            <section class="grid gap-6 xl:grid-cols-2">
                <form @submit.prevent="recordPrincipalReturn" class="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
                    <div class="flex items-center gap-2"><h2 class="text-lg font-bold text-slate-900">Catat pengembalian modal</h2><details class="group relative inline-block align-middle">
                        <summary aria-label="Informasi pengembalian modal" class="flex h-6 w-6 cursor-pointer list-none items-center justify-center rounded-full border border-slate-300 bg-white text-xs font-bold text-slate-500 hover:border-indigo-400 hover:text-indigo-700 focus:outline-none focus:ring-2 focus:ring-indigo-300">?</summary>
                        <div class="absolute left-0 top-8 z-30 w-64 rounded-xl border border-slate-200 bg-white p-3 text-xs font-normal leading-5 text-slate-600 shadow-xl">Catat pembayaran kembali pokok modal kepada pemodal. Nilai ini mengurangi saldo modal yang belum dikembalikan, tetapi tidak dihitung sebagai biaya atau pengurang laba.</div>
                    </details></div>
                    <p class="mt-1 text-sm text-slate-500">Pengembalian pokok modal terpisah dari pembagian laba dan tidak mengurangi laba usaha.</p>
                    <div class="mt-4 grid gap-3 sm:grid-cols-2">
                        <label class="block sm:col-span-2"><span class="mb-1 block text-xs font-medium">Pemodal</span><select v-model="returnForm.partnerId" class="w-full rounded-lg border border-slate-300 p-2 text-sm" required><option value="">Pilih pemodal</option><option v-for="partner in partners" :key="partner.id" :value="partner.id">{{ partner.name }} · modal tersisa {{ currency(outstandingCapital(partner)) }}</option></select></label>
                        <label class="block"><span class="mb-1 block text-xs font-medium">Nominal dikembalikan (Rp)</span><input v-model.number="returnForm.amount" type="number" min="1" :max="returnPartner ? outstandingCapital(returnPartner) : 0" step="1" class="w-full rounded-lg border border-slate-300 p-2 text-sm" required></label>
                        <label class="block"><span class="mb-1 block text-xs font-medium">Tanggal</span><input v-model="returnForm.date" type="date" class="w-full rounded-lg border border-slate-300 p-2 text-sm" required></label>
                        <label class="block"><span class="mb-1 block text-xs font-medium">Metode</span><select v-model="returnForm.method" class="w-full rounded-lg border border-slate-300 p-2 text-sm"><option value="transfer">Transfer</option><option value="tunai">Tunai</option></select></label>
                        <label class="block"><span class="mb-1 block text-xs font-medium">Keterangan</span><input v-model.trim="returnForm.note" class="w-full rounded-lg border border-slate-300 p-2 text-sm" placeholder="Opsional"></label>
                    </div>
                    <button type="submit" :disabled="saving || !subscriptionActive || !returnPartner || outstandingCapital(returnPartner) <= 0" class="mt-3 rounded-lg bg-slate-800 px-4 py-2 text-sm font-semibold text-white disabled:bg-slate-300">Simpan pengembalian modal</button>
                </form>

                <div class="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
                    <div class="flex items-center gap-2"><h2 class="text-lg font-bold text-slate-900">Riwayat modal dan pembayaran</h2><details class="group relative inline-block align-middle">
                        <summary aria-label="Informasi riwayat modal dan pembayaran" class="flex h-6 w-6 cursor-pointer list-none items-center justify-center rounded-full border border-slate-300 bg-white text-xs font-bold text-slate-500 hover:border-indigo-400 hover:text-indigo-700 focus:outline-none focus:ring-2 focus:ring-indigo-300">?</summary>
                        <div class="absolute left-0 top-8 z-30 w-64 rounded-xl border border-slate-200 bg-white p-3 text-xs font-normal leading-5 text-slate-600 shadow-xl">Lihat catatan setoran modal, pembayaran bagi hasil, dan pengembalian pokok modal beserta tanggal serta nominalnya.</div>
                    </details></div>
                    <p class="mt-1 text-sm text-slate-500">Catatan setoran, pengembalian modal, dan pembayaran bagi hasil.</p>
                    <div v-if="historyRecords.length" class="mt-4 max-h-[28rem] divide-y divide-slate-100 overflow-y-auto">
                        <article v-for="entry in historyRecords" :key="entry.id" class="flex items-start justify-between gap-3 py-3">
                            <div><p class="font-semibold text-slate-800">{{ recordTitle(entry) }}</p><p class="mt-1 text-xs text-slate-500">{{ entry.beneficiaryName || entry.investorName || partnerName(entry.investorId) }} · {{ displayDate(entry.paymentDate) }}<span v-if="entry.period"> · {{ entry.period }}</span></p><p v-if="entry.note" class="mt-1 text-xs text-slate-500">{{ entry.note }}</p></div>
<div class="text-right">                            <strong class="whitespace-nowrap text-sm" :class="entry.recordType === 'capital_contribution' ? 'text-emerald-700' : 'text-slate-800'">{{ currency(entry.amountPaid || entry.amount || entry.investorShare || 0) }}</strong><button class="block text-xs text-red-700 font-semibold" type="button" :disabled="saving||loading||verifying||!subscriptionActive" @click="removeEntry(entry,'history')">Hapus dari riwayat</button></div>
                        </article>
                    </div>
                    <p v-else class="mt-3 rounded-lg bg-slate-50 p-4 text-sm text-slate-500">Belum ada catatan modal atau pembayaran yang tercatat.</p>
                </div>
            </section>
        </div>
        <div v-if="editingPartner" class="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4" @click.self="editingPartner = null">
            <form role="dialog" aria-modal="true" aria-labelledby="edit-partner-title" @submit.prevent="savePartnerEdits" @click.stop class="w-full max-w-xl rounded-2xl bg-white p-6 shadow-2xl">
                <h2 id="edit-partner-title" class="text-xl font-bold text-slate-900">Edit data pemodal</h2>
                <p class="mt-1 text-sm text-slate-600">Perubahan modal awal juga memperbarui catatan setoran awal yang terkait.</p>
                <div class="mt-5 grid gap-4 sm:grid-cols-2">
                    <label class="block sm:col-span-2"><span class="mb-1 block text-sm font-medium text-slate-700">Nama pemodal</span><input v-model.trim="partnerEditForm.name" class="w-full rounded-lg border border-slate-300 p-2.5 text-sm" required></label>
                    <label class="block"><span class="mb-1 block text-sm font-medium text-slate-700">Modal awal (Rp)</span><input v-model.number="partnerEditForm.amount" type="number" min="1" step="1" class="w-full rounded-lg border border-slate-300 p-2.5 text-sm" required></label>
                    <label class="block"><span class="mb-1 block text-sm font-medium text-slate-700">Porsi bagi hasil (%)</span><input v-model.number="partnerEditForm.profitShare" type="number" min="0" max="100" step="0.1" class="w-full rounded-lg border border-slate-300 p-2.5 text-sm" required></label>
                    <label class="block sm:col-span-2"><span class="mb-1 block text-sm font-medium text-slate-700">Tanggal modal masuk</span><input v-model="partnerEditForm.date" type="date" class="w-full rounded-lg border border-slate-300 p-2.5 text-sm" required></label>
                </div>
                <div class="mt-6 flex justify-end gap-3 border-t border-slate-100 pt-4">
                    <button type="button" @click="editingPartner = null" class="rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700">Batal</button>
                    <button type="submit" :disabled="saving || !subscriptionActive" class="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white disabled:bg-slate-300">{{ saving ? 'Menyimpan…' : 'Simpan perubahan' }}</button>
                </div>
            </form>
        </div>
    </div>
</template>

<script setup>
/* global defineProps, defineEmits */
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { collection, deleteDoc, doc, writeBatch } from 'firebase/firestore';
import { db } from '../firebase.js';
import {profitRequest,compareProfit} from '../profit-validation.js';
import {loadFinanceV4,loadAdsV4,loadSalesV4,loadPartnershipV3,markSharedDirty} from '../shared-read-v4.js';
import { reportOrderState, reportGross, reportIsActive, reportIsAdsExpense, reportExpenseType, reportFinancePeriod, reportDistributionOverlap, reportDate } from '../reporting.js';

const props = defineProps({
    stores: {type:Array,default:()=>[]},
    userId: { type: String, default: '' },
    subscriptionActive: { type: Boolean, default: true },
    categoryType: { type: Function, default: null }
});
const emit = defineEmits(['completed']);
const today = reportDate(new Date());
const partners = ref([]);
const records = ref([]);
const financeRecords = ref([]);
const transactions = ref([]);
const loading = ref(false);
const saving = ref(false);
const loadError = ref('');
const successMessage = ref('');
const partnerForm = ref({ name: '', amount: '', profitShare: '', date: today });
const capitalForm = ref({ partnerId: '', amount: '', date: today, note: '' });
const reportPartnerId = ref('');
import creditCore from '../../server/ad-credit.cjs';
import weeklyCore from '../../server/weekly-profit.cjs';
const {period:weekOf,weekly,sale}=weeklyCore;
const lastDue=weekOf(new Date(Date.parse(today)-7*86400000).toISOString().slice(0,10));
const initial=lastDue.due<=today?lastDue:weekOf(new Date(Date.parse(lastDue.start)-86400000).toISOString().slice(0,10));
const periodStart=ref(initial.start);
const periodEnd=ref(initial.end);
const loadedPeriod=ref(false);
const calMonth=ref(initial.start.slice(0,7)),selectEnd=ref(false);
const calOffset=computed(()=>(new Date(calMonth.value+'-01').getUTCDay()+6)%7);
const shortDay=d=>d?new Date(d).toLocaleDateString('id-ID',{day:'numeric',month:'short',year:'numeric',timeZone:'UTC'}):'—';
function setRange(start,end){
 periodStart.value=start;
 periodEnd.value=end;
 calMonth.value=end.slice(0,7);
 selectEnd.value=false;
}
function selectDue(){
 const paid=records.value.filter(r=>['profit_share','owner_profit_share'].includes(r.recordType)&&r.periodEnd&&r.periodEnd<=initial.end);
 const last=paid.map(r=>r.periodEnd).sort().pop();
 const start=last?new Date(Date.parse(last)+86400000).toISOString().slice(0,10):initial.start.slice(0,7)+'-01';
 if(start>initial.end)return pickWeek(initial.end);
 setRange(start,initial.end);
}
function pickWeek(d){
 const old=records.value.find(r=>['profit_share','owner_profit_share'].includes(r.recordType)&&r.periodStart<=d&&r.periodEnd>=d);
 if(old)return setRange(old.periodStart,old.periodEnd);
 const w=weeklyCore.schedule(d,records.value);
 if(selectEnd.value&&w.end>=periodStart.value)return setRange(periodStart.value,w.end);
 setRange(w.start,w.end);
 selectEnd.value=true;
}
function changeMonth(m){if(m&&m.length===7&&+m.slice(0,4)>=1000&&+m.slice(0,4)<9999)calMonth.value=m;}
const calDays=computed(()=>Array.from({length:+weekOf(calMonth.value+'-22').end.slice(-2)},(_,i)=>{
 const date=calMonth.value+'-'+String(i+1).padStart(2,'0');
 const w=weekOf(date);
 const locked=records.value.some(r=>r.periodStart<=date&&r.periodEnd>=date&&['profit_share','owner_profit_share'].includes(r.recordType));
 const [title,color]=locked?['Terkunci','bg-emerald-100 text-emerald-800']:w.due<=today?['Bisa divalidasi','bg-indigo-100 text-indigo-800']:w.end<today?['Menunggu','bg-amber-100 text-amber-800']:w.start<=today?['Berjalan','bg-blue-100 text-blue-800']:['Mendatang','bg-slate-100 text-slate-500'];
 return {date,n:i+1,title,color,selected:date>=periodStart.value&&date<=periodEnd.value};
}));
const weekView=computed(()=>{
 const w=weeklyCore.schedule(periodStart.value,records.value);
 if(w.start!==periodStart.value||weekOf(periodEnd.value).end!==periodEnd.value||(frozenAlloc.value&&!frozenAlloc.value.weeklyKeys))return null;
 return weekly(transactions.value,profitLedger.value,records.value,w.start,periodEnd.value,today,props.categoryType);
});
const weekCounts=computed(()=>{
 const {rows,late,pending}=weekView.value;
 return [['Cair periode ini',rows.length-late.length],['Susulan',late.length],['Total dihitung',rows.length],['Menunggu',pending.length]];
});
const weekLists=computed(()=>[['Pesanan susulan',weekView.value.late],['Menunggu periode berikutnya',weekView.value.pending],['Semua yang dihitung',weekView.value.rows]]);
const verification=ref(null), verifying=ref(false), verificationError=ref(''), attested=ref(false);
const verificationReady=computed(()=>verification.value?.ok===true&&verification.value.start===periodStart.value&&verification.value.end===periodEnd.value&&!verification.value.differences.length&&attested.value&&!verifying.value);
let verificationGeneration=0;
function clearVerification(){verificationGeneration++;verification.value=null;attested.value=false;verificationError.value='';verifying.value=false;}
watch([periodStart,periodEnd,reportPartnerId,()=>props.userId,partners,records,financeRecords,transactions],clearVerification);
const requiredCash=ref(0);
const audit=ref({cash:'',reserve:0,openingLoss:0}),groupValues=ref({}),overrides=ref({});
const priorAlloc=computed(()=>records.value.find(r=>r.allocationV2)?.allocationV2);
const frozenAlloc=computed(()=>records.value.find(r=>r.allocationV2&&r.periodStart===periodStart.value&&r.periodEnd===periodEnd.value)?.allocationV2);
const dailyAds=ref([]);
const useDaily=computed(()=>!frozenAlloc.value||frozenAlloc.value.adsSource==='daily');
const profitLedger=computed(()=>weeklyCore.withDailySpend(financeRecords.value,dailyAds.value,records.value,periodStart.value,periodEnd.value));
watch(dailyAds,clearVerification);
const creditSources=ref([]);
const receiptInput=ref(null);
const opening=ref({size:'',left:'',fee:1000});
const firstGap=computed(()=>creditCosts.value?.gaps?.[0]);
const storeLabel=g=>props.stores?.find(s=>String(s.id)===String(g.store))?.name||g.store||g.platform;
const receiptId=ref('');
const receiptOptions=computed(()=>{
 const gap=firstGap.value;
 if(!gap)return [];
 return creditCosts.value.review.filter(e=>e.id&&e.date&&e.date<=gap.date&&e.platform===gap.platform&&(!e.store||String(e.store)===String(gap.store))&&e.paid>e.fee).sort((a,b)=>b.date.localeCompare(a.date));
});
const candidate=computed(()=>receiptOptions.value.find(r=>r.id===receiptId.value)||receiptOptions.value[0]);
const receiptSize=computed(()=>receiptInput.value??(candidate.value?Math.floor((candidate.value.paid-candidate.value.fee)/11100)*10000:0));
const receiptTax=computed(()=>Math.round(receiptSize.value*11/100));
const receiptOther=computed(()=>(candidate.value?.paid||0)-(candidate.value?.fee||0)-receiptSize.value-receiptTax.value);
const receiptValid=computed(()=>Number.isSafeInteger(receiptSize.value)&&receiptSize.value>0&&receiptOther.value>=0);
const canOpen=computed(()=>!creditCosts.value?.sources?.some(x=>x.kind==='opening'&&x.platform===firstGap.value?.platform));
const openingOK=computed(()=>{
 const {size,left,fee}=opening.value;
 return [size,left,fee].every(Number.isSafeInteger)&&size>=left&&left>0&&fee>=0&&fee<=1000000;
});
function resetSourceForm(){receiptId.value='';receiptInput.value=null;opening.value={size:'',left:'',fee:1000};}
function undoSource(){creditSources.value=creditSources.value.slice(0,-1);resetSourceForm();clearVerification();}
function applySource(initial){
 const g=firstGap.value,c=candidate.value;
 if(!g||saving.value||verifying.value)return;
 if(initial?(!openingOK.value||!canOpen.value):(!c||!receiptValid.value))return;
 const source=initial?{kind:'opening',date:g.date,platform:g.platform,...opening.value}:{kind:'receipt',date:c.date,id:c.id,platform:c.platform,paid:c.paid,size:receiptSize.value};
 creditSources.value=[...creditSources.value,source];
 resetSourceForm();clearVerification();
}
watch([periodStart,periodEnd,()=>props.userId],()=>{creditSources.value=[];resetSourceForm();});
const creditCosts=computed(()=>{
 if(!useDaily.value)return null;
 if(frozenAlloc.value)return frozenAlloc.value.credit||null;
 return creditCore.allocateCredit(financeRecords.value,dailyAds.value,periodStart.value,periodEnd.value,records.value,creditSources.value);
});
const isSpend=e=>e.source==='ads_daily_expense'||e.adKind==='pemakaian';
const spendValue=e=>Number(e.adKind==='pemakaian'?e.adSpend:e.jumlah??e.amount??e.nominal);
const ledgerSpend=computed(()=>periodAds.value.filter(isSpend));
const adTotal=computed(()=>{
 if(loadError.value||loading.value)return null;
 const values=ledgerSpend.value.map(spendValue);
 return values.every(n=>Number.isSafeInteger(n)&&n>=0)?values.reduce((a,b)=>a+b,0):null;
});
const paidOrders=computed(()=>weekView.value?.rows||transactions.value.filter(t=>{
  const d=reportDate(t.tanggalPencairan||t.tanggalTerkirim||t.tanggal||t.createdAt);
  return reportOrderState(t)==='settled'&&d>=periodStart.value&&d<=periodEnd.value;
 }));
const byShop=computed(()=>weeklyCore.storeBreakdown(paidOrders.value,ledgerSpend.value,props.stores));
const grossPaid=computed(()=>{
 const values=paidOrders.value.map(reportGross);
 return values.every(Number.isFinite)?values.reduce((n,x)=>n+x,0):null;
});

const creditPanel=ref(null);
const needsCredits=computed(()=>legacyGroups.value.length>0&&(!topupConfirmed.value||!topupSummary.value.valid));
const platformSpend=computed(()=>{
 const totals=new Map([['Shopee',0],['TikTok',0]]);
 for(const e of ledgerSpend.value){
  const k=/shopee/i.test(e.platform)?'Shopee':/tiktok/i.test(e.platform)?'TikTok':'Lainnya';
  totals.set(k,(totals.get(k)||0)+spendValue(e));
 }
 return [...totals];
});
const verifiedCosts=computed(()=>{
 const v=verification.value;
 if(!v?.ok||v.differences.length)return null;
 const a=v.allocation?.snapshot;
 if(!a?.fees||!Number.isSafeInteger(a.manualFees))return null;
 return {manualFees:a.manualFees,total:a.stats.paid+a.stats.loss+a.stats.empty+a.manualFees};
});
function creditLabel(g,e){
 const custom=overrides.value[e.id];
 const value=custom==null||custom===''?groupValues.value[g.key]:custom;
 if(!Number.isSafeInteger(value))return 'Isi saldo';
 return (!topupConfirmed.value&&value===suggestedCredit(g)?'Perkiraan saldo ':'Saldo ')+currency(value);
}
// Only derive principal when both cost components were explicitly recorded.
const exactSplits=computed(()=>frozenAlloc.value?[]:periodAds.value.flatMap(e=>{
 const paid=Number(e.jumlah??e.amount??e.nominal);
 if(isSpend(e)||e.adPrincipal!=null||![paid,e.adAdmin,e.adTax].every(x=>Number.isSafeInteger(x)&&x>=0))return [];
 const principal=paid-e.adAdmin-e.adTax;
 return principal>=0?[{id:e.id,principal}]:[];
}));
const legacyGroups=computed(()=>{
 const groups=new Map(),exact=new Set(exactSplits.value.map(x=>x.id));
 const period=records.value.find(r=>reportIsActive(r)&&r.allocationV2&&r.periodStart===periodStart.value&&r.periodEnd===periodEnd.value);
 for(const e of periodAds.value){
  if(isSpend(e)||e.adPrincipal!=null||period||exact.has(e.id))continue;
  const total=Number(e.jumlah??e.amount??e.nominal);
  const admin=e.adAdmin??Number(String(e.catatan||'').match(/Biaya Admin:\s*Rp\s*([\d.]+)/i)?.[1]?.replace(/\./g,'')||0);
  const category=e.kategori||e.tipe;
  const key=JSON.stringify([category,total,admin,e.channelId||'',String(e.catatan||'').match(/Transfer ke (.*?) - /i)?.[1]||'']);
  if(!groups.has(key))groups.set(key,{key,total,admin,category,entries:[]});
  groups.get(key).entries.push(e);
 }
 return [...groups.values()];
});
const topupConfirmed=ref(false),topupNotice=ref('');
function suggestedCredit(g){
 const channel=String(g.category).toLowerCase().replace(/\s+/g,' ').trim();
 if(channel==='iklan shopee' && g.admin===1000){
  if(g.total===224000)return 200000;
  if(g.total===113000)return 100000;
 }
 if(channel==='iklan tiktok' && g.total===223500 && g.admin===1500)return 200000;
 return '';
}
function creditKey(g,e){
 return JSON.stringify([g.key,e.id,reportDate(e.tanggal),e.catatan||'']);
}
function storageKey(){return 'fashion-os:topups:v1:'+props.userId;}
function topupRows(){
 return legacyGroups.value.flatMap(g=>g.entries.map(e=>{
  const custom=overrides.value[e.id];
  const principal=custom===''||custom==null?groupValues.value[g.key]:custom;
  const valid=Number.isSafeInteger(principal)&&principal>=0&&Number.isSafeInteger(g.total)&&g.total>=g.admin+principal;
  return {id:e.id,principal,valid,total:g.total,admin:g.admin,key:creditKey(g,e)};
 }));
}
const topupSummary=computed(()=>{
 const rows=topupRows();
 return {count:rows.length,valid:rows.every(r=>r.valid),paid:rows.reduce((a,r)=>a+r.total,0),credit:rows.reduce((a,r)=>a+(r.valid?r.principal:0),0),admin:rows.reduce((a,r)=>a+r.admin,0)};
});
function restoreCredits(){
 let saved={};
 try{saved=JSON.parse(localStorage.getItem(storageKey()))||{};}catch{saved={};}
 const values={},changes={};
 let complete=true;
 for(const g of legacyGroups.value){
  const amounts=g.entries.map(e=>saved[creditKey(g,e)]);
  if(!amounts.every(Number.isSafeInteger))complete=false;
  values[g.key]=amounts.every(n=>Number.isSafeInteger(n)&&n===amounts[0])?amounts[0]:suggestedCredit(g);
  g.entries.forEach((e,i)=>{if(Number.isSafeInteger(amounts[i])&&amounts[i]!==values[g.key])changes[e.id]=amounts[i];});
 }
 groupValues.value=values;overrides.value=changes;
 topupConfirmed.value=complete&&topupSummary.value.valid;
 topupNotice.value=complete?'Terkonfirmasi di browser ini.':'';
}
function editCredit(){
 topupConfirmed.value=false;topupNotice.value='';
}
function confirmCredits(){
 if(!props.userId||!topupSummary.value.valid)return;
 topupConfirmed.value=true;
 if(creditPanel.value)creditPanel.value.open=false;
 try{
  const saved=JSON.parse(localStorage.getItem(storageKey()))||{};
  for(const row of topupRows())saved[row.key]=row.principal;
  localStorage.setItem(storageKey(),JSON.stringify(saved));
  topupNotice.value='Terkonfirmasi dan tersimpan di browser ini.';
 }catch{topupNotice.value='Terkonfirmasi untuk sesi ini. Browser tidak dapat menyimpan pilihan.';}
}
const allocationInput=()=>({creditSources:creditSources.value,weekly:!!weekView.value,actual:adTotal.value,cash:audit.value.cash===''?requiredCash.value:audit.value.cash,reserve:frozenAlloc.value?.reserve??(audit.value.reserve||0),openingLoss:priorAlloc.value?.openingLoss??(audit.value.openingLoss||0),splits:exactSplits.value.concat(topupRows().map(({id,principal})=>({id,principal})))});
const summaryRows=computed(()=>{
 const v=verification.value,a=v?.allocation?.snapshot;
 if(!a||!v.ok||v.differences.length)return [];
 const s=a.stats;
 const ads=s.paid+s.loss+s.empty;
 return [[useDaily.value?'Total biaya iklan termasuk PPN, admin dan biaya lain':'Iklan dan biaya periode lama',ads+(a.manualFees||0)],['Biaya operasional lain',a.operatingCosts-ads-(a.manualFees||0)],['Laba bersih periode ini',a.periodProfit],['Saldo sebelumnya dan koreksi',a.correction],['Cadangan',a.reserve],['Laba yang dibagi',v.allocation.basis],...v.beneficiaries.map(b=>[b.name+' · '+b.percent+'%',b.due])];
});
watch([audit,groupValues,overrides],clearVerification,{deep:true});
watch([periodStart,periodEnd,()=>props.userId],()=>{audit.value={cash:'',reserve:0,openingLoss:0};requiredCash.value=0;});
watch(()=>JSON.stringify([props.userId,periodStart.value,periodEnd.value,legacyGroups.value.flatMap(g=>g.entries.map(e=>creditKey(g,e)))]),restoreCredits,{immediate:true});
const alloc=computed(()=>verification.value?.allocation?.snapshot);
const bucketNames={previousCharged:'Periode lalu',pending:'Menunggu',paid:'Dibebankan',loss:'Retur, batal atau hilang'};
const allocationLines=computed(()=>{
 const a=alloc.value;if(!a)return [];
 const s=a.stats;
 return [['Iklan tertunda awal',s.opening],['Pemakaian aktual',s.spent],['Iklan dibebankan',s.paid],['Retur, batal atau hilang',s.loss],['Tanpa penjualan',s.empty],['Iklan tertunda akhir',s.pending],['Selisih alokasi',s.difference],...(!useDaily.value&&a.fees?[['Pajak dan admin tertunda awal',a.fees.opening],['Pajak dan admin top-up baru',a.fees.added],['Pajak dan admin dibebankan',a.fees.charged],['Pajak dan admin tertunda akhir',a.fees.pending+a.fees.unused],['Biaya iklan langsung di luar top-up',a.directFees]]:[]),['Operasional setelah alokasi',a.operatingCosts],['Hasil periode ini',a.periodProfit],['Saldo lalu dan koreksi',a.correction],['Hasil kumulatif tersisa',a.balance],['Cadangan ditahan',a.reserve]];
});
const profitPaymentForm = ref({ amount: '', date: today, method: 'transfer' });
const ownerProfitPaymentForm = ref({ amount: '', date: today, method: 'transfer' });
const returnForm = ref({ partnerId: '', amount: '', date: today, method: 'transfer', note: '' });
const guardedAction = ref(null);
const editingPartner = ref(null);
const partnerEditForm = ref({ name: '', amount: '', profitShare: '', date: today });

const selectedPartner = computed(() => partners.value.find(item => item.id === reportPartnerId.value) || null);
const returnPartner = computed(() => partners.value.find(item => item.id === returnForm.value.partnerId) || null);
const reviewNotice=ref('');
const conflicts=row=>reportDistributionOverlap([row],periodStart.value,periodEnd.value);
const periodPayments=computed(()=>records.value.filter(r=>reportIsActive(r)&&(['profit_share','owner_profit_share'].includes(r.recordType)||(!r.recordType&&(r.investorShare||r.totalPayment)))&&(!r.periodStart||!r.periodEnd||(r.periodStart<=periodEnd.value&&r.periodEnd>=periodStart.value))));
const periodAds=computed(()=>profitLedger.value.filter(e=>reportIsActive(e)&&reportIsAdsExpense(e)&&['pengeluaran','biaya'].includes(e.jenis)&&!e.excludeFromProfitCalculation&&!e.isCapitalPartnershipTransfer&&!e.isProfitDistribution&&reportExpenseType(e,props.categoryType)!=='produksi'&&reportDate(e.tanggal)>=periodStart.value&&reportDate(e.tanggal)<=periodEnd.value).sort((a,b)=>reportDate(a.tanggal).localeCompare(reportDate(b.tanggal))));
async function reloadPeriod(){
    reviewNotice.value='';clearVerification();markSharedDirty('sales','finance','investment','ads');await loadData();
    reviewNotice.value=loadError.value||'Data periode telah dimuat ulang.';
}
const testPayments=ref([]);
const removal=ref(null);
function removeEntry(row,kind){
 if(saving.value)return;
 const value=Number(row.amountPaid??row.investorShare??row.amount??row.totalPayment);
 const date=reportDate(row.paymentDate||row.requestDate);
 removal.value={typeLabel:recordTitle(row),name:row.investorName||partnerName(row.investorId),dateLabel:date?new Intl.DateTimeFormat('id-ID',{day:'numeric',month:'long',year:'numeric',timeZone:'Asia/Jakarta'}).format(new Date(date+'T00:00:00+07:00')):'Tanggal tidak tersedia',uid:props.userId,title:kind==='history'?'Hapus dari riwayat':'Hapus pembayaran uji',
 label:[row.beneficiaryName||row.investorName||partnerName(row.investorId),row.period||displayDate(row.paymentDate),currency(value)].join(' · '),
 payload:{paymentId:row.id,kind,investorId:String(row.investorId||''),amount:value,date:reportDate(row.paymentDate||row.requestDate)}};
 requestRemoval(true);
}
async function requestRemoval(preview){
 const dialog=removal.value;
 if(!dialog||dialog.uid!==props.userId||saving.value)return;
 saving.value=true;clearVerification();dialog.ready=false;dialog.detail=preview?'Memeriksa catatan di server…':'Menghapus dan memeriksa ulang…';
 try{
  const result=await profitRequest(dialog.uid,'profit_remove_entry',{...dialog.payload,preview,confirmed:!preview});
  if(dialog.uid!==props.userId)return;
  if(preview&&!result.removed){
   if(!result.detail)throw Error('Server belum siap. Muat ulang halaman.');
   dialog.detail=result.detail;dialog.payload.financeId=result.financeId;dialog.payload.reviewKey=result.reviewKey;dialog.ready=true;return;
  }
  if(result.removed!==dialog.payload.paymentId)throw Error('Server belum mengonfirmasi penghapusan.');
  dialog.confirmed=true;
  markSharedDirty('investment');
  await loadData();
  if(dialog.uid!==props.userId)return;
  if(loadError.value||[...historyRecords.value,...testPayments.value].some(r=>r.id===result.removed))throw Error(loadError.value||'Daftar belum diperbarui. Klik Muat ulang data.');
  dialog.title='Catatan sudah dihapus';dialog.detail='Baris dihapus dari riwayat. Keuangan dan perhitungan modal tidak berubah.';
  reviewNotice.value=dialog.detail;
 }catch(e){
  if(dialog.confirmed){
   dialog.title='Penghapusan terkonfirmasi';
   dialog.detail='Server sudah menghapus catatan. Daftar belum berhasil diperbarui.';
   dialog.error='Muat ulang halaman untuk melihat hasilnya. Tidak perlu menghapus lagi.';
   return;
  }
  dialog.detail='';dialog.error=e.message||'Gagal memeriksa catatan. Silakan coba lagi.';}finally{saving.value=false;}
}
async function changeTest(row,archive){
    if(saving.value||loading.value||verifying.value||!props.subscriptionActive)return;
    const value=Number(row.amountPaid??row.investorShare??row.totalPayment),uid=props.userId;
    const action=archive?'Keluarkan pembayaran uji dari perhitungan':'Pulihkan pembayaran ke perhitungan';
    const note=row.financeRecordId?'Transaksi Keuangan yang terhubung ikut '+(archive?'dinonaktifkan.':'dipulihkan.'):'Tidak ada tautan langsung. Periksa catatan Keuangan lama secara terpisah.';
    if(!window.confirm(action+'?\n'+(row.beneficiaryName||row.investorName||partnerName(row.investorId))+' · '+(row.period||[row.periodStart,row.periodEnd].join(' – '))+' · '+currency(value)+'\n'+note+'\nModal dan penjualan tetap.'))return;
    saving.value=true;clearVerification();reviewNotice.value='';
    try{
        await profitRequest(uid,'profit_test_payment',{paymentId:row.id,archive,confirmed:true,financeId:row.financeRecordId||'',investorId:String(row.investorId||''),start:row.periodStart||'',end:row.periodEnd||'',amount:value});
        if(uid!==props.userId)return;
        markSharedDirty('investment','finance');await loadData();
        if(uid!==props.userId)return;
        reviewNotice.value=loadError.value||((archive?'Pembayaran uji dikecualikan. ':'Pembayaran dipulihkan. ')+note);
    }catch(e){reviewNotice.value=e.message;}finally{saving.value=false;}
}

const historyRecords = computed(() => records.value.filter(row=>!row.historyHidden).filter(item => ['capital_contribution', 'profit_share', 'owner_profit_share', 'principal_return'].includes(item.recordType) || (!item.recordType && item.investorId)).sort((a, b) => dateKey(toDate(b.paymentDate || b.requestDate)).localeCompare(dateKey(toDate(a.paymentDate || a.requestDate)))));
const profitSummary = computed(() => {
    const selectedId = reportPartnerId.value;
    const start = periodStart.value;
    const end = periodEnd.value;
    const calculation = weekView.value?.book || reportFinancePeriod(transactions.value, financeRecords.value, start, end, props.categoryType);
    const {payoutAmount:payout,soldHpp:hpp,operatingCosts:expenses,advertisingCosts,netProfit:profit,missingSummary,settledOrders}=calculation;
    const overlapping = reportDistributionOverlap(records.value,start,end);
    const validPeriod = !!start && !!end && start<=end && end<=today;
    const shareDue = verification.value?.beneficiaries.find(x=>x.id===selectedId)?.due??0;
    const label = periodLabel(start, end);
    const paid = records.value.filter(item => item.investorId === selectedId && isProfitShareRecordForPeriod(item, start, end, label)).reduce((sum, item) => sum + amount(item.amountPaid ?? item.investorShare), 0);
    const partnerSharePercentTotal = partners.value.reduce((sum, item) => sum + amount(item.profitShare), 0);
    const ownerSharePercent = Math.max(0, 100 - partnerSharePercentTotal);
    const ownerShareDue = verification.value?.beneficiaries.find(x=>x.id==="owner")?.due??0;
    const ownerPaid = records.value.filter(item => item.recordType === 'owner_profit_share' && isProfitShareRecordForPeriod(item, start, end, label)).reduce((sum, item) => sum + amount(item.amountPaid), 0);
    const ownerRemaining = Math.max(0, ownerShareDue - ownerPaid);
    const ready = validPeriod && !loading.value && !loadError.value && !missingSummary && !overlapping && partnerSharePercentTotal<=100 && settledOrders>0 && profit!==null && verificationReady.value;
    return { payout, hpp, expenses, advertisingCosts, profit, missingSummary, overlapping, validPeriod, settledOrders, ready, shareDue, paid, remaining: Math.max(0, shareDue - paid), partnerSharePercentTotal, ownerSharePercent, ownerShareDue, ownerPaid, ownerRemaining, label };
});

watch(() => props.userId, ()=>{loadedPeriod.value=false;removal.value=null;testPayments.value=[];reviewNotice.value="";loadData();}, { immediate: true });
onMounted(() => document.addEventListener('click', resetGuardedAction, true));
onBeforeUnmount(() => {
    document.removeEventListener('click', resetGuardedAction, true);
    guardedAction.value = null;
});

function dateKey(date) {
    if (!date) return '';
    const d = date instanceof Date ? date : new Date(date);
    if (Number.isNaN(d.getTime())) return '';
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}
function toDate(value) {
    if (!value) return null;
    if (value?.toDate) return value.toDate();
    if (value?.seconds!==undefined || value?._seconds!==undefined) return new Date(Number(value.seconds??value._seconds)*1000);
    if (value instanceof Date) return value;
    if (typeof value === 'number') return new Date(value);
    const d = new Date(value);
    return Number.isNaN(d.getTime()) ? null : d;
}
function amount(value) {
    const number = Number(value);
    return Number.isFinite(number) ? number : 0;
}
function isProfitShareRecordForPeriod(item, start, end, label) {
    if (item.recordType === 'profit_share' || item.recordType === 'owner_profit_share') {
        return item.periodStart === start && item.periodEnd === end;
    }
    return !item.recordType && item.period === label;
}
function periodLabel(start, end) {
    if (!start || !end) return '';
    const a = new Date(start + 'T12:00:00');
    const b = new Date(end + 'T12:00:00');
    const month = a.toLocaleString('id-ID', { month: 'long' });
    return a.getMonth() === b.getMonth() && a.getFullYear() === b.getFullYear() ? month + ' ' + a.getFullYear() : start + ' s/d ' + end;
}
function currency(value) {
    return new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 }).format(amount(value));
}
function displayDate(value) {
    const d = toDate(value);
    return d ? d.toLocaleDateString('id-ID') : '—';
}
function partnerName(id) {
    return partners.value.find(item => item.id === id)?.name || 'Pemodal';
}
function totalAddedCapital(id) {
    return records.value.filter(item => item.recordType === 'capital_contribution' && item.investorId === id && item.paymentMethod !== 'modal_awal' && item.note !== 'Modal awal kerja sama').reduce((sum, item) => sum + amount(item.amount), 0);
}
function totalReturnedCapital(id) {
    return records.value.filter(item => item.recordType === 'principal_return' && item.investorId === id).reduce((sum, item) => sum + amount(item.amountPaid ?? item.amount), 0);
}
function outstandingCapital(partner) {
    return Math.max(0, amount(partner.amount) + totalAddedCapital(partner.id) - totalReturnedCapital(partner.id));
}
function totalProfitPaid(id) {
    return records.value.filter(item => item.investorId === id && item.recordType === 'profit_share').reduce((sum, item) => sum + amount(item.amountPaid), 0) +
        records.value.filter(item => item.investorId === id && !item.recordType).reduce((sum, item) => sum + amount(item.investorShare), 0);
}
function localDate(value) {
    return new Date(String(value || today) + 'T12:00:00');
}
function appendRecord(record) {
    records.value = [record, ...records.value.filter(item => item.id !== record.id)];
}
function appendFinance(record) {
    financeRecords.value = [record, ...financeRecords.value.filter(item => item.id !== record.id)];
    emit('completed', { keuanganRecord: record });
}
async function loadData() {
    if (!props.userId) return;
    loading.value = true;
    loadError.value = '';
    try {
        const uid=props.userId;
        const [investment,finance,sales,ads]=await Promise.all([loadPartnershipV3(uid,true),loadFinanceV4(uid),loadSalesV4(uid),loadAdsV4(uid)]);
        if(uid!==props.userId)return;
        partners.value=investment.partners.slice().sort((a,b)=>String(a.name||'').localeCompare(String(b.name||''),'id'));
        testPayments.value=investment.records.filter(r=>!r.deleted&&!r.historyHidden&&r.partnershipTest===true);
        records.value=investment.records.filter(reportIsActive);
        if(!loadedPeriod.value){selectDue();loadedPeriod.value=true;}
        financeRecords.value=finance;
        dailyAds.value=['shopee','tiktok'].flatMap(platform=>ads[platform+'_ads_daily'].map(row=>({...row,platform})));
        transactions.value=sales;

        if (!reportPartnerId.value && partners.value.length) reportPartnerId.value = partners.value[0].id;
        if (!capitalForm.value.partnerId && partners.value.length) capitalForm.value.partnerId = partners.value[0].id;
        if (!returnForm.value.partnerId && partners.value.length) returnForm.value.partnerId = partners.value[0].id;
    } catch (error) {
        console.error('Gagal memuat kerja sama modal:', error);
        loadError.value = error?.message || 'Catatan kerja sama gagal dimuat.';
    } finally {
        loading.value = false;
    }
}
async function createPartner() {
    const name = partnerForm.value.name.trim();
    const initialAmount = amount(partnerForm.value.amount);
    const profitShare = amount(partnerForm.value.profitShare);
    if (!props.userId || !name || initialAmount <= 0 || profitShare < 0 || profitShare > 100) return;
    saving.value = true; successMessage.value = ''; loadError.value = '';
    try {
        const partnerRef = doc(collection(db, 'investors'));
        const capitalRef = doc(collection(db, 'investor_payments'));
        const financeRef = doc(collection(db, 'keuangan'));
        const date = localDate(partnerForm.value.date);
        const partner = { userId: props.userId, name, amount: initialAmount, profitShare, startDate: date, status: 'aktif', arrangementType: 'kerja_sama_modal_bagi_hasil' };
        const record = { userId: props.userId, investorId: partnerRef.id, investorName: name, recordType: 'capital_contribution', amount: initialAmount, amountPaid: initialAmount, paymentDate: date, paymentMethod: 'modal_awal', note: 'Modal awal kerja sama', totalPayment: 0 };
        const finance = { userId: props.userId, jenis: 'pemasukan', kategori: 'Modal Kerja Sama', jumlah: initialAmount, amount: initialAmount, tanggal: date, catatan: 'Modal awal dari ' + name, sumber: 'kerja_sama_modal', investorId: partnerRef.id, isCapitalPartnershipTransfer: true, excludeFromProfitCalculation: true };
        const batch = writeBatch(db);
        batch.set(partnerRef, partner); batch.set(capitalRef, record); batch.set(financeRef, finance);
        await batch.commit(); markSharedDirty('investment','finance');
        partners.value = [...partners.value, { id: partnerRef.id, ...partner }];
        appendRecord({ id: capitalRef.id, ...record });
        appendFinance({ id: financeRef.id, ...finance });
        partnerForm.value = { name: '', amount: '', profitShare: '', date: today };
        successMessage.value = 'Pemodal dan modal awal berhasil dicatat.';
    } catch (error) {
        console.error('Gagal mencatat pemodal:', error);
        loadError.value = error?.message || 'Pemodal gagal disimpan.';
    } finally { saving.value = false; }
}
function isGuarded(partner, action) {
    return guardedAction.value?.partnerId === partner.id && guardedAction.value?.action === action;
}
function resetGuardedAction(event) {
    if (event?.target?.closest?.('[data-guard-action]')) return;
    guardedAction.value = null;
}
function guardPartnerAction(partner, action) {
    if (!props.subscriptionActive) return;
    if (isGuarded(partner, action)) {
        guardedAction.value = null;
        if (action === 'edit') {
            editingPartner.value = partner;
            partnerEditForm.value = {
                name: partner.name || '',
                amount: amount(partner.amount),
                profitShare: amount(partner.profitShare),
                date: dateKey(toDate(partner.startDate)) || today
            };
        } else {
            removePartner(partner);
        }
        return;
    }
    guardedAction.value = { partnerId: partner.id, action };
}
async function savePartnerEdits() {
    const partner = editingPartner.value;
    const name = partnerEditForm.value.name.trim();
    const initialAmount = amount(partnerEditForm.value.amount);
    const profitShare = amount(partnerEditForm.value.profitShare);
    const date = localDate(partnerEditForm.value.date);
    if (!partner || !name || initialAmount <= 0 || profitShare < 0 || profitShare > 100 || !partnerEditForm.value.date) return;
    saving.value = true; loadError.value = ''; successMessage.value = '';
    try {
        const batch = writeBatch(db);
        batch.update(doc(db, 'investors', partner.id), {
            initialCapitalRemoved:false, name, amount: initialAmount, profitShare, startDate: date,
            arrangementType: 'kerja_sama_modal_bagi_hasil'
        });
        const initialRecord = records.value.find(item =>
            item.investorId === partner.id &&
            item.recordType === 'capital_contribution' &&
            (item.paymentMethod === 'modal_awal' || item.note === 'Modal awal kerja sama')
        );
        const initialFinance = financeRecords.value.find(item =>
            item.investorId === partner.id &&
            item.isCapitalPartnershipTransfer === true &&
            String(item.kategori || '').toLowerCase().includes('modal kerja sama') &&
            reportIsActive(item) && String(item.catatan || '').startsWith('Modal awal dari ')
        );
        if (initialRecord) {
            batch.update(doc(db, 'investor_payments', initialRecord.id), {
                investorName: name, amount: initialAmount, amountPaid: initialAmount, paymentDate: date
            });
        }
        if (initialFinance) {
            batch.update(doc(db, 'keuangan', initialFinance.id), {
                jumlah: initialAmount, amount: initialAmount, tanggal: date, catatan: 'Modal awal dari ' + name
            });
        }
if(partner.initialCapitalRemoved&&!initialRecord&&!initialFinance){
 batch.set(doc(collection(db,'investor_payments')),{userId:props.userId,investorId:partner.id,investorName:name,recordType:'capital_contribution',amount:initialAmount,amountPaid:initialAmount,paymentDate:date,paymentMethod:'modal_awal',note:'Modal awal kerja sama',totalPayment:0});
 batch.set(doc(collection(db,'keuangan')),{userId:props.userId,jenis:'pemasukan',kategori:'Modal Kerja Sama',jumlah:initialAmount,amount:initialAmount,tanggal:date,catatan:'Modal awal dari '+name,sumber:'kerja_sama_modal',investorId:partner.id,isCapitalPartnershipTransfer:true,excludeFromProfitCalculation:true});
}
        await batch.commit(); markSharedDirty('investment','finance');
        partners.value = partners.value.map(item => item.id === partner.id
            ? { ...item, name, amount: initialAmount, profitShare, startDate: date }
            : item);
        if (initialRecord) {
            records.value = records.value.map(item => item.id === initialRecord.id
                ? { ...item, investorName: name, amount: initialAmount, amountPaid: initialAmount, paymentDate: date }
                : item);
        }
        if (initialFinance) {
            financeRecords.value = financeRecords.value.map(item => item.id === initialFinance.id
                ? { ...item, jumlah: initialAmount, amount: initialAmount, tanggal: date, catatan: 'Modal awal dari ' + name }
                : item);
        }
if(partner.initialCapitalRemoved)await loadData();
        editingPartner.value = null;
        successMessage.value = 'Data pemodal berhasil diperbarui.';
    } catch (error) {
        loadError.value = error?.message || 'Data pemodal gagal diperbarui.';
    } finally {
        saving.value = false;
    }
}
async function removePartner(partner) {
    if (!partner?.id || !props.userId) return;
    saving.value = true; loadError.value = ''; successMessage.value = '';
    try {
        await deleteDoc(doc(db, 'investors', partner.id)); markSharedDirty('investment');
        partners.value = partners.value.filter(item => item.id !== partner.id);
        if (reportPartnerId.value === partner.id) reportPartnerId.value = partners.value[0]?.id || '';
        if (capitalForm.value.partnerId === partner.id) capitalForm.value.partnerId = partners.value[0]?.id || '';
        if (returnForm.value.partnerId === partner.id) {
            returnForm.value.partnerId = partners.value[0]?.id || '';
            returnForm.value.amount = '';
        }
        successMessage.value = 'Profil pemodal dihapus. Catatan keuangan terkait tetap disimpan untuk menjaga riwayat transaksi.';
    } catch (error) {
        loadError.value = error?.message || 'Profil pemodal gagal dihapus.';
    } finally {
        saving.value = false;
    }
}
async function addCapital() {
    const partner = partners.value.find(item => item.id === capitalForm.value.partnerId);
    const value = amount(capitalForm.value.amount);
    if (!partner || value <= 0 || !props.userId) return;
    saving.value = true; successMessage.value = ''; loadError.value = '';
    try {
        const recordRef = doc(collection(db, 'investor_payments'));
        const financeRef = doc(collection(db, 'keuangan'));
        const date = localDate(capitalForm.value.date);
        const note = capitalForm.value.note.trim() || 'Tambahan modal kerja sama';
        const record = { userId: props.userId, investorId: partner.id, investorName: partner.name, recordType: 'capital_contribution', amount: value, amountPaid: value, paymentDate: date, paymentMethod: 'setoran_modal', note, totalPayment: 0 };
        const finance = { userId: props.userId, jenis: 'pemasukan', kategori: 'Modal Kerja Sama', jumlah: value, amount: value, tanggal: date, catatan: note + ' · ' + partner.name, sumber: 'kerja_sama_modal', investorId: partner.id, isCapitalPartnershipTransfer: true, excludeFromProfitCalculation: true };
        const batch = writeBatch(db); batch.set(recordRef, record); batch.set(financeRef, finance); await batch.commit(); markSharedDirty('investment','finance');
        appendRecord({ id: recordRef.id, ...record }); appendFinance({ id: financeRef.id, ...finance });
        capitalForm.value = { ...capitalForm.value, amount: '', note: '' }; successMessage.value = 'Tambahan modal berhasil dicatat.';
    } catch (error) { loadError.value = error?.message || 'Tambahan modal gagal disimpan.'; }
    finally { saving.value = false; }
}
async function validatePeriod(){
    if(needsCredits.value){
        clearVerification();
        if(creditPanel.value){
            creditPanel.value.open=true;
            creditPanel.value.scrollIntoView({block:'center',behavior:'smooth'});
        }
        return;
    }
    const uid=props.userId,start=periodStart.value,end=periodEnd.value,g=++verificationGeneration;
    verification.value=null;attested.value=false;verificationError.value='';verifying.value=true;
    try{
        if(adTotal.value===null)throw Error('Data iklan belum terbaca. Muat ulang data.');
        requiredCash.value=0;
        const check=()=>profitRequest(uid,'profit_validate',{start,end,allocation:allocationInput()});
        let result=await check();
        if(g!==verificationGeneration||uid!==props.userId)return;
        // Use the exact unpaid balance as a threshold. The user must attest to available cash before recording payment.
        if(result.allocation){
          requiredCash.value=Math.max(0,result.allocation.basis-result.beneficiaries.reduce((n,b)=>n+b.paid,0));
          if(audit.value.cash===''&&requiredCash.value>0){
            const previous=requiredCash.value;
            result=await check();
            if(g!==verificationGeneration||uid!==props.userId)return;
            if(!result.allocation||Math.max(0,result.allocation.basis-result.beneficiaries.reduce((n,b)=>n+b.paid,0))!==previous)throw Error('Data pembayaran berubah. Hitung ulang.');
          }
        }
        if(g!==verificationGeneration||uid!==props.userId)return;
        const local=weekView.value?.book||reportFinancePeriod(transactions.value,financeRecords.value,start,end,props.categoryType);
        const differences=compareProfit(local,result.book||result.calculation);
        const localShares=profitSummary.value;
        const investor=result.beneficiaries.find(x=>x.id===reportPartnerId.value),owner=result.beneficiaries.find(x=>x.id==='owner');
        if(investor&&(investor.paid!==localShares.paid))differences.push({key:'investor',label:'Pembayaran pemodal',local:localShares.paid,server:investor.paid});
        if(owner&&(owner.paid!==localShares.ownerPaid))differences.push({key:'owner',label:'Pembayaran pengelola',local:localShares.ownerPaid,server:owner.paid});
        verification.value={...result,differences};
        profitPaymentForm.value.amount=investor?.remaining||'';
        ownerProfitPaymentForm.value.amount=owner?.remaining||'';
    }catch(e){if(g===verificationGeneration)verificationError.value=e.message;}
    finally{if(g===verificationGeneration)verifying.value=false;}
}
async function refreshForValidation(){
    markSharedDirty('sales','finance','investment','ads');clearVerification();await loadData();await validatePeriod();
}
async function recordVerifiedPayment(owner){
    const partner=selectedPartner.value,form=owner?ownerProfitPaymentForm:profitPaymentForm;
    const limit=owner?profitSummary.value.ownerRemaining:profitSummary.value.remaining;
    const value=amount(form.value.amount||limit),v=verification.value;
    if(saving.value||!props.subscriptionActive||!profitSummary.value.ready||(!owner&&!partner)||!Number.isSafeInteger(value)||value<=0||value>limit||!v)return;
    if(!window.confirm('Periode bagi hasil '+shortDay(v.start)+' – '+shortDay(v.end)+' · '+(owner?'Pengelola':partner.name)+'\nCatat pembayaran yang benar-benar sudah dilakukan sebesar '+currency(value)+'? Server akan memeriksa kembali data sebelum menyimpan.'))return;
    saving.value=true;loadError.value='';successMessage.value='';
    try{
        const result=await profitRequest(props.userId,'profit_record',{start:v.start,end:v.end,allocation:allocationInput(),digest:v.digest,attested:true,beneficiary:owner?'owner':partner.id,amount:value,paymentDate:form.value.date,method:form.value.method});
        markSharedDirty('investment','finance');
        appendRecord({...result.payment,paymentDate:toDate(result.payment.paymentDate)});
        appendFinance({...result.finance,tanggal:toDate(result.finance.tanggal)});
        form.value={amount:'',date:today,method:'transfer'};
        successMessage.value=result.already?'Pembayaran sudah tercatat; tidak dibuat duplikat.':'Pembayaran terverifikasi berhasil dicatat.';
    }catch(e){loadError.value=e.message||'Pencatatan gagal. Periksa riwayat sebelum mencoba lagi.';}
    finally{clearVerification();saving.value=false;}
}
async function recordProfitPayment(){await recordVerifiedPayment(false);}
async function recordOwnerProfitPayment(){await recordVerifiedPayment(true);}
async function recordPrincipalReturn() {
    const partner = returnPartner.value;
    const value = amount(returnForm.value.amount);
    if (!partner || value <= 0 || value > outstandingCapital(partner) || !props.userId) return;
    saving.value = true; loadError.value = ''; successMessage.value = '';
    try {
        const paymentRef = doc(collection(db, 'investor_payments'));
        const financeRef = doc(collection(db, 'keuangan'));
        const date = localDate(returnForm.value.date);
        const note = returnForm.value.note.trim() || 'Pengembalian pokok modal';
        const payment = { userId: props.userId, investorId: partner.id, investorName: partner.name, recordType: 'principal_return', amount: value, amountPaid: value, totalPayment: value, paymentDate: date, paymentMethod: returnForm.value.method, note };
        const finance = { userId: props.userId, jenis: 'pengeluaran', kategori: 'Pengembalian Modal Kerja Sama', jumlah: value, amount: value, tanggal: date, catatan: note + ' · ' + partner.name, sumber: 'pengembalian_modal_kerja_sama', investorId: partner.id, isCapitalPartnershipTransfer: true, excludeFromProfitCalculation: true };
        const batch = writeBatch(db); batch.set(paymentRef, payment); batch.set(financeRef, finance); await batch.commit(); markSharedDirty('investment','finance');
        appendRecord({ id: paymentRef.id, ...payment }); appendFinance({ id: financeRef.id, ...finance });
        returnForm.value = { ...returnForm.value, amount: '', note: '' };
        successMessage.value = 'Pengembalian modal tercatat terpisah dari laba.';
    } catch (error) { loadError.value = error?.message || 'Pengembalian modal gagal dicatat.'; }
    finally { saving.value = false; }
}
function recordTitle(entry) {
    if (entry.recordType === 'capital_contribution') return entry.note === 'Modal awal kerja sama' ? 'Modal awal masuk' : 'Tambahan modal masuk';
    if (entry.recordType === 'profit_share') return 'Pembayaran bagi hasil';
    if (entry.recordType === 'owner_profit_share') return 'Pembayaran bagian pengelola';
    if (entry.recordType === 'principal_return') return 'Pengembalian modal';
    if (entry.investorShare || entry.totalPayment) return 'Pembayaran bagi hasil';
    return 'Catatan';
}
</script>
