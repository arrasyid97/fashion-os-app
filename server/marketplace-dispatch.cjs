const { reportOrderState } = require('./reporting-core.cjs');
const { createHash } = require('node:crypto');
const { dayKey } = require('./shopee-ads.cjs');
const text = value => String(value ?? '').trim();
const key = value => text(value).toLowerCase().replace(/[^a-z0-9]/g, '');
const platformOf = value => /shopee/i.test(value || '') ? 'shopee' : /tiktok|tokopedia/i.test(value || '') ? 'tiktok' : '';
function fail(status, message, code = 'invalid_dispatch', extra = {}) { const error = new Error(message); Object.assign(error, { status, code, ...extra }); throw error; }
function transactionId(uid, platform, orderId) { return 'DISPATCH-' + createHash('sha256').update(JSON.stringify([uid, platform, key(orderId)])).digest('hex'); }

function reopenable(t,platform,channelId){
    return t.cancelledBeforeShipping===true && t.stockRestored===true && t.stockDeductionApplied===true &&
        t.orderOutcome==='cancelled' && key(t.statusPencairan)==='dibatalkan' && key(t.statusDataMarketplace)==='dibatalkan' &&
        !t.returnCompleted && !t.deleted && !t.isDeleted && !t.archived && !t.deletedAt && !t.tanggalPencairan &&
        !t.barangHilangDikonfirmasiManual && !t.konfirmasiSuksesCairManual && !['lost','hilang','baranghilang','returned','retur','selesai','void','deleted'].includes(key(t.status)) &&
        String(t.channelId)===channelId && platformOf(t.platform||t.channel)===platform;
}
function cancellationVersion(doc){
    return createHash('sha256').update(JSON.stringify([doc.id,doc.updateTime])).digest('hex');
}

async function confirmDispatchBatch({ db, userId, input, now = new Date() }) {
    const platform = input?.platform;
    const channelId = text(input?.channelId);
    const shipDate = text(input?.shipDate);
    const date = /^\d{4}-\d{2}-\d{2}$/.test(shipDate) ? new Date(shipDate + 'T12:00:00+07:00') : null;
    if (!userId || !['shopee', 'tiktok'].includes(platform) || !channelId || !date || Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== shipDate) fail(400, 'Marketplace dan tanggal pengiriman harus diisi dengan benar.');
    if (!Array.isArray(input.orders) || !input.orders.length || input.orders.length > 20) fail(400, 'Konfirmasi maksimal 20 pesanan per proses.');
    const orders = input.orders.map(order => {
        const orderId = text(order.orderId);
        if (!orderId || orderId.length > 120 || !/^[a-z0-9_-]+$/i.test(orderId)) fail(400, 'ID pesanan tidak valid.');
        if (!Array.isArray(order.items) || !order.items.length || order.items.length > 200) fail(400, 'Rincian produk pesanan tidak lengkap.');
        const items = order.items.map(item => {
            const productId = text(item.productId);
            if (!productId || !/^[a-z0-9_-]{1,128}$/i.test(productId) || !Number.isSafeInteger(item.qty) || item.qty <= 0 || item.qty > 1000000) fail(400, 'Produk dan jumlah pcs tidak valid.');
            const unitPrice = item.unitPrice == null ? null : item.unitPrice;
            if(unitPrice!==null&&(!Number.isSafeInteger(unitPrice)||unitPrice<0||!Number.isSafeInteger(unitPrice*item.qty))) fail(400,'Harga produk pada file tidak valid.');
            const lineRevenue = item.lineRevenue == null ? (unitPrice===null?null:unitPrice*item.qty) : item.lineRevenue;
            if(lineRevenue!==null&&(!Number.isSafeInteger(lineRevenue)||lineRevenue<0))fail(400,'Omzet produk pada file tidak valid.');
            return { productId, qty: item.qty, unitPrice, lineRevenue, platformProductId:text(item.platformProductId).slice(0,100), platformSellerSku: text(item.platformSellerSku).slice(0, 250), platformSkuId: text(item.platformSkuId).slice(0, 100), variasiEkspor: text(item.variasiEkspor).slice(0, 300) };
        });
        const list = value => Array.isArray(value) ? [...new Set(value.map(text).filter(Boolean))].slice(0, 100) : [];
        const simple=order.simple===true,orderDate=dayKey(order.orderCreatedAt);
        if(simple&&(!orderDate||orderDate>shipDate||orderDate>dayKey(now)))fail(400,'Tanggal pesanan template wajib valid dan tidak boleh melebihi tanggal pengiriman atau hari ini.', 'invalid_order_date',{orderId});
        const buyer=text(order.buyer).toLowerCase();
        const adsBuyerKey=/^(id|user):[a-z0-9_.-]{1,100}$/.test(buyer)
            ?createHash('sha256').update(JSON.stringify([userId,platform,channelId,buyer])).digest('hex'):'';
        return { orderId, adsBuyerKey, appendVersion:text(order.appendVersion), reopenVersion:text(order.reopenVersion), items, simple, orderDate, packageIds: list(order.packageIds), trackingNumbers: list(order.trackingNumbers) };
    });
    if (new Set(orders.map(order => key(order.orderId))).size !== orders.length) fail(400, 'ID pesanan ganda dalam konfirmasi yang sama.');
    const allProductIds = [...new Set(orders.flatMap(order => order.items.map(item => item.productId)))];
    if (allProductIds.length > 350) fail(400, 'Terlalu banyak variasi dalam satu proses. Konfirmasikan dalam kelompok lebih kecil.');
    const idsForLegacy = [...new Set(orders.flatMap(order => [order.orderId, order.orderId.toUpperCase(), order.orderId.toLowerCase()]))];
    const transactionRefs = orders.map(order => db.collection('transactions').doc(transactionId(userId, platform, order.orderId)));
    const productRefs = allProductIds.map(id => db.collection('products').doc(id));
    return db.runTransaction(async transaction => {
        const settingsSnap = await transaction.get(db.collection('settings').doc(userId));
        const settings = settingsSnap.exists ? settingsSnap.data() : {};
        const channel = (settings.marketplaces || []).find(item => String(item.id) === channelId && platformOf(item.name) === platform);
        if (!channel) fail(400, 'Marketplace ' + platform + ' belum sesuai dengan Pengaturan akun ini.');
        const old = [], versions = new Map();
        for (let offset = 0; offset < idsForLegacy.length; offset += 30) {
            const query = db.collection('transactions').where('userId', '==', userId).where('marketplaceOrderId', 'in', idsForLegacy.slice(offset, offset + 30));
            const snapshot = await transaction.get(query);
            snapshot.docs.forEach(doc => { old.push({ ...doc.data(), id: doc.id }); versions.set(doc.id,cancellationVersion(doc)); });
        }
        const existingSnapshots = await Promise.all(transactionRefs.map(ref => transaction.get(ref)));
        const duplicates = [];
        const newOrders = [];
        const previous = new Map();
        orders.forEach((order, index) => {
            const canonical = existingSnapshots[index];
            if (canonical.exists && canonical.data().userId !== userId) fail(403, 'Transaksi bukan milik akun ini.');
            const matches = old.filter(record => key(record.marketplaceOrderId) === key(order.orderId) &&
                (String(record.channelId) === channelId || platformOf(record.platform || record.channel) === platform));
            const unknown = old.some(record => key(record.marketplaceOrderId) === key(order.orderId) && !platformOf(record.platform || record.channel) && String(record.channelId) !== channelId);
            if (unknown && !canonical.exists && !matches.length) fail(409, 'ID ' + order.orderId + ' sudah ada pada transaksi lama yang marketplace-nya belum jelas. Periksa Riwayat Transaksi.', 'legacy_order_ambiguous', { orderId: order.orderId });
            if(order.appendVersion){
                const prior=matches[0];
                if(unknown||matches.length!==1||(canonical.exists&&canonical.id!==prior.id)||!canAppend(prior,platform,channelId)||text(prior.marketplaceOrderId).toUpperCase()!==order.orderId.toUpperCase())fail(409,'Pesanan berubah. Baca ulang sebelum menambah varian.');
                const used=new Set(prior.items.map(i=>String(i.docId)));
                const fresh=order.items.filter(i=>!used.has(i.productId));
                if(!fresh.length){duplicates.push(order.orderId);return;}
                if(versions.get(prior.id)!==order.appendVersion||fresh.length!==order.items.length)fail(409,'Daftar varian berubah. Baca ulang agar stok tidak terpotong dua kali.');
                newOrders.push({...order,items:fresh,prior,transactionRef:db.collection('transactions').doc(prior.id)});
                return;
            }
            if (!unknown && matches.length===1 && (!canonical.exists || canonical.id===matches[0].id) && reopenable(matches[0],platform,channelId)) {
                const prior=matches[0];
                if (!order.reopenVersion || order.reopenVersion!==versions.get(prior.id)) fail(409,'Pembatalan berubah. Unggah ulang dan periksa pesanan '+order.orderId+'.');
                const ref=db.collection('transactions').doc(prior.id);
                previous.set(ref.id,prior);
                newOrders.push({...order,transactionRef:ref});
                return;
            }
            if (!canonical.exists && !matches.length && order.reopenVersion) fail(409,'Pesanan berubah. Unggah ulang file.');
            if (canonical.exists || matches.length) {
                if (matches.some(record => record.stockDeductionApplied === false)) fail(409, 'Pesanan ' + order.orderId + ' sudah ada tetapi pengurangan stoknya belum pasti. Periksa Riwayat Transaksi.', 'legacy_stock_uncertain', { orderId: order.orderId });
                duplicates.push(order.orderId); return;
            }
            newOrders.push({ ...order, transactionRef: transactionRefs[index] });
        });
        const productsNeeded = new Set(newOrders.flatMap(order => order.items.map(item => item.productId)));
        const snapshots = await Promise.all(productRefs.filter(ref => productsNeeded.has(ref.id)).map(ref => transaction.get(ref)));
        const products = new Map();
        snapshots.forEach(snap => {
            const product = snap.data();
            if (!snap.exists || product.userId !== userId) fail(403, 'Produk tidak ditemukan atau bukan milik akun ini.');
            const hpp = Number(product.hpp);
            const stock = Number(product.physical_stock ?? product.stokFisik ?? 0);
            if (!Number.isFinite(hpp) || hpp <= 0 || !Number.isSafeInteger(stock)) fail(409, 'HPP atau stok ' + (product.product_name || product.sku || snap.id) + ' belum valid.', 'product_not_ready');
            products.set(snap.id, { ...product, hpp, stock, ref: snap.ref });
        });
        // Read current marketplace prices on the server, within the same transaction as stock and HPP.
        const simpleProductIds=[...new Set(newOrders.filter(o=>o.simple).flatMap(o=>o.items.map(i=>i.productId)))];
        const priceSnapshots=await Promise.all(simpleProductIds.map(id=>transaction.get(db.collection('product_prices').doc(id+'-'+channelId))));
        const prices=new Map();
        for(let i=0;i<priceSnapshots.length;i++){
            const snap=priceSnapshots[i],id=simpleProductIds[i],p=snap.exists?snap.data():null;
            if(!p||p.userId!==userId||String(p.product_id)!==id||String(p.marketplace_id)!==channelId||!Number.isSafeInteger(p.price)||p.price<=0)fail(409,'Harga jual '+(products.get(id)?.sku||id)+' untuk toko ini belum valid. Isi Harga & HPP terlebih dahulu.','product_price_not_ready');
            prices.set(id,p.price);
        }
        for(const order of newOrders)if(order.simple)for(const item of order.items){
            const price=prices.get(item.productId),revenue=price*item.qty;
            if(!Number.isSafeInteger(revenue))fail(400,'Total omzet produk melewati batas angka.');
            if(item.unitPrice!==price||item.lineRevenue!==revenue)fail(409,'Harga jual '+(products.get(item.productId)?.sku||item.productId)+' telah berubah. Muat ulang stok dan pencocokan, periksa omzet, lalu konfirmasi lagi.','product_price_changed',{orderId:order.orderId});
            item.unitPrice=price;item.lineRevenue=revenue;
        }
        const needs = new Map();
        newOrders.forEach(order => order.items.forEach(item => needs.set(item.productId, (needs.get(item.productId) || 0) + item.qty)));
        for (const [id, qty] of needs) if (!Number.isSafeInteger(products.get(id).stock - qty)) fail(400, 'Jumlah stok setelah pengurangan melewati batas angka.');
        const saved = newOrders.map(order => {
            const merged = new Map();
            order.items.forEach(item => {
                const p = products.get(item.productId);
                const model = (settings.modelProduk || []).find(model => String(model.id) === String(p.model_id || p.modelId));
                const lineRevenue = item.lineRevenue;
                if (merged.has(item.productId)) {
                    const prev=merged.get(item.productId);
                    prev.qty += item.qty;
                    prev.omzetProduk = prev.omzetProduk===null||lineRevenue===null?null:prev.omzetProduk+lineRevenue;
                    prev.hargaJualUnit = prev.hargaJualUnit===item.unitPrice?prev.hargaJualUnit:null;
                    if(prev.platformProductId!==item.platformProductId)prev.platformProductId='';
                    if(prev.platformSkuId!==item.platformSkuId)prev.platformSkuId='';
                    return;
                }
                merged.set(item.productId, { docId: item.productId, sku: p.sku || item.platformSellerSku, qty: item.qty, hpp: p.hpp, omzetProduk: lineRevenue, hargaJualUnit: item.unitPrice,
                    nama: model?.namaModel || p.product_name || p.nama || p.sku || '', warna: p.color || p.warna || model?.warna || '',
                    ukuran: p.variant || p.varian || p.ukuran || model?.ukuran || '', varian: p.variant || p.varian || p.ukuran || model?.ukuran || '',
                    model_id: p.model_id || p.modelId || '', platformSellerSku: item.platformSellerSku, platformSkuId: item.platformSkuId, platformProductId: item.platformProductId, variasiEkspor: item.variasiEkspor });
            });
            const items = [...(order.prior?.items||[]),...merged.values()];
            if(items.length>200)fail(400,'Terlalu banyak varian untuk satu pesanan.');
            const totalHpp = items.reduce((sum, item) => sum + item.hpp * item.qty, 0);
            if(items.some(i=>i.omzetProduk!=null&&!Number.isSafeInteger(i.omzetProduk)))fail(400,'Subtotal omzet melewati batas angka.');
            const totalOmzetProduk = items.every(i=>Number.isSafeInteger(i.omzetProduk)) ? items.reduce((s,i)=>s+i.omzetProduk,0) : null;
            if(totalOmzetProduk!==null&&!Number.isSafeInteger(totalOmzetProduk))fail(400,'Total omzet melewati batas angka.');
            if (!Number.isFinite(totalHpp) || totalHpp > Number.MAX_SAFE_INTEGER) fail(400, 'Total HPP pesanan melewati batas angka.');
            if(order.prior){
                const prior=order.prior;
                const join=(a,b,c)=>[...new Set([...(a||[]),b,...c].filter(Boolean))];
                const trackingNumbers=join(prior.trackingNumbers,prior.trackingNumber,order.trackingNumbers);
                const externalPackageIds=join(prior.externalPackageIds,prior.externalPackageId,order.packageIds);
                const updated={...prior,...(!prior.adsBuyerKey&&order.adsBuyerKey?{adsBuyerKey:order.adsBuyerKey}:{}),items,totalHpp,totalOmzetProduk,trackingNumbers,externalPackageIds,
                    trackingNumber:prior.trackingNumber||trackingNumbers[0]||'',externalPackageId:prior.externalPackageId||externalPackageIds[0]||'',variantsUpdatedAt:now};
                return updated;
            }
            return { id: order.transactionRef.id, userId, platform, channelId, channel: channel.name,
                marketplaceOrderId: order.orderId, ...(order.adsBuyerKey?{adsBuyerKey:order.adsBuyerKey}:{}), externalPackageId: order.packageIds[0] || '', externalPackageIds: order.packageIds,
                trackingNumber: order.trackingNumbers[0] || '', trackingNumbers: order.trackingNumbers,
                tanggal: date, tanggalTerkirim: date, ...(order.orderDate ? { tanggalPesanan: order.orderDate } : {}), inputSource: 'marketplace_shipped_export', confirmationSource: 'pending_export_manual_confirmation',
                shipmentConfirmed: true, shipmentConfirmedAt: now, importBatchId: text(input.batchId).slice(0, 150),
                items, totalHpp, totalOmzetProduk, omzetSource: order.simple?'master_price_snapshot':'marketplace_export', statusDataMarketplace: 'menunggu_data', penghasilanBersihMarketplace: null,
                statusPencairan: 'Belum Cair', stockDeductionApplied: true, sourceFileName: text(input.sourceFileName).slice(0, 250) };
        });
        const shipments=saved.flatMap((record,i)=>newOrders[i].prior?[]:[{record,items:record.items,packages:Math.max(1,record.externalPackageIds.length,record.trackingNumbers.length)}]);
        await require('./supplies.cjs').consume(db,transaction,userId,'ship',shipments,'Kirim · '+shipments.length+' pesanan');
        const stockAfter = {};
        needs.forEach((qty, id) => {
            const p = products.get(id);
            const after = p.stock - qty;
            const update = { physical_stock: after };
            if (Object.prototype.hasOwnProperty.call(p, 'stokFisik')) update.stokFisik = after;
            transaction.update(p.ref, update);
            stockAfter[id] = after;
        });
        saved.forEach(record => {
            if(previous.has(record.id)){
                const prior=previous.get(record.id);
                const archive=db.collection('marketplace_dispatch_cancellations').doc(versions.get(record.id));
                transaction.set(archive,{userId,transactionId:record.id,previousTransaction:prior,reopenedAt:now});
                record.previousCancellationId=archive.id;
                record.reopenedAt=now;
            }
            const data = { ...record }; delete data.id;
            transaction.set(db.collection('transactions').doc(record.id), data);
        });
        for(const row of saved)for(const field of ['tanggal','tanggalTerkirim','shipmentConfirmedAt'])if(row[field]?.toDate)row[field]=row[field].toDate();
        return { transactions: saved, stockDeltas: Object.fromEntries(needs), stockAfter, duplicateOrders: duplicates };
    });
}
module.exports = { confirmDispatchBatch, transactionId };

async function inspectDispatchOrders({ db, userId, input }) {
    const platform = input?.platform;
    const channelId = text(input?.channelId);
    if (!userId || !['shopee', 'tiktok'].includes(platform) || !channelId || !Array.isArray(input.orderIds) || !input.orderIds.length || input.orderIds.length > 200) fail(400, 'Daftar pesanan tidak valid.');
    const settings = await db.collection('settings').doc(userId).get();
    if (!(settings.exists ? settings.data().marketplaces || [] : []).some(channel => String(channel.id) === channelId && platformOf(channel.name) === platform)) fail(400, 'Pilih marketplace yang sesuai dengan Pengaturan.');
    const orderIds = [...new Set(input.orderIds.map(text))];
    if (orderIds.some(id => !id || id.length > 120 || !/^[a-z0-9_-]+$/i.test(id))) fail(400, 'ID pesanan tidak valid.');
    const lookup = [...new Set(orderIds.flatMap(id => [id, id.toUpperCase(), id.toLowerCase()]))];
    const existing = [], reopenableOrders=[];
    for (let offset = 0; offset < lookup.length; offset += 30) {
        const snap = await db.collection('transactions').where('userId', '==', userId).where('marketplaceOrderId', 'in', lookup.slice(offset, offset + 30)).get();
        snap.docs.forEach(doc => existing.push({...doc.data(),version:cancellationVersion(doc),id:doc.id}));
    }
    const alreadyRecorded = [], inTransit = [], pendingDates=[];
    const uncertain = [];
    orderIds.forEach(orderId => {
        const sameId = existing.filter(record => key(record.marketplaceOrderId) === key(orderId));
        const matching = sameId.filter(record => String(record.channelId) === channelId || platformOf(record.platform || record.channel) === platform);
        if(matching.length===1 && reopenable(matching[0],platform,channelId) && !sameId.some(t=>!platformOf(t.platform||t.channel)&&String(t.channelId)!==channelId)){
            reopenableOrders.push({orderId,version:matching[0].version});
        } else if (matching.some(record => record.stockDeductionApplied === false)) uncertain.push({ orderId, message: 'Riwayat pesanan ini ada, tetapi pengurangan stok belum pasti. Periksa Riwayat Transaksi.' });
        else if (matching.length) {
            alreadyRecorded.push(orderId);
            const tx=matching[0];
            if(matching.length===1 && String(tx.channelId)===channelId && pendingOrder(tx)){
                inTransit.push(orderId);
                pendingDates.push({orderId,transactionId:tx.id,date:calendarDate(tx),...(canAppend(tx,platform,channelId)?{appendVersion:tx.version,productIds:tx.items.map(i=>String(i.docId))}:{})});
            }
        }
        else if (sameId.some(record => !platformOf(record.platform || record.channel) && String(record.channelId) !== channelId)) uncertain.push({ orderId, message: 'ID ada pada transaksi lama yang marketplace-nya belum jelas.' });
    });
    return { alreadyRecorded, uncertain, reopenableOrders, inTransit, pendingDates };
}
module.exports.inspectDispatchOrders = inspectDispatchOrders;

function canAppend(t,platform,channelId){
    return pendingOrder(t)&&String(t.channelId)===channelId&&platformOf(t.platform||t.channel)===platform&&t.stockDeductionApplied===true&&
        !t.archived&&!t.deletedAt&&!t.cancelledBeforeShipping&&!t.stockRestored&&Array.isArray(t.items)&&t.items.length>0&&
        t.items.every(i=>i.docId&&Number(i.hpp)>0&&Number.isSafeInteger(i.qty)&&i.qty>0);
}
function pendingOrder(t){
    return ['','belumcair','waiting'].includes(key(t.statusPencairan))&&reportOrderState(t)==='pending'&&!t.tanggalPencairan&&!t.tanggalDanaDilepas;
}
function calendarDate(t){
    return dayKey(t.tanggalPesanan)||dayKey(t.tanggalTerkirim)||dayKey(t.tanggal)||dayKey(t.createdAt);
}
async function correctPendingDate({db,userId,input}){
    const {transactionId:id,orderId,channelId,platform,date,previous}=input;
    if(!userId||typeof id!=='string'||!id||id.includes('/')||!text(orderId)||!text(channelId)||!['shopee','tiktok'].includes(platform)||!date||dayKey(date)!==date||date>dayKey(new Date()))fail(400,'Periksa nomor dan tanggal pesanan.');
    const ref=db.collection('transactions').doc(id);
    return db.runTransaction(async tx=>{
        const snap=await tx.get(ref),t=snap.data();
        if(!t||t.userId!==userId||String(t.channelId)!==String(channelId)||platformOf(t.platform||t.channel)!==platform||text(t.marketplaceOrderId).toUpperCase()!==text(orderId).toUpperCase())fail(409,'Pesanan tidak cocok dengan toko atau nomor yang dipilih.');
        if(!pendingOrder(t)||t.stockDeductionApplied===false||calendarDate(t)!==previous)fail(409,'Status atau tanggal sudah berubah. Baca ulang pesanan.');
        const shipped=dayKey(t.tanggalTerkirim);
        if(shipped&&date>shipped)fail(400,'Tanggal pesanan tidak boleh melewati tanggal pengiriman '+shipped+'.');
        tx.update(ref,{tanggalPesanan:date,previousOrderDate:previous,orderDateCorrectedAt:new Date()});
        return {date};
    });
}
module.exports.correctPendingDate=correctPendingDate;
