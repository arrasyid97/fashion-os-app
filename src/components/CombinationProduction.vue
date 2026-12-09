<script setup>
/* global defineProps, defineEmits, defineExpose -- Vue compiler macros */
import { ref, computed, watch } from 'vue';
import { auth } from '../firebase.js';
import ProductionModelPicker from './ProductionModelPicker.vue';
import { previewFifo } from '../production-form.js';
import { basePattern, knownPatterns, resolvePattern, nextPattern, patternSizeLabel } from '../combination-pattern.js';
const props=defineProps({userId:String,subscriptionActive:Boolean,mode:{type:String,default:'production'},models:{type:Array,default:()=>[]}});
const emit=defineEmits(['changed']);
const data=ref({models:[],fabric:[],lots:[],batches:[]});
const shown=ref(false),info=ref(false),busy=ref(false),error=ref(''),notice=ref(''),pending=ref(null),tab=ref('cut');
const modelId=ref(''),products=ref([]),productId=ref(''),role=ref('main'),fabricId=ref(''),cutYard=ref(''),cutQty=ref(''),batchQty=ref(''),worker=ref(''),serviceType=ref('pemaklun');
const recipeForm=ref({pattern:'',mainFabric:'',panelName:'Panel tengah',panelFabric:'',panelColor:'Cream',panelYard:''});
const qc=ref(null),patternAdvanced=ref(false);
const patternConflict=ref('');
const allModels=computed(()=>props.mode==='settings'?props.models:data.value.models);
const selected=computed(()=>allModels.value.find(m=>m.id===modelId.value));
const ready=computed(()=>!!selected.value?.combinationRecipe);
const normalize=v=>String(v??'').trim().replace(/\s+/g,' ').toLocaleLowerCase('id-ID');
const selectableModels=computed(()=>allModels.value.filter(x=>x.namaModel&&x.warna&&x.ukuran&&(props.mode==='settings'||x.combinationRecipe)));
const matchingFabric=computed(()=>{
    const m=selected.value,r=m?.combinationRecipe;if(!r)return [];
    return data.value.fabric.filter(f=>normalize(f.namaKain)===normalize(role.value==='main'?r.mainFabric:r.panelFabric)&&normalize(f.warna)===normalize(role.value==='main'?m.warna:r.panelColor));
});
const keyFor=(m,part)=>{const r=m.combinationRecipe;return JSON.stringify(part==='main'?['main',m.id,normalize(m.namaModel),normalize(m.ukuran),normalize(m.warna),normalize(r.pattern),normalize(r.mainFabric)]:['panel',normalize(m.namaModel),normalize(m.ukuran),normalize(r.pattern),normalize(r.panelName),normalize(r.panelFabric),normalize(r.panelColor)])};
const balance=part=>ready.value?data.value.lots.filter(l=>l.key===keyFor(selected.value,part)).reduce((sum,l)=>sum+Number(l.remaining),0):0;
const mainBalance=computed(()=>balance('main')),panelBalance=computed(()=>balance('panel'));
const complete=computed(()=>Math.min(mainBalance.value,panelBalance.value));
const mainPreview=computed(()=>ready.value?previewFifo(data.value.lots.filter(l=>l.key===keyFor(selected.value,'main')),batchQty.value):null);
const panelPreview=computed(()=>ready.value?previewFifo(data.value.lots.filter(l=>l.key===keyFor(selected.value,'panel')),batchQty.value):null);
const materialPreview=computed(()=>mainPreview.value&&panelPreview.value&&!mainPreview.value.missing&&!panelPreview.value.missing?mainPreview.value.cost+panelPreview.value.cost:null);
const laborPreview=computed(()=>materialPreview.value===null?null:Math.round(Number(batchQty.value)*(Number(serviceType.value==='penjahit'?selected.value?.hargaJahit:selected.value?.hargaMaklun)||0)));
const qcTotal=computed(()=>qc.value?Number(qc.value.materialCost)+Number(qc.value.labor||0)+Number(qc.value.accessories||0):null);
const money=n=>new Intl.NumberFormat('id-ID',{style:'currency',currency:'IDR',maximumFractionDigits:0}).format(Number(n)||0);
const chosenFabric=computed(()=>matchingFabric.value.find(x=>x.id===fabricId.value));
const activeBatches=computed(()=>data.value.batches.filter(b=>b.status==='reserved'));
const history=computed(()=>data.value.batches.filter(b=>b.status!=='reserved'));
const lotValue=computed(()=>data.value.lots.reduce((n,l)=>n+Number(l.costRemaining||0),0));
const canWrite=computed(()=>props.subscriptionActive&&!busy.value&&!pending.value);
async function request(body){
    const user=auth.currentUser;
    if(!user||user.uid!==props.userId)throw new Error('Silakan login kembali.');
    const token=await user.getIdToken();
    const response=await fetch('/api/combination-production',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},body:JSON.stringify(body),cache:'no-store'});
    const result=await response.json().catch(()=>({}));
    if(!response.ok){const e=new Error(result.message||'Status belum dapat dikonfirmasi.');e.status=response.status;throw e;}
    return result;
}
async function load(){
    if(props.mode==='settings')return;
    data.value=await request({action:'list'});
    if(!data.value.models.some(m=>m.id===modelId.value))modelId.value='';
}
async function reload(){
    if(busy.value)return;
    busy.value=true;error.value='';
    try{await load();if(modelId.value&&props.mode==='production')await loadProducts(modelId.value);}
    catch(e){error.value=e.message}finally{busy.value=false}
}
async function openPanel(){
    shown.value=!shown.value;
    if(shown.value&&props.mode==='production')await reload();
}
async function openForModel(mid){
    shown.value=true;
    tab.value='reserve';
    if(busy.value)return;
    await reload();
    if(!data.value.models.some(m=>m.id===mid&&m.combinationRecipe)){
        error.value='Spesifikasi kombinasi belum tersedia. Periksa Pengaturan dan muat ulang.';
        return;
    }
    modelId.value=mid;
    await loadProducts(mid).catch(e=>{error.value=e.message;});
}
defineExpose({openForModel});
async function loadProducts(mid){
    if(!mid||props.mode!=='production')return;
    const result=await request({action:'products',modelId:mid});
    if(modelId.value===mid){products.value=result.products;if(!products.value.some(p=>p.id===productId.value))productId.value='';}
}
watch(modelId,async mid=>{
    patternAdvanced.value=false;
    patternConflict.value='';
    const m=selected.value;
    const peers=allModels.value.filter(x=>m&&normalize(x.namaModel)===normalize(m.namaModel)&&normalize(x.ukuran)===normalize(m.ukuran)&&x.combinationRecipe);
    const r=m?.combinationRecipe||peers[0]?.combinationRecipe;
    let pattern='';
    if(m){
        try{pattern=resolvePattern(m.namaModel,m.ukuran,allModels.value);}
        catch(e){patternConflict.value=e.message;pattern=r?.pattern||basePattern(m.namaModel);}
    }
    recipeForm.value=r?{...r,pattern}:{pattern,mainFabric:'',panelName:'Panel tengah',panelFabric:'',panelColor:'Cream',panelYard:''};
    fabricId.value='';productId.value='';products.value=[];
    if(mid&&props.mode==='production'){try{await loadProducts(mid)}catch(e){error.value=e.message}}
});
watch(role,()=>{fabricId.value=''});
watch(()=>props.userId,()=>{shown.value=false;data.value={models:[],fabric:[],lots:[],batches:[]};modelId.value='';pending.value=null;qc.value=null});
function newId(){return crypto.randomUUID();}
function pendingKey(){return 'fashion-os-combination-pending-'+props.userId;}
function remember(body){pending.value=body;try{localStorage.setItem(pendingKey(),JSON.stringify(body));}catch(_){/* retry stays in memory */}}
function clearPending(){pending.value=null;try{localStorage.removeItem(pendingKey());}catch(_){/* no local storage */}}
watch(shown,visible=>{if(visible&&!pending.value){try{const saved=localStorage.getItem(pendingKey());if(saved)pending.value=JSON.parse(saved);}catch(_){/* ignore invalid local record */}}});
async function write(body,message){
    if(!canWrite.value)return;
    if(!window.confirm(message))return;
    remember({...body,operationId:newId()});
    await retry();
}
async function retry(){
    if(!pending.value||busy.value||!props.subscriptionActive)return;
    busy.value=true;error.value='';notice.value='';
    const body=pending.value;
    try{
        const result=await request(body);
        clearPending();
        notice.value='Pencatatan berhasil. Data tersimpan di server.';
        if(body.action==='cut'){cutYard.value='';cutQty.value='';}
        if(body.action==='reserve'){batchQty.value='';tab.value='batches';}
        if(body.action==='finish'||body.action==='cancel')qc.value=null;
        emit('changed',result);
        try{await load();if(modelId.value&&props.mode==='production')await loadProducts(modelId.value);}catch(e){error.value='Data sudah tersimpan, tetapi daftar belum berhasil dimuat: '+e.message;}
    }catch(e){
        error.value=e.message;
        if(e.status>=400&&e.status<500&&e.status!==408&&e.status!==429){clearPending();}
    }finally{busy.value=false}
}
function startNewPattern(){
    if(!selected.value||!canWrite.value)return;
    if(!window.confirm('Buat versi pola baru khusus ukuran ini? Potongan versi lama tetap tersimpan, tetapi tidak dapat digunakan dengan versi baru. Sebaiknya habiskan stok pola lama terlebih dahulu.'))return;
    recipeForm.value.pattern=nextPattern(selected.value.namaModel,recipeForm.value.pattern,allModels.value);
}
function saveRecipe(){
    const m=selected.value;
    if(!m)return;
    const previous=knownPatterns(m.namaModel,m.ukuran,allModels.value);
    const changed=previous.some(p=>normalize(p)!==normalize(recipeForm.value.pattern));
    const warning=changed?' Kode pola berubah: potongan versi lama tetap tersimpan dan tidak akan dialokasikan ke versi baru. Pastikan stok lama sudah ditangani.':'';
    write({action:'recipe',modelId:modelId.value,recipe:{...recipeForm.value}},'Simpan spesifikasi kombinasi untuk seluruh warna model dan ukuran ini? ID, biaya dan SKU lama tetap.'+warning);
}
function saveCut(){
    write({action:'cut',modelId:modelId.value,role:role.value,fabricId:fabricId.value,yard:cutYard.value,qty:cutQty.value},'Catat hasil potong aktual? Yard akan dikurangi dari Gudang Kain dan hasilnya menjadi stok potongan, bukan baju jadi.');
}
function reserve(){
    write({action:'reserve',modelId:modelId.value,productId:productId.value,qty:batchQty.value,worker:worker.value,serviceType:serviceType.value},'Alokasikan potongan utama dan panel dengan urutan lot tertua? Stok potongan akan dikurangi dan masuk barang dalam proses.');
}
function openQc(b){qc.value={batchId:b.id,qty:b.qty,materialCost:b.materialCost,good:b.qty,labor:Math.round(b.qty*b.suggestedLaborRate),accessories:0};}
function finish(){
    write({action:'finish',batchId:qc.value.batchId,good:qc.value.good,labor:qc.value.labor,accessories:qc.value.accessories},'Pastikan penjahitan dan QC selesai. Produk lolos QC akan masuk inventaris satu kali; sisanya dicatat tidak lolos. Modal seluruh batch dihitung ke produk lolos QC.');
}
</script>

<template>
<section class="border border-indigo-200 rounded-xl bg-white p-4 mb-6">
    <div class="flex flex-wrap justify-between items-center gap-2">
        <div><h3 class="font-bold text-lg text-slate-800">{{ mode==='settings'?'Spesifikasi Model Kombinasi':'Produksi Kombinasi & Stok Potongan' }}</h3><p class="text-sm text-slate-500">Kelola bahan utama dan komponen bersama tanpa mengubah SKU lama.</p></div>
        <div class="flex gap-2">
            <button type="button" class="bg-indigo-50 text-indigo-700 font-semibold rounded-lg px-3 py-2 text-sm" @click="info=!info">ⓘ Informasi</button>
            <button type="button" class="bg-indigo-600 text-white rounded-lg px-3 py-2 text-sm font-semibold" @click="openPanel">{{ shown?'Tutup':mode==='settings'?'Atur Kombinasi':'Buka Produksi Kombinasi' }}</button>
        </div>
    </div>
    <div v-if="info" class="border rounded-lg bg-slate-50 p-4 mt-3 text-sm text-slate-700 space-y-2">
        <h4 class="font-bold">Panduan produksi kombinasi</h4><p>Cari Model Produk dengan minimal 2 huruf atau angka. Dari tombol Buat Batch Produksi, model kombinasi otomatis membuka form batch jahit. Ringkasan biaya memakai saldo lot FIFO dan HPP final sesudah QC.</p>
        <p>1. Atur model dan ukuran di Pengaturan. Warna jual adalah warna utama, bukan panel cream. Kode pola dibuat otomatis, dan identitas potongan menambahkan ukuran (contoh SALFA-V1-M). Gunakan versi yang sama untuk semua warna dengan ukuran dan pola panel yang sama. Satu set berarti seluruh bagian komponen untuk satu baju.</p>
        <p>2. Catat potongan aktual dari Gudang Kain melalui menu ini, bukan melalui potong kain biasa untuk yard yang sama. Sisa kain belum dipotong tetap dalam yard.</p>
        <p>3. Misal 20 set Hitam + 30 set Cream. Alokasikan 20 baju, maka 10 cream tersisa. Untuk Mahogany 22 set, potong lagi minimal 12 cream. Sistem memakai lot lama dahulu (FIFO) dan hanya menggunakan potongan dengan bahan, warna, pola, model dan ukuran cocok.</p>
        <p>4. Buat batch jahit setelah seluruh komponen tersedia. Potongan dialokasikan dan tidak bisa dipakai batch lain. Jika belum dijahit dan potongan utuh, batch dapat dibatalkan untuk mengembalikan saldo.</p>
        <p>5. Setelah jahit, input hasil lolos QC dan biaya aktual. Inventaris hanya bertambah dari hasil lolos QC. HPP aktual batch mencakup potongan terpakai, biaya jasa dan aksesori, bukan potongan sisa. HPP master tidak ditimpa otomatis.</p>
        <p>6. Koreksi salah input potong hanya boleh ketika lot masih utuh dan kain secara fisik belum dipotong. Jangan koreksi potongan fisik menjadi yard. Data lama tidak dimigrasikan. Laporan kombinasi dan biaya batch tersedia di menu ini; laporan lama tidak digabung otomatis.</p>
        <button type="button" class="text-indigo-600 font-semibold" @click="info=false">Tutup Informasi</button>
    </div>
    <div v-if="shown" class="mt-4 space-y-4">
        <p v-if="error" class="p-3 rounded-lg bg-red-50 text-red-700 text-sm">{{ error }}</p>
        <p v-if="notice" class="p-3 rounded-lg bg-emerald-50 text-emerald-700 text-sm">{{ notice }}</p>
        <div v-if="pending" class="p-3 rounded-lg border border-amber-300 text-sm">
            <p>Permintaan belum terkonfirmasi. Jangan input ulang. Tombol ini mengirim ID operasi yang sama untuk mencegah pencatatan ganda.</p>
            <button type="button" :disabled="busy || !subscriptionActive" class="mt-2 font-bold text-indigo-600 disabled:opacity-50" @click="retry">Coba lagi permintaan yang sama</button>
        </div>
        <div v-if="mode==='production'" class="flex flex-wrap gap-2">
            <button v-for="t in [{id:'cut',name:'Pemotongan kain'},{id:'stock',name:'Stok potongan'},{id:'reserve',name:'Buat batch jahit'},{id:'batches',name:'Batch & hasil QC'}]" :key="t.id" type="button" class="px-3 py-2 rounded-lg text-sm font-semibold border" :class="tab===t.id?'bg-indigo-600 text-white':'bg-white text-slate-700'" @click="tab=t.id">{{ t.name }}</button>
            <button type="button" class="px-3 py-2 text-indigo-600 text-sm font-semibold" :disabled="busy" @click="reload">Muat ulang</button>
        </div>
        <div v-if="mode==='settings'||tab==='cut'||tab==='reserve'">
            <ProductionModelPicker v-model="modelId" :models="selectableModels" :disabled="busy||!!pending" />
            <p v-if="mode==='production'&&!allModels.some(m=>m.combinationRecipe)" class="mt-2 text-sm text-slate-500">Belum ada model kombinasi. Atur spesifikasi melalui Pengaturan → Daftar Model Produk.</p>
        </div>
        <form v-if="mode==='settings'&&selected" @submit.prevent="saveRecipe" class="space-y-3">
            <p class="text-xs text-slate-500">Pengaturan diterapkan pada seluruh warna dari nama model dan ukuran yang dipilih, tanpa mengganti ID. Untuk ukuran lain, pilih variannya lagi.</p>
            <div class="border rounded-lg p-3 bg-slate-50 space-y-2 text-sm">
                <p class="text-xs text-slate-600">Kode pola otomatis, kode lama tetap dipertahankan.</p>
                <p>Identitas potongan: <strong>{{ patternSizeLabel(recipeForm.pattern,selected.ukuran) }}</strong></p>
                <p v-if="patternConflict" class="text-amber-700 text-xs">{{ patternConflict }} Periksa stok lama sebelum menyimpan.</p>
                <div class="flex flex-wrap gap-3">
                    <button type="button" :disabled="!canWrite" class="text-indigo-600 font-semibold" @click="startNewPattern">Buat Versi Pola Baru</button>
                    <button type="button" :disabled="!canWrite" class="text-slate-600" @click="patternAdvanced=!patternAdvanced">{{ patternAdvanced?'Tutup kode manual':'Kode manual (opsional)' }}</button>
                </div>
                <label v-if="patternAdvanced" class="block text-xs">Kode pola<input v-model="recipeForm.pattern" maxlength="80" required :disabled="!canWrite" class="w-full border rounded p-2 mt-1"></label>
                <p class="text-xs text-slate-500">Ubah versi hanya ketika bentuk pola berubah. Sisa versi lama tidak dicampur dengan versi baru.</p>
            </div>
            <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label v-for="f in [{key:'mainFabric',name:'Nama bahan utama',hint:'Golden Crush'},{key:'panelName',name:'Nama komponen',hint:'Panel tengah'},{key:'panelFabric',name:'Nama bahan kombinasi',hint:'Golden Crush'},{key:'panelColor',name:'Warna kombinasi',hint:'Cream'}]" :key="f.key" class="text-sm font-medium">{{ f.name }}<input v-model="recipeForm[f.key]" :placeholder="f.hint" maxlength="80" required :disabled="!canWrite" class="mt-1 w-full border p-2 rounded"></label>
                <label class="text-sm font-medium">Target yard kombinasi / set<input v-model.number="recipeForm.panelYard" type="number" min="0.000001" step="any" required :disabled="!canWrite" class="mt-1 w-full border p-2 rounded"></label>
            </div>
            <button type="submit" :disabled="!canWrite" class="bg-indigo-600 text-white rounded-lg px-4 py-2 font-semibold disabled:opacity-50">Simpan Spesifikasi</button>
        </form>
        <div v-if="mode==='production'&&ready&&(tab==='cut'||tab==='reserve')" class="grid grid-cols-2 sm:grid-cols-3 gap-2 text-sm">
            <p class="col-span-2 sm:col-span-3 text-xs font-semibold text-indigo-700">Identitas potongan: {{ patternSizeLabel(selected.combinationRecipe.pattern,selected.ukuran) }} · Ukuran {{ selected.ukuran }}. Stok ukuran lain tidak digunakan.</p>
            <div class="rounded-lg bg-slate-50 p-3">Potongan utama tersedia <strong class="block text-xl">{{ mainBalance }} set</strong></div>
            <div class="rounded-lg bg-slate-50 p-3">{{ selected.combinationRecipe.panelName }} {{ selected.combinationRecipe.panelColor }} tersedia <strong class="block text-xl">{{ panelBalance }} set</strong></div>
            <div class="rounded-lg bg-emerald-50 p-3">Komponen lengkap <strong class="block text-xl">{{ complete }} pcs</strong></div>
        </div>
        <form v-if="mode==='production'&&tab==='cut'&&ready" @submit.prevent="saveCut" class="space-y-3">
            <label class="block text-sm font-medium">Jenis potongan<select v-model="role" :disabled="!canWrite" class="w-full border p-2 rounded mt-1"><option value="main">Badan utama — {{ selected.warna }}</option><option value="panel">{{ selected.combinationRecipe.panelName }} — {{ selected.combinationRecipe.panelColor }}</option></select></label>
            <label class="block text-sm font-medium">Gulungan / batch kain sumber<select v-model="fabricId" required :disabled="!canWrite" class="w-full border p-2 rounded mt-1"><option value="">Pilih kain yang sesuai</option><option v-for="f in matchingFabric" :key="f.id" :value="f.id">{{ f.kodeKain }} · {{ f.namaKain }} · {{ f.warna }} · {{ f.sisaYard }} yard</option></select></label>
            <p v-if="!matchingFabric.length" class="text-xs text-slate-500">Tidak ada kain aktif dengan nama bahan dan warna yang cocok. Periksa Gudang Kain dan spesifikasi model.</p>
            <div class="grid sm:grid-cols-2 gap-3">
                <label class="text-sm font-medium">Yard benar-benar dipotong<input v-model.number="cutYard" type="number" step="any" min="0.000001" :max="chosenFabric?.sisaYard" required :disabled="!canWrite" class="w-full border rounded p-2 mt-1"></label>
                <label class="text-sm font-medium">Hasil potong layak pakai (set)<input v-model.number="cutQty" type="number" min="1" step="1" required :disabled="!canWrite" class="w-full border rounded p-2 mt-1"></label>
            </div>
            <p class="text-xs text-slate-500">Target kebutuhan {{ role==='main'?selected.yardPerModel:selected.combinationRecipe.panelYard }} yard/set. Catat hasil aktual, termasuk jika potongan kurang dari target.</p>
            <button type="submit" :disabled="!canWrite||!fabricId" class="bg-indigo-600 text-white rounded-lg px-4 py-2 font-semibold disabled:opacity-50">Simpan Hasil Potong</button>
        </form>
        <form v-if="mode==='production'&&tab==='reserve'&&ready" @submit.prevent="reserve" class="space-y-3">
            <label class="block text-sm font-medium">Produk jadi di inventaris<select v-model="productId" required :disabled="!canWrite" class="w-full border rounded p-2 mt-1"><option value="">Pilih produk</option><option v-for="p in products" :key="p.id" :value="p.id">{{ p.nama }} · {{ selected.warna }} · {{ selected.ukuran }} · stok {{ p.stock }}</option></select></label>
            <p v-if="!products.length" class="text-sm text-slate-500">Tambahkan varian di Inventaris terlebih dahulu jika belum ada produk yang cocok.</p>
            <div class="grid sm:grid-cols-3 gap-3">
                <label class="text-sm font-medium">Jumlah baju untuk dijahit<input v-model.number="batchQty" type="number" min="1" step="1" required :disabled="!canWrite" class="w-full border rounded p-2 mt-1"></label>
                <label class="text-sm font-medium">Jenis jasa<select v-model="serviceType" :disabled="!canWrite" class="w-full border rounded p-2 mt-1"><option value="pemaklun">Pemaklun</option><option value="penjahit">Penjahit</option></select></label>
                <label class="text-sm font-medium">Nama pemaklun / penjahit<input v-model="worker" maxlength="120" required :disabled="!canWrite" class="w-full border rounded p-2 mt-1"></label>
            </div>
            <div class="text-sm bg-slate-50 rounded p-3">Kurang badan utama: <strong>{{ Math.max(0,(Number(batchQty)||0)-mainBalance) }} set</strong> · Kurang panel: <strong>{{ Math.max(0,(Number(batchQty)||0)-panelBalance) }} set</strong>. Sisa potongan tetap di stok.</div>
            <section class="border rounded-lg p-3 text-sm space-y-2">
                <h4 class="font-bold">Ringkasan Biaya Baris Ini — estimasi FIFO</h4>
                <p>Komponen otomatis: {{ selected.combinationRecipe.panelName }} — {{ selected.combinationRecipe.panelColor }} — {{ selected.ukuran }}</p>
                <div class="flex justify-between"><span>Modal potongan utama tersedia</span><strong>{{ mainPreview ? money(mainPreview.cost) : '—' }}</strong></div>
                <div class="flex justify-between"><span>Modal potongan kombinasi tersedia</span><strong>{{ panelPreview ? money(panelPreview.cost) : '—' }}</strong></div>
                <details v-if="mainPreview || panelPreview"><summary class="text-indigo-600 cursor-pointer">Rincian lot yang diperkirakan dipakai</summary><p v-for="a in [...(mainPreview?.rows||[]),...(panelPreview?.rows||[])]" :key="a.id">{{ a.source }} · {{ a.qty }} set · {{ money(a.cost) }}</p></details>
                <p v-if="materialPreview===null" class="text-amber-700">Isi jumlah dan lengkapi semua potongan sebelum total biaya dapat dihitung.</p>
                <template v-else>
                    <div class="flex justify-between"><span>Total modal bahan</span><strong>{{ money(materialPreview) }}</strong></div>
                    <div class="flex justify-between"><span>Estimasi jasa</span><strong>{{ money(laborPreview) }}</strong></div>
                    <div class="flex justify-between"><span>Estimasi total sebelum aksesori</span><strong>{{ money(materialPreview+laborPreview) }}</strong></div>
                    <div class="flex justify-between border-t pt-2"><strong>Estimasi HPP sebelum aksesori</strong><strong>{{ money((materialPreview+laborPreview)/Number(batchQty)) }}/pcs</strong></div>
                </template>
                <p class="text-xs text-slate-500">Sisa potongan tidak dibebankan ke batch. Harga aktual dikunci saat server mengalokasikan lot; HPP final baru dihitung setelah QC.</p>
            </section>
            <button v-if="batchQty>complete" type="button" class="text-indigo-600 font-semibold text-sm" @click="tab='cut'">Catat kekurangan potongan →</button>
            <button type="submit" :disabled="!canWrite||!productId||!batchQty||batchQty>complete" class="bg-indigo-600 text-white rounded-lg px-4 py-2 font-semibold disabled:opacity-50">Alokasikan &amp; Buat Batch Jahit</button>
        </form>
        <div v-if="mode==='production'&&tab==='stock'" class="space-y-2">
            <div class="font-semibold">Saldo potongan aktif: {{ data.lots.reduce((n,l)=>n+l.remaining,0) }} set · {{ money(lotValue) }}</div>
            <p class="text-xs text-slate-500">Setiap lot membawa biaya dan sumber gulungan sendiri. Lot dengan saldo nol disembunyikan.</p>
            <div v-if="!data.lots.length" class="text-sm text-slate-500">Belum ada stok potongan.</div>
            <div v-for="l in data.lots" :key="l.id" class="border rounded-lg p-3 text-sm flex flex-wrap justify-between gap-2">
                <div><strong>{{ l.model }} — {{ l.component }} — {{ l.color }} — {{ l.size }}</strong><p class="text-xs text-slate-500">{{ l.fabric }} · {{ patternSizeLabel(l.pattern,l.size) }} · Gulungan {{ l.sourceCode }} · {{ l.yard }} yard</p></div>
                <div class="text-right"><strong>{{ l.remaining }} / {{ l.qty }} set</strong><p>{{ money(l.costRemaining) }}</p><button v-if="l.remaining===l.qty&&l.costRemaining===l.cost" type="button" :disabled="!canWrite" class="text-xs text-red-600" @click="write({action:'reverseCut',lotId:l.id},'Koreksi salah input saja: pastikan kain fisik sebenarnya belum dipotong. Kembalikan yard ke sumber kain?')">Koreksi salah input</button></div>
            </div>
        </div>
        <div v-if="mode==='production'&&tab==='batches'" class="space-y-3">
            <div class="grid grid-cols-2 gap-2"><div class="bg-slate-50 p-3 rounded text-sm">Dalam proses <strong class="block">{{ activeBatches.reduce((n,b)=>n+b.qty,0) }} pcs</strong></div><div class="bg-slate-50 p-3 rounded text-sm">Modal bahan dalam proses <strong class="block">{{ money(activeBatches.reduce((n,b)=>n+b.materialCost,0)) }}</strong></div></div>
            <h4 class="font-bold">Batch aktif</h4><p v-if="!activeBatches.length" class="text-sm text-slate-500">Belum ada batch aktif.</p>
            <article v-for="b in activeBatches" :key="b.id" class="border p-3 rounded-lg text-sm space-y-2">
                <strong>{{ b.model }} — {{ b.color }} — {{ b.size }}</strong><p>{{ b.qty }} pcs · {{ b.worker }} · {{ money(b.materialCost) }} modal bahan</p>
                <details><summary class="text-indigo-600 cursor-pointer">Sumber potongan</summary><p v-for="a in b.allocations" :key="a.lotId">{{ a.role==='main'?'Utama':'Kombinasi' }} · {{ a.sourceCode }} · {{ a.qty }} set · {{ money(a.cost) }}</p></details>
                <div class="flex flex-wrap gap-2"><button type="button" :disabled="!canWrite" class="bg-indigo-600 text-white rounded px-3 py-2" @click="openQc(b)">Terima Hasil QC</button><button type="button" :disabled="!canWrite" class="text-red-600 px-2" @click="write({action:'cancel',batchId:b.id},'Batalkan batch hanya jika belum dijahit dan seluruh potongan masih utuh. Kembalikan semua potongan?')">Batalkan Batch</button></div>
            </article>
            <form v-if="qc" @submit.prevent="finish" class="border border-indigo-200 rounded-lg p-3 space-y-3">
                <h4 class="font-bold">Penerimaan hasil QC — {{ qc.qty }} pcs dialokasikan</h4>
                <label class="block text-sm">Lolos QC (pcs)<input v-model.number="qc.good" type="number" min="0" :max="qc.qty" step="1" required :disabled="!canWrite" class="w-full border rounded p-2"></label>
                <p class="text-sm">Tidak lolos QC: {{ qc.qty-(Number(qc.good)||0) }} pcs. Konfirmasi hanya jika seluruh batch sudah selesai diperiksa.</p>
                <label class="block text-sm">Total biaya jasa aktual (Rp)<input v-model.number="qc.labor" type="number" min="0" step="1" required :disabled="!canWrite" class="w-full border rounded p-2"></label>
                <label class="block text-sm">Total aksesori / biaya tambahan aktual (Rp)<input v-model.number="qc.accessories" type="number" min="0" step="1" required :disabled="!canWrite" class="w-full border rounded p-2"></label>
                <div class="rounded bg-slate-50 border p-3 text-sm space-y-1">
                    <div class="flex justify-between"><span>Modal bahan dialokasikan</span><strong>{{ money(qc.materialCost) }}</strong></div>
                    <div class="flex justify-between"><span>Total biaya aktual</span><strong>{{ money(qcTotal) }}</strong></div>
                    <div class="flex justify-between"><strong>HPP hasil QC / pcs</strong><strong>{{ Number(qc.good)>0 ? money(qcTotal/Number(qc.good)) : 'Tidak tersedia' }}</strong></div>
                </div>
                <div class="flex gap-2"><button type="button" :disabled="busy||!!pending" class="text-slate-600" @click="qc=null">Batal</button><button type="submit" :disabled="!canWrite" class="bg-emerald-600 text-white rounded px-3 py-2">Konfirmasi &amp; Masuk Inventaris</button></div>
            </form>
            <h4 class="font-bold">Riwayat batch terbaru (maksimal 60 terbaru + batch aktif)</h4>
            <p v-if="!history.length" class="text-sm text-slate-500">Belum ada riwayat.</p>
            <article v-for="b in history" :key="b.id" class="border rounded-lg p-3 text-sm">
                <strong>{{ b.model }} — {{ b.color }} — {{ b.size }}</strong><p>{{ new Date(b.createdMs).toLocaleDateString('id-ID') }} · {{ b.status==='finished'?'Selesai':'Dibatalkan' }}</p>
                <template v-if="b.status==='finished'"><p>Lolos {{ b.good }} pcs · tidak lolos {{ b.reject }} pcs · Total modal {{ money(b.totalCost) }}</p><p class="font-bold">HPP aktual: {{ b.hpp===null?'Tidak ada produk lolos QC':money(b.hpp)+'/pcs' }}</p></template>
                <details><summary class="text-indigo-600 cursor-pointer">Rincian potongan</summary><p v-for="a in b.allocations" :key="a.lotId">{{ a.role==='main'?'Utama':'Kombinasi' }} · {{ a.sourceCode }} · {{ a.qty }} set · {{ money(a.cost) }}</p></details>
            </article>
        </div>
    </div>
</section>
</template>
