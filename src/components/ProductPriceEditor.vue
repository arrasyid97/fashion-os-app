<template>
<div class="space-y-4">
  <div class="rounded-xl border bg-white p-3 flex flex-wrap gap-3 items-center justify-between"><div><p class="text-sm font-semibold">Daftar model aktif · Sinkron Firebase</p><p class="text-xs" :class="ready?'text-emerald-700':'text-amber-700'">{{ready?(hppOnly?'Data produk dan model terverifikasi dari server':'Data produk, harga dan model terverifikasi dari server'):masterError||'Memeriksa data terbaru dari server…'}}</p></div><button type="button" class="choice" :disabled="busy" @click="watchMaster">Muat ulang model</button></div>
  <div class="rounded-xl border bg-white p-4"><h3 class="font-bold">Pengaturan Harga &amp; HPP</h3><div class="flex flex-wrap gap-2 mt-3"><button type="button" :class="hppOnly?'selected':'choice'" :disabled="busy" @click="editMode='hpp'">HPP saja</button><button type="button" :class="!hppOnly?'selected':'choice'" :disabled="busy" @click="editMode='all'">HPP &amp; harga jual</button></div><p class="text-sm text-slate-500 mt-2">{{hppOnly?'Isi dan simpan HPP sekarang. Harga jual dapat diatur kapan saja dan tidak akan berubah.':'Isi HPP atau harga jual sesuai kebutuhan. Tidak semua kolom wajib diisi.'}}</p><p v-if="hppOnly&&priceDraftCount" class="text-xs text-amber-700 mt-2">{{priceDraftCount}} varian memiliki perubahan harga jual sementara. Buka mode HPP &amp; harga jual untuk menyimpannya.</p></div>
  <div class="price-metrics"><div><small>Varian aktif</small><strong>{{activeProducts.length}}</strong></div><div><small>HPP belum diisi</small><strong>{{hppMissingCount}}</strong></div><div><small>Harga jual belum lengkap</small><strong>{{pricesReady?priceMissingCount:'—'}}</strong></div><div><small>Perubahan belum disimpan</small><strong>{{draftCount}}</strong></div></div>
<section class="rounded-xl border bg-white p-4">
    <h3 class="text-lg font-bold text-slate-800">{{hppOnly?'Isi HPP massal':'Isi harga massal'}}</h3>
    <p class="text-sm text-slate-500">Pilih model, warna dan ukuran. {{hppOnly?'Harga jual tidak diperlukan.':'Kolom yang dikosongkan tidak diubah. Harga jual disimpan per toko.'}}</p>
    <div class="mt-4 grid gap-3 md:grid-cols-3">
      <label class="block text-sm font-semibold">Model<select v-model="model" class="field" :disabled="busy"><option value="">Semua model</option><option v-for="m in models" :key="m.key" :value="m.key">{{m.label}}</option></select></label>
      <div><p class="text-sm font-semibold">Warna</p><div class="flex flex-wrap gap-2 mt-1"><button type="button" @click="colors=[]" :disabled="busy" :class="colors.length===0?'selected':'choice'">Semua</button><button v-for="v in availableColors" :key="v" type="button" :disabled="busy" @click="toggle(colors,v)" :class="colors.includes(v)?'selected':'choice'">{{v||'Tanpa warna'}}</button></div></div>
      <div><p class="text-sm font-semibold">Ukuran</p><div class="flex flex-wrap gap-2 mt-1"><button type="button" @click="sizes=[]" :disabled="busy" :class="sizes.length===0?'selected':'choice'">Semua</button><button v-for="v in availableSizes" :key="v" type="button" :disabled="busy" @click="sizes=nextSizeSelection(sizes,v)" :class="sizes.includes(v)?'selected':'choice'">{{v||'Tanpa ukuran'}}</button></div></div>
    </div>
    <div class="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
      <label>HPP baru (Rp)<input v-model="bulkHpp" class="field" type="number" min="0" step="1" placeholder="Tidak diubah" :disabled="busy"></label>
      <template v-if="!hppOnly"><label v-for="m in channels" :key="m.id">Harga jual {{m.name}} (Rp)<input v-model="bulkPrices[m.id]" class="field" type="number" min="0" step="1" placeholder="Tidak diubah" :disabled="busy"></label></template>
    </div>
    <div class="mt-4 flex flex-wrap items-center gap-3"><b>{{picked.length}} dari {{filtered.length}} varian dipilih</b><button type="button" class="choice" :disabled="busy||!ready||!filtered.length" @click="chooseVisible">Pilih semua hasil filter</button><button type="button" class="choice" :disabled="busy||!picked.length" @click="selectedIds=[]">Kosongkan</button><button type="button" class="primary" :disabled="!picked.length||busy||!subscriptionActive||!ready" @click="saveBulk">Terapkan ke pilihan</button></div>
    <p v-if="pickedSummary.length" class="text-xs font-semibold text-indigo-700 mt-2">Target: {{pickedSummary.join('; ')}}</p>
    <p class="text-xs text-slate-500 mt-2">Pilihan dan nilai massal dikosongkan saat filter berubah. Pilih ulang varian untuk ukuran berikutnya. Harga baru hanya berlaku untuk pencatatan pesanan berikutnya; transaksi lama tidak diubah. Centang varian pada tabel terlebih dahulu. Nilai diterapkan sebagai perubahan sementara, lalu simpan sekaligus.</p>
  </section>
  <p v-if="notice" role="status" class="rounded-lg p-3 text-sm" :class="failed?'bg-red-50 text-red-700':'bg-green-50 text-green-800'">{{notice}}</p>
  <div class="rounded-xl border bg-white p-4">
    <div class="flex items-center justify-between flex-wrap gap-2"><h3 class="font-bold">Harga &amp; HPP per varian</h3><ReportPdfButton :build="pricePdf" :disabled="busy||!inventoryReady||!pricesReady||!filtered.length" label="PDF harga tersimpan" /><div class="flex items-center gap-3"><button type="button" class="choice" @click="showHidden=!showHidden">{{showHidden?'Tutup arsip':'Model disembunyikan ('+hiddenNames.length+')'}}</button><span class="text-xs text-slate-500">{{filtered.length}} varian · {{page}}/{{pageCount}}</span></div></div>
    <p class="text-xs text-slate-500 mt-1">Hanya varian yang terhubung dengan model aktif di Pengaturan yang ditampilkan. Pilih model di atas untuk memfilter daftar.</p>
    <div v-if="showHidden" class="mt-3 rounded-lg border bg-slate-50 p-3 text-sm"><p class="font-semibold">Model disembunyikan dari Harga &amp; HPP</p><p class="text-xs text-slate-500">Tidak menghapus stok, SKU, pengaturan model maupun transaksi lama.</p><p v-if="!hiddenModelRows.length" class="mt-2 text-slate-500">Belum ada model yang disembunyikan.</p><div v-for="m in hiddenModelRows" :key="m.name" class="flex justify-between gap-2 items-center border-t mt-2 pt-2"><span>{{m.label}}</span><button type="button" class="choice" :disabled="busy||!masterReady||!subscriptionActive" @click="setHiddenModel(m.name,false)">Tampilkan kembali</button></div></div>
    <div class="mt-3 flex flex-wrap items-end gap-3"><label class="text-xs">Cari model / SKU<input v-model="search" class="field" placeholder="Cari varian" :disabled="busy"></label><label class="text-xs">Status harga<select v-model="priceStatus" class="field" :disabled="busy"><option value="all">Semua</option><option value="hpp">HPP belum diisi</option><option v-if="!hppOnly" value="price">Harga jual belum lengkap</option><option v-if="!hppOnly" value="complete">Lengkap</option></select></label><button type="button" class="choice" :disabled="busy||!ready" @click="chooseVisible">Pilih semua hasil filter</button><button type="button" class="choice" :disabled="busy" @click="selectedIds=[]">Kosongkan pilihan</button></div>
<div class="overflow-x-auto mt-3"><table class="w-full text-sm text-left"><thead><tr><th>Pilih</th><th>Model / SKU</th><th>Warna</th><th>Ukuran</th><th>HPP</th><template v-if="!hppOnly"><th v-for="m in channels" :key="m.id">Harga {{m.name}}</th></template><th>Aksi</th></tr></thead>
    <tbody><tr v-for="p in visible" :key="p.docId" :class="hasDraft(drafts[p.docId])?'draft-row':''"><td><input type="checkbox" :checked="selectedIds.includes(p.docId)" :disabled="busy" @change="toggleRow(p.docId,$event.target.checked)"></td><td>{{modelLabel(p)}}<p class="text-xs text-slate-500">{{p.sku}}</p></td><td>{{colorOf(p)}}</td><td>{{sizeOf(p)}}</td><td><input class="field w-28" type="number" min="0" step="1" :value="drafts[p.docId]?.hpp??p.hpp??''" @input="setDraft(p.docId,'hpp',$event.target.value)" :disabled="busy"><span v-if="missingHpp(p)" class="text-xs text-amber-700">Belum diisi</span></td><template v-if="!hppOnly"><td v-for="m in channels" :key="m.id"><input class="field w-28" type="number" min="0" step="1" :value="drafts[p.docId]?.prices?.[m.id]??p.hargaJual?.[m.id]??''" @input="setPriceDraft(p.docId,m.id,$event.target.value)" :disabled="busy"></td></template><td><button type="button" class="primary" :disabled="busy||!subscriptionActive||!ready||!hasDraft(drafts[p.docId])" @click="saveRow(p)">{{hppOnly?'Simpan HPP':'Simpan'}}</button><button type="button" class="ml-2 text-xs font-semibold text-slate-500" :disabled="busy||!masterReady||!subscriptionActive" @click="setHiddenModel(modelLabel(p),true)">Sembunyikan model</button></td></tr><tr v-if="!visible.length"><td :colspan="6+(hppOnly?0:channels.length)">{{masterReady?'Belum ada varian dengan model aktif yang cocok.':'Daftar belum ditampilkan sampai model terbaru terverifikasi.'}}</td></tr></tbody></table></div>
    <div class="price-savebar"><span class="text-sm font-semibold">{{draftCount}} varian belum disimpan · {{picked.length}} dipilih <span v-if="pendingOutside" class="block text-xs text-amber-700">{{pendingOutside}} perubahan sementara berada di luar filter; ikut disimpan jika memilih Simpan semua.</span></span><div class="flex gap-2 flex-wrap"><button type="button" class="choice" :disabled="busy||!draftCount" @click="discardDrafts">Buang perubahan</button><button type="button" class="primary" :disabled="busy||!draftCount||!ready||!subscriptionActive" @click="saveAllDrafts()">{{hppOnly?'Simpan semua HPP':'Simpan semua perubahan'}}</button></div></div><div class="flex justify-end gap-2 mt-3"><button class="choice" :disabled="page<=1||busy" @click="page--">Sebelumnya</button><button class="choice" :disabled="page>=pageCount||busy" @click="page++">Berikutnya</button></div>
  </div>
</div>
</template>
<script setup>
import ReportPdfButton from './ReportPdfButton.vue';
import reportsPdf from '../../server/business-reports.cjs';
/* global defineProps, defineEmits */
import {computed,ref,watch,onUnmounted} from 'vue';
import {auth,db} from '../firebase.js';
import {doc,collection,query,where,writeBatch,onSnapshot,updateDoc,arrayUnion,arrayRemove,getDocFromServer} from 'firebase/firestore';
import {activePriceProducts,priceModelName} from '../active-price-products.js';
import {pricePatch,remainingDraft} from '../price-patch.js';
import {scopedPriceRows,selectFilteredIds,nextSizeSelection,priceGroupSummary} from '../price-selection.js';
const props=defineProps({products:{type:Array,default:()=>[]},modelSettings:{type:Array,default:()=>[]},channels:{type:Array,default:()=>[]},userId:{type:String,default:''},subscriptionActive:{type:Boolean,default:false}});
const emit=defineEmits(['saved']);
const editMode=ref('hpp');
const hppOnly=computed(()=>editMode.value==='hpp');
const model=ref(''),colors=ref([]),sizes=ref([]),bulkHpp=ref(''),bulkPrices=ref({}),drafts=ref({}),busy=ref(false),notice=ref(''),failed=ref(false),page=ref(1);
const liveProducts=ref([]),livePrices=ref([]),productsReady=ref(false),pricesReady=ref(false),search=ref(''),priceStatus=ref('all'),selectedIds=ref([]);
const verifiedModels=ref([]),hiddenNames=ref([]),masterReady=ref(false),masterError=ref(''),showHidden=ref(false);
let unsubscribeMaster=null,unsubscribeProducts=null,unsubscribePrices=null,masterGeneration=0;
function watchMaster(){
    if(unsubscribeMaster)unsubscribeMaster();if(unsubscribeProducts)unsubscribeProducts();if(unsubscribePrices)unsubscribePrices();
    productsReady.value=false;pricesReady.value=false;liveProducts.value=[];livePrices.value=[];
    const generation=++masterGeneration,uid=props.userId;
    verifiedModels.value=[];hiddenNames.value=[];masterReady.value=false;masterError.value='';
    if(!uid||auth.currentUser?.uid!==uid)return;
    const onError=(kind,error)=>{if(generation!==masterGeneration)return;if(kind==='products')productsReady.value=false;else pricesReady.value=false;masterError.value='Sinkronisasi '+kind+' gagal: '+error.message;};
    unsubscribeProducts=onSnapshot(query(collection(db,'products'),where('userId','==',uid)),{includeMetadataChanges:true},snap=>{
      if(generation!==masterGeneration||snap.metadata.fromCache||snap.metadata.hasPendingWrites)return;
      liveProducts.value=snap.docs.map(d=>({...d.data(),docId:d.id,nama:d.data().product_name,warna:d.data().color,varian:d.data().variant}));productsReady.value=true;
    },error=>onError('products',error));
    unsubscribePrices=onSnapshot(query(collection(db,'product_prices'),where('userId','==',uid)),{includeMetadataChanges:true},snap=>{
      if(generation!==masterGeneration||snap.metadata.fromCache||snap.metadata.hasPendingWrites)return;
      livePrices.value=snap.docs.map(d=>({...d.data(),docId:d.id}));pricesReady.value=true;
    },error=>onError('prices',error));
    unsubscribeMaster=onSnapshot(doc(db,'settings',uid),{includeMetadataChanges:true},snapshot=>{
        if(generation!==masterGeneration||props.userId!==uid)return;
        if(snapshot.metadata.fromCache||snapshot.metadata.hasPendingWrites){masterReady.value=false;return;}
        const data=snapshot.data()||{};
        verifiedModels.value=Array.isArray(data.modelProduk)?data.modelProduk:[];
        hiddenNames.value=Array.isArray(data.priceEditorHiddenModels)?data.priceEditorHiddenModels.filter(n=>typeof n==='string'):[];
        masterError.value='';masterReady.value=true;
    },error=>{
        if(generation!==masterGeneration)return;
        masterReady.value=false;masterError.value='Daftar model terbaru tidak dapat diverifikasi: '+error.message;
    });
}
watch(()=>props.userId,()=>{drafts.value={};selectedIds.value=[];bulkHpp.value='';bulkPrices.value={};model.value='';showHidden.value=false;watchMaster();},{immediate:true});
onUnmounted(()=>{masterGeneration++;if(unsubscribeMaster)unsubscribeMaster();if(unsubscribeProducts)unsubscribeProducts();if(unsubscribePrices)unsubscribePrices();});
const modelLabel=p=>verifiedModels.value.find(m=>String(m.id)===String(p.model_id||p.modelId))?.namaModel||'Model tidak aktif';
const modelKey=p=>priceModelName(modelLabel(p));
const colorOf=p=>String(p.warna||p.color||'');
const sizeOf=p=>String(p.varian||p.variant||p.ukuran||'');
const inventoryReady=computed(()=>masterReady.value&&productsReady.value);
const ready=computed(()=>inventoryReady.value&&(hppOnly.value||pricesReady.value));
const activeProducts=computed(()=>{
 if(!inventoryReady.value)return [];
 const prices=new Map();
 for(const p of livePrices.value){const key=String(p.product_id);if(!prices.has(key))prices.set(key,{});const row=prices.get(key);if(row[p.marketplace_id]===undefined||p.docId===key+'-'+p.marketplace_id)row[p.marketplace_id]=p.price;}
 return activePriceProducts(liveProducts.value,verifiedModels.value,props.userId,hiddenNames.value).map(p=>({...p,hargaJual:prices.get(p.docId)||{}}));
});
const missingHpp=p=>!(Number(p.hpp)>0);
const missingPrice=p=>props.channels.some(c=>!(Number(p.hargaJual?.[c.id])>0));
const hppMissingCount=computed(()=>activeProducts.value.filter(missingHpp).length);
const priceMissingCount=computed(()=>activeProducts.value.filter(missingPrice).length);
const hasInput=v=>v!==undefined&&v!==null&&String(v).trim()!=='';
const hasDraft=d=>!!d&&(hasInput(d.hpp)||(!hppOnly.value&&Object.values(d.prices||{}).some(hasInput)));
const draftCount=computed(()=>Object.values(drafts.value).filter(hasDraft).length);
const priceDraftCount=computed(()=>Object.values(drafts.value).filter(d=>Object.values(d.prices||{}).some(hasInput)).length);
watch(editMode,()=>{priceStatus.value='all';});
function chooseVisible(){if(!busy.value&&ready.value)selectedIds.value=selectFilteredIds(filtered.value);}
function toggleRow(id,checked){if(busy.value||!ready.value||!filtered.value.some(p=>p.docId===id))return;selectedIds.value=checked?[...new Set([...selectedIds.value,id])]:selectedIds.value.filter(x=>x!==id);}
function applyBulkDraft(){
 try{
 if(busy.value||!ready.value||!props.subscriptionActive)return;
 const targets=scopedPriceRows(filtered.value,selectedIds.value);
 if(!targets.length)throw Error('Pilih varian pada hasil filter saat ini terlebih dahulu.');
 const {hpp,prices}=pricePatch({hpp:bulkHpp.value,prices:bulkPrices.value},props.channels,hppOnly.value);
 if(hpp===undefined&&!Object.keys(prices).length)throw Error('Isi HPP atau harga terlebih dahulu.');
 for(const p of targets){if(hpp!==undefined)setDraft(p.docId,'hpp',String(hpp));for(const [k,val] of Object.entries(prices))setPriceDraft(p.docId,k,String(val));}
 notice.value='Nilai diterapkan ke '+targets.length+' varian ('+priceGroupSummary(targets,modelLabel,sizeOf).join('; ')+'). Periksa lalu klik '+(hppOnly.value?'Simpan semua HPP':'Simpan semua perubahan')+'.';failed.value=false;
 }catch(e){notice.value=e.message;failed.value=true;}
}
const hiddenModelRows=computed(()=>hiddenNames.value.map(name=>({name,label:verifiedModels.value.find(m=>priceModelName(m.namaModel)===name)?.namaModel||name})));
const activeProductIds=computed(()=>new Set(activeProducts.value.map(p=>p.docId)));
const models=computed(()=>[...new Map(activeProducts.value.map(p=>[modelKey(p),{key:modelKey(p),label:modelLabel(p)}])).values()].sort((a,b)=>a.label.localeCompare(b.label,'id')));
const base=computed(()=>activeProducts.value.filter(p=>!model.value||modelKey(p)===model.value));
const availableColors=computed(()=>model.value?[...new Set(base.value.map(colorOf))].sort():[]);
const availableSizes=computed(()=>model.value?[...new Set(base.value.map(sizeOf))].sort():[]);
const filtered=computed(()=>base.value.filter(p=>(!colors.value.length||colors.value.includes(colorOf(p)))&&(!sizes.value.length||sizes.value.includes(sizeOf(p)))&&(!search.value||[modelLabel(p),colorOf(p),sizeOf(p),p.sku].join(' ').toLowerCase().includes(search.value.trim().toLowerCase()))&&(priceStatus.value==='all'||priceStatus.value==='hpp'&&missingHpp(p)||priceStatus.value==='price'&&missingPrice(p)||priceStatus.value==='complete'&&!missingHpp(p)&&!missingPrice(p))));
const picked=computed(()=>scopedPriceRows(filtered.value,selectedIds.value));
const pickedSummary=computed(()=>priceGroupSummary(picked.value,modelLabel,sizeOf));
const pendingOutside=computed(()=>{const ids=new Set(filtered.value.map(p=>p.docId));return Object.entries(drafts.value).filter(([id,d])=>hasDraft(d)&&!ids.has(id)).length;});
const pageCount=computed(()=>Math.max(1,Math.ceil(filtered.value.length/30)));
const visible=computed(()=>filtered.value.slice((page.value-1)*30,page.value*30));
watch(model,()=>{colors.value=[];sizes.value=[];page.value=1;});
watch(models,rows=>{if(model.value&&!rows.some(m=>m.key===model.value))model.value='';});
watch(activeProductIds,ids=>{if(!ready.value)return;selectedIds.value=selectedIds.value.filter(id=>ids.has(id));});
function resetBulkSelection(){selectedIds.value=[];bulkHpp.value='';bulkPrices.value={};page.value=1;}
watch([model,search,priceStatus,editMode],resetBulkSelection,{flush:'sync'});
watch([colors,sizes],resetBulkSelection,{deep:true,flush:'sync'});
watch(filtered,rows=>{const ids=new Set(rows.map(p=>p.docId));selectedIds.value=selectedIds.value.filter(id=>ids.has(id));});
watch(pageCount,n=>{if(page.value>n)page.value=n;});
const toggle=(list,v)=>{const i=list.indexOf(v);if(i>=0)list.splice(i,1);else list.push(v);};
function setDraft(id,key,val){if(!drafts.value[id])drafts.value[id]={prices:{}};drafts.value[id][key]=val;}
function setPriceDraft(id,channel,val){if(!drafts.value[id])drafts.value[id]={prices:{}};drafts.value[id].prices[channel]=val;}
async function setHiddenModel(value,hide){
    const uid=props.userId,name=priceModelName(value);
    if(!masterReady.value||busy.value||!props.subscriptionActive||!name||auth.currentUser?.uid!==uid)return;
    if(hide&&!window.confirm('Sembunyikan seluruh warna dan ukuran model '+value+' hanya dari halaman Harga & HPP? Stok, SKU dan transaksi tetap tersimpan.'))return;
    busy.value=true;notice.value='';failed.value=false;
    try{
        await updateDoc(doc(db,'settings',uid),{priceEditorHiddenModels:hide?arrayUnion(name):arrayRemove(name)});
        if(props.userId===uid){notice.value=hide?'Model disembunyikan dari Harga & HPP.':'Model dapat ditampilkan kembali jika masih aktif.';}
    }catch(e){if(props.userId===uid){failed.value=true;notice.value=e.message;}}
    finally{busy.value=false;}
}
async function saveBulk(){applyBulkDraft();}
function discardDrafts(){
 if(!hppOnly.value){drafts.value={};return;}
 for(const id of Object.keys(drafts.value)){const next={...drafts.value[id]};delete next.hpp;if(Object.values(next.prices||{}).some(hasInput))drafts.value[id]=next;else delete drafts.value[id];}
}
async function saveAllDrafts(ids=Object.keys(drafts.value),confirm=true){
 if(busy.value||!ready.value||!props.subscriptionActive||!props.userId||auth.currentUser?.uid!==props.userId)return;
 const onlyHpp=hppOnly.value;
 try{
 const rows=ids.filter(id=>hasDraft(drafts.value[id])).map(id=>{const p=activeProducts.value.find(x=>x.docId===id);if(!p)throw Error('Ada varian tidak aktif dalam perubahan. Muat ulang daftar.');return {p,...pricePatch(drafts.value[id],props.channels,onlyHpp)};}).filter(r=>r.hpp!==undefined||Object.keys(r.prices).length);
 if(!rows.length)throw Error(onlyHpp?'Isi HPP terlebih dahulu.':'Isi HPP atau harga jual terlebih dahulu.');
 if(confirm&&!window.confirm('Simpan '+(onlyHpp?'HPP saja':'perubahan HPP / harga jual')+' untuk '+rows.length+' varian?\n\n'+priceGroupSummary(rows.map(r=>r.p),modelLabel,sizeOf).join('\n')+'\n\nTermasuk perubahan sementara di luar filter jika ada. Kolom lain tidak diubah.'))return;
 busy.value=true;failed.value=false;notice.value='';const uid=props.userId;let saved=0;
 try{for(let i=0;i<rows.length;){const chunk=[];let writes=0;while(i<rows.length){const row=rows[i],cost=(row.hpp===undefined?0:1)+Object.keys(row.prices).length;if(cost>400)throw Error('Terlalu banyak toko.');if(writes+cost>400)break;chunk.push(row);writes+=cost;i++;}
 const latest=(await getDocFromServer(doc(db,'settings',uid))).data()||{};if(auth.currentUser?.uid!==uid||activePriceProducts(chunk.map(r=>r.p),latest.modelProduk||[],uid,latest.priceEditorHiddenModels||[]).length!==chunk.length)throw Error('Model berubah. Muat ulang.');
 const batch=writeBatch(db);for(const {p,hpp,prices} of chunk){if(hpp!==undefined)batch.update(doc(db,'products',p.docId),{hpp});for(const [mid,price] of Object.entries(prices))batch.set(doc(db,'product_prices',p.docId+'-'+mid),{product_id:p.docId,product_sku:p.sku||'',marketplace_id:mid,price,userId:uid},{merge:true});}
 await batch.commit();saved+=chunk.length;
 if(props.userId!==uid||auth.currentUser?.uid!==uid)throw Error('Akun berubah.');
 emit('saved',chunk.map(({p,hpp,prices})=>({id:p.docId,hpp,prices,sku:p.sku})));
 for(const row of chunk){const next=remainingDraft(drafts.value[row.p.docId],row);if(next)drafts.value[row.p.docId]=next;else delete drafts.value[row.p.docId];}
 const savedIds=new Set(chunk.map(row=>row.p.docId));selectedIds.value=selectedIds.value.filter(id=>!savedIds.has(id));
 }
 if(confirm){selectedIds.value=[];bulkHpp.value='';bulkPrices.value={};}
 notice.value=onlyHpp?'HPP '+saved+' varian berhasil disimpan. Harga jual tidak diubah.':saved+' varian berhasil disimpan.';
 }catch(e){throw Error((saved?saved+' varian tersimpan; sisanya belum. ':'')+e.message);}
 }catch(e){notice.value=e.message;failed.value=true;}finally{busy.value=false;}
}
async function saveRow(p){await saveAllDrafts([p.docId],false);}
function pricePdf(){
 const scope=[model.value&&models.value.find(x=>x.key===model.value)?.label,...colors.value,...sizes.value,search.value,({price:'Harga belum lengkap',hpp:'HPP belum diisi',complete:'Lengkap'})[priceStatus.value]].filter(Boolean).join(' · ')||'Semua varian aktif';
 return reportsPdf.prices(filtered.value.map(p=>({model:modelLabel(p),color:colorOf(p),size:sizeOf(p),sku:p.sku,hpp:p.hpp,hargaJual:p.hargaJual})),props.channels,scope);
}
</script>
<style scoped>
.field{display:block;width:100%;min-width:0;padding:8px;border:1px solid #cbd5e1;border-radius:8px;margin-top:4px;background:white}.choice,.selected,.primary{padding:7px 12px;border-radius:8px;font-size:.875rem;font-weight:600}.choice{background:#f1f5f9;color:#334155}.selected,.primary{background:#4f46e5;color:white}button:disabled{opacity:.45}th,td{padding:9px;border-bottom:1px solid #e2e8f0;white-space:nowrap}td .field{min-width:110px}
.price-metrics{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px}.price-metrics>div{border:1px solid #e2e8f0;background:white;border-radius:12px;padding:14px}.price-metrics small{display:block;color:#64748b;font-size:12px}.price-metrics strong{display:block;font-size:24px;margin-top:5px;color:#1e293b}.price-savebar{position:sticky;bottom:0;background:white;border-top:1px solid #e2e8f0;padding:12px 0;display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap}.draft-row{background:#eef2ff}th{background:#f8fafc}input[type=checkbox]{accent-color:#4f46e5;width:16px;height:16px}@media(max-width:640px){.price-metrics{grid-template-columns:repeat(2,minmax(0,1fr))}}
</style>
