export function activeRecord(item){
    if(!item||item.isDeleted===true||item.deleted===true||item.archived===true||item.deletedAt||item.active===false||item.isActive===false)return false;
    return !['deleted','dihapus','arsip','archived','inactive','nonaktif'].includes(String(item.status||item.statusData||item.statusProses||'').trim().toLowerCase());
}

export function priceModelName(value){return String(value??'').trim().replace(/\s+/g,' ').toLocaleLowerCase('id-ID');}

export function activePriceProducts(products,models,userId,hiddenNames=[]){
    const hidden=new Set((hiddenNames||[]).map(priceModelName));
    const activeIds=new Set((models||[]).filter(m=>activeRecord(m)&&m.id!=null&&String(m.id).trim()!==''&&priceModelName(m.namaModel)&&!hidden.has(priceModelName(m.namaModel))).map(m=>String(m.id)));
    return (products||[]).filter(p=>{
        if(!activeRecord(p)||!p.docId||(p.userId&&p.userId!==userId))return false;
        const id=p.model_id||p.modelId;
        return id!=null&&String(id).trim()!==''&&activeIds.has(String(id));
    });
}
