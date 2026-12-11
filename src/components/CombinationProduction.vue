<script setup>
/* global defineProps, defineEmits, defineExpose -- Vue compiler macros */
import { ref, computed, watch } from 'vue';
import { auth } from '../firebase.js';
import ProductionModelPicker from './ProductionModelPicker.vue';
import { previewFifo, cmToYard, verifiedAmpar, lotStandardCost, legacyAmpar, processCost, amparUsage } from '../production-form.js';
import { basePattern, knownPatterns, resolvePattern, nextPattern, patternSizeLabel } from '../combination-pattern.js';
const props=defineProps({userId:String,subscriptionActive:Boolean,mode:{type:String,default:'production'},models:{type:Array,default:()=>[]}});
const emit=defineEmits(['changed']);
const data=ref({models:[],fabric:[],lots:[],batches:[]});
const shown=ref(false),info=ref(false),busy=ref(false),error=ref(''),notice=ref(''),pending=ref(null),tab=ref('cut');
const modelId=ref(''),products=ref([]),productId=ref(''),role=ref('main'),batchQty=ref(''),worker=ref(''),serviceType=ref('pemaklun');
const cutRows=ref([]),pickedSources=ref([]),batchRows=ref([]);
const cutSessionInfo=ref(false);
const cutBasis=ref(90),repairForm=ref(null),batchSearch=ref('');
const basisLabel=n=>Number(n).toLocaleString('id-ID',{maximumFractionDigits:2});
const correctionPart=ref(''),correctionForm=ref(null);
const rowModel=row=>data.value.models.find(m=>m.id===row.modelId);
const rowFabric=row=>data.value.fabric.find(f=>f.id===row.fabricId);
const rowTitle=row=>{const m=rowModel(row);return m?[m.namaModel,m.warna,m.ukuran].join(' — '):'Model tidak tersedia';};
const rowComponent=row=>{const m=rowModel(row),r=m?.combinationRecipe;return row.role==='main'?'Badan utama — '+(m?.warna||''):((r?.panelName||'Kombinasi')+' — '+(r?.panelColor||''));};
const usageFor=r=>r.method==='ampar'?amparUsage(r.lengthCm,r.layers,r.extraCm,r.cmPerYard):null;
const rowYard=r=>r.method==='ampar'?(usageFor(r)?.yard??0):(Number(r.yard)||0);
const rowBasis=r=>r.cmPerYard===91.44?91.44:90;
const rowKey=row=>{const m=rowModel(row);return m?.combinationRecipe?keyFor(m,row.role):'';};
const yardUsedBy=(fid,except='')=>cutRows.value.filter(r=>r.fabricId===fid&&r.rowId!==except).reduce((n,r)=>n+rowYard(r),0);
const leftFor=row=>Math.max(0,Math.round(((Number(rowFabric(row)?.sisaYard)||0)-yardUsedBy(row.fabricId,row.rowId))*1000000)/1000000);
const sourceAvailable=f=>Math.max(0,Math.round((Number(f.sisaYard)-yardUsedBy(f.id))*1000000)/1000000);
const cutTotals=computed(()=>({sources:new Set(cutRows.value.map(r=>r.fabricId)).size,yard:cutRows.value.reduce((n,r)=>n+rowYard(r),0),main:cutRows.value.filter(r=>r.role==='main').reduce((n,r)=>n+(Number(r.qty)||0),0),panel:cutRows.value.filter(r=>r.role==='panel').reduce((n,r)=>n+(Number(r.qty)||0),0)}));
const cutValid=computed(()=>cutRows.value.length>0&&cutRows.value.every(r=>rowFabric(r)&&rowKey(r)&&rowYard(r)>0&&rowYard(r)<=leftFor(r)&&Number.isSafeInteger(Number(r.qty))&&Number(r.qty)>0));
const batchTotalQty=computed(()=>batchRows.value.reduce((n,r)=>n+(Number(r.qty)||0),0));
const recipeForm=ref({pattern:'',mainFabric:'',panelName:'Panel tengah',panelFabric:'',panelColor:'Cream',mainCm:'',panelCm:''});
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
function standardCm(m,part){return part==='main'?verifiedAmpar(m?.amparCm,m?.yardPerModel):verifiedAmpar(m?.combinationRecipe?.panelCm,m?.combinationRecipe?.panelYard);}
const mainCm=computed(()=>standardCm(selected.value,'main')),panelCm=computed(()=>standardCm(selected.value,'panel'));
const selectedCutCm=computed(()=>standardCm(selected.value,role.value));
const rowCutStats=row=>{
    const standard=standardCm(rowModel(row),row.role),q=Number(row.qty),cm=rowYard(row)*rowBasis(row);
    return standard>0&&cm>0&&Number.isSafeInteger(q)&&q>0?{actualCm:cm/q,efficiency:standard*q/cm*100,target:Math.floor(cm/standard+1e-10)}:null;
};
const rowCutTarget=row=>{const standard=standardCm(rowModel(row),row.role);return standard>0?Math.floor(rowYard(row)*rowBasis(row)/standard+1e-10):null;};
function setCutBasis(){
    for(const r of cutRows.value)r.cmPerYard=cutBasis.value;
}
function fillCutTarget(r){
    const s=standardCm(rowModel(r),r.role);
    if(s>0&&r.method==='ampar'&&Number(r.lengthCm)>0&&Number(r.layers)>0)r.qty=Math.floor((Number(r.lengthCm)*Number(r.layers))/s+1e-10);
}
const repairBatch=computed(()=>data.value.batches.find(b=>b.id===repairForm.value?.batchId&&b.status==='reserved'));
const repairFabricLabel=computed(()=>{
    const b=repairBatch.value,f=repairForm.value;if(!b||!f)return '';
    return f.role==='main'?[b.recipe.mainFabric,b.color].join(' — '):[b.recipe.panelFabric,b.recipe.panelColor].join(' — ');
});
const repairSources=computed(()=>{
    const b=repairBatch.value,f=repairForm.value;if(!b||!f)return [];
    const priority=f.warehouseKind==='new'?'full':'used';
    const rank=x=>x.balanceKind===priority?0:x.balanceKind==='unknown'?1:2;
    return data.value.fabric.filter(x=>normalize(x.namaKain)===normalize(f.role==='main'?b.recipe.mainFabric:b.recipe.panelFabric)&&normalize(x.warna)===normalize(f.role==='main'?b.color:b.recipe.panelColor)).sort((a,b)=>rank(a)-rank(b)||(priority==='used'?Number(a.sisaYard)-Number(b.sisaYard):0)||String(a.kodeKain).localeCompare(String(b.kodeKain),'id',{numeric:true}));
});
const repairStock=computed(()=>repairSources.value.find(x=>x.id===repairForm.value?.fabricId));
const repairYard=computed(()=>{const f=repairForm.value;return f?.source==='warehouse'&&Number(f.totalCm)>0?Math.round(Number(f.totalCm)/Number(f.cmPerYard)*1000000)/1000000:0;});
const repairCostPreview=computed(()=>repairStock.value?.effectiveRate!=null&&repairYard.value>0?Math.round(repairYard.value*Number(repairStock.value.effectiveRate)):null);
const repairReady=computed(()=>{
    const f=repairForm.value,b=repairBatch.value;
    if(!f||!b||!String(f.part).trim()||!String(f.reason).trim()||!Number.isSafeInteger(Number(f.affected))||Number(f.affected)<1||Number(f.affected)>b.qty)return false;
    if(f.source==='warehouse')return !!repairStock.value&&repairYard.value>0&&repairYard.value<=Number(repairStock.value.sisaYard);
    if(f.totalCm!==''&&f.totalCm!=null&&!(Number(f.totalCm)>0))return false;
    return f.source==='bag'&&(f.bagCostStatus==='charged'?f.confirmBagCharged:f.bagCostStatus==='unknown'&&f.confirmBagUnknown);
});
function repairSourceLabel(r){
    if(r.source==='bag')return 'Karung sisa produksi';
    if(r.source==='ownScrap')return 'Sisa potongan batch ini';
    return (r.warehouseKind==='opened'?'Sisa gulungan':r.warehouseKind==='new'?'Gulungan baru':'Gudang kain')+(r.sourceCode?' · '+r.sourceCode:'');
}
function unverifiedRepair(b){return !!b&&(b.repairCostUnverified===true||b.repairs?.some(r=>r.costUnverified===true));}
function rollLabel(f){return f.balanceKind==='used'?'Saldo pernah dipakai':f.balanceKind==='full'?'Saldo utuh':'Status gulungan belum pasti';}
function openRepair(b){
    if(repairForm.value?.batchId===b.id){repairForm.value=null;return;}
    qc.value=null;
    repairForm.value={batchId:b.id,role:'main',part:'Lengan',affected:1,reason:'',source:'bag',warehouseKind:'opened',fabricId:'',totalCm:'',cmPerYard:cutBasis.value,bagCostStatus:'',confirmBagCharged:false,confirmBagUnknown:false};
}
function chooseRepairSource(source,kind='opened'){
    const f=repairForm.value;if(!f)return;
    f.source=source;f.warehouseKind=kind;f.fabricId='';f.totalCm='';f.bagCostStatus='';f.confirmBagCharged=false;f.confirmBagUnknown=false;
}
function saveRepair(){
    const f=repairForm.value;if(!repairReady.value||!canWrite.value)return;
    const body={action:'repair',batchId:f.batchId,role:f.role,part:f.part,affected:Number(f.affected),reason:f.reason,source:f.source};
    if(f.source==='warehouse')Object.assign(body,{warehouseKind:f.warehouseKind,fabricId:f.fabricId,totalCm:Number(f.totalCm),cmPerYard:f.cmPerYard});
    else Object.assign(body,{bagCostStatus:f.bagCostStatus,confirmBagCharged:f.confirmBagCharged,confirmBagUnknown:f.confirmBagUnknown,totalCm:f.totalCm===''?null:Number(f.totalCm)});
    write(body,f.source==='warehouse'?'Simpan kain pengganti? Saldo gudang dikurangi dan modal tambahan masuk batch.':f.bagCostStatus==='charged'?'Simpan pemakaian karung? Tidak ada biaya tambahan karena modal sudah dibebankan.':'Simpan pemakaian karung dengan modal belum terverifikasi? HPP akan ditandai belum lengkap; saldo gudang tidak diubah.');
}
const cmLabel=n=>n===null?'Belum dikonfirmasi':Number(n).toLocaleString('id-ID',{maximumFractionDigits:2})+' cm';
const correctionLots=computed(()=>ready.value&&correctionPart.value?data.value.lots.filter(l=>correctionPart.value==='both'?[keyFor(selected.value,'main'),keyFor(selected.value,'panel')].includes(l.key):l.key===keyFor(selected.value,correctionPart.value)):[]);
const correctionLot=computed(()=>data.value.lots.find(l=>l.id===correctionForm.value?.lotId));
const correctionCost=computed(()=>{
    const l=correctionLot.value,f=correctionForm.value;
    if(!l||!f||!Number(l.yard))return null;
    return f.mode==='void'?0:Math.round(Number(l.cost)/Number(l.yard)*Number(f.yard));
});
function correctionAllowed(l){return !!l&&!l.voided&&l.remaining===l.qty&&l.costRemaining===l.cost;}
function openCorrection(part){correctionPart.value=part;correctionForm.value=null;}
function editCutLot(l){
    if(!canWrite.value||!correctionAllowed(l))return;
    correctionForm.value={lotId:l.id,expectedVersion:l.correctionVersion||0,expectedQty:l.qty,expectedYard:l.yard,mode:'edit',qty:l.qty,yard:l.yard,reason:'',confirmUncut:false};
}
function saveCorrection(){
    const f=correctionForm.value;
    if(!f||!correctionAllowed(correctionLot.value)||!String(f.reason).trim())return;
    if(f.mode==='void'&&!f.confirmUncut)return;
    if(f.mode==='edit'&&(!Number.isSafeInteger(Number(f.qty))||Number(f.qty)<1||!(Number(f.yard)>0)))return;
    write({action:'correctCut',...f},f.mode==='void'?'Batalkan catatan ini? Pastikan kain sebenarnya belum dipotong. Saldo yard dan modal dikembalikan.':'Simpan koreksi berdasarkan hasil fisik sebenarnya? Jumlah potongan, saldo yard dan modal akan disesuaikan. Riwayat sebelum dan sesudah disimpan.');
}
const mainPreview=computed(()=>ready.value?previewFifo(data.value.lots.filter(l=>l.key===keyFor(selected.value,'main')),batchQty.value):null);
const panelPreview=computed(()=>ready.value?previewFifo(data.value.lots.filter(l=>l.key===keyFor(selected.value,'panel')),batchQty.value):null);
const materialPreview=computed(()=>mainPreview.value&&panelPreview.value&&!mainPreview.value.missing&&!panelPreview.value.missing?mainPreview.value.cost+panelPreview.value.cost:null);
const mainStandard=computed(()=>lotStandardCost(data.value.lots,mainPreview.value,mainCm.value));
const panelStandard=computed(()=>lotStandardCost(data.value.lots,panelPreview.value,panelCm.value));
const standardMaterial=computed(()=>mainStandard.value&&panelStandard.value?mainStandard.value.cost+panelStandard.value.cost:null);
const laborPreview=computed(()=>materialPreview.value===null?null:Math.round(Number(batchQty.value)*(Number(serviceType.value==='penjahit'?selected.value?.hargaJahit:selected.value?.hargaMaklun)||0)));
function safeProcessPreview(model,qty){try{return processCost(model,Number(qty)||0);}catch{return null;}}
const processPreview=computed(()=>selected.value?safeProcessPreview(selected.value,batchQty.value):null);
const qcTotal=computed(()=>qc.value?Number(qc.value.materialCost)+Number(qc.value.labor||0)+(qc.value.processCostVersion===1?Number(qc.value.cuttingCost)+Number(qc.value.otherProcessCost):Number(qc.value.accessories||0)):null);
const money=n=>new Intl.NumberFormat('id-ID',{style:'currency',currency:'IDR',maximumFractionDigits:0}).format(Number(n)||0);
const queuePreview=computed(()=>{
    const working=data.value.lots.map(l=>({...l}));
    const rows=[];
    for(const b of batchRows.value){
        const m=rowModel(b),qty=Number(b.qty);
        if(!m?.combinationRecipe||!Number.isSafeInteger(qty)||qty<=0){rows.push({rowId:b.rowId,valid:false,material:null,missingMain:null,missingPanel:null});continue;}
        const plans=['main','panel'].map(part=>previewFifo(working.filter(l=>l.key===keyFor(m,part)),qty));
        const extra=safeProcessPreview(m,qty);
        const valid=plans.every(p=>p&&!p.missing)&&!!extra?.configured;
        // Even incomplete rows reserve their preview shares, exposing the total shortage across the queue.
        for(const p of plans)for(const a of p?.rows||[]){
            const lot=working.find(l=>l.id===a.id);
            lot.remaining-=a.qty;lot.costRemaining-=a.cost;
        }
        const material=valid?plans.reduce((n,p)=>n+p.cost,0):null;
        const rate=Number(serviceType.value==='penjahit'?m.hargaJahit:m.hargaMaklun)||0;
        rows.push({rowId:b.rowId,valid,material,missingMain:plans[0]?.missing??null,missingPanel:plans[1]?.missing??null,labor:Math.round(qty*rate),cutting:extra?.cutting??0,other:extra?.other??0,ratesConfigured:!!extra?.configured});
    }
    return rows;
});
const batchValid=computed(()=>batchRows.value.length>0&&queuePreview.value.every(r=>r.valid));
const batchMaterial=computed(()=>batchValid.value?queuePreview.value.reduce((n,r)=>n+r.material,0):null);
const batchLabor=computed(()=>batchValid.value?queuePreview.value.reduce((n,r)=>n+r.labor,0):null);
const batchCutting=computed(()=>batchValid.value?queuePreview.value.reduce((n,r)=>n+r.cutting,0):null);
const batchOther=computed(()=>batchValid.value?queuePreview.value.reduce((n,r)=>n+r.other,0):null);
const activeBatches=computed(()=>data.value.batches.filter(b=>b.status==='reserved'));
const filteredActiveBatches=computed(()=>{
    const tokens=normalize(batchSearch.value).split(/\s+/).filter(Boolean);
    return activeBatches.value.filter(b=>b.id===repairForm.value?.batchId||b.id===qc.value?.batchId||tokens.every(t=>normalize([b.model,b.color,b.size,b.worker].join(' ')).includes(t)));
});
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
    tab.value='cut';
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
watch(role,()=>{pickedSources.value=[]});
watch(()=>props.userId,()=>{shown.value=false;data.value={models:[],fabric:[],lots:[],batches:[]};modelId.value='';pending.value=null;qc.value=null;repairForm.value=null;batchSearch.value='';cutBasis.value=90;correctionPart.value='';correctionForm.value=null;cutRows.value=[];batchRows.value=[];pickedSources.value=[];worker.value='';batchQty.value='';});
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
        if(body.action==='cut'||body.action==='cutMany'){cutRows.value=[];pickedSources.value=[];if(body.action==='cutMany')notice.value='Berhasil menyimpan '+result.rows+' baris dari '+result.sources+' sumber kain dalam satu sesi.';}
        if(body.action==='reserve'||body.action==='reserveMany'){batchQty.value='';batchRows.value=[];tab.value='batches';if(body.action==='reserveMany')notice.value='Berhasil membuat '+result.rows+' batch varian dalam satu sesi jahit.';}
        if(body.action==='finish'||body.action==='cancel')qc.value=null;
        if(body.action==='repair'){repairForm.value=null;qc.value=null;notice.value='Pemakaian kain pengganti tersimpan. '+(body.source==='bag'&&body.bagCostStatus==='unknown'?'Modal belum terverifikasi.':'Ringkasan modal diperbarui.');}
        if(body.action==='correctCut'){correctionForm.value=null;notice.value='Koreksi potongan berhasil disimpan. Saldo dan modal diperbarui dari server.';}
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
    const {mainCm,panelCm,...fields}=recipeForm.value;
    const mainYard=cmToYard(mainCm),panelYard=cmToYard(panelCm);
    if(!(mainYard>0)||!(panelYard>0)||mainYard>1000||panelYard>1000){error.value='Isi ampar utama dan kombinasi dalam cm dengan benar.';return;}
    write({action:'recipe',modelId:modelId.value,mainCm:Number(mainCm),recipe:{...fields,panelCm:Number(panelCm),panelYard}},'Simpan standar ampar cm untuk seluruh warna model dan ukuran ini? ID, stok, biaya lot dan SKU lama tetap.'+warning);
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
        cutRows.value.push({rowId:newId(),modelId:modelId.value,role:role.value,fabricId:f.id,method:'ampar',cmPerYard:cutBasis.value,lengthCm:standardCm(selected.value,role.value)??'',layers:'',extraCm:0,yard:'',qty:''});
    }
    pickedSources.value=[];
}
function saveCut(){
    if(!cutValid.value)return;
    const rows=cutRows.value.map(r=>({modelId:r.modelId,role:r.role,fabricId:r.fabricId,method:r.method,qty:Number(r.qty),...(r.method==='ampar'?{lengthCm:Number(r.lengthCm),layers:Number(r.layers),extraCm:Number(r.extraCm),cmPerYard:r.cmPerYard}:{yard:rowYard(r)})}));
    write({action:'cutMany',rows},'Simpan '+rows.length+' baris pemotongan dari '+cutTotals.value.sources+' sumber? Seluruh baris harus valid. Yard berkurang dan hasil potong menjadi stok komponen.');
}
function addBatchRow(){
    if(!canWrite.value||!ready.value||!products.value.some(p=>p.id===productId.value)||!Number.isSafeInteger(Number(batchQty.value))||Number(batchQty.value)<=0)return;
    const existing=batchRows.value.find(r=>r.productId===productId.value);
    if(existing){existing.qty=Number(existing.qty)+Number(batchQty.value);}
    else if(batchRows.value.length<30)batchRows.value.push({rowId:newId(),modelId:modelId.value,productId:productId.value,qty:Number(batchQty.value)});
    batchQty.value='';
}
function reserve(){
    if(!batchValid.value||!String(worker.value).trim())return;
    const rows=batchRows.value.map(({modelId,productId,qty})=>({modelId,productId,qty:Number(qty)}));
    write({action:'reserveMany',rows,worker:worker.value,serviceType:serviceType.value},'Alokasikan '+rows.length+' varian / '+batchTotalQty.value+' pcs kepada '+worker.value+'? Semua saldo diperiksa bersama dan seluruh sesi disimpan atomik.');
}
function openQc(b){repairForm.value=null;qc.value={batchId:b.id,qty:b.qty,materialCost:b.materialCost,good:'',labor:Math.round(b.qty*b.suggestedLaborRate),accessories:0,processCostVersion:b.processCostVersion||0,cuttingCost:b.cuttingCost||0,otherProcessCost:b.otherProcessCost||0,repairCostUnverified:unverifiedRepair(b)};}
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
        <h4 class="font-bold">Panduan produksi kombinasi</h4><p>Cari Model Produk dengan minimal 2 huruf atau angka. Dari tombol Buat Batch Produksi, model kombinasi otomatis membuka form batch jahit. Ringkasan biaya memakai saldo lot FIFO dan HPP final sesudah QC. Standar ampar menggunakan cm; 1 yard = 91,44 cm. Yard aktual tetap dicatat di Gudang Kain. Standar lama tidak dikonversi tanpa konfirmasi. Pembanding HPP standar bukan pengganti modal aktual.</p>
        <p>1. Atur model dan ukuran di Pengaturan. Warna jual adalah warna utama, bukan panel cream. Kode pola dibuat otomatis, dan identitas potongan menambahkan ukuran (contoh SALFA-V1-M). Gunakan versi yang sama untuk semua warna dengan ukuran dan pola panel yang sama. Satu set berarti seluruh bagian komponen untuk satu baju.</p>
        <p>2. Catat potongan aktual dari Gudang Kain melalui menu ini. Pilih banyak sumber sekaligus dan tambahkan beberapa ukuran/warna ke daftar pemotongan, lalu simpan seluruh sesi. Jangan mencatat yard yang sama melalui potong kain biasa. Sisa kain belum dipotong tetap dalam yard.</p>
        <p>3. Misal 20 set Hitam + 30 set Cream. Alokasikan 20 baju, maka 10 cream tersisa. Untuk Mahogany 22 set, potong lagi minimal 12 cream. Sistem memakai lot lama dahulu (FIFO) dan hanya menggunakan potongan dengan bahan, warna, pola, model dan ukuran cocok.</p>
        <p>4. Tambahkan beberapa varian ke daftar batch jahit untuk pemaklun yang sama, setelah seluruh komponen tersedia. Saldo panel bersama dihitung untuk seluruh daftar. Potongan dialokasikan dan tidak bisa dipakai batch lain. Jika belum dijahit dan potongan utuh, batch dapat dibatalkan untuk mengembalikan saldo.</p>
        <p>5. Jika ada bagian cacat, cari kain di karung sisa produksi dulu, lalu sisa gulungan terbuka, baru gulungan baru. Karung tidak perlu kode roll; cocokkan bahan dan warna secara fisik. Jika sudah dibebankan dan tidak masih di saldo gudang, tidak ada biaya tambahan. Jika asal/modal tidak jelas, tandai belum terverifikasi. Jangan pilih karung untuk kain yang diketahui masih tercatat di gudang; gunakan sumber gudang yang sesuai. Sisa gulungan dan gulungan baru mengurangi saldo dan menambah modal batch.</p>
        <p>6. Setelah jahit, input hasil lolos QC dan biaya aktual. Inventaris hanya bertambah dari hasil lolos QC. HPP aktual batch mencakup potongan terpakai, biaya jasa dan aksesori, bukan potongan sisa. Cutting dan proses lainnya diambil dari tarif model dan dikunci untuk seluruh jumlah yang diproses. Jangan masukkan cutting lagi ke tarif jasa jika sudah terpisah. Untuk batch lama, input aksesori tetap tersedia. HPP master tidak ditimpa otomatis.</p>
        <p>7. Klik Lihat / koreksi potongan pada saldo utama atau panel. Pilih lot sumber dan perbaiki jumlah set atau yard aktual dengan alasan. Lot harus masih utuh, belum terpakai/dialokasikan. Pembatalan seluruh catatan hanya jika kain sebenarnya belum dipotong. Komponen lengkap dihitung otomatis. Riwayat koreksi tersimpan. Data lama tidak dimigrasikan. Laporan kombinasi dan biaya batch tersedia di menu ini; laporan lama tidak digabung otomatis.</p>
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
            <button v-for="t in [{id:'cut',name:'Pemotongan kain'+(cutRows.length?' ('+cutRows.length+')':'')},{id:'stock',name:'Stok potongan'},{id:'reserve',name:'Buat batch jahit'+(batchRows.length?' ('+batchRows.length+')':'')},{id:'batches',name:'Batch & hasil QC'}]" :key="t.id" type="button" class="px-3 py-2 rounded-lg text-sm font-semibold border" :class="tab===t.id?'bg-indigo-600 text-white':'bg-white text-slate-700'" @click="tab=t.id">{{ t.name }}</button>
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
                <label class="text-sm font-medium">Ampar kain utama (cm/pcs)<input v-model.number="recipeForm.mainCm" type="number" min="0.000001" max="91440" step="any" required :disabled="!canWrite" placeholder="Contoh: 171" class="mt-1 w-full border p-2 rounded"></label>
                <label class="text-sm font-medium">Ampar kain kombinasi (cm/set)<input v-model.number="recipeForm.panelCm" type="number" min="0.000001" max="91440" step="any" required :disabled="!canWrite" placeholder="Contoh: 70" class="mt-1 w-full border p-2 rounded"></label>
                <p v-if="selected.combinationRecipe&&(verifiedAmpar(selected.amparCm,selected.yardPerModel)===null||verifiedAmpar(selected.combinationRecipe.panelCm,selected.combinationRecipe.panelYard)===null)" class="sm:col-span-2 text-xs text-amber-700">Pastikan angka ampar utama dan panel dalam cm. Gunakan Sesuaikan Ampar Massal untuk menyesuaikan data lama sekaligus. Simpan menerapkan standar ke semua warna ukuran ini; tidak mengubah stok atau biaya historis.</p>
            </div>
            <button type="submit" :disabled="!canWrite" class="bg-indigo-600 text-white rounded-lg px-4 py-2 font-semibold disabled:opacity-50">Simpan Spesifikasi</button>
        </form>
        <div v-if="mode==='production'&&ready&&(tab==='cut'||tab==='reserve')" class="grid grid-cols-2 sm:grid-cols-3 gap-2 text-sm">
            <p class="col-span-2 sm:col-span-3 text-xs font-semibold text-indigo-700">Identitas potongan: {{ patternSizeLabel(selected.combinationRecipe.pattern,selected.ukuran) }} · Ukuran {{ selected.ukuran }}. Stok ukuran lain tidak digunakan.</p>
            <div class="rounded-lg bg-slate-50 p-3">Potongan utama tersedia <strong class="block text-xl">{{ mainBalance }} set</strong><button type="button" :disabled="busy" @click="openCorrection('main')" class="text-xs font-semibold text-indigo-600 mt-2">Lihat / koreksi potongan</button></div>
            <div class="rounded-lg bg-slate-50 p-3">{{ selected.combinationRecipe.panelName }} {{ selected.combinationRecipe.panelColor }} tersedia <strong class="block text-xl">{{ panelBalance }} set</strong><button type="button" :disabled="busy" @click="openCorrection('panel')" class="text-xs font-semibold text-indigo-600 mt-2">Lihat / koreksi potongan</button></div>
            <div class="rounded-lg bg-emerald-50 p-3">Komponen lengkap <strong class="block text-xl">{{ complete }} pcs</strong><button type="button" :disabled="busy" @click="openCorrection('both')" class="text-xs font-semibold text-indigo-600 mt-2">Periksa komponen</button></div>
        </div>
        <section v-if="mode==='production'&&ready&&correctionPart&&(tab==='cut'||tab==='reserve')" class="border border-indigo-200 rounded-lg p-3 space-y-3">
            <div class="flex justify-between gap-2"><h4 class="font-bold">Koreksi Data Potongan — {{ correctionPart==='main'?'Bahan utama':correctionPart==='panel'?'Bahan kombinasi':'Semua komponen' }}</h4><button type="button" @click="correctionPart='';correctionForm=null" :disabled="busy||!!pending" class="text-indigo-600 text-sm">Tutup</button></div>
            <p class="text-xs text-slate-600">Pilih lot asal yang salah input. Komponen lengkap dihitung otomatis, bukan diubah manual. Hanya lot yang seluruh potongannya masih tersedia boleh dikoreksi. Batch yang sudah selesai tidak diubah.</p>
            <p v-if="!correctionLots.length" class="text-sm text-slate-500">Tidak ada lot dengan saldo tersedia untuk komponen ini. Periksa Batch &amp; Hasil QC apabila stok sudah digunakan.</p>
            <div v-for="l in correctionLots" :key="l.id" class="border p-2 rounded flex flex-wrap justify-between items-center gap-2 text-sm">
                <div><strong>{{ l.component }} — {{ l.color }} — {{ l.size }}</strong><p class="text-xs text-slate-500">{{ l.sourceCode }} · {{ l.yard }} yard · {{ l.remaining }}/{{ l.qty }} set · {{ money(l.costRemaining) }}</p><p v-if="l.lastCorrection" class="text-xs text-indigo-700">Koreksi terakhir: {{ l.lastCorrection.before.qty }} → {{ l.lastCorrection.after.qty }} set · {{ l.lastCorrection.reason }}</p></div>
                <button type="button" :disabled="!canWrite||!correctionAllowed(l)" @click="editCutLot(l)" class="text-sm text-indigo-600 font-semibold disabled:text-slate-400">{{ correctionAllowed(l)?'Koreksi':'Sudah dialokasikan / terpakai' }}</button>
            </div>
        </section>
        <form v-if="mode==='production'&&correctionForm&&correctionLot" @submit.prevent="saveCorrection" class="border border-amber-300 rounded-lg bg-amber-50/50 p-4 space-y-3">
            <h4 class="font-bold">Perbaiki catatan pemotongan</h4>
            <p class="text-sm">{{ correctionLot.component }} — {{ correctionLot.color }} — {{ correctionLot.size }} · Sumber {{ correctionLot.sourceCode }}</p>
            <p class="text-xs text-slate-600">Data tercatat: {{ correctionLot.yard }} yard · {{ correctionLot.qty }} set · modal {{ money(correctionLot.cost) }}</p>
            <label class="block text-sm">Jenis koreksi<select v-model="correctionForm.mode" :disabled="!canWrite" class="w-full border p-2 rounded mt-1"><option value="edit">Perbaiki jumlah hasil potong / yard aktual</option><option value="void">Batalkan catatan salah input (kain belum dipotong)</option></select></label>
            <template v-if="correctionForm.mode==='edit'">
                <div class="grid sm:grid-cols-2 gap-2">
                    <label class="text-sm">Yard benar-benar dipotong<input v-model.number="correctionForm.yard" type="number" min="0.000001" step="any" required :disabled="!canWrite" class="w-full border p-2 rounded mt-1"></label>
                    <label class="text-sm">Hasil potong yang benar (set)<input v-model.number="correctionForm.qty" type="number" min="1" max="1000000" step="1" required :disabled="!canWrite" class="w-full border p-2 rounded mt-1"></label>
                </div>
                <p class="text-sm">Modal lot setelah koreksi: <strong>{{ money(correctionCost) }}</strong>. Jika hanya jumlah set yang berubah, total modal tetap sama. Yard dikoreksi hanya sesuai pemakaian fisik sebenarnya.</p>
            </template>
            <label v-else class="flex gap-2 text-sm items-start"><input type="checkbox" v-model="correctionForm.confirmUncut" :disabled="!canWrite" required> Saya memastikan kain pada catatan ini sebenarnya belum dipotong; pengembalian yard bukan untuk potongan yang sudah ada secara fisik.</label>
            <label class="block text-sm">Alasan koreksi<textarea v-model="correctionForm.reason" maxlength="300" rows="2" required :disabled="!canWrite" class="w-full border p-2 rounded mt-1" placeholder="Contoh: hasil hitung ulang 28 set, bukan 30"></textarea></label>
            <div class="flex flex-wrap gap-2"><button type="button" :disabled="busy||!!pending" @click="correctionForm=null" class="bg-slate-200 px-3 py-2 rounded">Batal</button><button type="submit" :disabled="!canWrite||!correctionAllowed(correctionLot)||!correctionForm.reason.trim()||(correctionForm.mode==='void'&&!correctionForm.confirmUncut)" class="bg-indigo-600 text-white px-3 py-2 rounded font-semibold disabled:opacity-50">Simpan Koreksi</button></div>
        </form>
        <section v-if="mode==='production'&&tab==='cut'" class="space-y-4">
            <div class="border rounded-lg p-3 space-y-2" v-if="ready">
                <h4 class="font-bold">1. Catat laporan tukang potong</h4>
                <label class="block text-sm font-medium">Dasar panjang efektif kain<select v-model.number="cutBasis" @change="setCutBasis" :disabled="!canWrite" class="w-full border rounded p-2 mt-1"><option :value="90">90 cm/yard (sesuai Sheet)</option><option :value="91.44">91,44 cm/yard (baku)</option></select></label>
                <p class="text-xs text-slate-500">Gunakan dasar yang sesuai panjang kain supplier. Saldo hasil hitung adalah estimasi dari laporan ampar, bukan pengukuran fisik. Dasar ini berlaku untuk seluruh daftar.</p>
                <label class="block text-sm font-medium">Jenis potongan<select v-model="role" :disabled="!canWrite" class="w-full border p-2 rounded mt-1"><option value="main">Badan utama — {{ selected.warna }}</option><option value="panel">{{ selected.combinationRecipe.panelName }} — {{ selected.combinationRecipe.panelColor }}</option></select></label>
                <p class="text-xs text-slate-600">Ampar standar: <strong>{{ cmLabel(selectedCutCm) }}</strong> / set. Pilih sumber dan masukkan yard serta hasil aktual.</p>
                <p v-if="selectedCutCm===null" class="text-xs text-amber-700">Standar lama belum dikonfirmasi. Atur ampar cm di Pengaturan → Spesifikasi Model Kombinasi. Pencatatan aktual tetap dapat dilakukan.</p>
                <div class="flex flex-wrap gap-3 text-sm">
                    <button type="button" :disabled="!canWrite" @click="selectAllSources" class="font-semibold text-indigo-600">Pilih semua yang tersedia</button>
                    <button type="button" :disabled="!canWrite" @click="pickedSources=[]" class="text-slate-600">Kosongkan pilihan</button>
                </div>
                <div class="max-h-60 overflow-y-auto border rounded">
                    <p v-if="!matchingFabric.length" class="p-3 text-xs text-slate-500">Tidak ada kain sesuai bahan dan warna.</p>
                    <label v-for="f in matchingFabric" :key="f.id" class="flex items-center gap-3 p-2 border-b text-sm">
                        <input type="checkbox" v-model="pickedSources" :value="f.id" :disabled="!canWrite||alreadyQueued(f)||sourceAvailable(f)<=0">
                        <span class="flex-1"><strong>{{ f.kodeKain }} — {{ f.warna }}</strong><small class="block text-slate-500">{{ f.namaKain }} · {{ f.jumlahRoll }} roll tercatat · {{ basisLabel(sourceAvailable(f)*cutBasis) }} cm tersedia<span v-if="selectedCutCm!==null"> · prediksi {{ Math.floor(sourceAvailable(f)*cutBasis/selectedCutCm+1e-10) }} set</span></small></span>
                        <small v-if="alreadyQueued(f)" class="text-indigo-600">Sudah di daftar</small>
                    </label>
                </div>
                <button type="button" :disabled="!canWrite||!pickedSources.length||cutRows.length>=60" @click="addCutSources" class="bg-indigo-600 text-white rounded px-4 py-2 font-semibold disabled:opacity-50">+ Tambahkan {{ pickedSources.length }} sumber ke daftar</button>
            </div>
            <form @submit.prevent="saveCut" class="border rounded-lg p-3 space-y-3">
                <div class="flex flex-wrap justify-between gap-2"><h4 class="font-bold">Daftar pemotongan satu sesi ({{ cutRows.length }}/60)</h4><button type="button" @click="cutSessionInfo=!cutSessionInfo" class="text-indigo-600 text-sm font-semibold">ⓘ Informasi</button></div>
                <p v-if="cutSessionInfo" class="text-sm bg-slate-50 rounded p-3">Pilih model, ukuran dan komponen, centang beberapa gulungan, lalu tambahkan. Ganti model, warna, ukuran atau jenis komponen untuk menambah baris lainnya tanpa menghilangkan daftar. Satu sumber boleh dibagi ke beberapa ukuran; total yard dibatasi saldo sumber. Jika satu kode gudang mencakup beberapa roll, sistem memakai saldo gabungan kode tersebut; jangan anggap sebagai roll terpisah. Isi hasil aktual, bukan hasil perkiraan. Semua baris tersimpan bersama atau tidak sama sekali.</p>
                <p v-if="!cutRows.length" class="text-sm text-slate-500">Daftar kosong. Pilih model dan sumber kain di atas.</p>
                <div v-for="(r,i) in cutRows" :key="r.rowId" class="border rounded-lg p-3 space-y-2">
                    <div class="flex justify-between gap-2"><div><strong class="text-sm">{{ i+1 }}. {{ rowTitle(r) }}</strong><p class="text-xs text-slate-600">{{ rowComponent(r) }} · {{ rowFabric(r)?.kodeKain || 'Sumber tidak tersedia' }}</p></div><button type="button" :disabled="!canWrite" @click="cutRows.splice(i,1)" class="text-red-600 text-xs">Hapus</button></div>
                    <label class="block text-xs">Cara input<select v-model="r.method" :disabled="!canWrite" class="w-full border p-2 rounded mt-1"><option value="ampar">Panjang × jumlah ampar (cm)</option><option value="yard">Yard terukur (opsional)</option></select></label>
                    <div v-if="r.method==='ampar'" class="grid sm:grid-cols-3 gap-2">
                        <label class="text-xs">Panjang satu ampar (cm)<input v-model.number="r.lengthCm" type="number" min="0.000001" step="any" required :disabled="!canWrite" class="w-full border p-2 rounded mt-1"></label>
                        <label class="text-xs">Jumlah ampar/lapis<input v-model.number="r.layers" type="number" min="1" max="1000000" step="1" required :disabled="!canWrite" class="w-full border p-2 rounded mt-1"></label>
                        <label class="text-xs">Tambahan kain terpakai (cm)<input v-model.number="r.extraCm" type="number" min="0" step="any" required :disabled="!canWrite" class="w-full border p-2 rounded mt-1"></label>
                    </div>
                    <label v-else class="block text-xs">Yard terpakai terukur<input v-model.number="r.yard" type="number" step="any" min="0.000001" :max="leftFor(r)" required :disabled="!canWrite" class="w-full border p-2 rounded mt-1"></label>
                    <label class="block text-xs">Hasil potong aktual (set lengkap)<input v-model.number="r.qty" type="number" min="1" max="1000000" step="1" required :disabled="!canWrite" class="w-full border p-2 rounded mt-1"></label>
                    <button v-if="r.method==='ampar'" type="button" :disabled="!canWrite" @click="fillCutTarget(r)" class="text-xs text-indigo-600 font-semibold">Isi dari prediksi hasil — periksa sesuai laporan aktual</button>
                    <div class="grid grid-cols-2 sm:grid-cols-4 gap-2 bg-indigo-50 p-2 rounded text-xs">
                        <div>Saldo sebelum baris<strong class="block">{{ basisLabel(leftFor(r)*rowBasis(r)) }} cm</strong></div>
                        <div>Terpakai {{ r.method==='ampar'?'(estimasi)':'(terukur)' }}<strong class="block">{{ basisLabel(usageFor(r)?.cm??rowYard(r)*rowBasis(r)) }} cm</strong></div>
                        <div>Sisa setelah baris<strong class="block">{{ basisLabel((leftFor(r)-rowYard(r))*rowBasis(r)) }} cm</strong></div>
                        <div>Prediksi maksimal dari saldo<strong class="block">{{ standardCm(rowModel(r),r.role)>0?Math.floor(leftFor(r)*rowBasis(r)/standardCm(rowModel(r),r.role)+1e-10):'—' }} set</strong></div>
                    </div>
                    <p class="text-xs text-slate-500">Jumlah ampar tidak otomatis sama dengan set hasil potong. Tambahan cm mencakup ujung/limbah yang benar-benar terpakai, bukan sisa kain yang masih dapat digunakan.</p>
                    <div class="text-xs bg-slate-50 rounded p-2 space-y-1">
                        <p>Ampar standar: {{ cmLabel(standardCm(rowModel(r),r.role)) }} · target dari yard terpakai: {{ rowCutTarget(r)??'—' }} set</p>
                        <p v-if="rowCutStats(r)">Ampar aktual rata-rata {{ cmLabel(rowCutStats(r).actualCm) }}/set · efisiensi terhadap standar {{ rowCutStats(r).efficiency.toFixed(1) }}% · selisih hasil {{ Number(r.qty)-rowCutStats(r).target }} set</p>
                        <p v-if="rowCutStats(r)&&rowCutStats(r).efficiency<100" class="text-amber-700">Pemakaian aktual lebih besar dari standar. Periksa yard terpakai dan jumlah hasil potong sebelum simpan.</p>
                    </div>
                    <p v-if="!rowFabric(r)||rowYard(r)>leftFor(r)" class="text-xs text-red-600">Saldo tidak cukup atau sumber berubah. Periksa sebelum simpan.</p>
                </div>
                <div class="bg-slate-50 rounded p-3 text-sm grid grid-cols-2 gap-2"><span>Sumber kain <strong class="block">{{ cutTotals.sources }}</strong></span><span>Kain terpakai (dasar {{ cutBasis }} cm/yard) <strong class="block">{{ basisLabel(cutTotals.yard*cutBasis) }} cm</strong></span><span>Potongan utama <strong class="block">{{ cutTotals.main }} set</strong></span><span>Potongan kombinasi <strong class="block">{{ cutTotals.panel }} set</strong></span></div>
                <p class="text-xs text-slate-500">Jumlah set lintas ukuran hanya ringkasan, bukan jumlah baju jadi. Modal dan saldo dicatat per sumber dan komponen.</p>
                <button type="submit" :disabled="!canWrite||!cutValid" class="bg-emerald-600 text-white rounded px-4 py-2 font-semibold disabled:opacity-50">Simpan Semua {{ cutRows.length }} Baris Pemotongan</button>
                <button v-if="!cutRows.length&&ready&&complete>0" type="button" :disabled="!canWrite" @click="tab='reserve';batchQty=complete;if(products.length===1)productId=products[0].id" class="ml-2 text-indigo-600 font-semibold text-sm">2. Lanjut serahkan {{ complete }} set ke penjahit →</button>
            </form>
        </section>
        <form v-if="mode==='production'&&tab==='reserve'&&ready" @submit.prevent="addBatchRow" class="space-y-3">
            <label class="block text-sm font-medium">Produk jadi di inventaris<select v-model="productId" required :disabled="!canWrite" class="w-full border rounded p-2 mt-1"><option value="">Pilih produk</option><option v-for="p in products" :key="p.id" :value="p.id">{{ p.nama }} · {{ selected.warna }} · {{ selected.ukuran }} · stok {{ p.stock }}</option></select></label>
            <p v-if="!products.length" class="text-sm text-slate-500">Tambahkan varian di Inventaris terlebih dahulu jika belum ada produk yang cocok.</p>
            <div class="grid sm:grid-cols-3 gap-3">
                <label class="text-sm font-medium">Jumlah baju untuk dijahit<input v-model.number="batchQty" type="number" min="1" step="1" required :disabled="!canWrite" class="w-full border rounded p-2 mt-1"></label>
                
            </div>
            <div class="text-sm bg-slate-50 rounded p-3">Kurang badan utama: <strong>{{ Math.max(0,(Number(batchQty)||0)-mainBalance) }} set</strong> · Kurang panel: <strong>{{ Math.max(0,(Number(batchQty)||0)-panelBalance) }} set</strong>. Sisa potongan tetap di stok.</div>
            <section class="border rounded-lg p-3 text-sm space-y-2">
                <h4 class="font-bold">Ringkasan Biaya Baris Ini — estimasi FIFO</h4>
                <p>Komponen otomatis: {{ selected.combinationRecipe.panelName }} — {{ selected.combinationRecipe.panelColor }} — {{ selected.ukuran }}</p>
                <div class="grid sm:grid-cols-2 gap-2">
                    <div class="bg-slate-50 rounded p-2"><strong>Bahan utama</strong><p>Tersedia {{ mainBalance }} set · digunakan {{ mainPreview ? mainPreview.rows.reduce((n,a)=>n+a.qty,0):0 }} set</p><p>Modal tersedia {{ money(data.lots.filter(l=>l.key===keyFor(selected,'main')).reduce((n,l)=>n+Number(l.costRemaining),0)) }}</p><p>Modal sisa {{ money(data.lots.filter(l=>l.key===keyFor(selected,'main')).reduce((n,l)=>n+Number(l.costRemaining),0)-(mainPreview?.cost||0)) }}</p><p>Ampar standar {{ cmLabel(mainCm) }} · aktual {{ cmLabel(mainStandard?.actualCm??null) }}/set</p></div>
                    <div class="bg-slate-50 rounded p-2"><strong>Panel kombinasi</strong><p>Tersedia {{ panelBalance }} set · digunakan {{ panelPreview ? panelPreview.rows.reduce((n,a)=>n+a.qty,0):0 }} set</p><p>Modal tersedia {{ money(data.lots.filter(l=>l.key===keyFor(selected,'panel')).reduce((n,l)=>n+Number(l.costRemaining),0)) }}</p><p>Modal sisa {{ money(data.lots.filter(l=>l.key===keyFor(selected,'panel')).reduce((n,l)=>n+Number(l.costRemaining),0)-(panelPreview?.cost||0)) }}</p><p>Ampar standar {{ cmLabel(panelCm) }} · aktual {{ cmLabel(panelStandard?.actualCm??null) }}/set</p></div>
                </div>
                <div class="flex justify-between"><span>Modal potongan utama yang digunakan</span><strong>{{ mainPreview ? money(mainPreview.cost) : '—' }}</strong></div>
                <div class="flex justify-between"><span>Modal potongan kombinasi yang digunakan</span><strong>{{ panelPreview ? money(panelPreview.cost) : '—' }}</strong></div>
                <details v-if="mainPreview || panelPreview"><summary class="text-indigo-600 cursor-pointer">Rincian lot yang diperkirakan dipakai</summary><p v-for="a in [...(mainPreview?.rows||[]),...(panelPreview?.rows||[])]" :key="a.id">{{ a.source }} · {{ a.qty }} set · {{ money(a.cost) }}</p></details>
                <p v-if="materialPreview===null" class="text-amber-700">Isi jumlah dan lengkapi semua potongan sebelum total biaya dapat dihitung.</p>
                <template v-else>
                    <div class="flex justify-between"><span>Total modal bahan</span><strong>{{ money(materialPreview) }}</strong></div>
                    <div class="flex justify-between"><span>Estimasi jasa {{ serviceType==='penjahit'?'jahit':'maklun' }}</span><strong>{{ money(laborPreview) }}</strong></div>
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
                        <div class="flex justify-between"><span>Biaya standar panel/pcs</span><strong>{{ money(panelStandard.cost/Number(batchQty)) }}</strong></div>
                        <div class="flex justify-between"><span>HPP standar termasuk biaya proses</span><strong>{{ money((standardMaterial+laborPreview+processPreview.total)/Number(batchQty)) }}/pcs</strong></div>
                        <div class="flex justify-between"><span>Selisih aktual − standar/pcs</span><strong>{{ money((materialPreview-standardMaterial)/Number(batchQty)) }}</strong></div>
                        <p class="text-xs text-slate-500">Harga efektif per yard mengikuti lot yang diperkirakan dipakai, termasuk biaya kain yang sudah tercatat. Ampar standar tidak mengganti biaya aktual.</p>
                    </div>
                    <p v-else class="text-xs text-amber-700">HPP standar belum tersedia. Konfirmasi ampar cm dan tarif biaya proses di Pengaturan; periksa sumber lot jika standar sudah lengkap.</p>
                </template>
                <p class="text-xs text-slate-500">Sisa potongan tidak dibebankan ke batch. Harga aktual dikunci saat server mengalokasikan lot; HPP final baru dihitung setelah QC.</p>
            </section>
            <button v-if="batchQty>complete" type="button" class="text-indigo-600 font-semibold text-sm" @click="tab='cut'">Catat kekurangan potongan →</button>
            <button type="submit" :disabled="!canWrite||!productId||!batchQty||batchRows.length>=30" class="bg-indigo-600 text-white rounded-lg px-4 py-2 font-semibold disabled:opacity-50">+ Tambah varian ke daftar jahit</button>
        </form>
        <form v-if="mode==='production'&&tab==='reserve'" @submit.prevent="reserve" class="border rounded-lg p-3 space-y-3">
            <h4 class="font-bold">Daftar batch jahit satu sesi ({{ batchRows.length }}/30)</h4>
            <p class="text-xs text-slate-500">Tambahkan beberapa warna/ukuran untuk pemaklun yang sama. Saldo panel bersama dihitung berdasarkan urutan seluruh daftar, bukan terpisah per baris.</p>
            <div class="grid sm:grid-cols-2 gap-2">
                <label class="text-sm font-medium">Jenis jasa<select v-model="serviceType" :disabled="!canWrite" class="w-full border rounded p-2 mt-1"><option value="pemaklun">Pemaklun</option><option value="penjahit">Penjahit</option></select></label>
                <label class="text-sm font-medium">Nama pemaklun / penjahit<input v-model="worker" maxlength="120" required :disabled="!canWrite" class="w-full border rounded p-2 mt-1"></label>
            </div>
            <p v-if="!batchRows.length" class="text-sm text-slate-500">Belum ada varian dalam daftar. Tambahkan varian di atas.</p>
            <div v-for="(r,i) in batchRows" :key="r.rowId" class="border p-3 rounded space-y-2">
                <div class="flex justify-between gap-2"><strong class="text-sm">{{ i+1 }}. {{ rowTitle(r) }}</strong><button type="button" :disabled="!canWrite" @click="batchRows.splice(i,1)" class="text-xs text-red-600">Hapus</button></div>
                <label class="block text-xs">Jumlah jahit (pcs)<input v-model.number="r.qty" type="number" min="1" max="1000000" step="1" required :disabled="!canWrite" class="w-full border p-2 rounded mt-1"></label>
                <p v-if="!queuePreview[i]?.valid" class="text-xs text-red-600">Kurang utama: {{ queuePreview[i]?.missingMain ?? '—' }} set · kurang panel: {{ queuePreview[i]?.missingPanel ?? '—' }} set<span v-if="!queuePreview[i]?.ratesConfigured"> · Tarif proses belum diatur.</span></p>
                <p v-else class="text-xs text-slate-600">Modal bahan {{ money(queuePreview[i].material) }} · jasa {{ money(queuePreview[i].labor) }} · cutting {{ money(queuePreview[i].cutting) }} · proses lainnya {{ money(queuePreview[i].other) }}</p>
            </div>
            <div class="rounded p-3 bg-slate-50 text-sm">Total {{ batchTotalQty }} pcs · modal bahan {{ batchMaterial===null?'Belum lengkap':money(batchMaterial) }} · estimasi jasa {{ batchLabor===null?'—':money(batchLabor) }} · cutting {{ batchCutting===null?'—':money(batchCutting) }} · proses lain {{ batchOther===null?'—':money(batchOther) }}<p v-if="batchValid" class="font-semibold mt-1">Estimasi total sesi {{ money(batchMaterial+batchLabor+batchCutting+batchOther) }}</p></div>
            <button type="submit" :disabled="!canWrite||!batchValid||!worker.trim()" class="bg-emerald-600 text-white rounded px-4 py-2 font-semibold disabled:opacity-50">Simpan Semua {{ batchRows.length }} Batch Jahit</button>
        </form>
        <div v-if="mode==='production'&&tab==='stock'" class="space-y-2">
            <div class="font-semibold">Saldo potongan aktif: {{ data.lots.reduce((n,l)=>n+l.remaining,0) }} set · {{ money(lotValue) }}</div>
            <p class="text-xs text-slate-500">Setiap lot membawa biaya dan sumber gulungan sendiri. Lot dengan saldo nol disembunyikan.</p>
            <div v-if="!data.lots.length" class="text-sm text-slate-500">Belum ada stok potongan.</div>
            <div v-for="l in data.lots" :key="l.id" class="border rounded-lg p-3 text-sm flex flex-wrap justify-between gap-2">
                <div><strong>{{ l.model }} — {{ l.component }} — {{ l.color }} — {{ l.size }}</strong><p class="text-xs text-slate-500">{{ l.fabric }} · {{ patternSizeLabel(l.pattern,l.size) }} · Gulungan {{ l.sourceCode }} · {{ l.yard }} yard</p><p v-if="l.measurement?.method==='ampar'&&!l.lastCorrection" class="text-xs text-slate-500">{{ l.measurement.lengthCm }} cm × {{ l.measurement.layers }} ampar + {{ l.measurement.extraCm }} cm = {{ l.measurement.cm }} cm (estimasi, dasar {{ l.measurement.cmPerYard }} cm/yard)</p></div>
                <div class="text-right"><strong>{{ l.remaining }} / {{ l.qty }} set</strong><p>{{ money(l.costRemaining) }}</p><button type="button" :disabled="!canWrite||!correctionAllowed(l)" class="text-xs text-indigo-600 font-semibold disabled:text-slate-400" @click="editCutLot(l)">{{ correctionAllowed(l)?'Koreksi salah input':'Sudah terpakai / dialokasikan' }}</button><p v-if="l.lastCorrection" class="text-xs text-slate-500">Pernah dikoreksi: {{ l.lastCorrection.before.qty }} → {{ l.lastCorrection.after.qty }} set</p></div>
            </div>
        </div>
        <div v-if="mode==='production'&&tab==='batches'" class="space-y-3">
            <div class="grid grid-cols-2 gap-2"><div class="bg-slate-50 p-3 rounded text-sm">Dalam proses <strong class="block">{{ activeBatches.reduce((n,b)=>n+b.qty,0) }} pcs</strong></div><div class="bg-slate-50 p-3 rounded text-sm">Modal bahan dalam proses <strong class="block">{{ money(activeBatches.reduce((n,b)=>n+b.materialCost,0)) }}</strong></div></div>
            <div class="flex flex-wrap justify-between items-center gap-2"><h4 class="font-bold">3. Menunggu setoran penjahit / pemaklun ({{ activeBatches.length }} batch)</h4><input v-model="batchSearch" type="search" placeholder="Cari model, warna, ukuran, penjahit…" class="border rounded-lg p-2 text-sm w-full sm:w-80"></div><p v-if="!activeBatches.length" class="text-sm text-slate-500">Belum ada batch aktif.</p><p v-else-if="!filteredActiveBatches.length" class="text-sm text-slate-500">Tidak ada batch sesuai pencarian.</p>
            <article v-for="b in filteredActiveBatches" :key="b.id" class="border p-3 rounded-lg text-sm space-y-2">
                <strong>{{ b.model }} — {{ b.color }} — {{ b.size }}</strong><p>{{ b.qty }} pcs · {{ b.worker }} · {{ money(b.materialCost) }} modal bahan · diserahkan {{ new Date(b.createdMs).toLocaleDateString('id-ID') }}</p>
                <p v-if="b.repairs?.length" class="text-xs text-amber-700">{{ b.repairs.length }} catatan perbaikan · tambahan modal tercatat {{ money(b.repairCost) }}</p><p v-if="unverifiedRepair(b)" class="text-xs text-amber-800 font-semibold">Ada kain karung dengan modal belum terverifikasi.</p>
                <details v-if="b.repairs?.length"><summary class="text-indigo-600 cursor-pointer">Riwayat kain pengganti</summary><p v-for="r in b.repairs" :key="r.id">{{ r.part }} · {{ r.affected }} pcs terdampak · {{ repairSourceLabel(r) }} · {{ r.totalCm!=null?r.totalCm+' cm':'Panjang tidak dicatat' }} · {{ r.costUnverified?'Modal belum terverifikasi':money(r.cost) }} — {{ r.reason }}</p></details>
                <details><summary class="text-indigo-600 cursor-pointer">Sumber potongan</summary><p v-for="a in b.allocations" :key="a.lotId">{{ a.role==='main'?'Utama':'Kombinasi' }} · {{ a.sourceCode }} · {{ a.qty }} set · {{ money(a.cost) }}</p></details>
                <div class="flex flex-wrap gap-2"><button type="button" :disabled="!canWrite" class="bg-indigo-600 text-white rounded px-3 py-2" @click="openQc(b)">Terima Setoran &amp; QC</button><button type="button" :disabled="!canWrite" class="text-indigo-600 px-2 font-semibold" @click="openRepair(b)">+ Catat kain pengganti</button><button type="button" :disabled="!canWrite||!!b.repairs?.length" class="text-red-600 px-2" @click="write({action:'cancel',batchId:b.id},'Batalkan batch hanya jika belum dijahit dan seluruh potongan masih utuh. Kembalikan semua potongan?')">Batalkan Batch</button></div>
            <form v-if="repairForm&&repairBatch&&repairForm.batchId===b.id" @submit.prevent="saveRepair" class="border border-indigo-200 rounded-xl p-3 sm:p-4 space-y-4 bg-white">
                <div class="flex justify-between items-start gap-2"><div><h4 class="font-bold text-base">Catat kain pengganti</h4><p class="text-xs text-slate-500">Batch {{ b.model }} · {{ b.color }} · {{ b.size }} · {{ b.worker }}</p></div><button type="button" :disabled="busy||!!pending" @click="repairForm=null" class="text-slate-500">Tutup</button></div>
                <div class="grid sm:grid-cols-3 gap-2">
                    <label class="text-sm">Komponen<select v-model="repairForm.role" @change="repairForm.fabricId='';repairForm.confirmBagCharged=false;repairForm.confirmBagUnknown=false" :disabled="!canWrite" class="w-full border p-2 rounded mt-1"><option value="main">Bahan utama</option><option value="panel">Panel kombinasi</option></select></label>
                    <label class="text-sm">Bagian diganti<input v-model="repairForm.part" list="repairPartChoices" maxlength="80" required :disabled="!canWrite" class="w-full border p-2 rounded mt-1"><datalist id="repairPartChoices"><option value="Lengan"/><option value="Badan depan"/><option value="Badan belakang"/><option value="Manset"/><option value="Panel tengah"/><option value="Kerah"/></datalist></label>
                    <label class="text-sm">Baju terdampak (pcs)<input v-model.number="repairForm.affected" type="number" min="1" :max="repairBatch.qty" step="1" required :disabled="!canWrite" class="w-full border p-2 rounded mt-1"></label>
                </div>
                <div class="text-sm bg-slate-50 rounded p-2">Bahan yang diperlukan: <strong>{{ repairFabricLabel }}</strong></div>
                <fieldset class="space-y-2">
                    <legend class="font-semibold text-sm mb-1">Sumber kain — pilih sesuai urutan pencarian</legend>
                    <button type="button" :disabled="!canWrite" :aria-pressed="repairForm.source==='bag'" @click="chooseRepairSource('bag')" :class="repairForm.source==='bag'?'border-indigo-500 bg-indigo-50':'border-slate-200 bg-white'" class="w-full text-left border rounded-lg p-3 flex gap-3 items-start"><span class="rounded-full bg-slate-200 text-slate-700 w-7 h-7 flex-shrink-0 flex items-center justify-center font-bold">1</span><span><strong>Karung sisa kain produksi</strong><small class="block text-slate-600">Sisa campuran dari produksi lama atau sekarang. Tidak perlu mencari kode gulungan.</small></span></button>
                    <button type="button" :disabled="!canWrite" :aria-pressed="repairForm.source==='warehouse'&&repairForm.warehouseKind==='opened'" @click="chooseRepairSource('warehouse','opened')" :class="repairForm.source==='warehouse'&&repairForm.warehouseKind==='opened'?'border-indigo-500 bg-indigo-50':'border-slate-200 bg-white'" class="w-full text-left border rounded-lg p-3 flex gap-3 items-start"><span class="rounded-full bg-slate-200 text-slate-700 w-7 h-7 flex-shrink-0 flex items-center justify-center font-bold">2</span><span><strong>Sisa gulungan yang sudah dipotong</strong><small class="block text-slate-600">Jika karung tidak cukup, gunakan saldo kain yang masih ada di gulungan terbuka.</small></span></button>
                    <button type="button" :disabled="!canWrite" :aria-pressed="repairForm.source==='warehouse'&&repairForm.warehouseKind==='new'" @click="chooseRepairSource('warehouse','new')" :class="repairForm.source==='warehouse'&&repairForm.warehouseKind==='new'?'border-indigo-500 bg-indigo-50':'border-slate-200 bg-white'" class="w-full text-left border rounded-lg p-3 flex gap-3 items-start"><span class="rounded-full bg-slate-200 text-slate-700 w-7 h-7 flex-shrink-0 flex items-center justify-center font-bold">3</span><span><strong>Gulungan baru</strong><small class="block text-slate-600">Pilihan terakhir jika tidak menemukan kain sisa yang cocok.</small></span></button>
                </fieldset>
                <template v-if="repairForm.source==='warehouse'">
                    <label class="block text-sm">Sumber kain yang cocok<select v-model="repairForm.fabricId" required :disabled="!canWrite" class="w-full border p-2 rounded mt-1"><option value="">Pilih kode kain</option><option v-for="f in repairSources" :key="f.id" :value="f.id">{{ f.kodeKain }} · {{ basisLabel(f.sisaYard*repairForm.cmPerYard) }} cm · {{ rollLabel(f) }}{{ f.jumlahRoll>1?' (kode gabungan roll)':'' }}</option></select></label>
                    <p v-if="!repairSources.length" class="text-xs text-amber-700">Tidak ada stok gudang yang cocok. Catat pembelian kain terlebih dahulu jika perlu.</p>
                    <p v-else class="text-xs text-slate-500">Sumber diurutkan sesuai pilihan. Status berdasarkan saldo, bukan kondisi fisik gulungan; satu kode bisa mencakup beberapa roll.</p>
                    <label class="block text-sm">Total kain tambahan (cm)<input v-model.number="repairForm.totalCm" type="number" min="0.000001" step="any" required :disabled="!canWrite" class="w-full border p-2 rounded mt-1"></label>
                    <details class="text-xs text-slate-600"><summary class="cursor-pointer">Dasar panjang: {{ repairForm.cmPerYard }} cm/yard</summary><select v-model.number="repairForm.cmPerYard" :disabled="!canWrite" class="w-full border p-2 rounded mt-1"><option :value="90">90 cm/yard</option><option :value="91.44">91,44 cm/yard</option></select></details>
                    <div v-if="repairStock" class="bg-slate-50 rounded-lg p-3 text-sm space-y-1"><p :class="repairYard>repairStock.sisaYard?'text-red-600':''">Estimasi sisa: <strong>{{ basisLabel((repairStock.sisaYard-repairYard)*repairForm.cmPerYard) }} cm</strong></p><p>Tambahan modal: <strong>{{ repairCostPreview===null?'Belum tersedia':money(repairCostPreview) }}</strong></p><p class="text-xs text-slate-500">Saldo berkurang hanya sebesar kain yang digunakan, bukan seluruh gulungan.</p></div>
                </template>
                <template v-else>
                    <label class="block text-sm">Status modal kain karung<select v-model="repairForm.bagCostStatus" @change="repairForm.confirmBagCharged=false;repairForm.confirmBagUnknown=false" required :disabled="!canWrite" class="w-full border p-2 rounded mt-1"><option value="">Pilih status</option><option value="charged">Sudah dibebankan pada produksi sebelumnya / batch ini</option><option value="unknown">Asal atau modal belum diketahui</option></select></label>
                    <label v-if="repairForm.bagCostStatus==='charged'" class="flex gap-2 items-start text-sm"><input type="checkbox" v-model="repairForm.confirmBagCharged" required :disabled="!canWrite" class="mt-1"> Saya memastikan modal sisa sudah dibebankan dan kain tidak masih tercatat sebagai saldo gudang. Tambahan biaya Rp0, tanpa pengurangan stok kedua kali.</label>
                    <label v-if="repairForm.bagCostStatus==='unknown'" class="flex gap-2 items-start text-sm text-amber-800"><input type="checkbox" v-model="repairForm.confirmBagUnknown" required :disabled="!canWrite" class="mt-1"> Asal atau modal tidak dapat dipastikan. Catat pemakaian tanpa mengarang harga atau pengurangan stok. HPP batch ditandai biaya belum terverifikasi.</label>
                    <details class="text-sm text-slate-600"><summary class="cursor-pointer">Panjang sisa yang digunakan (opsional)</summary><input v-model.number="repairForm.totalCm" type="number" min="0.000001" step="any" placeholder="CM jika bisa diukur" :disabled="!canWrite" class="w-full border p-2 rounded mt-1"></details>
                    <p class="text-xs text-slate-500">Karung tidak memiliki saldo yard terukur di sistem. Untuk sisa yang diketahui masih tercatat pada kode gudang, pilih sumber gulungan agar saldo dan modal tidak keliru.</p>
                </template>
                <label class="block text-sm">Keterangan cacat<input v-model="repairForm.reason" list="repairReasonChoices" maxlength="300" required :disabled="!canWrite" class="w-full border p-2 rounded mt-1" placeholder="Contoh: Sobek saat dijahit"><datalist id="repairReasonChoices"><option value="Sobek saat dijahit"/><option value="Kain berlubang"/><option value="Salah potong"/><option value="Noda kain"/><option value="Cacat bahan"/></datalist></label>
                <div class="flex items-center flex-wrap gap-3 border-t pt-3"><button type="submit" :disabled="!canWrite||!repairReady" class="bg-indigo-600 text-white rounded-lg px-4 py-2 font-semibold disabled:opacity-50">Simpan kain pengganti</button><button type="button" :disabled="!canWrite" @click="repairForm=null" class="text-slate-600">Batal</button><span class="text-xs text-slate-500">Jumlah baju tetap {{ b.qty }} pcs.</span></div>
            </form>
            <form v-if="qc&&qc.batchId===b.id" @submit.prevent="finish" class="border border-indigo-200 rounded-lg p-3 space-y-3">
                <h4 class="font-bold">Penerimaan hasil QC — {{ qc.qty }} pcs dialokasikan</h4>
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
            <h4 class="font-bold">Riwayat batch terbaru (maksimal 60 terbaru + batch aktif)</h4>
            <p v-if="!history.length" class="text-sm text-slate-500">Belum ada riwayat.</p>
            <article v-for="b in history" :key="b.id" class="border rounded-lg p-3 text-sm">
                <strong>{{ b.model }} — {{ b.color }} — {{ b.size }}</strong><p>{{ new Date(b.createdMs).toLocaleDateString('id-ID') }} · {{ b.status==='finished'?'Selesai':'Dibatalkan' }}</p>
                <template v-if="b.status==='finished'"><p>Lolos {{ b.good }} pcs · tidak lolos {{ b.reject }} pcs · Total modal {{ money(b.totalCost) }}</p><p v-if="b.repairs?.length">Perbaikan {{ b.repairs.length }} catatan · tambahan modal kain {{ money(b.repairCost) }}</p><p v-if="b.processCostVersion===1">Jasa {{ money(b.labor) }} · cutting {{ money(b.cuttingCost) }} · proses lainnya {{ money(b.otherProcessCost) }}</p><p class="font-bold">{{ unverifiedRepair(b)?'HPP tercatat (biaya belum terverifikasi)':'HPP aktual' }}: {{ b.hpp===null?'Tidak ada produk lolos QC':money(b.hpp)+'/pcs' }}</p></template>
                <details v-if="b.repairs?.length"><summary class="text-indigo-600 cursor-pointer">Riwayat kain pengganti</summary><p v-for="r in b.repairs" :key="r.id">{{ r.part }} · {{ r.affected }} pcs · {{ repairSourceLabel(r) }} · {{ r.costUnverified?'Modal belum terverifikasi':money(r.cost) }} — {{ r.reason }}</p></details>
                <details><summary class="text-indigo-600 cursor-pointer">Rincian potongan</summary><p v-for="a in b.allocations" :key="a.lotId">{{ a.role==='main'?'Utama':'Kombinasi' }} · {{ a.sourceCode }} · {{ a.qty }} set · {{ money(a.cost) }}</p></details>
            </article>
        </div>
    </div>
</section>
</template>
