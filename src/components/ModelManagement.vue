<template>
<section class="model-workspace">
  <div class="metrics"><div><small>Model aktif</small><strong>{{groups.length}}</strong></div><div><small>Total varian</small><strong>{{active.length}}</strong></div><div><small>Warna model dipilih</small><strong>{{colors.length}}</strong></div><div><small>Ukuran model dipilih</small><strong>{{sizes.length}}</strong></div></div>
  <div class="panel">
    <div class="heading"><div><h4>Kelola model terdaftar</h4><p>Pilih model terlebih dahulu untuk menambah varian atau memperbarui biaya produksi.</p></div><span class="sync" :class="ready?'ok':''">{{ready?'Terhubung ke server':error||'Memuat data server…'}}</span></div>
    <div class="model-tabs"><button v-for="g in groups" :key="g.key" type="button" :disabled="busy||specBusy||parentBusy" :class="name===g.key?'chosen':'secondary'" @click="name=g.key">{{g.label}} <small>{{g.count}}</small></button></div>
    <div v-if="name" class="heading actions"><div><h4>{{label}}</h4><p>{{group.length}} varian · {{colors.length}} warna · {{sizes.length}} ukuran</p></div><div class="buttons"><button class="secondary" type="button" :disabled="!canWrite" @click="renameKind='model';renameDraft=label;mode='rename'">Edit nama model</button>
<button class="secondary" type="button" :disabled="!canWrite||!colors.length" @click="renameKind='color';oldColor=colors[0];renameDraft=oldColor;mode='rename'">Edit warna</button>
<button class="secondary" type="button" :disabled="!canWrite" @click="saveRename('sync')">Sinkronkan inventaris</button><button class="primary" type="button" :disabled="!canWrite" @click="openAdd">+ Tambah warna / ukuran</button><button class="secondary" type="button" :disabled="!canWrite" @click="mode=mode==='cost'?'':'cost'">Ubah biaya massal</button><button class="secondary" type="button" :disabled="!canWrite" @click="openAmpar">Ubah ampar massal</button><button class="secondary" type="button" :disabled="!canWrite" @click="mode=mode==='spec'?'':'spec'">Atur Spesifikasi</button></div></div>
  </div>
  <div v-if="name && mode==='rename'" class="panel">
    <label class="field-label"><select v-if="renameKind==='color'" aria-label="Warna lama" v-model="oldColor" class="field" :disabled="busy" @change="renameDraft=oldColor"><option v-for="c in colors" :key="c" :value="c">{{c}}</option></select>{{renameKind==='color'?'Warna baru':'Nama baru'}} untuk {{label}}<input v-model="renameDraft" class="field" maxlength="100" :disabled="busy" @keydown.enter.prevent="saveRename()" /></label>
    <p>Berlaku untuk {{renameRows.length}} varian termasuk inventaris, potongan dan batch berjalan. SKU dan batch selesai tetap sama.</p>
    <div class="buttons"><button type="button" class="primary" :disabled="!canWrite||!renameDraft.trim()" @click="saveRename()">Simpan perubahan</button><button type="button" class="secondary" :disabled="busy" @click="mode=''">Batal</button></div>
  </div>
  <p v-if="notice" role="status" class="notice" :class="failed?'bad':'ok'">{{notice}}</p>
  <div v-if="mode==='spec' && name" :key="name" class="panel"><CombinationProduction mode="settings" :settings-model-name="name" :user-id="userId" :subscription-active="subscriptionActive && ready && !parentBusy" :models="group" @changed="$emit('recipe-changed',$event)" @busy-change="specBusy=$event" @close="mode=''" /><slot name="legacy" :group="group" :label="label" /></div>
  <div v-if="mode==='add'" :key="name+'-add'" class="panel">
    <div class="heading"><div><h4>Tambah varian — {{label}}</h4><p>Pilih warna tujuan, lalu ukuran. Spesifikasi awal disalin dari varian yang sudah ada dan dapat disesuaikan sebelum disimpan.</p></div><button type="button" class="secondary" :disabled="busy" @click="mode=''">Tutup</button></div>
    <div class="subheading">1. Pilih warna</div><div class="buttons"><button type="button" class="secondary" :disabled="busy" @click="addColors=[...colors]">Semua warna terdaftar</button><button type="button" class="secondary" :disabled="busy" @click="addColors=[];newColors=''">Kosongkan warna</button></div>
    <div class="chips"><label v-for="c in colors" :key="c"><input type="checkbox" v-model="addColors" :value="c" :disabled="busy"> {{c}}</label></div>
    <label class="field-label">Warna baru (pisahkan dengan koma)<input v-model="newColors" class="field" placeholder="Contoh: Blush Pink, Vanilla" :disabled="busy"></label>
    <div class="target-preview" aria-live="polite"><strong>Warna tujuan ({{inputColors.length}})</strong><div v-if="inputColors.length" class="target-chips"><span v-for="c in inputColors" :key="modelNorm(c)" class="target-chip">{{c}} <small v-if="!colors.some(x=>modelNorm(x)===modelNorm(c))">Baru</small></span></div><p v-else class="muted">Pilih warna terdaftar atau ketik warna baru. Warna yang diketik langsung masuk ke daftar tujuan.</p></div>
    <div class="subheading">2. Pilih ukuran &amp; spesifikasi</div>
    <div class="buttons"><button type="button" class="secondary" :disabled="busy" @click="addAllSizes">Semua ukuran terdaftar</button><button type="button" class="secondary" :disabled="busy||!addSizes.length" @click="addSizes=[]">Kosongkan ukuran</button><button v-for="s in sizes" :key="s" type="button" :disabled="busy" :class="hasSize(s)?'chosen':'secondary'" :aria-pressed="hasSize(s)" @click="toggleSize(s)">{{hasSize(s)?'✓':'+'}} {{s}}</button></div>
    <div class="inline"><input v-model="newSize" class="field" placeholder="Ukuran baru, misal XXL" :disabled="busy" @keydown.enter.prevent="addNewSize"><button type="button" class="secondary" :disabled="busy||!newSize.trim()" @click="addNewSize">+ Ukuran baru</button></div>
    <p v-if="addSizes.length&&!inputColors.length" class="muted">Isi warna tujuan terlebih dahulu agar varian yang akan dibuat terlihat.</p>
    <div v-for="(r,i) in addSizes" :key="r.ukuran" class="size-card">
      <div class="heading"><strong>{{label}} — {{targetColors(r.ukuran).length===1?targetColors(r.ukuran)[0]+' — ':''}}Ukuran {{r.ukuran}}</strong><button type="button" class="danger-link" :disabled="busy" @click="addSizes.splice(i,1)">Hapus</button></div>
      <div v-if="targetColors(r.ukuran).length" class="size-target"><small>Varian baru yang akan dibuat</small><div class="target-chips"><span v-for="c in targetColors(r.ukuran)" :key="modelNorm(c)" class="target-chip">{{c}} · {{r.ukuran}}</span></div></div>
      <p v-else class="muted">{{inputColors.length?'Semua warna tujuan pada ukuran ini sudah terdaftar; tidak ada varian baru.':'Belum ada warna tujuan.'}}</p>
      <p v-if="existingColors(r.ukuran).length" class="muted">Sudah terdaftar / dilewati: {{existingColors(r.ukuran).join(', ')}}</p>
      <template v-if="targetColors(r.ukuran).length">
      <details class="source-details"><summary>Ubah sumber penyalinan spesifikasi <span class="muted">(opsional)</span></summary>
        <label class="field-label">Salin ampar, jasa dan cutting dari<select class="field" :value="r.sourceId" :disabled="busy" @change="setSource(i,$event.target.value)"><option v-for="m in sources(r.ukuran)" :key="m.id" :value="m.id">{{m.namaModel}} · {{m.warna}} · {{m.ukuran}} · {{hasCombinationRecipe(m)?'Kombinasi':'Bahan tunggal'}}</option></select></label>
        <p class="muted">Warna sumber hanya untuk menyalin angka, tidak mengubah warna tujuan. Mengganti sumber mempertahankan biaya proses lain yang sudah diisi.</p>
      </details>
      <p class="muted">{{sizes.some(s=>modelNorm(s)===modelNorm(r.ukuran))?'Periksa ampar dan biaya sebelum menyimpan. Angka berlaku untuk seluruh warna baru pada ukuran ini.':'Ukuran baru: isi panjang ampar aktual sebelum menyimpan.'}}</p>
      <p v-if="r.biayaProsesLainnya===''" class="muted">Tarif proses lain belum pasti. Isi sesuai ukuran {{r.ukuran}}, termasuk 0 jika gratis.</p>
      <div class="fields"><label class="field-label">{{isCombo(r)?'Ampar utama (cm)':'Panjang ampar (cm)'}}<input v-model="r.amparCm" type="number" min="0.01" step="any" class="field" :disabled="busy"></label><label v-if="isCombo(r)" class="field-label">Ampar panel (cm)<input v-model="r.panelCm" type="number" min="0.01" step="any" class="field" :disabled="busy"></label><label v-for="f in costFields" :key="f.key" class="field-label">{{f.label}} (Rp)<input v-model="r[f.key]" type="text" inputmode="numeric" class="field" :disabled="busy"></label></div>
      </template>
    </div>
    <div class="review" aria-live="polite"><strong>{{targetVariants.length}} varian baru · {{skippedCount}} sudah terdaftar</strong><p v-if="!inputColors.length||!addSizes.length" class="muted">Pilih warna dan ukuran untuk melanjutkan.</p><p v-else-if="addPlan.error" class="bad">{{addPlan.error}}</p><div v-if="targetVariants.length" class="preview-list target-list"><div v-for="r in targetVariants" :key="modelKey(r)">{{r.namaModel}} · {{r.warna}} · {{r.ukuran}}</div></div><p class="muted">Hanya master model. Stok, SKU inventaris, HPP dan transaksi lama tidak diubah.</p></div>
    <div class="footer"><button type="button" class="secondary" :disabled="busy" @click="mode=''">Batal</button><button type="button" class="primary" :disabled="!canWrite||!addPlan.fresh.length||!!addPlan.error" @click="saveAdd">{{busy?'Menyimpan…':'Simpan '+addPlan.fresh.length+' varian baru'}}</button></div>
  </div>
  <div v-if="name && mode!=='add' && mode!=='spec'" class="panel">
    <div class="heading"><div><h4>Daftar varian {{label}}</h4><p>Filter warna dan ukuran berlaku juga untuk perubahan biaya dan ampar massal.</p></div><span>{{filtered.length}} varian</span></div>
    <div class="fields filters"><label class="field-label">Warna<select v-model="color" class="field" :disabled="busy"><option value="">Semua warna</option><option v-for="c in colors" :key="c">{{c}}</option></select></label><label class="field-label">Ukuran<select v-model="size" class="field" :disabled="busy"><option value="">Semua ukuran</option><option v-for="s in sizes" :key="s">{{s}}</option></select></label><label class="field-label">Cari varian<input v-model="search" class="field" placeholder="Warna atau ukuran" :disabled="busy"></label></div>
    <div v-if="mode==='cost'" class="cost-panel">
      <div class="heading"><div><h4>Perbarui biaya produksi</h4><p>Isi hanya tarif yang ingin diubah. Kosong berarti tetap.</p></div><button type="button" class="secondary" :disabled="busy" @click="mode=''">Tutup</button></div>
      <div class="buttons"><button type="button" class="secondary" :disabled="busy||!filtered.length" @click="selected=filtered.map(m=>m.id)">Pilih semua {{filtered.length}} hasil filter</button><button type="button" class="secondary" :disabled="busy" @click="selected=[]">Kosongkan pilihan</button></div>
      <div class="fields"><label v-for="f in costFields" :key="f.key" class="field-label">{{f.label}} baru (Rp)<input v-model="patch[f.key]" type="text" inputmode="numeric" placeholder="Tidak diubah" class="field" :disabled="busy"></label></div>
      <div class="review"><strong>{{targets.length}} varian dipilih</strong><p>{{label}} · {{color||'Semua warna'}} · {{size||'Semua ukuran'}}</p><p v-if="costError" class="bad">{{costError}}</p><p v-for="f in changedFields" :key="f.key" class="muted">{{f.label}}: {{oldRange(f.key)}} → {{money(parsedPatch[f.key])}}</p><p class="muted">Centang varian di tabel. Pilihan dan input direset saat filter berubah. Tarif berlaku untuk batch baru; tidak menghitung ulang HPP inventaris.</p></div>
      <div class="footer"><button type="button" class="primary" :disabled="!canWrite||!targets.length||!changedFields.length||!!costError" @click="saveCosts">{{busy?'Menyimpan…':'Simpan biaya '+targets.length+' varian'}}</button></div>
    </div>
    <div v-if="mode==='ampar'" class="cost-panel">
      <div class="heading"><div><h4>Ubah panjang ampar — {{label}}</h4><p>Pilih varian dengan filter atau checkbox. Masukkan panjang baru per ukuran dalam cm; kolom kosong tidak diubah.</p></div><button type="button" class="secondary" :disabled="busy" @click="mode=''">Tutup</button></div>
      <div class="buttons"><button type="button" class="secondary" :disabled="busy||!filtered.length" @click="selected=filtered.map(m=>m.id)">Pilih semua {{filtered.length}} hasil filter</button><button type="button" class="secondary" :disabled="busy" @click="selected=[]">Kosongkan pilihan</button></div>
      <div class="table-wrap"><table><thead><tr><th>Ukuran</th><th>Varian dipilih</th><th>Ampar saat ini</th><th>Ampar baru (cm)</th><th v-if="amparHasPanel">Panel saat ini</th><th v-if="amparHasPanel">Panel baru (cm)</th></tr></thead><tbody><tr v-for="g in amparGroups" :key="g.key"><td><strong>{{g.size}}</strong></td><td>{{g.rows.length}}</td><td>{{amparRange(g.rows,false)}}</td><td><input :value="amparDraft[g.key]?.main??''" @input="setAmpar(g.key,'main',$event.target.value)" type="number" min="0.01" max="90000" step="any" placeholder="Tidak diubah" class="field" :disabled="busy"></td><td v-if="amparHasPanel">{{g.panel?amparRange(g.rows,true):'—'}}</td><td v-if="amparHasPanel"><input v-if="g.panel" :value="amparDraft[g.key]?.panel??''" @input="setAmpar(g.key,'panel',$event.target.value)" type="number" min="0.01" max="90000" step="any" placeholder="Tidak diubah" class="field" :disabled="busy"><span v-else>—</span></td></tr></tbody></table></div>
      <div class="review"><strong>{{targets.length}} varian dipilih · {{amparChangedCount}} varian akan diubah</strong><p v-if="amparError" class="bad">{{amparError}}</p><p class="muted">Konversi otomatis 1 yard = 90 cm. Tarif jahit, cutting, maklun dan proses lain tidak berubah. Untuk panel bersama, pilih semua warna yang memakai pola yang sama. Mode koreksi sementara aktif untuk semua model dan ukuran. Setiap penyimpanan menyesuaikan catatan produksi yang memenuhi syarat berdasarkan selisih terakhir.</p></div>
      <div class="review"><strong>Mode koreksi sementara aktif</strong><small class="block muted">Berlaku untuk semua model dan ukuran, termasuk koreksi berulang. Stok kain dan modal batch berjalan dihitung dari selisih terakhir. Hasil QC selesai dan pemakaian terukur tetap dilindungi.</small></div><p v-if="failed&&notice" role="alert" class="bad">{{notice}}</p><div class="footer"><button type="button" class="primary" :disabled="!canWrite||!amparChangedCount||!!amparError" @click="saveAmpar">{{busy?'Menyimpan…':'Simpan ampar '+amparChangedCount+' varian'}}</button></div>
    </div>
    <div class="table-wrap"><table><thead><tr><th v-if="mode==='cost'||mode==='ampar'">Pilih</th><th>Warna</th><th>Ukuran</th><th>Ampar (cm)</th><th v-for="f in costFields" :key="f.key">{{f.label}}</th><th>Aksi</th></tr></thead><tbody><tr v-for="m in visible" :key="m.id" :class="(mode==='cost'||mode==='ampar')&&selected.includes(m.id)?'selected-row':''"><td v-if="mode==='cost'||mode==='ampar'"><input type="checkbox" v-model="selected" :value="m.id" :disabled="busy"></td><td>{{m.warna||'—'}}</td><td><strong>{{m.ukuran||'—'}}</strong></td><td>{{ampar(m.amparCm,m.yardPerModel)}}<small v-if="hasCombinationRecipe(m)" class="block">Panel: {{ampar(m.combinationRecipe.panelCm,m.combinationRecipe.panelYard)}}</small></td><td v-for="f in costFields" :key="f.key">{{m[f.key]==null?'Belum diatur':money(m[f.key])}}</td><td><button type="button" class="link" :disabled="!canWrite" @click="$emit('edit',m,group)">Edit</button><button type="button" class="danger-link" :disabled="!canWrite" @click="$emit('remove',m.id)">Hapus</button></td></tr><tr v-if="!visible.length"><td :colspan="(mode==='cost'||mode==='ampar')?9:8">Tidak ada varian yang cocok.</td></tr></tbody></table></div>
    <div class="heading pagination"><small>{{filtered.length}} varian · Halaman {{page}} / {{pageCount}}</small><div class="buttons"><button type="button" class="secondary" :disabled="page<=1||busy" @click="page--">Sebelumnya</button><button type="button" class="secondary" :disabled="page>=pageCount||busy" @click="page++">Berikutnya</button></div></div>
  </div>
</section>
</template>
<script setup>
/* global defineProps, defineEmits */
import {computed,ref,watch,onUnmounted} from 'vue';
import CombinationProduction from './CombinationProduction.vue';
import {db,auth} from '../firebase.js';
import {doc,collection,onSnapshot,runTransaction,getDocFromServer} from 'firebase/firestore';
import {modelNorm,modelKey,activeModel,modelScope,ratePatch,applyRatePatch,verifyRatePlans,newSizeTemplate,sizeTemplate,buildExistingVariants,hasCombinationRecipe,amparPatch,applyAmparPatch} from '../model-management.js';
import {resolvePattern} from '../combination-pattern.js';
import {verifiedAmpar,legacyAmpar} from '../production-form.js';
const props=defineProps({userId:{type:String,default:''},subscriptionActive:{type:Boolean,default:false},parentBusy:{type:Boolean,default:false}});
const emit=defineEmits(['edit','remove','changed','recipe-changed','context-changed']);
const costFields=[{key:'hargaMaklun',label:'Maklun'},{key:'hargaJahit',label:'Jahit'},{key:'hargaCutting',label:'Cutting'},{key:'biayaProsesLainnya',label:'Proses lain'}];
const rows=ref([]),ready=ref(false),error=ref(''),busy=ref(false),notice=ref(''),failed=ref(false),name=ref(''),color=ref(''),size=ref(''),search=ref(''),mode=ref(''),selected=ref([]),patch=ref({}),page=ref(1);
const specBusy=ref(false);
const renameDraft=ref('');
const oldColor=ref(''),renameKind=ref('model');
const renameRows=computed(()=>group.value.filter(m=>renameKind.value!=='color'||modelNorm(m.warna)===modelNorm(oldColor.value)));
async function saveRename(kind=renameKind.value){
 if(!canWrite.value||!group.value.length)return;
 const uid=props.userId,from=name.value,to=renameDraft.value.trim().replace(/\s+/g,' ');
 const ids=(kind==='sync'?group.value:renameRows.value).map(m=>m.id);
 const previous=kind==='color'?oldColor.value:label.value;
 if(kind!=='sync'&&(!to||to===previous)){failed.value=true;notice.value='Masukkan nama baru.';return;}
 const summary=kind==='sync'?'Sinkronkan nama dan warna '+label.value:'Ubah '+previous+' menjadi '+to+' pada '+label.value;
 if(!window.confirm(summary+' untuk '+ids.length+' varian? Nama dan warna inventaris terkait, potongan dan batch berjalan akan mengikuti Pengaturan. SKU dan jumlah stok tetap.'))return;
 busy.value=true;notice.value='';
 try{
  const result=await amparRequest({action:'renameModel',operationId:crypto.randomUUID(),from,to,ids,kind,oldColor:oldColor.value});
  const snap=await getDocFromServer(doc(db,'settings',uid));
  if(props.userId!==uid)return;
  rows.value=snap.data().modelProduk;name.value=kind==='model'?modelNorm(to):from;mode.value='';color.value='';search.value='';
  emit('changed',{changed:'settings',rows:rows.value,syncedIds:ids});
  emit('recipe-changed',{changed:'products'});
  failed.value=false;notice.value=ids.length+' varian diperiksa. Produk inventaris terhubung: '+result.linked+'.';
 }catch(e){if(props.userId===uid){failed.value=true;notice.value=e.message;}}
 finally{busy.value=false;}
}
const amparDraft=ref({});
const addColors=ref([]),newColors=ref(''),newSize=ref(''),addSizes=ref([]);
const canWrite=computed(()=>ready.value&&!busy.value&&!specBusy.value&&!props.parentBusy&&props.subscriptionActive&&!!props.userId&&auth.currentUser?.uid===props.userId);
const active=computed(()=>rows.value.filter(activeModel));
const groups=computed(()=>{const map=new Map();for(const m of active.value){const key=modelNorm(m.namaModel);if(!map.has(key))map.set(key,{key,label:m.namaModel,count:0});map.get(key).count++;}return [...map.values()].sort((a,b)=>a.label.localeCompare(b.label,'id'));});
const label=computed(()=>groups.value.find(g=>g.key===name.value)?.label||'');
const group=computed(()=>modelScope(active.value,name.value,'',''));
const unique=(items,key)=>[...new Map(items.map(m=>String(m[key]??'').trim()).filter(Boolean).map(v=>[modelNorm(v),v])).values()];
const colors=computed(()=>unique(group.value,'warna').sort((a,b)=>a.localeCompare(b,'id')));
const sizes=computed(()=>unique(group.value,'ukuran').sort((a,b)=>{const order=['xs','s','m','l','xl','xxl','xxxl','4xl','5xl'];const ai=order.indexOf(modelNorm(a)),bi=order.indexOf(modelNorm(b));return (ai<0?99:ai)-(bi<0?99:bi)||a.localeCompare(b,'id',{numeric:true});}));
const filtered=computed(()=>modelScope(active.value,name.value,color.value,size.value).filter(m=>modelNorm([m.warna,m.ukuran,m.namaModel].join(' ')).includes(modelNorm(search.value))).sort((a,b)=>sizes.value.indexOf(a.ukuran)-sizes.value.indexOf(b.ukuran)||String(a.warna).localeCompare(String(b.warna),'id')));
const targets=computed(()=>{const ids=new Set(selected.value);return filtered.value.filter(m=>ids.has(m.id));});
const pageCount=computed(()=>Math.max(1,Math.ceil(filtered.value.length/25)));
const visible=computed(()=>filtered.value.slice((page.value-1)*25,page.value*25));
const costError=computed(()=>{try{ratePatch(patch.value);return '';}catch(e){return e.message;}});
const parsedPatch=computed(()=>{try{return ratePatch(patch.value);}catch(e){return {};}});
const changedFields=computed(()=>costFields.filter(f=>Object.prototype.hasOwnProperty.call(parsedPatch.value,f.key)));
const money=v=>'Rp '+Number(v||0).toLocaleString('id-ID');
function oldRange(k){const vals=[...new Set(targets.value.map(m=>m[k]==null?'Belum diatur':money(m[k])))];return vals.length>3?vals.slice(0,3).join(' / ')+' / lainnya':vals.join(' / ')||'—';}
function ampar(cm,yard){const v=verifiedAmpar(cm);return v!==null?v+' cm':(legacyAmpar(cm,yard)??'—')+' (periksa)';}
function resetScope(){selected.value=[];patch.value={};amparDraft.value={};page.value=1;}
watch([color,size,search,mode],resetScope,{flush:'sync'});
function resetAdd(){addColors.value=[];newColors.value='';newSize.value='';addSizes.value=[];}
watch(name,()=>{color.value='';size.value='';search.value='';mode.value='';resetScope();resetAdd();specBusy.value=false;notice.value='';},{flush:'sync'});
watch([name,mode],()=>emit('context-changed'),{flush:'sync'});
watch(groups,g=>{if(!g.some(x=>x.key===name.value))name.value=g[0]?.key||'';});
watch(filtered,list=>{const ids=new Set(list.map(m=>m.id));selected.value=selected.value.filter(id=>ids.has(id));if(page.value>pageCount.value)page.value=pageCount.value;});
let unsub=null,generation=0;
watch(()=>props.userId,uid=>{if(unsub)unsub();const g=++generation;ready.value=false;rows.value=[];name.value='';mode.value='';notice.value='';error.value='';if(!uid||auth.currentUser?.uid!==uid)return;unsub=onSnapshot(doc(db,'settings',uid),{includeMetadataChanges:true},snap=>{if(g!==generation)return;if(snap.metadata.fromCache||snap.metadata.hasPendingWrites){ready.value=false;return;}const data=snap.data()?.modelProduk??[];if(!Array.isArray(data)){error.value='Format master tidak valid.';ready.value=false;return;}rows.value=data;ready.value=true;error.value='';},e=>{if(g===generation){ready.value=false;error.value=e.message;}});},{immediate:true});
onUnmounted(()=>{generation++;if(unsub)unsub();});
function sources(s){const same=group.value.filter(m=>modelNorm(m.ukuran)===modelNorm(s));return same.length?same:group.value;}
function isCombo(r){return hasCombinationRecipe(group.value.find(m=>m.id===r.sourceId));}
function openAdd(){resetAdd();mode.value='add';}
function hasSize(s){return addSizes.value.some(r=>modelNorm(r.ukuran)===modelNorm(s));}
function toggleSize(s){const i=addSizes.value.findIndex(r=>modelNorm(r.ukuran)===modelNorm(s));if(i>=0)addSizes.value.splice(i,1);else addSize(s);}
function addSize(s){if(!s||addSizes.value.some(r=>modelNorm(r.ukuran)===modelNorm(s)))return;const choices=sources(s);if(choices.length)addSizes.value.push(newSizeTemplate(choices,s));}
function addAllSizes(){for(const s of sizes.value)addSize(s);}
function addNewSize(){const s=newSize.value.trim();if(!s||s.length>40)return;addSize(s);newSize.value='';}
function setSource(i,id){const r=addSizes.value[i],m=sources(r.ukuran).find(m=>m.id===id);if(m){const next=sizeTemplate(m,r.ukuran);if(r.biayaProsesLainnya!=='')next.biayaProsesLainnya=r.biayaProsesLainnya;addSizes.value[i]=next;}}
const inputColors=computed(()=>[...new Map([...addColors.value,...newColors.value.split(/[,;\n]+/)].map(v=>String(v??'').trim().replace(/\s+/g,' ')).filter(Boolean).map(v=>[modelNorm(v),v])).values()]);
const knownVariantKeys=computed(()=>new Set(rows.value.map(modelKey)));
function targetColors(s){return inputColors.value.filter(warna=>!knownVariantKeys.value.has(modelKey({namaModel:label.value,warna,ukuran:s})));}
function existingColors(s){return inputColors.value.filter(warna=>knownVariantKeys.value.has(modelKey({namaModel:label.value,warna,ukuran:s})));}
const targetVariants=computed(()=>addSizes.value.flatMap(r=>targetColors(r.ukuran).map(warna=>({namaModel:label.value,warna,ukuran:r.ukuran}))));
const skippedCount=computed(()=>addSizes.value.length*inputColors.value.length-targetVariants.value.length);
const addPlan=computed(()=>{try{return buildExistingVariants(rows.value,name.value,inputColors.value,addSizes.value,resolvePattern);}catch(e){return {fresh:[],skipped:0,error:e.message};}});
async function persist(plan,success,verify){
 if(!canWrite.value){failed.value=true;notice.value='Penyimpanan belum tersedia: periksa koneksi server, sesi login dan status akses. Pilihan Anda tetap tersimpan di formulir.';return;}
 const uid=props.userId;busy.value=true;notice.value='';failed.value=false;
 try{const ref=doc(db,'settings',uid);const result=await runTransaction(db,async tx=>{if(auth.currentUser?.uid!==uid)throw Error('Akun berubah.');const snap=await tx.get(ref);const live=snap.data()?.modelProduk;if(!Array.isArray(live))throw Error('Master model tidak tersedia.');const next=plan(live);tx.update(ref,{modelProduk:next});return next;});if(props.userId!==uid||auth.currentUser?.uid!==uid)return;let confirmed=result;if(verify){const snap=await getDocFromServer(doc(db,'settings',uid));confirmed=snap.data()?.modelProduk;if(!Array.isArray(confirmed))throw Error('Master model tidak tersedia saat verifikasi.');verify(confirmed);}if(props.userId!==uid||auth.currentUser?.uid!==uid)return;rows.value=confirmed;emit('changed',{changed:'settings',rows:confirmed});notice.value=success;mode.value='';resetScope();}catch(e){failed.value=true;notice.value='Penyimpanan belum terverifikasi: '+(e.message||'Kesalahan server.');}finally{busy.value=false;}
}
const amparGroups=computed(()=>sizes.value.map(size=>{const list=targets.value.filter(m=>modelNorm(m.ukuran)===modelNorm(size));return {size,key:modelNorm(size),rows:list,panel:list.length>0&&list.every(hasCombinationRecipe)};}).filter(g=>g.rows.length));
const amparHasPanel=computed(()=>amparGroups.value.some(g=>g.panel));
function amparRange(list,panel){const values=[...new Set(list.filter(m=>!panel||hasCombinationRecipe(m)).map(m=>panel?ampar(m.combinationRecipe.panelCm,m.combinationRecipe.panelYard):ampar(m.amparCm,m.yardPerModel)))];return values.join(' / ')||'—';}
function setAmpar(key,field,value){amparDraft.value={...amparDraft.value,[key]:{...amparDraft.value[key],[field]:value}};}
function openAmpar(){reconcileOnce.value=true;if(mode.value==='ampar'){mode.value='';return;}mode.value='ampar';selected.value=filtered.value.map(m=>m.id);}
const amparChangedCount=computed(()=>{try{return targets.value.filter(m=>Object.keys(amparPatch(amparDraft.value[modelNorm(m.ukuran)])).length).length;}catch{return 0;}});
const amparError=computed(()=>{try{for(const g of amparGroups.value)amparPatch(amparDraft.value[g.key]);if(amparChangedCount.value)applyAmparPatch(rows.value,targets.value,amparDraft.value);return '';}catch(e){return e.message;}});
const reconcileOnce=ref(true),reconcilePending=ref(null);
async function amparRequest(body){
 const u=auth.currentUser;if(!u||u.uid!==props.userId)throw Error('Silakan login kembali.');
 const token=await u.getIdToken();const res=await fetch('/api/combination-production',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},body:JSON.stringify(body)});
 const data=await res.json();if(!res.ok){const e=Error(data.message||'Koreksi gagal.');e.status=res.status;throw e;}return data;
}
async function saveReconciliation(){
 if(!canWrite.value)return;
 const uid=props.userId,key='fashion-os-ampar-reconcile-'+uid;
 busy.value=true;failed.value=false;notice.value='';
 try{
  let body=reconcilePending.value?.uid===uid?reconcilePending.value.body:null;
  if(!body){try{body=JSON.parse(localStorage.getItem(key)||'null');}catch(_){/* invalid cache */}}
  if(!body){
   const chosen=targets.value.flatMap(m=>{const p=amparPatch(amparDraft.value[modelNorm(m.ukuran)]);return Object.keys(p).length?[{modelId:m.id,...p}]:[];});
   const p=await amparRequest({action:'previewAmparReconciliation',rows:chosen});
   if(props.userId!==uid)return;
   const skipped=Object.entries(p.skips).filter(([k])=>k!=='unchanged').reduce((n,[,v])=>n+v,0);
   if(!window.confirm('Koreksi satu kali: '+p.variants+' varian, '+p.lots+' lot potongan, '+p.batches+' batch berjalan, '+p.sources+' sumber kain.\\nPerubahan kain terpakai: '+p.deltaYard.toLocaleString('id-ID')+' yard.\\nPerubahan modal kain: '+money(p.deltaCost)+'.\\nCatatan dilindungi/dilewati: '+skipped+' (selesai '+p.skips.finished+', terukur '+p.skips.measured+', data lama tidak lengkap '+p.skips.legacy+', sudah dikoreksi '+p.skips.corrected+').\\nPastikan ampar baru benar-benar mencerminkan pemakaian fisik. Pengeluaran pembelian tidak berubah. Lanjutkan?'))return;
   body={action:'reconcileAmparOnce',rows:chosen,cutoff:p.cutoff,stamp:p.stamp,confirmPhysical:true,operationId:crypto.randomUUID()};
   reconcilePending.value={uid,body};try{localStorage.setItem(key,JSON.stringify(body));}catch(_){/* retry in memory */}
  }else if(!window.confirm('Lanjutkan permintaan koreksi sebelumnya dengan ID yang sama?'))return;
  const result=await amparRequest(body);
  reconcilePending.value=null;try{localStorage.removeItem(key);}catch(_){/* ignore */}
  if(props.userId!==uid)return;
  const snap=await getDocFromServer(doc(db,'settings',uid));rows.value=snap.data()?.modelProduk||[];
  emit('changed',{changed:'settings',rows:rows.value});emit('recipe-changed',{changed:'fabric'});
  notice.value='Koreksi berhasil: '+result.lots+' lot, '+result.batches+' batch, '+result.sources+' sumber kain. Mode koreksi tetap aktif untuk model dan ukuran berikutnya.';reconcileOnce.value=true;mode.value='';resetScope();
 }catch(e){if(e.status>=400&&e.status<500&&e.status!==408&&e.status!==429){reconcilePending.value=null;try{localStorage.removeItem(key);}catch(_){/* ignore */}}failed.value=true;notice.value=e.message;}
 finally{busy.value=false;}
}
async function saveAmpar(){return saveReconciliation();}
async function saveCosts(){if(!canWrite.value||!targets.value.length||!changedFields.value.length)return;const picked=JSON.parse(JSON.stringify(targets.value)),changes={...parsedPatch.value};const summary=changedFields.value.map(f=>f.label+': '+money(changes[f.key])).join('\n');if(!window.confirm('Ubah biaya '+label.value+' untuk '+picked.length+' varian?\n'+(color.value||'Semua warna')+' · '+(size.value||'Semua ukuran')+'\n'+summary+'\nBiaya lain tetap.'))return;await persist(live=>applyRatePatch(live,picked,changes),picked.length+' varian berhasil diperbarui.',rows=>verifyRatePlans(rows,Object.entries(changes).map(([key,value])=>({key,value,targets:picked}))));}
async function saveAdd(){if(!canWrite.value||!addPlan.value.fresh.length)return;const targetName=name.value,cs=[...inputColors.value],ss=JSON.parse(JSON.stringify(addSizes.value)),expected=JSON.stringify(addPlan.value.fresh);let created=[];const count=addPlan.value.fresh.length;if(!window.confirm('Tambahkan '+count+' varian baru untuk '+label.value+'? Varian lama tidak diubah.\nProses lain per pcs\n'+ss.filter(r=>targetColors(r.ukuran).length).map(r=>r.ukuran+' · '+money(ratePatch(r).biayaProsesLainnya)).join('\n')))return;await persist(live=>{const plan=buildExistingVariants(live,targetName,cs,ss,resolvePattern);if(JSON.stringify(plan.fresh)!==expected)throw Error('Daftar varian berubah. Periksa ulang pratinjau.');const ids=new Set(live.map(m=>m.id));const fresh=plan.fresh.map(m=>{let id;do{id='MODEL-'+doc(collection(db,'settings')).id;}while(ids.has(id));ids.add(id);return {id,...m};});created=fresh;return [...live,...fresh];},count+' varian baru berhasil ditambahkan.',rows=>verifyRatePlans(rows,created.map(m=>({key:'biayaProsesLainnya',value:m.biayaProsesLainnya,targets:[m]}))));}
</script>
<style scoped>
.model-workspace{display:grid;gap:14px;color:#1e293b;font-size:14px}.metrics{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:8px}.metrics>div,.panel{border:1px solid #dce4ef;background:#fff;border-radius:12px;padding:14px}.metrics small,.muted,.heading p{font-size:12px;color:#64748b}.metrics strong{display:block;font-size:23px;margin-top:5px}.heading,.footer,.buttons,.inline{display:flex;align-items:center;gap:8px;flex-wrap:wrap}.heading{justify-content:space-between}.heading h4{font-weight:700;font-size:16px}.heading p{margin-top:3px}.sync{font-size:11px;color:#92400e}.ok{color:#047857}.bad,.danger-link{color:#b91c1c}.model-tabs,.chips{display:flex;flex-wrap:wrap;gap:8px;margin-top:12px}.model-tabs small{opacity:.75}.primary,.secondary,.chosen{border-radius:8px;padding:8px 12px;font-size:13px;font-weight:600}.primary,.chosen{background:#4f46e5;color:white}.secondary{background:#f1f5f9;color:#334155;border:1px solid #e2e8f0}button:disabled{opacity:.45;cursor:not-allowed}.actions{border-top:1px solid #e2e8f0;margin-top:14px;padding-top:14px}.subheading{font-weight:700;margin:16px 0 8px}.field-label{font-size:12px;font-weight:600;display:block;min-width:0}.field{width:100%;border:1px solid #cbd5e1;border-radius:8px;background:#fff;padding:8px;margin-top:4px;font-size:14px;font-weight:400;min-width:0}.chips label{border:1px solid #e2e8f0;border-radius:8px;padding:7px 9px}.chips input,td input{accent-color:#4f46e5}.inline{margin-top:8px}.inline .field{flex:1;min-width:100px}.size-card,.cost-panel,.review{border:1px solid #e2e8f0;border-radius:10px;padding:12px;margin-top:12px}.cost-panel{background:#f8fafc}.fields{display:grid;grid-template-columns:repeat(auto-fit,minmax(130px,1fr));gap:10px;margin-top:10px}.filters{grid-template-columns:repeat(3,minmax(0,1fr))}.review{background:#f8fafc}.review p{margin-top:4px}.preview-list{max-height:180px;overflow:auto;font-size:12px}.footer{justify-content:flex-end;margin-top:12px}.table-wrap{overflow:auto;margin-top:14px}table{border-collapse:collapse;width:100%;font-size:12px}th,td{text-align:left;padding:10px 8px;border-bottom:1px solid #e2e8f0;white-space:nowrap}th{background:#f8fafc;color:#64748b;font-weight:600}td small{color:#64748b}.selected-row{background:#eef2ff}.link,.danger-link{font-size:12px;font-weight:600;margin-right:8px}.link{color:#4338ca}.pagination{margin-top:12px}.notice{background:#f0fdf4;padding:12px;border-radius:8px}.notice.bad{background:#fef2f2}@media(max-width:640px){.metrics{grid-template-columns:repeat(2,minmax(0,1fr))}.filters{grid-template-columns:1fr}.panel{padding:10px}}
.target-preview{margin-top:10px;padding:10px 12px;background:#f8fafc;border:1px solid #e2e8f0;border-radius:8px}.target-chips{display:flex;flex-wrap:wrap;gap:6px;margin-top:6px}.target-chip{display:inline-flex;align-items:center;gap:5px;background:#eef2ff;border:1px solid #c7d2fe;border-radius:6px;padding:5px 9px;color:#3730a3;font-size:12px;font-weight:600}.target-chip small{font-size:10px;font-weight:400;color:#475569}.size-target{margin:8px 0}.size-target>small{color:#64748b}.source-details{margin:10px 0 6px;font-size:12px}.source-details summary{cursor:pointer;color:#4338ca;font-weight:600}.source-details .field-label{margin-top:8px}.target-list{margin-top:8px;display:grid;gap:5px}.target-list>div{background:#fff;border:1px solid #e2e8f0;border-radius:6px;padding:7px 9px}
</style>
