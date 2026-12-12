export function searchNormalize(v){return String(v??'').normalize('NFKD').replace(/[\u0300-\u036f]/g,'').toLocaleLowerCase('id-ID').replace(/[^\p{L}\p{N}]+/gu,' ').trim()}

export function modelLabel(m){return [m?.namaModel,m?.warna,m?.ukuran].filter(Boolean).join(' — ')}

export function searchModels(models,query,limit=25){
    const q=searchNormalize(query);
    if(q.replace(/\s/g,'').length<2)return [];
    const tokens=q.split(/\s+/);
    return (models||[]).filter(m=>m&&m.id&&m.namaModel).map(m=>{
        const fields=[m.namaModel,m.warna,m.ukuran,m.combinationRecipe?.pattern].map(searchNormalize);
        const combined=fields.join(' '),words=combined.split(/\s+/);
        if(!tokens.every(t=>fields.some(f=>f.includes(t))))return null;
        const score=(combined.startsWith(q)?100:0)+tokens.reduce((s,t)=>s+(fields.some(f=>f===t)?40:words.some(w=>w.startsWith(t))?20:5),0);
        return {m,score};
    }).filter(Boolean).sort((a,b)=>b.score-a.score||modelLabel(a.m).localeCompare(modelLabel(b.m),'id',{numeric:true})||String(a.m.id).localeCompare(String(b.m.id))).slice(0,limit).map(x=>x.m);
}

export function standardCost(item,serviceType){
    const valid=v=>v!==null&&v!==undefined&&v!==''&&Number.isFinite(Number(v))&&Number(v)>=0;
    const n=v=>valid(v)?Number(v):0;
    const yard=n(item.totalYard),rate=n(item.hargaKainPerYard),standard=n(item.yardPerModel);
    const good=valid(item.aktualJadi)&&Number.isSafeInteger(Number(item.aktualJadi))?Number(item.aktualJadi):null;
    const material=yard*rate,serviceRate=n(serviceType==='penjahit'?item.hargaJahitPerPcs:item.hargaMaklunPerPcs);
    const target=standard>0&&valid(item.totalYard)?Math.floor(yard/standard):null;
    const modern=item.processCostVersion===1;
    const cutting=modern?(good??0)*n(item.cuttingRate):0,other=modern?(good??0)*n(item.otherProcessRate):0;
    const accessories=modern?cutting+other:n(item.biayaAlat);
    const plannedExtras=modern?(target??0)*(n(item.cuttingRate)+n(item.otherProcessRate)):accessories;
    const labor=good===null?null:good*serviceRate,total=labor===null?null:material+labor+accessories;
    const inputsComplete=valid(item.totalYard)&&valid(item.hargaKainPerYard)&&valid(serviceType==='penjahit'?item.hargaJahitPerPcs:item.hargaMaklunPerPcs);
    return {target,good,material,labor,cutting,other,accessories,total:inputsComplete?total:null,hpp:inputsComplete&&good>0&&total!==null?total/good:null,delta:good!==null&&target!==null?good-target:null,plannedHpp:inputsComplete&&target>0?(material+target*serviceRate+plannedExtras)/target:null};
}

export function productionRate(v){const n=Number(v??0);if(v===''||typeof v==='boolean'||!Number.isSafeInteger(n)||n<0||n>1000000000)throw new Error('Tarif biaya produksi harus berupa rupiah bulat 0–1 miliar per pcs.');return n;}

export function processCost(model,qty){const q=Number(qty);if(!Number.isSafeInteger(q)||q<0||q>1000000)throw new Error('Jumlah produksi tidak valid.');const cuttingRate=productionRate(model?.hargaCutting),otherRate=productionRate(model?.biayaProsesLainnya);const cutting=cuttingRate*q,other=otherRate*q;if(cutting+other>1000000000000)throw new Error('Total biaya proses melebihi batas.');return {cuttingRate,otherRate,cutting,other,total:cutting+other,configured:model?.hargaCutting!=null&&model?.biayaProsesLainnya!=null};}

export function previewFifo(lots,qty){
    const requested=Number(qty);
    if(!Number.isSafeInteger(requested)||requested<=0)return null;
    let left=requested,cost=0;const rows=[];
    for(const l of [...lots].sort((a,b)=>Number(a.createdMs)-Number(b.createdMs)||String(a.id).localeCompare(String(b.id)))){
        if(!left)break;
        const rem=Number(l.remaining),value=Number(l.costRemaining);
        if(!Number.isSafeInteger(rem)||rem<=0||!Number.isSafeInteger(value)||value<0)continue;
        const used=Math.min(left,rem),amount=used===rem?value:Math.floor(value/rem*used);
        rows.push({id:l.id,source:l.sourceCode||'',qty:used,cost:amount});
        cost+=amount;left-=used;
    }
    return {cost,missing:left,rows};
}

export function cmToYard(cm){if(cm===''||cm==null||!Number.isFinite(Number(cm))||Number(cm)<0)return null;return Number(cm)/90;}

export function verifiedAmpar(cm){const y=cmToYard(cm);return y!==null&&y>0&&y<=1000?Number(cm):null;}

export function amparTarget(yard,cm){const y=cmToYard(cm),n=Number(yard);return yard!==''&&yard!=null&&Number.isFinite(n)&&n>=0&&y>0?Math.floor(n/y+1e-10):null;}

export function cutEfficiency(yard,qty,cm){const y=cmToYard(cm),n=Number(yard),q=Number(qty);if(!y||!Number.isFinite(n)||n<=0||!Number.isSafeInteger(q)||q<=0)return null;return {actualCm:n*90/q,standardYard:q*y,efficiency:q*y/n*100,target:amparTarget(n,cm)};}

export function lotStandardCost(lots,plan,cm){
    const y=cmToYard(cm);
    if(!y||!plan||plan.missing||!plan.rows.length)return null;
    let cost=0,qty=0,actualYard=0;
    for(const a of plan.rows){
        const l=lots.find(l=>l.id===a.id);
        if(!l||!(Number(l.yard)>0)||!(Number(l.qty)>0)||!Number.isFinite(Number(l.cost))||Number(l.cost)<0)return null;
        cost+=a.qty*y*Number(l.cost)/Number(l.yard);
        actualYard+=a.qty*Number(l.yard)/Number(l.qty);
        qty+=a.qty;
    }
    return {cost,qty,actualYard,actualCm:actualYard*90/qty,standardYard:qty*y};
}

export function legacyAmpar(cm,stored){
    if(cm!==undefined&&cm!==null&&cm!=='')return null;
    if(stored===undefined||stored===null||stored===''||typeof stored==='boolean')return null;
    const n=Number(stored);
    return Number.isFinite(n)&&n>0&&n<=91440?n:null;
}

export function legacyModelPlan(model){
    return {id:model.id,main:legacyAmpar(model.amparCm,model.yardPerModel),panel:legacyAmpar(model.combinationRecipe?.panelCm,model.combinationRecipe?.panelYard)};
}

export function applyLegacyAmparPlan(models,plans,unit){
    if(!['cm','yard'].includes(unit))throw Error('Pilih satuan data asal.');
    const byId=new Map(plans.map(p=>[p.id,p]));
    if(byId.size!==plans.length||plans.some(p=>!models.some(m=>m.id===p.id)))throw Error('Daftar model berubah. Buka ulang koreksi.');
    return models.map(m=>{
        const p=byId.get(m.id);
        if(!p)return m;
        const current=legacyModelPlan(m);
        if(current.main!==p.main||current.panel!==p.panel)throw Error('Data '+m.namaModel+' berubah. Buka ulang koreksi.');
        const cm=v=>unit==='cm'?v:v*90;
        const result={...m};
        if(p.main!==null){
            const n=cm(p.main);
            if(n>91440)throw Error('Ampar utama melebihi batas. Periksa satuan data asal.');
            result.amparCm=n;result.yardPerModel=cmToYard(n);
        }
        if(p.panel!==null){
            const n=cm(p.panel);
            if(n>91440)throw Error('Ampar panel melebihi batas. Periksa satuan data asal.');
            result.combinationRecipe={...m.combinationRecipe,panelCm:n,panelYard:cmToYard(n)};
        }
        return result;
    });
}

export function amparUsage(lengthCm,layers,extraCm=0,cmPerYard=90){
    const vals=[lengthCm,layers,extraCm,cmPerYard];
    if(vals.some(v=>v==null||v===''||typeof v==='boolean'||!Number.isFinite(Number(v))))return null;
    const [len,count,extra,basis]=vals.map(Number);
    if(len<=0||len>91440||!Number.isSafeInteger(count)||count<1||count>1000000||extra<0||extra>91440000||basis!==90)return null;
    const cm=len*count+extra,yard=Math.round(cm/basis*1000000)/1000000;
    if(yard<=0||yard>1000000)return null;
    return {cm,yard,lengthCm:len,layers:count,extraCm:extra,cmPerYard:basis};
}

export function cutOutput(lengthCm,qty,availableYard,measuredYard){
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
