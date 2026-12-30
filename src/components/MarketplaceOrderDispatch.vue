<template>
    <div class="space-y-5">
        <header class="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
            <p class="text-xs font-bold uppercase tracking-wide" :class="brandText">Pesanan marketplace</p>
            <h1 class="mt-2 text-2xl font-bold text-slate-900">Impor Pesanan Terkirim {{ platformName }}</h1>
            <p class="mt-2 max-w-3xl text-sm leading-6 text-slate-600">Tempel pesanan dari Google Sheets, tandai pesanan yang belum berangkat, lalu konfirmasi sisanya. Stok Inventaris baru berkurang setelah Anda mengonfirmasi pengiriman.</p>
            <ol class="mt-4 grid gap-2 text-sm sm:grid-cols-3"><li class="rounded-lg bg-slate-50 p-3"><b>1. Tempel tabel</b><p class="mt-1 text-xs text-slate-500">Pesanan baru otomatis Siap kirim; stok tetap.</p></li><li class="rounded-lg bg-slate-50 p-3"><b>2. Tunda yang belum dikirim</b><p class="mt-1 text-xs text-slate-500">Ubah pilihan Siap kirim menjadi Ditunda, atau cari dari tiga karakter terakhir ID.</p></li><li class="rounded-lg bg-slate-50 p-3"><b>3. Konfirmasi pengiriman</b><p class="mt-1 text-xs text-slate-500">Pesanan Siap kirim diproses; yang Ditunda hanya ada di halaman ini.</p></li></ol>
        </header>
        <section class="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <div class="grid items-start gap-4 md:grid-cols-2">
                <label class="text-sm font-semibold text-slate-700">Toko {{ platformName }}
                    <select v-model="channelId" :disabled="Boolean(rawOrders.length) || busy || loadingFile || checking" class="mt-1 block w-full rounded-lg border border-slate-300 bg-white p-2.5 disabled:bg-slate-50"><option value="" disabled>Pilih toko {{ platformName }}</option><option v-for="channel in channels" :key="channel.id" :value="String(channel.id)">{{ channel.name }}</option></select>
                    <span v-if="!channels.length" class="mt-1 block text-xs text-amber-700">Tambahkan marketplace {{ platformName }} di Pengaturan terlebih dahulu.</span>
                </label>
                <label class="text-sm font-semibold text-slate-700">Tanggal pesanan dikirim
                    <input type="date" v-model="importDate" @change="resetQueue" :max="today()" :disabled="busy || loadingFile || checking" class="mt-1 block w-full rounded-lg border border-slate-300 bg-white p-2.5">
                    <span class="mt-1 block text-xs font-normal text-slate-500">{{platform==='shopee'?'Tanggal ini berlaku untuk semua baris di Riwayat Transaksi. Jika kosong, periksa tanggal per baris yang diperkirakan dari nomor Shopee.':'Tanggal yang dipilih berlaku untuk semua baris. Wajib untuk tabel lima kolom.'}}</span>
                </label>
            </div>
            <label class="mt-4 block text-sm font-semibold">Tempel pesanan dari Google Sheets
                <textarea v-model="pasteText" @input="resetQueue" :disabled="busy||loadingFile||checking" rows="6" spellcheck="false" wrap="off" placeholder="No Pesanan     SKU     Warna     Ukuran     Qty" class="mt-2 w-full rounded-xl border border-slate-300 bg-slate-50 p-3 font-mono text-sm font-normal focus:border-indigo-500"></textarea>
            </label>
            <p class="mt-1 text-xs text-slate-600">Salin tabel beserta judul kolom lalu tekan Ctrl+V. Baris kosong diabaikan. Untuk lima kolom, harga mengikuti Harga &amp; HPP toko. Periksa kembali pesanan yang ditunda setiap kali mengganti teks.</p>
            <details class="mt-2 text-xs text-indigo-800"><summary class="cursor-pointer font-semibold">Satu pembeli checkout beberapa kali?</summary>
            <p class="mt-1">Lima kolom biasa tetap bisa dipakai. Untuk mengenali pembeli yang sama, sertakan kolom ID Pembeli atau Username Pembeli. Jika disamarkan, tambahkan kolom Kode Pembeli dan tulis kode unik yang sama, misalnya GRUP01, di setiap pesanan pembeli itu. Kosongkan untuk pembeli lain.</p>
            <p class="mt-1">Untuk pre-order, tambahkan kolom Tanggal Pesanan (YYYY-MM-DD) agar evaluasi mengikuti hari checkout. Konfirmasi hanya barang yang sudah dikirim.</p></details>
            <div class="mt-3 flex flex-wrap gap-3">
                <button type="button" @click="readPaste" :disabled="!pasteText.trim()||!channelId||busy||loadingFile||checking" class="rounded-lg bg-indigo-600 px-5 py-2 text-sm font-semibold text-white disabled:opacity-50">{{loadingFile||checking?'Memeriksa…':'Baca pesanan'}}</button>
                <button type="button" @click="clearDraft" :disabled="busy||loadingFile||checking" class="rounded-lg border px-4 py-2 text-sm font-semibold">Kosongkan daftar</button>
            </div>
            <div v-if="missingSizes.length" class="mt-3 rounded-lg bg-amber-50 p-3 text-sm">
                <strong>Lengkapi ukuran yang kosong lalu klik Baca pesanan lagi</strong>
                <label v-for="r in missingSizes" :key="r.index" class="mt-2 flex flex-wrap items-center gap-2">{{r.label}}<input v-model="sizeFixes[r.index]" class="w-28 rounded border p-2" placeholder="Ukuran"></label>
            </div>
            <p v-if="fileError" role="alert" class="mt-3 rounded-lg bg-red-50 p-3 text-sm text-red-700">{{ fileError }}</p>
            <p v-if="storageError" role="alert" class="mt-3 rounded-lg bg-amber-50 p-3 text-xs text-amber-800">{{ storageError }}</p>
            <details v-if="idOnlyRows.length" class="mt-3 rounded-lg bg-amber-50 p-3 text-sm text-amber-900">
                <summary class="cursor-pointer font-semibold">{{ idOnlyRows.length }} baris hanya berisi nomor pesanan dan dilewati. Lihat rincian</summary>
                <p class="mt-2">Baris ini tidak masuk hitungan pesanan atau stok. Jika ingin memprosesnya, lengkapi data barang di tabel lalu tempel ulang.</p>
                <ul class="mt-2 max-h-40 overflow-auto"><li v-for="row in idOnlyRows" :key="row.rowNumber">Baris {{ row.rowNumber }} · {{ row.orderId }}</li></ul>
            </details>
            <section v-if="verified&&corrections.length" class="mt-3 rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm">
<strong>{{corrections.length}} pesanan sudah ada dengan tanggal berbeda</strong>
<p class="my-1">Simpan tanggal yang benar untuk memindahkan pesanan di kalender Konfirmasi. Tanggal di Riwayat Transaksi ikut diperbarui. Stok tetap.</p>
<div v-for="order in corrections" :key="order.key" class="mt-2 flex flex-wrap items-center justify-between gap-2">
<span>{{order.orderId}} · {{savedDates.get(order.key).date||'Tanpa tanggal'}} → {{importDate}}</span>
<button type="button" class="rounded-lg bg-indigo-600 text-white px-4 py-2 font-bold" :disabled="busy||checking||loadingFile||!subscriptionActive" @click="correctOrderDate(order)">Simpan tanggal {{importDate}}</button>
</div></section>
<p v-if="warnings.length" role="alert" class="mt-3 rounded-lg bg-red-50 p-3 text-sm text-red-700">{{ warnings.join(' ') }} Konfirmasi dikunci sampai tabel diperbaiki.</p>
            <p v-if="error" role="alert" class="mt-3 whitespace-pre-line rounded-lg bg-red-50 p-3 text-sm text-red-700">{{ error }}</p><p v-if="message" role="status" aria-live="polite" class="mt-3 rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800">{{ message }}</p>
        </section>
        <template v-if="rawOrders.length || completedHere.length">
            <section class="grid grid-cols-2 gap-3 lg:grid-cols-4">
                <article class="rounded-xl border border-slate-200 bg-white p-4"><p class="text-xs text-slate-500">Total dalam tabel</p><p class="mt-1 text-xl font-bold">{{ orders.length }} nomor pesanan</p><p class="mt-1 text-xs text-slate-500">{{orders.reduce((n,o)=>n+o.items.length,0)}} baris varian · {{ totalQty }} pcs</p></article>
                <article class="rounded-xl border border-emerald-200 bg-emerald-50 p-4"><p class="text-xs text-emerald-700">Akan dikonfirmasi</p><p class="mt-1 text-xl font-bold text-emerald-900">{{ candidates.length }} pesanan</p><p class="mt-1 text-xs text-emerald-700">{{ candidates.reduce((n,o)=>n+o.items.length,0) }} baris varian · {{ candidateQty }} pcs</p></article>
                <article class="rounded-xl border border-amber-200 bg-amber-50 p-4"><p class="text-xs text-amber-700">Ditunda</p><p class="mt-1 text-xl font-bold text-amber-900">{{ deferredCount }} pesanan</p><p class="mt-1 text-xs text-amber-700">Stok belum dikurangi</p></article>
                <article class="rounded-xl border border-indigo-100 bg-indigo-50 p-4"><p class="text-xs text-indigo-700">Nomor yang sudah ada</p><p class="mt-1 text-xl font-bold text-indigo-900">{{ completedHere.length }} pesanan</p><div class="mt-1 text-xs text-indigo-700"><p>{{ inTransit.size }} sedang dalam pengiriman</p><details v-if="completedHere.length"><summary class="cursor-pointer">Lihat nomor pesanan</summary><ul class="max-h-40 overflow-auto"><li v-for="id in completedHere" :key="id">{{ id }}</li></ul></details></div></article>
            </section>
            <section class="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                <h2 class="font-bold text-slate-800">Kelompok model siap dikirim</h2>
                <p class="mt-1 text-xs text-slate-500">Dikelompokkan berdasarkan SKU yang cocok dengan Inventaris. Omzet produk setelah diskon, sebelum voucher pesanan dan biaya marketplace. Data masuk Pendataan Iklan hanya setelah konfirmasi berhasil. Filter hanya mengubah tampilan, bukan pesanan yang dikonfirmasi.</p>
                <div class="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                    <button v-for="g in modelGroups" :key="g.model" type="button" @click="modelFilter=modelFilter===g.model?'':g.model" :class="modelFilter===g.model?'border-indigo-500 bg-indigo-50':'border-slate-200'" class="rounded-xl border p-3 text-left">
                        <b>{{g.model}}</b><p class="text-sm">{{g.orders}} pesanan · {{g.qty}} pcs</p><p class="text-sm font-semibold">Omzet {{g.missingQty?'Belum lengkap':'Rp'+g.omzet.toLocaleString('id-ID')}}</p><p class="text-xs">HPP Rp{{g.hpp.toLocaleString('id-ID')}}</p><p v-if="g.missingQty" class="text-xs text-amber-700">{{g.missingQty}} pcs tanpa harga ekspor</p>
                    </button>
                </div>
                <p v-if="!modelGroups.length" class="mt-2 text-sm text-slate-500">Tidak ada pesanan siap dikonfirmasi.</p>
                <button v-if="modelFilter" type="button" @click="modelFilter=''" class="mt-2 text-sm text-indigo-700 underline">Tampilkan semua model</button>
            </section>
            <section class="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                <div class="relative">
                    <label for="dispatch-exclusion-search" class="block text-sm font-bold text-slate-800">Cari pesanan yang belum dikirim</label>
                    <input id="dispatch-exclusion-search" ref="searchInput" v-model="search" :disabled="busy" @keydown.down.prevent="moveSuggestion(1)" @keydown.up.prevent="moveSuggestion(-1)" @keydown.enter.prevent="chooseSuggestion" @keydown.esc="search = ''" autocomplete="off" placeholder="Ketik 3 karakter terakhir ID pesanan, atau tempel ID lengkap" class="mt-2 w-full rounded-xl border border-slate-300 p-3 text-sm focus:border-indigo-500 focus:outline-none" role="combobox" :aria-expanded="Boolean(suggestions.length)" aria-controls="dispatch-suggestions">
                    <p class="mt-2 text-xs text-slate-500">Pilih rekomendasi lalu pesanan masuk daftar Ditunda. Jika akhir ID sama, pilih ID lengkap yang benar. Scanner ID lengkap atau resi juga bisa dipakai di sini.</p>
                    <ul v-if="search.trim().length >= 3" id="dispatch-suggestions" class="mt-2 max-h-72 overflow-auto rounded-xl border border-slate-200" role="listbox">
                        <li v-if="!suggestions.length" class="p-3 text-sm text-slate-500">Tidak ada ID dengan akhiran tersebut.</li>
                        <li v-for="(order, index) in suggestions.slice(0, 20)" :key="order.key" role="option" :aria-selected="suggestionIndex === index" class="flex items-center justify-between gap-3 border-b p-3 last:border-0" :class="suggestionIndex === index ? 'bg-indigo-50' : 'bg-white'">
                            <div class="min-w-0"><p class="break-all font-mono text-sm font-bold">{{ order.orderId.slice(0, -3) }}<mark class="rounded bg-amber-100 px-0.5">{{ order.orderId.slice(-3) }}</mark></p><p class="mt-1 truncate text-xs text-slate-500">{{ order.items.map(item => item.sellerSku + ' ×' + item.qty).join(' · ') }}</p></div>
                            <button v-if="!isConfirmed(order) && !order.excludedReason" type="button" @click="deferOrder(order)" class="shrink-0 rounded-lg bg-amber-100 px-3 py-2 text-xs font-bold text-amber-900">{{ isDeferred(order) ? 'Sudah ditunda' : 'Tunda' }}</button><span v-else class="shrink-0 text-xs text-slate-500">{{ isConfirmed(order) ? 'Sudah tercatat' : 'Tidak disertakan' }}</span>
                        </li>
                    </ul>
                    <p v-if="searchMessage" class="mt-2 text-xs text-amber-800" role="status">{{ searchMessage }}</p>
                </div>
            </section>
            <section class="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
                <div class="flex flex-wrap items-center justify-between gap-3 border-b p-4">
                    <div class="flex flex-wrap gap-2"><button v-for="tab in tabs" :key="tab.value" @click="view = tab.value" :class="view === tab.value ? 'bg-indigo-600 text-white' : 'bg-slate-100 text-slate-600'" class="rounded-lg px-3 py-2 text-xs font-bold">{{ tab.label }}</button></div>
                    <button @click="refreshProducts" :disabled="busy || loadingFile || checking" class="text-xs font-bold text-indigo-700">Perbarui stok dan pencocokan</button>
                </div>
                <div class="overflow-x-auto"><table class="w-full min-w-[840px] text-left text-sm"><thead class="bg-slate-50 text-xs uppercase text-slate-500"><tr><th class="p-3">ID pesanan / resi</th><th class="p-3">SKU, warna, ukuran</th><th class="p-3 text-right">Pcs</th><th class="p-3">Status</th><th class="p-3 text-center">Aksi</th></tr></thead><tbody class="divide-y divide-slate-100">
                    <tr v-for="order in visibleOrders" :key="order.key" :class="isDeferred(order) ? 'bg-amber-50/50' : ''">
                        <td class="p-3 align-top"><p class="break-all font-mono font-semibold">{{ order.orderId }}</p><p v-if="order.createdAt" class="mt-1 text-xs text-slate-500">Tanggal di tabel: {{order.createdAt}}</p>
<div v-if="savedDates.has(order.key)" class="mt-2 text-xs text-indigo-700">
<p>Nomor ini ada di Konfirmasi pada {{savedDates.get(order.key).date||'tanggal yang belum tersedia'}}.</p>
<button type="button" v-if="dateMismatch(order)" class="mt-2 rounded-lg border border-indigo-200 p-2 font-semibold" @click="correctOrderDate(order)" :disabled="busy||checking||loadingFile||!subscriptionActive">Simpan tanggal {{importDate}}</button>
<p v-if="dateFeedback.has(order.key)" role="status" class="mt-2 font-semibold" :class="dateFeedback.get(order.key).failed?'text-red-700':'text-emerald-700'">{{dateFeedback.get(order.key).text}}</p>
</div><p v-for="id in order.trackingNumbers" :key="id" class="mt-1 text-xs text-slate-500">{{ id }}</p></td>
                        <td class="p-3 align-top"><div v-for="item in order.items" :key="item.key" class="mb-3 border-b pb-3 last:mb-0 last:border-0 last:pb-0"><p class="font-semibold text-slate-800">{{ item.sellerSku || item.name || 'SKU kosong' }}</p><p class="mt-1 text-xs text-slate-500">{{ item.color }} · {{ item.size }} · {{ item.qty }} pcs</p>
<p v-if="item.recorded" class="text-xs font-semibold text-indigo-700">Sudah tercatat · stok tetap</p>
<p v-else-if="!isConfirmed(order)&&(order.items.length>1||order.fresh?.length)" class="text-xs font-semibold text-emerald-700">Varian baru · {{ item.qty }} pcs</p><p class="mt-1 text-xs text-slate-600">{{ item.lineRevenue == null ? 'Harga belum tersedia' : (order.simple?'Omzet harga master Rp':'Omzet ekspor Rp')+item.lineRevenue.toLocaleString('id-ID') }}</p><p v-if="item.product" class="mt-1 text-xs text-emerald-700">Inventaris: {{ item.product.name }} · {{ item.product.color }} · {{ item.product.size }} · stok {{ item.product.stock }}</p><p v-for="issue in (isConfirmed(order) ? [] : item.issues)" :key="issue" class="mt-1 text-xs text-red-600">{{ issue }}</p>
                            <button v-if="!item.recorded && !isConfirmed(order) && !order.excludedReason" @click="openMapping(order, item)" :disabled="busy" class="mt-1 text-xs font-semibold text-indigo-700 hover:underline">{{ item.product ? 'Ubah pencocokan' : 'Cocokkan produk Inventaris' }}</button>
                            <div v-if="mappingKey === order.key + ':' + item.key" class="mt-2 space-y-2 rounded-lg bg-slate-50 p-2"><input v-model="mappingSearch" :disabled="busy" placeholder="Cari SKU / nama / warna / ukuran" class="w-full rounded border p-2 text-xs"><select :value="overrides[mappingKey] || item.product?.id || ''" :disabled="busy" @change="setMapping($event.target.value)" class="w-full rounded border p-2 text-xs"><option value="">Pilih produk yang benar</option><option v-for="product in mappingOptions" :key="product.id" :value="product.id">{{ product.sku }} · {{ product.modelName }} · {{ product.color }} · {{ product.size }}</option></select><button @click="mappingKey = ''" class="text-xs font-semibold text-slate-600">Tutup pencocokan</button></div>
                        </div><p v-if="serverErrors[order.key]" class="mt-1 text-xs text-red-600">{{ serverErrors[order.key] }}</p></td>
                        <td class="p-3 text-right align-top font-bold">{{ order.qty }}</td>
                        <td class="p-3 align-top"><span class="rounded-full px-2 py-1 text-xs font-semibold" :class="isConfirmed(order) ? 'bg-indigo-50 text-indigo-700' : isDeferred(order) ? 'bg-amber-100 text-amber-900' : order.excludedReason || order.issues.length || serverErrors[order.key] ? 'bg-red-50 text-red-700' : 'bg-emerald-50 text-emerald-700'">{{ statusLabel(order) }}</span><p v-if="!isConfirmed(order) && reopenVersions.has(order.key)" class="mt-2 text-xs font-semibold text-amber-800">Pernah dibatalkan · stok sudah kembali</p><p v-if="!isConfirmed(order) && order.excludedReason" class="mt-2 max-w-52 text-xs text-slate-500">{{ order.excludedReason }}</p></td>
                        <td class="p-3 text-center align-top"><select v-if="!isConfirmed(order) && !order.excludedReason" :value="isDeferred(order) ? 'deferred' : 'ready'" @change="setShippingStatus(order, $event.target.value)" :disabled="busy || loadingFile || checking" :aria-label="'Status pengiriman ' + order.orderId" class="rounded-lg border px-2 py-2 text-xs font-bold disabled:opacity-50" :class="isDeferred(order) ? 'border-amber-200 bg-amber-100 text-amber-900' : 'border-emerald-200 bg-emerald-50 text-emerald-700'"><option value="ready">Siap kirim</option><option value="deferred">Ditunda</option></select><span v-else class="text-xs text-slate-400">{{ dateMismatch(order)?'Periksa tanggal':isConfirmed(order) ? 'Sudah tercatat' : 'Dilewati' }}</span></td>
                    </tr><tr v-if="!visibleOrders.length"><td colspan="5" class="p-6 text-center text-slate-500">Tidak ada pesanan pada tampilan ini.</td></tr>
                </tbody></table></div>
                <div class="flex items-center justify-between gap-3 border-t p-3 text-xs text-slate-500"><span>{{ filteredOrders.length }} pesanan · halaman {{ page }} / {{ pageCount }}</span><div class="flex gap-2"><button @click="page--" :disabled="page <= 1" class="rounded border px-3 py-1 disabled:opacity-40">Sebelumnya</button><button @click="page++" :disabled="page >= pageCount" class="rounded border px-3 py-1 disabled:opacity-40">Berikutnya</button></div></div>
            </section>
            <section class="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                <p v-if="candidates.some(o=>o.simple&&(!o.createdAt||o.createdAt>today()))" class="mb-3 rounded-lg bg-red-50 p-3 text-sm text-red-700">Periksa tanggal pesanan di atas. Gunakan tanggal hari ini atau sebelumnya.</p>
                <p v-if="candidateProblems" class="mb-3 rounded-lg bg-red-50 p-3 text-sm text-red-700">{{ candidateProblems }} pesanan masih perlu diperiksa. Cocokkan produknya atau tandai Ditunda agar pesanan lain bisa dikonfirmasi.</p>
                <div v-if="shortages.length" class="mb-3 rounded-lg bg-amber-50 p-3 text-sm text-amber-900"><b>Stok akan tercatat minus:</b><p v-for="item in shortages.slice(0, 10)" :key="item.id" class="mt-1 text-xs">{{ item.name }} · {{ item.color }} · {{ item.size }}: stok {{ item.stock }}, dikurangi {{ item.qty }} pcs → sisa {{ item.stock - item.qty }} pcs.</p><p class="mt-2 text-xs">Konfirmasi tetap bisa dilanjutkan. Stok Inventaris akan mengikuti hasil pengurangan, termasuk nilai minus.</p></div>
                <div class="flex justify-end"><div class="text-right"><p class="text-sm font-semibold text-slate-800">{{ candidates.length }} nomor pesanan · {{ candidateQty }} pcs baru akan dikirim</p><p class="mt-1 text-xs text-slate-500">{{ deferredCount }} pesanan ditunda tidak mengurangi stok.</p><button @click="confirmOrders" :disabled="!canConfirm" class="mt-3 rounded-xl bg-indigo-600 px-5 py-3 text-sm font-bold text-white hover:bg-indigo-700 disabled:cursor-not-allowed disabled:bg-slate-300">{{ busy ? 'Memproses… ' + completedThisRun : 'Konfirmasi dikirim & kurangi stok' }}</button></div></div>
                <p v-if="checking" class="mt-3 text-xs text-slate-500">Memeriksa pesanan yang sudah pernah tercatat…</p><p v-if="!subscriptionActive" class="mt-3 text-sm text-amber-800">Langganan belum aktif untuk konfirmasi pengiriman.</p>
                <p class="mt-4 text-xs text-slate-500">Menempel teks tidak mengubah stok. Setiap pesanan diperiksa ulang agar konfirmasi atau tempel berulang tidak mengurangi stok dua kali.</p>
            </section>
        </template>
    </div>
</template>

<script setup>
/* global defineProps, defineEmits */
import { computed, nextTick, onMounted, ref, watch } from 'vue';

import { getDoc, doc } from 'firebase/firestore';
import { auth, db } from '../firebase.js';
import { dispatchKey, dispatchPlatform, dispatchProductInfo, pastedDispatchSheet, parseDispatchSheet, resolveDispatchOrders, searchDispatchOrders, dispatchStockNeeds, dispatchModelGroups } from '../marketplace-dispatch.js';
const props = defineProps({ platform: { type: String, required: true }, products: { type: Array, default: () => [] }, marketplaces: { type: Array, default: () => [] }, userId: { type: String, default: '' }, subscriptionActive: { type: Boolean, default: true } });
const emit = defineEmits(['completed', 'refresh-products']);
const platformName = computed(() => props.platform === 'shopee' ? 'Shopee' : 'TikTok');
const brandText = computed(() => props.platform === 'shopee' ? 'text-orange-600' : 'text-slate-800');
const channels = computed(() => props.marketplaces.filter(channel => dispatchPlatform(channel.name) === props.platform));
const channelId = ref(''); const pasteText=ref(''),missingSizes=ref([]),sizeFixes=ref({}); const fileName = ref(''); const fileError = ref(''); const warnings = ref([]); const idOnlyRows=ref([]); const storageError = ref('');
const rawOrders = ref([]); const deferred = ref([]); const confirmed = ref([]); const completedHere = ref([]); const overrides = ref({}); const models = ref([]); const serverErrors = ref({});
 const search = ref(''); const searchInput = ref(null); const searchMessage = ref(''); const suggestionIndex = ref(-1);
const mappingKey = ref(''); const mappingSearch = ref(''); const view = ref('all'); const page = ref(1); const busy = ref(false); const loadingFile = ref(false); const checking = ref(false); const completedThisRun = ref(0); const error = ref(''); const message = ref('');
const today = () => { const date = new Date(); return date.getFullYear() + '-' + String(date.getMonth() + 1).padStart(2, '0') + '-' + String(date.getDate()).padStart(2, '0'); };
const importDate=ref(''); const verified=ref(false); const reopenVersions=ref(new Map()); let queueRevision = 0; let checkVersion = 0;
const storageKey = computed(() => 'fashion-os-dispatch-v2:' + props.userId + ':' + props.platform);
const inTransit=ref(new Set());
const tabs = [{ value: 'all', label: 'Semua' }, { value: 'ready', label: 'Siap kirim' }, {value:'transit',label:'Sedang dalam pengiriman'}, { value: 'deferred', label: 'Ditunda' }, { value: 'review', label: 'Perlu diperiksa' }];
const savedDates=ref(new Map()),dateFeedback=ref(new Map());
function splitVariants(order,saved){
    if(!saved?.appendVersion)return order;
    const previous=new Set(saved.productIds);
    const items=order.items.map(item=>({...item,recorded:previous.has(String(item.product?.id))}));
    const fresh=items.filter(item=>!item.recorded);
    return {...order,items,fresh,appendVersion:saved.appendVersion,issues:[...(order.issues||[]).filter(issue=>!order.items.some(i=>i.issues.includes(issue))),...fresh.flatMap(i=>i.issues)]};
}
const orders = computed(() => resolveDispatchOrders(rawOrders.value, props.products, models.value, overrides.value, channelId.value).map(o=>splitVariants(o,savedDates.value.get(o.key))));
const onlyNew=order=>order.fresh?{...order,items:order.fresh,qty:order.fresh.reduce((sum,i)=>sum+i.qty,0)}:order;
const isConfirmed = order => confirmed.value.includes(order.key)&&!order.fresh?.length;
const isDeferred = order => deferred.value.includes(order.key);
const candidates = computed(() => orders.value.filter(order => !isConfirmed(order) && !isDeferred(order) && !order.excludedReason).map(onlyNew));
const candidateProblems = computed(() => candidates.value.filter(order => order.issues.length || serverErrors.value[order.key]).length);
const modelFilter=ref('');
const modelGroups=computed(()=>dispatchModelGroups(candidates.value));
const candidateQty = computed(() => candidates.value.reduce((sum, order) => sum + order.qty, 0));
const totalQty = computed(() => orders.value.reduce((sum, order) => sum + order.qty, 0));
const deferredCount = computed(() => orders.value.filter(order => isDeferred(order) && !isConfirmed(order) && !order.excludedReason).length);
const shortages = computed(() => dispatchStockNeeds(candidates.value).filter(item => item.qty > item.stock));
const suggestions = computed(() => searchDispatchOrders(orders.value.filter(o=>!isConfirmed(o)), search.value));
const canConfirm = computed(() => verified.value && !busy.value && !checking.value && !loadingFile.value && !fileError.value && props.userId && props.subscriptionActive && channelId.value && candidates.value.every(o=>!o.simple||o.createdAt&&o.createdAt<=today()) && candidates.value.length > 0 && !candidateProblems.value && !warnings.value.length);
const statusLabel = order => order.fresh?.length&&!isDeferred(order)&&!order.issues.length&&!order.excludedReason?'Varian baru':dateMismatch(order)?'Tanggal berbeda':isConfirmed(order) ? (inTransit.value.has(order.key)?'Sedang dalam pengiriman':'Sudah tercatat') : order.excludedReason ? 'Tidak disertakan' : isDeferred(order) ? 'Ditunda' : order.issues.length || serverErrors.value[order.key] ? 'Perlu diperiksa' : 'Siap kirim';
const filteredOrders = computed(() => orders.value.filter(order=>{
    if(modelFilter.value&&!order.items.some(item=>(item.product?.modelName||'Belum cocok')===modelFilter.value))return false;
    if(view.value==='all')return true;
    if(view.value==='transit')return inTransit.value.has(order.key)&&isConfirmed(order);
    if(isConfirmed(order))return false;
    if(view.value==='deferred')return isDeferred(order)&&!order.excludedReason;
    if(isDeferred(order))return false;
    if(view.value==='ready')return !order.excludedReason&&!order.issues.length&&!serverErrors.value[order.key];
    return !!(order.excludedReason||order.issues.length||serverErrors.value[order.key]);
}));
const pageCount = computed(() => Math.max(1, Math.ceil(filteredOrders.value.length / 25))); const visibleOrders = computed(() => filteredOrders.value.slice((page.value - 1) * 25, page.value * 25));
const mappingOptions = computed(() => props.products.map(product => dispatchProductInfo(product, models.value)).filter(product => !mappingSearch.value || dispatchKey([product.sku, product.modelName, product.color, product.size].join(' ')).includes(dispatchKey(mappingSearch.value))).slice(0, 200));
watch([search, view, modelFilter], () => { suggestionIndex.value = -1; searchMessage.value = ''; page.value = 1; });
watch(pageCount, count => { if (page.value > count) page.value = count; });

const dateMismatch=order=>!!importDate.value&&order.createdAt===importDate.value&&savedDates.value.has(order.key)&&savedDates.value.get(order.key).date!==importDate.value;
const corrections=computed(()=>orders.value.filter(dateMismatch));
async function correctOrderDate(order){
    const saved=savedDates.value.get(order.key),date=importDate.value;
    if(!saved||!date||date===saved.date||busy.value||checking.value||loadingFile.value)return;
    const uid=props.userId;
    busy.value=true;error.value='';message.value='';
    dateFeedback.value.set(order.key,{text:'Menyimpan dan memeriksa tanggal…'});
    try{
        await apiRequest({action:'correct_pending_date',transactionId:saved.transactionId,orderId:order.orderId,previous:saved.date,date});
        if(uid!==props.userId)return;
        const result=await apiRequest({action:'check',orderIds:[order.orderId]});
        if(uid!==props.userId)return;
        const fresh=result.pendingDates?.find(x=>x.transactionId===saved.transactionId);
        if(!fresh||fresh.date!==date)throw Error('Tanggal belum terverifikasi. Klik Baca pesanan untuk memeriksa ulang.');
        savedDates.value.set(order.key,fresh);
        message.value=order.orderId+' sudah tercatat di Konfirmasi pada '+date+'. Tidak perlu kirim ulang. Stok tetap.';
        dateFeedback.value.set(order.key,{ok:true,text:message.value});
    }catch(e){if(uid===props.userId){error.value=e.message;dateFeedback.value.set(order.key,{failed:true,text:e.message});}}finally{busy.value=false;}
}
function resetQueue() {
    sizeFixes.value={}; missingSizes.value=[];
    queueRevision++; checkVersion++; checking.value=false; verified.value=false; inTransit.value=new Set(); savedDates.value=new Map(); dateFeedback.value=new Map(); confirmed.value=[]; completedHere.value=[]; reopenVersions.value=new Map();
    rawOrders.value=[]; deferred.value=[]; confirmed.value=[]; completedHere.value=[]; overrides.value={};
    completedThisRun.value=0; serverErrors.value={}; warnings.value=[]; idOnlyRows.value=[]; error.value=''; message.value=''; fileError.value='';
    search.value=''; searchMessage.value=''; suggestionIndex.value=-1; mappingKey.value=''; mappingSearch.value='';
    modelFilter.value=''; view.value='all'; page.value=1;
}
function resetUpload() {
    resetQueue();
    fileName.value=''; pasteText.value='';
    
    try { localStorage.removeItem(storageKey.value); storageError.value=''; }
    catch (_) { storageError.value='Draf lama di perangkat tidak dapat dihapus. Aplikasi tetap mengabaikannya.'; }
}
function initializeUpload() {
    resetUpload(); models.value=[]; channelId.value=String(channels.value[0]?.id||'');
    importDate.value='';
}

function rememberConfirmed(keys) {
    const known = new Set([...confirmed.value, ...keys]);
    const removed = rawOrders.value.filter(order => known.has(order.key)).map(order => order.orderId);
    confirmed.value = [...known]; completedHere.value = [...new Set([...completedHere.value, ...removed])];

    deferred.value = deferred.value.filter(orderKey => !known.has(orderKey));

}
async function loadModels() {
    const uid = props.userId; if (!uid) return;
    try { const snap = await getDoc(doc(db, 'settings', uid)); if (props.userId === uid) models.value = snap.exists() ? snap.data().modelProduk || [] : []; }
    catch (_) { if (props.userId === uid) error.value = 'Daftar model belum dapat dimuat. Gunakan Muat ulang stok dan pencocokan.'; }
}
async function apiRequest(body) {
    const user = auth.currentUser; if (!user || user.uid !== props.userId) throw new Error('Sesi akun belum siap. Silakan masuk kembali.');
    const token = await user.getIdToken(); const controller = new AbortController(); const timer = window.setTimeout(() => controller.abort(), 60000);
    try {
        const response = await fetch('/api/confirm-marketplace-dispatch', { method: 'POST', headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' }, body: JSON.stringify({ ...body, platform: props.platform, channelId: channelId.value }), signal: controller.signal, cache: 'no-store' });
        const data = await response.json().catch(() => ({})); if (!response.ok) { const issue = new Error(data.message || 'Permintaan belum berhasil (' + response.status + ').'); Object.assign(issue, data); throw issue; } return data;
    } catch (issue) { if (issue.name === 'AbortError') throw new Error('Koneksi terputus atau melewati batas waktu. Coba konfirmasi lagi; pesanan yang sudah tercatat akan dilewati.'); throw issue; }
    finally { window.clearTimeout(timer); }
}
async function checkExisting() {
    if (!rawOrders.value.length || !channelId.value || !props.userId) return;
    const uid = props.userId; const channel = channelId.value; const revision = queueRevision; const version = ++checkVersion;
    const pending = [...rawOrders.value]; checking.value = true; verified.value=false; inTransit.value=new Set(); savedDates.value=new Map(); dateFeedback.value=new Map(); confirmed.value=[]; completedHere.value=[]; reopenVersions.value=new Map(); serverErrors.value = {};
    try {
        for (let offset = 0; offset < pending.length; offset += 200) {
            const data = await apiRequest({ action: 'check', orderIds: pending.slice(offset, offset + 200).map(order => order.orderId) });
            if (uid !== props.userId || channel !== channelId.value || revision !== queueRevision || version !== checkVersion) return;
            for(const info of data.pendingDates||[])savedDates.value.set(dispatchKey(info.orderId),info);
            for(const id of data.inTransit||[])inTransit.value.add(dispatchKey(id));
            rememberConfirmed(data.alreadyRecorded.map(dispatchKey));
            for(const row of data.reopenableOrders||[])reopenVersions.value.set(dispatchKey(row.orderId),row.version);
            for (const issue of data.uncertain || []) serverErrors.value[dispatchKey(issue.orderId)] = issue.message;
        }
    verified.value=true;
    } catch (issue) { if (uid === props.userId && revision === queueRevision && version === checkVersion) error.value = issue.message; }
    finally { if (version === checkVersion) checking.value = false; }
}
onMounted(() => { initializeUpload(); loadModels(); checkExisting(); });
watch(() => props.userId, () => { initializeUpload(); loadModels(); checkExisting(); });
watch(channels, () => { if (!channelId.value && !rawOrders.value.length) { initializeUpload(); loadModels(); checkExisting(); } });
async function readPaste(){
    if(busy.value||loadingFile.value||checking.value||!channelId.value)return;
    const fixes={...sizeFixes.value},uid=props.userId;
    resetQueue();loadingFile.value=true;
    try{
        const sheet=pastedDispatchSheet(pasteText.value,props.platform);
        if(sheet.simple){
            const c=sheet.columns;
            for(let i=sheet.headerIndex+1;i<sheet.table.length;i++){
                const row=sheet.table[i];
                if(row[c.orderId]&&row[c.sku]&&!row[c.size]){
                    if(fixes[i]?.trim())row[c.size]=fixes[i].trim();
                    else missingSizes.value.push({index:i,label:[row[c.orderId],row[c.sku],row[c.color]].join(' · ')});
                }
            }
            sizeFixes.value=fixes;
            if(missingSizes.value.length)return;
        }
        const parsed=parseDispatchSheet(sheet,props.platform,importDate.value);
        if(importDate.value)for(const order of parsed.orders)if(!order.createdAt)order.createdAt=importDate.value;
        idOnlyRows.value=parsed.idOnlyRows||[];
        if(!parsed.orders.length)throw Error('Tidak ada baris barang yang dapat dibaca.');
        fileName.value='Google Sheets';rawOrders.value=parsed.orders;warnings.value=parsed.warnings;
        await checkExisting();if(uid===props.userId)describeUpload(parsed);
    }catch(e){if(uid===props.userId)fileError.value=e.message;}
    finally{loadingFile.value=false;}
}
function describeUpload(parsed) { if(!verified.value){message.value='';return;} message.value = parsed.orders.length + ' pesanan / ' + parsed.qty + ' pcs terbaca dari tabel. ' + completedHere.value.length + ' nomor sudah ada, termasuk ' + inTransit.value.size + ' dalam pengiriman. ' + candidateQty.value + ' pcs baru dipilih untuk konfirmasi. Stok belum berubah.'; }
function deferOrder(order) { if (busy.value || loadingFile.value || checking.value || isConfirmed(order) || order.excludedReason) return; deferred.value = [...new Set([...deferred.value, order.key])]; search.value = ''; searchMessage.value = ''; nextTick(() => searchInput.value?.focus()); }
function restoreOrder(order) { if (!busy.value && !loadingFile.value && !checking.value) deferred.value = deferred.value.filter(key => key !== order.key); }
function setShippingStatus(order, status) { if (status === 'deferred') deferOrder(order); else if (status === 'ready') restoreOrder(order); }
function moveSuggestion(delta) { const count = Math.min(suggestions.value.length, 20); if (count) suggestionIndex.value = (suggestionIndex.value + delta + count) % count; }
function chooseSuggestion() { const list = suggestions.value.slice(0, 20); const order = list.length === 1 ? list[0] : suggestionIndex.value >= 0 ? list[suggestionIndex.value] : null; if (order) deferOrder(order); else if (list.length > 1) searchMessage.value = 'Ada beberapa ID dengan akhiran yang sama. Pilih pesanan yang benar.'; }
function openMapping(order, item) { mappingKey.value = order.key + ':' + item.key; mappingSearch.value = ''; }
function setMapping(productId) { if (busy.value) return; if (productId) overrides.value = { ...overrides.value, [mappingKey.value]: productId }; mappingKey.value = ''; }
function refreshProducts() { if (busy.value || loadingFile.value || checking.value) return; emit('refresh-products'); loadModels(); checkExisting(); }
function clearDraft() {
    if (busy.value || loadingFile.value || checking.value) return;
    resetUpload(); importDate.value='';
    message.value='Daftar dan tanda Ditunda sudah dikosongkan. Transaksi di server tetap ada.';

}
async function confirmOrders() {
    if (!canConfirm.value) return;
    const additions=candidates.value.filter(o=>o.appendVersion);
    if(additions.length&&!window.confirm('Tambahkan '+additions.reduce((n,o)=>n+o.qty,0)+' pcs varian baru ke '+additions.length+' pesanan yang masih dalam pengiriman? Varian lama tidak dipotong lagi. Tanggal pesanan lama tetap.'))return;
    const reopening=candidates.value.filter(o=>reopenVersions.value.has(o.key));
    if(reopening.length&&!window.confirm('Impor ulang '+reopening.length+' pesanan yang pernah dibatalkan ('+reopening.reduce((n,o)=>n+o.qty,0)+' pcs) bersama pesanan siap kirim lainnya? Pastikan pesanan ini benar-benar jadi dikirim. Stok akan dipotong sesuai tabel.'))return;
    const uid = props.userId; const selected = [...candidates.value]; busy.value = true; error.value = ''; message.value = ''; completedThisRun.value = 0;
    const confirmedDate = importDate.value || today();
    const batchId = 'DISPATCH-' + Date.now(); let duplicates = 0;
    try {
        for (let offset = 0; offset < selected.length; offset += 20) {
            const chunk = selected.slice(offset, offset + 20);
            const data = await apiRequest({ action: 'confirm', shipDate: confirmedDate, sourceFileName: fileName.value, batchId,
                orders: chunk.map(order => ({ orderId: order.orderId, buyer:order.buyer, appendVersion:order.appendVersion, reopenVersion:reopenVersions.value.get(order.key), orderCreatedAt: order.createdAt || '', simple:order.simple===true, packageIds: order.packageIds, trackingNumbers: order.trackingNumbers,
                    items: order.items.map(item => ({ productId: item.product.id, qty: item.qty, unitPrice: item.unitPrice ?? null, lineRevenue: item.lineRevenue ?? null, platformProductId: item.platformProductId || '', platformSellerSku: item.sellerSku, platformSkuId: item.platformSkuId, variasiEkspor: item.variation })) })) });
            if (uid !== props.userId) return;
            const transactions = data.transactions.map(record => ({ ...record, tanggal: new Date(record.tanggal), tanggalTerkirim: new Date(record.tanggalTerkirim), shipmentConfirmedAt: new Date(record.shipmentConfirmedAt) }));
            if (transactions.length) emit('completed', { transactions, stockDeltas: data.stockDeltas, stockAfter: data.stockAfter });
            duplicates += data.duplicateOrders.length; completedThisRun.value += transactions.length;
            for(const o of chunk)savedDates.value.delete(o.key);
            for(const tx of transactions)inTransit.value.add(dispatchKey(tx.marketplaceOrderId));
            rememberConfirmed(chunk.map(order => order.key));
            message.value = completedThisRun.value + ' pesanan dikonfirmasi. ' + deferredCount.value + ' pesanan ditunda tetap dalam antrean.';
        }
        message.value = completedThisRun.value + ' pesanan berhasil dikonfirmasi dan stok Inventaris diperbarui.' + (duplicates ? ' ' + duplicates + ' pesanan sudah pernah tercatat dan dilewati.' : '') + ' ' + deferredCount.value + ' pesanan ditunda tidak mengurangi stok.';
    } catch (issue) {
        if (uid === props.userId) { error.value = (completedThisRun.value ? completedThisRun.value + ' pesanan sudah berhasil. Pesanan sisanya belum dikonfirmasi. ' : '') + issue.message; if (issue.orderId) serverErrors.value[dispatchKey(issue.orderId)] = issue.message; }
    } finally { busy.value = false; }
}
</script>
