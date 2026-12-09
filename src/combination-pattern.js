export function patternNormalize(value){return String(value??'').trim().replace(/\s+/g,' ').toLocaleLowerCase('id-ID')}

export function basePattern(name){const slug=String(name??'').normalize('NFKD').replace(/[\u0300-\u036f]/g,'').toUpperCase().replace(/[^A-Z0-9]+/g,'-').replace(/^-+|-+$/g,'').slice(0,65).replace(/-+$/g,'');return patternNormalize(name)?(slug||'MODEL')+'-V1':''}

export function knownPatterns(name,size,models){return [...new Map((models||[]).filter(m=>patternNormalize(m.namaModel)===patternNormalize(name)&&(!size||patternNormalize(m.ukuran)===patternNormalize(size))).map(m=>String(m.combinationRecipe?.pattern||'').trim()).filter(Boolean).map(p=>[patternNormalize(p),p])).values()]}

export function resolvePattern(name,size,models,manual=''){
    const bySize=knownPatterns(name,size,models),all=knownPatterns(name,'',models),custom=String(manual||'').trim();
    if(bySize.length>1)throw new Error('Kode pola lama untuk ukuran '+size+' berbeda-beda. Periksa Spesifikasi Model Kombinasi terlebih dahulu.');
    if(bySize.length){
        if(custom&&patternNormalize(custom)!==patternNormalize(bySize[0]))throw new Error('Ukuran '+size+' sudah memakai kode '+bySize[0]+'. Gunakan kode lama atau atur perubahan versi secara terpisah.');
        return bySize[0];
    }
    if(custom)return custom;
    return all.length===1?all[0]:basePattern(name);
}

export function nextPattern(name,current,models){
    const value=String(current||basePattern(name)).trim();
    const match=value.match(/^(.*)-V(\d+)$/i);
    const stem=(match?match[1]:value).slice(0,65);
    const versions=[value,...knownPatterns(name,'',models)].map(p=>p.match(/^(.*)-V(\d+)$/i)).filter(m=>m&&patternNormalize(m[1])===patternNormalize(stem)).map(m=>Number(m[2])).filter(n=>Number.isSafeInteger(n)&&n>=1&&n<1000000);
    return stem+'-V'+(Math.max(1,...versions)+1);
}

export function patternSizeLabel(pattern,size){return [String(pattern||'').trim(),String(size||'').trim().toUpperCase()].filter(Boolean).join('-')}
