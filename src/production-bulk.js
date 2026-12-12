export function bulkCutGroups(models, parts, keyFor, normalize) {
    const groups=new Map(), seen=new Set();
    for(const m of models) for(const part of parts){
        const r=m.combinationRecipe;if(!r)continue;
        const key=keyFor(m,part);if(seen.has(key))continue;seen.add(key);
        const fabric=part==='main'?r.mainFabric:r.panelFabric,color=part==='main'?m.warna:r.panelColor;
        const groupKey=JSON.stringify([normalize(fabric),normalize(color)]);
        if(!groups.has(groupKey))groups.set(groupKey,{id:groupKey,fabric,color,components:[]});
        groups.get(groupKey).components.push({modelId:m.id,role:part,key,label:[m.namaModel,part==='main'?m.warna:r.panelName+' '+r.panelColor,m.ukuran].join(' — ')});
    }
    return [...groups.values()];
}
export function bulkCutCandidates(groups, picked, fabric, queued, available, keyOfRow, normalize) {
    const rows=[], seen=new Set(queued.map(r=>JSON.stringify([r.fabricId,keyOfRow(r)])));
    for(const g of groups) for(const fid of picked[g.id]||[]){
        const stock=fabric.find(f=>f.id===fid);
        if(!stock||normalize(stock.namaKain)!==normalize(g.fabric)||normalize(stock.warna)!==normalize(g.color)||available(stock)<=0)continue;
        for(const c of g.components){
            const pair=JSON.stringify([fid,c.key]);if(seen.has(pair))continue;
            seen.add(pair);rows.push({modelId:c.modelId,role:c.role,fabricId:fid});
        }
    }
    return rows;
}
