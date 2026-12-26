const {planAmparReconciliation}=require('./ampar-reconciliation.cjs');
const {createHash}=require('node:crypto');
function fail(status,message){const e=new Error(message);e.status=status;throw e}

function norm(value){return String(value??'').trim().replace(/\s+/g,' ').toLocaleLowerCase('id-ID')}

function label(value,max=100){const s=String(value??'').trim().replace(/\s+/g,' ');if(!s||s.length>max)fail(400,'Nama, bahan, warna dan kode pola wajib diisi dengan benar.');return s}

function id(value){if(typeof value!=='string'||! /^[a-zA-Z0-9_-]{1,150}$/.test(value))fail(400,'ID tidak valid. Muat ulang halaman.');return value}

function number(value,min=0,max=1000000000000,integer=false){if(value===''||value==null||typeof value==='boolean')fail(400,'Isi angka dengan benar.');const n=Number(value);if(!Number.isFinite(n)||n<min||n>max||(integer&&!Number.isSafeInteger(n)))fail(400,'Jumlah atau biaya tidak valid.');return n}

function yard(value){return Math.round(number(value,0,1000000)*1000000)/1000000}

function recipe(input){return {pattern:label(input.pattern,80),mainFabric:label(input.mainFabric),panelName:label(input.panelName,80),panelFabric:label(input.panelFabric),panelColor:label(input.panelColor,80),panelYard:number(input.panelYard,0.000001,1000)}}

function isCombination(model){return norm(model?.namaModel)!=='syira'&&!!model?.combinationRecipe;}
function workDay(value,now=new Date()){const d=value==null?new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Jakarta',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(now).filter(p=>['year','month','day'].includes(p.type)):null;const v=value==null?['year','month','day'].map(k=>d.find(p=>p.type===k).value).join('-'):String(value);if(!/^\d{4}-\d{2}-\d{2}$/.test(v)||!Number.isFinite(Date.parse(v+'T00:00:00Z'))||new Date(v+'T00:00:00Z').toISOString().slice(0,10)!==v)fail(400,'Tanggal kerja tidak valid.');return v;}
function workMeta(input,now,kind){const name=input.worker==null?'':label(input.worker,120),location=input.location==null?'':label(input.location,120);return {worker:name,location,workDate:workDay(input.workDate,now),workerRole:kind};}
function registeredWorker(rows,workerId,allowed){
    const w=rows.find(x=>x.id===id(workerId));
    if(!w||w.active===false||!allowed.includes(w.role))fail(409,'Pekerja tidak aktif atau jenis pekerjaan tidak sesuai. Muat ulang daftar pekerja.');
    return {workerId:w.id,worker:label(w.name,120),workerRole:w.role};
}
function componentKey(model,role){if(!isCombination(model)){if(role!=='main')fail(400,'Model bahan tunggal tidak memiliki panel.');return JSON.stringify(['single-main',model.id,norm(model.namaModel),norm(model.ukuran),norm(model.warna)]);}const r=recipe(model.combinationRecipe||{});return JSON.stringify(role==='main'?['main',model.id,norm(model.namaModel),norm(model.ukuran),norm(model.warna),norm(r.pattern),norm(r.mainFabric)]:['panel',norm(model.namaModel),norm(model.ukuran),norm(r.pattern),norm(r.panelName),norm(r.panelFabric),norm(r.panelColor)])}

function allocateLots(lots,qty){
    let left=number(qty,1,1000000,true);const allocations=[];
    const sorted=[...lots].sort((a,b)=>Number(a.createdMs)-Number(b.createdMs)||String(a.id).localeCompare(String(b.id)));
    for(const lot of sorted){
        const remaining=number(lot.remaining,0,1000000,true),cost=number(lot.costRemaining,0,1000000000000,true);
        if(!remaining||!left)continue;
        const used=Math.min(left,remaining);
        const amount=used===remaining?cost:Math.floor(cost/remaining*used);
        allocations.push({lotId:lot.id,qty:used,cost:amount,remaining:remaining-used,costRemaining:cost-amount,sourceCode:lot.sourceCode||''});
        left-=used;
    }
    if(left)fail(409,'Stok potongan kurang '+left+' set. Catat pemotongan tambahan atau kurangi jumlah batch.');
    return allocations;
}

function calcCutCost(stock,usedYard){const rate=number(stock.hargaBeliPerYard,0.000001,1000000000);const purchased=number(stock.jumlahBeliYard,0.000001,1000000);const admin=number(stock.biayaAdminBatch??0,0,1000000000000);const amount=Math.round(usedYard*(rate+admin/purchased));return number(amount,0,1000000000000,true)}

function configuredProcessCosts(model,qty){
    if(model.hargaCutting==null||model.biayaProsesLainnya==null)fail(409,'Atur biaya cutting dan proses lainnya untuk '+model.namaModel+' '+model.ukuran+' (isi 0 jika tidak ada biaya).');
    const cuttingRate=number(model.hargaCutting,0,1000000000,true),otherProcessRate=number(model.biayaProsesLainnya,0,1000000000,true);
    const cuttingCost=number(cuttingRate*qty,0,1000000000000,true),otherProcessCost=number(otherProcessRate*qty,0,1000000000000,true);
    number(cuttingCost+otherProcessCost,0,1000000000000,true);
    return {processCostVersion:1,cuttingRate,otherProcessRate,cuttingCost,otherProcessCost};
}
function qcCost(material,labor,accessories,good){const total=number(material+labor+accessories,0,1000000000000,true);return {totalCost:total,hpp:good?Math.round(total/good*100)/100:null}}

const present = snap => ({...snap.data(), id:snap.id});
const owned = (snap,uid,message) => {
    if(!snap.exists || snap.data().userId!==uid) fail(404,message);
    return present(snap);
};
function getModel(rows,modelId) {
    const m=rows.find(x=>x.id===id(modelId));
    if(!m)fail(409,'Varian model tidak ditemukan. Muat ulang.');
    return m;
}
function validateProduct(product,model) {
    if(product.model_id!==model.id || !product.sku || norm(product.color)!==norm(model.warna) || norm(product.variant)!==norm(model.ukuran))fail(409,'Varian inventaris tidak cocok dengan model. Periksa data master terlebih dahulu.');
}
function subscribed(row,now) {
    const key=row.subscriptionStatus==='trial'?'trialEndDate':row.subscriptionStatus==='active'?'subscriptionEndDate':null;
    const value=key&&row[key];
    return !!value && (value.toMillis?value.toMillis():value.seconds?value.seconds*1000:new Date(value).getTime())>now;
}
function amparUsage(lengthCm,layers,extraCm=0,cmPerYard=90){
    const vals=[lengthCm,layers,extraCm,cmPerYard];
    if(vals.some(v=>v==null||v===''||typeof v==='boolean'||!Number.isFinite(Number(v))))return null;
    const [len,count,extra,basis]=vals.map(Number);
    if(len<=0||len>91440||!Number.isSafeInteger(count)||count<1||count>1000000||extra<0||extra>91440000||basis!==90)return null;
    const cm=len*count+extra,yard=Math.round(cm/basis*1000000)/1000000;
    if(yard<=0||yard>1000000)return null;
    return {cm,yard,lengthCm:len,layers:count,extraCm:extra,cmPerYard:basis};
}
function cutOutput(lengthCm,qty,availableYard,measuredYard){
    if([lengthCm,availableYard].some(v=>v==null||v===''||typeof v==='boolean'||!Number.isFinite(Number(v))))return null;
    const len=Number(lengthCm),available=Number(availableYard);
    if(len<=0||len>90000||available<0||available>1000000)return null;
    const estimatedQty=Math.floor(available*90/len+1e-10);
    if(qty==null||qty===''||typeof qty==='boolean'||!Number.isSafeInteger(Number(qty))||Number(qty)<1||Number(qty)>1000000)return {estimatedQty,yard:null};
    const actualQty=Number(qty),measured=measuredYard!=null&&measuredYard!=='';
    if(measured&&(typeof measuredYard==='boolean'||!Number.isFinite(Number(measuredYard))||Number(measuredYard)<=0))return {estimatedQty,yard:null};
    const yard=Math.round((measured?Number(measuredYard):len*actualQty/90)*1000000)/1000000;
    if(yard<=0||yard>1000000)return {estimatedQty,yard:null};
    return {lengthCm:len,availableYard:available,estimatedQty,actualQty,delta:actualQty-estimatedQty,yard,cm:yard*90,cmPerYard:90,measured};
}

function cutInput(row,availableYard){
    if(row.method==='output'){
        const output=cutOutput(row.lengthCm,row.qty,availableYard,row.measuredYard);
        if(!output?.yard)fail(400,'Isi panjang ampar dan hasil potong aktual dengan benar.');
        return {used:output.yard,measurement:{method:'output',...output}};
    }
    if(row.method==='ampar'){
        const usage=amparUsage(row.lengthCm,row.layers,row.extraCm,row.cmPerYard);
        if(!usage)fail(400,'Isi panjang ampar, jumlah ampar dan tambahan cm dengan benar.');
        return {used:usage.yard,measurement:{method:'ampar',...usage}};
    }
    if(row.method&&row.method!=='yard')fail(400,'Metode pemotongan tidak valid.');
    return {used:yard(row.yard),measurement:{method:'yard'}};
}
function planMassCuts(rows,models,stocks) {
    if(!Array.isArray(rows)||!rows.length||rows.length>60)fail(400,'Masukkan 1–60 baris pemotongan per sesi.');
    const remaining=new Map(), seen=new Set(), planned=[],basisByStock=new Map();
    for(let i=0;i<rows.length;i++){
        const row=rows[i]||{},m=getModel(models,row.modelId),combo=isCombination(m);
        if(!combo&&row.role!=='main')fail(400,'Model bahan tunggal tidak memiliki panel.');
        if(!['main','panel'].includes(row.role))fail(400,'Baris '+(i+1)+': jenis potongan tidak valid.');
        const stock=stocks.get(id(row.fabricId));
        if(!stock)fail(404,'Baris '+(i+1)+': sumber kain tidak ditemukan.');
        const r=combo?recipe(m.combinationRecipe):{pattern:'SINGLE',mainFabric:label(stock.namaKain),panelName:'',panelFabric:'',panelColor:'',single:true};
        const role=row.role,expectedFabric=role==='main'?r.mainFabric:r.panelFabric,expectedColor=role==='main'?m.warna:r.panelColor;
        if(norm(stock.namaKain)!==norm(expectedFabric)||norm(stock.warna)!==norm(expectedColor))fail(409,'Baris '+(i+1)+': bahan atau warna tidak cocok.');
        if((stock.statusPemakaian==='selesai'&&stock.financialCompletionVersion!==2))fail(409,'Baris '+(i+1)+': kain sudah selesai.');
        const key=componentKey(m,role),pair=JSON.stringify([stock.id,key,row.workerId||'']);
        if(seen.has(pair))fail(400,'Baris '+(i+1)+': sumber dan komponen sama sudah ada. Gabungkan jumlah yard dan set pada satu baris.');
        seen.add(pair);
        const before=remaining.has(stock.id)?remaining.get(stock.id):yard(stock.sisaYard);
        const {used,measurement}=cutInput(row,before),qty=number(row.qty,1,1000000,true);
        if(measurement.method==='ampar'){
            if(basisByStock.has(stock.id)&&basisByStock.get(stock.id)!==measurement.cmPerYard)fail(400,'Gunakan dasar panjang yard yang sama untuk satu sumber kain dalam sesi ini.');
            basisByStock.set(stock.id,measurement.cmPerYard);
        }
        if(used<=0||used>before)fail(409,'Baris '+(i+1)+': total yard pada sumber '+(stock.kodeKain||stock.id)+' melebihi saldo tersedia '+before+' yard.');
        remaining.set(stock.id,Math.round((before-used)*1000000)/1000000);
        planned.push({m,r,role,key,stock,expectedFabric,expectedColor,used,qty,measurement,workerId:row.workerId||'',cost:calcCutCost(stock,used)});
    }
    return {planned,remaining};
}

function planCutCorrection(lot,stock,input){
    if(lot.voided||lot.remaining!==lot.qty||lot.costRemaining!==lot.cost)fail(409,'Potongan sudah digunakan atau dialokasikan. Batalkan batch yang belum dijahit terlebih dahulu; batch selesai tidak boleh diubah melalui koreksi ini.');
    if(number(input.expectedVersion,0,1000000000,true)!==Number(lot.correctionVersion||0)||number(input.expectedQty,1,1000000,true)!==lot.qty||yard(input.expectedYard)!==yard(lot.yard))fail(409,'Catatan potongan sudah berubah. Muat ulang dan buka kembali koreksi.');
    if(!['edit','void'].includes(input.mode))fail(400,'Pilih jenis koreksi.');
    const beforeYard=yard(lot.yard),beforeCost=number(lot.cost,0,1000000000000,true);
    if(beforeYard<=0)fail(409,'Yard asal tidak valid.');
    const reason=label(input.reason,300);
    const voided=input.mode==='void';
    if(voided&&input.confirmUncut!==true)fail(400,'Pembatalan hanya untuk pencatatan fiktif atau salah input yang kainnya belum dipotong.');
    const nextQty=voided?0:number(input.qty,1,1000000,true);
    const nextYard=voided?0:yard(input.yard);
    if(!voided&&nextYard<=0)fail(400,'Yard aktual harus lebih dari nol.');
    const deltaYard=Math.round((nextYard-beforeYard)*1000000)/1000000;
    if(!deltaYard&&nextQty===lot.qty)fail(400,'Tidak ada perubahan untuk disimpan.');
    let nextStock=null;
    if(deltaYard!==0){
        if(!stock||(stock.statusPemakaian==='selesai'&&stock.financialCompletionVersion!==2))fail(409,'Sumber kain tidak tersedia atau sudah ditutup. Koreksi yard tidak dapat dilakukan; periksa Gudang Kain.');
        nextStock=Math.round((yard(stock.sisaYard)-deltaYard)*1000000)/1000000;
        if(nextStock<0||nextStock>yard(stock.jumlahBeliYard))fail(409,'Koreksi menyebabkan saldo yard di luar jumlah yang tersedia.');
    }
    // Retain the recorded unit cost for the original lot, not today's purchase price.
    const nextCost=deltaYard===0?beforeCost:number(Math.round(beforeCost/beforeYard*nextYard),0,1000000000000,true);
    return {reason,voided,nextQty,nextYard,nextCost,nextStock,deltaYard,deltaCost:nextCost-beforeCost};
}

function bagRepairDetails(input){
    if(!['charged','unknown'].includes(input.bagCostStatus))fail(400,'Pilih status modal kain sisa karung.');
    if(input.bagCostStatus==='charged'&&input.confirmBagCharged!==true)fail(400,'Pastikan modal kain sisa sudah dibebankan dan tidak masih tercatat sebagai saldo gudang.');
    if(input.bagCostStatus==='unknown'&&input.confirmBagUnknown!==true)fail(400,'Konfirmasi bahwa asal dan modal sisa karung belum terverifikasi.');
    const totalCm=input.totalCm===''||input.totalCm==null?null:number(input.totalCm,0.000001,91440000);
    return {sourceCode:'Karung sisa produksi',bagCostStatus:input.bagCostStatus,costUnverified:input.bagCostStatus==='unknown',totalCm,cost:0,yard:0};
}

function legacyClosed(stock){return stock.statusPemakaian==='selesai'&&stock.financialCompletionVersion!==2;}
function legacyBalanceHint(stock,movements){
    const initial=Number(stock.jumlahBeliYard),stored=Number(stock.sisaYard);
    const completion=movements.filter(m=>m.fabricId===stock.id&&m.movementType==='completion');
    if(!(initial>0)||!Number.isFinite(stored)||stored<0||stored>initial)return null;
    if(completion.length===1&&stored===0){const n=Number(completion[0].yardPotong);if(Number.isFinite(n)&&n>0&&n<=initial)return yard(n);}
    return null;
}
function rollBalanceKind(stock){
    const initial=Number(stock.jumlahBeliYard),remaining=Number(stock.sisaYard);
    if(!(initial>0)||!Number.isFinite(remaining)||remaining<0||remaining>initial+0.000001)return 'unknown';
    return remaining<initial-0.000001?'used':'full';
}

function requireDeleteConfirmation(input){
    if(input.confirmFirst!==true||input.confirmFinal!==true)fail(400,'Penghapusan membutuhkan dua konfirmasi.');
}
function planMissingSourceDeletion(lot,input){
    requireDeleteConfirmation(input);
    if(input.confirmMissingSource!==true||input.confirmUncut!==true)fail(400,'Konfirmasi catatan salah input dan pahami bahwa kain serta modal tidak dapat dikembalikan ke gudang.');
    // Reuse the existing correction guard, including version and allocation checks.
    // A virtual balance is used only for validation of the lot; it is never written.
    const originalYard=yard(lot.yard);
    const p=planCutCorrection(lot,{sisaYard:0,jumlahBeliYard:originalYard},{...input,mode:'void'});
    return {reason:p.reason,unreconciledYard:originalYard,unreconciledCost:lot.cost,qty:p.nextQty};
}
function planBatchDeletion(batch,input){
    requireDeleteConfirmation(input);
    if(batch.archived===true)fail(409,'Batch sudah dihapus dari daftar. Muat ulang.');
    if(input.expectedStatus!==batch.status)fail(409,'Status batch berubah. Muat ulang sebelum menghapus.');
    if(!['reserved','finished','cancelled'].includes(batch.status))fail(409,'Status batch tidak mendukung penghapusan.');
    if(batch.status==='reserved'){
        if(input.confirmUnsewn!==true)fail(400,'Pastikan batch belum dijahit dan seluruh potongan masih utuh.');
        if(batch.repairs?.length)fail(409,'Batch dengan catatan perbaikan tidak dapat dihapus otomatis. Selesaikan melalui QC.');
        return 'cancel-and-archive';
    }
    return 'archive-only';
}
function planFabricReset(stocks,cutLots,batchRows,legacyRows){
    if(!stocks.length)fail(409,'Tidak ada data pembelian kain.');
    if(batchRows.some(b=>b.status!=='cancelled'))fail(409,'Masih ada batch jahit atau QC. Batalkan batch yang belum dijahit terlebih dahulu; hasil QC tidak boleh direset otomatis.');
    if(legacyRows.length)fail(409,'Ada batch produksi dari sistem lama. Periksa riwayat produksi terlebih dahulu agar barang jadi dan HPP tidak terhitung ganda.');
    if(cutLots.some(l=>!l.voided&&(l.remaining!==l.qty||l.costRemaining!==l.cost)))fail(409,'Ada stok potongan yang sudah digunakan. Reset dibatalkan.');
    const stockPlans=stocks.map(x=>{
        const original=yard(x.jumlahBeliYard),current=yard(x.sisaYard),rate=number(x.hargaBeliPerYard,0,1000000000);
        if(original<=0||current>original)fail(409,'Jumlah pembelian atau saldo tidak valid pada '+(x.kodeKain||x.id)+'.');
        return {id:x.id,code:x.kodeKain||x.id,original,current,rate,financeComplete:x.statusPemakaian==='selesai',needsReset:current!==original||legacyClosed(x)};
    });
    const activeLots=cutLots.filter(l=>!l.voided);
    if(stockPlans.length+activeLots.length>220)fail(409,'Data melebihi batas reset aman. Hubungi pengelola aplikasi untuk rekonsiliasi bertahap.');
    return {stocks:stockPlans,lots:activeLots,totalYard:Math.round(stockPlans.reduce((n,x)=>n+x.original,0)*1000000)/1000000,totalValue:stockPlans.reduce((n,x)=>n+x.original*x.rate,0),currentYard:stockPlans.reduce((n,x)=>n+x.current,0),lotCount:activeLots.length,lotQty:activeLots.reduce((n,x)=>n+Number(x.qty),0)};
}
function fabricResetQueries(db,userId,lots,batches){
    return [db.collection('fabric_stock').where('userId','==',userId).limit(221),lots,batches,db.collection('production_batches').where('userId','==',userId).limit(1)];
}
async function combinationOperation({db,userId,input,now=new Date()}) {
    const root=db.collection('combination_production').doc(userId);
    // Switch only the production collections. Never replay a stock movement.
    const state=(await root.get()).data()||{};
    const live=state.productionLive===true;
    const archive=live&&input.action==='report'&&input.archive===true;
    const suffix=live&&!archive?'_live':'';
    const lots=root.collection('lots'+suffix),batches=root.collection('batches'+suffix),ops=root.collection('operations'),workers=root.collection('workers');
    const settingsRef=db.collection('settings').doc(userId);
    const action=input.action;
    async function amparPlan(tx,cutoff){
        const rows=input.rows;if(!Array.isArray(rows)||!rows.length||rows.length>100)fail(400,'Pilih 1–100 varian.');
        const queries=[settingsRef,lots.limit(2001),batches.limit(2001),db.collection('fabric_stock').where('userId','==',userId).limit(1001)];
        const [settings,ls,bs,ss]=await Promise.all(queries.map(q=>tx.get(q)));
        if(ls.size>=2001||bs.size>=2001||ss.size>=1001)fail(409,'Riwayat terlalu besar untuk koreksi otomatis.');
        const models=settings.data()?.modelProduk||[];
        const p=planAmparReconciliation({models,lots:ls.docs.map(d=>owned(d,userId,'Lot tidak valid.')),batches:bs.docs.map(d=>owned(d,userId,'Batch tidak valid.')),stocks:ss.docs.map(present),rows,cutoff,componentKey,calcCutCost,fail});
        const stamp=createHash('sha256').update(JSON.stringify({models, lots:p.lotPlans,batches:p.batchPlans,stocks:p.stockPlans,summary:p.summary})).digest('hex');
        return {...p,stamp};
    }
    if(action==='previewAmparReconciliation'){
        return db.runTransaction(async tx=>{
            const profile=await tx.get(db.collection('users').doc(userId));
            if(!profile.exists||!subscribed(profile.data(),now.getTime()))fail(403,'Langganan aktif diperlukan.');
            const cutoff=now.getTime(),p=await amparPlan(tx,cutoff);
            return {...p.summary,stamp:p.stamp,cutoff};
        });
    }
    if(action==='fabricResetPreview'){
        const snaps=await Promise.all(fabricResetQueries(db,userId,lots,batches).map(q=>q.get()));
        if(snaps[1].docs.some(s=>s.data().wagePaid))fail(409,'Terdapat jasa potong yang sudah dibayar.');
            const p=planFabricReset(...snaps.map(s=>s.docs.map(present)));
        return {stockCount:p.stocks.length,totalYard:p.totalYard,totalValue:p.totalValue,currentYard:p.currentYard,lotCount:p.lotCount,lotQty:p.lotQty,needsReset:p.stocks.filter(x=>x.needsReset).length,version:Number((await root.get()).data()?.version||0)};
    }
    if(action==='workers'){
        return {workers:(await workers.get()).docs.map(present).filter(w=>w.userId===userId).sort((a,b)=>a.name.localeCompare(b.name,'id'))};
    }
    if(action==='list') {
        const [settings,fabric,active,reserved,recent,workerSnap]=await Promise.all([
            settingsRef.get(),
            db.collection('fabric_stock').where('userId','==',userId).get(),
            lots.where('active','==',true).get(),
            batches.where('status','==','reserved').get(),
            batches.orderBy('createdMs','desc').limit(60).get(),workers.get()
        ]);
        const batchRows=[...new Map([...reserved.docs,...recent.docs].map(s=>[s.id,present(s)])).values()].sort((a,b)=>b.createdMs-a.createdMs);
        const sourceIds=new Set(fabric.docs.map(s=>s.id));
        const allFabric=fabric.docs.map(present);
        const closedSources=new Set(allFabric.filter(legacyClosed).map(s=>s.id));
        const completionMoves=closedSources.size?(await db.collection('fabric_movements').where('userId','==',userId).where('movementType','==','completion').get()).docs.map(present):[];
        const fabricOverview=allFabric.map(x=>({id:x.id,kodeKain:x.kodeKain||x.id,namaKain:x.namaKain||'',warna:x.warna||'',jumlahRoll:x.jumlahRoll||1,jumlahBeliYard:x.jumlahBeliYard??null,sisaYard:x.sisaYard??null,financeComplete:x.statusPemakaian==='selesai',financeLinked:!!x.financeRecordId,legacyClosed:legacyClosed(x),suggestedYard:legacyClosed(x)?legacyBalanceHint(x,completionMoves):null}));
        return {live,fabricOverview,workers:workerSnap.docs.map(present).filter(w=>w.userId===userId),models:settings.data()?.modelProduk||[],fabric:fabric.docs.map(present).filter(x=>Number(x.sisaYard)>0&&(x.statusPemakaian!=='selesai'||x.financialCompletionVersion===2)).map(x=>({id:x.id,financeComplete:x.statusPemakaian==='selesai',kodeKain:x.kodeKain||x.id,namaKain:x.namaKain||'',warna:x.warna||'',sisaYard:x.sisaYard,hargaBeliPerYard:x.hargaBeliPerYard||0,jumlahRoll:x.jumlahRoll||1,jumlahBeliYard:x.jumlahBeliYard??null,balanceKind:rollBalanceKind(x),effectiveRate:Number(x.hargaBeliPerYard)>0&&Number(x.jumlahBeliYard)>0?Number(x.hargaBeliPerYard)+Number(x.biayaAdminBatch||0)/Number(x.jumlahBeliYard):null})),lots:active.docs.map(present).map(l=>({...l,sourceMissing:!sourceIds.has(l.sourceId),sourceClosed:closedSources.has(l.sourceId)})).sort((a,b)=>a.createdMs-b.createdMs),batches:batchRows};
    }
    if(action==='report'){
        const from=workDay(input.from,now),to=workDay(input.to,now);
        if(from>to||Date.parse(to)-Date.parse(from)>366*86400000)fail(400,'Pilih rentang laporan maksimal 367 hari.');
        const start=Date.parse(from+'T00:00:00+07:00'),end=Date.parse(to+'T00:00:00+07:00')+86400000;
        const cap=2001, queries=[lots.where('workDate','>=',from).where('workDate','<=',to),lots.where('createdMs','>=',start).where('createdMs','<',end),batches.where('workDate','>=',from).where('workDate','<=',to),batches.where('createdMs','>=',start).where('createdMs','<',end),batches.where('finishedDate','>=',from).where('finishedDate','<=',to),batches.where('closedMs','>=',start).where('closedMs','<',end)];
        const snaps=await Promise.all([...queries,batches.where('status','==','reserved')].map(q=>q.limit(cap).get()));
        const merge=list=>[...new Map(list.flatMap(s=>s.docs.map(d=>[d.id,present(d)]))).values()];
        const inPeriod=d=>d>=from&&d<=to;
        const fallback=ms=>ms?workDay(null,new Date(ms)):'';
        const cuts=merge(snaps.slice(0,2)).filter(l=>!l.voided&&inPeriod(l.workDate||fallback(l.createdMs))).map(l=>({id:l.id,paid:l.wagePaid||null,remaining:l.remaining,date:l.workDate||fallback(l.createdMs),workerId:l.workerId||'',worker:l.worker||'',location:l.location||'',model:l.model,color:l.color,size:l.size,role:l.role,component:l.component,qty:l.qty,cutRate:l.cutRate??null,sourceCode:l.sourceCode}));
        const sewing=merge(snaps.slice(2)).filter(b=>b.status!=='cancelled').map(b=>({id:b.id,paid:b.wagePaid||null,workDate:b.workDate||fallback(b.createdMs),finishedDate:b.status==='finished'?(b.finishedDate||fallback(b.closedMs)):'',workerId:b.workerId||'',worker:b.worker||'',location:b.location||'',serviceType:b.serviceType,model:b.model,color:b.color,size:b.size,qty:b.qty,good:b.good??null,reject:b.reject??null,status:b.status,labor:b.labor??null,suggestedLaborRate:b.suggestedLaborRate??null,archived:!!b.archived})).filter(b=>b.status==='reserved'||inPeriod(b.workDate)||inPeriod(b.finishedDate));
        return {cuts,sewing,version:Number(state.version||0),live,archive,truncated:snaps.some(s=>s.size>=cap)};
    }
    if(action==='products'){
        const m=getModel((await settingsRef.get()).data()?.modelProduk||[],input.modelId);
        const result=await db.collection('products').where('userId','==',userId).where('model_id','==',m.id).get();
        return {products:result.docs.map(present).filter(p=>{try{validateProduct(p,m);return true}catch{return false}}).map(p=>({id:p.id,sku:p.sku,nama:p.product_name,stock:p.physical_stock||0,hpp:p.hpp||0}))};
    }
    if(!['startProduction','recordWages','renameModel','saveWorker','setWorkerActive','recipe','cut','cutMany','manualCut','physicalCount','reserve','reserveMany','finish','finishMany','cancel','reverseCut','correctCut','repair','deleteCut','deleteCuts','reconcileFabric','reconcileAmparOnce','resetFabricToPurchase','deleteBatch','restoreBatchHistory'].includes(action))fail(400,'Tindakan tidak valid.');
    const opId=id(input.operationId);
    const opRef=ops.doc(opId);
    // One per-account transaction guard serializes allocation, including new lots
    // and competing batches. Operation IDs allow safe retry after network loss.
    const fingerprint=JSON.stringify(input);
    return db.runTransaction(async tx=>{
        const [previous,lock,profile]=await Promise.all([tx.get(opRef),tx.get(root),tx.get(db.collection('users').doc(userId))]);
        if(previous.exists){
            if(previous.data().fingerprint!==fingerprint)fail(409,'Permintaan lama berbeda. Muat ulang status terlebih dahulu.');
            return previous.data().result;
        }
        if(!profile.exists||!subscribed(profile.data(),now.getTime()))fail(403,'Langganan aktif diperlukan untuk menyimpan produksi.');
        const active=lock.data()?.productionLive===true;
        if(live!==active)fail(409,'Periode produksi berubah. Muat ulang halaman.');
        if(active&&['cut','cutMany','manualCut','reserve','reserveMany','recordWages'].includes(action)&&input.live!==true)fail(409,'Data uji sudah diarsipkan. Muat ulang sebelum melanjutkan.');
        let result;
        if(action==='startProduction'){
            if(active||input.confirmArchive!==true||input.version!==Number(lock.data()?.version||0))fail(409,'Data produksi berubah. Muat ulang laporan.');
            tx.set(root,{productionLive:true,productionStartedMs:now.getTime()},{merge:true});
            result={changed:'workspace',live:true};
        }else if(action==='recordWages'){
            const ids=input.ids;
            if(!Array.isArray(ids)||!ids.length||ids.length>150||new Set(ids).size!==ids.length||!['cut','sew'].includes(input.kind))fail(400,'Pilih maksimal 150 pekerjaan berbeda.');
            const isCut=input.kind==='cut',paidDate=workDay(input.date,now);
            if(paidDate>workDay(null,now))fail(400,'Tanggal pembayaran tidak boleh melebihi hari ini.');
            const snaps=await Promise.all(ids.map(k=>tx.get((isCut?lots:batches).doc(id(k)))));
            let total=0;
            const parts=snaps.map(s=>{
                const row=owned(s,userId,'Pekerjaan tidak ditemukan.');
                const day=(isCut?row.workDate:row.finishedDate)||workDay(null,new Date((isCut?row.createdMs:row.closedMs)||now.getTime()));
                if(row.wagePaid||row.voided||day>paidDate||(isCut?row.role!=='main'||row.cutRate==null:row.status!=='finished'||row.labor==null))fail(409,'Pekerjaan sudah dibayar atau belum memenuhi syarat. Perbarui laporan.');
                if(!row.worker||row.worker!==input.worker||(row.workerId||'')!==(input.workerId||''))fail(409,'Nama pekerja berubah. Perbarui laporan.');
                const amount=number(isCut?row.qty*row.cutRate:row.labor,1,1000000000000,true);
                total+=amount;
                return {ref:s.ref,amount};
            });
            if(total!==input.total)fail(409,'Total jasa berubah. Muat ulang laporan sebelum mencatat pembayaran.');
            for(const part of parts)tx.update(part.ref,{wagePaid:{date:paidDate,amount:part.amount,operationId:opId}});
            result={changed:'wages',total,date:paidDate};
        }else if(action==='renameModel'){
            const from=norm(input.from),kind=input.kind||'model';
            if(!['color','model','sync'].includes(kind))fail(400,'Pilihan tidak valid.');
            const oldColor=norm(input.oldColor),to=kind==='sync'?'':label(input.to,100);
            const snap=await tx.get(settingsRef);
            const rows=snap.data()?.modelProduk;
            if(!from||!Array.isArray(rows)||!Array.isArray(input.ids)||!input.ids.length)fail(400,'Pilih model yang terdaftar.');
            const ids=new Set(input.ids);
            const active=m=>m?.id&&!m.deleted&&!m.archived&&!m.isDeleted&&!m.deletedAt&&!['deleted','dihapus','arsip','archived'].includes(norm(m.status||m.statusData||m.statusProses));
            const group=rows.filter(m=>active(m)&&norm(m.namaModel)===from&&(kind!=='color'||norm(m.warna)===oldColor));
            if(group.length!==ids.size||group.some(m=>!ids.has(m.id))||rows.filter(m=>ids.has(m?.id)).length!==ids.size)fail(409,'Daftar varian berubah. Muat ulang.');
            if(kind==='color'&&oldColor!==norm(to)&&rows.some(m=>active(m)&&norm(m.namaModel)===from&&norm(m.warna)===norm(to)))fail(409,'Warna sudah digunakan pada model ini.');
            if(kind==='model'&&from!==norm(to)&&rows.some(m=>norm(m?.namaModel)===norm(to)))fail(409,'Nama model sudah digunakan.');
            const next=rows.map(m=>{
                if(!ids.has(m?.id))return m;
                if(kind==='sync')return m;
                if(kind==='color')return {...m,warna:to};
                const renamed={...m,namaModel:to};
                if(isCombination(m)&&norm(to)==='syira')fail(409,'Nama SYIRA khusus untuk model bahan tunggal.');
                if(from==='syira'&&from!==norm(to))delete renamed.combinationRecipe;
                if(from!==norm(to))renamed.previousModelNames=[...new Set([...(Array.isArray(m.previousModelNames)?m.previousModelNames:[]),from])];
                return renamed;
            });
            const byId=new Map(next.filter(m=>ids.has(m?.id)).map(m=>[m.id,m]));
            const [products,all,reserved]=await Promise.all([
                tx.get(db.collection('products').where('userId','==',userId)),
                tx.get(lots),tx.get(batches.where('status','==','reserved'))
            ]);
            const updates=[];
            let linked=0;
            for(const doc of products.docs){
                const p=doc.data(),m=byId.get(p.model_id);
                if(!m||p.userId!==userId)continue;
                if(norm(p.variant)!==norm(m.ukuran))fail(409,'Periksa ukuran SKU '+p.sku+' di Inventaris sebelum sinkronisasi.');
                linked++;
                if(p.product_name!==m.namaModel||p.color!==m.warna)updates.push([doc.ref,{product_name:m.namaModel,color:m.warna}]);
            }
            for(const doc of all.docs){
                const l=doc.data(),m=byId.get(l.modelId);
                if(!m||l.userId!==userId||l.voided)continue;
                const parts=JSON.parse(l.key);
                const panel=parts[0]==='panel';
                if(!panel&&parts[1]!==m.id)fail(409,'Periksa identitas lot potongan.');
                parts[panel?1:2]=norm(m.namaModel);
                if(!panel)parts[4]=norm(m.warna);
                const key=JSON.stringify(parts);
                if(key!==l.key||l.model!==m.namaModel||(!panel&&l.color!==m.warna))
                    updates.push([doc.ref,{key,model:m.namaModel,...(panel?{}:{color:m.warna})}]);
            }
            for(const doc of reserved.docs){
                const batch=doc.data(),m=byId.get(batch.modelId);
                if(m&&batch.userId===userId&&(batch.model!==m.namaModel||batch.color!==m.warna))
                    updates.push([doc.ref,{model:m.namaModel,color:m.warna}]);
            }
            if(updates.length>490)fail(409,'Terlalu banyak catatan terkait untuk satu transaksi. Tidak ada perubahan.');
            for(const [ref,patch] of updates)tx.update(ref,patch);
            if(kind!=='sync')tx.update(settingsRef,{modelProduk:next});
            result={changed:'settings',count:ids.size,linked};
        }else if(action==='saveWorker'||action==='setWorkerActive'){
            const snap=await tx.get(workers);
            const existing=snap.docs.map(present).filter(w=>w.userId===userId);
            if(action==='saveWorker'){
                const name=label(input.name,120),role=input.role;
                if(!['tukang potong','penjahit','pemaklun'].includes(role))fail(400,'Jenis pekerjaan tidak valid.');
                if(existing.some(w=>norm(w.name)===norm(name)&&w.role===role))fail(409,'Nama pekerja sudah terdaftar. Aktifkan kembali jika diarsipkan.');
                const ref=workers.doc();tx.set(ref,{userId,name,role,active:true,createdMs:now.getTime()});result={changed:'workers',workerId:ref.id};
            }else{
                const w=existing.find(w=>w.id===id(input.workerId));if(!w)fail(404,'Pekerja tidak ditemukan.');
                if(typeof input.active!=='boolean')fail(400,'Status tidak valid.');
                tx.update(workers.doc(w.id),{active:input.active});result={changed:'workers',workerId:w.id};
            }
        }else if(action==='recipe'){
            const snapshot=await tx.get(settingsRef);
            if(!snapshot.exists)fail(409,'Pengaturan model belum tersedia.');
            const rows=snapshot.data().modelProduk||[],m=getModel(rows,input.modelId),raw=input.recipe||{};
            if(norm(m.namaModel)==='syira')fail(400,'SYIRA adalah model bahan tunggal.');
            const hasCm=raw.panelCm!==undefined||input.mainCm!==undefined;
            let mainCm=null,panelCm=null;
            if(hasCm){
                mainCm=number(input.mainCm,0.000001,91440);
                panelCm=number(raw.panelCm,0.000001,91440);
            }
            const r=recipe(hasCm?{...raw,panelYard:panelCm/90}:raw);
            if(hasCm)r.panelCm=panelCm;
            // Same model + size uses the same panel spec; IDs, cost fields and SKU stay untouched.
            const next=rows.map(x=>norm(x.namaModel)===norm(m.namaModel)&&norm(x.ukuran)===norm(m.ukuran)?{...x,combinationRecipe:r,...(hasCm?{amparCm:mainCm,yardPerModel:mainCm/90}:{})}:x);
            tx.update(settingsRef,{modelProduk:next});
            result={changed:'settings',modelId:m.id};
        }else if(action==='cutMany'||action==='manualCut'){
    const manual=action==='manualCut';
            const rows=input.rows;
            if(!Array.isArray(rows)||!rows.length||rows.length>60)fail(400,'Masukkan 1–60 baris pemotongan per sesi.');
            const ids=manual?[]:[...new Set(rows.map(row=>id(row?.fabricId)))];
            const [settings,...snapshots]=await Promise.all([tx.get(settingsRef),...ids.map(fid=>tx.get(db.collection('fabric_stock').doc(fid)))]);
            const stocks=new Map(snapshots.map(s=>[s.id,owned(s,userId,'Sumber kain tidak ditemukan atau bukan milik akun ini.')]));
            // Manual inputs are transient cost bases. No warehouse references or movements.
    const cutInputs=manual?rows.map((row,i)=>{
      const fabricId='manual_'+i,used=yard(row.yard);
      if(!used)fail(400,'Isi yard aktual lebih dari nol.');
      stocks.set(fabricId,{id:fabricId,kodeKain:'Manual',namaKain:label(row.fabric),warna:label(row.color),sisaYard:used,jumlahBeliYard:used,hargaBeliPerYard:number(row.rate,0.000001,1000000000)});
      return {modelId:row.modelId,workerId:id(row.workerId),role:row.role,qty:row.qty,yard:used,fabricId};
    }):rows;
    const {planned,remaining}=planMassCuts(cutInputs,settings.data()?.modelProduk||[],stocks);
            const assigned=rows.some(r=>r.workerId!=null);const workerList=assigned?(await tx.get(workers)).docs.map(present).filter(w=>w.userId===userId):[];
            const meta=assigned?{workDate:workDay(input.workDate,now)}:workMeta(input,now,'tukang potong');
            // One active fabric type per single-material variant, to prevent accidental mixing.
            const singleGroups=new Map();
            for(const p of planned.filter(p=>p.r.single)){if(!singleGroups.has(p.key))singleGroups.set(p.key,new Set());singleGroups.get(p.key).add(norm(p.expectedFabric));}
            const activeSingle=await Promise.all([...singleGroups.keys()].map(key=>tx.get(lots.where('key','==',key).where('active','==',true))));
            [...singleGroups.entries()].forEach(([key,types],i)=>{for(const d of activeSingle[i].docs)types.add(norm(d.data().fabric));if(types.size!==1)fail(409,'Bahan berbeda untuk varian yang sama. Selesaikan stok potongan bahan lama sebelum memakai bahan lain.');});
            const lotIds=[];
            for(const [i,p] of planned.entries()){
                const {m,r,role,key,stock,expectedFabric,expectedColor,used,qty,cost,measurement}=p;
                const assignedMeta=assigned?registeredWorker(workerList,p.workerId,['tukang potong']):{};
                const lotRef=lots.doc(),movementRef=db.collection('fabric_movements').doc();
                const sourceCode=stock.kodeKain||stock.id;
                lotIds.push(lotRef.id);
                if(!manual)tx.set(movementRef,{userId,fabricId:stock.id,purchaseId:stock.purchaseId||stock.id,kodeKain:sourceCode,namaKain:stock.namaKain,warna:stock.warna,tanggalPotong:now,yardPotong:used,nilaiDialihkan:cost,tujuanProduksi:m.namaModel+' '+m.ukuran+' '+role,catatan:'Sesi potong '+opId+' baris '+(i+1),source:'combination_production',combinationLotId:lotRef.id,cutSessionId:opId,dibuatPada:now});
                tx.set(lotRef,{userId,key,role,modelId:m.id,model:m.namaModel,size:m.ukuran,color:expectedColor,fabric:expectedFabric,pattern:r.pattern,component:role==='main'?'Badan utama':r.panelName,sourceId:manual?'manual_'+lotRef.id:stock.id,sourceCode,sourcePurchaseId:manual?'':stock.purchaseId||stock.id,sourceMovementId:manual?'':movementRef.id,...(manual?{manual:true,pricePerYard:stock.hargaBeliPerYard}:{}),yard:used,qty,remaining:qty,cost,costRemaining:cost,active:true,createdMs:now.getTime(),cutSessionId:opId,cutSessionRow:i+1,measurement,...meta,...assignedMeta,cutRate:role==='main'&&m.hargaCutting!=null?number(m.hargaCutting,0,1000000000,true):null});
            }
            snapshots.forEach(s=>tx.update(s.ref,{sisaYard:remaining.get(s.id)}));
            result={changed:'fabric',sessionId:opId,lotIds,rows:planned.length,sources:ids.length};
        }else if(action==='cut'){
            const [settings,stockSnap]=await Promise.all([tx.get(settingsRef),tx.get(db.collection('fabric_stock').doc(id(input.fabricId)))]);
            const m=getModel(settings.data()?.modelProduk||[],input.modelId);
            const r=recipe(m.combinationRecipe||{});
            if(!['main','panel'].includes(input.role))fail(400,'Pilih komponen utama atau kombinasi.');
            const role=input.role,stock=owned(stockSnap,userId,'Gulungan kain tidak ditemukan.');
            const expectedFabric=role==='main'?r.mainFabric:r.panelFabric,expectedColor=role==='main'?m.warna:r.panelColor;
            if(norm(stock.namaKain)!==norm(expectedFabric)||norm(stock.warna)!==norm(expectedColor))fail(409,'Nama bahan atau warna kain tidak sesuai dengan spesifikasi model.');
            if((stock.statusPemakaian==='selesai'&&stock.financialCompletionVersion!==2))fail(409,'Kain sudah ditandai selesai.');
            const used=yard(input.yard),remaining=yard(stock.sisaYard),qty=number(input.qty,1,1000000,true);
            if(used<=0||used>remaining)fail(409,'Yard potong harus lebih dari nol dan tidak melebihi sisa kain.');
            const cost=calcCutCost(stock,used);
            const lotRef=lots.doc(opId),movementRef=db.collection('fabric_movements').doc();
            const sourceCode=stock.kodeKain||stock.id;
            tx.update(stockSnap.ref,{sisaYard:Math.round((remaining-used)*1000000)/1000000});
            tx.set(movementRef,{userId,fabricId:stock.id,purchaseId:stock.purchaseId||stock.id,kodeKain:sourceCode,namaKain:stock.namaKain,warna:stock.warna,tanggalPotong:now,yardPotong:used,nilaiDialihkan:cost,tujuanProduksi:m.namaModel+' '+m.ukuran+' '+role,catatan:'Potongan kombinasi '+opId,source:'combination_production',combinationLotId:opId,dibuatPada:now});
            tx.set(lotRef,{userId,key:componentKey(m,role),role,modelId:m.id,model:m.namaModel,size:m.ukuran,color:expectedColor,fabric:expectedFabric,pattern:r.pattern,component:role==='main'?'Badan utama':r.panelName,sourceId:stock.id,sourceCode,sourcePurchaseId:stock.purchaseId||stock.id,sourceMovementId:movementRef.id,yard:used,qty,remaining:qty,cost,costRemaining:cost,active:true,createdMs:now.getTime()});
            result={changed:'fabric',lotId:lotRef.id};
        }else if(action==='reserveMany'){
            const rows=input.rows;
            if(!Array.isArray(rows)||!rows.length||rows.length>30)fail(400,'Masukkan 1–30 varian batch jahit.');
            const assigned=rows.some(r=>r.workerId!=null);const workerList=assigned?(await tx.get(workers)).docs.map(present).filter(w=>w.userId===userId):[];
            if(!assigned&&!['penjahit','pemaklun'].includes(input.serviceType))fail(400,'Jenis jasa tidak valid.');
            const meta=assigned?{workDate:workDay(input.workDate,now)}:workMeta(input,now,input.serviceType);
            const settings=await tx.get(settingsRef);
            const models=settings.data()?.modelProduk||[],seen=new Set();
            const prepared=rows.map((row,i)=>{
                const m=getModel(models,row?.modelId),r=isCombination(m)?recipe(m.combinationRecipe):null,productId=id(row?.productId),qty=number(row.qty,1,1000000,true);
                const person=assigned?registeredWorker(workerList,row.workerId,['penjahit','pemaklun']):{worker:label(input.worker,120),workerRole:input.serviceType};
                const pair=JSON.stringify([productId,person.workerId||'']);
                if(seen.has(pair))fail(400,'Baris '+(i+1)+': produk dan pekerja sama sudah dipilih. Gabungkan jumlahnya.');
                seen.add(pair);
                return {m,r,productId,qty,person,keys:r?[componentKey(m,'main'),componentKey(m,'panel')]:[componentKey(m,'main')]};
            });
            const keys=[...new Set(prepared.flatMap(p=>p.keys))];
            const [productSnaps,lotSnaps]=await Promise.all([
                Promise.all(prepared.map(p=>tx.get(db.collection('products').doc(p.productId)))),
                Promise.all(keys.map(key=>tx.get(lots.where('key','==',key).where('active','==',true))))
            ]);
            const working=new Map(keys.map((key,i)=>[key,lotSnaps[i].docs.map(s=>owned(s,userId,'Lot bukan milik akun ini.'))]));
            const updates=new Map(),batchRows=[];
            for(const [i,p] of prepared.entries()){
                const product=owned(productSnaps[i],userId,'Produk inventaris tidak ditemukan.');
                validateProduct(product,p.m);
                const allocations=[];
                for(const [index,key] of p.keys.entries()){
                    let picked;
                    try{picked=allocateLots(working.get(key),p.qty);}catch(error){if(error.status===409)fail(409,'Baris '+(i+1)+' '+p.m.namaModel+' '+p.m.warna+' '+p.m.ukuran+': '+error.message);throw error;}
                    for(const a of picked){
                        const row=working.get(key).find(l=>l.id===a.lotId);
                        row.remaining=a.remaining;row.costRemaining=a.costRemaining;
                        updates.set(row.id,{remaining:row.remaining,costRemaining:row.costRemaining,active:row.remaining>0});
                        allocations.push({lotId:a.lotId,qty:a.qty,cost:a.cost,sourceCode:a.sourceCode,role:index===0?'main':'panel'});
                    }
                }
                if(allocations.length>400)fail(409,'Terlalu banyak lot pada satu batch. Pecah jumlah produksi.');
                const materialCost=number(allocations.reduce((s,a)=>s+a.cost,0),0,1000000000000,true);
                const sourceFabrics=new Set(allocations.filter(a=>a.role==='main').map(a=>working.get(p.keys[0]).find(l=>l.id===a.lotId)?.fabric));
                if(!p.r&&sourceFabrics.size!==1)fail(409,'Jenis kain potongan utama berbeda. Periksa stok terlebih dahulu.');
                const batchRecipe=p.r||{single:true,pattern:'SINGLE',mainFabric:label([...sourceFabrics][0]),panelName:'',panelFabric:'',panelColor:''};
                batchRows.push({userId,modelId:p.m.id,model:p.m.namaModel,color:p.m.warna,size:p.m.ukuran,recipe:batchRecipe,productId:product.id,sku:product.sku,qty:p.qty,allocations,materialCost,...configuredProcessCosts(p.m,p.qty),...meta,...p.person,serviceType:p.person.workerRole,suggestedLaborRate:Number(p.person.workerRole==='penjahit'?p.m.hargaJahit:p.m.hargaMaklun)||0,status:'reserved',createdMs:now.getTime(),batchSessionId:opId,batchSessionRow:i+1});
            }
            if(updates.size+batchRows.length>440)fail(409,'Jumlah lot terlalu banyak untuk satu transaksi. Pecah sesi batch.');
            const batchIds=[];
            updates.forEach((fields,lid)=>tx.update(lots.doc(lid),fields));
            batchRows.forEach(row=>{const ref=batches.doc();batchIds.push(ref.id);tx.set(ref,row);});
            result={changed:'batch',sessionId:opId,batchIds,rows:batchRows.length};
        }else if(action==='reserve'){
            const settings=await tx.get(settingsRef);
            const m=getModel(settings.data()?.modelProduk||[],input.modelId);
            const r=recipe(m.combinationRecipe||{});
            const qty=number(input.qty,1,1000000,true);
            const productSnap=await tx.get(db.collection('products').doc(id(input.productId)));
            const product=owned(productSnap,userId,'Produk inventaris tidak ditemukan.');
            validateProduct(product,m);
            const keys=[componentKey(m,'main'),componentKey(m,'panel')];
            const snapshots=await Promise.all(keys.map(key=>tx.get(lots.where('key','==',key).where('active','==',true))));
            const all=snapshots.map(s=>s.docs.map(present));
            const allocations=all.flatMap((rows,i)=>allocateLots(rows,qty).map(a=>({...a,role:i===0?'main':'panel'})));
            if(allocations.length>400)fail(409,'Terlalu banyak lot dalam satu batch. Pecah jumlah produksi.');
            const materialCost=number(allocations.reduce((s,x)=>s+x.cost,0),0,1000000000000,true);
            for(const a of allocations)tx.update(lots.doc(a.lotId),{remaining:a.remaining,costRemaining:a.costRemaining,active:a.remaining>0});
            const batchRef=batches.doc(opId);
            tx.set(batchRef,{userId,modelId:m.id,model:m.namaModel,color:m.warna,size:m.ukuran,recipe:r,productId:product.id,sku:product.sku,qty,allocations:allocations.map(({lotId,qty,cost,sourceCode,role})=>({lotId,qty,cost,sourceCode,role})),materialCost,...configuredProcessCosts(m,qty),worker:label(input.worker,120),serviceType:input.serviceType==='penjahit'?'penjahit':'pemaklun',suggestedLaborRate:Number(input.serviceType==='penjahit'?m.hargaJahit:m.hargaMaklun)||0,status:'reserved',createdMs:now.getTime()});
            result={changed:'batch',batchId:batchRef.id};
        }else if(action==='repair'){
            const ref=batches.doc(id(input.batchId));
            const b=owned(await tx.get(ref),userId,'Batch tidak ditemukan.');
            if(b.status!=='reserved')fail(409,'Batch sudah selesai atau dibatalkan.');
            if(!['main','panel'].includes(input.role)||!['warehouse','ownScrap','bag'].includes(input.source))fail(400,'Pilih bagian dan sumber kain pengganti.');
            const part=label(input.part,80),reason=label(input.reason,300),affected=number(input.affected,1,b.qty,true);
            const r=b.recipe?.single?b.recipe:recipe(b.recipe||{});if(r.single&&input.role!=='main')fail(400,'Model bahan tunggal tidak memiliki panel.');
            const expectedFabric=input.role==='main'?r.mainFabric:r.panelFabric,expectedColor=input.role==='main'?b.color:r.panelColor;
            const prior=Array.isArray(b.repairs)?b.repairs:[];
            if(prior.length>=100)fail(409,'Batas 100 catatan perbaikan per batch tercapai.');
            let record={id:opId,role:input.role,part,reason,affected,source:input.source,fabric:expectedFabric,color:expectedColor,createdMs:now.getTime(),cost:0,yard:0};
            if(input.source==='warehouse'){
                const snap=await tx.get(db.collection('fabric_stock').doc(id(input.fabricId)));
                const stock=owned(snap,userId,'Sumber kain tidak ditemukan.');
                if((stock.statusPemakaian==='selesai'&&stock.financialCompletionVersion!==2)||norm(stock.namaKain)!==norm(expectedFabric)||norm(stock.warna)!==norm(expectedColor))fail(409,'Sumber kain tidak aktif atau bahan/warna tidak sesuai.');
                const cm=number(input.totalCm,0.000001,91440000),basis=number(input.cmPerYard,90,90);
                if(basis!==90)fail(400,'Dasar panjang tidak valid.');
                const used=yard(cm/basis),remaining=yard(stock.sisaYard);
                if(used<=0||used>remaining)fail(409,'Pemakaian kain pengganti melebihi saldo.');
                const cost=calcCutCost(stock,used);
                const warehouseKind=input.warehouseKind??'unspecified';
                if(!['opened','new','unspecified'].includes(warehouseKind))fail(400,'Jenis sumber gudang tidak valid.');
                record={...record,warehouseKind,balanceKind:rollBalanceKind(stock),sourceId:stock.id,sourceCode:stock.kodeKain||stock.id,totalCm:cm,cmPerYard:basis,yard:used,cost};
                tx.update(snap.ref,{sisaYard:yard(remaining-used)});
                tx.set(db.collection('fabric_movements').doc(),{userId,fabricId:stock.id,purchaseId:stock.purchaseId||stock.id,kodeKain:record.sourceCode,namaKain:stock.namaKain,warna:stock.warna,tanggalPotong:now,yardPotong:used,nilaiDialihkan:cost,tujuanProduksi:'Kain pengganti '+b.model+' '+b.size+' '+part,catatan:reason,source:'combination_production',combinationBatchId:b.id,repairId:opId,dibuatPada:now});
            }else if(input.source==='bag'){
                // Mixed scraps have no reliable roll identity. Never invent a stock adjustment or cost.
                record={...record,...bagRepairDetails(input)};
            }else{
                if(input.confirmOwnScrap!==true)fail(400,'Pastikan sisa potongan berasal dari batch ini dan modalnya sudah dibebankan.');
            }
            const materialCost=number(b.materialCost+record.cost,0,1000000000000,true);
            tx.update(ref,{repairs:[...prior,record],repairCost:number((b.repairCost||0)+record.cost,0,1000000000000,true),materialCost,repairCostUnverified:prior.some(r=>r.costUnverified===true)||record.costUnverified===true||b.repairCostUnverified===true});
            result={changed:input.source==='warehouse'?'fabric':'batch',batchId:b.id,repairId:opId};
        }else if(action==='deleteBatch'||action==='restoreBatchHistory'){
            const ref=batches.doc(id(input.batchId));
            const b=owned(await tx.get(ref),userId,'Batch kombinasi tidak ditemukan.');
            if(action==='restoreBatchHistory'){
                if(b.archived!==true||!['finished','cancelled'].includes(b.status))fail(409,'Batch tidak tersedia dalam arsip.');
                tx.update(ref,{archived:false,restoredMs:now.getTime()});
                result={changed:'batch',batchId:b.id,restored:true};
            }else{
                const mode=planBatchDeletion(b,input);
                if(mode==='cancel-and-archive'){
                    // Aggregate all allocations by lot before restoring; preserve FIFO and original cost.
                    const byLot=new Map();
                    for(const a of b.allocations){
                        const lid=id(a.lotId),prior=byLot.get(lid)||{qty:0,cost:0};
                        byLot.set(lid,{qty:prior.qty+number(a.qty,1,1000000,true),cost:prior.cost+number(a.cost,0,1000000000000,true)});
                    }
                    const entries=[...byLot.entries()];
                    const snaps=await Promise.all(entries.map(([lid])=>tx.get(lots.doc(lid))));
                    const restored=entries.map(([,a],i)=>{
                        const l=owned(snaps[i],userId,'Lot potongan tidak ditemukan.');
                        if(l.voided||l.remaining+a.qty>l.qty||l.costRemaining+a.cost>l.cost)fail(409,'Saldo lot tidak konsisten. Penghapusan dibatalkan.');
                        return {ref:snaps[i].ref,remaining:l.remaining+a.qty,costRemaining:l.costRemaining+a.cost};
                    });
                    restored.forEach(({ref,...fields})=>tx.update(ref,{...fields,active:true}));
                }
                tx.update(ref,{archived:true,archivedMs:now.getTime(),archiveOperationId:opId,archiveReason:mode,...(mode==='cancel-and-archive'?{status:'cancelled',closedMs:now.getTime()}: {})});
                tx.set(root.collection('deletions').doc(opId),{userId,kind:'batch',batchId:b.id,previousStatus:b.status,mode,createdMs:now.getTime()});
                result={changed:'batch',batchId:b.id,archived:true};
            }
        }else if(action==='finishMany'){
            const rows=input.rows;
            if(!Array.isArray(rows)||!rows.length||rows.length>100)fail(400,'Pilih 1–100 batch untuk QC massal.');
            if(input.confirmAllReceived!==true)fail(400,'Konfirmasi seluruh batch terpilih sudah disetor dan diperiksa.');
            const ids=rows.map(r=>id(r.batchId));if(new Set(ids).size!==ids.length)fail(400,'Batch duplikat.');
            const snaps=await Promise.all(ids.map(v=>tx.get(batches.doc(v))));
            const selected=snaps.map(s=>owned(s,userId,'Batch tidak ditemukan.'));
            const productIds=[...new Set(selected.map(b=>id(b.productId)))];
            const products=await Promise.all(productIds.map(v=>tx.get(db.collection('products').doc(v))));
            const stockMap=new Map(products.map(s=>{const p=owned(s,userId,'Produk inventaris tidak tersedia.');return [p.id,{p,ref:s.ref,stock:number(p.physical_stock??0,-1000000000,1000000000,true),added:0}];}));
            const latestModels=rows.some(r=>r.useCurrentProcessRates===true)?(await tx.get(settingsRef)).data()?.modelProduk||[]:[];
            const plans=selected.map((b,i)=>{
                const row=rows[i];if(b.status!=='reserved'||b.archived||row.expectedQty!==b.qty||row.expectedMaterialCost!==b.materialCost)fail(409,'Batch '+b.model+' '+b.color+' '+b.size+' berubah. Muat ulang sebelum QC.');
                const good=number(row.good,0,b.qty,true),labor=number(row.labor,0,1000000000000,true);
                let processUpdate={};
                let effective=b;
                if(row.useCurrentProcessRates===true){
                    if(b.processCostVersion!==1)fail(409,'Batch lama tanpa rincian tarif harus diperiksa terpisah.');
                    const m=getModel(latestModels,b.modelId);
                    if((norm(m.namaModel)!==norm(b.model)&&!(Array.isArray(m.previousModelNames)&&m.previousModelNames.includes(norm(b.model))))||norm(m.warna)!==norm(b.color)||norm(m.ukuran)!==norm(b.size))fail(409,'Identitas varian berubah. Periksa pengaturan model.');
                    const rates=configuredProcessCosts(m,b.qty);
                    if(row.expectedCuttingCost!==rates.cuttingCost||row.expectedOtherProcessCost!==rates.otherProcessCost)fail(409,'Tarif master berubah sejak QC dibuka. Muat ulang dan periksa tarif.');
                    processUpdate={...rates,processCostAdjustment:{previousCuttingRate:b.cuttingRate??null,previousOtherProcessRate:b.otherProcessRate??null,previousCuttingCost:b.cuttingCost,previousOtherProcessCost:b.otherProcessCost,source:'current_model_at_qc',operationId:opId,updatedMs:now.getTime()}};
                    effective={...b,...rates};
                }else if(b.processCostVersion===1&&(row.expectedCuttingCost!=null||row.expectedOtherProcessCost!=null)&&(row.expectedCuttingCost!==b.cuttingCost||row.expectedOtherProcessCost!==b.otherProcessCost)){
                    fail(409,'Biaya batch berubah. Muat ulang QC.');
                }
                const accessories=effective.processCostVersion===1?number(effective.cuttingCost+effective.otherProcessCost,0,1000000000000,true):number(row.accessories,0,1000000000000,true);
                const target=stockMap.get(b.productId),p=target.p;
                if(p.model_id!==b.modelId||p.sku!==b.sku||norm(p.color)!==norm(b.color)||norm(p.variant)!==norm(b.size))fail(409,'Identitas produk berubah sejak batch dibuat.');
                const finishedDate=workDay(input.finishedDate,now);if(b.workDate&&finishedDate<b.workDate)fail(400,'Tanggal setoran sebelum tanggal penyerahan.');
                target.added+=good;
                return {ref:snaps[i].ref,fields:{...processUpdate,status:'finished',good,reject:b.qty-good,labor,accessories,...qcCost(b.materialCost,labor,accessories,good),finishedDate,closedMs:now.getTime(),qcOperationId:opId}};
            });
            const stockAfter={};for(const [pid,t] of stockMap){const next=number(t.stock+t.added,-1000000000,1000000000,true);stockAfter[pid]=next;if(t.added)tx.update(t.ref,{physical_stock:next});}
            for(const p of plans)tx.update(p.ref,p.fields);
            result={changed:'products',rows:plans.length,good:plans.reduce((n,p)=>n+p.fields.good,0),reject:plans.reduce((n,p)=>n+p.fields.reject,0),stockAfter};
        }else if(action==='finish'||action==='cancel'){
            const ref=batches.doc(id(input.batchId));
            const b=owned(await tx.get(ref),userId,'Batch kombinasi tidak ditemukan.');
            if(b.status!=='reserved')fail(409,'Batch sudah diproses atau dibatalkan. Muat ulang.');
            if(action==='cancel'){
                if(b.repairs?.length)fail(409,'Batch dengan catatan perbaikan tidak boleh dibatalkan otomatis. Selesaikan melalui QC.');
                const snaps=await Promise.all(b.allocations.map(a=>tx.get(lots.doc(a.lotId))));
                const restored=b.allocations.map((a,i)=>{
                    const l=owned(snaps[i],userId,'Lot potongan tidak ditemukan.');
                    if(l.voided||l.remaining+a.qty>l.qty||l.costRemaining+a.cost>l.cost)fail(409,'Saldo lot tidak konsisten. Tidak ada stok yang diubah.');
                    return {ref:snaps[i].ref,remaining:l.remaining+a.qty,costRemaining:l.costRemaining+a.cost};
                });
                restored.forEach(({ref,...fields})=>tx.update(ref,{...fields,active:true}));
                tx.update(ref,{status:'cancelled',closedMs:now.getTime()});
                result={changed:'batch',batchId:b.id};
            }else{
                const good=number(input.good,0,b.qty,true),labor=number(input.labor,0,1000000000000,true);
                // Configured rates are frozen on reservation, charged on the full processed batch.
                // Old batches retain the original explicit accessory field.
                const accessories=b.processCostVersion===1?number(b.cuttingCost+b.otherProcessCost,0,1000000000000,true):number(input.accessories,0,1000000000000,true);
                const pRef=db.collection('products').doc(id(b.productId));
                const product=owned(await tx.get(pRef),userId,'Produk inventaris sudah tidak tersedia.');
                if(product.model_id!==b.modelId||product.sku!==b.sku||norm(product.color)!==norm(b.color)||norm(product.variant)!==norm(b.size))fail(409,'Identitas produk berubah sejak batch dibuat. Periksa inventaris.');
                const stock=number(product.physical_stock??0,-1000000000,1000000000,true);
                const final=qcCost(b.materialCost,labor,accessories,good);
                if(good)tx.update(pRef,{physical_stock:stock+good});
                const finishedDate=workDay(input.finishedDate,now);if(b.workDate&&finishedDate<b.workDate)fail(400,'Tanggal setoran tidak boleh sebelum tanggal penyerahan.');
                tx.update(ref,{status:'finished',good,reject:b.qty-good,labor,accessories,...final,finishedDate,closedMs:now.getTime()});
                result={changed:'products',batchId:b.id,stockAfter:{[product.id]:stock+good}};
            }
        }else if(action==='resetFabricToPurchase'){
            if(input.confirmPhysical!==true||input.confirmReset!==true)fail(400,'Konfirmasi bahwa semua kain masih utuh dan catatan potong hanya percobaan.');
            if(number(input.expectedVersion,0,1000000000,true)!==Number(lock.data()?.version||0))fail(409,'Data produksi berubah. Periksa ulang rencana reset.');
            const snaps=await Promise.all(fabricResetQueries(db,userId,lots,batches).map(q=>tx.get(q)));
            if(snaps[1].docs.some(s=>s.data().wagePaid))fail(409,'Terdapat jasa potong yang sudah dibayar.');
            const p=planFabricReset(...snaps.map(s=>s.docs.map(present)));
            if(p.stocks.length!==input.expectedStockCount||p.lotCount!==input.expectedLotCount||p.totalYard!==input.expectedTotalYard||p.currentYard!==input.expectedCurrentYard)fail(409,'Data stok berubah. Periksa ulang rencana reset.');
            const stockMap=new Map(snaps[0].docs.map(d=>[d.id,d]));
            const resetRef=root.collection('fabric_resets').doc(opId);
            for(const x of p.stocks){
                if(!x.needsReset)continue;
                tx.update(stockMap.get(x.id).ref,{sisaYard:x.original,...(x.financeComplete?{financialCompletionVersion:2}:{}),physicalReconciledMs:now.getTime(),physicalResetId:opId});
                tx.set(resetRef.collection('stocks').doc(x.id),{userId,fabricId:x.id,sourceCode:x.code,previousYard:x.current,actualYard:x.original,createdMs:now.getTime()});
            }
            for(const l of p.lots){
                tx.update(lots.doc(l.id),{remaining:0,costRemaining:0,active:false,voided:true,warehouseRestored:false,physicalResetId:opId,closedMs:now.getTime(),correctionVersion:Number(l.correctionVersion||0)+1});
                tx.set(resetRef.collection('lots').doc(l.id),{userId,lotId:l.id,sourceId:l.sourceId,qty:l.qty,yard:l.yard,cost:l.cost,createdMs:now.getTime()});
            }
            result={changed:'fabric',stockCount:p.stocks.length,lotCount:p.lotCount,totalYard:p.totalYard,totalValue:p.totalValue};
            tx.set(resetRef,{userId,...result,previousYard:p.currentYard,reason:'Reset saldo fisik ke pembelian awal atas konfirmasi pengguna; catatan potong percobaan dinonaktifkan',createdMs:now.getTime()});
        }else if(action==='reconcileAmparOnce'){
            if(input.confirmPhysical!==true)fail(400,'Konfirmasi koreksi fisik diperlukan.');
            const cutoff=number(input.cutoff,0,now.getTime(),true);
            const p=await amparPlan(tx,cutoff);
            if(p.stamp!==input.stamp)fail(409,'Data berubah sejak pratinjau. Buka ulang koreksi.');
            tx.update(settingsRef,{modelProduk:p.nextModels});
            for(const x of p.stockPlans)tx.update(db.collection('fabric_stock').doc(x.stock.id),{sisaYard:x.next});
            for(const x of p.lotPlans){
                const l=x.l;
                tx.update(lots.doc(l.id),{yard:x.nextYard,cost:x.nextCost,costRemaining:x.costRemaining,measurement:x.measurement,amparReconciliationId:opId,correctionVersion:Number(l.correctionVersion||0)+1,lastCorrection:{id:opId,reason:'Koreksi ampar satu kali',before:{yard:l.yard,cost:l.cost,qty:l.qty},after:{yard:x.nextYard,cost:x.nextCost,qty:l.qty},createdMs:now.getTime()}});
                tx.set(db.collection('fabric_movements').doc(),{userId,fabricId:l.sourceId,purchaseId:l.sourcePurchaseId||l.sourceId,kodeKain:l.sourceCode||l.sourceId,namaKain:l.fabric,warna:l.color,tanggalPotong:now,yardPotong:x.deltaYard,nilaiDialihkan:x.deltaCost,tujuanProduksi:'Koreksi ampar satu kali',catatan:opId,source:'combination_production',combinationLotId:l.id,dibuatPada:now});
            }
            for(const x of p.batchPlans)tx.update(batches.doc(x.b.id),{allocations:x.allocations,materialCost:x.materialCost});
            result={changed:'fabric',...p.summary};
            tx.set(root.collection('ampar_reconciliations').doc(opId),{userId,cutoff,rows:input.rows,summary:p.summary,createdMs:now.getTime()});
        }else if(action==='reconcileFabric'||action==='physicalCount'){
    const physical=action==='physicalCount';
            if(input.confirmPhysical!==true)fail(400,'Konfirmasi saldo fisik kain terlebih dahulu.');
            const rows=input.rows;
            if(!Array.isArray(rows)||!rows.length||rows.length>100)fail(400,'Pilih 1–100 sumber kain.');
            const ids=rows.map(r=>id(r?.fabricId));
            if(new Set(ids).size!==ids.length)fail(400,'Daftar sumber duplikat.');
            const snaps=await Promise.all(ids.map(v=>tx.get(db.collection('fabric_stock').doc(v))));
            const plans=snaps.map((snap,i)=>{
                const stock=owned(snap,userId,'Sumber kain tidak tersedia.');
                if(!physical&&!legacyClosed(stock))fail(409,'Status kain berubah. Muat ulang daftar.');
                const old=yard(stock.sisaYard),initial=yard(stock.jumlahBeliYard),next=yard(rows[i].actualYard);
                if(yard(rows[i].expectedYard)!==old||initial<=0||(!physical&&next>initial))fail(409,'Saldo kain berubah atau melebihi pembelian. Periksa kembali.');
                return {snap,stock,old,next};
            });
            for(const {snap,stock,old,next} of plans){
                const auditRef=root.collection('fabric_reconciliations').doc();
                tx.set(auditRef,{userId,fabricId:stock.id,sourceCode:stock.kodeKain||stock.id,previousYard:old,actualYard:next,financeRecordId:stock.financeRecordId||'',reason:physical?'Stok opname manual':'Verifikasi fisik kain yang ditutup sistem lama',operationId:opId,createdMs:now.getTime()});
                tx.update(snap.ref,{sisaYard:next,financialCompletionVersion:2,physicalReconciledMs:now.getTime(),physicalReconciliationId:auditRef.id});
            }
            result={changed:'fabric',reconciled:plans.length};
        }else if(action==='deleteCuts'){
            requireDeleteConfirmation(input);
            if(input.confirmUncut!==true)fail(400,'Pastikan semua catatan yang dipilih memang salah input dan bukan potongan fisik.');
            const rows=input.rows;
            if(!Array.isArray(rows)||!rows.length||rows.length>100)fail(400,'Pilih 1–100 catatan potongan per penghapusan.');
            const ids=rows.map(r=>id(r?.lotId));
            if(new Set(ids).size!==ids.length)fail(400,'Daftar penghapusan duplikat.');
            const snapshots=await Promise.all(ids.map(v=>tx.get(lots.doc(v))));
            const selected=snapshots.map(s=>owned(s,userId,'Catatan potongan berubah. Muat ulang daftar.'));
            if(selected.some(l=>l.wagePaid))fail(409,'Jasa potong sudah dibayar.');
            const sourceIds=[...new Set(selected.map(l=>id(l.sourceId)))];
            const sourceSnaps=await Promise.all(sourceIds.map(v=>tx.get(db.collection('fabric_stock').doc(v))));
            const stocks=new Map(sourceSnaps.map((snap,i)=>[sourceIds[i],snap.exists?owned(snap,userId,'Sumber kain bukan milik akun ini.'):null]));
            const plans=[],changedStocks=new Set();
            for(let i=0;i<selected.length;i++){
                const lot=selected[i],row=rows[i],stock=stocks.get(lot.sourceId);
                const missing=!stock,closed=!!stock&&stock.statusPemakaian==='selesai'&&stock.financialCompletionVersion!==2;
                const noRestore=missing||closed;
                if(row.sourceState!==(missing?'missing':closed?'closed':'active'))fail(409,'Status sumber kain berubah. Muat ulang dan konfirmasi kembali.');
                const correction={...row,mode:'void',reason:'Hapus massal catatan pemotongan salah input',confirmUncut:true,confirmFirst:true,confirmFinal:true,confirmMissingSource:noRestore};
                const p=noRestore?planMissingSourceDeletion(lot,correction):planCutCorrection(lot,stock,correction);
                if(!noRestore&&p.nextStock!==null){stocks.set(lot.sourceId,{...stock,sisaYard:p.nextStock});changedStocks.add(lot.sourceId);}
                plans.push({lot,p,missing,closed,noRestore});
            }
            // All rows and combined source balances validated before any writes.
            for(const key of changedStocks)tx.update(db.collection('fabric_stock').doc(key),{sisaYard:stocks.get(key).sisaYard});
            let deletedQty=0,restoredYard=0,unreconciledYard=0,unreconciledCost=0;
            plans.forEach(({lot,p,missing,closed,noRestore},i)=>{
                const auditRef=root.collection('corrections').doc();
                const before={qty:lot.qty,yard:lot.yard,cost:lot.cost},after=noRestore?{qty:0,yard:lot.yard,cost:lot.cost}:{qty:0,yard:0,cost:0};
                const audit={userId,lotId:lot.id,sourceId:lot.sourceId,sourceCode:lot.sourceCode||'',model:lot.model,color:lot.color,size:lot.size,component:lot.component,reason:p.reason,mode:closed?'closed-source-void':missing?'missing-source-void':'void',before,after,bulkOperationId:opId,bulkRow:i+1,warehouseRestored:!noRestore,createdMs:now.getTime(),...(noRestore?{unreconciledYard:p.unreconciledYard,unreconciledCost:p.unreconciledCost}:{})};
                tx.set(auditRef,audit);
                tx.update(lots.doc(lot.id),{...(noRestore?{sourceMissingAtDeletion:missing,sourceClosedAtDeletion:closed,unreconciledYard:p.unreconciledYard,unreconciledCost:p.unreconciledCost}:{qty:0,yard:0,cost:0}),remaining:0,costRemaining:0,active:false,voided:true,warehouseRestored:!noRestore,closedMs:now.getTime(),correctionVersion:Number(lot.correctionVersion||0)+1,lastCorrection:{id:auditRef.id,reason:p.reason,before,after,createdMs:now.getTime()}});
                if(!noRestore){
                    tx.set(db.collection('fabric_movements').doc(),{userId,fabricId:lot.sourceId,purchaseId:lot.sourcePurchaseId||lot.sourceId,kodeKain:lot.sourceCode||lot.sourceId,namaKain:lot.fabric,warna:lot.color,tanggalPotong:now,yardPotong:p.deltaYard,nilaiDialihkan:p.deltaCost,tujuanProduksi:'Koreksi hasil potong massal',catatan:p.reason,source:'combination_production',combinationLotId:lot.id,correctionId:auditRef.id,dibuatPada:now});
                    restoredYard-=p.deltaYard;
                }else{unreconciledYard+=p.unreconciledYard;unreconciledCost+=p.unreconciledCost;}
                deletedQty+=lot.qty;
            });
            result={changed:'fabric',deleted:plans.length,deletedQty,restoredYard:Math.round(restoredYard*1000000)/1000000,unreconciledYard:Math.round(unreconciledYard*1000000)/1000000,unreconciledCost,withoutRestore:plans.filter(p=>p.noRestore).length};
        }else if(action==='correctCut'||action==='deleteCut'){
            if(action==='deleteCut'){
                requireDeleteConfirmation(input);
                if(input.confirmUncut!==true)fail(400,'Pastikan kain belum benar-benar dipotong.');
            }
            const correctionInput=action==='deleteCut'?{...input,mode:'void'}:input;
            const ref=lots.doc(id(input.lotId));
            const lot=owned(await tx.get(ref),userId,'Lot potongan tidak ditemukan.');
            if(lot.wagePaid)fail(409,'Jasa potong sudah dibayar.');
            let stockSnap=null,stock=null;
            const desiredYard=correctionInput.mode==='void'?0:yard(correctionInput.yard);
            if(desiredYard!==yard(lot.yard)){
                stockSnap=await tx.get(db.collection('fabric_stock').doc(id(lot.sourceId)));
                if(!stockSnap.exists&&action==='deleteCut'){
                    if(input.confirmMissingSource!==true)fail(409,'Gulungan asal tidak ditemukan. Muat ulang daftar, lalu pilih Hapus catatan tanpa pengembalian kain.');
                }else{
                    stock=owned(stockSnap,userId,'Sumber kain tidak ditemukan.');
                    if(action==='deleteCut'&&input.confirmMissingSource===true)fail(409,'Gulungan asal tersedia kembali. Muat ulang dan gunakan penghapusan normal.');
                    if(action==='deleteCut'&&input.confirmClosedSource===true&&!(stock.statusPemakaian==='selesai'&&stock.financialCompletionVersion!==2))fail(409,'Gulungan tidak lagi ditutup. Muat ulang sebelum menghapus.');
                }
            }
            if(action==='deleteCut'&&stockSnap&&(!stockSnap.exists||(stock?.statusPemakaian==='selesai'&&stock?.financialCompletionVersion!==2))){
                const closed=stockSnap.exists;
                if(closed&&input.confirmClosedSource!==true)fail(409,'Gulungan lama sudah ditutup. Muat ulang lalu hapus catatan tanpa mengembalikan yard.');
                const p=planMissingSourceDeletion(lot,{...correctionInput,confirmMissingSource:closed?true:correctionInput.confirmMissingSource});
                const audit={userId,lotId:lot.id,sourceId:lot.sourceId,sourceCode:lot.sourceCode||'',model:lot.model,color:lot.color,size:lot.size,component:lot.component,reason:p.reason,mode:closed?'closed-source-void':'missing-source-void',before:{qty:lot.qty,yard:lot.yard,cost:lot.cost},after:{qty:0,yard:lot.yard,cost:lot.cost},unreconciledYard:p.unreconciledYard,unreconciledCost:p.unreconciledCost,warehouseRestored:false,createdMs:now.getTime()};
                tx.set(root.collection('corrections').doc(opId),audit);
                // Preserve original quantity, yard and cost for audit. No fake warehouse movement or restored roll.
                tx.update(ref,{remaining:0,costRemaining:0,active:false,voided:true,sourceMissingAtDeletion:!closed,sourceClosedAtDeletion:closed,warehouseRestored:false,unreconciledYard:p.unreconciledYard,unreconciledCost:p.unreconciledCost,closedMs:now.getTime(),correctionVersion:Number(lot.correctionVersion||0)+1,lastCorrection:{id:opId,reason:p.reason,before:audit.before,after:audit.after,createdMs:audit.createdMs}});
                result={changed:'fabric',lotId:lot.id,correctionId:opId,warehouseRestored:false,sourceClosed:closed,unreconciledCost:p.unreconciledCost};
            }else{
            const p=planCutCorrection(lot,stock,correctionInput);
            const audit={userId,lotId:lot.id,sourceId:lot.sourceId,sourceCode:lot.sourceCode||'',model:lot.model,color:lot.color,size:lot.size,component:lot.component,reason:p.reason,mode:correctionInput.mode,before:{qty:lot.qty,yard:lot.yard,cost:lot.cost},after:{qty:p.nextQty,yard:p.nextYard,cost:p.nextCost},createdMs:now.getTime()};
            if(p.nextStock!==null){
                tx.update(stockSnap.ref,{sisaYard:p.nextStock});
                tx.set(db.collection('fabric_movements').doc(),{userId,fabricId:lot.sourceId,purchaseId:lot.sourcePurchaseId,kodeKain:lot.sourceCode,namaKain:lot.fabric,warna:lot.color,tanggalPotong:now,yardPotong:p.deltaYard,nilaiDialihkan:p.deltaCost,tujuanProduksi:'Koreksi hasil potong',catatan:p.reason,source:'combination_production',combinationLotId:lot.id,correctionId:opId,dibuatPada:now});
            }
            tx.set(root.collection('corrections').doc(opId),audit);
            tx.update(ref,{qty:p.nextQty,remaining:p.nextQty,yard:p.nextYard,cost:p.nextCost,costRemaining:p.nextCost,active:!p.voided,voided:p.voided,correctionVersion:Number(lot.correctionVersion||0)+1,lastCorrection:{id:opId,reason:p.reason,before:audit.before,after:audit.after,createdMs:audit.createdMs},...(p.voided?{closedMs:now.getTime()}:{})});
            result={changed:'fabric',lotId:lot.id,correctionId:opId,warehouseRestored:p.nextStock!==null};
            }
        }else if(action==='reverseCut'){
            const ref=lots.doc(id(input.lotId));
            const lot=owned(await tx.get(ref),userId,'Lot potongan tidak ditemukan.');
            if(lot.wagePaid)fail(409,'Jasa potong sudah dibayar.');
            if(lot.voided||lot.remaining!==lot.qty||lot.costRemaining!==lot.cost)fail(409,'Lot pernah digunakan atau masih dialokasikan. Tidak dapat dikoreksi otomatis.');
            const stockSnap=await tx.get(db.collection('fabric_stock').doc(id(lot.sourceId)));
            const stock=owned(stockSnap,userId,'Sumber kain tidak ditemukan.');
            if((stock.statusPemakaian==='selesai'&&stock.financialCompletionVersion!==2))fail(409,'Gulungan sudah selesai. Koreksi harus diperiksa manual.');
            const next=yard(Number(stock.sisaYard)+lot.yard);
            if(next>yard(stock.jumlahBeliYard))fail(409,'Koreksi melebihi jumlah pembelian awal.');
            tx.update(stockSnap.ref,{sisaYard:next});
            tx.update(ref,{remaining:0,costRemaining:0,active:false,voided:true,closedMs:now.getTime()});
            tx.set(db.collection('fabric_movements').doc(),{userId,fabricId:lot.sourceId,purchaseId:lot.sourcePurchaseId,kodeKain:lot.sourceCode,namaKain:lot.fabric,warna:lot.color,tanggalPotong:now,yardPotong:-lot.yard,nilaiDialihkan:-lot.cost,tujuanProduksi:'Koreksi salah input potongan',catatan:'Pembatalan '+lot.id,source:'combination_production',combinationLotId:lot.id,dibuatPada:now});
            result={changed:'fabric',lotId:lot.id};
        }
        tx.set(root,{userId,version:Number(lock.data()?.version||0)+1,updatedMs:now.getTime()},{merge:true});
        tx.set(opRef,{fingerprint,result,createdMs:now.getTime()});
        return result;
    });
}
module.exports={combinationOperation,registeredWorker,recipe,componentKey,allocateLots,calcCutCost,qcCost,planMassCuts,planCutCorrection,configuredProcessCosts,amparUsage,cutInput,cutOutput,bagRepairDetails,rollBalanceKind,requireDeleteConfirmation,planBatchDeletion,planMissingSourceDeletion};
