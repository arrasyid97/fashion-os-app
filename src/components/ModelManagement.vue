<template>
<section class="model-workspace">
  <div class="metrics"><div><small>Model aktif</small><strong>{{groups.length}}</strong></div><div><small>Total varian</small><strong>{{active.length}}</strong></div><div><small>Warna model dipilih</small><strong>{{colors.length}}</strong></div><div><small>Ukuran model dipilih</small><strong>{{sizes.length}}</strong></div></div>
  <div class="panel">
    <div class="heading"><div><h4>Kelola model terdaftar</h4><p>Pilih model terlebih dahulu untuk menambah varian atau memperbarui biaya produksi.</p></div><span class="sync" :class="ready?'ok':''">{{ready?'Terhubung ke server':error||'Memuat data server…'}}</span></div>
    <div class="model-tabs"><button v-for="g in groups" :key="g.key" type="button" :disabled="busy||specBusy||parentBusy" :class="name===g.key?'chosen':'secondary'" @click="name=g.key">{{g.label}} <small>{{g.count}}</small></button></div>
    <div v-if="name" class="heading actions"><div><h4>{{label}}</h4><p>{{group.length}} varian · {{colors.length}} warna · {{sizes.length}} ukuran</p></div><div class="buttons"><button class="primary" type="button" :disabled="!canWrite" @click="openAdd">+ Tambah warna / ukuran</button><button class="secondary" type="button" :disabled="!canWrite" @click="mode=mode==='cost'?'':'cost'">Ubah biaya massal</button><button class="secondary" type="button" :disabled="!canWrite" @click="mode=mode==='spec'?'':'spec'">Atur Spesifikasi</button></div></div>
  </div>
  <p v-if="notice" role="status" class="notice" :class="failed?'bad':'ok'">{{notice}}</p>
  <div v-if="mode==='spec' && name" :key="name" class="panel"><CombinationProduction mode="settings" :settings-model-name="name" :user-id="userId" :subscription-active="subscriptionActive && ready && !parentBusy" :models="group" @changed="$emit('recipe-changed',$event)" @busy-change="specBusy=$event" @close="mode=''" /><slot name="legacy" :group="group" :label="label" /></div>
  <div v-if="mode==='add'" :key="name+'-add'" class="panel">
    <div class="heading"><div><h4>Tambah varian — {{label}}</h4><p>Varian lama dilewati otomatis. Acuan spesifikasi dapat dipilih per ukuran.</p></div><button type="button" class="secondary" :disabled="busy" @click="mode=''">Tutup</button></div>
    <div class="subheading">1. Pilih warna</div><div class="buttons"><button type="button" class="secondary" :disabled="busy" @click="addColors=[...colors]">Semua warna terdaftar</button><button type="button" class="secondary" :disabled="busy" @click="addColors=[]">Kosongkan</button></div>
    <div class="chips"><label v-for="c in colors" :key="c"><input type="checkbox" v-model="addColors" :value="c" :disabled="busy"> {{c}}</label></div>
    <label class="field-label">Warna baru (pisahkan dengan koma)<input v-model="newColors" class="field" placeholder="Contoh: Vanilla, Mocca" :disabled="busy"></label>
    <div class="subheading">2. Pilih ukuran &amp; spesifikasi</div>
    <div class="buttons"><button type="button" class="secondary" :disabled="busy" @click="addAllSizes">Semua ukuran terdaftar</button><button type="button" class="secondary" :disabled="busy||!addSizes.length" @click="addSizes=[]">Kosongkan ukuran</button><button v-for="s in sizes" :key="s" type="button" :disabled="busy" :class="hasSize(s)?'chosen':'secondary'" :aria-pressed="hasSize(s)" @click="toggleSize(s)">{{hasSize(s)?'✓':'+'}} {{s}}</button></div>
    <div class="inline"><input v-model="newSize" class="field" placeholder="Ukuran baru, misal XXL" :disabled="busy" @keydown.enter.prevent="addNewSize"><button type="button" class="secondary" :disabled="busy||!newSize.trim()" @click="addNewSize">+ Ukuran baru</button></div>
    <div v-for="(r,i) in addSizes" :key="r.ukuran" class="size-card">
      <div class="heading"><strong>{{label}} — Ukuran {{r.ukuran}}</strong><button type="button" class="danger-link" :disabled="busy" @click="addSizes.splice(i,1)">Hapus</button></div>
      <label class="field-label">Acuan spesifikasi<select class="field" :value="r.sourceId" :disabled="busy" @change="setSource(i,$event.target.value)"><option v-for="m in sources(r.ukuran)" :key="m.id" :value="m.id">{{m.namaModel}} · {{m.warna}} · {{m.ukuran}} · {{hasCombinationRecipe(m)?'Kombinasi':'Bahan tunggal'}}</option></select></label>
      <p class="muted">{{sizes.some(s=>modelNorm(s)===modelNorm(r.ukuran))?'Ampar dan biaya disalin dari acuan; periksa jika berbeda antarwarna.':'Ukuran baru: masukkan ampar aktual, jangan memakai ukuran lama tanpa pemeriksaan.'}}</p>
      <div class="fields"><label class="field-label">{{isCombo(r)?'Ampar utama (cm)':'Panjang ampar (cm)'}}<input v-model="r.amparCm" type="number" min="0.01" step="any" class="field" :disabled="busy"></label><label v-if="isCombo(r)" class="field-label">Ampar panel (cm)<input v-model="r.panelCm" type="number" min="0.01" step="any" class="field" :disabled="busy"></label><label v-for="f in costFields" :key="f.key" class="field-label">{{f.label}} (Rp)<input v-model="r[f.key]" type="number" min="0" step="1" class="field" :disabled="busy"></label></div>
    </div>
    <div class="review"><strong>{{addPlan.fresh.length}} varian baru · {{addPlan.skipped}} sudah ada</strong><p v-if="addPlan.error" class="muted">{{addPlan.error}}</p><details v-if="addPlan.fresh.length"><summary>Lihat daftar yang akan ditambahkan</summary><div class="preview-list"><div v-for="r in addPlan.fresh" :key="modelKey(r)">{{r.namaModel}} · {{r.warna}} · {{r.ukuran}}</div></div></details><p class="muted">Hanya master model. Stok, SKU inventaris, HPP dan transaksi lama tidak diubah.</p></div>
    <div class="footer"><button type="button" class="secondary" :disabled="busy" @click="mode=''">Batal</button><button type="button" class="primary" :disabled="!canWrite||!addPlan.fresh.length||!!addPlan.error" @click="saveAdd">{{busy?'Menyimpan…':'Simpan '+addPlan.fresh.length+' varian baru'}}</button></div>
  </div>
  <div v-if="name && mode!=='add' && mode!=='spec'" class="panel">
    <div class="heading"><div><h4>Daftar varian {{label}}</h4><p>Filter warna dan ukuran berlaku juga untuk perubahan biaya massal.</p></div><span>{{filtered.length}} varian</span></div>
    <div class="fields filters"><label class="field-label">Warna<select v-model="color" class="field" :disabled="busy"><option value="">Semua warna</option><option v-for="c in colors" :key="c">{{c}}</option></select></label><label class="field-label">Ukuran<select v-model="size" class="field" :disabled="busy"><option value="">Semua ukuran</option><option v-for="s in sizes" :key="s">{{s}}</option></select></label><label class="field-label">Cari varian<input v-model="search" class="field" placeholder="Warna atau ukuran" :disabled="busy"></label></div>
    <div v-if="mode==='cost'" class="cost-panel">
      <div class="heading"><div><h4>Perbarui biaya produksi</h4><p>Isi hanya tarif yang ingin diubah. Kosong berarti tetap.</p></div><button type="button" class="secondary" :disabled="busy" @click="mode=''">Tutup</button></div>
      <div class="buttons"><button type="button" class="secondary" :disabled="busy||!filtered.length" @click="selected=filtered.map(m=>m.id)">Pilih semua {{filtered.length}} hasil filter</button><button type="button" class="secondary" :disabled="busy" @click="selected=[]">Kosongkan pilihan</button></div>
      <div class="fields"><label v-for="f in costFields" :key="f.key" class="field-label">{{f.label}} baru (Rp)<input v-model="patch[f.key]" type="number" min="0" step="1" placeholder="Tidak diubah" class="field" :disabled="busy"></label></div>
      <div class="review"><strong>{{targets.length}} varian dipilih</strong><p>{{label}} · {{color||'Semua warna'}} · {{size||'Semua ukuran'}}</p><p v-if="costError" class="bad">{{costError}}</p><p v-for="f in changedFields" :key="f.key" class="muted">{{f.label}}: {{oldRange(f.key)}} → {{money(parsedPatch[f.key])}}</p><p class="muted">Centang varian di tabel. Pilihan dan input direset saat filter berubah. Tarif berlaku untuk batch baru; tidak menghitung ulang HPP inventaris.</p></div>
      <div class="footer"><button type="button" class="primary" :disabled="!canWrite||!targets.length||!changedFields.length||!!costError" @click="saveCosts">{{busy?'Menyimpan…':'Simpan biaya '+targets.length+' varian'}}</button></div>
    </div>
    <div class="table-wrap"><table><thead><tr><th v-if="mode==='cost'">Pilih</th><th>Warna</th><th>Ukuran</th><th>Ampar (cm)</th><th v-for="f in costFields" :key="f.key">{{f.label}}</th><th>Aksi</th></tr></thead><tbody><tr v-for="m in visible" :key="m.id" :class="mode==='cost'&&selected.includes(m.id)?'selected-row':''"><td v-if="mode==='cost'"><input type="checkbox" v-model="selected" :value="m.id" :disabled="busy"></td><td>{{m.warna||'—'}}</td><td><strong>{{m.ukuran||'—'}}</strong></td><td>{{ampar(m.amparCm,m.yardPerModel)}}<small v-if="hasCombinationRecipe(m)" class="block">Panel: {{ampar(m.combinationRecipe.panelCm,m.combinationRecipe.panelYard)}}</small></td><td v-for="f in costFields" :key="f.key">{{m[f.key]==null?'Belum diatur':money(m[f.key])}}</td><td><button type="button" class="link" :disabled="!canWrite" @click="$emit('edit',m)">Edit</button><button type="button" class="danger-link" :disabled="!canWrite" @click="$emit('remove',m.id)">Hapus</button></td></tr><tr v-if="!visible.length"><td :colspan="mode==='cost'?9:8">Tidak ada varian yang cocok.</td></tr></tbody></table></div>
    <div class="heading pagination"><small>{{filtered.length}} varian · Halaman {{page}} / {{pageCount}}</small><div class="buttons"><button type="button" class="secondary" :disabled="page<=1||busy" @click="page--">Sebelumnya</button><button type="button" class="secondary" :disabled="page>=pageCount||busy" @click="page++">Berikutnya</button></div></div>
  </div>
</section>
</template>
<script setup>
/* global defineProps, defineEmits */
import {computed,ref,watch,onUnmounted} from 'vue';
import CombinationProduction from './CombinationProduction.vue';
import {db,auth} from '../firebase.js';
import {doc,collection,onSnapshot,runTransaction} from 'firebase/firestore';
import {modelNorm,modelKey,activeModel,modelScope,ratePatch,applyRatePatch,sizeTemplate,buildExistingVariants,hasCombinationRecipe} from '../model-management.js';
import {resolvePattern} from '../combination-pattern.js';
import {verifiedAmpar,legacyAmpar} from '../production-form.js';
const props=defineProps({userId:{type:String,default:''},subscriptionActive:{type:Boolean,default:false},parentBusy:{type:Boolean,default:false}});
const emit=defineEmits(['edit','remove','changed','recipe-changed','context-changed']);
const costFields=[{key:'hargaMaklun',label:'Maklun'},{key:'hargaJahit',label:'Jahit'},{key:'hargaCutting',label:'Cutting'},{key:'biayaProsesLainnya',label:'Proses lain'}];
const rows=ref([]),ready=ref(false),error=ref(''),busy=ref(false),notice=ref(''),failed=ref(false),name=ref(''),color=ref(''),size=ref(''),search=ref(''),mode=ref(''),selected=ref([]),patch=ref({}),page=ref(1);
const specBusy=ref(false);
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
function resetScope(){selected.value=[];patch.value={};page.value=1;}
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
function addSize(s){if(!s||addSizes.value.some(r=>modelNorm(r.ukuran)===modelNorm(s)))return;const source=sources(s)[0];if(source)addSizes.value.push(sizeTemplate(source,s));}
function addAllSizes(){for(const s of sizes.value)addSize(s);}
function addNewSize(){const s=newSize.value.trim();if(!s||s.length>40)return;addSize(s);newSize.value='';}
function setSource(i,id){const r=addSizes.value[i],m=sources(r.ukuran).find(m=>m.id===id);if(m)addSizes.value[i]=sizeTemplate(m,r.ukuran);}
const inputColors=computed(()=>[...addColors.value,...newColors.value.split(/[,;\n]+/)]);
const addPlan=computed(()=>{try{return buildExistingVariants(rows.value,name.value,inputColors.value,addSizes.value,resolvePattern);}catch(e){return {fresh:[],skipped:0,error:e.message};}});
async function persist(plan,success){
 if(!canWrite.value)return;
 const uid=props.userId;busy.value=true;notice.value='';failed.value=false;
 try{const ref=doc(db,'settings',uid);const result=await runTransaction(db,async tx=>{if(auth.currentUser?.uid!==uid)throw Error('Akun berubah.');const snap=await tx.get(ref);const live=snap.data()?.modelProduk;if(!Array.isArray(live))throw Error('Master model tidak tersedia.');const next=plan(live);tx.update(ref,{modelProduk:next});return next;});if(props.userId!==uid||auth.currentUser?.uid!==uid)return;rows.value=result;emit('changed',{changed:'settings',rows:result});notice.value=success;mode.value='';resetScope();}catch(e){failed.value=true;notice.value=e.message;}finally{busy.value=false;}
}
async function saveCosts(){if(!canWrite.value||!targets.value.length||!changedFields.value.length)return;const picked=JSON.parse(JSON.stringify(targets.value)),changes={...parsedPatch.value};const summary=changedFields.value.map(f=>f.label+': '+money(changes[f.key])).join('\n');if(!window.confirm('Ubah biaya '+label.value+' untuk '+picked.length+' varian?\n'+(color.value||'Semua warna')+' · '+(size.value||'Semua ukuran')+'\n'+summary+'\nBiaya lain tetap.'))return;await persist(live=>applyRatePatch(live,picked,changes),picked.length+' varian berhasil diperbarui.');}
async function saveAdd(){if(!canWrite.value||!addPlan.value.fresh.length)return;const targetName=name.value,cs=[...inputColors.value],ss=JSON.parse(JSON.stringify(addSizes.value)),expected=JSON.stringify(addPlan.value.fresh);const count=addPlan.value.fresh.length;if(!window.confirm('Tambahkan '+count+' varian baru untuk '+label.value+'? Varian lama tidak diubah.'))return;await persist(live=>{const plan=buildExistingVariants(live,targetName,cs,ss,resolvePattern);if(JSON.stringify(plan.fresh)!==expected)throw Error('Daftar varian berubah. Periksa ulang pratinjau.');const ids=new Set(live.map(m=>m.id));const fresh=plan.fresh.map(m=>{let id;do{id='MODEL-'+doc(collection(db,'settings')).id;}while(ids.has(id));ids.add(id);return {id,...m};});return [...live,...fresh];},count+' varian baru berhasil ditambahkan.');}
</script>
<style scoped>
.model-workspace{display:grid;gap:14px;color:#1e293b;font-size:14px}.metrics{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:8px}.metrics>div,.panel{border:1px solid #dce4ef;background:#fff;border-radius:12px;padding:14px}.metrics small,.muted,.heading p{font-size:12px;color:#64748b}.metrics strong{display:block;font-size:23px;margin-top:5px}.heading,.footer,.buttons,.inline{display:flex;align-items:center;gap:8px;flex-wrap:wrap}.heading{justify-content:space-between}.heading h4{font-weight:700;font-size:16px}.heading p{margin-top:3px}.sync{font-size:11px;color:#92400e}.ok{color:#047857}.bad,.danger-link{color:#b91c1c}.model-tabs,.chips{display:flex;flex-wrap:wrap;gap:8px;margin-top:12px}.model-tabs small{opacity:.75}.primary,.secondary,.chosen{border-radius:8px;padding:8px 12px;font-size:13px;font-weight:600}.primary,.chosen{background:#4f46e5;color:white}.secondary{background:#f1f5f9;color:#334155;border:1px solid #e2e8f0}button:disabled{opacity:.45;cursor:not-allowed}.actions{border-top:1px solid #e2e8f0;margin-top:14px;padding-top:14px}.subheading{font-weight:700;margin:16px 0 8px}.field-label{font-size:12px;font-weight:600;display:block;min-width:0}.field{width:100%;border:1px solid #cbd5e1;border-radius:8px;background:#fff;padding:8px;margin-top:4px;font-size:14px;font-weight:400;min-width:0}.chips label{border:1px solid #e2e8f0;border-radius:8px;padding:7px 9px}.chips input,td input{accent-color:#4f46e5}.inline{margin-top:8px}.inline .field{flex:1;min-width:100px}.size-card,.cost-panel,.review{border:1px solid #e2e8f0;border-radius:10px;padding:12px;margin-top:12px}.cost-panel{background:#f8fafc}.fields{display:grid;grid-template-columns:repeat(auto-fit,minmax(130px,1fr));gap:10px;margin-top:10px}.filters{grid-template-columns:repeat(3,minmax(0,1fr))}.review{background:#f8fafc}.review p{margin-top:4px}.preview-list{max-height:180px;overflow:auto;font-size:12px}.footer{justify-content:flex-end;margin-top:12px}.table-wrap{overflow:auto;margin-top:14px}table{border-collapse:collapse;width:100%;font-size:12px}th,td{text-align:left;padding:10px 8px;border-bottom:1px solid #e2e8f0;white-space:nowrap}th{background:#f8fafc;color:#64748b;font-weight:600}td small{color:#64748b}.selected-row{background:#eef2ff}.link,.danger-link{font-size:12px;font-weight:600;margin-right:8px}.link{color:#4338ca}.pagination{margin-top:12px}.notice{background:#f0fdf4;padding:12px;border-radius:8px}.notice.bad{background:#fef2f2}@media(max-width:640px){.metrics{grid-template-columns:repeat(2,minmax(0,1fr))}.filters{grid-template-columns:1fr}.panel{padding:10px}}
</style>
