function planAmparReconciliation({models,lots,batches,stocks,rows,cutoff,componentKey,calcCutCost,fail}){
 const round=v=>Math.round(v*1e6)/1e6;
 const int=v=>Number.isSafeInteger(v)&&v>=0;
 const validCm=v=>typeof v==='number'&&Number.isFinite(v)&&v>0&&v<=90000;
 const near=(a,b)=>Number.isFinite(a)&&Number.isFinite(b)&&Math.abs(a-b)<=0.000001;
 const modelMap=new Map(models.map(m=>[m.id,m])), patch=new Map(), keys=new Map();
 for(const r of rows){
  const m=modelMap.get(r.modelId);
  if(!m||m.archived||patch.has(r.modelId)||(!validCm(r.main)&&!validCm(r.panel))||(r.main!=null&&!validCm(r.main))||(r.panel!=null&&!validCm(r.panel)))fail(400,'Varian atau panjang ampar tidak valid.');
  if(r.panel!=null&&(!m.combinationRecipe||String(m.namaModel).trim().toLowerCase()==='syira'))fail(400,'Model tidak mempunyai panel.');
  patch.set(m.id,r);
  for(const role of ['main','panel'])if(r[role]!=null){const k=componentKey(m,role);if(keys.has(k)&&keys.get(k)!==r[role])fail(409,'Panjang panel bersama berbeda.');keys.set(k,r[role]);}
 }
 for(const m of models){if(m.archived||!m.combinationRecipe||String(m.namaModel).trim().toLowerCase()==='syira')continue;const k=componentKey(m,'panel');if(keys.has(k)&&!near(Number(patch.get(m.id)?.panel??m.combinationRecipe.panelCm),keys.get(k)))fail(409,'Pilih seluruh warna yang menggunakan panel bersama: '+m.namaModel+' '+m.ukuran);}
 const nextModels=models.map(m=>{const p=patch.get(m.id);return !p?m:{...m,...(p.main!=null?{amparCm:p.main,yardPerModel:p.main/90}:{}),...(p.panel!=null?{combinationRecipe:{...m.combinationRecipe,panelCm:p.panel,panelYard:p.panel/90}}:{})};});
 const stockMap=new Map(stocks.map(s=>[s.id,s])), stockDelta=new Map(), batchMap=new Map(), lotPlans=[],skips={finished:0,measured:0,legacy:0,corrected:0,newer:0,unchanged:0};
 const refs=new Map();
 for(const b of batches){if(b.status==='cancelled')continue;for(const [i,a] of (b.allocations||[]).entries()){if(!refs.has(a.lotId))refs.set(a.lotId,[]);refs.get(a.lotId).push({b,i,a});}}
 for(const l of lots){
  if(l.voided||!keys.has(l.key))continue;
  if(!Number.isFinite(l.createdMs)||l.createdMs>cutoff){skips.newer++;continue;}
  // During the temporary correction period, recompute against the current stored lot, not the original snapshot.
  const cm=keys.get(l.key), ms=l.measurement;
  if(ms?.measured===true){skips.measured++;continue;}
  if(ms?.method!=='output'||ms.measured!==false||!validCm(ms.lengthCm)||ms.cmPerYard!==90||ms.actualQty!==l.qty||!int(l.qty)||l.qty===0||!near(Number(l.yard),round(ms.lengthCm*l.qty/90))){skips.legacy++;continue;}
  const nextYard=round(cm*l.qty/90);
  if(near(nextYard,l.yard)&&near(cm,ms.lengthCm)){skips.unchanged++;continue;}
  const allocations=refs.get(l.id)||[];
  if(allocations.some(({b})=>b.status!=='reserved'||b.archived)){skips.finished++;continue;}
  if(!int(l.remaining)||!int(l.cost)||!int(l.costRemaining)||allocations.some(({a})=>!int(a.qty)||a.qty===0||!int(a.cost))||l.remaining+allocations.reduce((s,x)=>s+x.a.qty,0)!==l.qty||l.costRemaining+allocations.reduce((s,x)=>s+x.a.cost,0)!==l.cost)fail(409,'Saldo potongan dan alokasi tidak cocok: '+l.model+' '+l.size+' '+l.sourceCode);
  const stock=stockMap.get(l.sourceId);
  if(!stock||stock.userId!==l.userId||(stock.statusPemakaian==='selesai'&&stock.financialCompletionVersion!==2))fail(409,'Verifikasi sumber kain '+l.sourceCode+' terlebih dahulu.');
  // Keep original purchase unit cost. Use precise purchase basis when it agrees with the original lot.
  const expectedOld=calcCutCost(stock,l.yard),nextCost= Math.abs(expectedOld-l.cost)<=1?calcCutCost(stock,nextYard):Math.round(l.cost/l.yard*nextYard);
  if(!int(nextCost))fail(409,'Modal kain tidak valid.');
  let rem=l.qty,cost=nextCost;
  const ordered=[...allocations].sort((x,y)=>x.b.createdMs-y.b.createdMs||(x.b.batchSessionRow||0)-(y.b.batchSessionRow||0)||x.b.id.localeCompare(y.b.id)||x.i-y.i);
  for(const {b,i,a} of ordered){
   const c=a.qty===rem?cost:Math.floor(cost/rem*a.qty);rem-=a.qty;cost-=c;
   if(!batchMap.has(b.id))batchMap.set(b.id,{b,allocations:b.allocations.map(x=>({...x})),delta:0});
   const bp=batchMap.get(b.id);bp.allocations[i].cost=c;bp.delta+=c-a.cost;
  }
  if(rem!==l.remaining||!int(cost))fail(409,'Alokasi potongan tidak konsisten.');
  const estimatedQty=Math.floor(Number(ms.availableYard)*90/cm+1e-10);
  if(!int(estimatedQty))fail(409,'Riwayat pengukuran tidak valid.');
  const measurement={...ms,lengthCm:cm,yard:nextYard,cm:nextYard*90,estimatedQty,delta:l.qty-estimatedQty};
  lotPlans.push({l,nextYard,nextCost,costRemaining:cost,measurement,deltaYard:round(nextYard-l.yard),deltaCost:nextCost-l.cost});
  stockDelta.set(l.sourceId,round((stockDelta.get(l.sourceId)||0)+nextYard-l.yard));
 }
 const stockPlans=[...stockDelta].map(([id,delta])=>{const stock=stockMap.get(id),old=Number(stock.sisaYard),max=Number(stock.jumlahBeliYard),next=round(old-delta);if(!Number.isFinite(old)||!Number.isFinite(max)||next<0||next>max+1e-6)fail(409,'Saldo kain tidak mencukupi untuk koreksi '+(stock.kodeKain||id)+'. Periksa saldo fisik.');return {stock,next:Math.min(next,max),delta};});
 const batchPlans=[...batchMap.values()].map(p=>{const materialCost=p.b.materialCost+p.delta;if(!int(p.b.materialCost)||!int(materialCost)||materialCost<p.allocations.reduce((s,a)=>s+a.cost,0))fail(409,'Modal batch tidak konsisten.');return {...p,materialCost};});
 if(lotPlans.length*2+stockPlans.length+batchPlans.length+4>450)fail(409,'Terlalu banyak catatan. Koreksi per ukuran.');
 return {nextModels,lotPlans,stockPlans,batchPlans,skips,summary:{variants:patch.size,lots:lotPlans.length,batches:batchPlans.length,sources:stockPlans.length,deltaYard:round(lotPlans.reduce((s,p)=>s+p.deltaYard,0)),deltaCost:lotPlans.reduce((s,p)=>s+p.deltaCost,0),skips}};
}
module.exports={planAmparReconciliation};
