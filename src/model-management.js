export function modelNorm(v){return String(v??'').trim().replace(/\s+/g,' ').toLocaleLowerCase('id-ID')}

export function modelKey(m){return JSON.stringify([m.namaModel,m.warna,m.ukuran].map(modelNorm))}

export function activeModel(m){return !!(m&&m.id&&modelNorm(m.namaModel)&&!m.isDeleted&&!m.deleted&&!m.archived&&!m.deletedAt&&!['deleted','dihapus','arsip','archived'].includes(modelNorm(m.status||m.statusData||m.statusProses)))}

export function modelScope(rows,name,color,size){return rows.filter(m=>activeModel(m)&&modelNorm(m.namaModel)===modelNorm(name)&&(!color||modelNorm(m.warna)===modelNorm(color))&&(!size||modelNorm(m.ukuran)===modelNorm(size)))}

export function ratePatch(input){const out={};for(const k of ['hargaMaklun','hargaJahit','hargaCutting','biayaProsesLainnya']){const v=input[k];if(v==null||String(v).trim()==='')continue;const n=parseModelRate(v);if(typeof v==='boolean'||!Number.isSafeInteger(n)||n<0||n>1000000000)throw Error('Biaya harus berupa rupiah bulat 0–1 miliar.');out[k]=n;}return out;}

export function applyRatePatch(rows,targets,patch){const clean=ratePatch(patch);if(!targets.length||!Object.keys(clean).length)throw Error('Pilih varian dan isi biaya baru.');const ids=new Set(targets.map(m=>m.id));if(ids.size!==targets.length)throw Error('ID varian ganda.');for(const old of targets){const matches=rows.filter(m=>m.id===old.id);const now=matches[0];if(matches.length!==1||!activeModel(now)||modelKey(now)!==modelKey(old)||Object.keys(clean).some(k=>now[k]!==old[k]))throw Error('Data varian berubah. Muat ulang dan periksa kembali.');}return rows.map(m=>ids.has(m.id)?{...m,...clean}:m);}

// SYIRA is an explicitly confirmed single-fabric model. Preserve legacy records,
// but do not treat a leftover recipe as an active specification or copy it.
export function allowsAdditionalComponents(m){return modelNorm(m?.namaModel)!=='syira';}
export function hasCombinationRecipe(m){return allowsAdditionalComponents(m)&&!!m?.combinationRecipe;}

export function templateStamp(m){const r=m.combinationRecipe;return JSON.stringify([m.id,modelKey(m),m.amparCm,m.yardPerModel,m.hargaMaklun,m.hargaJahit,m.hargaCutting,m.biayaProsesLainnya,r?['pattern','mainFabric','panelName','panelFabric','panelColor','panelCm','panelYard'].map(k=>r[k]):null]);}

export function sizeTemplate(m,size){const same=modelNorm(m.ukuran)===modelNorm(size);return {ukuran:size,sourceId:m.id,sourceStamp:templateStamp(m),amparCm:same?m.amparCm??'':'',panelCm:same&&hasCombinationRecipe(m)?m.combinationRecipe?.panelCm??'':'',hargaMaklun:m.hargaMaklun??0,hargaJahit:m.hargaJahit??0,hargaCutting:m.hargaCutting??0,biayaProsesLainnya:m.biayaProsesLainnya??0};}

export function buildExistingVariants(rows,name,colorInput,sizeRows,resolvePattern){
 const clean=v=>String(v??'').trim().replace(/\s+/g,' ');
 const colors=[...new Map(colorInput.map(clean).filter(Boolean).map(c=>[modelNorm(c),c])).values()];
 if(!colors.length||colors.some(c=>c.length>80)||!sizeRows.length||colors.length*sizeRows.length>200)throw Error('Pilih warna dan ukuran. Maksimal 200 kombinasi per simpan.');
 const group=modelScope(rows,name,'','');if(!group.length)throw Error('Model tidak ditemukan.');
 const seen=new Set(),known=new Set(rows.map(modelKey)),fresh=[];let skipped=0;
 const cm=v=>{const n=Number(v);if(v==null||v===''||typeof v==='boolean'||!Number.isFinite(n)||n<=0||n>90000)throw Error('Isi ampar dalam cm lebih dari 0.');return n;};
 for(const row of sizeRows){
   const size=clean(row.ukuran),key=modelNorm(size);if(!size||size.length>40||seen.has(key))throw Error('Ukuran kosong, terlalu panjang atau ganda.');seen.add(key);
   const missing=colors.filter(warna=>!known.has(modelKey({namaModel:group[0].namaModel,warna,ukuran:size})));skipped+=colors.length-missing.length;if(!missing.length)continue;
   const source=group.find(m=>m.id===row.sourceId);if(!source||templateStamp(source)!==row.sourceStamp)throw Error('Acuan ukuran '+size+' berubah. Pilih ulang acuan.');
   const sameSize=group.filter(m=>modelNorm(m.ukuran)===key);if(sameSize.length&&!sameSize.some(m=>m.id===source.id))throw Error('Gunakan acuan dari ukuran '+size+' yang sudah terdaftar.');
   const rates=ratePatch(row);if(Object.keys(rates).length!==4)throw Error('Lengkapi empat tarif biaya ukuran '+size+'.');
   const amparCm=cm(row.amparCm);let combinationRecipe;
   if(hasCombinationRecipe(source)){
     const r=source.combinationRecipe,panelCm=cm(row.panelCm);
     const fields=['mainFabric','panelName','panelFabric','panelColor'];if(fields.some(k=>!clean(r[k])))throw Error('Spesifikasi kombinasi acuan belum lengkap.');
     const pattern=resolvePattern(group[0].namaModel,size,rows,modelNorm(source.ukuran)===key?r.pattern:'');
     if(!pattern)throw Error('Kode pola tidak tersedia.');
     combinationRecipe={pattern,...Object.fromEntries(fields.map(k=>[k,r[k]])),panelCm,panelYard:panelCm/90};
   }
   for(const warna of missing)fresh.push({namaModel:group[0].namaModel,warna,ukuran:sameSize[0]?.ukuran||size,amparCm,yardPerModel:amparCm/90,...rates,...(combinationRecipe?{combinationRecipe}:{})});
 }
 return {fresh,skipped,total:colors.length*sizeRows.length};
}

export function scopedRecipeTarget(rows,name,id){if(!modelNorm(name)||!id)return undefined;const matches=modelScope(rows,name,'','').filter(m=>m.id===id);return matches.length===1?matches[0]:undefined;}

export function scopedRecipePending(rows,name,body){return !body||(body.action==='recipe'&&!!scopedRecipeTarget(rows,name,body.modelId)&&allowsAdditionalComponents(scopedRecipeTarget(rows,name,body.modelId)));}

export function amparPatch(input){
 const out={};for(const k of ['main','panel']){const v=input?.[k];if(v==null||String(v).trim()==='')continue;const n=parseModelRate(v);if(typeof v==='boolean'||!Number.isFinite(n)||n<=0||n>90000)throw Error('Panjang ampar harus lebih dari 0 dan maksimal 90.000 cm.');out[k]=n;}return out;
}
function panelPoolKey(m){const r=m.combinationRecipe;return JSON.stringify([m.namaModel,m.ukuran,r.pattern,r.panelName,r.panelFabric,r.panelColor].map(modelNorm));}
// Compare only fields being edited; map field ordering and unrelated recipe/rate edits are irrelevant.
function sameAmparPair(cm,yard,oldCm,oldYard,target){
 const eq=(a,b)=>a==null||a===''?b==null||b==='':b!=null&&b!==''&&Number(a)===Number(b);
 return (eq(cm,oldCm)&&eq(yard,oldYard))||(eq(cm,target)&&eq(yard,target/90));
}
export function verifyAmparPatch(rows,targets,bySize){
 for(const old of targets){
   const p=amparPatch(bySize[modelNorm(old.ukuran)]);
   if(!Object.keys(p).length)continue;
   const hits=rows.filter(m=>m.id===old.id),m=hits[0];
   if(hits.length!==1||!activeModel(m)||modelKey(m)!==modelKey(old))throw Error('Varian tidak ditemukan saat verifikasi server.');
   if(p.main!=null&&(Number(m.amparCm)!==p.main||Number(m.yardPerModel)!==p.main/90))throw Error('Ampar utama belum sesuai di server: '+m.warna+' '+m.ukuran+'.');
   if(p.panel!=null&&(!hasCombinationRecipe(m)||Number(m.combinationRecipe.panelCm)!==p.panel||Number(m.combinationRecipe.panelYard)!==p.panel/90))throw Error('Ampar panel belum sesuai di server: '+m.warna+' '+m.ukuran+'.');
 }
 return true;
}
export function applyAmparPatch(rows,targets,bySize){
 const ids=new Set(targets.map(m=>m.id));if(!ids.size||ids.size!==targets.length)throw Error('Pilih varian yang valid.');
 const patches=new Map();for(const old of targets){const p=amparPatch(bySize[modelNorm(old.ukuran)]);if(!Object.keys(p).length)continue;const hits=rows.filter(m=>m.id===old.id),m=hits[0];if(hits.length!==1||!activeModel(m)||modelKey(m)!==modelKey(old)||(p.main!=null&&!sameAmparPair(m.amparCm,m.yardPerModel,old.amparCm,old.yardPerModel,p.main))||(p.panel!=null&&(!hasCombinationRecipe(m)||!hasCombinationRecipe(old)||panelPoolKey(m)!==panelPoolKey(old)||!sameAmparPair(m.combinationRecipe.panelCm,m.combinationRecipe.panelYard,old.combinationRecipe.panelCm,old.combinationRecipe.panelYard,p.panel))))throw Error('Spesifikasi varian berubah. Muat ulang dan periksa kembali.');if(p.panel!=null&&!hasCombinationRecipe(m))throw Error('Ampar panel hanya untuk model kombinasi.');patches.set(m.id,p);}
 if(!patches.size)throw Error('Isi panjang ampar baru untuk ukuran yang dipilih.');
 // Shared panels must keep one standard length across all compatible body colors.
 for(const m of rows){const p=patches.get(m.id);if(p?.panel==null)continue;for(const peer of rows.filter(x=>activeModel(x)&&hasCombinationRecipe(x)&&panelPoolKey(x)===panelPoolKey(m))){const v=patches.get(peer.id)?.panel??peer.combinationRecipe.panelCm;if(Number(v)!==p.panel)throw Error('Panel bersama '+m.namaModel+' '+m.ukuran+': pilih seluruh warna badan yang memakai pola panel ini agar panjangnya tetap sama.');}}
 return rows.map(m=>{const p=patches.get(m.id);if(!p)return m;return {...m,...(p.main!=null?{amparCm:p.main,yardPerModel:p.main/90}:{}),...(p.panel!=null?{combinationRecipe:{...m.combinationRecipe,panelCm:p.panel,panelYard:p.panel/90}}:{})};});
}

// Tarif selalu per pcs. Titik hanya boleh memisahkan ribuan rupiah.
export function parseModelRate(value){
 const raw=String(value??'').trim();
 if(!/^(?:\d+|\d{1,3}(?:\.\d{3})+)$/.test(raw))throw Error('Isi rupiah bulat, misalnya 15000 atau 15.000.');
 const amount=Number(raw.replace(/\./g,''));
 if(!Number.isSafeInteger(amount)||amount>1000000000)throw Error('Biaya maksimal Rp 1.000.000.000 per pcs.');
 return amount;
}

export function rateEditPlan(snapshot,edited,scopes){
 const source=snapshot.find(m=>m.id===edited.id);
 if(!source||!activeModel(source))throw Error('Buka kembali varian yang akan diedit.');
 const plans=[];
 for(const key of ['hargaCutting','biayaProsesLainnya']){
  const scope=scopes[key];
  if(!['one','size','all'].includes(scope))throw Error('Pilih cakupan tarif.');
  if(scope==='one'&&edited[key]===source[key])continue;
  if(scope==='size'&&(!modelNorm(source.ukuran)||modelNorm(source.ukuran)!==modelNorm(edited.ukuran)))throw Error('Simpan perubahan ukuran terlebih dahulu sebelum menerapkan tarif per ukuran.');
  const value=parseModelRate(edited[key]);
  const targets=scope==='one'?[source]:modelScope(snapshot,source.namaModel,'',scope==='size'?source.ukuran:'');
  plans.push({key,value,targets});
 }
 return plans;
}

export function applyRatePlans(rows,plans){
 return plans.reduce((live,{targets,key,value})=>applyRatePatch(live,targets,{[key]:value}),rows);
}

export function verifyRatePlans(rows,plans){
 for(const {targets,key,value} of plans){
  for(const old of targets){
   const matches=rows.filter(m=>m.id===old.id);
   if(matches.length!==1||matches[0][key]!==value)throw Error('Tarif terbaru berbeda dari angka yang disimpan. Buka ulang model sebelum mengedit lagi.');
  }
 }
}

export function newSizeTemplate(candidates,size){
 const row=sizeTemplate(candidates[0],size);
 const rates=new Set(candidates.map(m=>m.biayaProsesLainnya));
 if(rates.size!==1||candidates[0].biayaProsesLainnya==null)row.biayaProsesLainnya='';
 return row;
}
