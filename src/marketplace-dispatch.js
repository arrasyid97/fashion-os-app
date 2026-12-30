export const dispatchText = value => String(value ?? '').trim();
export const dispatchKey = value => dispatchText(value).normalize('NFKC').toLowerCase().replace(/[^a-z0-9]/g, '');
export const dispatchPlatform = value => /shopee/i.test(value || '') ? 'shopee' : /tiktok|tokopedia/i.test(value || '') ? 'tiktok' : '';

export function dispatchColor(value) {
    const key = dispatchKey(value);
    return ({ black: 'hitam', brokenwhite: 'bw', putihbw: 'bw', white: 'putih', cokelat: 'coklat' })[key] || key;
}

export function dispatchSize(value) {
    const text = dispatchText(value).toLowerCase();
    const numbered = text.match(/\bno\.?\s*(\d+)/);
    if (numbered) return 'no' + Number(numbered[1]);
    if (/plus\s*size/.test(text)) return 'plussize';
    if (/all\s*size/.test(text)) return 'allsize';
    const adult = text.replace(/dewasa|adult/g, '').replace(/\s/g, '');
    if (/^(xxxl|xxl|xl|xs|s|m|l)$/.test(adult)) return adult;
    return dispatchKey(value);
}

const COLUMNS = {
    shopee: {
        orderId: ['No. Pesanan', 'ID Pesanan'], status: ['Status Pesanan'], sku: ['Nomor Referensi SKU', 'Seller SKU', 'SKU'],
        variation: ['Nama Variasi'], skuId: ['ID SKU','SKU ID'], qty: ['Jumlah'], tracking: ['No. Resi','Nomor Resi'], package: ['ID Paket'],
        name: ['Nama Produk'], unitPrice: ['Harga Setelah Diskon', 'Harga Satuan Setelah Diskon','Harga Jual Satuan'], lineRevenue:['Omzet Produk'], productId:['ID Produk','Product ID'], created: ['Waktu Pesanan Dibuat','Tanggal Pesanan'], cancelled: ['Status Pembatalan/ Pengembalian','Status Retur/Batal']
    },
    tiktok: {
        orderId: ['Order ID','ID Pesanan'], status: ['Order Status','Status Pesanan'], sku: ['Seller SKU','SKU'], skuId: ['SKU ID','ID SKU'],
        variation: ['Variation','Nama Variasi'], qty: ['Quantity','Jumlah'], tracking: ['Tracking ID','Nomor Resi'], package: ['Package ID','ID Paket'],
        name: ['Product Name','Nama Produk'], created: ['Created Time','Tanggal Pesanan'], cancelled: ['Cancelation/Return Type', 'Cancellation/Return Type','Status Retur/Batal'], unitPrice:['Harga Jual Satuan'], lineRevenue:['SKU Subtotal After Discount','Subtotal SKU Setelah Diskon','Omzet Produk'], productId:['Product ID','ID Produk']
    }
};
const SHIPPABLE = new Set(['perludikirim', 'toship', 'awaitingshipment', 'awaitingcollection', 'menunggupengambilan', 'readytoship', 'siapdikirim', 'dikirim', 'terkirim', 'shipped', 'delivered', 'completed', 'selesai', 'intransit', 'dalampengiriman']);

const BUYER_COLUMNS={buyerId:['ID Pembeli','Buyer ID','Buyer User ID'],buyerName:['Username Pembeli','Buyer Username','Buyer User Name','Nama Pengguna Pembeli','Kode Pembeli']};
function readBuyer(order,row,c){
    const id=dispatchText(row[c.buyerId]),name=dispatchText(row[c.buyerName]);
    const value=(id||name).normalize('NFKC').toLowerCase();
    if(!value||value.length>100||!/^@?[a-z0-9_.-]+$/.test(value)||!/[a-z0-9]/.test(value)||/^(?:0+|hidden|unknown|anonymous|na|null|none|undefined|guest|anonim|disamarkan|xxx+)$/.test(value)||order.ambiguousBuyer)return;
    if(id&&typeof row[c.buyerId]==='number'&&!Number.isSafeInteger(row[c.buyerId]))return;
    const buyer=(id?'id:':'user:')+value.replace(/^@/,'');
    if(order.buyer&&order.buyer!==buyer){order.ambiguousBuyer=true;delete order.buyer;}
    else order.buyer=buyer;
}
function headerMap(row, platform) {
    const keyToIndex = new Map(row.map((value, index) => [dispatchKey(value), index]));
    return Object.fromEntries(Object.entries({...COLUMNS[platform],...BUYER_COLUMNS}).map(([field, aliases]) =>
        [field, aliases.map(dispatchKey).map(key => keyToIndex.get(key)).find(index => index !== undefined)]
    ));
}

const SIMPLE_COLUMNS={orderId:['No Pesanan','ID Pesanan','Order ID'],sku:['SKU','Seller SKU','Nomor Referensi SKU'],color:['Warna','Color'],size:['Ukuran','Size'],qty:['Qty','Jumlah','Quantity']};
const SIMPLE_OPTIONAL={...BUYER_COLUMNS,created:['Tanggal Pesanan','Waktu Pesanan Dibuat']};
function simpleHeader(row){const m=new Map(row.map((v,i)=>[dispatchKey(v),i]));return Object.fromEntries(Object.entries({...SIMPLE_COLUMNS,...SIMPLE_OPTIONAL}).map(([k,a])=>[k,a.map(dispatchKey).map(v=>m.get(v)).find(i=>i!==undefined)]));}
const TEMPLATE_MARKERS={fashionosshopee:'shopee',fashionostiktok:'tiktok'};
const templateMarker=table=>TEMPLATE_MARKERS[dispatchKey(table[0]?.[0])]||'';
export function findDispatchSheets(workbook, XLSX, platform) {
    if (!COLUMNS[platform]) throw new Error('Platform impor tidak dikenal.');
    const sheets=(workbook.SheetNames||[]).map(name=>({name,table:XLSX.utils.sheet_to_json(workbook.Sheets[name],{header:1,defval:'',raw:true})}));
    const template=sheets.some(s=>templateMarker(s.table));
    const result=[];
    for(const {name,table} of sheets){
        const marker=templateMarker(table);
        if(template&&marker!==platform)continue;
        const simpleIndex=table.slice(0,20).findIndex(row=>{
            const c=simpleHeader(row);
            return Object.keys(SIMPLE_COLUMNS).every(k=>c[k]!==undefined)&&row.every((v,i)=>!dispatchText(v)||Object.values(c).includes(i));
        });
        if(!marker&&simpleIndex>=0){result.push({name,table,headerIndex:simpleIndex,columns:simpleHeader(table[simpleIndex]),simple:true});continue;}
        const headerIndex=table.slice(0,20).findIndex(row=>{
            const map=headerMap(row,platform);
            return ['orderId','status','sku','qty','variation'].every(field=>map[field]!==undefined);
        });
        if(headerIndex<0){
            if(marker===platform)throw Error('Judul kolom template Fashion OS tidak lengkap. Gunakan judul asli pada baris 3.');
            continue;
        }
        const columns=headerMap(table[headerIndex],platform);
        if(marker&&(!['created','cancelled','productId','skuId','unitPrice','lineRevenue'].every(k=>columns[k]!==undefined)))throw Error('Kolom template Fashion OS berubah atau hilang. Gunakan template asli.');
        result.push({name,table,headerIndex,columns,standard:!!marker});
    }
    if(template&&!result.length)throw Error('Tidak ada tab template '+(platform==='shopee'?'Shopee':'TikTok')+' dalam file. Pilih halaman impor yang sesuai.');
    if(!result.length){
        const other=platform==='shopee'?'tiktok':'shopee';
        const wrongPlatform=sheets.some(({table})=>table.slice(0,20).some(row=>{const m=headerMap(row,other);return m.orderId!==undefined&&m.sku!==undefined&&m.qty!==undefined;}));
        throw Error(wrongPlatform?'File ini memakai format '+(other==='shopee'?'Shopee':'TikTok')+'. Buka halaman impor yang sesuai.':'Kolom ID pesanan, status, SKU, variasi, dan jumlah tidak ditemukan. Gunakan file ekspor asli atau template Fashion OS.');
    }
    return result;
}

export function dispatchOrderDate(value){
    if(value===null||value===undefined||dispatchText(value)==='')return '';
    const raw=dispatchText(value);
    if(typeof value==='number'||/^\d{5}(?:\.\d+)?$/.test(raw)){
        const serial=Number(value);
        if(!Number.isFinite(serial)||serial<30000||serial>80000)return '';
        return new Date(Date.UTC(1899,11,30)+Math.floor(serial)*86400000).toISOString().slice(0,10);
    }
    let m=raw.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})(?:$|[ T])/);
    let y,mo,d;
    if(m){[,y,mo,d]=m;}
    else{m=raw.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})(?:$|[ T])/);if(!m)return '';[,d,mo,y]=m;}
    const key=y+'-'+mo.padStart(2,'0')+'-'+d.padStart(2,'0');
    const dt=new Date(key+'T00:00:00Z');
    return Number.isNaN(dt.getTime())||dt.toISOString().slice(0,10)!==key?'':key;
}

// This is line-level product revenue after product discount, before order-wide vouchers/fees.
// Never use the repeated order-level total payment as a SKU price.
export function dispatchUnitPrice(value) {
    if(value===null||value===undefined||String(value).trim()==='') return null;
    if(typeof value==='number') return Number.isSafeInteger(value)&&value>=0?value:null;
    const raw=String(value).trim().replace(/^Rp\s*/i,'');
    const normalized=/^\d{1,3}(?:\.\d{3})+$/.test(raw)?raw.replace(/\./g,''):/^\d{1,3}(?:,\d{3})+$/.test(raw)?raw.replace(/,/g,''):raw;
    return /^\d+$/.test(normalized)&&Number.isSafeInteger(Number(normalized))?Number(normalized):null;
}
export function pastedDispatchSheet(source,platform){
    const lines=source.replace(/\r\n?/g,'\n').split('\n');
    const table=[];
    const markdown=lines.find(x=>x.trim())?.trim().startsWith('|')&&!source.includes('\t');
    for(const line of lines){
        if(!line.trim())continue;
        const row=markdown?line.trim().replace(/^\||\|$/g,'').split('|').map(v=>v.trim().replace(/^\*\*(.*?)\*\*$/,'$1')):line.split('\t').map(v=>v.trim());
        while(row.length&&!row[row.length-1])row.pop();
        if(!row.length||markdown&&row.every(v=>/^:?-+:?$/.test(v)))continue;
        table.push(row);
    }
    if(!table.length)throw Error('Tempel tabel pesanan terlebih dahulu.');
    const h=table[0].map(dispatchKey);
    if(h.length===5&&h[0]==='nopesanan'&&h[1]==='sku'&&h[2]==='warna'&&!h[3]&&h[4]==='qty')table[0][3]='Ukuran';
    if(/^\d{6}[a-z0-9_-]+$/i.test(table[0][0])&&table[0].length===5)table.unshift(['No Pesanan','SKU','Warna','Ukuran','Qty']);
    const sheet=findDispatchSheets({SheetNames:['Pesanan'],Sheets:{Pesanan:table}},{utils:{sheet_to_json:rows=>rows}},platform)[0];
    if(sheet.simple&&table.slice(sheet.headerIndex+1).some(row=>row.length>table[sheet.headerIndex].length))throw Error('Sertakan judul setiap kolom tambahan.');
    return sheet;
}
export function parseDispatchSheet(sheet, platform, importDate='') {
    const idOnlyRows=[];
    function onlyOrderId(row,rowNumber,orderId){
        if(!orderId||row.some((v,i)=>i!==sheet.columns.orderId&&dispatchText(v)))return false;
        idOnlyRows.push({rowNumber,orderId});
        return true;
    }
    if(sheet.simple){
        const date=dispatchOrderDate(importDate);
        if(!date&&platform!=='shopee')throw Error('Pilih tanggal pesanan terlebih dahulu.');
        const grouped=new Map(),warnings=[];
        const cell=(r,k)=>r[sheet.columns[k]];
        sheet.table.slice(sheet.headerIndex+1).forEach((r,i)=>{
            if(!r.some(v=>dispatchText(v)))return;
            const rowNumber=sheet.headerIndex+i+2;
            const id=cell(r,'orderId'),orderId=dispatchText(id),sku=dispatchText(cell(r,'sku')),color=dispatchText(cell(r,'color')),size=dispatchText(cell(r,'size')),q=dispatchText(cell(r,'qty')),qty=/^[0-9]+$/.test(q)?Number(q):0;
            if(!/^[a-z0-9_-]{1,120}$/i.test(orderId)||typeof id==='number'&&(!Number.isSafeInteger(id)||Math.abs(id)>=1e15)){warnings.push('Baris '+rowNumber+': nomor pesanan tidak valid. Simpan nomor panjang sebagai teks.');return;}
            if(onlyOrderId(r,rowNumber,orderId))return;
            const explicit=dispatchText(cell(r,'created'));
            const ordered=explicit&&dispatchOrderDate(cell(r,'created'));
            if(explicit&&!ordered)throw Error('Tanggal pesanan tidak valid di baris '+rowNumber);
            const rowDate=ordered||date||(/^\d{6}/.test(orderId)&&dispatchOrderDate('20'+orderId.slice(0,2)+'-'+orderId.slice(2,4)+'-'+orderId.slice(4,6)));
            if(!rowDate)throw Error('Pilih tanggal pesanan untuk nomor '+orderId+'.');
            const key=dispatchKey(orderId);
            if(!grouped.has(key))grouped.set(key,{key,orderId,platform,status:'Perlu dikirim (template)',trackingNumbers:[],packageIds:[],items:[],issues:[],excludedReason:'',createdAt:rowDate,simple:true});
            const order=grouped.get(key),variation=color+', '+size;
            readBuyer(order,r,sheet.columns);
            if(order.createdAt!==rowDate)order.issues.push('Tanggal berbeda untuk nomor pesanan yang sama.');
            const identity=JSON.stringify([dispatchKey(sku),dispatchColor(color),dispatchSize(size)]);
            const occurrence=order.items.filter(x=>x.identity===identity).length,issues=[];
            if(!sku||!color||!size)issues.push('SKU, warna dan ukuran wajib diisi (baris '+rowNumber+').');
            if(!Number.isSafeInteger(qty)||qty<1||qty>1000000)issues.push('Qty wajib bilangan bulat positif (baris '+rowNumber+').');
            if(typeof cell(r,'sku')==='number'&&Math.abs(cell(r,'sku'))>=1e15)issues.push('SKU panjang harus berupa teks (baris '+rowNumber+').');
            order.items.push({key:identity+':'+occurrence,identity,rowNumber,sellerSku:sku,platformSkuId:'',platformProductId:'',name:'',variation,color,size,qty:Number.isSafeInteger(qty)&&qty>0?qty:0,unitPrice:null,lineRevenue:null,issues});
        });
        const orders=[...grouped.values()];
        return {orders,warnings,idOnlyRows,descriptionsSkipped:0,sourceRows:orders.reduce((s,o)=>s+o.items.length,0),qty:orders.reduce((s,o)=>s+o.items.reduce((n,i)=>n+i.qty,0),0)};
    }
    const grouped = new Map();
    const warnings = [];
    let descriptionsSkipped = 0;
    const c = sheet.columns;
    const cell = (row, field) => c[field] === undefined ? '' : row[c[field]];
    sheet.table.slice(sheet.headerIndex + 1).forEach((row, offset) => {
        if (!row.some(value => dispatchText(value))) return;
        const rowNumber = sheet.headerIndex + offset + 2;
        const rawId = cell(row, 'orderId');
        const orderId = dispatchText(rawId);
        const status = dispatchText(cell(row, 'status'));
        if (platform === 'tiktok' && /current order status/i.test(status) && /order id/i.test(orderId)) { descriptionsSkipped++; return; }
        if(sheet.standard&&(!orderId||! /^[a-z0-9_-]+$/i.test(orderId)||typeof rawId==='number'&&(!Number.isSafeInteger(rawId)||Math.abs(rawId)>=1e15)))throw Error('Baris '+rowNumber+': ID pesanan tidak valid atau angka panjang berisiko terpotong. Salin ID asli sebagai teks.');
        if (!orderId || (typeof rawId === 'number' && !Number.isSafeInteger(rawId))) {
            warnings.push('Baris ' + rowNumber + ': ID pesanan kosong atau tersimpan sebagai angka yang kehilangan ketelitian.'); return;
        }
        if(onlyOrderId(row,rowNumber,orderId))return;
        const orderKey = dispatchKey(orderId);
        if (!grouped.has(orderKey)) grouped.set(orderKey, { key: orderKey, orderId, platform, status, trackingNumbers: [], packageIds: [], items: [], issues: [], excludedReason: '', createdAt: dispatchOrderDate(cell(row, 'created'))||(!sheet.standard?dispatchText(cell(row,'created')):'') });
        const order = grouped.get(orderKey);
        readBuyer(order,row,c);
        const createdAt=dispatchOrderDate(cell(row,'created'));
        if(sheet.standard&&(!createdAt||createdAt!==order.createdAt))order.issues.push('Tanggal pesanan kosong, tidak valid atau berbeda untuk ID yang sama (baris '+rowNumber+'). Gunakan YYYY-MM-DD.');
        const cancelled = dispatchText(cell(row, 'cancelled'));
        if ((cancelled && !/^(0|-|--|none|null|n\/a)$/i.test(cancelled)) || /batal|cancel|refund|retur|return/.test(dispatchKey(status))) order.excludedReason = 'Pesanan dibatalkan atau memiliki pembatalan/retur.';
        else if (!SHIPPABLE.has(dispatchKey(status)) && !(platform === 'shopee' && ['sedangdikirim', 'telahdikirim'].includes(dispatchKey(status)))) order.excludedReason = 'Status sumber belum siap dikirim: ' + status;
        for (const [field, list] of [['tracking', 'trackingNumbers'], ['package', 'packageIds']]) {
            const value = dispatchText(cell(row, field));
            if (value && !order[list].includes(value)) order[list].push(value);
        }
        const rawQty = cell(row, 'qty');
        const qty = typeof rawQty === 'number' ? rawQty : /^\d+$/.test(dispatchText(rawQty)) ? Number(rawQty) : NaN;
        const variation = dispatchText(cell(row, 'variation'));
        const dimensions = variation.split(/[,|]/).map(dispatchText).filter(Boolean);
        const sellerSku = dispatchText(cell(row, 'sku'));
        const platformSkuId = dispatchText(cell(row, 'skuId'));
        const identity = JSON.stringify([dispatchKey(sellerSku), dispatchKey(platformSkuId), dispatchKey(variation)]);
        const occurrence = order.items.filter(item => item.identity === identity).length;
        const unitPrice=dispatchUnitPrice(cell(row,'unitPrice'));
        const explicitRevenue=dispatchUnitPrice(cell(row,'lineRevenue'));
        const lineRevenue=explicitRevenue!==null?explicitRevenue:unitPrice!==null&&Number.isSafeInteger(qty)&&qty>0&&Number.isSafeInteger(unitPrice*qty)?unitPrice*qty:null;
        const platformProductId=dispatchText(cell(row,'productId'));
        const identityFields=['tracking','package','skuId','productId','sku'];
        if(sheet.standard&&identityFields.some(k=>typeof cell(row,k)==='number'&&(!Number.isSafeInteger(cell(row,k))||Math.abs(cell(row,k))>=1e15)))order.issues.push('ID atau SKU panjang berisiko kehilangan digit (baris '+rowNumber+'). Salin nilai asli sebagai teks.');
        const item = { key: identity + ':' + occurrence, identity, rowNumber, sellerSku, platformSkuId, platformProductId, unitPrice, lineRevenue,
            name: dispatchText(cell(row, 'name')), variation, color: dimensions[0] || '', size: dimensions.slice(1).join(', '), qty: Number.isSafeInteger(qty) && qty > 0 ? qty : 0, issues: [] };
        if(sheet.standard){
            if(lineRevenue===null)item.issues.push('Isi Harga Jual Satuan atau Omzet Produk yang valid (baris '+rowNumber+').');
            if(dispatchText(cell(row,'unitPrice'))&&unitPrice===null||dispatchText(cell(row,'lineRevenue'))&&explicitRevenue===null)item.issues.push('Harga atau subtotal tidak valid (baris '+rowNumber+'). Gunakan angka rupiah bulat.');
            if(unitPrice!==null&&explicitRevenue!==null&&Number.isSafeInteger(qty)&&unitPrice*qty!==explicitRevenue)item.issues.push('Harga satuan × jumlah tidak sama dengan subtotal (baris '+rowNumber+').');
        }
        if (!item.qty) item.issues.push('Jumlah pcs harus bilangan bulat lebih dari nol (baris ' + rowNumber + ').');
        if (!item.sellerSku) item.issues.push('SKU penjual kosong (baris ' + rowNumber + ').');
        order.items.push(item);
    });
    const orders = [...grouped.values()];
    return { orders, warnings, idOnlyRows, descriptionsSkipped, sourceRows: orders.reduce((sum, order) => sum + order.items.length, 0), qty: orders.reduce((sum, order) => sum + order.items.reduce((n, item) => n + item.qty, 0), 0) };
}

export function dispatchProductInfo(product, models = []) {
    const model = models.find(item => String(item.id) === String(product.model_id || product.modelId));
    return { id: product.docId || product.id, sku: product.sku || '', modelName: model?.namaModel || product.namaModel || product.modelName || product.nama || product.product_name || '',
        name: product.nama || product.product_name || model?.namaModel || product.sku || '', color: product.warna || product.color || model?.warna || '',
        size: product.ukuran || product.size || product.varian || product.variant || model?.ukuran || '', hpp: Number(product.hpp) || 0,
        stock: Number(product.physical_stock ?? product.stokFisik) || 0, product };
}

export function matchDispatchProduct(item, products, models = []) {
    const skuKeys = [item.sellerSku, item.platformSkuId].filter(Boolean).map(dispatchKey);
    const infos = products.map(product => dispatchProductInfo(product, models));
    const dimensionsMatch = info => (!item.color || dispatchColor(item.color) === dispatchColor(info.color)) &&
        (!item.size || dispatchSize(item.size) === dispatchSize(info.size));
    const exact = infos.filter(info => [info.product.sku, info.product.sellerSku, info.product.marketplaceSku, info.product.externalSku,
        info.product.tiktokSkuId, info.product.shopeeSkuId, info.modelName].filter(Boolean).map(dispatchKey).some(key => skuKeys.includes(key)) && dimensionsMatch(info));
    if (exact.length) return exact.length === 1 ? exact[0] : null;
    let base = dispatchKey(item.sellerSku).replace(/black/g, 'hitam').replace(/brokenwhite/g, 'bw').replace(/cokelat/g, 'coklat');
    const size = dispatchSize(item.size);
    const color = dispatchColor(item.color);
    if (size && base.endsWith(size)) base = base.slice(0, -size.length);
    if (color && base.endsWith(color)) base = base.slice(0, -color.length);
    const matches = infos.filter(info => dimensionsMatch(info) && info.color && info.size &&
        [info.modelName, info.name, info.product.sku].filter(Boolean).some(value => dispatchKey(value) === base));
    return matches.length === 1 ? matches[0] : null;
}

export function resolveDispatchOrders(orders, products, models = [], overrides = {}, channelId='') {
    return orders.map(order => {
        const items = order.items.map(item => {
            const overrideId = overrides[order.key + ':' + item.key];
            const selected = overrideId ? products.find(product => String(product.docId || product.id) === String(overrideId)) : null;
            const matched = overrideId ? (selected ? dispatchProductInfo(selected, models) : null) : matchDispatchProduct(item, products, models);
            const issues = [...(item.issues || [])];
            if (!matched?.id) issues.push('SKU, warna, dan ukuran belum cocok dengan satu produk Inventaris.');
            else if (!(matched.hpp > 0)) issues.push('HPP produk belum diisi.');
            let unitPrice=item.unitPrice,lineRevenue=item.lineRevenue;
            if(order.simple&&matched){
                const price=dispatchUnitPrice(matched.product.hargaJual?.[channelId]);
                if(price===null||price<=0||!Number.isSafeInteger(price*item.qty))issues.push('Harga jual untuk toko ini belum diisi pada Harga & HPP.');
                else {unitPrice=price;lineRevenue=price*item.qty;}
            }
            return { ...item, unitPrice,lineRevenue, product: matched, issues };
        });
        return { ...order, items, qty: items.reduce((sum, item) => sum + item.qty, 0), totalHpp: items.reduce((sum, item) => sum + (item.product?.hpp || 0) * item.qty, 0), issues: [...(order.issues || []), ...items.flatMap(item => item.issues)] };
    });
}

export function dispatchModelGroups(orders) {
    const groups=new Map();
    for(const order of orders||[]) for(const item of order.items||[]) {
        const model=item.product?.modelName||'Belum cocok';
        if(!groups.has(model))groups.set(model,{model,orderIds:new Set(),qty:0,hpp:0,omzet:0,missingQty:0});
        const g=groups.get(model);g.orderIds.add(order.orderId);g.qty+=item.qty;g.hpp+=(item.product?.hpp||0)*item.qty;
        if(Number.isSafeInteger(item.lineRevenue)&&item.lineRevenue>=0)g.omzet+=item.lineRevenue;else g.missingQty+=item.qty;
    }
    return [...groups.values()].map(g=>({...g,orders:g.orderIds.size,orderIds:[...g.orderIds]})).sort((a,b)=>a.model.localeCompare(b.model,'id'));
}
export function searchDispatchOrders(orders, query) {
    const key = dispatchKey(query);
    if (key.length < 3) return [];
    return orders.filter(order => dispatchKey(order.orderId).endsWith(key) || (order.trackingNumbers || []).some(id => dispatchKey(id) === key))
        .sort((a, b) => Number(dispatchKey(b.orderId) === key) - Number(dispatchKey(a.orderId) === key) || a.orderId.localeCompare(b.orderId));
}

export function dispatchStockNeeds(orders) {
    const needs = new Map();
    orders.forEach(order => order.items.forEach(item => {
        if (!item.product) return;
        const id = item.product.id;
        if (!needs.has(id)) needs.set(id, { ...item.product, qty: 0 });
        needs.get(id).qty += item.qty;
    }));
    return [...needs.values()];
}
