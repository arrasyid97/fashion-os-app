function norm(v){return String(v??'').normalize('NFKC').trim().replace(/\s+/g,' ').toLocaleLowerCase('id-ID');}

function key(name,color,size){return JSON.stringify([norm(name),norm(color),norm(size)]);}

function active(m){return !!m&&!(m.isDeleted===true||m.deleted===true||m.archived===true||m.deletedAt||m.active===false||m.isActive===false||['deleted','dihapus','arsip','archived','inactive','nonaktif'].includes(norm(m.status||m.statusData)));}

function fail(status,message){const e=new Error(message);e.status=status;throw e;}

function catalog(models,products){
    const byId=new Map(),byKey=new Map(),seen=new Set();
    const valid=(models||[]).filter(m=>active(m)&&typeof m.id==='string'&&m.id&&norm(m.namaModel)&&norm(m.warna)&&norm(m.ukuran));
    const masterById=new Map(valid.map(m=>[m.id,m]));
    for(const p of products||[]){
        const mid=String(p.model_id||p.modelId||''),m=masterById.get(mid);
        const k=key(m?.namaModel||p.product_name||p.nama,m?.warna||p.color||p.warna,m?.ukuran||p.variant||p.varian||p.ukuran);
        const info={id:String(p.id||p.docId||''),sku:String(p.sku||''),hpp:Number(p.hpp)||0,stock:Number(p.physical_stock??p.stokFisik)||0};
        if(mid){if(!byId.has(mid))byId.set(mid,[]);byId.get(mid).push(info);}
        if(!byKey.has(k))byKey.set(k,[]);byKey.get(k).push(info);
    }
    const rows=[];
    for(const m of valid){
        const k=key(m.namaModel,m.warna,m.ukuran);
        if(seen.has(k))continue;seen.add(k);
        const existing=[...new Map([...(byId.get(m.id)||[]),...(byKey.get(k)||[])].map(p=>[p.id,p])).values()];
        rows.push({modelId:m.id,name:String(m.namaModel).trim(),color:String(m.warna).trim(),size:String(m.ukuran).trim(),existing});
    }
    return rows.sort((a,b)=>a.name.localeCompare(b.name,'id')||a.color.localeCompare(b.color,'id')||a.size.localeCompare(b.size,'id',{numeric:true}));
}

function planRegistration(models,products,rows){
    if(!Array.isArray(rows)||rows.length<1||rows.length>60)fail(400,'Pilih 1–60 varian dalam satu sesi.');
    const available=new Map(catalog(models,products).map(r=>[r.modelId,r])),seen=new Set(),planned=[];
    for(const r of rows){
        const v=available.get(r?.modelId);
        if(!v)fail(409,'Model sudah berubah atau tidak aktif. Muat ulang daftar.');
        if(seen.has(v.modelId))fail(400,'Varian yang sama dipilih dua kali.');
        seen.add(v.modelId);
        const hpp=Number(r.hpp);
        if(r.hpp==null||r.hpp===''||typeof r.hpp==='boolean'||!Number.isSafeInteger(hpp)||hpp<1||hpp>1000000000)fail(400,'HPP harus berupa angka rupiah bulat lebih dari nol.');
        if(v.existing.length)fail(409,v.name+' — '+v.color+' — '+v.size+' sudah ada di inventaris. Muat ulang daftar; tidak ada produk baru yang disimpan.');
        planned.push({...v,hpp});
    }
    return planned;
}

function subscribed(row,now){
    const key=row.subscriptionStatus==='trial'?'trialEndDate':row.subscriptionStatus==='active'?'subscriptionEndDate':null;
    const value=key&&row[key];
    return !!value&&(value.toMillis?value.toMillis():value.seconds?value.seconds*1000:new Date(value).getTime())>now;
}
async function inventoryRegistration({db,userId,input,now=new Date()}){
    const settings=db.collection('settings').doc(userId),profile=db.collection('users').doc(userId);
    const productQuery=db.collection('products').where('userId','==',userId);
    if(input.action==='list'){
        const [s,p]=await Promise.all([settings.get(),productQuery.get()]);
        return {rows:catalog(s.data()?.modelProduk||[],p.docs.map(d=>({...d.data(),id:d.id})))};
    }
    if(input.action!=='create')fail(400,'Tindakan tidak valid.');
    if(typeof input.operationId!=='string'||!/^[a-zA-Z0-9_-]{10,80}$/.test(input.operationId))fail(400,'ID operasi tidak valid.');
    const lock=db.collection('inventory_registration').doc(userId);
    const op=lock.collection('operations').doc(input.operationId);
    const fingerprint=JSON.stringify(input.rows);
    return db.runTransaction(async tx=>{
        const [prior,l,s,u,p]=await Promise.all([tx.get(op),tx.get(lock),tx.get(settings),tx.get(profile),tx.get(productQuery)]);
        if(prior.exists){
            if(prior.data().fingerprint!==fingerprint)fail(409,'ID operasi sudah digunakan untuk data berbeda.');
            return prior.data().result;
        }
        if(!u.exists||!subscribed(u.data(),now.getTime()))fail(403,'Langganan aktif diperlukan.');
        const master=s.data()||{};
        const planned=planRegistration(master.modelProduk||[],p.docs.map(d=>({...d.data(),id:d.id})),input.rows);
        const channels=[...new Set((Array.isArray(master.marketplaces)?master.marketplaces:[]).filter(c=>active(c)&&typeof c.id==='string'&&c.id&&!c.id.includes('/')).map(c=>c.id))];
        if(planned.length*(1+channels.length)>440)fail(400,'Terlalu banyak varian dan toko dalam satu sesi. Kurangi jumlah pilihan.');
        const created=[];
        for(const v of planned){
            const ref=db.collection('products').doc();
            const sku='FO-'+ref.id.toUpperCase();
            const data={id:ref.id,product_name:v.name,model_id:v.modelId,color:v.color,variant:v.size,physical_stock:0,hpp:v.hpp,userId,sku};
            tx.set(ref,data);
            for(const mid of channels)tx.set(db.collection('product_prices').doc(ref.id+'-'+mid),{product_id:ref.id,product_sku:sku,marketplace_id:mid,price:0,userId});
            created.push({docId:ref.id,sku,nama:v.name,model_id:v.modelId,warna:v.color,varian:v.size,stokFisik:0,hpp:v.hpp,hargaJual:Object.fromEntries(channels.map(mid=>[mid,0])),stokAlokasi:{},userId});
        }
        const result={created};
        tx.set(lock,{userId,version:Number(l.data()?.version||0)+1,updatedMs:now.getTime()},{merge:true});
        tx.set(op,{fingerprint,result,createdMs:now.getTime()});
        return result;
    });
}
module.exports={catalog,planRegistration,inventoryRegistration};
