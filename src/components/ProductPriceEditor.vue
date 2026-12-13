<template>
<div class="space-y-4">
  <div class="rounded-xl border bg-white p-3 flex flex-wrap gap-3 items-center justify-between"><div><p class="text-sm font-semibold">Daftar model aktif · Sinkron Firebase</p><p class="text-xs" :class="masterReady?'text-emerald-700':'text-amber-700'">{{masterReady?'Data master terverifikasi dari server':masterError||'Memeriksa model aktif dari server…'}}</p></div><button type="button" class="choice" :disabled="busy" @click="watchMaster">Muat ulang model</button></div>
  <section class="rounded-xl border bg-white p-4">
    <h3 class="text-lg font-bold text-slate-800">Isi harga massal</h3>
    <p class="text-sm text-slate-500">Pilih model, warna dan ukuran. Kolom harga yang dikosongkan tidak diubah. Harga jual disimpan per toko.</p>
    <div class="mt-4 grid gap-3 md:grid-cols-3">
      <label class="block text-sm font-semibold">Model<select v-model="model" class="field" :disabled="busy"><option value="">Pilih model</option><option v-for="m in models" :key="m.key" :value="m.key">{{m.label}}</option></select></label>
      <div><p class="text-sm font-semibold">Warna</p><div class="flex flex-wrap gap-2 mt-1"><button type="button" @click="colors=[]" :disabled="busy" :class="colors.length===0?'selected':'choice'">Semua</button><button v-for="v in availableColors" :key="v" type="button" :disabled="busy" @click="toggle(colors,v)" :class="colors.includes(v)?'selected':'choice'">{{v||'Tanpa warna'}}</button></div></div>
      <div><p class="text-sm font-semibold">Ukuran</p><div class="flex flex-wrap gap-2 mt-1"><button type="button" @click="sizes=[]" :disabled="busy" :class="sizes.length===0?'selected':'choice'">Semua</button><button v-for="v in availableSizes" :key="v" type="button" :disabled="busy" @click="toggle(sizes,v)" :class="sizes.includes(v)?'selected':'choice'">{{v||'Tanpa ukuran'}}</button></div></div>
    </div>
    <div class="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
      <label>HPP baru (Rp)<input v-model="bulkHpp" class="field" type="number" min="0" step="1" placeholder="Tidak diubah" :disabled="busy"></label>
      <label v-for="m in channels" :key="m.id">Harga jual {{m.name}} (Rp)<input v-model="bulkPrices[m.id]" class="field" type="number" min="0" step="1" placeholder="Tidak diubah" :disabled="busy"></label>
    </div>
    <div class="mt-4 flex flex-wrap items-center gap-3"><b>{{model?filtered.length:0}} varian akan diubah</b><button type="button" class="primary" :disabled="!model||!filtered.length||busy||!subscriptionActive" @click="saveBulk">Terapkan &amp; Simpan Massal</button></div>
    <p class="text-xs text-slate-500 mt-2">Harga baru hanya berlaku untuk pencatatan pesanan berikutnya; transaksi lama tidak diubah. Pilihan Semua berarti seluruh warna/ukuran model terpilih.</p>
  </section>
  <p v-if="notice" role="status" class="rounded-lg p-3 text-sm" :class="failed?'bg-red-50 text-red-700':'bg-green-50 text-green-800'">{{notice}}</p>
  <div class="rounded-xl border bg-white p-4">
    <div class="flex items-center justify-between flex-wrap gap-2"><h3 class="font-bold">Harga &amp; HPP per varian</h3><div class="flex items-center gap-3"><button type="button" class="choice" @click="showHidden=!showHidden">{{showHidden?'Tutup arsip':'Model disembunyikan ('+hiddenNames.length+')'}}</button><span class="text-xs text-slate-500">{{filtered.length}} varian · {{page}}/{{pageCount}}</span></div></div>
    <p class="text-xs text-slate-500 mt-1">Hanya varian yang terhubung dengan model aktif di Pengaturan yang ditampilkan. Pilih model di atas untuk memfilter daftar.</p>
    <div v-if="showHidden" class="mt-3 rounded-lg border bg-slate-50 p-3 text-sm"><p class="font-semibold">Model disembunyikan dari Harga &amp; HPP</p><p class="text-xs text-slate-500">Tidak menghapus stok, SKU, pengaturan model maupun transaksi lama.</p><p v-if="!hiddenModelRows.length" class="mt-2 text-slate-500">Belum ada model yang disembunyikan.</p><div v-for="m in hiddenModelRows" :key="m.name" class="flex justify-between gap-2 items-center border-t mt-2 pt-2"><span>{{m.label}}</span><button type="button" class="choice" :disabled="busy||!masterReady||!subscriptionActive" @click="setHiddenModel(m.name,false)">Tampilkan kembali</button></div></div>
    <div class="overflow-x-auto mt-3"><table class="w-full text-sm text-left"><thead><tr><th>Model / SKU</th><th>Warna</th><th>Ukuran</th><th>HPP</th><th v-for="m in channels" :key="m.id">Harga {{m.name}}</th><th>Aksi</th></tr></thead>
    <tbody><tr v-for="p in visible" :key="p.docId"><td>{{modelLabel(p)}}<p class="text-xs text-slate-500">{{p.sku}}</p></td><td>{{colorOf(p)}}</td><td>{{sizeOf(p)}}</td><td><input class="field w-28" type="number" min="0" step="1" :value="drafts[p.docId]?.hpp??p.hpp??''" @input="setDraft(p.docId,'hpp',$event.target.value)" :disabled="busy"></td><td v-for="m in channels" :key="m.id"><input class="field w-28" type="number" min="0" step="1" :value="drafts[p.docId]?.prices?.[m.id]??p.hargaJual?.[m.id]??''" @input="setPriceDraft(p.docId,m.id,$event.target.value)" :disabled="busy"></td><td><button type="button" class="primary" :disabled="busy||!subscriptionActive||!drafts[p.docId]" @click="saveRow(p)">Simpan</button><button type="button" class="ml-2 text-xs font-semibold text-slate-500" :disabled="busy||!masterReady||!subscriptionActive" @click="setHiddenModel(modelLabel(p),true)">Sembunyikan model</button></td></tr><tr v-if="!visible.length"><td :colspan="5+channels.length">{{masterReady?'Belum ada varian dengan model aktif yang cocok.':'Daftar belum ditampilkan sampai model terbaru terverifikasi.'}}</td></tr></tbody></table></div>
    <div class="flex justify-end gap-2 mt-3"><button class="choice" :disabled="page<=1||busy" @click="page--">Sebelumnya</button><button class="choice" :disabled="page>=pageCount||busy" @click="page++">Berikutnya</button></div>
  </div>
</div>
</template>
<script setup>
/* global defineProps, defineEmits */
import {computed,ref,watch,onUnmounted} from 'vue';
import {auth,db} from '../firebase.js';
import {doc,writeBatch,onSnapshot,updateDoc,arrayUnion,arrayRemove,getDocFromServer} from 'firebase/firestore';
import {activePriceProducts,priceModelName} from '../active-price-products.js';
const props=defineProps({products:{type:Array,default:()=>[]},modelSettings:{type:Array,default:()=>[]},channels:{type:Array,default:()=>[]},userId:{type:String,default:''},subscriptionActive:{type:Boolean,default:false}});
const emit=defineEmits(['saved']);
const model=ref(''),colors=ref([]),sizes=ref([]),bulkHpp=ref(''),bulkPrices=ref({}),drafts=ref({}),busy=ref(false),notice=ref(''),failed=ref(false),page=ref(1);
const verifiedModels=ref([]),hiddenNames=ref([]),masterReady=ref(false),masterError=ref(''),showHidden=ref(false);
let unsubscribeMaster=null,masterGeneration=0;
function watchMaster(){
    if(unsubscribeMaster)unsubscribeMaster();
    const generation=++masterGeneration,uid=props.userId;
    verifiedModels.value=[];hiddenNames.value=[];masterReady.value=false;masterError.value='';
    if(!uid||auth.currentUser?.uid!==uid)return;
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
watch(()=>props.userId,()=>{drafts.value={};model.value='';showHidden.value=false;watchMaster();},{immediate:true});
onUnmounted(()=>{masterGeneration++;if(unsubscribeMaster)unsubscribeMaster();});
const modelLabel=p=>verifiedModels.value.find(m=>String(m.id)===String(p.model_id||p.modelId))?.namaModel||'Model tidak aktif';
const modelKey=p=>String(p.model_id||p.modelId||'name:'+modelLabel(p));
const colorOf=p=>String(p.warna||p.color||'');
const sizeOf=p=>String(p.varian||p.variant||p.ukuran||'');
const activeProducts=computed(()=>masterReady.value?activePriceProducts(props.products,verifiedModels.value,props.userId,hiddenNames.value):[]);
const hiddenModelRows=computed(()=>hiddenNames.value.map(name=>({name,label:verifiedModels.value.find(m=>priceModelName(m.namaModel)===name)?.namaModel||name})));
const activeProductIds=computed(()=>new Set(activeProducts.value.map(p=>p.docId)));
const models=computed(()=>[...new Map(activeProducts.value.map(p=>[modelKey(p),{key:modelKey(p),label:modelLabel(p)}])).values()].sort((a,b)=>a.label.localeCompare(b.label,'id')));
const base=computed(()=>activeProducts.value.filter(p=>!model.value||modelKey(p)===model.value));
const availableColors=computed(()=>model.value?[...new Set(base.value.map(colorOf))].sort():[]);
const availableSizes=computed(()=>model.value?[...new Set(base.value.map(sizeOf))].sort():[]);
const filtered=computed(()=>base.value.filter(p=>(!colors.value.length||colors.value.includes(colorOf(p)))&&(!sizes.value.length||sizes.value.includes(sizeOf(p)))));
const pageCount=computed(()=>Math.max(1,Math.ceil(filtered.value.length/30)));
const visible=computed(()=>filtered.value.slice((page.value-1)*30,page.value*30));
watch(model,()=>{colors.value=[];sizes.value=[];page.value=1;});
watch(models,rows=>{if(model.value&&!rows.some(m=>m.key===model.value))model.value='';});
watch(activeProductIds,ids=>{for(const id of Object.keys(drafts.value))if(!ids.has(id))delete drafts.value[id];});
watch([colors,sizes],()=>{page.value=1;},{deep:true});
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
function parse(v){if(v===null||v===undefined||String(v).trim()==='')return undefined;const n=Number(v);if(!Number.isSafeInteger(n)||n<0)throw Error('Masukkan angka rupiah bulat, minimal nol.');return n;}
async function persist(products,hppInput,priceInputs,confirmBulk=false){
 if(busy.value||!masterReady.value||!props.subscriptionActive||!props.userId||auth.currentUser?.uid!==props.userId)return;
 notice.value='';failed.value=false;
 try{
  const hpp=parse(hppInput),prices=Object.fromEntries(Object.entries(priceInputs||{}).map(([k,v])=>[k,parse(v)]).filter(([k,v])=>v!==undefined&&props.channels.some(c=>String(c.id)===k)));
  if(hpp===undefined&&!Object.keys(prices).length)throw Error('Isi HPP atau harga jual baru terlebih dahulu.');
  const selected=products.filter(p=>p.docId&&activeProductIds.value.has(p.docId)&&(!p.userId||p.userId===props.userId));
  if(!selected.length||selected.length!==products.length)throw Error('Produk atau model sudah tidak aktif. Muat ulang daftar.');
  if(confirmBulk&&!window.confirm('Simpan perubahan pada '+selected.length+' varian? Harga transaksi lama tidak berubah.'))return;
  const uid=props.userId,per=(hpp===undefined?0:1)+Object.keys(prices).length;
  const chunkSize=Math.max(1,Math.floor(400/per));let saved=0;
  busy.value=true;
  try{
   for(let i=0;i<selected.length;i+=chunkSize){
    if(auth.currentUser?.uid!==uid)throw Error('Akun berubah. Proses dihentikan.');
    const chunk=selected.slice(i,i+chunkSize),batch=writeBatch(db),updates=[];
    const latest=(await getDocFromServer(doc(db,'settings',uid))).data()||{};
    if(auth.currentUser?.uid!==uid||!masterReady.value||activePriceProducts(chunk,latest.modelProduk||[],uid,latest.priceEditorHiddenModels||[]).length!==chunk.length)throw Error('Model berubah, disembunyikan atau sudah dihapus. Muat ulang daftar.');
    for(const p of chunk){
     if(hpp!==undefined)batch.update(doc(db,'products',p.docId),{hpp});
     for(const [mid,price] of Object.entries(prices))batch.set(doc(db,'product_prices',p.docId+'-'+mid),{product_id:p.docId,product_sku:p.sku||'',marketplace_id:mid,price,userId:uid},{merge:true});
     updates.push({id:p.docId,hpp,prices:{...prices},sku:p.sku||''});
    }
    await batch.commit();saved+=chunk.length;emit('saved',updates);
    for(const p of chunk)delete drafts.value[p.docId];
   }
   notice.value=saved+' varian berhasil disimpan.';
  }catch(e){throw Error((saved?saved+' varian sudah tersimpan; sisanya belum. ':'')+e.message);}
 }catch(e){failed.value=true;notice.value=e.message;}finally{busy.value=false;}
}
async function saveBulk(){if(!model.value)return;await persist([...filtered.value],bulkHpp.value,bulkPrices.value,true);}
async function saveRow(p){const d=drafts.value[p.docId];if(d)await persist([p],d.hpp,d.prices);}
</script>
<style scoped>
.field{display:block;width:100%;min-width:0;padding:8px;border:1px solid #cbd5e1;border-radius:8px;margin-top:4px;background:white}.choice,.selected,.primary{padding:7px 12px;border-radius:8px;font-size:.875rem;font-weight:600}.choice{background:#f1f5f9;color:#334155}.selected,.primary{background:#4f46e5;color:white}button:disabled{opacity:.45}th,td{padding:9px;border-bottom:1px solid #e2e8f0;white-space:nowrap}td .field{min-width:110px}
</style>
