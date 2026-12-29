<script setup>
/* global defineProps, defineEmits, defineExpose -- Vue compiler macros */
import { ref, computed, watch, nextTick } from 'vue';
import lengths from '../../server/production-length.cjs';
import { auth } from '../firebase.js';
import ProductionModelPicker from './ProductionModelPicker.vue';
import { bulkCutGroups, bulkCutCandidates } from '../production-bulk.js';
import { previewFifo, cmToYard, verifiedAmpar, lotStandardCost, legacyAmpar, processCost, cutOutput } from '../production-form.js';
import { modelScope, scopedRecipeTarget, scopedRecipePending, hasCombinationRecipe, allowsAdditionalComponents, activeModel } from '../model-management.js';
import { basePattern, knownPatterns, resolvePattern, nextPattern, patternSizeLabel } from '../combination-pattern.js';
const props=defineProps({userId:String,subscriptionActive:Boolean,mode:{type:String,default:'production'},models:{type:Array,default:()=>[]},settingsModelName:{type:String,default:''}});
const emit=defineEmits(['changed','close','busy-change']);
const data=ref({models:[],fabric:[],lots:[],batches:[]});
const shown=ref(props.mode==='settings'&&!!props.settingsModelName),info=ref(false),busy=ref(false),error=ref(''),notice=ref(''),pending=ref(null),tab=ref('manual');
const modelId=ref(''),products=ref([]),productId=ref(''),role=ref('main'),manualSewQty=ref(null),worker=ref('');
const cutRows=ref([]),pickedSources=ref([]),batchRows=ref([]);
const cutSessionInfo=ref(false);
const today=()=>new Date(Date.now()+7*3600000).toISOString().slice(0,10);
const cutter=ref(''),cutDate=ref(today()),sewDate=ref(today()),singleFabric=ref('');
const cutChecked=ref([]),sewChecked=ref([]),cutFilter=ref(''),sewFilter=ref('');
const workersFor=roles=>(data.value.workers||[]).filter(w=>w.active!==false&&roles.includes(w.role)).sort((a,b)=>a.name.localeCompare(b.name,'id'));
const cutters=computed(()=>workersFor(['tukang potong'])),sewers=computed(()=>workersFor(['penjahit','pemaklun']));
const workerName=id=>(data.value.workers||[]).find(w=>w.id===id)?.name||'Belum dibagikan';
const workerRole=id=>(data.value.workers||[]).find(w=>w.id===id)?.role;
const assignedCut=r=>cutters.value.some(w=>w.id===r.workerId),assignedSew=r=>sewers.value.some(w=>w.id===r.workerId);
const visibleCutRows=computed(()=>cutRows.value.filter(r=>!cutFilter.value||(cutFilter.value==='unassigned'?!r.workerId:r.workerId===cutFilter.value)));
const visibleSewRows=computed(()=>batchRows.value.filter(r=>!sewFilter.value||(sewFilter.value==='unassigned'?!r.workerId:r.workerId===sewFilter.value)));
function defaultWorker(kind){const list=kind==='cut'?cutters.value:sewers.value,who=kind==='cut'?cutter.value:worker.value;return list.some(w=>w.id===who)?who:list.length===1?list[0].id:'';}
function applyWorker(kind,rows,who){
    const cut=kind==='cut',list=cut?cutters.value:sewers.value,checked=cut?cutChecked:sewChecked;
    if(!canWrite.value||!list.some(w=>w.id===who)||!rows.length)return;
    const ids=new Set(rows.map(r=>r.rowId));
    for(const r of rows)r.workerId=who;
    checked.value=checked.value.filter(id=>!ids.has(id));
    if(cut)cutFilter.value='';else sewFilter.value='';
    notice.value=rows.length+' baris dibagikan kepada '+workerName(who)+'. Jumlah potongan tidak berubah.';
}
function assignRows(kind){
    const cut=kind==='cut',rows=cut?cutRows.value:batchRows.value,checked=cut?cutChecked:sewChecked,who=cut?cutter.value:worker.value;
    applyWorker(kind,rows.filter(r=>checked.value.includes(r.rowId)),who);
}
function chooseWorker(kind,who){
    const cut=kind==='cut',selected=cut?cutter:worker,checked=cut?cutChecked:sewChecked,visible=cut?visibleCutRows.value:visibleSewRows.value,valid=cut?assignedCut:assignedSew;
    selected.value=who;
    if(!who)return;
    const target=checked.value.length?visible.filter(r=>checked.value.includes(r.rowId)):visible.filter(r=>!valid(r));
    applyWorker(kind,target,who);
}
function assignVisible(kind){
    const cut=kind==='cut',rows=cut?visibleCutRows.value:visibleSewRows.value;
    applyWorker(kind,rows,cut?cutter.value:worker.value);
}
function sourceCutRows(fid,part){return cutRows.value.filter(r=>r.fabricId===fid&&r.role===part);}
function groupWorker(fid,part){const rows=sourceCutRows(fid,part);return rows.length&&rows.every(r=>r.workerId===rows[0].workerId)?rows[0].workerId||'':'';}
function assignSource(fid,part,who){applyWorker('cut',sourceCutRows(fid,part),who);}
function groupChecked(fid,part){const rows=sourceCutRows(fid,part);return rows.length>0&&rows.every(r=>cutChecked.value.includes(r.rowId));}
function toggleSourceCheck(fid,part,checked){const ids=sourceCutRows(fid,part).map(r=>r.rowId);cutChecked.value=checked?[...new Set([...cutChecked.value,...ids])]:cutChecked.value.filter(id=>!ids.includes(id));}

const splitForm=ref(null),splitError=ref('');
const splitWorkers=computed(()=>splitForm.value?.kind==='cut'?cutters.value:sewers.value);
const splitOriginal=computed(()=>{const f=splitForm.value;return f?(f.kind==='cut'?cutRows.value:batchRows.value).find(r=>r.rowId===f.rowId):null;});
function splitRow(kind,r){
    const rows=kind==='cut'?cutRows.value:batchRows.value;
    if(!canWrite.value)return;
    if(rows.length>=(kind==='cut'?60:30)){error.value='Daftar mencapai batas baris. Simpan sesi sebelum membagi lagi.';return;}
    const list=kind==='cut'?cutters.value:sewers.value;
    const total=Number(r.qty);
    splitError.value='';
    const from=list.some(w=>w.id===r.workerId)?r.workerId:list[0]?.id||'';
    splitForm.value={kind,rowId:r.rowId,total,from,to:list.find(w=>w.id!==from)?.id||'',qty:total>=2?Math.floor(total/2):'',yard:''};
    if(kind==='cut'&&r.yard!==''&&r.yard!=null&&total>=2)splitForm.value.yard=Math.round(Number(r.yard)*Number(splitForm.value.qty)/total*1000000)/1000000;
}
function updateSplitQty(v){
    const f=splitForm.value,r=splitOriginal.value;if(!f||!r)return;f.qty=v;
    if(f.kind==='cut'&&r.yard!==''&&r.yard!=null&&f.total>0)f.yard=Math.round(Number(r.yard)*Number(v)/f.total*1000000)/1000000;
}
function applySplit(){
    const f=splitForm.value,r=splitOriginal.value;if(!f||!r||!canWrite.value)return;
    const rows=f.kind==='cut'?cutRows.value:batchRows.value,qty=Number(f.qty),total=Number(r.qty);
    const validWorker=id=>splitWorkers.value.some(w=>w.id===id);
    if(!validWorker(f.from)||!validWorker(f.to)||f.from===f.to){splitError.value='Pilih dua pekerja aktif yang berbeda.';return;}
    if(!Number.isSafeInteger(total)||total<2||total!==f.total||!Number.isSafeInteger(qty)||qty<1||qty>=total){splitError.value='Isi jumlah awal minimal 2 dan jumlah yang dibagi harus lebih kecil dari jumlah awal.';return;}
    if(rows.length>=(f.kind==='cut'?60:30)){splitError.value='Daftar sudah mencapai batas baris.';return;}
    const samePart=x=>f.kind==='cut'?x.fabricId===r.fabricId&&rowKey(x)===rowKey(r):x.productId===r.productId;
    if(rows.some(x=>x.rowId!==r.rowId&&samePart(x)&&[f.from,f.to].includes(x.workerId))){splitError.value='Pekerja tersebut sudah memiliki baris untuk sumber/varian ini. Sesuaikan jumlah pada baris yang sudah ada.';return;}
    const copy={...r,rowId:newId(),qty,workerId:f.to};
    if(f.kind==='cut'&&r.yard!==''&&r.yard!=null){
        const old=Number(r.yard),part=Number(f.yard),left=Math.round((old-part)*1000000)/1000000;
        if(!Number.isFinite(part)||part<=0||left<=0){splitError.value='Pembagian yard terukur harus positif untuk kedua pekerja.';return;}
        copy.yard=part;r.yard=left;
    }
    r.qty=total-qty;r.workerId=f.from;rows.splice(rows.indexOf(r)+1,0,copy);
    if(f.kind==='cut'){cutFilter.value='';cutChecked.value=[];}else{sewFilter.value='';sewChecked.value=[];}
    splitForm.value=null;splitError.value='';notice.value='Pembagian berhasil: '+(total-qty)+' untuk '+workerName(f.from)+' dan '+qty+' untuk '+workerName(f.to)+'. Total tetap '+total+'.';
}
function assignUnassigned(kind){const cut=kind==='cut',rows=cut?cutRows.value:batchRows.value,valid=cut?assignedCut:assignedSew;applyWorker(kind,rows.filter(r=>!valid(r)),cut?cutter.value:worker.value);}
const unassignedCutCount=computed(()=>cutRows.value.filter(r=>!assignedCut(r)).length);
const unassignedSewCount=computed(()=>batchRows.value.filter(r=>!assignedSew(r)).length);
watch([cutters,()=>cutRows.value.length],()=>{if(cutters.value.length===1)for(const r of cutRows.value)if(!r.workerId)r.workerId=cutters.value[0].id;});
watch([sewers,()=>batchRows.value.length],()=>{if(sewers.value.length===1)for(const r of batchRows.value)if(!r.workerId)r.workerId=sewers.value[0].id;});

function selectRows(kind){const checked=kind==='cut'?cutChecked:sewChecked;checked.value=(kind==='cut'?visibleCutRows.value:visibleSewRows.value).map(r=>r.rowId);}
function setFilter(kind){if(kind==='cut')cutChecked.value=[];else sewChecked.value=[];}
const singleTypes=ref({}),bulkSingleFabric=ref('');
const entryMode=ref('bulk'),bulkQuery=ref(''),bulkFamily=ref(''),bulkSize=ref(''),bulkColor=ref(''),bulkIds=ref([]),bulkPart=ref('main'),bulkSources=ref({});
const bulkProducts=ref({}),bulkProductChoice=ref({}),bulkLoading=ref(false),bulkError=ref(''),bulkPrepared=ref(false);
let bulkRequestVersion=0;
const cutBasis=90,batchSearch=ref('');
const basisLabel=n=>Number(n).toLocaleString('id-ID',{maximumFractionDigits:2});
const correctionPart=ref(''),correctionForm=ref(null),showArchivedBatches=ref(false);
const rowModel=row=>data.value.models.find(m=>m.id===row.modelId);
const rowFabric=row=>data.value.fabric.find(f=>f.id===row.fabricId);
const rowTitle=row=>{const m=rowModel(row);if(!m)return 'Model tidak tersedia';return row.role==='panel'?[m.namaModel,m.combinationRecipe?.panelName,m.combinationRecipe?.panelColor,m.ukuran].join(' — '):[m.namaModel,m.warna,m.ukuran].join(' — ');};
const rowComponent=row=>{const m=rowModel(row),r=m?.combinationRecipe;return row.role==='main'?'Badan utama — '+(m?.warna||''):((r?.panelName||'Kombinasi')+' — '+(r?.panelColor||''));};
const rowYard=r=>{const q=Number(r.qty),len=Number(r.lengthCm),measured=r.yard!==''&&r.yard!=null;if(!Number.isSafeInteger(q)||q<1||!(len>0))return 0;return Math.round((measured?Number(r.yard):q*len/90)*1000000)/1000000;};
const rowKey=row=>{const m=rowModel(row);return m?keyFor(m,row.role):'';};
const yardUsedBy=(fid,except='')=>cutRows.value.filter(r=>r.fabricId===fid&&r.rowId!==except).reduce((n,r)=>n+rowYard(r),0);
const leftFor=row=>Math.max(0,Math.round(((Number(rowFabric(row)?.sisaYard)||0)-cutRows.value.slice(0,cutRows.value.indexOf(row)).filter(r=>r.fabricId===row.fabricId).reduce((n,r)=>n+rowYard(r),0))*1000000)/1000000);
const outputFor=row=>cutOutput(row.lengthCm,row.qty,leftFor(row),row.yard);
const outputDelta=row=>outputFor(row)?.delta??null;
const sourceAvailable=f=>Math.max(0,Math.round((Number(f.sisaYard)-yardUsedBy(f.id))*1000000)/1000000);
const cutTotals=computed(()=>({sources:new Set(cutRows.value.map(r=>r.fabricId)).size,yard:cutRows.value.reduce((n,r)=>n+rowYard(r),0),main:cutRows.value.filter(r=>r.role==='main').reduce((n,r)=>n+(Number(r.qty)||0),0),panel:cutRows.value.filter(r=>r.role==='panel').reduce((n,r)=>n+(Number(r.qty)||0),0)}));
function cutIssue(r){
    if(!rowFabric(r)||!rowModel(r)||!rowKey(r))return 'Sumber kain atau model tidak tersedia.';
    if(!assignedCut(r))return 'Pilih tukang potong.';
    if(!Number.isSafeInteger(Number(r.qty))||Number(r.qty)<1||Number(r.qty)>1000000)return 'Isi hasil aktual (minimal 1 pcs).';
    if(!(Number(r.lengthCm)>0)||Number(r.lengthCm)>90000)return 'Isi panjang ampar yang valid.';
    const o=outputFor(r);
    if(!(o?.yard>0))return 'Periksa panjang ampar atau yard terukur.';
    if(o.yard>leftFor(r))return 'Saldo kain tidak cukup.';
    if(cutRows.value.some(x=>x.rowId!==r.rowId&&x.fabricId===r.fabricId&&rowKey(x)===rowKey(r)&&x.workerId===r.workerId))return 'Sumber, komponen, dan pekerja duplikat; gabungkan jumlahnya.';
    return '';
}
const invalidCutRows=computed(()=>cutRows.value.map(r=>({r,issue:cutIssue(r)})).filter(x=>x.issue));
const emptyCutCount=computed(()=>cutRows.value.filter(r=>r.qty===''||r.qty==null).length);
const cutValid=computed(()=>cutRows.value.length>0&&!invalidCutRows.value.length);
function removeEmptyCuts(){
    if(!canWrite.value||!emptyCutCount.value||!window.confirm('Hapus '+emptyCutCount.value+' baris yang belum memiliki hasil aktual? Baris dengan jumlah terisi tidak berubah.'))return;
    cutRows.value=cutRows.value.filter(r=>r.qty!==''&&r.qty!=null);
    cutChecked.value=cutChecked.value.filter(id=>cutRows.value.some(r=>r.rowId===id));
}

const batchTotalQty=computed(()=>batchRows.value.reduce((n,r)=>n+(Number(r.qty)||0),0));
const recipeForm=ref({pattern:'',mainFabric:'',panelName:'Panel tengah',panelFabric:'',panelColor:'Cream',mainCm:'',panelCm:''});
const qc=ref(null),patternAdvanced=ref(false);
const patternConflict=ref('');
const scopedSettings=computed(()=>props.mode==='settings'&&!!props.settingsModelName);
const allModels=computed(()=>props.mode==='settings'?(scopedSettings.value?modelScope(props.models,props.settingsModelName,'',''):props.models):data.value.models);
const settingsLabel=computed(()=>allModels.value[0]?.namaModel||props.settingsModelName);
const settingsRecipeEnabled=ref(false);
const pendingInScope=computed(()=>!scopedSettings.value||scopedRecipePending(allModels.value,props.settingsModelName,pending.value));
watch(busy,v=>emit('busy-change',v),{flush:'sync'});
const selected=computed(()=>scopedSettings.value?scopedRecipeTarget(allModels.value,props.settingsModelName,modelId.value):allModels.value.find(m=>m.id===modelId.value));
const hasSizeRecipe=computed(()=>!!selected.value&&allModels.value.some(m=>normalize(m.namaModel)===normalize(selected.value.namaModel)&&normalize(m.ukuran)===normalize(selected.value.ukuran)&&hasCombinationRecipe(m)));
const settingsFormVisible=computed(()=>!!selected.value&&allowsAdditionalComponents(selected.value)&&(hasSizeRecipe.value||settingsRecipeEnabled.value));
const ready=computed(()=>!!selected.value);
const selectedCombo=computed(()=>hasCombinationRecipe(selected.value));
const normalize=v=>String(v??'').trim().replace(/\s+/g,' ').toLocaleLowerCase('id-ID');
const selectableModels=computed(()=>allModels.value.filter(x=>activeModel(x)&&x.warna&&x.ukuran));
const matchingFabric=computed(()=>{
    const m=selected.value,r=m?.combinationRecipe;if(!m)return [];if(!hasCombinationRecipe(m)){const choices=fabricChoices(m),chosen=choices.find(f=>normalize(f)===normalize(singleFabric.value))||(choices.length===1?choices[0]:'');return data.value.fabric.filter(f=>normalize(f.warna)===normalize(m.warna)&&normalize(f.namaKain)===normalize(chosen)&&sourceAvailable(f)>0).sort(preferRemnants);}
    return data.value.fabric.filter(f=>normalize(f.namaKain)===normalize(role.value==='main'?r.mainFabric:r.panelFabric)&&normalize(f.warna)===normalize(role.value==='main'?m.warna:r.panelColor));
});
const keyFor=(m,part)=>{if(!hasCombinationRecipe(m))return part==='main'?JSON.stringify(['single-main',m.id,normalize(m.namaModel),normalize(m.ukuran),normalize(m.warna)]):'';const r=m.combinationRecipe;return JSON.stringify(part==='main'?['main',m.id,normalize(m.namaModel),normalize(m.ukuran),normalize(m.warna),normalize(r.pattern),normalize(r.mainFabric)]:['panel',normalize(m.namaModel),normalize(m.ukuran),normalize(r.pattern),normalize(r.panelName),normalize(r.panelFabric),normalize(r.panelColor)])};
const bulkVariants=computed(()=>[...selectableModels.value].sort((a,b)=>[a.namaModel,a.warna,a.ukuran].join(' ').localeCompare([b.namaModel,b.warna,b.ukuran].join(' '),'id',{numeric:true})));
const uniqueValues=(models,field)=>[...new Set(models.map(m=>m[field]).filter(Boolean))].sort((a,b)=>String(a).localeCompare(String(b),'id',{numeric:true}));
const bulkFamilies=computed(()=>uniqueValues(bulkVariants.value,'namaModel'));
const catalog=computed(()=>(data.value.fabricCategories||[]).filter(f=>f.hargaPerYard>0&&Array.isArray(f.warna)));
const actualLines=ref([]),cutUnit=ref(90);
function presetLength(line){
 const m=actualModel(line);
 line.used=m?Number(Number(standardCm(m,'main')||0).toFixed(2))||'':'';
 line.panel='';line.panelQty='';
}
function showLength(l){
 const m=l.measurement;
 return m?.method==='perPiece'?m.perCm+' cm × '+l.qty+' = '+m.totalCm+' cm':l.yard+' yard (lama)';
}
function clearLengths(){actualLines.value=[];cutFamily.value='';cutColors.value=[];cutIds.value=[];sameCount.value='';}

const actualIndex=computed(()=>new Map(bulkVariants.value.map(m=>[m.id,m])));
const actualModel=line=>actualIndex.value.get(line.mid);
const actualRecipe=line=>{const m=actualModel(line);return m&&hasCombinationRecipe(m)?m.combinationRecipe:null;};
function fabricsFor(line,part='main'){
 const m=actualModel(line),r=actualRecipe(line);
 if(!m||(!r&&part==='panel'))return [];
 const color=part==='main'?m.warna:r.panelColor;
 const required=part==='main'?r?.mainFabric:r.panelFabric;
 return catalog.value.filter(f=>(!required||normalize(required)===normalize(f.namaKain))&&f.warna.some(c=>normalize(c)===normalize(color)));
}
function fabricOf(line,role='main'){
 const choices=fabricsFor(line,role);
 return choices.length===1?choices[0]:choices.find(f=>normalize(f.namaKain)===normalize(line.fabric));
}
function addActual(mid='',fabric=''){
 if(actualLines.value.length>=60)return;
 const line={mid,fabric,qty:'',used:'',panel:'',panelQty:'',yards:'',panelYards:''};presetLength(line);actualLines.value.push(line);
}
const cutFamily=ref(''),cutColors=ref([]),cutIds=ref([]),sameCount=ref(''),picker=ref(null);
const familyRows=computed(()=>bulkVariants.value.filter(m=>m.namaModel===cutFamily.value));
const colorChoices=computed(()=>uniqueValues(familyRows.value,'warna'));
const inList=computed(()=>new Set(actualLines.value.map(l=>l.mid)));
const colorRows=computed(()=>colorChoices.value.filter(c=>cutColors.value.includes(c)).map(color=>({
 color,items:familyRows.value.filter(m=>m.warna===color).sort((a,b)=>sizeRank(a)-sizeRank(b))
})));
const pendingCuts=computed(()=>bulkVariants.value.filter(m=>cutIds.value.includes(m.id)&&!inList.value.has(m.id)));
const room=computed(()=>60-actualLines.value.length);
function changeCutFamily(){
 cutColors.value=uniqueValues(familyRows.value.filter(m=>cutIds.value.includes(m.id)),'warna');
}
function sizeRank(m){
 const sizes=['XXS','XS','S','M','L','XL','XXL','XXXL','XXXXL','XXXXXL'];
 const i=sizes.indexOf(String(m.ukuran).trim().toUpperCase());
 return i<0?100:i;
}
function chooseColors(colors){
 const removed=new Set(familyRows.value.filter(m=>!colors.includes(m.warna)).map(m=>m.id));
 cutIds.value=cutIds.value.filter(id=>!removed.has(id));
 cutColors.value=colors;
}
function toggleColor(color,checked){
 chooseColors(checked?[...cutColors.value,color]:cutColors.value.filter(c=>c!==color));
}
function selectSizes(items,checked){
 const ids=new Set(items.map(m=>m.id).filter(id=>!inList.value.has(id)));
 cutIds.value=checked?[...new Set([...cutIds.value,...ids])]:cutIds.value.filter(id=>!ids.has(id));
}
function addChecked(){
 const fresh=pendingCuts.value;
 if(!fresh.length||fresh.length>room.value)return;
 if(sameCount.value!==''&&(!Number.isSafeInteger(sameCount.value)||sameCount.value<1||sameCount.value>1000000)){error.value='Isi jumlah pcs bulat dan positif.';return;}
 for(const m of fresh){
  addActual(m.id);
  actualLines.value[actualLines.value.length-1].qty=sameCount.value;
 }
 cutIds.value=[];sameCount.value='';error.value='';
}
async function openCutPicker(){
 chooseStage('manual');
 await nextTick();
 picker.value?.scrollIntoView({block:'start',behavior:'smooth'});
}
watch(bulkVariants,items=>{
 const ids=new Set(items.map(m=>m.id));
 cutIds.value=cutIds.value.filter(id=>ids.has(id));
 cutColors.value=cutColors.value.filter(c=>colorChoices.value.includes(c));
 if(!bulkFamilies.value.includes(cutFamily.value))cutFamily.value='';
});
const lineRolls=computed(()=>{
 const entries=[],groups=actualLines.value.map(()=>({}));
 actualLines.value.forEach((line,index)=>{
  const m=actualModel(line),r=actualRecipe(line);
  if(!m)return;
  function register(part,color,yards){
   const fabric=fabricOf(line,part)?.namaKain;
   if(fabric)entries.push({index,part,fabric,color,yards});
  }
  if(!(line.qty===''&&line.panelQty!==''))register('main',m.warna,line.yards);
  if(r&&line.panelQty!=='')register('panel',r.panelColor,line.panelYards);
 });
 lengths.assignRolls(entries).forEach((g,n)=>{groups[entries[n].index][entries[n].part]=g;});
 return groups;
});
function yardHint(i,part){
 const group=lineRolls.value[i]?.[part];
 if(!group||group.capacity===''||(group.owner===i&&group.part===part))return '';
 return 'Ikut baris '+(group.owner+1)+' · '+group.capacity+' yard';
}
function removeActual(i){
 const groups=lineRolls.value;
 for(const part of ['main','panel']){
  const g=groups[i][part];
  if(!g||g.owner!==i||g.part!==part||g.capacity==='')continue;
  const next=groups.findIndex((row,n)=>n>i&&(row.main===g||row.panel===g));
  if(next>=0)actualLines.value[next][groups[next].main===g?'yards':'panelYards']=g.capacity;
 }
 actualLines.value.splice(i,1);
}
const actualCuts=computed(()=>actualLines.value.flatMap((line,index)=>{
 const m=actualModel(line),r=actualRecipe(line);
 if(!m)return [];
 const rows=[];
 function add(role,color,used,qty){
  if(used===''&&qty===''||role==='main'&&qty===''&&line.panelQty!=='')return;
  const f=fabricOf(line,role);
  const group=lineRolls.value[index][role];
  rows.push({modelId:m.id,workerId:defaultWorker('cut'),role,fabric:f?.namaKain||'',rate:Number(f?.hargaPerYard||0),color,perCm:used,qty,roll:group?.roll||1,basis:cutUnit.value,capacity:group?.capacity??'',unit:'yard'});
 }
 add('main',m.warna,line.used,line.qty);
 if(r)add('panel',r.panelColor,line.panel,line.panelQty);
 return rows;
}));
function previewLength(r){
 try{return lengths.measure(r);}catch{return null;}
}
const rollSummary=computed(()=>{
 const groups=new Map();
 for(const r of actualCuts.value){
  if(!r.fabric||!r.roll)continue;
  const key=lengths.rollKey(r),m=previewLength(r);
  const g=groups.get(key)||{key,title:r.fabric+' · '+r.color,parts:[],used:0,cost:0,count:0,unit:r.unit,capacity:r.capacity};
  g.count++;
  g.parts.push(actualIndex.value.get(r.modelId)?.ukuran+(r.role==='panel'?' (panel)':''));
  if(m){g.used+=Math.round(m.totalCm*100);g.cost+=m.cost;}
  const limit=r.capacity===''?null:Math.round(Number(r.capacity)*(r.unit==='yard'?r.basis:1)*100);
  g.left=limit===null?null:(limit-g.used)/100;
  groups.set(key,g);
 }
 return [...groups.values()];
});
const actualCost=computed(()=>rollSummary.value.reduce((sum,g)=>sum+g.cost,0));

function saveActual(){
 if(pendingCuts.value.length){error.value='Tambahkan pilihan yang dicentang atau kosongkan pilihan sebelum menyimpan.';return;}
 const rows=actualCuts.value;
 if(rows.length>60){error.value='Simpan hingga 60 baris termasuk panel dalam satu sesi.';return;}
 if(!rows.length||actualLines.value.some(l=>!actualModel(l)||(l.used===''&&l.panel===''))||rows.some(r=>!r.workerId||!r.fabric||!(r.rate>0&&r.perCm>0&&Number.isInteger(r.qty)&&r.qty>0))){
  error.value='Pilih tukang potong, varian dan kain. Isi cm dan pcs tiap baris atau hapus baris kosong.';return;
 }
 try{lengths.validateRolls(rows);}catch(e){error.value=e.message;return;}
 write({action:'manualCut',unit:'cm',rows,workDate:cutDate.value},'Simpan '+rows.length+' potongan dengan biaya kain '+money(actualCost.value)+'? Stok Kain tetap.');
}
const blankDamage=()=>({mid:'',fabric:'',batchId:'',role:'main',date:today(),part:'',cm:'',basis:90});
const damage=ref(blankDamage());
const damageFabric=computed(()=>fabricOf(damage.value,damage.value.role));
const damageCost=computed(()=>{
 const cm=Number(damage.value.cm),price=Number(damageFabric.value?.hargaPerYard||0);
 if(!(cm>0&&cm<=1000000&&Number.isSafeInteger(price)))return 0;
 const divisor=window.BigInt(Math.round(damage.value.basis*100));
 return Number((window.BigInt(Math.round(cm*100))*window.BigInt(price)+divisor/window.BigInt(2))/divisor);
});
function openRepair(b){
 damage.value={...blankDamage(),batchId:b.id,mid:b.modelId,fabric:b.recipe?.mainFabric||''};
 tab.value='defects';
}
function saveDamage(){
 const d=damage.value,f=damageFabric.value,m=actualModel(d);
 if(!m||!f||!d.part.trim()||!(d.cm>0)||!d.date){error.value='Lengkapi varian, kain, bagian dan panjang cacat.';return;}
 const color=d.role==='main'?m.warna:actualRecipe(d)?.panelColor;
 write({action:'defect',...d,modelId:m.id,color,fabric:f.namaKain,rate:Number(f.hargaPerYard)},'Catat cacat '+d.part+' '+d.cm+' cm senilai '+money(damageCost.value)+'? Jumlah produksi dan stok tetap.');
}

const readyAmounts=computed(()=>{
 const balances=new Map();
 for(const lot of data.value.lots)balances.set(lot.key,(balances.get(lot.key)||0)+Number(lot.remaining));
 for(const row of batchRows.value){
  const m=rowModel(row),qty=Number(row.qty);
  if(!m||!Number.isSafeInteger(qty)||qty<=0)continue;
  for(const part of hasCombinationRecipe(m)?['main','panel']:['main']){
   const key=keyFor(m,part);
   balances.set(key,(balances.get(key)||0)-qty);
  }
 }
 return balances;
});
const familyVariants=computed(()=>bulkVariants.value.filter(m=>(!bulkFamily.value||m.namaModel===bulkFamily.value)&&(tab.value!=='reserve'||availableForSewing(m))));
const bulkSizes=computed(()=>uniqueValues(familyVariants.value,'ukuran'));
const bulkColors=computed(()=>uniqueValues(familyVariants.value,'warna'));
const bulkVisible=computed(()=>familyVariants.value.filter(m=>(!bulkSize.value||m.ukuran===bulkSize.value)&&(!bulkColor.value||m.warna===bulkColor.value)&&normalize(bulkQuery.value).split(' ').every(q=>normalize([m.namaModel,m.warna,m.ukuran].join(' ')).includes(q))));
const bulkSelected=computed(()=>bulkVariants.value.filter(m=>bulkIds.value.includes(m.id)));
const panelMode=computed(()=>tab.value==='cut'&&bulkPart.value==='panel');
const panelSourceIds=ref([]),panelFamily=ref(''),panelBodyColors=ref([]),panelSizes=ref([]);
const panelSources=computed(()=>data.value.fabric.filter(f=>sourceAvailable(f)>0&&bulkVariants.value.some(m=>hasCombinationRecipe(m)&&normalize(m.combinationRecipe.panelFabric)===normalize(f.namaKain)&&normalize(m.combinationRecipe.panelColor)===normalize(f.warna))));
const chosenPanelSources=computed(()=>panelSources.value.filter(f=>panelSourceIds.value.includes(f.id)));
const panelMatches=computed(()=>bulkVariants.value.filter(m=>hasCombinationRecipe(m)&&chosenPanelSources.value.some(f=>normalize(m.combinationRecipe.panelFabric)===normalize(f.namaKain)&&normalize(m.combinationRecipe.panelColor)===normalize(f.warna))));
const panelFamilies=computed(()=>uniqueValues(panelMatches.value,'namaModel'));
const panelFamilyModels=computed(()=>panelMatches.value.filter(m=>m.namaModel===panelFamily.value));
const panelBodyOptions=computed(()=>uniqueValues(panelFamilyModels.value,'warna'));
const panelSizeOptions=computed(()=>uniqueValues(panelFamilyModels.value.filter(m=>panelBodyColors.value.includes(m.warna)),'ukuran'));
const panelPlan=computed(()=>bulkCutGroups(panelFamilyModels.value.filter(m=>panelBodyColors.value.includes(m.warna)&&panelSizes.value.includes(m.ukuran)),['panel'],keyFor,normalize));
const panelCandidates=computed(()=>bulkCutCandidates(panelPlan.value,Object.fromEntries(panelPlan.value.map(g=>[g.id,chosenPanelSources.value.filter(f=>normalize(f.namaKain)===normalize(g.fabric)&&normalize(f.warna)===normalize(g.color)).map(f=>f.id)])),data.value.fabric,cutRows.value,sourceAvailable,rowKey,normalize));
watch(panelSourceIds,()=>{panelFamily.value='';panelBodyColors.value=[];panelSizes.value=[];},{deep:true});
watch(panelFamily,()=>{panelBodyColors.value=[];panelSizes.value=[];});
watch(panelBodyColors,()=>{panelSizes.value=panelSizes.value.filter(x=>panelSizeOptions.value.includes(x));},{deep:true});
function addPanelPlan(){if(!canWrite.value||!panelCandidates.value.length||cutRows.value.length+panelCandidates.value.length>60)return;for(const c of panelCandidates.value){const m=data.value.models.find(m=>m.id===c.modelId);cutRows.value.push({rowId:newId(),modelId:c.modelId,role:'panel',fabricId:c.fabricId,lengthCm:standardCm(m,'panel')??'',yard:'',qty:'',workerId:defaultWorker('cut')});}}

const familyHasPanel=computed(()=>familyVariants.value.some(hasCombinationRecipe));
const panelVariants=computed(()=>[...new Map(familyVariants.value.filter(hasCombinationRecipe).map(m=>[keyFor(m,'panel'),m])).values()]);
const panelVisible=computed(()=>panelVariants.value.filter(m=>(!bulkSize.value||m.ukuran===bulkSize.value)&&normalize(bulkQuery.value).split(' ').every(q=>normalize([m.namaModel,m.ukuran,m.combinationRecipe.panelName,m.combinationRecipe.panelColor,m.combinationRecipe.panelFabric,m.combinationRecipe.pattern].join(' ')).includes(q))));
const displayVariants=computed(()=>panelMode.value?panelVisible.value:bulkVisible.value);
function panelCompatible(m){return m&&hasCombinationRecipe(m)?bulkVariants.value.filter(x=>hasCombinationRecipe(x)&&keyFor(x,'panel')===keyFor(m,'panel')):[];}
function panelColors(m){return uniqueValues(panelCompatible(m),'warna');}
function changePart(part){if(bulkPart.value===part)return;clearBulk();bulkPart.value=part;bulkColor.value='';bulkQuery.value='';panelSourceIds.value=[];panelFamily.value='';panelBodyColors.value=[];panelSizes.value=[];}
const showPanelTotals=computed(()=>cutRows.value.some(r=>r.role==='panel')||(entryMode.value==='bulk'?panelMode.value||comboSelected.value:selectedCombo.value));
const panelCutGroups=computed(()=>{const groups=new Map();for(const r of visibleCutRows.value.filter(r=>r.role==='panel')){if(!groups.has(r.fabricId))groups.set(r.fabricId,{id:r.fabricId,fabric:rowFabric(r),rows:[]});groups.get(r.fabricId).rows.push(r);}return [...groups.values()];});
const mainCutRows=computed(()=>visibleCutRows.value.filter(r=>r.role!=='panel'));
const mainSourceGroups=computed(()=>[...new Set(mainCutRows.value.map(r=>r.fabricId))].map(id=>({id,fabric:data.value.fabric.find(f=>f.id===id),count:sourceCutRows(id,'main').length})));
const panelStockGroups=computed(()=>{const groups=new Map();for(const l of data.value.lots.filter(l=>l.role==='panel'&&l.remaining>0)){if(!groups.has(l.key))groups.set(l.key,{key:l.key,model:l.model,size:l.size,component:l.component,color:l.color,fabric:l.fabric,pattern:l.pattern,qty:0,colors:[]});groups.get(l.key).qty+=Number(l.remaining)||0;}for(const g of groups.values())g.colors=uniqueValues(bulkVariants.value.filter(m=>hasCombinationRecipe(m)&&keyFor(m,'panel')===g.key),'warna');return [...groups.values()];});
const bulkLimit=computed(()=>tab.value==='reserve'?30:60);
const comboSelected=computed(()=>bulkSelected.value.some(hasCombinationRecipe));
const singleSelected=computed(()=>bulkSelected.value.filter(m=>!hasCombinationRecipe(m)));
// Fabric belongs to the warehouse, not to the model that previously consumed it.
const fabricChoices=m=>uniqueValues(data.value.fabric.filter(f=>normalize(f.warna)===normalize(m?.warna)&&sourceAvailable(f)>0),'namaKain');
function preferRemnants(a,b){return Number(b.balanceKind==='used')-Number(a.balanceKind==='used')||sourceAvailable(a)-sourceAvailable(b);}
const singleColorKey=m=>JSON.stringify([normalize(m.namaModel),normalize(m.warna)]);
const singleColorGroups=computed(()=>{
    const groups=new Map();
    for(const m of singleSelected.value){const id=singleColorKey(m);if(!groups.has(id))groups.set(id,{id,model:m.namaModel,color:m.warna,models:[],choices:fabricChoices(m)});groups.get(id).models.push(m);}
    return [...groups.values()];
});
const singleFabricOptions=computed(()=>[...new Set(singleColorGroups.value.flatMap(g=>g.choices))].sort((a,b)=>a.localeCompare(b,'id')));
function resolvedSingleFabric(m){
    const choices=fabricChoices(m),explicit=singleTypes.value[singleColorKey(m)];
    if(explicit)return choices.find(f=>normalize(f)===normalize(explicit))||'';
    if(bulkSingleFabric.value)return choices.find(f=>normalize(f)===normalize(bulkSingleFabric.value))||'';
    return choices.length===1?choices[0]:'';
}
function chooseSingleFabric(fabric){
    bulkSingleFabric.value=fabric;
    singleTypes.value={};
}
function chooseColorFabric(group,fabric){
    if(fabric&&!group.choices.includes(fabric))return;
    if(fabric)singleTypes.value[group.id]=fabric;
    else delete singleTypes.value[group.id];
}
const singleResolvedCount=computed(()=>singleColorGroups.value.filter(g=>resolvedSingleFabric(g.models[0])).length);
const singleUniformFabric=computed(()=>{
    const groups=singleColorGroups.value;
    if(!groups.length)return '';
    const resolved=groups.map(g=>resolvedSingleFabric(g.models[0]));
    return resolved.every(f=>f&&normalize(f)===normalize(resolved[0]))?resolved[0]:'';
});
const singleMissingGroups=computed(()=>singleColorGroups.value.filter(g=>!g.choices.length));
const singleNeedsChoice=computed(()=>singleColorGroups.value.filter(g=>g.choices.length&&!resolvedSingleFabric(g.models[0])));
function selectAllMatchingSources(){
    if(!canWrite.value)return;
    const next={...bulkSources.value};
    for(const g of bulkGroups.value)next[g.id]=bulkSourcesFor(g).map(f=>f.id);
    bulkSources.value=next;
}
const coveredBulkIds=computed(()=>new Set(bulkCandidates.value.map(r=>r.modelId)));
const uncoveredBulkCount=computed(()=>bulkSelected.value.filter(m=>!coveredBulkIds.value.has(m.id)).length);

const bulkGroups=computed(()=>{
    const groups=bulkCutGroups(bulkSelected.value.filter(hasCombinationRecipe),bulkPart.value==='both'?['main','panel']:[bulkPart.value],keyFor,normalize);
    if(bulkPart.value!=='panel')for(const m of singleSelected.value){
        const fabric=resolvedSingleFabric(m);if(!fabric)continue;
        const id=JSON.stringify([normalize(fabric),normalize(m.warna)]);
        let g=groups.find(x=>x.id===id);if(!g){g={id,fabric,color:m.warna,components:[]};groups.push(g);}
        g.components.push({modelId:m.id,role:'main',key:keyFor(m,'main'),label:[m.namaModel,m.warna,m.ukuran].join(' — ')});
    }
    return groups;
});
watch(bulkFamily,()=>{if(panelMode.value){clearBulk();if(!familyHasPanel.value)bulkPart.value='main';}});
watch(tab,()=>{clearBulk();bulkPart.value='main';});
const bulkSourcesFor=g=>data.value.fabric.filter(f=>normalize(f.namaKain)===normalize(g.fabric)&&normalize(f.warna)===normalize(g.color)&&sourceAvailable(f)>0).sort(preferRemnants);
const bulkCandidates=computed(()=>bulkCutCandidates(bulkGroups.value,bulkSources.value,data.value.fabric,cutRows.value,sourceAvailable,rowKey,normalize));
const bulkGroupsReady=computed(()=>bulkCandidates.value.length>0);
const bulkBatchReady=computed(()=>bulkPrepared.value&&bulkSelected.value.length>0&&bulkSelected.value.every(m=>bulkProducts.value[m.id]?.some(p=>p.id===bulkProductChoice.value[m.id])));
function resetBulkProducts(){
    bulkRequestVersion++;bulkLoading.value=false;bulkPrepared.value=false;bulkProducts.value={};bulkProductChoice.value={};bulkError.value='';
}
watch(bulkIds,()=>{resetBulkProducts();},{deep:true});
watch(bulkFamily,()=>{bulkSize.value='';bulkColor.value='';});
function selectVisibleVariants(){
    const next=[...new Set([...bulkIds.value,...displayVariants.value.map(m=>m.id)])];
    if(next.length>bulkLimit.value){bulkError.value='Pilihan melebihi batas '+bulkLimit.value+' varian. Persempit filter terlebih dahulu.';return;}
    bulkIds.value=next;bulkError.value='';
}
function toggleBulkVariant(mid,checked){
    if(checked&&!bulkIds.value.includes(mid)){
        if(bulkIds.value.length>=bulkLimit.value){bulkError.value='Batas '+bulkLimit.value+' varian per sesi.';return;}
        bulkIds.value=[...bulkIds.value,mid];
    }else if(!checked)bulkIds.value=bulkIds.value.filter(id=>id!==mid);
}
function clearBulk(){bulkIds.value=[];bulkSources.value={};resetBulkProducts();}
function addBulkCuts(){
    if(!canWrite.value||!bulkGroupsReady.value||!bulkCandidates.value.length)return;
    if(cutRows.value.length+bulkCandidates.value.length>60){bulkError.value='Daftar pemotongan maksimal 60 baris.';return;}
    const candidates=[...bulkCandidates.value];
    for(const c of candidates){
        const m=data.value.models.find(m=>m.id===c.modelId);
        cutRows.value.push({rowId:newId(),modelId:c.modelId,role:c.role,fabricId:c.fabricId,lengthCm:standardCm(m,c.role)??'',yard:'',qty:'',workerId:defaultWorker('cut')});
    }
    // Retain variants for which no fabric was picked so the user can continue later.
    const added=new Set(candidates.map(c=>c.modelId));
    bulkIds.value=bulkIds.value.filter(id=>!added.has(id));bulkSources.value={};
}
async function prepareBulkBatch(){
    if(!canWrite.value||bulkLoading.value||!bulkSelected.value.length||bulkSelected.value.length>30)return;
    resetBulkProducts();bulkLoading.value=true;
    const version=bulkRequestVersion,uid=props.userId,ids=bulkSelected.value.map(m=>m.id),result={};
    try{
        for(let i=0;i<ids.length;i+=5){
            const chunk=ids.slice(i,i+5);
            const responses=await Promise.all(chunk.map(modelId=>request({action:'products',modelId})));
            if(version!==bulkRequestVersion||props.userId!==uid)return;
            chunk.forEach((id,j)=>{result[id]=responses[j].products||[];});
        }
        if(version!==bulkRequestVersion||props.userId!==uid)return;
        bulkProducts.value=result;
        bulkProductChoice.value=Object.fromEntries(ids.map(id=>[id,result[id].length===1?result[id][0].id:'']));
        bulkPrepared.value=true;
    }catch(e){if(version===bulkRequestVersion)bulkError.value=e.message;}
    finally{if(version===bulkRequestVersion)bulkLoading.value=false;}
}
// Each draft consumes the same lot keys as the FIFO preview, including shared panels.
function availableForSewing(model){
    if(!model)return '';
    const parts=hasCombinationRecipe(model)?['main','panel']:['main'];
    const balances=parts.map(part=>readyAmounts.value.get(keyFor(model,part))||0);
    const available=Math.min(...balances);
    return Number.isSafeInteger(available)&&available>0?available:'';
}
function addBulkBatches(){
    if(!canWrite.value||!bulkBatchReady.value)return;
    const existing=new Set(batchRows.value.map(r=>r.productId));
    const fresh=bulkSelected.value.map(m=>({modelId:m.id,productId:bulkProductChoice.value[m.id]})).filter(r=>!existing.has(r.productId));
    if(batchRows.value.length+fresh.length>30){bulkError.value='Daftar jahit maksimal 30 varian.';return;}
    if(!fresh.length){bulkError.value='Semua produk pilihan sudah ada di daftar jahit.';return;}
    for(const r of fresh)batchRows.value.push({rowId:newId(),...r,qty:availableForSewing(rowModel(r)),workerId:defaultWorker('sew')});
    clearBulk();
}
const batchQty=computed({
    get:()=>manualSewQty.value??(tab.value==='reserve'&&entryMode.value==='single'&&ready.value?availableForSewing(selected.value):''),
    set:value=>{manualSewQty.value=value;}
});
watch([modelId,tab,entryMode,()=>props.userId],()=>{manualSewQty.value=null;});
const balance=part=>ready.value?data.value.lots.filter(l=>l.key===keyFor(selected.value,part)).reduce((sum,l)=>sum+Number(l.remaining),0):0;
const mainBalance=computed(()=>balance('main')),panelBalance=computed(()=>balance('panel'));
const complete=computed(()=>selectedCombo.value?Math.min(mainBalance.value,panelBalance.value):mainBalance.value);
function standardCm(m,part){return part==='main'?verifiedAmpar(m?.amparCm,m?.yardPerModel):verifiedAmpar(m?.combinationRecipe?.panelCm,m?.combinationRecipe?.panelYard);}
const mainCm=computed(()=>standardCm(selected.value,'main')),panelCm=computed(()=>standardCm(selected.value,'panel'));
const selectedCutCm=computed(()=>standardCm(selected.value,role.value));

function repairSourceLabel(r){
    if(r.source==='bag')return 'Karung sisa produksi';
    if(r.source==='ownScrap')return 'Sisa potongan batch ini';
    return (r.warehouseKind==='opened'?'Sisa gulungan':r.warehouseKind==='new'?'Gulungan baru':'Gudang kain')+(r.sourceCode?' · '+r.sourceCode:'');
}
function unverifiedRepair(b){return !!b&&(b.repairCostUnverified===true||b.repairs?.some(r=>r.costUnverified===true));}

const cmLabel=n=>n===null?'Belum dikonfirmasi':Number(n).toLocaleString('id-ID',{maximumFractionDigits:2})+' cm';
const correctionLots=computed(()=>ready.value&&correctionPart.value?data.value.lots.filter(l=>correctionPart.value==='both'?[keyFor(selected.value,'main'),keyFor(selected.value,'panel')].includes(l.key):l.key===keyFor(selected.value,correctionPart.value)):[]);
const correctionLot=computed(()=>data.value.lots.find(l=>l.id===correctionForm.value?.lotId));
const correctionCost=computed(()=>{
    const l=correctionLot.value,f=correctionForm.value;
    if(!l||!f||!Number(l.yard))return null;
    if(l.measurement?.method==='perPiece'&&f.mode==='edit')return previewLength({...l.measurement,qty:f.qty,perCm:f.perCm,unit:'cm',capacity:'',rate:l.pricePerYard})?.cost||0;
    return f.mode==='void'?0:Math.round((l.pricePerYard||Number(l.cost)/Number(l.yard))*Number(f.yard));
});
function correctionAllowed(l){return !!l&&l.manual&&!l.wagePaid&&!l.voided&&l.remaining===l.qty&&l.costRemaining===l.cost;}
const stockChecked=ref([]);
const fabricStatusFilter=ref('all'),fabricStatusSearch=ref(''),fabricReconcileOpen=ref(false),fabricActual=ref({}),fabricChecked=ref([]);
const fabricOverview=computed(()=>data.value.fabricOverview||[]);
const legacyFabrics=computed(()=>fabricOverview.value.filter(f=>f.legacyClosed));
const fabricStatus=f=>f.legacyClosed?'Perlu verifikasi':Number(f.sisaYard)<=0?'Habis dipotong':Number(f.sisaYard)<Number(f.jumlahBeliYard)?'Sebagian terpakai':'Belum dipotong';
const visibleFabricOverview=computed(()=>fabricOverview.value.filter(f=>(fabricStatusFilter.value==='all'||fabricStatus(f)===fabricStatusFilter.value)&&normalize([f.kodeKain,f.namaKain,f.warna].join(' ')).includes(normalize(fabricStatusSearch.value))));
function openFabricReconcile(){fabricActual.value=Object.fromEntries(legacyFabrics.value.map(f=>[f.id,f.suggestedYard??'']));fabricChecked.value=[];fabricReconcileOpen.value=true;}
const selectedFabricReconcile=computed(()=>legacyFabrics.value.filter(f=>fabricChecked.value.includes(f.id)));
const validFabricReconcile=computed(()=>selectedFabricReconcile.value.length>0&&selectedFabricReconcile.value.length<=100&&selectedFabricReconcile.value.every(f=>fabricActual.value[f.id]!==''&&fabricActual.value[f.id]!=null&&Number.isFinite(Number(fabricActual.value[f.id]))&&Number(fabricActual.value[f.id])>=0&&Number(fabricActual.value[f.id])<=Number(f.jumlahBeliYard)));
function saveFabricReconcile(){if(!canWrite.value||!validFabricReconcile.value)return;const rows=selectedFabricReconcile.value.map(f=>({fabricId:f.id,expectedYard:f.sisaYard,actualYard:Number(fabricActual.value[f.id])}));return write({action:'reconcileFabric',rows,confirmPhysical:true},'Konfirmasi '+rows.length+' saldo fisik kain? Pastikan jumlah yard sesuai kain yang benar-benar masih ada, termasuk setelah pemotongan sebelumnya. Pengeluaran lama tidak dicatat ulang.');}

const deletableLots=computed(()=>data.value.lots.filter(correctionAllowed));
const selectedStockLots=computed(()=>deletableLots.value.filter(l=>stockChecked.value.includes(l.id)));
const allStockChecked=computed(()=>deletableLots.value.length>0&&selectedStockLots.value.length===deletableLots.value.length);
function toggleAllStock(){stockChecked.value=allStockChecked.value?[]:deletableLots.value.map(l=>l.id);}
function deleteSelectedStock(){
    if(!canWrite.value||!selectedStockLots.value.length)return;
    const chosen=selectedStockLots.value;
    // Keep each transaction below Firestore's write limit.
    const group=chosen.slice(0,100);
    const qty=group.reduce((n,l)=>n+Number(l.qty),0);
    const rows=group.map(l=>({lotId:l.id,expectedVersion:l.correctionVersion||0,expectedQty:l.qty,expectedYard:l.yard,sourceState:l.sourceMissing?'missing':l.sourceClosed?'closed':'active'}));

    return confirmDelete({action:'deleteCuts',rows,confirmUncut:true},'Hapus '+group.length+' catatan salah input ('+qty+' set)?','Stok Kain tetap. Lanjutkan?');

}

function openCorrection(part){correctionPart.value=part;correctionForm.value=null;}
function editCutLot(l){
    if(!canWrite.value||!correctionAllowed(l))return;
    correctionForm.value={lotId:l.id,expectedVersion:l.correctionVersion||0,expectedQty:l.qty,expectedYard:l.yard,mode:'edit',qty:l.qty,perCm:l.measurement?.perCm??'',yard:l.yard,reason:'',confirmUncut:false};
}
async function confirmDelete(body,first,second){
    if(!canWrite.value||!window.confirm('PERINGATAN 1/2\n\n'+first))return;
    await write({...body,confirmFirst:true,confirmFinal:true},'PERINGATAN 2/2 — KONFIRMASI TERAKHIR\n\n'+second);
}
function deleteCutLot(l){
    if(!canWrite.value||!correctionAllowed(l))return;
    const title=[l.model,l.component,l.color,l.size].join(' — ');
    if(l.sourceMissing===true||l.sourceClosed===true){
        return confirmDelete({action:'deleteCut',lotId:l.id,expectedVersion:l.correctionVersion||0,expectedQty:l.qty,expectedYard:l.yard,reason:'Hapus catatan salah input dengan sumber kain tidak ditemukan; perlu rekonsiliasi modal',confirmUncut:true,...(l.sourceClosed?{confirmClosedSource:true}:{confirmMissingSource:true})},
            'Hapus '+title+' ('+l.qty+' set)? Gulungan asal '+l.sourceCode+(l.sourceClosed?' sudah ditutup.':' tidak ditemukan.')+' Hanya lanjutkan jika catatan potongan ini memang salah dan tidak mewakili potongan fisik.',
            'Konfirmasi terakhir: '+basisLabel(l.yard)+' yard dan '+money(l.cost)+' TIDAK dikembalikan ke gudang. Modal asal tetap tercatat untuk pemeriksaan. Catatan hilang dari stok aktif. Lanjutkan?');
    }
    return confirmDelete({action:'deleteCut',lotId:l.id,expectedVersion:l.correctionVersion||0,expectedQty:l.qty,expectedYard:l.yard,reason:'Hapus catatan salah input: kain belum dipotong',confirmUncut:true},
        'Hapus '+title+' ('+l.qty+' set)? Hanya untuk catatan salah input ketika kain sebenarnya BELUM dipotong.',
        'Hapus catatan ini dari produksi? Stok Kain tetap.');
}
function deleteBatch(b){
    if(!canWrite.value||b.archived||b.status==='reserved'&&b.repairs?.length)return;
    const title=[b.model,b.color,b.size].join(' — ');
    const active=b.status==='reserved';
    return confirmDelete({action:'deleteBatch',batchId:b.id,expectedStatus:b.status,...(active?{confirmUnsewn:true}:{})},
        'Hapus batch '+title+' ('+b.qty+' pcs)? '+(active?'Hanya jika belum dijahit dan semua potongan utuh.':'Batch akan disembunyikan dari riwayat aktif.'),
        active?'Pastikan seluruh potongan belum dijahit dan masih utuh. Sistem akan membatalkan batch, mengembalikan semua stok potongan dan modal, lalu mengarsipkan catatan. Lanjutkan?':'Catatan akan diarsipkan. Stok barang jadi, transaksi dan HPP yang sudah tercatat tidak akan dibatalkan. Lanjutkan?');
}
function restoreBatchHistory(b){
    if(!canWrite.value||!b.archived)return;
    return write({action:'restoreBatchHistory',batchId:b.id},'Tampilkan kembali batch ini dalam riwayat? Stok dan modal tidak berubah.');
}
function saveCorrection(){
    const f=correctionForm.value;
    if(!f||!correctionAllowed(correctionLot.value)||!String(f.reason).trim())return;
    if(f.mode==='void'&&!f.confirmUncut)return;
    if(f.mode==='edit'&&(!Number.isSafeInteger(Number(f.qty))||Number(f.qty)<1||!(Number(f.yard)>0)))return;
    if(f.mode==='void'&&(correctionLot.value.sourceMissing===true||correctionLot.value.sourceClosed===true))return deleteCutLot(correctionLot.value);
    if(f.mode==='void')return confirmDelete({action:'deleteCut',...f},'Hapus catatan salah input?','Stok Kain tetap. Lanjutkan?');
    write({action:'correctCut',...f},'Simpan koreksi jumlah dan biaya potongan? Stok Kain tetap.');

}
const mainPreview=computed(()=>ready.value?previewFifo(data.value.lots.filter(l=>l.key===keyFor(selected.value,'main')),batchQty.value):null);
const panelPreview=computed(()=>selectedCombo.value?previewFifo(data.value.lots.filter(l=>l.key===keyFor(selected.value,'panel')),batchQty.value):null);
const materialPreview=computed(()=>mainPreview.value&&!mainPreview.value.missing&&(!selectedCombo.value||(panelPreview.value&&!panelPreview.value.missing))?mainPreview.value.cost+(panelPreview.value?.cost||0):null);
const mainStandard=computed(()=>lotStandardCost(data.value.lots,mainPreview.value,mainCm.value));
const panelStandard=computed(()=>lotStandardCost(data.value.lots,panelPreview.value,panelCm.value));
const standardMaterial=computed(()=>mainStandard.value&&(!selectedCombo.value||panelStandard.value)?mainStandard.value.cost+(panelStandard.value?.cost||0):null);
const laborPreview=computed(()=>materialPreview.value===null?null:Math.round(Number(batchQty.value)*(Number(workerRole(worker.value)==='penjahit'?selected.value?.hargaJahit:selected.value?.hargaMaklun)||0)));
function safeProcessPreview(model,qty){try{return processCost(model,Number(qty)||0);}catch{return null;}}
const processPreview=computed(()=>selected.value?safeProcessPreview(selected.value,batchQty.value):null);
const qcTotal=computed(()=>qc.value?Number(qc.value.materialCost)+Number(qc.value.labor||0)+(qc.value.processCostVersion===1?Number(qc.value.cuttingCost)+Number(qc.value.otherProcessCost):Number(qc.value.accessories||0)):null);
const money=n=>new Intl.NumberFormat('id-ID',{style:'currency',currency:'IDR',maximumFractionDigits:0}).format(Number(n)||0);
const queuePreview=computed(()=>{
    const working=data.value.lots.map(l=>({...l}));
    const rows=[];
    for(const b of batchRows.value){
        const m=rowModel(b),qty=Number(b.qty);
        if(!m||!Number.isSafeInteger(qty)||qty<=0){rows.push({rowId:b.rowId,valid:false,material:null,missingMain:null,missingPanel:null,emptyQty:true});continue;}
        const plans=(hasCombinationRecipe(m)?['main','panel']:['main']).map(part=>previewFifo(working.filter(l=>l.key===keyFor(m,part)),qty));
        const extra=safeProcessPreview(m,qty);
        const valid=plans.every(p=>p&&!p.missing)&&!!extra?.configured;
        // Even incomplete rows reserve their preview shares, exposing the total shortage across the queue.
        for(const p of plans)for(const a of p?.rows||[]){
            const lot=working.find(l=>l.id===a.id);
            lot.remaining-=a.qty;lot.costRemaining-=a.cost;
        }
        const material=valid?plans.reduce((n,p)=>n+p.cost,0):null;
        const rate=Number(workerRole(b.workerId)==='penjahit'?m.hargaJahit:m.hargaMaklun)||0;
        rows.push({rowId:b.rowId,valid,material,missingMain:plans[0]?.missing??null,missingPanel:plans[1]?.missing??null,labor:Math.round(qty*rate),cutting:extra?.cutting??0,other:extra?.other??0,ratesConfigured:!!extra?.configured});
    }
    return rows;
});
const batchValid=computed(()=>batchRows.value.length>0&&batchRows.value.every(assignedSew)&&queuePreview.value.every(r=>r.valid)&&!batchRows.value.some(r=>batchRows.value.some(x=>x.rowId!==r.rowId&&x.productId===r.productId&&x.workerId===r.workerId)));
const batchMaterial=computed(()=>batchValid.value?queuePreview.value.reduce((n,r)=>n+r.material,0):null);
const batchLabor=computed(()=>batchValid.value?queuePreview.value.reduce((n,r)=>n+r.labor,0):null);
const batchCutting=computed(()=>batchValid.value?queuePreview.value.reduce((n,r)=>n+r.cutting,0):null);
const batchOther=computed(()=>batchValid.value?queuePreview.value.reduce((n,r)=>n+r.other,0):null);
const activeBatches=computed(()=>data.value.batches.filter(b=>b.status==='reserved'));
const qcChecked=ref([]),qcWorker=ref(''),massQc=ref(null);
const qcWorkers=computed(()=>[...new Set(activeBatches.value.map(b=>b.worker||'Belum tercatat'))].sort());
const selectedQc=computed(()=>activeBatches.value.filter(b=>qcChecked.value.includes(b.id)));
function selectQcFiltered(){qcChecked.value=filteredActiveBatches.value.slice(0,100).map(b=>b.id);}
function openMassQc(){
 if(!canWrite.value||!selectedQc.value.length||selectedQc.value.length>100)return;
 qc.value=null;
 massQc.value={date:today(),confirmed:false,rows:selectedQc.value.map(b=>({id:b.id,model:b.model,color:b.color,size:b.size,worker:b.worker,qty:b.qty,material:b.materialCost,workDate:b.workDate||'',good:'',labor:Math.round(b.qty*b.suggestedLaborRate),accessories:0,processCostVersion:b.processCostVersion||0,cutting:Number(b.cuttingCost||0),other:Number(b.otherProcessCost||0),oldCutting:Number(b.cuttingCost||0),oldOther:Number(b.otherProcessCost||0),modelId:b.modelId,useCurrent:false,unverified:unverifiedRepair(b)}))};
}
function currentQcRates(r){
 const m=allModels.value.find(m=>m.id===r.modelId);
 if(!m||normalize(m.namaModel)!==normalize(r.model)||normalize(m.warna)!==normalize(r.color)||normalize(m.ukuran)!==normalize(r.size)||m.hargaCutting==null||m.biayaProsesLainnya==null||m.hargaCutting===''||m.biayaProsesLainnya==='')return null;
 const c=Number(m.hargaCutting),o=Number(m.biayaProsesLainnya);
 if(!Number.isSafeInteger(c)||!Number.isSafeInteger(o)||c<0||o<0||c>1000000000||o>1000000000)return null;
 return {cutting:c*r.qty,other:o*r.qty};
}
const massDifferences=computed(()=>massQc.value?.rows.filter(r=>{const t=currentQcRates(r);return r.processCostVersion===1&&t&&(t.cutting!==r.oldCutting||t.other!==r.oldOther);}).length||0);
function applyCurrentQcRates(){
 if(!canWrite.value||!massQc.value)return;
 for(const r of massQc.value.rows){const t=currentQcRates(r);if(r.processCostVersion===1&&t){r.cutting=t.cutting;r.other=t.other;r.useCurrent=true;}}
 massQc.value.confirmed=false;
}
function restoreQcRates(){if(!canWrite.value||!massQc.value)return;for(const r of massQc.value.rows){r.cutting=r.oldCutting;r.other=r.oldOther;r.useCurrent=false;}massQc.value.confirmed=false;}
const massGood=computed(()=>massQc.value?.rows.reduce((n,r)=>n+(Number(r.good)||0),0)||0);
const massQty=computed(()=>massQc.value?.rows.reduce((n,r)=>n+r.qty,0)||0);
const massCost=computed(()=>massQc.value?.rows.reduce((n,r)=>n+Number(r.material)+Number(r.labor||0)+(r.processCostVersion===1?r.cutting+r.other:Number(r.accessories||0)),0)||0);
const massReady=computed(()=>!!massQc.value?.confirmed&&!!massQc.value.date&&massQc.value.rows.every(r=>r.good!==''&&r.good!=null&&Number.isSafeInteger(Number(r.good))&&Number(r.good)>=0&&Number(r.good)<=r.qty&&r.labor!==''&&Number.isSafeInteger(Number(r.labor))&&Number(r.labor)>=0&&(r.processCostVersion===1||r.accessories!==''&&Number.isSafeInteger(Number(r.accessories))&&Number(r.accessories)>=0)&&(!r.workDate||massQc.value.date>=r.workDate)));
function finishMass(){
 if(!canWrite.value||!massReady.value)return;
 const f=massQc.value;
 write({action:'finishMany',finishedDate:f.date,confirmAllReceived:true,rows:f.rows.map(r=>({batchId:r.id,expectedQty:r.qty,expectedMaterialCost:r.material,good:Number(r.good),labor:Number(r.labor),accessories:Number(r.accessories),useCurrentProcessRates:r.useCurrent,expectedCuttingCost:r.processCostVersion===1?r.cutting:null,expectedOtherProcessCost:r.processCostVersion===1?r.other:null}))},'Selesaikan '+f.rows.length+' batch? '+massGood.value+' pcs masuk inventaris; '+(massQty.value-massGood.value)+' pcs tidak lolos. Seluruh batch harus sudah disetor dan diperiksa.');
}

const filteredActiveBatches=computed(()=>{
    const tokens=normalize(batchSearch.value).split(/\s+/).filter(Boolean);
    return activeBatches.value.filter(b=>(!qcWorker.value||(b.worker||'Belum tercatat')===qcWorker.value)&&tokens.every(t=>normalize([b.model,b.color,b.size,b.worker].join(' ')).includes(t)));
});
const history=computed(()=>data.value.batches.filter(b=>b.status!=='reserved'&&b.archived!==true));
const archivedHistory=computed(()=>data.value.batches.filter(b=>b.archived===true));
const visibleHistory=computed(()=>showArchivedBatches.value?archivedHistory.value:history.value);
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
    stockChecked.value=stockChecked.value.filter(id=>data.value.lots.some(l=>l.id===id&&correctionAllowed(l)));
    if(!data.value.models.some(m=>m.id===modelId.value))modelId.value='';
    const validIds=bulkIds.value.filter(id=>data.value.models.some(m=>m.id===id&&activeModel(m)));
    if(validIds.length!==bulkIds.value.length)bulkIds.value=validIds;
}
async function reload(){
    if(busy.value)return;
    busy.value=true;error.value='';
    try{await load();if(modelId.value&&props.mode==='production')await loadProducts(modelId.value);}
    catch(e){error.value=e.message}finally{busy.value=false}
}
function chooseStage(stage){
    tab.value=stage;
    if(!shown.value)openPanel();
}
async function openPanel(){
    if(scopedSettings.value){if(!busy.value)emit('close');return;}
    shown.value=!shown.value;
    if(shown.value&&props.mode==='production')await reload();
}
async function openForModel(mid){
    shown.value=true;
    tab.value='manual';
    if(busy.value)return;
    await reload();
    if(!data.value.models.some(m=>m.id===mid&&activeModel(m))){
        error.value='Model belum tersedia. Periksa Pengaturan dan muat ulang.';
        return;
    }
    modelId.value=mid;
    if(!actualLines.value.some(l=>l.mid===mid))addActual(mid);


    await loadProducts(mid).catch(e=>{error.value=e.message;});
}
defineExpose({openForModel,openCutPicker});
async function loadProducts(mid){
    if(!mid||props.mode!=='production')return;
    const result=await request({action:'products',modelId:mid});
    if(modelId.value===mid){products.value=result.products;if(!products.value.some(p=>p.id===productId.value))productId.value='';}
}
watch(modelId,async mid=>{
    settingsRecipeEnabled.value=false;role.value='main';singleFabric.value='';
    correctionPart.value='';correctionForm.value=null;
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
    recipeForm.value={...(r||{mainFabric:'',panelName:'Panel tengah',panelFabric:'',panelColor:'Cream'}),pattern,mainCm:verifiedAmpar(m?.amparCm,m?.yardPerModel)??legacyAmpar(m?.amparCm,m?.yardPerModel)??'',panelCm:verifiedAmpar(r?.panelCm,r?.panelYard)??legacyAmpar(r?.panelCm,r?.panelYard)??''};
    pickedSources.value=[];productId.value='';products.value=[];
    if(mid&&props.mode==='production'){try{await loadProducts(mid)}catch(e){error.value=e.message}}
});
watch(allModels,()=>{if(scopedSettings.value&&modelId.value&&!selected.value)modelId.value='';});
watch(role,()=>{pickedSources.value=[]});
watch(tab,()=>{resetBulkProducts();});
watch(()=>props.userId,()=>{clearLengths();damage.value=blankDamage();massQc.value=null;qcChecked.value=[];qcWorker.value='';splitForm.value=null;splitError.value='';fabricChecked.value=[];fabricActual.value={};fabricReconcileOpen.value=false;fabricStatusSearch.value='';fabricStatusFilter.value='all';stockChecked.value=[];shown.value=false;data.value={models:[],fabric:[],lots:[],batches:[]};modelId.value='';pending.value=null;qc.value=null;batchSearch.value='';correctionPart.value='';correctionForm.value=null;cutRows.value=[];batchRows.value=[];pickedSources.value=[];worker.value='';cutter.value='';cutChecked.value=[];sewChecked.value=[];cutFilter.value='';sewFilter.value='';cutDate.value=today();sewDate.value=today();singleTypes.value={};bulkSingleFabric.value='';singleFabric.value='';manualSewQty.value=null;clearBulk();bulkQuery.value='';bulkFamily.value='';bulkSize.value='';bulkColor.value='';entryMode.value='bulk';showArchivedBatches.value=false;});
function newId(){return crypto.randomUUID();}
function pendingKey(){return 'fashion-os-combination-pending-'+props.userId;}
function remember(body){pending.value=body;try{localStorage.setItem(pendingKey(),JSON.stringify(body));}catch(_){/* retry stays in memory */}}
function clearPending(){pending.value=null;try{localStorage.removeItem(pendingKey());}catch(_){/* no local storage */}}
watch(shown,visible=>{if(visible&&!pending.value){try{const saved=localStorage.getItem(pendingKey());if(saved)pending.value=JSON.parse(saved);}catch(_){/* ignore invalid local record */}}},{immediate:true});
async function write(body,message){
    if(!canWrite.value)return;
    if(!window.confirm(message))return;
    remember({...body,independent:!!data.value.independent,live:!!data.value.live,operationId:newId()});
    await retry();
}
async function retry(){
    if(!pending.value||busy.value||!props.subscriptionActive||!pendingInScope.value)return;
    busy.value=true;error.value='';notice.value='';
    const body=pending.value;
    try{
        const result=await request(body);
        clearPending();
        notice.value='Pencatatan berhasil. Data tersimpan di server.';
        if(body.action==='manualCut'){clearLengths();notice.value='Hasil potong tersimpan. Lanjutkan ke Serahkan ke penjahit. Stok Kain tetap.';}
if(body.action==='cut'||body.action==='cutMany'){cutRows.value=[];cutChecked.value=[];cutFilter.value='';pickedSources.value=[];if(body.action==='cutMany')notice.value='Berhasil menyimpan '+result.rows+' baris dari '+result.sources+' sumber kain dalam satu sesi.';}
        if(body.action==='reserve'||body.action==='reserveMany'){manualSewQty.value=null;batchRows.value=[];sewChecked.value=[];sewFilter.value='';clearBulk();tab.value='batches';if(body.action==='reserveMany')notice.value='Berhasil membuat '+result.rows+' batch varian dalam satu sesi jahit.';}
        if(body.action==='finish'||body.action==='cancel')qc.value=null;
        if(body.action==='finishMany'){massQc.value=null;qcChecked.value=[];notice.value=result.rows+' batch selesai. '+result.good+' pcs masuk inventaris; '+result.reject+' pcs tidak lolos.';}
        if(body.action==='defect'){damage.value={...damage.value,part:'',cm:''};notice.value='Cacat kain tercatat · '+money(result.cost);}
        if(body.action==='correctCut'||body.action==='deleteCut'){correctionForm.value=null;notice.value='Potongan diperbarui. Stok Kain tetap.';}

        if(body.action==='reconcileFabric'){fabricChecked.value=[];fabricActual.value={};fabricReconcileOpen.value=false;notice.value=result.reconciled+' sumber kain berhasil diverifikasi. Saldo fisik tersedia kembali sesuai hasil pemeriksaan. Pengeluaran tidak berubah.';}
        if(body.action==='deleteCuts'){stockChecked.value=[];correctionForm.value=null;notice.value=result.deleted+' catatan dihapus. Stok Kain tetap.';}
        if(body.action==='deleteBatch'){qc.value=null;notice.value=body.expectedStatus==='reserved'?'Batch dibatalkan dan dihapus dari daftar. Stok potongan dan modal dikembalikan.':'Batch dihapus dari riwayat aktif. Catatan arsip dan saldo historis tetap tersimpan.';}
        if(body.action==='restoreBatchHistory')notice.value='Batch ditampilkan kembali dalam riwayat.';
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
    if(!m||!canWrite.value||(scopedSettings.value&&!settingsFormVisible.value))return;
    const previous=knownPatterns(m.namaModel,m.ukuran,allModels.value);
    const changed=previous.some(p=>normalize(p)!==normalize(recipeForm.value.pattern));
    const warning=changed?' Kode pola berubah: potongan versi lama tetap tersimpan dan tidak akan dialokasikan ke versi baru. Pastikan stok lama sudah ditangani.':'';
    const {mainCm,panelCm,...fields}=recipeForm.value;
    const mainYard=cmToYard(mainCm),panelYard=cmToYard(panelCm);
    if(!(mainYard>0)||!(panelYard>0)||mainYard>1000||panelYard>1000){error.value='Isi ampar utama dan kombinasi dalam cm dengan benar.';return;}
    write({action:'recipe',modelId:modelId.value,mainCm:Number(mainCm),recipe:{...fields,panelCm:Number(panelCm),panelYard}},'Simpan standar ampar cm untuk '+m.namaModel+' ukuran '+m.ukuran+' (seluruh warna)? ID, stok, biaya lot dan SKU lama tetap.'+warning);
}
function alreadyQueued(f){
    if(!ready.value)return false;
    const key=keyFor(selected.value,role.value);
    return cutRows.value.some(r=>r.fabricId===f.id&&rowKey(r)===key);
}
function selectAllSources(){
    pickedSources.value=matchingFabric.value.filter(f=>sourceAvailable(f)>0&&!alreadyQueued(f)).slice(0,Math.max(0,60-cutRows.value.length)).map(f=>f.id);
}
function addCutSources(){
    if(!canWrite.value||!ready.value)return;
    const ids=new Set(pickedSources.value);
    for(const f of matchingFabric.value){
        if(!ids.has(f.id)||alreadyQueued(f)||sourceAvailable(f)<=0||cutRows.value.length>=60)continue;
        cutRows.value.push({rowId:newId(),modelId:modelId.value,role:role.value,fabricId:f.id,lengthCm:standardCm(selected.value,role.value)??'',yard:'',qty:'',workerId:defaultWorker('cut')});
    }
    pickedSources.value=[];
}
function saveCut(){
    if(!canWrite.value)return;
    if(!cutDate.value){error.value='Pilih tanggal hasil potong.';return;}
    if(!cutValid.value){cutFilter.value='';error.value='Belum bisa menyimpan: '+invalidCutRows.value.length+' baris perlu dilengkapi. Periksa daftar di dekat tombol Simpan.';return;}
    const rows=cutRows.value.map(r=>({modelId:r.modelId,role:r.role,fabricId:r.fabricId,workerId:r.workerId,method:'output',qty:Number(r.qty),lengthCm:Number(r.lengthCm),...(r.yard!==''&&r.yard!=null?{measuredYard:Number(r.yard)}:{})}));
    write({action:'cutMany',rows,workDate:cutDate.value},'Simpan '+rows.length+' baris pemotongan dari '+cutTotals.value.sources+' sumber? Seluruh baris harus valid. Yard berkurang dan hasil potong menjadi stok komponen.');
}
function addBatchRow(){
    if(!canWrite.value||!ready.value||!products.value.some(p=>p.id===productId.value)||!Number.isSafeInteger(Number(batchQty.value))||Number(batchQty.value)<=0)return;
    const existing=batchRows.value.find(r=>r.productId===productId.value&&r.workerId===defaultWorker('sew'));
    if(existing){existing.qty=Number(existing.qty)+Number(batchQty.value);}
    else if(batchRows.value.length<30)batchRows.value.push({rowId:newId(),modelId:modelId.value,productId:productId.value,qty:Number(batchQty.value),workerId:defaultWorker('sew')});
    manualSewQty.value=null;
}
function reserve(){
    if(!canWrite.value)return;
    if(!batchValid.value||!sewDate.value){sewFilter.value='';error.value='Lengkapi pekerja, jumlah, tanggal, saldo dan tarif seluruh batch; gabungkan varian duplikat untuk pekerja yang sama.';return;}
    const rows=batchRows.value.map(({modelId,productId,qty,workerId})=>({modelId,productId,qty:Number(qty),workerId}));
    write({action:'reserveMany',rows,workDate:sewDate.value},'Alokasikan '+rows.length+' baris / '+batchTotalQty.value+' pcs kepada '+new Set(rows.map(r=>r.workerId)).size+' pekerja? Semua saldo diperiksa bersama.');
}
function openQc(b){massQc.value=null;qc.value={batchId:b.id,finishedDate:today(),qty:b.qty,materialCost:b.materialCost,good:'',labor:Math.round(b.qty*b.suggestedLaborRate),accessories:0,processCostVersion:b.processCostVersion||0,cuttingCost:b.cuttingCost||0,otherProcessCost:b.otherProcessCost||0,repairCostUnverified:unverifiedRepair(b)};}
function finish(){
    write({action:'finish',batchId:qc.value.batchId,good:qc.value.good,labor:qc.value.labor,accessories:qc.value.accessories,finishedDate:qc.value.finishedDate},'Pastikan penjahitan dan QC selesai. Produk lolos QC akan masuk inventaris satu kali; sisanya dicatat tidak lolos. Modal seluruh batch dihitung ke produk lolos QC.');
}
</script>

<template>
<section class="production-workspace border border-slate-200 rounded-2xl bg-white p-4 sm:p-6 mb-6">
    <div v-if="mode==='settings'" class="flex flex-wrap justify-between items-center gap-2">
        <h3 class="font-bold text-lg">Spesifikasi Produksi{{scopedSettings?' · '+settingsLabel:''}}</h3>
        <button type="button" @click="info=!info">Panduan</button>
        <button type="button" class="workspace-primary" :disabled="busy" @click="openPanel">{{shown?'Tutup':'Atur spesifikasi'}}</button>
    </div>
    <nav v-else class="workspace-tabs" aria-label="Alur produksi">
        <button v-for="t in [{id:'manual',name:'Potong kain'},{id:'stock',name:'Sisa potongan'},{id:'reserve',name:'Serahkan ke penjahit'+(batchRows.length?' ('+batchRows.length+')':'')},{id:'batches',name:'Terima & QC'},{id:'defects',name:'Cacat kain'}]" :key="t.id" type="button" class="workspace-tab" :disabled="busy" :aria-pressed="shown&&tab===t.id" :class="shown&&tab===t.id?'is-active':''" @click="chooseStage(t.id)">{{ t.name }}</button>
        <button v-if="shown" type="button" :disabled="busy" class="text-sm font-semibold px-2 text-indigo-700" @click="reload">Muat ulang</button>
        <button v-if="shown" type="button" class="text-sm font-semibold px-2" @click="shown=false">Tutup</button>
    </nav>
    <div v-if="info" class="border rounded-lg bg-slate-50 p-4 mt-3 text-sm text-slate-700 space-y-2">
        <template v-if="mode==='settings'"><h4 class="font-bold">Panduan spesifikasi produksi</h4><p>Pilih varian dari model yang sedang dikelola. Model bahan tunggal tidak memerlukan panel tambahan. Untuk model dengan komponen tambahan, spesifikasi panel berlaku pada semua warna dalam ukuran yang dipilih. Periksa ampar dalam cm (1 yard = 90 cm). Pengaturan tidak mengubah stok atau biaya historis.</p></template><template v-else><h4 class="font-bold">Alur produksi</h4>
<p>Pilih varian dan kain dari Pengaturan, lalu isi cm per baju dan jumlah potong. Di bagian Jahit, pilih hasil potong yang siap dan cocokkan SKU. Hanya barang lolos QC yang menambah inventaris.</p>
<p>Gunakan Cacat kain untuk mencatat panjang bagian yang diganti. Nilainya terpisah dari HPP, jumlah produksi dan pembayaran pekerja.</p>

        </template><button type="button" class="text-indigo-600 font-semibold" @click="info=false">Tutup Informasi</button>
    </div>
    <div v-if="shown" class="mt-4 space-y-4">
        <div v-if="splitForm" class="fixed inset-0 z-50 bg-slate-900/45 flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-label="Pembagian pekerjaan">
          <section class="bg-white rounded-xl shadow-xl p-5 w-full max-w-lg space-y-3 max-h-[90vh] overflow-auto"><div class="flex justify-between gap-3"><div><h4 class="text-lg font-bold">Bagi pekerjaan ke pekerja lain</h4><p class="text-sm text-slate-500">{{splitOriginal?rowTitle(splitOriginal):'Varian tidak tersedia'}}</p></div><button type="button" class="text-slate-600" @click="splitForm=null">Tutup</button></div>
            <p class="text-sm">Jumlah awal: <strong>{{Number.isFinite(splitForm.total)?splitForm.total:0}} pcs</strong>. Total hasil tidak bertambah.</p>
            <p v-if="splitWorkers.length<2" class="text-sm text-amber-800">Daftarkan minimal dua pekerja aktif di Pengaturan → Daftar Pekerja Produksi. Muat ulang setelah menambah nama.</p>
            <p v-if="!(splitForm.total>=2)" class="text-sm text-amber-800">Isi jumlah aktual minimal 2 pcs pada baris asal sebelum membagi.</p>
            <label class="block text-sm font-semibold">Pekerja pertama<select v-model="splitForm.from" class="w-full border rounded p-2 mt-1"><option value="">Pilih nama</option><option v-for="w in splitWorkers" :key="w.id" :value="w.id">{{w.name}}</option></select></label>
            <label class="block text-sm font-semibold">Pekerja kedua<select v-model="splitForm.to" class="w-full border rounded p-2 mt-1"><option value="">Pilih nama</option><option v-for="w in splitWorkers.filter(w=>w.id!==splitForm.from)" :key="w.id" :value="w.id">{{w.name}}</option></select></label>
            <label class="block text-sm font-semibold">Jumlah untuk pekerja kedua (pcs)<input type="number" min="1" :max="Math.max(1,splitForm.total-1)" step="1" :value="splitForm.qty" @input="updateSplitQty($event.target.value)" class="w-full border rounded p-2 mt-1"></label>
            <label v-if="splitForm.kind==='cut'&&splitOriginal&&splitOriginal.yard!==''&&splitOriginal.yard!=null" class="block text-sm font-semibold">Yard terukur untuk pekerja kedua<input type="number" min="0.000001" step="any" v-model.number="splitForm.yard" class="w-full border rounded p-2 mt-1"></label>
            <div class="grid grid-cols-2 gap-2 bg-slate-50 rounded p-3 text-sm"><div>{{workerName(splitForm.from)}}<strong class="block">{{Math.max(0,splitForm.total-(Number(splitForm.qty)||0))}} pcs</strong></div><div>{{workerName(splitForm.to)}}<strong class="block">{{Number(splitForm.qty)||0}} pcs</strong></div></div>
            <p v-if="splitError" role="alert" class="text-sm text-red-700">{{splitError}}</p><div class="flex gap-2 justify-end"><button type="button" @click="splitForm=null" class="border rounded px-3 py-2 text-sm">Batal</button><button type="button" @click="applySplit" :disabled="!canWrite" class="bg-indigo-600 text-white rounded px-4 py-2 text-sm font-semibold disabled:opacity-50">Terapkan pembagian</button></div>
          </section>
        </div>
        <p v-if="error" class="p-3 rounded-lg bg-red-50 text-red-700 text-sm">{{ error }}</p>
        <p v-if="notice" class="p-3 rounded-lg bg-emerald-50 text-emerald-700 text-sm">{{ notice }}</p>
        <div v-if="pending" class="p-3 rounded-lg border border-amber-300 text-sm">
            <p v-if="!pendingInScope">Ada permintaan lama yang belum terkonfirmasi untuk model atau menu lain. Buka model asal atau halaman produksi untuk menyelesaikannya. Tidak akan dikirim dari model ini.</p><p v-else>Permintaan belum terkonfirmasi. Jangan input ulang. Tombol ini mengirim ID operasi yang sama untuk mencegah pencatatan ganda.</p>
            <button type="button" :disabled="busy || !subscriptionActive || !pendingInScope" class="mt-2 font-bold text-indigo-600 disabled:opacity-50" @click="retry">Coba lagi permintaan yang sama</button>
        </div>
<section v-if="mode==='production'&&tab==='manual'" class="bulk-panel space-y-4 text-sm">
<h4 class="font-bold text-lg">Catat hasil potong</h4>
<p class="text-slate-500">Harga mengikuti Pengaturan. Isi cm per baju dan jumlah potong. Isi panjang roll sekali. Untuk kain dan warna yang sama, kosongkan baris berikutnya jika masih memakai roll tadi. Isi lagi saat mulai roll baru, meski panjangnya sama.</p>
<fieldset :disabled="!canWrite" class="space-y-4">
<div class="grid sm:grid-cols-2 gap-3">
<label>Panjang 1 yard<select v-model.number="cutUnit" class="block w-full rounded-lg border p-2"><option :value="90">90 cm · ampar Fashion OS</option><option :value="91.44">91,44 cm · standar</option></select></label>
<label>Tanggal potong<input class="block w-full rounded-lg border p-2" type="date" v-model="cutDate" :max="today()"></label>
<label>Tukang potong<select class="block w-full rounded-lg border p-2" :value="defaultWorker('cut')" @change="cutter=$event.target.value"><option value="">{{cutters.length?'Pilih nama':'Tambahkan di Pengaturan'}}</option><option v-for="w in cutters" :key="w.id" :value="w.id">{{w.name}}</option></select></label>
</div>
<section ref="picker" class="cut-picker">
<label class="block font-semibold">1. Pilih model
<select v-model="cutFamily" @change="changeCutFamily" class="mt-2 block w-full rounded-lg border p-2.5 bg-white">
<option value="">Pilih model dari Pengaturan</option><option v-for="name in bulkFamilies" :key="name" :value="name">{{name}}</option>
</select></label>
<p v-if="!bulkFamilies.length&&!busy">Belum ada model aktif dengan warna dan ukuran di Pengaturan.</p>
<fieldset v-if="cutFamily"><legend>2. Centang warna</legend>
<div class="pick-options"><label v-for="c in colorChoices" :key="c"><input type="checkbox" :checked="cutColors.includes(c)" @change="toggleColor(c,$event.target.checked)">{{c}}</label>
<button type="button" @click="chooseColors(cutColors.length===colorChoices.length?[]:[...colorChoices])">{{cutColors.length===colorChoices.length?'Hapus pilihan warna':'Semua warna'}}</button></div></fieldset>
<fieldset v-if="colorRows.length"><legend>3. Centang ukuran per warna</legend>
<div v-for="g in colorRows" :key="g.color" class="size-row"><b>{{g.color}}</b>
<div class="pick-options"><label v-for="m in g.items" :key="m.id" :class="{'already-added':inList.has(m.id)}">
<input type="checkbox" v-model="cutIds" :value="m.id" :aria-label="[cutFamily,g.color,m.ukuran].join(' ')" :disabled="inList.has(m.id)">{{m.ukuran}}<small v-if="inList.has(m.id)">ditambahkan</small></label>
<button type="button" @click="selectSizes(g.items,true)">Semua ukuran</button>
<button type="button" v-if="g.items.some(m=>cutIds.includes(m.id))" @click="selectSizes(g.items,false)">Bersihkan</button></div>
</div></fieldset>
<div v-if="pendingCuts.length" class="space-y-2 border-t pt-3">
<p class="text-slate-600">Pilihan tetap tersimpan saat Anda mengganti model.</p>
<div class="flex flex-wrap gap-2"><button type="button" v-for="m in pendingCuts" :key="m.id" class="rounded-lg px-2 py-1 bg-indigo-50 text-indigo-800" @click="selectSizes([m],false)">{{m.namaModel}} · {{m.warna}} · {{m.ukuran}} ×</button></div>
<div class="flex flex-wrap gap-3 items-end"><label>Pcs per varian (opsional)<input type="number" min="1" step="1" v-model.number="sameCount" class="mt-1 block rounded-lg border p-2 w-full" placeholder="Isi jika sama"></label>
<button type="button" class="workspace-primary" @click="addChecked" :disabled="pendingCuts.length>room">Tambahkan {{pendingCuts.length}} varian</button>
<button type="button" class="text-slate-600 py-2" @click="cutIds=[];sameCount=''">Kosongkan pilihan</button></div>
<p v-if="pendingCuts.length>room" role="alert" class="text-amber-800">Tersisa {{room}} baris. Kurangi pilihan sebelum menambahkan.</p>
</div></section>
<h4 v-if="actualLines.length" class="font-bold">Daftar potong · {{actualLines.length}} varian</h4>
<div v-for="(line,i) in actualLines" :key="i" class="rounded-xl border bg-slate-50 p-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
<div v-if="actualModel(line)" class="col-span-full flex flex-wrap items-center gap-x-5 gap-y-1"><b>{{i+1}} · {{actualModel(line).namaModel}}</b><span>Warna <strong>{{actualModel(line).warna}}</strong></span><span>Ukuran <strong>{{actualModel(line).ukuran}}</strong></span></div>
<p v-else class="text-red-700">Varian sudah tidak aktif. Hapus baris ini dan pilih ulang.</p>
<label>Kain utama<select class="block w-full rounded-lg border p-2" :value="fabricOf(line)?.namaKain||''" @change="line.fabric=$event.target.value"><option value="">Pilih kain</option><option v-for="f in fabricsFor(line)" :key="f.id" :value="f.namaKain">{{f.namaKain}}</option></select>
<span v-if="fabricOf(line)" class="text-indigo-700">{{money(fabricOf(line).hargaPerYard)}} / yard</span><span v-else-if="line.mid&&!fabricsFor(line).length" class="text-amber-800">Lengkapi kain dan warna di Pengaturan.</span></label>
<label>Cm per baju<input min="0.01" class="block w-full rounded-lg border p-2" type="number" step="0.01" v-model.number="line.used"></label>
<label>Hasil (pcs)<input min="1" step="1" class="block w-full rounded-lg border p-2" type="number" v-model.number="line.qty"></label>
<label>Panjang roll (yard)<input type="number" min="0.01" step="0.01" inputmode="decimal" v-model.number="line.yards" :placeholder="yardHint(i,'main')||'Contoh 60 atau 55'" class="block w-full rounded-lg border p-2"><small class="text-indigo-700">{{yardHint(i,'main')||(line.yards>0?Number((line.yards*cutUnit).toFixed(2))+' cm':'')}}</small></label>
<p class="sm:col-span-1 lg:col-span-3 self-center font-semibold text-indigo-800">{{line.used||0}} cm × {{line.qty||0}} pcs = {{Number((line.used*line.qty).toFixed(2))}} cm</p>
<template v-if="actualRecipe(line)"><p class="sm:col-span-2">Panel · {{actualRecipe(line).panelFabric}} · {{actualRecipe(line).panelColor}}<br>{{fabricOf(line,'panel')?money(fabricOf(line,'panel').hargaPerYard)+' / yard':'Lengkapi harga dan warna di Pengaturan'}}. Kosongkan jika memakai panel lama.</p>
<label>Cm per panel<input min="0.01" type="number" step="0.01" class="block w-full rounded-lg border p-2" v-model.number="line.panel"></label>
<label>Panel (set)<input type="number" class="block w-full rounded-lg border p-2" v-model.number="line.panelQty"></label>
<label v-if="line.panelQty">Panjang roll panel (yard)<input type="number" min="0.01" step="0.01" inputmode="decimal" v-model.number="line.panelYards" :placeholder="yardHint(i,'panel')||'Contoh 55'" class="block w-full rounded-lg border p-2"></label></template>
<div class="col-span-full flex justify-between"><button type="button" class="text-indigo-700" @click="addActual(line.mid,fabricOf(line)?.namaKain)" :disabled="!room">+ Salin varian</button><button type="button" class="text-red-600" @click="removeActual(i)">Hapus baris</button></div></div>
<section v-if="rollSummary.length" class="space-y-3 rounded-xl bg-indigo-50 p-4">
<h4 class="font-bold text-indigo-950">Pembagian roll dalam sesi ini</h4>
<p>Jika panjang belum diisi, batas pemakaian tidak diperiksa. Sisa tidak dibawa ke sesi berikutnya.</p>
<div v-for="g in rollSummary" :key="g.key" class="grid gap-3 sm:grid-cols-3 items-center border-t border-indigo-100 pt-3">
<div><strong>{{g.title}}</strong><p>{{g.count}} baris · {{money(g.cost)}}</p></div>
<div><strong>{{g.capacity===''?'Panjang belum diisi':g.capacity+' yard'}}</strong><p>{{g.parts.join(' · ')}}</p></div>
<div>Terpakai {{g.used/100}} cm<strong v-if="g.left!==null" class="block" :class="g.left<0?'text-rose-700':'text-emerald-700'">{{g.left<0?'Kurang':'Sisa'}} {{Math.abs(g.left)}} cm</strong></div></div>
</section>
<div v-if="actualLines.length" class="flex flex-wrap gap-3 items-center justify-between"><button type="button" class="text-indigo-700 font-bold" @click="openCutPicker">+ Pilih model lain</button>
<strong>{{actualCuts.filter(r=>r.role==='main').reduce((n,r)=>n+Number(r.qty),0)}} pcs · {{rollSummary.reduce((n,g)=>n+g.used,0)/100}} cm · {{money(actualCost)}}</strong>
<button type="button" class="workspace-primary" @click="saveActual">Simpan hasil potong</button></div>
</fieldset></section>
<section v-if="mode==='production'&&tab==='defects'" class="bulk-panel space-y-4 text-sm">
<h4 class="text-lg font-bold">Cacat kain</h4>
<p>Isi total panjang bagian yang diganti. Biaya dicatat terpisah tanpa mengubah HPP, jumlah potong, jahit, stok atau Keuangan.</p>
<form @submit.prevent="saveDamage"><fieldset :disabled="!canWrite" class="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
<label>Tanggal<input type="date" v-model="damage.date" :max="today()" required class="block w-full rounded-lg border p-2"></label>
<label>Model · warna · ukuran<select v-model="damage.mid" required @change="damage.role='main';damage.fabric='';damage.batchId=''" class="block w-full rounded-lg border p-2"><option value="">Pilih varian</option><option v-for="m in bulkVariants" :key="m.id" :value="m.id">{{m.namaModel}} · {{m.warna}} · {{m.ukuran}}</option></select><small v-if="damage.batchId">Batch {{damage.batchId}}</small></label>
<label v-if="actualRecipe(damage)">Komponen<select v-model="damage.role" class="block w-full rounded-lg border p-2"><option value="main">Utama</option><option value="panel">Panel · {{actualRecipe(damage).panelColor}}</option></select></label>
<label>Kain<select required class="block w-full rounded-lg border p-2" :value="damageFabric?.namaKain||''" @change="damage.fabric=$event.target.value"><option value="">Pilih kain</option><option v-for="f in fabricsFor(damage,damage.role)" :key="f.id" :value="f.namaKain">{{f.namaKain}}</option></select><small v-if="damage.mid&&!fabricsFor(damage,damage.role).length">Lengkapi kain dan warna di Pengaturan.</small></label>
<label>Bagian cacat<input v-model.trim="damage.part" required maxlength="80" list="partsList" placeholder="Contoh Lengan kanan" class="block w-full rounded-lg border p-2"><datalist id="partsList"><option>Lengan</option><option>Belakang</option><option>Depan</option><option>Kerah</option><option>Manset</option></datalist></label>
<label>Total panjang (cm)<input type="number" min="0.01" max="1000000" step="0.01" required v-model.number="damage.cm" class="block w-full rounded-lg border p-2"></label>
<label>Panjang 1 yard<select v-model.number="damage.basis" class="block w-full rounded-lg border p-2"><option :value="90">90 cm · ampar Fashion OS</option><option :value="91.44">91,44 cm · standar</option></select></label>
<div class="col-span-full bg-indigo-50 rounded-lg p-4 flex flex-wrap gap-3 items-center justify-between"><div>{{damage.cm||0}} cm ÷ {{damage.basis}} × {{money(damageFabric?.hargaPerYard||0)}} / yard<strong class="text-xl block text-indigo-900">{{money(damageCost)}}</strong></div><button class="workspace-primary" :disabled="!damageFabric">Simpan cacat</button></div>
</fieldset></form>
<h4 class="font-bold">Riwayat cacat · {{data.defects?.length||0}} catatan terbaru · {{money((data.defects||[]).reduce((n,d)=>n+d.cost,0))}}</h4>
<p v-if="!data.defects?.length">Belum ada cacat kain.</p>
<div v-for="d in data.defects" :key="d.id" class="flex justify-between flex-wrap gap-2 border-t py-3"><div><strong>{{d.model}} · {{d.color}} · {{d.size}} · {{d.part}}</strong><p class="text-slate-500">{{d.date}} · {{d.fabric}} · {{d.cm}} cm ÷ {{d.basis}} × {{money(d.rate)}} <span v-if="d.batchId">· Batch {{d.batchId}}</span></p></div><strong>{{money(d.cost)}}</strong></div>
</section>

<div v-if="mode==='production'&&(tab==='cut'||tab==='reserve')" class="space-y-4">
            <div class="workspace-metrics">
                <div><span>Varian produksi</span><strong>{{ bulkVariants.length }}</strong></div>
                <div><span>Sisa potongan utama</span><strong>{{ data.lots.filter(l=>l.role==='main').reduce((n,l)=>n+l.remaining,0) }}</strong></div>
                <div><span>Daftar jahit</span><strong>{{ batchTotalQty }} <small>pcs</small></strong></div>
                <div><span>Batch dalam proses</span><strong>{{ activeBatches.length }}</strong></div>
            </div>
            <div class="workspace-mode"><button type="button" :class="entryMode==='bulk'?'is-active':''" @click="entryMode='bulk'">Input massal</button><button type="button" :class="entryMode==='single'?'is-active':''" @click="entryMode='single'">Satu model / detail stok</button></div>
        </div>
        <section v-if="mode==='production'&&tab==='cut'" class="bulk-panel space-y-3"><div class="flex flex-wrap justify-between gap-2"><div><p class="workspace-kicker">GUDANG KAIN · STATUS FISIK</p><h4 class="font-bold">Ketersediaan kain produksi</h4><p class="text-xs text-slate-500">Status keuangan terpisah dari pemakaian fisik. Kain yang sudah dicatat pengeluarannya tetap dapat dipotong selama saldonya tersedia.</p></div><button v-if="legacyFabrics.length" type="button" @click="openFabricReconcile" :disabled="!canWrite" class="bg-indigo-600 text-white rounded px-3 py-2 text-sm font-semibold">Verifikasi stok lama ({{legacyFabrics.length}})</button></div>
            <p v-if="legacyFabrics.length" class="bg-amber-50 text-amber-900 rounded p-3 text-sm">Sistem lama mengosongkan saldo saat Selesai grup. {{legacyFabrics.length}} sumber perlu verifikasi fisik sebelum dapat digunakan kembali. Saran saldo berasal dari catatan penyelesaian lama, bukan pengukuran fisik.</p>
            <details><summary class="cursor-pointer text-indigo-700 font-semibold text-sm">Lihat semua status kain ({{fabricOverview.length}})</summary><div class="flex flex-wrap gap-2 my-2"><input v-model="fabricStatusSearch" placeholder="Cari kode, bahan, warna" class="border rounded p-2 text-sm"><select v-model="fabricStatusFilter" class="border rounded p-2 text-sm"><option value="all">Semua status</option><option v-for="x in ['Belum dipotong','Sebagian terpakai','Habis dipotong','Perlu verifikasi']" :key="x">{{x}}</option></select></div><div class="max-h-72 overflow-auto"><table class="w-full text-left text-xs"><thead class="bg-slate-50"><tr><th class="p-2">Kode / kain</th><th class="p-2">Pembelian</th><th class="p-2">Sisa fisik</th><th class="p-2">Status produksi</th><th class="p-2">Keuangan</th></tr></thead><tbody><tr v-for="f in visibleFabricOverview" :key="f.id" class="border-b"><td class="p-2"><strong>{{f.kodeKain}}</strong><small class="block">{{f.namaKain}} · {{f.warna}}</small></td><td class="p-2">{{basisLabel(f.jumlahBeliYard||0)}} yard</td><td class="p-2">{{f.legacyClosed?'Belum diverifikasi':basisLabel(f.sisaYard||0)+' yard'}}</td><td class="p-2">{{fabricStatus(f)}}</td><td class="p-2">{{f.financeComplete?'Pengeluaran tercatat':'Belum tercatat'}}</td></tr></tbody></table></div></details>
            <div v-if="fabricReconcileOpen" class="border border-indigo-200 rounded-lg p-3 space-y-3"><div class="flex justify-between"><strong>Verifikasi saldo fisik kain lama</strong><button type="button" @click="fabricReconcileOpen=false" class="text-slate-600 text-xs">Tutup</button></div><p class="text-xs text-slate-500">Centang sumber yang sudah diperiksa. Sesuaikan yard aktual; masukkan 0 jika benar-benar habis. Angka saran tidak boleh dianggap sebagai stok fisik tanpa pemeriksaan.</p><div class="flex gap-3"><button type="button" @click="fabricChecked=legacyFabrics.filter(f=>fabricActual[f.id]!==''&&fabricActual[f.id]!=null).slice(0,100).map(f=>f.id)" class="text-indigo-700 text-xs font-semibold">Pilih semua dengan saldo terisi (maks. 100)</button><button type="button" @click="fabricChecked=[]" class="text-xs">Kosongkan</button></div><div class="overflow-auto max-h-96"><table class="w-full text-xs text-left"><thead class="bg-slate-50"><tr><th class="p-2">Pilih kain</th><th class="p-2">Beli (yard)</th><th class="p-2">Saran saldo lama</th><th class="p-2">Sisa fisik aktual (yard)</th></tr></thead><tbody><tr v-for="f in legacyFabrics" :key="f.id" class="border-b"><td class="p-2"><label class="flex gap-2"><input type="checkbox" v-model="fabricChecked" :value="f.id" :disabled="!canWrite"><span><strong>{{f.kodeKain}}</strong><small class="block">{{f.namaKain}} · {{f.warna}}</small></span></label></td><td class="p-2">{{basisLabel(f.jumlahBeliYard||0)}}</td><td class="p-2">{{f.suggestedYard==null?'Tidak tersedia':basisLabel(f.suggestedYard)}}</td><td class="p-2"><input type="number" min="0" :max="f.jumlahBeliYard" step="any" v-model.number="fabricActual[f.id]" :disabled="!canWrite" class="border rounded p-2 w-28"></td></tr></tbody></table></div><button type="button" @click="saveFabricReconcile" :disabled="!canWrite||!validFabricReconcile" class="bg-indigo-600 text-white rounded px-4 py-2 text-sm font-semibold disabled:opacity-50">Simpan {{selectedFabricReconcile.length}} saldo terverifikasi</button></div>
        </section>
        <div v-if="mode==='production'&&entryMode==='bulk'&&(tab==='cut'||tab==='reserve')" class="bulk-panel space-y-4">
            <div class="flex flex-wrap justify-between items-start gap-2">
                <div><p class="workspace-kicker">LANGKAH 01</p><h4 class="font-bold text-base">Pilih model produk</h4><p class="text-sm text-slate-500">Pilih varian yang siap dijahit. Jumlah mengikuti sisa hasil potong dan dapat dikurangi saat penyerahan.</p></div>
                <span class="bulk-count">{{ bulkSelected.length }} varian dipilih</span>
            </div>
            <div v-if="tab==='cut'" class="workspace-mode"><button type="button" :class="bulkPart==='main'?'is-active':''" @click="changePart('main')">Potong bahan utama</button><button v-if="familyHasPanel" type="button" :class="bulkPart==='panel'?'is-active':''" @click="changePart('panel')">Potong kain kombinasi</button></div>
            <div v-if="panelMode" class="space-y-4">
                <div><h4 class="font-bold">1. Pilih sumber kain kombinasi</h4><p class="text-xs text-slate-500">Saldo fisik dari Stok Kain, termasuk pembelian yang sudah tercatat di Keuangan.</p></div>
                <div class="bulk-roll-list"><label v-for="f in panelSources" :key="f.id"><input type="checkbox" v-model="panelSourceIds" :value="f.id" :disabled="!canWrite"><span><strong>{{f.namaKain}} · {{f.warna}} · {{f.kodeKain}}</strong><small>{{f.jumlahRoll}} roll tercatat · {{basisLabel(sourceAvailable(f))}} yard tersisa · {{f.financeComplete?'Pengeluaran tercatat':'Pengeluaran belum tercatat'}}</small></span></label></div>
                <p v-if="!panelSources.length" class="text-sm text-slate-500">Tidak ada saldo kain sesuai spesifikasi kombinasi.</p>
                <template v-if="chosenPanelSources.length"><label class="block text-sm font-semibold">2. Pilih model<select v-model="panelFamily" class="w-full border rounded p-2 mt-1" :disabled="!canWrite"><option value="">Pilih model</option><option v-for="x in panelFamilies" :key="x">{{x}}</option></select></label>
                <div v-if="panelFamily" class="space-y-2"><div class="flex justify-between"><strong class="text-sm">3. Warna badan utama</strong><button type="button" class="text-indigo-700 text-xs" @click="panelBodyColors=[...panelBodyOptions]">Centang semua</button></div><div class="flex flex-wrap gap-2"><label v-for="c in panelBodyOptions" :key="c" class="border rounded p-2 text-sm flex gap-2"><input type="checkbox" v-model="panelBodyColors" :value="c" :disabled="!canWrite">{{c}}</label></div>
                <div class="flex justify-between"><strong class="text-sm">4. Ukuran</strong><button type="button" class="text-indigo-700 text-xs" @click="panelSizes=[...panelSizeOptions]">Centang semua</button></div><div class="flex flex-wrap gap-2"><label v-for="z in panelSizeOptions" :key="z" class="border rounded p-2 text-sm flex gap-2"><input type="checkbox" v-model="panelSizes" :value="z" :disabled="!canWrite">{{z}}</label></div>
                <p class="text-xs text-slate-500">Warna badan menentukan kecocokan spesifikasi; panel identik masuk satu stok bersama per ukuran dan pola, bukan dikalikan jumlah warna.</p><button type="button" :disabled="!canWrite||!panelCandidates.length||cutRows.length+panelCandidates.length>60" @click="addPanelPlan" class="workspace-primary">+ Tambahkan {{panelCandidates.length}} baris panel</button></div></template>
            </div>
            <template v-else>
            <div class="bulk-filters">
                <label>Nama model<select v-model="bulkFamily" :disabled="!canWrite"><option value="">Semua model</option><option v-for="x in bulkFamilies" :key="x" :value="x">{{ x }}</option></select></label>
                <label v-if="!panelMode">Warna<select v-model="bulkColor" :disabled="!canWrite"><option value="">Semua warna</option><option v-for="x in bulkColors" :key="x" :value="x">{{ x }}</option></select></label>
                <label>Ukuran<select v-model="bulkSize" :disabled="!canWrite"><option value="">Semua ukuran</option><option v-for="x in bulkSizes" :key="x" :value="x">{{ x }}</option></select></label>
                <label>Cari varian<input v-model="bulkQuery" type="search"  :placeholder="panelMode?'Contoh: Salfa Cream M':'Contoh: Salfa hitam L'" :disabled="!canWrite"></label>
            </div>
            <div class="flex flex-wrap justify-between gap-2 items-center text-sm"><span class="text-slate-500">{{ displayVariants.length }} {{panelMode?'spesifikasi panel':'varian'}} sesuai filter</span><div class="flex gap-3"><button type="button" :disabled="!canWrite||!displayVariants.length" @click="selectVisibleVariants" class="text-indigo-700 font-semibold disabled:opacity-50">Pilih semua hasil filter</button><button type="button" :disabled="!canWrite" @click="clearBulk" class="text-slate-500">Kosongkan</button></div></div>
            <div class="bulk-model-list">
                <p v-if="!displayVariants.length" class="p-4 text-sm text-slate-500">Tidak ada varian sesuai filter.</p>
                <label v-for="m in displayVariants" :key="m.id" class="bulk-model-row" :class="bulkIds.includes(m.id)?'is-selected':''"><input type="checkbox" :checked="bulkIds.includes(m.id)" :disabled="!canWrite||(!bulkIds.includes(m.id)&&bulkIds.length>=bulkLimit)" @change="toggleBulkVariant(m.id,$event.target.checked)"><span><strong>{{ m.namaModel }}</strong><small v-if="panelMode">{{m.combinationRecipe.panelFabric}} · {{m.combinationRecipe.panelColor}} · {{m.ukuran}} · {{m.combinationRecipe.pattern}}<br>Stok bersama {{panelColors(m).length}} warna badan</small><small v-else>{{ m.warna }} · {{ m.ukuran }} · {{hasCombinationRecipe(m)?'Kombinasi':'Bahan tunggal'}}</small></span><span class="bulk-size">{{ tab==='reserve'?(availableForSewing(m)||0)+' pcs':m.ukuran }}</span></label>
            </div>
            <details v-if="bulkSelected.length" class="text-xs text-slate-600"><summary class="cursor-pointer">Lihat semua {{ bulkSelected.length }} varian terpilih</summary><div class="flex flex-wrap gap-2 mt-2"><button v-for="m in bulkSelected" :key="m.id" type="button" class="bulk-count" :disabled="!canWrite" @click="toggleBulkVariant(m.id,false)">{{ m.namaModel }} · {{ panelMode?m.combinationRecipe.panelColor:m.warna }} · {{ m.ukuran }} ×</button></div></details>
            <div v-if="tab==='cut'&&bulkSelected.length" class="bulk-step space-y-3">
                <div><p class="workspace-kicker">LANGKAH 02</p><h4 class="font-bold">Pilih komponen dan gulungan kain</h4><p class="text-sm text-slate-500">Gulungan dikelompokkan menurut bahan dan warna. Panel yang identik hanya ditambahkan sekali per ukuran dan pola.</p></div>
                
                <div v-if="singleSelected.length&&bulkPart!=='panel'" class="bg-slate-50 rounded-lg p-3 space-y-3">
                    <div><strong class="text-sm">Bahan utama · semua ukuran</strong><p class="text-xs text-slate-500">Pilih jenis kain sekali untuk semua warna. Sisa gulungan dari model lain tetap tersedia selama jenis kain, warna dan saldo cocok.</p></div>
                    <label v-if="singleFabricOptions.length" class="block text-sm font-semibold">Jenis kain utama<select :value="bulkSingleFabric" @change="chooseSingleFabric($event.target.value)" :disabled="!canWrite" class="w-full border rounded p-2 mt-1"><option value="">Otomatis sesuai stok</option><option v-for="f in singleFabricOptions" :key="f">{{f}}</option></select></label>
                    <div v-if="singleUniformFabric" class="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800"><strong>✓ {{singleUniformFabric}} diterapkan ke seluruh {{singleColorGroups.length}} kelompok warna</strong><p class="text-xs mt-1">Semua ukuran sudah memakai bahan yang sama. Langsung pilih sumber kain di bawah.</p></div>
                    <p v-else class="text-xs font-medium text-slate-600">{{singleResolvedCount}} dari {{singleColorGroups.length}} kelompok warna sudah memiliki bahan.</p>
                    <div class="grid sm:grid-cols-2 lg:grid-cols-3 gap-2">
                      <div v-for="g in singleColorGroups" :key="g.id" class="border rounded-lg bg-white p-3 text-xs space-y-1">
                        <strong>{{g.model}} · {{g.color}}</strong><p class="text-slate-500">{{g.models.map(m=>m.ukuran).join(', ')}}</p>
                        <p v-if="!g.choices.length" class="text-amber-700">Tidak ada saldo fisik yang cocok. Dilewati sementara.</p>
                        <template v-else-if="resolvedSingleFabric(g.models[0])"><p class="text-emerald-700 font-semibold">✓ {{resolvedSingleFabric(g.models[0])}} · Siap pilih kain</p><details v-if="g.choices.length>1" class="text-slate-500"><summary class="cursor-pointer">Ganti bahan (opsional)</summary><select :value="resolvedSingleFabric(g.models[0])" @change="chooseColorFabric(g,$event.target.value)" :disabled="!canWrite" class="w-full border rounded p-2 mt-1"><option v-for="f in g.choices" :key="f">{{f}}</option></select><button v-if="singleTypes[g.id]" type="button" @click="chooseColorFabric(g,'')" :disabled="!canWrite" class="text-indigo-700 mt-1">Ikuti pilihan utama</button></details></template>
                        <template v-else><p class="text-amber-700">{{bulkSingleFabric?'Bahan utama '+bulkSingleFabric+' tidak tersedia untuk warna ini.':'Ada beberapa jenis kain; pilih bahan yang akan digunakan.'}}</p><select :value="''" @change="chooseColorFabric(g,$event.target.value)" :disabled="!canWrite" class="w-full border rounded p-2"><option value="">Pilih bahan</option><option v-for="f in g.choices" :key="f">{{f}}</option></select></template>
                      </div>
                    </div>
                    <p v-if="singleMissingGroups.length||singleNeedsChoice.length" class="text-xs text-amber-700">{{singleMissingGroups.length}} kelompok warna tanpa stok · {{singleNeedsChoice.length}} belum memilih bahan. Warna lainnya tetap bisa diproses.</p>
                </div>
                <div v-if="bulkGroups.length" class="flex flex-wrap justify-between items-center gap-2"><strong class="text-sm">Sumber kain tersedia</strong><button type="button" :disabled="!canWrite" @click="selectAllMatchingSources" class="text-indigo-700 text-xs font-semibold">Centang semua sumber yang cocok</button></div><div v-for="g in bulkGroups" :key="g.id+'-'+g.components[0].key" class="bulk-source-card"><div class="flex flex-wrap justify-between gap-2"><strong>{{ g.fabric }} — {{ g.color }}</strong><span class="bulk-count">{{ g.components.length }} komponen</span></div><p class="text-xs text-slate-500 mt-1">{{ g.components.map(c=>c.label).join(' · ') }}</p><p v-if="!bulkSourcesFor(g).length" class="text-sm text-amber-700 mt-2">Tidak ada saldo kain yang cocok.</p><div v-else class="bulk-roll-list"><label v-for="f in bulkSourcesFor(g)" :key="f.id"><input type="checkbox" :checked="(bulkSources[g.id]||[]).includes(f.id)" :disabled="!canWrite" @change="bulkSources[g.id]=$event.target.checked?[...new Set([...(bulkSources[g.id]||[]),f.id])]:(bulkSources[g.id]||[]).filter(id=>id!==f.id)"><span><strong>{{ f.kodeKain }}</strong><small>{{ f.jumlahRoll }} roll · <strong>{{ basisLabel(sourceAvailable(f)) }} yard tersedia</strong> · {{f.balanceKind==='used'?'Sisa gulungan (pernah terpakai)':'Gulungan utuh'}}<span v-if="f.balanceKind==='used'&&f.jumlahBeliYard"> · awal {{basisLabel(f.jumlahBeliYard)}} yard</span></small></span></label></div></div>
                <p class="text-xs text-slate-500">Kain yang pernah dipakai untuk model lain dapat dipilih selama saldo dan warna cocok. Hanya sumber yang dicentang dimasukkan ke daftar pemotongan. Saldo berkurang saat disimpan, bukan saat memilih.</p><p v-if="uncoveredBulkCount" class="text-xs text-amber-700">{{uncoveredBulkCount}} varian belum memiliki sumber baru yang dicentang; tidak ikut ditambahkan dan tetap terpilih untuk dilanjutkan.</p>
                <button type="button" :disabled="!canWrite||!bulkGroupsReady||!bulkCandidates.length||cutRows.length+bulkCandidates.length>60" @click="addBulkCuts" class="workspace-primary">+ Tambahkan {{ bulkCandidates.length }} baris pemotongan</button><p v-if="cutRows.length+bulkCandidates.length>60" class="text-sm text-amber-700">Maksimal 60 baris per sesi. Kurangi pilihan.</p>
            </div>
            </template>
            <div v-if="tab==='reserve'&&bulkSelected.length" class="bulk-step space-y-3">
                <div><p class="workspace-kicker">LANGKAH 02</p><h4 class="font-bold">Cocokkan produk inventaris</h4><p class="text-sm text-slate-500">SKU otomatis dipilih bila hanya ada satu produk cocok.</p></div>
                <button type="button" :disabled="!canWrite||bulkLoading||bulkSelected.length>30" @click="prepareBulkBatch" class="workspace-primary">{{ bulkLoading?'Memuat produk…':bulkPrepared?'Muat ulang produk':'Cocokkan '+bulkSelected.length+' varian' }}</button><p v-if="bulkSelected.length>30" class="text-sm text-amber-700">Maksimal 30 varian untuk satu sesi jahit.</p>
                <div v-if="bulkPrepared" class="space-y-2"><div v-for="m in bulkSelected" :key="m.id" class="bulk-sku-row"><span><strong>{{ m.namaModel }} — {{ m.warna }} — {{ m.ukuran }}</strong><small v-if="!bulkProducts[m.id]?.length" class="text-red-600">Belum ada produk inventaris yang cocok.</small></span><select v-model="bulkProductChoice[m.id]" :disabled="!canWrite||!bulkProducts[m.id]?.length"><option value="">Pilih SKU</option><option v-for="p in bulkProducts[m.id]||[]" :key="p.id" :value="p.id">{{ p.sku||p.nama }} · stok {{ p.stock }}</option></select></div><p v-if="!bulkBatchReady" class="text-sm text-amber-700">Pilih SKU untuk setiap varian. Jika tidak ada pilihan, periksa model, warna dan ukuran di Inventaris lalu muat ulang produk.</p><button type="button" :disabled="!canWrite||!bulkBatchReady" @click="addBulkBatches" class="workspace-primary">+ Tambahkan semua varian ke daftar jahit</button></div>
            </div>
            <p v-if="bulkError" class="text-sm text-red-700 bg-red-50 p-3 rounded-lg">{{ bulkError }}</p>
        </div>
        <div v-if="mode==='settings'||(entryMode==='single'&&(tab==='cut'||tab==='reserve'))">
            <label v-if="scopedSettings" class="block text-sm font-medium">Varian {{settingsLabel}}<select v-model="modelId" :disabled="busy||!!pending" class="mt-1 w-full border rounded-md p-2 text-sm bg-white"><option value="">Pilih warna dan ukuran</option><option v-for="m in selectableModels" :key="m.id" :value="m.id">{{m.namaModel}} — {{m.warna}} — {{m.ukuran}}</option></select></label><ProductionModelPicker v-else v-model="modelId" :models="selectableModels" :disabled="busy||!!pending" />
            <p v-if="mode==='production'&&!selectableModels.length" class="mt-2 text-sm text-slate-500">Belum ada model produk. Tambahkan model di Pengaturan.</p>
        </div>
        <div v-if="scopedSettings&&selected&&!settingsFormVisible" class="border rounded-lg p-3 space-y-2 text-sm"><strong>{{selected.namaModel}} — {{selected.warna}} — {{selected.ukuran}}</strong><p>Model bahan tunggal. Ampar utama: {{verifiedAmpar(selected.amparCm,selected.yardPerModel)??legacyAmpar(selected.amparCm,selected.yardPerModel)??'Belum diatur'}} cm.</p><p class="text-slate-500">Untuk mengubah ampar utama atau biaya, gunakan Edit pada daftar varian. Panel tambahan tidak wajib.</p><button type="button" :disabled="!canWrite" class="text-indigo-600 font-semibold" v-if="allowsAdditionalComponents(selected)" @click="settingsRecipeEnabled=true">+ Atur komponen kain tambahan</button></div>
        <form v-if="mode==='settings'&&selected&&(!scopedSettings||settingsFormVisible)" @submit.prevent="saveRecipe" class="space-y-3">
            <p class="text-sm font-semibold">Target: {{selected.namaModel}} — ukuran {{selected.ukuran}} (seluruh warna)</p><p class="text-xs text-slate-500">Pengaturan diterapkan pada seluruh warna dari nama model dan ukuran yang dipilih, tanpa mengganti ID. Untuk ukuran lain, pilih variannya lagi.</p>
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
                <label class="text-sm font-medium">Ampar kain utama (cm/pcs)<input v-model.number="recipeForm.mainCm" type="number" min="0.000001" max="91440" step="any" required :disabled="!canWrite" placeholder="Contoh: 171" class="mt-1 w-full border p-2 rounded"></label>
                <label class="text-sm font-medium">Ampar kain kombinasi (cm/set)<input v-model.number="recipeForm.panelCm" type="number" min="0.000001" max="91440" step="any" required :disabled="!canWrite" placeholder="Contoh: 70" class="mt-1 w-full border p-2 rounded"></label>
                <p v-if="selected.combinationRecipe&&(verifiedAmpar(selected.amparCm,selected.yardPerModel)===null||verifiedAmpar(selected.combinationRecipe.panelCm,selected.combinationRecipe.panelYard)===null)" class="sm:col-span-2 text-xs text-amber-700">Pastikan angka ampar utama dan panel dalam cm. Gunakan Sesuaikan Ampar Massal untuk menyesuaikan data lama sekaligus. Simpan menerapkan standar ke semua warna ukuran ini; tidak mengubah stok atau biaya historis.</p>
            </div>
            <button type="submit" :disabled="!canWrite" class="bg-indigo-600 text-white rounded-lg px-4 py-2 font-semibold disabled:opacity-50">Simpan Spesifikasi</button>
        </form>
        <div v-if="mode==='production'&&entryMode==='single'&&ready&&(tab==='cut'||tab==='reserve')" class="grid grid-cols-2 sm:grid-cols-3 gap-2 text-sm">
            <p class="col-span-2 sm:col-span-3 text-xs font-semibold text-indigo-700">Identitas potongan: {{ selectedCombo?patternSizeLabel(selected.combinationRecipe.pattern,selected.ukuran):'Bahan tunggal' }} · Ukuran {{ selected.ukuran }}. Stok ukuran lain tidak digunakan.</p>
            <div class="rounded-lg bg-slate-50 p-3">Potongan utama tersedia <strong class="block text-xl">{{ mainBalance }} set</strong><button type="button" :disabled="busy" @click="openCorrection('main')" class="text-xs font-semibold text-indigo-600 mt-2">Lihat / koreksi potongan</button></div>
            <div v-if="selectedCombo" class="rounded-lg bg-slate-50 p-3">{{ selected.combinationRecipe.panelName }} {{ selected.combinationRecipe.panelColor }} tersedia <strong class="block text-xl">{{ panelBalance }} set</strong><button type="button" :disabled="busy" @click="openCorrection('panel')" class="text-xs font-semibold text-indigo-600 mt-2">Lihat / koreksi potongan</button></div>
            <div class="rounded-lg bg-emerald-50 p-3">Komponen lengkap <strong class="block text-xl">{{ complete }} pcs</strong><button type="button" :disabled="busy" @click="openCorrection('both')" class="text-xs font-semibold text-indigo-600 mt-2">Periksa komponen</button></div>
        </div>
        <section v-if="mode==='production'&&entryMode==='single'&&ready&&correctionPart&&(tab==='cut'||tab==='reserve')" class="border border-indigo-200 rounded-lg p-3 space-y-3">
            <div class="flex justify-between gap-2"><h4 class="font-bold">Koreksi Data Potongan — {{ correctionPart==='main'?'Bahan utama':correctionPart==='panel'?'Bahan kombinasi':'Semua komponen' }}</h4><button type="button" @click="correctionPart='';correctionForm=null" :disabled="busy||!!pending" class="text-indigo-600 text-sm">Tutup</button></div>
            <p class="text-xs text-slate-600">Pilih lot asal yang salah input. Komponen lengkap dihitung otomatis, bukan diubah manual. Hanya lot yang seluruh potongannya masih tersedia boleh dikoreksi. Batch yang sudah selesai tidak diubah.</p>
            <p v-if="!correctionLots.length" class="text-sm text-slate-500">Tidak ada lot dengan saldo tersedia untuk komponen ini. Periksa Batch &amp; Hasil QC apabila stok sudah digunakan.</p>
            <div v-for="l in correctionLots" :key="l.id" class="border p-2 rounded flex flex-wrap justify-between items-center gap-2 text-sm">
                <div><strong>{{ l.component }} — {{ l.color }} — {{ l.size }}</strong><p class="text-xs text-slate-500">{{ l.sourceCode }} · {{ showLength(l) }} · {{ l.remaining }}/{{ l.qty }} set · {{ money(l.costRemaining) }}</p><p v-if="l.lastCorrection" class="text-xs text-indigo-700">Koreksi terakhir: {{ l.lastCorrection.before.qty }} → {{ l.lastCorrection.after.qty }} set · {{ l.lastCorrection.reason }}</p></div>
                <button type="button" :disabled="!canWrite||!correctionAllowed(l)" @click="editCutLot(l)" class="text-sm text-indigo-600 font-semibold disabled:text-slate-400">{{ correctionAllowed(l)?'Koreksi':'Sudah dialokasikan / terpakai' }}</button>
            </div>
        </section>
        <form v-if="mode==='production'&&correctionForm&&correctionLot" @submit.prevent="saveCorrection" class="border border-amber-300 rounded-lg bg-amber-50/50 p-4 space-y-3">
            <h4 class="font-bold">Perbaiki catatan pemotongan</h4>
            <p class="text-sm">{{ correctionLot.component }} — {{ correctionLot.color }} — {{ correctionLot.size }} · Sumber {{ correctionLot.sourceCode }}</p>
            <p class="text-xs text-slate-600">Data tercatat: {{ showLength(correctionLot) }} · {{ correctionLot.qty }} set · modal {{ money(correctionLot.cost) }}</p>
            <label class="block text-sm">Jenis koreksi<select v-model="correctionForm.mode" :disabled="!canWrite" class="w-full border p-2 rounded mt-1"><option value="edit">Perbaiki jumlah hasil potong / yard aktual</option><option value="void">Batalkan catatan salah input (kain belum dipotong)</option></select></label>
            <template v-if="correctionForm.mode==='edit'">
                <div class="grid sm:grid-cols-2 gap-2">
                    <label v-if="correctionLot.measurement?.method==='perPiece'" class="text-sm">Cm per set<input v-model.number="correctionForm.perCm" type="number" min="0.01" step="0.01" required :disabled="!canWrite" class="w-full border p-2 rounded mt-1"></label>
<label v-else class="text-sm">Yard lama<input v-model.number="correctionForm.yard" type="number" min="0.000001" step="any" required :disabled="!canWrite" class="w-full border p-2 rounded mt-1"></label>
                    <label class="text-sm">Hasil potong yang benar (set)<input v-model.number="correctionForm.qty" type="number" min="1" max="1000000" step="1" required :disabled="!canWrite" class="w-full border p-2 rounded mt-1"></label>
                </div>
                <p class="text-sm">Modal lot setelah koreksi: <strong>{{ money(correctionCost) }}</strong>. Jika hanya jumlah set yang berubah, total modal tetap sama. Sesuaikan dengan panjang kain yang dipotong.</p>
            </template>
            <label v-else class="flex gap-2 text-sm items-start"><input type="checkbox" v-model="correctionForm.confirmUncut" :disabled="!canWrite" required> Saya memastikan kain pada catatan ini sebenarnya belum dipotong; koreksi ini tidak berlaku untuk potongan yang sudah ada secara fisik.</label>
            <label class="block text-sm">Alasan koreksi<textarea v-model="correctionForm.reason" maxlength="300" rows="2" required :disabled="!canWrite" class="w-full border p-2 rounded mt-1" placeholder="Contoh: hasil hitung ulang 28 set, bukan 30"></textarea></label>
            <div class="flex flex-wrap gap-2"><button type="button" :disabled="busy||!!pending" @click="correctionForm=null" class="bg-slate-200 px-3 py-2 rounded">Batal</button><button type="submit" :disabled="!canWrite||!correctionAllowed(correctionLot)||!correctionForm.reason.trim()||(correctionForm.mode==='void'&&!correctionForm.confirmUncut)" class="bg-indigo-600 text-white px-3 py-2 rounded font-semibold disabled:opacity-50">Simpan Koreksi</button></div>
        </form>
        <section v-if="mode==='production'&&tab==='cut'" class="space-y-4">
            <div class="bulk-panel space-y-3" v-if="entryMode==='single'&&ready">
                <h4 class="font-bold">1. Catat laporan tukang potong</h4>
                <p class="text-sm text-slate-500">Pencatatan penggunaan kain produksi</p>
                <label class="block text-sm font-medium">Jenis potongan<select v-model="role" :disabled="!canWrite" class="w-full border p-2 rounded mt-1"><option value="main">Badan utama — {{ selected.warna }}</option><option v-if="selectedCombo" value="panel">{{ selected.combinationRecipe.panelName }} — {{ selected.combinationRecipe.panelColor }}</option></select></label>
                <label v-if="!selectedCombo" class="block text-sm">Jenis kain<select v-model="singleFabric" @change="pickedSources=[]" :disabled="!canWrite" class="w-full border rounded p-2 mt-1"><option value="">Pilih bahan utama</option><option v-for="f in fabricChoices(selected)" :key="f">{{f}}</option></select><small v-if="fabricChoices(selected).length===1" class="block text-emerald-700">Satu bahan cocok: {{fabricChoices(selected)[0]}} (otomatis)</small></label>
                <p class="text-xs text-slate-600">Ampar standar: <strong>{{ cmLabel(selectedCutCm) }}</strong> / set. Pilih gulungan kain, isi panjang ampar dan hasil potong aktual.</p>
                <p v-if="selectedCutCm===null" class="text-xs text-amber-700">Standar lama belum dikonfirmasi. Atur ampar cm di Pengaturan → Spesifikasi Produksi. Pencatatan aktual tetap dapat dilakukan.</p>
                <div class="flex flex-wrap gap-3 text-sm">
                    <button type="button" :disabled="!canWrite" @click="selectAllSources" class="font-semibold text-indigo-600">Pilih semua yang tersedia</button>
                    <button type="button" :disabled="!canWrite" @click="pickedSources=[]" class="text-slate-600">Kosongkan pilihan</button>
                </div>
                <div class="max-h-60 overflow-y-auto border rounded">
                    <p v-if="!matchingFabric.length" class="p-3 text-xs text-slate-500">Tidak ada kain sesuai bahan dan warna.</p>
                    <label v-for="f in matchingFabric" :key="f.id" class="flex items-center gap-3 p-2 border-b text-sm">
                        <input type="checkbox" v-model="pickedSources" :value="f.id" :disabled="!canWrite||alreadyQueued(f)||sourceAvailable(f)<=0">
                        <span class="flex-1"><strong>{{ f.kodeKain }} — {{ f.warna }}</strong><small class="block text-slate-500">{{ f.namaKain }} · {{ f.jumlahRoll }} roll tercatat · {{ basisLabel(sourceAvailable(f)) }} yard tersedia<span v-if="selectedCutCm!==null"> · prediksi {{ Math.floor(sourceAvailable(f)*cutBasis/selectedCutCm+1e-10) }} set</span></small></span>
                        <small v-if="alreadyQueued(f)" class="text-indigo-600">Sudah di daftar</small>
                    </label>
                </div>
                <button type="button" :disabled="!canWrite||!pickedSources.length||cutRows.length>=60" @click="addCutSources" class="bg-indigo-600 text-white rounded px-4 py-2 font-semibold disabled:opacity-50">+ Tambahkan {{ pickedSources.length }} sumber ke daftar</button>
            </div>
            <form novalidate @submit.prevent="saveCut" class="bulk-panel space-y-4">
                <div class="flex flex-wrap justify-between gap-2"><div><p class="workspace-kicker">LANGKAH 03 · LAPORAN TUKANG POTONG</p><h4 class="font-bold text-base">Daftar pemotongan ({{ cutRows.length }}/60)</h4></div><button type="button" @click="cutSessionInfo=!cutSessionInfo" class="text-indigo-600 text-sm font-semibold">ⓘ Informasi</button></div>
                <div class="grid sm:grid-cols-2 gap-3 bg-slate-50 rounded-lg p-3"><label class="text-sm font-medium">Pilih tukang potong (langsung diterapkan)<select :value="cutter" @change="chooseWorker('cut',$event.target.value)" :disabled="!canWrite" class="w-full border rounded p-2 mt-1"><option value="">Pilih nama</option><option v-for="w in cutters" :key="w.id" :value="w.id">{{w.name}}</option></select></label><label class="text-sm font-medium">Tanggal hasil potong<input type="date" v-model="cutDate" required :disabled="!canWrite" class="w-full border rounded p-2 mt-1"></label><p v-if="!cutters.length" class="sm:col-span-2 text-xs text-amber-700">Tambahkan nama di Pengaturan → Daftar Pekerja Produksi, lalu muat ulang.</p><div class="sm:col-span-2 flex flex-wrap items-center gap-2"><button type="button" :disabled="!canWrite||!visibleCutRows.length" @click="selectRows('cut')" class="border rounded px-3 py-2 text-xs">Centang semua hasil filter</button><button type="button" @click="cutChecked=[]" class="text-xs">Kosongkan centang</button><button type="button" :disabled="!canWrite||!cutter||!cutChecked.length" @click="assignRows('cut')" class="bg-indigo-600 text-white rounded px-3 py-2 text-xs font-semibold disabled:opacity-50">Terapkan ke {{cutChecked.length}} baris tercentang</button><button type="button" :disabled="!canWrite||!cutter||!visibleCutRows.length" @click="assignVisible('cut')" class="border border-indigo-300 text-indigo-700 rounded px-3 py-2 text-xs font-semibold disabled:opacity-50">Terapkan ke semua hasil filter ({{visibleCutRows.length}})</button><button type="button" :disabled="!canWrite||!cutter||!unassignedCutCount" @click="assignUnassigned('cut')" class="border border-indigo-300 text-indigo-700 rounded px-3 py-2 text-xs font-semibold disabled:opacity-50">Bagikan semua yang belum dibagikan ({{unassignedCutCount}})</button><select v-model="cutFilter" @change="setFilter('cut')" class="border rounded p-2 text-xs"><option value="">Semua pekerja</option><option value="unassigned">Belum dibagikan</option><option v-for="w in cutters" :key="w.id" :value="w.id">{{w.name}}</option></select></div><p class="sm:col-span-2 text-xs text-slate-500">Centang baris lalu pilih nama: langsung diterapkan tanpa tombol tambahan. Jika tidak ada centang, hanya baris belum dibagikan dalam filter yang diisi. Baris baru mengikuti nama pilihan terakhir.</p></div>
                 <p v-if="cutSessionInfo" class="text-sm bg-slate-50 rounded p-3">Pilih banyak varian dan komponen, centang gulungan yang sesuai, lalu tambahkan sekaligus. Pilihan baru tidak menghilangkan daftar sebelumnya. Satu sumber boleh dibagi ke beberapa ukuran; total yard dibatasi saldo sumber. Jika satu kode gudang mencakup beberapa roll, sistem memakai saldo gabungan kode tersebut; jangan anggap sebagai roll terpisah. Isi hasil aktual, bukan hasil perkiraan. Semua baris tersimpan bersama atau tidak sama sekali.</p>
                <p v-if="!cutRows.length" class="text-sm text-slate-500">Daftar kosong. Pilih model dan sumber kain di atas.</p>
                <div v-for="g in panelCutGroups" :key="g.id" class="production-entry-card space-y-3">
                    <div class="flex flex-wrap justify-between gap-2"><div><p class="workspace-kicker">STOK PANEL BERSAMA</p><h4 class="font-bold">{{g.fabric?.namaKain}} — {{g.fabric?.warna}} · {{g.fabric?.kodeKain||g.id}}</h4><p class="text-xs text-slate-500">Saldo sumber {{basisLabel(g.fabric?.sisaYard||0)}} yard · {{g.fabric?.jumlahRoll||1}} roll tercatat</p></div><strong class="text-indigo-700">{{g.rows.reduce((n,r)=>n+(Number(r.qty)||0),0)}} set aktual</strong></div>
                    <div class="flex flex-wrap items-center justify-between gap-3 bg-indigo-50 rounded-lg p-3"><label class="flex items-center gap-2 text-sm font-semibold"><input type="checkbox" :checked="groupChecked(g.id,'panel')" @change="toggleSourceCheck(g.id,'panel',$event.target.checked)" :disabled="!canWrite">Centang semua ukuran kain ini</label><label class="text-sm font-semibold flex flex-wrap items-center gap-2">Tukang potong seluruh panel ({{sourceCutRows(g.id,'panel').length}} baris)<select :value="groupWorker(g.id,'panel')" @change="assignSource(g.id,'panel',$event.target.value)" :disabled="!canWrite" class="border rounded-lg bg-white p-2 min-w-36"><option value="" disabled>Pilih nama / berbeda</option><option v-for="w in cutters" :key="w.id" :value="w.id">{{w.name}}</option></select></label></div>
                    <div class="overflow-x-auto"><table class="w-full text-xs text-left"><thead class="bg-slate-50"><tr><th class="p-2">Pilih / spesifikasi panel</th><th class="p-2">Ampar cm</th><th class="p-2">Aktual (set)</th><th class="p-2">Kain terpakai</th><th class="p-2">Pekerja</th><th class="p-2">Aksi</th></tr></thead><tbody><tr v-for="r in g.rows" :key="r.rowId" class="border-b align-top"><td class="p-2"><label class="flex gap-2 items-start"><input type="checkbox" v-model="cutChecked" :value="r.rowId" :disabled="!canWrite"><span><strong>{{rowModel(r)?.namaModel}} · {{rowModel(r)?.ukuran}}</strong><small class="block text-slate-500">{{rowModel(r)?.combinationRecipe?.pattern}} · {{rowModel(r)?.combinationRecipe?.panelName}}</small><small class="block text-slate-500">Untuk {{panelColors(rowModel(r)).join(', ')}}</small></span></label></td><td class="p-2"><input v-model.number="r.lengthCm" type="number" min="0.000001" max="90000" step="any" required :disabled="!canWrite" class="border rounded p-2 w-24"></td><td class="p-2"><input v-model.number="r.qty" type="number" min="1" max="1000000" step="1" required :disabled="!canWrite" class="border rounded p-2 w-24" placeholder="0"></td><td class="p-2"><strong>{{basisLabel(rowYard(r)*90)}} cm</strong><small class="block">{{basisLabel(rowYard(r))}} yard</small><details><summary class="cursor-pointer text-indigo-700">Ukur aktual</summary><input v-model.number="r.yard" type="number" min="0.000001" step="any" :disabled="!canWrite" class="border rounded p-2 w-24" placeholder="Yard"></details><small v-if="rowYard(r)>leftFor(r)" class="block text-red-600">Saldo kurang</small></td><td class="p-2"><select v-model="r.workerId" :disabled="!canWrite" class="border rounded p-2 max-w-40" aria-label="Tukang potong panel"><option value="">Pilih nama</option><option v-for="w in cutters" :key="w.id" :value="w.id">{{w.name}}</option></select><small v-if="cutIssue(r)" class="block text-red-600 mt-1">{{cutIssue(r)}}</small></td><td class="p-2"><button type="button" :disabled="!canWrite||cutRows.length>=60" @click="splitRow('cut',r)" class="block text-indigo-600">Bagi</button><button type="button" :disabled="!canWrite" @click="cutRows.splice(cutRows.indexOf(r),1);cutChecked=cutChecked.filter(x=>x!==r.rowId)" class="block text-red-600 mt-2">Hapus</button></td></tr></tbody></table></div>
                    <p class="text-sm">Sisa sumber setelah seluruh daftar: <strong>{{basisLabel(Math.max(0,(Number(g.fabric?.sisaYard)||0)-yardUsedBy(g.id)))}} yard ({{basisLabel(Math.max(0,(Number(g.fabric?.sisaYard)||0)-yardUsedBy(g.id))*90)}} cm)</strong></p><p class="text-xs text-slate-500">Jumlah panel ini masuk stok bersama dan otomatis dialokasikan saat batch jahit disimpan. Tidak perlu memilih warna badan.</p>
                </div>
                <div v-if="mainSourceGroups.length" class="border rounded-lg p-3 space-y-2"><h5 class="font-semibold text-sm">Bagikan seluruh ukuran per sumber kain utama</h5><div v-for="g in mainSourceGroups" :key="g.id" class="flex flex-wrap gap-2 items-center justify-between border-b last:border-b-0 py-2"><label class="flex gap-2 items-center text-sm"><input type="checkbox" :checked="groupChecked(g.id,'main')" @change="toggleSourceCheck(g.id,'main',$event.target.checked)" :disabled="!canWrite"><span>{{g.fabric?.namaKain}} — {{g.fabric?.warna}} · {{g.fabric?.kodeKain||g.id}} <small class="block text-slate-500">{{g.count}} baris</small></span></label><select :value="groupWorker(g.id,'main')" @change="assignSource(g.id,'main',$event.target.value)" :disabled="!canWrite" class="border rounded-lg p-2 text-sm min-w-36" aria-label="Tukang potong seluruh ukuran sumber kain"><option value="" disabled>Pilih nama / berbeda</option><option v-for="w in cutters" :key="w.id" :value="w.id">{{w.name}}</option></select></div></div>
                <div class="cut-card-grid"><div v-for="r in mainCutRows" :key="r.rowId" class="production-entry-card space-y-3">
                    <div class="flex justify-between gap-2"><div><label class="flex gap-2 items-center"><input type="checkbox" v-model="cutChecked" :value="r.rowId" :disabled="!canWrite"><strong class="text-sm">{{ rowTitle(r) }}</strong></label><p class="text-xs text-slate-600">{{ rowComponent(r) }} · {{ rowFabric(r)?.kodeKain || 'Sumber tidak tersedia' }}</p></div><button type="button" :disabled="!canWrite" @click="cutRows.splice(cutRows.indexOf(r),1);cutChecked=cutChecked.filter(x=>x!==r.rowId)" class="text-red-600 text-xs">Hapus</button></div>
                    <p class="text-sm font-medium">Kain: {{ rowFabric(r)?.namaKain }} — {{ rowFabric(r)?.warna }}</p><label class="block text-xs font-semibold">Tukang potong<select v-model="r.workerId" :disabled="!canWrite" class="w-full border rounded p-2 mt-1"><option value="">Pilih nama tukang potong</option><option v-for="w in cutters" :key="w.id" :value="w.id">{{w.name}}</option></select></label><button type="button" :disabled="!canWrite||cutRows.length>=60" @click="splitRow('cut',r)" class="text-xs font-semibold text-indigo-600">+ Bagi sebagian ke pekerja lain</button>
                    <div class="grid grid-cols-2 gap-3">
                        <div class="text-xs text-slate-600">Panjang kain tersedia (yard)<strong class="block text-base text-slate-900">{{ basisLabel(leftFor(r)) }}</strong></div>
                        <label class="text-xs font-medium">Panjang ampar (cm)<input v-model.number="r.lengthCm" type="number" min="0.000001" max="90000" step="any" required :disabled="!canWrite" class="w-full border p-2 rounded mt-1"></label>
                    </div>
                    <div class="bg-indigo-50 p-3 rounded-lg"><p class="text-xs text-slate-600">Perkiraan hasil potong (otomatis)</p><strong class="text-xl">{{ outputFor(r)?.estimatedQty??'—' }} pcs</strong></div>
                    <label class="block text-sm font-medium">Hasil potong aktual (pcs)<input v-model.number="r.qty" type="number" min="1" max="1000000" step="1" required :disabled="!canWrite" class="w-full border p-2 rounded mt-1" placeholder="Isi hasil laporan tukang potong"></label>
                    <div v-if="outputDelta(r)!==null" class="grid grid-cols-3 gap-2 text-xs bg-slate-50 rounded-lg p-3">
                        <div>Perkiraan<strong class="block text-base">{{ outputFor(r).estimatedQty }} pcs</strong></div>
                        <div>Aktual<strong class="block text-base">{{ r.qty }} pcs</strong></div>
                        <div>Selisih<strong class="block text-base" :class="outputDelta(r)<0?'text-red-600':outputDelta(r)>0?'text-green-700':'text-slate-900'">{{ outputDelta(r)>0?'+':'' }}{{ outputDelta(r) }} pcs</strong></div>
                    </div>
                    <details class="text-xs text-slate-600">
                        <summary class="cursor-pointer font-medium">Koreksi kain terpakai (jika diketahui)</summary>
                        <label class="block mt-2">Yard terpakai terukur (opsional)<input v-model.number="r.yard" type="number" min="0.000001" :max="leftFor(r)" step="any" :disabled="!canWrite" class="w-full border p-2 rounded mt-1" placeholder="Kosongkan untuk estimasi otomatis"></label>
                        <p class="mt-1">Isi jika pemakaian fisik berbeda dari panjang ampar dikali hasil aktual, termasuk kain cacat atau terbuang.</p>
                    </details>
                    <div class="grid grid-cols-2 gap-2 bg-slate-50 p-2 rounded text-xs">
                        <div>Kain terpakai {{ r.yard!==''&&r.yard!=null?'(terukur)':'(estimasi)' }}<strong class="block">{{ basisLabel(rowYard(r)) }} yard</strong></div>
                        <div>Sisa kain (estimasi)<strong class="block">{{ basisLabel(leftFor(r)-rowYard(r)) }} yard</strong></div>
                    </div>
                    <p v-if="cutIssue(r)" class="text-xs text-red-600">{{cutIssue(r)}}</p>
                </div>
                </div><div class="bg-slate-50 rounded p-3 text-sm grid grid-cols-2 sm:grid-cols-4 gap-2"><span>Sumber kain <strong class="block">{{ cutTotals.sources }}</strong></span><span>Kain terpakai (dasar {{ cutBasis }} cm/yard) <strong class="block">{{ basisLabel(cutTotals.yard*cutBasis) }} cm</strong></span><span>Potongan utama <strong class="block">{{ cutTotals.main }} set</strong></span><span v-if="showPanelTotals">Potongan kombinasi <strong class="block">{{ cutTotals.panel }} set</strong></span></div>
                <p class="text-xs text-slate-500">Jumlah set lintas ukuran hanya ringkasan, bukan jumlah baju jadi. Modal dan saldo dicatat per sumber dan komponen.</p>
                <div v-if="cutRows.length" class="border rounded-lg p-3 space-y-2" :class="cutValid?'border-emerald-200 bg-emerald-50':'border-amber-200 bg-amber-50'"><p class="text-sm font-semibold">{{cutRows.length-invalidCutRows.length}} dari {{cutRows.length}} baris siap disimpan</p><p v-if="unassignedCutCount" class="text-xs">{{unassignedCutCount}} baris belum memiliki tukang potong. Pilih nama langsung atau gunakan pembagian massal di atas.</p><p v-if="!cutDate" class="text-xs">Tanggal hasil potong wajib diisi.</p><details v-if="invalidCutRows.length"><summary class="cursor-pointer text-sm text-amber-900">Lihat {{invalidCutRows.length}} baris yang perlu diperbaiki</summary><div class="max-h-48 overflow-auto text-xs mt-2 space-y-1"><p v-for="x in invalidCutRows" :key="x.r.rowId">{{rowTitle(x.r)}} · {{rowFabric(x.r)?.kodeKain||'—'}} — {{x.issue}}</p></div></details><button v-if="emptyCutCount" type="button" @click="removeEmptyCuts" :disabled="!canWrite" class="text-red-700 text-xs font-semibold">Hapus {{emptyCutCount}} baris kosong yang tidak digunakan</button></div>
                <button type="submit" :disabled="!canWrite||!cutRows.length" class="bg-emerald-600 text-white rounded px-4 py-2 font-semibold disabled:opacity-50">Simpan Semua {{ cutRows.length }} Baris Pemotongan</button>
                <button v-if="!cutRows.length&&ready&&complete>0" type="button" :disabled="!canWrite" @click="tab='reserve';if(products.length===1)productId=products[0].id" class="ml-2 text-indigo-600 font-semibold text-sm">2. Lanjut serahkan {{ complete }} set ke penjahit →</button>
            </form>
        </section>
        <form v-if="mode==='production'&&entryMode==='single'&&tab==='reserve'&&ready" @submit.prevent="addBatchRow" class="space-y-3">
            <label class="block text-sm font-medium">Produk jadi di inventaris<select v-model="productId" required :disabled="!canWrite" class="w-full border rounded p-2 mt-1"><option value="">Pilih produk</option><option v-for="p in products" :key="p.id" :value="p.id">{{ p.nama }} · {{ selected.warna }} · {{ selected.ukuran }} · stok {{ p.stock }}</option></select></label>
            <p v-if="!products.length" class="text-sm text-slate-500">Tambahkan varian di Inventaris terlebih dahulu jika belum ada produk yang cocok.</p>
            <div class="grid sm:grid-cols-3 gap-3">
                <label class="text-sm font-medium">Jumlah baju untuk dijahit<input v-model.number="batchQty" type="number" min="1" step="1" required :disabled="!canWrite" class="w-full border rounded p-2 mt-1"></label>
                
            </div>
            <div class="text-sm bg-slate-50 rounded p-3">Kurang badan utama: <strong>{{ Math.max(0,(Number(batchQty)||0)-mainBalance) }} set</strong><span v-if="selectedCombo"> · Kurang panel: <strong>{{ Math.max(0,(Number(batchQty)||0)-panelBalance) }} set</strong></span>. Sisa potongan tetap di stok.</div>
            <section class="border rounded-lg p-3 text-sm space-y-2">
                <h4 class="font-bold">Ringkasan Biaya Baris Ini — estimasi FIFO</h4>
                <p v-if="selectedCombo">Komponen otomatis: {{ selected.combinationRecipe.panelName }} — {{ selected.combinationRecipe.panelColor }} — {{ selected.ukuran }}</p>
                <div class="grid sm:grid-cols-2 gap-2">
                    <div class="bg-slate-50 rounded p-2"><strong>Bahan utama</strong><p>Tersedia {{ mainBalance }} set · digunakan {{ mainPreview ? mainPreview.rows.reduce((n,a)=>n+a.qty,0):0 }} set</p><p>Modal tersedia {{ money(data.lots.filter(l=>l.key===keyFor(selected,'main')).reduce((n,l)=>n+Number(l.costRemaining),0)) }}</p><p>Modal sisa {{ money(data.lots.filter(l=>l.key===keyFor(selected,'main')).reduce((n,l)=>n+Number(l.costRemaining),0)-(mainPreview?.cost||0)) }}</p><p>Ampar standar {{ cmLabel(mainCm) }} · aktual {{ cmLabel(mainStandard?.actualCm??null) }}/set</p></div>
                    <div v-if="selectedCombo" class="bg-slate-50 rounded p-2"><strong>Panel kombinasi</strong><p>Tersedia {{ panelBalance }} set · digunakan {{ panelPreview ? panelPreview.rows.reduce((n,a)=>n+a.qty,0):0 }} set</p><p>Modal tersedia {{ money(data.lots.filter(l=>l.key===keyFor(selected,'panel')).reduce((n,l)=>n+Number(l.costRemaining),0)) }}</p><p>Modal sisa {{ money(data.lots.filter(l=>l.key===keyFor(selected,'panel')).reduce((n,l)=>n+Number(l.costRemaining),0)-(panelPreview?.cost||0)) }}</p><p>Ampar standar {{ cmLabel(panelCm) }} · aktual {{ cmLabel(panelStandard?.actualCm??null) }}/set</p></div>
                </div>
                <div class="flex justify-between"><span>Modal potongan utama yang digunakan</span><strong>{{ mainPreview ? money(mainPreview.cost) : '—' }}</strong></div>
                <div v-if="selectedCombo" class="flex justify-between"><span>Modal potongan kombinasi yang digunakan</span><strong>{{ panelPreview ? money(panelPreview.cost) : '—' }}</strong></div>
                <details v-if="mainPreview || panelPreview"><summary class="text-indigo-600 cursor-pointer">Rincian lot yang diperkirakan dipakai</summary><p v-for="a in [...(mainPreview?.rows||[]),...(panelPreview?.rows||[])]" :key="a.id">{{ a.source }} · {{ a.qty }} set · {{ money(a.cost) }}</p></details>
                <p v-if="materialPreview===null" class="text-amber-700">Isi jumlah dan lengkapi semua potongan sebelum total biaya dapat dihitung.</p>
                <template v-else>
                    <div class="flex justify-between"><span>Total modal bahan</span><strong>{{ money(materialPreview) }}</strong></div>
                    <div class="flex justify-between"><span>Estimasi jasa {{ workerRole(worker)==='penjahit'?'jahit':'maklun' }}</span><strong>{{ money(laborPreview) }}</strong></div>
                    <div class="flex justify-between"><span>Cutting ({{ money(processPreview?.cuttingRate||0) }}/pcs)</span><strong>{{ money(processPreview?.cutting||0) }}</strong></div>
                    <div class="flex justify-between"><span>Proses lainnya ({{ money(processPreview?.otherRate||0) }}/pcs)</span><strong>{{ money(processPreview?.other||0) }}</strong></div>
                    <p v-if="!processPreview?.configured" class="text-amber-700 text-xs">Atur biaya cutting dan proses lainnya pada Pengaturan → Model Produk (isi 0 jika tidak ada biaya).</p>
                    <template v-if="processPreview?.configured">
                    <div class="flex justify-between"><span>Estimasi total produksi</span><strong>{{ money(materialPreview+laborPreview+processPreview.total) }}</strong></div>
                    <div class="flex justify-between border-t pt-2"><strong>Estimasi HPP lengkap / pcs</strong><strong>{{ money((materialPreview+laborPreview+processPreview.total)/Number(batchQty)) }}/pcs</strong></div>
                    </template>
                    <div v-if="standardMaterial!==null&&processPreview?.configured" class="border-t pt-2 space-y-1">
                        <p class="font-semibold">Pembanding berdasarkan ampar standar</p>
                        <div class="flex justify-between"><span>Biaya standar bahan utama/pcs</span><strong>{{ money(mainStandard.cost/Number(batchQty)) }}</strong></div>
                        <div v-if="selectedCombo" class="flex justify-between"><span>Biaya standar panel/pcs</span><strong>{{ money(panelStandard.cost/Number(batchQty)) }}</strong></div>
                        <div class="flex justify-between"><span>HPP standar termasuk biaya proses</span><strong>{{ money((standardMaterial+laborPreview+processPreview.total)/Number(batchQty)) }}/pcs</strong></div>
                        <div class="flex justify-between"><span>Selisih aktual − standar/pcs</span><strong>{{ money((materialPreview-standardMaterial)/Number(batchQty)) }}</strong></div>
                        <p class="text-xs text-slate-500">Harga efektif per yard mengikuti lot yang diperkirakan dipakai, termasuk biaya kain yang sudah tercatat. Ampar standar tidak mengganti biaya aktual.</p>
                    </div>
                    <p v-else class="text-xs text-amber-700">HPP standar belum tersedia. Konfirmasi ampar cm dan tarif biaya proses di Pengaturan; periksa sumber lot jika standar sudah lengkap.</p>
                </template>
                <p class="text-xs text-slate-500">Sisa potongan tidak dibebankan ke batch. Harga aktual dikunci saat server mengalokasikan lot; HPP final baru dihitung setelah QC.</p>
            </section>
            <button v-if="batchQty>complete" type="button" class="text-indigo-600 font-semibold text-sm" @click="tab='manual'">Catat kekurangan potongan →</button>
            <button type="submit" :disabled="!canWrite||!productId||!batchQty||batchRows.length>=30" class="bg-indigo-600 text-white rounded-lg px-4 py-2 font-semibold disabled:opacity-50">+ Tambah varian ke daftar jahit</button>
        </form>
        <form v-if="mode==='production'&&tab==='reserve'" novalidate @submit.prevent="reserve" class="bulk-panel space-y-4">
            <div><p class="workspace-kicker">LANGKAH 03 · ALOKASI</p><h4 class="font-bold text-base">Daftar batch jahit ({{ batchRows.length }}/30)</h4></div>
            <p class="text-xs text-slate-500">Jumlah jahit otomatis mengikuti sisa hasil potong saat ditambahkan. Ubah angkanya jika hanya sebagian yang dijahit. Centang varian lalu bagikan ke beberapa penjahit dalam satu daftar. Saldo potongan diperiksa bersama untuk semua pekerja.</p>
            <div class="grid sm:grid-cols-2 gap-2">
                <div class="sm:col-span-2"><div class="grid sm:grid-cols-2 gap-3 bg-slate-50 rounded-lg p-3"><label class="text-sm font-medium">Pilih penjahit / pemaklun (langsung diterapkan)<select :value="worker" @change="chooseWorker('sew',$event.target.value)" :disabled="!canWrite" class="w-full border rounded p-2 mt-1"><option value="">Pilih nama</option><option v-for="w in sewers" :key="w.id" :value="w.id">{{w.name}} · {{w.role}}</option></select></label><label class="text-sm font-medium">Tanggal penyerahan<input type="date" v-model="sewDate" required :disabled="!canWrite" class="w-full border rounded p-2 mt-1"></label><p v-if="!sewers.length" class="sm:col-span-2 text-xs text-amber-700">Tambahkan nama di Pengaturan → Daftar Pekerja Produksi, lalu muat ulang.</p><div class="sm:col-span-2 flex flex-wrap items-center gap-2"><button type="button" :disabled="!canWrite||!visibleSewRows.length" @click="selectRows('sew')" class="border rounded px-3 py-2 text-xs">Centang semua hasil filter</button><button type="button" @click="sewChecked=[]" class="text-xs">Kosongkan centang</button><button type="button" :disabled="!canWrite||!worker||!sewChecked.length" @click="assignRows('sew')" class="bg-indigo-600 text-white rounded px-3 py-2 text-xs font-semibold disabled:opacity-50">Terapkan ke {{sewChecked.length}} baris tercentang</button><button type="button" :disabled="!canWrite||!worker||!visibleSewRows.length" @click="assignVisible('sew')" class="border border-indigo-300 text-indigo-700 rounded px-3 py-2 text-xs font-semibold disabled:opacity-50">Terapkan ke semua hasil filter ({{visibleSewRows.length}})</button><button type="button" :disabled="!canWrite||!worker||!unassignedSewCount" @click="assignUnassigned('sew')" class="border border-indigo-300 text-indigo-700 rounded px-3 py-2 text-xs font-semibold disabled:opacity-50">Bagikan semua yang belum dibagikan ({{unassignedSewCount}})</button><select v-model="sewFilter" @change="setFilter('sew')" class="border rounded p-2 text-xs"><option value="">Semua pekerja</option><option value="unassigned">Belum dibagikan</option><option v-for="w in sewers" :key="w.id" :value="w.id">{{w.name}}</option></select></div><p class="sm:col-span-2 text-xs text-slate-500">Centang baris lalu pilih nama: langsung diterapkan tanpa tombol tambahan. Jika tidak ada centang, hanya baris belum dibagikan dalam filter yang diisi. Baris baru mengikuti nama pilihan terakhir.</p></div></div>
            </div>
            <p v-if="!batchRows.length" class="text-sm text-slate-500">Belum ada varian dalam daftar. Tambahkan varian di atas.</p>
            <div class="cut-card-grid"><div v-for="r in visibleSewRows" :key="r.rowId" class="production-entry-card space-y-2">
                <div class="flex justify-between gap-2"><label class="flex gap-2 items-center"><input type="checkbox" v-model="sewChecked" :value="r.rowId" :disabled="!canWrite"><strong class="text-sm">{{ rowTitle(r) }} <small class="font-normal text-slate-500">· {{hasCombinationRecipe(rowModel(r))?'Kombinasi':'Bahan tunggal'}}</small></strong></label><button type="button" :disabled="!canWrite" @click="batchRows.splice(batchRows.indexOf(r),1);sewChecked=sewChecked.filter(x=>x!==r.rowId)" class="text-xs text-red-600">Hapus</button></div>
                <label class="block text-xs font-semibold">Penjahit / pemaklun<select v-model="r.workerId" :disabled="!canWrite" class="w-full border rounded p-2 mt-1"><option value="">Pilih nama</option><option v-for="w in sewers" :key="w.id" :value="w.id">{{w.name}} · {{w.role}}</option></select></label><button type="button" :disabled="!canWrite||batchRows.length>=30" @click="splitRow('sew',r)" class="text-xs text-indigo-600 font-semibold">+ Bagi sebagian ke penjahit lain</button><label class="block text-xs">Jumlah jahit (pcs)<input v-model.number="r.qty" type="number" min="1" max="1000000" step="1" required :disabled="!canWrite" class="w-full border p-2 rounded mt-1"></label>
                <p v-if="queuePreview[batchRows.indexOf(r)]?.emptyQty" class="text-xs text-slate-500">Periksa sisa potongan dan alokasi baris lain. Isi jumlah jahit atau hapus baris ini.</p><p v-else-if="!queuePreview[batchRows.indexOf(r)]?.valid" class="text-xs text-red-600">Kurang utama: {{ queuePreview[batchRows.indexOf(r)]?.missingMain ?? '—' }} set<span v-if="hasCombinationRecipe(rowModel(r))"> · kurang panel: {{ queuePreview[batchRows.indexOf(r)]?.missingPanel ?? '—' }} set</span><span v-if="!queuePreview[batchRows.indexOf(r)]?.ratesConfigured"> · Tarif proses belum diatur.</span></p>
                <p v-else class="text-xs text-slate-600">{{hasCombinationRecipe(rowModel(r))?'Panel bersama otomatis dialokasikan · ':''}}Modal bahan {{ money(queuePreview[batchRows.indexOf(r)].material) }} · jasa {{ money(queuePreview[batchRows.indexOf(r)].labor) }} · cutting {{ money(queuePreview[batchRows.indexOf(r)].cutting) }} · proses lainnya {{ money(queuePreview[batchRows.indexOf(r)].other) }}</p>
            </div>
            </div><div class="rounded p-3 bg-slate-50 text-sm">Total {{ batchTotalQty }} pcs · modal bahan {{ batchMaterial===null?'Belum lengkap':money(batchMaterial) }} · estimasi jasa {{ batchLabor===null?'—':money(batchLabor) }} · cutting {{ batchCutting===null?'—':money(batchCutting) }} · proses lain {{ batchOther===null?'—':money(batchOther) }}<p v-if="batchValid" class="font-semibold mt-1">Estimasi total sesi {{ money(batchMaterial+batchLabor+batchCutting+batchOther) }}</p></div>
            <p v-if="unassignedSewCount" class="text-sm text-amber-800">{{unassignedSewCount}} baris belum memiliki penjahit / pemaklun.</p><button type="submit" :disabled="!canWrite||!batchRows.length" class="bg-emerald-600 text-white rounded px-4 py-2 font-semibold disabled:opacity-50">Simpan Semua {{ batchRows.length }} Batch Jahit</button>
        </form>
        <div v-if="mode==='production'&&tab==='stock'" class="space-y-2">
            <div v-if="panelStockGroups.length" class="bulk-panel space-y-2"><h4 class="font-bold">Stok panel bersama</h4><p class="text-xs text-slate-500">Saldo yang sama dipakai semua warna badan dengan ukuran dan pola yang cocok.</p><div v-for="g in panelStockGroups" :key="g.key" class="flex flex-wrap justify-between gap-2 border rounded-lg p-3 text-sm"><div><strong>{{g.model}} · {{g.color}} · {{g.size}}</strong><p class="text-xs text-slate-500">{{g.fabric}} · {{g.pattern}} · {{g.component}}</p><p class="text-xs text-slate-500">Warna badan: {{g.colors.join(', ')||'Spesifikasi lama'}}</p></div><strong class="text-indigo-700">{{g.qty}} set tersedia</strong></div></div>
            <div class="font-semibold">Saldo potongan aktif: {{ data.lots.reduce((n,l)=>n+l.remaining,0) }} set · {{ money(lotValue) }}</div>
            <p class="text-xs text-slate-500">Harga dikunci saat potong. Lot dengan saldo nol disembunyikan.</p>
            <div v-if="data.lots.length" class="sticky top-0 z-10 bg-white border rounded-lg p-3 space-y-2 shadow-sm"><div class="flex flex-wrap items-center justify-between gap-3"><label class="flex items-center gap-2 text-sm font-semibold"><input type="checkbox" :checked="allStockChecked" :disabled="!canWrite||!deletableLots.length" @change="toggleAllStock">Pilih semua yang dapat dihapus ({{deletableLots.length}})</label><div class="flex flex-wrap items-center gap-2"><span class="text-xs text-slate-600">{{selectedStockLots.length}} catatan terpilih · {{selectedStockLots.reduce((n,l)=>n+Number(l.qty),0)}} set</span><button type="button" @click="stockChecked=[]" :disabled="!canWrite||!stockChecked.length" class="border rounded px-3 py-2 text-xs">Kosongkan</button><button type="button" @click="deleteSelectedStock" :disabled="!canWrite||!selectedStockLots.length" class="bg-red-600 text-white rounded px-3 py-2 text-sm font-semibold disabled:opacity-50">Hapus terpilih ({{selectedStockLots.length}})</button></div></div><p class="text-xs text-slate-500">Catatan yang sudah terpakai atau dialokasikan tidak dapat dipilih. Maksimal 100 catatan per transaksi.</p></div>
            <div v-if="!data.lots.length" class="text-sm text-slate-500">Belum ada stok potongan.</div>
            <div v-for="l in data.lots" :key="l.id" class="production-entry-card text-sm flex flex-wrap justify-between gap-2" :class="stockChecked.includes(l.id)?'border-indigo-400 bg-indigo-50':''">
                <label class="flex items-start pt-1"><input type="checkbox" v-model="stockChecked" :value="l.id" :disabled="!canWrite||!correctionAllowed(l)" :aria-label="'Pilih '+l.model+' '+l.color+' '+l.size"></label><div class="flex-1"><strong>{{ l.model }} — {{ l.component }} — {{ l.color }} — {{ l.size }}</strong><p class="text-xs text-slate-500">{{ l.fabric }} · {{ patternSizeLabel(l.pattern,l.size) }} · {{ l.sourceCode }} · {{ showLength(l) }}</p><p class="text-xs text-slate-500">{{l.worker||'Tukang potong belum tercatat'}} · {{l.workDate||new Date(l.createdMs).toLocaleDateString('id-ID')}}</p><p v-if="l.sourceMissing||l.sourceClosed" class="text-xs text-amber-700 mt-1">Sumber kain {{l.sourceClosed?'sudah ditutup pada sistem lama':'tidak ditemukan'}}. Catatan salah dapat dihapus tanpa mengembalikan yard atau modal.</p><p v-if="l.measurement?.method==='output'&&!l.lastCorrection" class="text-xs text-slate-500">Ampar {{ l.measurement.lengthCm }} cm · perkiraan {{ l.measurement.estimatedQty }} pcs · aktual {{ l.qty }} pcs · selisih {{ l.measurement.delta }} pcs</p><p v-else-if="l.measurement?.method==='ampar'&&!l.lastCorrection" class="text-xs text-slate-500">Catatan lama: {{ l.measurement.cm }} cm (estimasi)</p></div>
                <div class="text-right"><strong>{{ l.remaining }} / {{ l.qty }} set</strong><p>{{ money(l.costRemaining) }}</p><button type="button" :disabled="!canWrite||!correctionAllowed(l)" class="text-xs text-indigo-600 font-semibold disabled:text-slate-400" @click="editCutLot(l)">{{ correctionAllowed(l)?'Koreksi salah input':'Sudah terpakai / dialokasikan' }}</button><button type="button" :disabled="!canWrite||!correctionAllowed(l)" :title="correctionAllowed(l)?'Hapus catatan salah input':'Potongan sudah digunakan atau dialokasikan'" class="ml-3 text-xs font-semibold text-red-600 disabled:text-slate-400" @click="deleteCutLot(l)">Hapus</button><p v-if="l.lastCorrection" class="text-xs text-slate-500">Pernah dikoreksi: {{ l.lastCorrection.before.qty }} → {{ l.lastCorrection.after.qty }} set</p></div>
            </div>
        </div>
        <div v-if="mode==='production'&&tab==='batches'" class="space-y-3">
            <div class="grid grid-cols-2 gap-2"><div class="bg-slate-50 p-3 rounded text-sm">Dalam proses <strong class="block">{{ activeBatches.reduce((n,b)=>n+b.qty,0) }} pcs</strong></div><div class="bg-slate-50 p-3 rounded text-sm">Modal bahan dalam proses <strong class="block">{{ money(activeBatches.reduce((n,b)=>n+b.materialCost,0)) }}</strong></div></div>
            <div class="flex flex-wrap justify-between items-center gap-2"><h4 class="font-bold">3. Menunggu setoran penjahit / pemaklun ({{ activeBatches.length }} batch)</h4><input v-model="batchSearch" type="search" placeholder="Cari model, warna, ukuran, penjahit…" class="border rounded-lg p-2 text-sm w-full sm:w-80"></div><p v-if="!activeBatches.length" class="text-sm text-slate-500">Belum ada batch aktif.</p><p v-else-if="!filteredActiveBatches.length" class="text-sm text-slate-500">Tidak ada batch sesuai pencarian.</p>
            <div class="border rounded-xl p-3 bg-slate-50 space-y-3"><div class="flex flex-wrap gap-3 items-end"><label class="text-sm font-semibold">Filter penjahit / pemaklun<select v-model="qcWorker" @change="qcChecked=[]" class="block border rounded p-2 mt-1"><option value="">Semua pekerja</option><option v-for="w in qcWorkers" :key="w">{{w}}</option></select></label><button type="button" @click="selectQcFiltered" :disabled="!canWrite||!filteredActiveBatches.length" class="border bg-white rounded px-3 py-2 text-sm">Pilih semua hasil filter (maks. 100)</button><button type="button" @click="qcChecked=[]" class="text-sm">Kosongkan</button><button type="button" @click="openMassQc" :disabled="!canWrite||!selectedQc.length||selectedQc.length>100" class="bg-indigo-600 text-white rounded px-4 py-2 text-sm font-semibold disabled:opacity-50">Terima setoran &amp; QC massal ({{selectedQc.length}})</button></div><p class="text-xs text-slate-600">{{selectedQc.length}} batch dipilih · {{selectedQc.reduce((n,b)=>n+b.qty,0)}} pcs. Pilih hanya batch yang seluruhnya sudah disetor.</p></div>
            <section v-if="massQc" class="border border-indigo-200 rounded-xl p-4 space-y-3 bg-white"><div class="flex justify-between"><div><h4 class="font-bold text-lg">Penerimaan setoran &amp; QC massal</h4><p class="text-xs text-slate-500">{{massQc.rows.length}} batch · {{massQty}} pcs</p></div><button type="button" :disabled="!canWrite" @click="massQc=null">Tutup</button></div>
            <div class="flex flex-wrap gap-3 items-end"><label class="text-sm font-semibold">Tanggal setoran / QC<input type="date" v-model="massQc.date" :disabled="!canWrite" class="block border rounded p-2 mt-1"></label><button type="button" :disabled="!canWrite" @click="massQc.rows.forEach(r=>r.good=r.qty)" class="border border-indigo-300 text-indigo-700 rounded px-3 py-2 text-sm font-semibold">Semua lolos QC</button></div>
            <div class="rounded-lg border bg-slate-50 p-3 space-y-2 text-sm"><p>Cutting dan proses lain ditampilkan terpisah. Tarif awal mengikuti batch saat dibuat; biaya dihitung dari seluruh pcs yang dikerjakan, bukan hanya yang lolos QC.</p><p v-if="massDifferences" class="text-amber-800 font-semibold">{{massDifferences}} batch memiliki tarif berbeda dari Pengaturan saat ini.</p><div class="flex flex-wrap gap-2"><button type="button" @click="applyCurrentQcRates" :disabled="!canWrite" class="border border-indigo-300 bg-white text-indigo-700 rounded px-3 py-2 font-semibold">Gunakan tarif Pengaturan terbaru</button><button type="button" @click="restoreQcRates" :disabled="!canWrite" class="border rounded px-3 py-2">Kembali ke tarif batch awal</button></div><p class="text-xs text-slate-500">Tarif terbaru hanya disimpan untuk batch terpilih saat QC dikonfirmasi. Batch lama tanpa rincian tetap menggunakan biaya tambahan aktual.</p></div><div class="overflow-x-auto"><table class="w-full text-sm text-left"><thead class="bg-slate-50"><tr><th class="p-2">Varian / pekerja</th><th class="p-2">Dikirim</th><th class="p-2">Lolos QC</th><th class="p-2">Tidak lolos</th><th class="p-2">Jasa aktual (Rp)</th><th class="p-2">Cutting (Rp)</th><th class="p-2">Proses lain / tambahan (Rp)</th><th class="p-2">HPP / pcs</th></tr></thead><tbody><tr v-for="r in massQc.rows" :key="r.id" class="border-b"><td class="p-2"><strong>{{r.model}} · {{r.color}} · {{r.size}}</strong><small class="block">{{r.worker}}</small><small v-if="r.unverified" class="block text-amber-700">Modal belum lengkap</small></td><td class="p-2">{{r.qty}}</td><td class="p-2"><input type="number" min="0" :max="r.qty" step="1" v-model.number="r.good" :disabled="!canWrite" class="border rounded p-2 w-20"></td><td class="p-2">{{r.good===''?'—':r.qty-Number(r.good)}}</td><td class="p-2"><input type="number" min="0" step="1" v-model.number="r.labor" :disabled="!canWrite" class="border rounded p-2 w-28"></td><td class="p-2"><template v-if="r.processCostVersion===1"><strong>{{money(r.cutting)}}</strong><small class="block text-slate-500">{{money(r.cutting/r.qty)}} / pcs</small><small v-if="currentQcRates(r)&&currentQcRates(r).cutting!==r.cutting" class="block text-amber-700">Master: {{money(currentQcRates(r).cutting/r.qty)}} / pcs</small></template><span v-else>—</span></td><td class="p-2"><template v-if="r.processCostVersion===1"><strong>{{money(r.other)}}</strong><small class="block text-slate-500">{{money(r.other/r.qty)}} / pcs</small><small v-if="currentQcRates(r)&&currentQcRates(r).other!==r.other" class="block text-amber-700">Master: {{money(currentQcRates(r).other/r.qty)}} / pcs</small><small v-if="r.useCurrent" class="block text-emerald-700">Tarif terbaru</small></template><input v-else type="number" min="0" step="1" v-model.number="r.accessories" :disabled="!canWrite" class="border rounded p-2 w-28"></td><td class="p-2">{{Number(r.good)>0?money((Number(r.material)+Number(r.labor||0)+(r.processCostVersion===1?r.cutting+r.other:Number(r.accessories||0)))/Number(r.good)):'—'}}</td></tr></tbody></table></div>
            <div class="grid grid-cols-2 sm:grid-cols-4 gap-2 text-sm bg-slate-50 rounded p-3"><div>Dikirim<strong class="block">{{massQty}} pcs</strong></div><div>Lolos QC<strong class="block">{{massGood}} pcs</strong></div><div>Tidak lolos / belum diisi<strong class="block">{{massQty-massGood}} pcs</strong></div><div>Total biaya<strong class="block">{{money(massCost)}}</strong></div></div>
            <label class="flex gap-2 text-sm items-start"><input type="checkbox" v-model="massQc.confirmed" :disabled="!canWrite">Saya memastikan seluruh batch dalam daftar sudah diterima dan diperiksa, bukan setoran sebagian.</label><button type="button" @click="finishMass" :disabled="!canWrite||!massReady" class="bg-emerald-600 text-white rounded px-4 py-2 font-semibold disabled:opacity-50">Simpan seluruh QC &amp; masuk inventaris</button><p v-if="!massReady" class="text-xs text-slate-500">Lengkapi hasil QC, biaya, tanggal dan konfirmasi sebelum menyimpan.</p></section>
            <article v-for="b in filteredActiveBatches" :key="b.id" class="border p-3 rounded-lg text-sm space-y-2">
                <label class="flex gap-2 items-center"><input type="checkbox" v-model="qcChecked" :value="b.id" :disabled="!canWrite||!!massQc"><strong>{{ b.model }} — {{ b.color }} — {{ b.size }}</strong></label><p>{{ b.qty }} pcs · {{ b.worker }} · {{ money(b.materialCost) }} modal bahan · diserahkan {{ b.workDate||new Date(b.createdMs).toLocaleDateString('id-ID') }}</p>
                <p v-if="b.repairs?.length" class="text-xs text-amber-700">{{ b.repairs.length }} catatan perbaikan · tambahan modal tercatat {{ money(b.repairCost) }}</p><p v-if="unverifiedRepair(b)" class="text-xs text-amber-800 font-semibold">Ada kain karung dengan modal belum terverifikasi.</p>
                <details v-if="b.repairs?.length"><summary class="text-indigo-600 cursor-pointer">Riwayat kain pengganti</summary><p v-for="r in b.repairs" :key="r.id">{{ r.part }} · {{ r.affected }} pcs terdampak · {{ repairSourceLabel(r) }} · {{ r.totalCm!=null?r.totalCm+' cm':'Panjang tidak dicatat' }} · {{ r.costUnverified?'Modal belum terverifikasi':money(r.cost) }} — {{ r.reason }}</p></details>
                <details><summary class="text-indigo-600 cursor-pointer">Sumber potongan</summary><p v-for="a in b.allocations" :key="a.lotId">{{ a.role==='main'?'Utama':'Kombinasi' }} · {{ a.sourceCode }} · {{ a.qty }} set · {{ money(a.cost) }}</p></details>
                <div class="flex flex-wrap gap-2"><button type="button" :disabled="!canWrite" class="bg-indigo-600 text-white rounded px-3 py-2" @click="openQc(b)">Terima Setoran &amp; QC</button><button type="button" :disabled="!canWrite" class="text-indigo-600 px-2 font-semibold" @click="openRepair(b)">+ Cacat kain</button><button type="button" :disabled="!canWrite||!!b.repairs?.length" class="text-red-600 px-2" @click="confirmDelete({action:'cancel',batchId:b.id},'Batalkan batch hanya jika belum dijahit dan seluruh potongan masih utuh.','Kembalikan semua potongan dan modal? Batch akan masuk riwayat Dibatalkan.')">Batalkan Batch</button><button type="button" :disabled="!canWrite||!!b.repairs?.length" class="text-red-600 font-semibold px-2 disabled:text-slate-400" @click="deleteBatch(b)">Hapus Batch</button></div>

            <form v-if="qc&&qc.batchId===b.id" @submit.prevent="finish" class="border border-indigo-200 rounded-lg p-3 space-y-3">
                <h4 class="font-bold">Penerimaan hasil QC — {{ qc.qty }} pcs dialokasikan</h4><label class="block text-sm">Tanggal setoran / QC<input type="date" v-model="qc.finishedDate" :min="b.workDate" required :disabled="!canWrite" class="w-full border rounded p-2 mt-1"></label>
                <label class="block text-sm">Lolos QC (pcs)<input v-model.number="qc.good" type="number" min="0" :max="qc.qty" step="1" required :disabled="!canWrite" class="w-full border rounded p-2"></label>
                <p class="text-sm">Dikirim {{ qc.qty }} pcs · diterima lolos QC {{ qc.good===''?'belum diisi':qc.good }} · selisih {{ qc.good===''?'—':qc.qty-Number(qc.good) }} pcs. Konfirmasi hanya jika seluruh batch sudah disetor dan diperiksa. Jika masih menunggu sebagian setoran, jangan tutup batch.</p>
                <label class="block text-sm">Total biaya jasa aktual (Rp)<input v-model.number="qc.labor" type="number" min="0" step="1" required :disabled="!canWrite" class="w-full border rounded p-2"></label>
                <div v-if="qc.processCostVersion===1" class="bg-slate-50 rounded p-3 text-sm"><p>Biaya cutting otomatis: <strong>{{ money(qc.cuttingCost) }}</strong></p><p>Biaya proses lainnya otomatis: <strong>{{ money(qc.otherProcessCost) }}</strong></p><p class="text-xs text-slate-500">Tarif dikunci saat batch dibuat, dikalikan seluruh jumlah yang diproses, termasuk yang tidak lolos QC. Tidak perlu isi ulang.</p></div>
                <label v-else class="block text-sm">Total aksesori / biaya tambahan aktual (batch lama)<input v-model.number="qc.accessories" type="number" min="0" step="1" required :disabled="!canWrite" class="w-full border rounded p-2"></label>
                <div class="rounded bg-slate-50 border p-3 text-sm space-y-1">
                    <div class="flex justify-between"><span>Modal bahan dialokasikan</span><strong>{{ money(qc.materialCost) }}</strong></div>
                    <div class="flex justify-between"><span>Total biaya aktual</span><strong>{{ money(qcTotal) }}</strong></div>
                    <p v-if="qc.repairCostUnverified" class="text-xs text-amber-800">HPP hanya berdasarkan biaya tercatat. Ada kain karung dengan modal belum terverifikasi.</p><div class="flex justify-between"><strong>{{ qc.repairCostUnverified?'HPP tercatat (belum lengkap)':'HPP hasil QC / pcs' }}</strong><strong>{{ Number(qc.good)>0 ? money(qcTotal/Number(qc.good)) : 'Tidak tersedia' }}</strong></div>
                </div>
                <div class="flex gap-2"><button type="button" :disabled="busy||!!pending" class="text-slate-600" @click="qc=null">Batal</button><button type="submit" :disabled="!canWrite" class="bg-emerald-600 text-white rounded px-3 py-2">Konfirmasi &amp; Masuk Inventaris</button></div>
            </form>
            </article>
            <details class="rounded-xl border p-3"><summary class="cursor-pointer text-sm font-semibold text-slate-600">Kelola riwayat dan arsip batch</summary>
            <div class="flex flex-wrap justify-between items-center gap-2"><h4 class="font-bold">{{ showArchivedBatches?'Arsip batch yang dihapus':'Riwayat batch terbaru' }} <span class="text-xs text-slate-500 font-normal">({{ visibleHistory.length }} catatan)</span></h4><button type="button" @click="showArchivedBatches=!showArchivedBatches" class="text-indigo-600 font-semibold text-xs">{{ showArchivedBatches?'Kembali ke riwayat':'Lihat arsip ('+archivedHistory.length+')' }}</button></div>
            <p class="text-xs text-slate-500">Maksimal 60 batch terbaru + batch aktif. Menghapus riwayat tidak membatalkan stok atau HPP.</p>
            <p v-if="!visibleHistory.length" class="text-sm text-slate-500">{{ showArchivedBatches?'Belum ada arsip.':'Belum ada riwayat.' }}</p>
            <article v-for="b in visibleHistory" :key="b.id" class="production-entry-card text-sm space-y-1">
                <div class="flex justify-end"><button v-if="!b.archived" type="button" :disabled="!canWrite" class="text-xs font-semibold text-red-600 disabled:text-slate-400" @click="deleteBatch(b)">Hapus</button><button v-else type="button" :disabled="!canWrite" class="text-xs font-semibold text-indigo-600 disabled:text-slate-400" @click="restoreBatchHistory(b)">Tampilkan kembali</button></div>
                <strong>{{ b.model }} — {{ b.color }} — {{ b.size }}</strong><p>{{ b.workDate||new Date(b.createdMs).toLocaleDateString('id-ID') }} · {{b.worker}} · {{ b.status==='finished'?'Selesai':'Dibatalkan' }}</p>
                <template v-if="b.status==='finished'"><p>Lolos {{ b.good }} pcs · tidak lolos {{ b.reject }} pcs · Total modal {{ money(b.totalCost) }}</p><p v-if="b.repairs?.length">Perbaikan {{ b.repairs.length }} catatan · tambahan modal kain {{ money(b.repairCost) }}</p><p v-if="b.processCostVersion===1">Jasa {{ money(b.labor) }} · cutting {{ money(b.cuttingCost) }} · proses lainnya {{ money(b.otherProcessCost) }}</p><p class="font-bold">{{ unverifiedRepair(b)?'HPP tercatat (biaya belum terverifikasi)':'HPP aktual' }}: {{ b.hpp===null?'Tidak ada produk lolos QC':money(b.hpp)+'/pcs' }}</p></template>
                <details v-if="b.repairs?.length"><summary class="text-indigo-600 cursor-pointer">Riwayat kain pengganti</summary><p v-for="r in b.repairs" :key="r.id">{{ r.part }} · {{ r.affected }} pcs · {{ repairSourceLabel(r) }} · {{ r.costUnverified?'Modal belum terverifikasi':money(r.cost) }} — {{ r.reason }}</p></details>
                <details><summary class="text-indigo-600 cursor-pointer">Rincian potongan</summary><p v-for="a in b.allocations" :key="a.lotId">{{ a.role==='main'?'Utama':'Kombinasi' }} · {{ a.sourceCode }} · {{ a.qty }} set · {{ money(a.cost) }}</p></details>
            </article>
            </details>
        </div>
    </div>
</section>
</template>

<style scoped>
.cut-picker{display:grid;gap:18px;border:1px solid #dbe3ef;border-radius:14px;background:#fff;padding:16px;scroll-margin-top:90px}
.cut-picker legend{font-weight:650;margin-bottom:8px}
.pick-options,.size-row{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.size-row{padding:10px 0;border-top:1px solid #eef2f7}
.size-row>b{min-width:120px}
.pick-options label{cursor:pointer;display:flex;align-items:center;gap:8px;border:1px solid #dce2ed;border-radius:9px;padding:8px 12px;accent-color:#4338ca}
.pick-options label:has(input:checked){background:#eef2ff;border-color:#818cf8;color:#3730a3}
.pick-options .already-added{color:#64748b;background:#f8fafc;cursor:default}
.pick-options button{padding:7px;color:#4338ca;font-size:13px;font-weight:600}

.production-workspace{color:#1e293b;box-shadow:0 2px 10px rgb(15 23 42 / 4%)}
.workspace-kicker{font-size:10px;letter-spacing:.12em;font-weight:700;color:#64748b;margin:0 0 5px}
.workspace-tabs{display:flex;flex-wrap:wrap;gap:6px;padding:5px;background:#f1f5f9;border-radius:12px}
.workspace-tab{flex:1 1 auto;text-align:center;padding:12px 14px;border-radius:8px;font-size:13px;font-weight:600;color:#475569;background:transparent}
.workspace-tab:hover{background:#e4e9fa}.workspace-tab.is-active{background:#4338ca;color:white;box-shadow:0 1px 4px #cbd5e1}
.workspace-metrics{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px}
.workspace-metrics>div{padding:14px;border:1px solid #e2e8f0;border-radius:12px;background:#fff;min-width:0}
.workspace-metrics span{display:block;color:#64748b;font-size:12px}
.workspace-metrics strong{font-size:22px;font-weight:700;display:block;margin-top:6px;font-variant-numeric:tabular-nums}
.workspace-metrics small{font-size:12px}
.workspace-mode{display:flex;flex-wrap:wrap;gap:6px}
.workspace-mode button{border:1px solid #dbe3ee;border-radius:8px;padding:8px 13px;font-size:13px;font-weight:600;background:white;color:#475569}
.workspace-mode button.is-active{border-color:#a5b4fc;background:#eef2ff;color:#3730a3}
.bulk-panel{padding:18px;border:1px solid #e2e8f0;border-radius:14px;background:#fff}
.bulk-filters{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:12px}
.bulk-filters label{font-size:12px;font-weight:600;color:#475569;min-width:0}
.bulk-filters input,.bulk-filters select,.bulk-sku-row select{display:block;width:100%;margin-top:5px;border:1px solid #cbd5e1;border-radius:8px;padding:9px;background:white;font-size:13px;color:#1e293b}
.bulk-model-list{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:7px;max-height:290px;overflow:auto;border:1px solid #e2e8f0;border-radius:10px;padding:8px}
.bulk-model-row{display:flex;align-items:center;gap:10px;border:1px solid #e2e8f0;border-radius:8px;padding:9px;min-width:0;cursor:pointer}
.bulk-model-row.is-selected{background:#eef2ff;border-color:#a5b4fc}
.bulk-model-row span:nth-child(2){flex:1;min-width:0}
.bulk-model-row strong,.bulk-roll-list strong,.bulk-sku-row strong{font-size:13px;overflow-wrap:anywhere;display:block}
.bulk-model-row small,.bulk-roll-list small,.bulk-sku-row small{font-size:11px;color:#64748b;display:block;margin-top:2px;overflow-wrap:anywhere}
.bulk-size,.bulk-count{background:#f1f5f9;color:#475569;font-size:11px;border-radius:6px;padding:5px 8px;white-space:nowrap}
.bulk-step{border-top:1px solid #e2e8f0;padding-top:18px}
.bulk-source-card,.production-entry-card{padding:14px;border:1px solid #e2e8f0;border-radius:10px;background:#fff;min-width:0}
.bulk-roll-list{display:flex;gap:8px;flex-wrap:wrap;max-height:220px;overflow:auto;margin-top:10px}
.bulk-roll-list label{display:flex;align-items:center;gap:8px;border:1px solid #e2e8f0;padding:9px 12px;border-radius:8px;cursor:pointer}
.bulk-sku-row{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);align-items:center;gap:10px;border:1px solid #e2e8f0;padding:10px;border-radius:8px}
.workspace-primary{background:#4f46e5;color:#fff;border-radius:9px;padding:10px 15px;font-size:13px;font-weight:600}
.workspace-primary:disabled,.workspace-mode button:disabled{opacity:.45;cursor:not-allowed}
.cut-card-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px}
.production-entry-card input{min-width:0}
.production-workspace input[type=checkbox]{width:16px;height:16px;flex-shrink:0;accent-color:#4f46e5}
@media(max-width:900px){.bulk-filters,.workspace-metrics{grid-template-columns:repeat(2,minmax(0,1fr))}.bulk-model-list{grid-template-columns:repeat(2,minmax(0,1fr))}}
@media(max-width:640px){.bulk-panel{padding:12px}.cut-card-grid,.bulk-model-list,.bulk-sku-row{grid-template-columns:minmax(0,1fr)}.workspace-tab{font-size:12px;padding:9px}.workspace-metrics>div{padding:10px}.bulk-size{display:none}}
</style>
