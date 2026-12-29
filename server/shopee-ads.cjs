const { createHash } = require('node:crypto');
const { journalAdsWrite } = require('./ads-read-v4.cjs');
const text = v => String(v ?? '').trim();
const norm = v => text(v).normalize('NFKC').toLowerCase().replace(/\s+/g, ' ');
const id = (...parts) => createHash('sha256').update(JSON.stringify(parts)).digest('hex');
const fail = (message, status=400) => { throw Object.assign(new Error(message), {status}); };
const fmt = new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Jakarta',year:'numeric',month:'2-digit',day:'2-digit'});
function dayKey(v) {
    if (!v) return '';
    if (v?.toDate) v=v.toDate();
    if (v?.seconds !== undefined) v=new Date(v.seconds*1000);
    if (typeof v === 'number' || /^\d{5}(\.\d+)?$/.test(text(v))) {
        const n=Number(v); if(n<30000||n>80000)return '';
        v=new Date(Date.UTC(1899,11,30)+Math.floor(n)*86400000);
    }
    if (v instanceof Date) {
        if(Number.isNaN(v.getTime()))return '';
        const p=Object.fromEntries(fmt.formatToParts(v).map(x=>[x.type,x.value])); return p.year+'-'+p.month+'-'+p.day;
    }
    const m=text(v).match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})(?:$|[ T])/);
    if(!m)return '';
    const k=m[1]+'-'+m[2].padStart(2,'0')+'-'+m[3].padStart(2,'0');
    const d=new Date(k+'T00:00:00Z');return Number.isNaN(d.getTime())||d.toISOString().slice(0,10)!==k?'':k;
}
const shift=(d,n)=>new Date(Date.parse(d+'T00:00:00Z')+n*86400000).toISOString().slice(0,10);
const amount=(v,label,min=0,max=100000000000)=>{if(v===null||v===''||v===undefined||typeof v==='boolean'||!Number.isSafeInteger(Number(v))||Number(v)<min||Number(v)>max)fail(label+' tidak valid.');return Number(v);};
const optional=(v,label,min=0,max=100000000000)=>v===null||v===''||v===undefined?null:amount(v,label,min,max);
const conditions=['Lancar','Batas habis sebelum jam 18','Batas habis malam','Tambahan tidak jalan','Saldo habis','Dijeda / stok / promo berubah','Tidak tahu'];
const bepPolicy=require('./roas-bep.cjs');
const initial={bepRoas:null,base:25000,cap:25000,roas:null,margin:null,target:10000,lossLimit:25000,manualCap:null,step:10,minTest:100000,maxTest:175000,priorQty:0,mode:'target',stage:'auto',launchDays:7};
function settings(input={}) {
    const s={base:amount(input.base,'Budget awal'),cap:amount(input.cap,'Batas harian'),margin:optional(input.margin,'Perkiraan sisa sebelum iklan',-1000000000),target:amount(input.target,'Target sisa per baju'),lossLimit:amount(input.lossLimit,'Batas rugi'),manualCap:optional(input.manualCap,'Batas manual'),step:amount(input.step,'Persen perubahan',1,20),minTest:amount(input.minTest,'Minimal biaya tes'),maxTest:amount(input.maxTest,'Maksimal biaya tes'),priorQty:amount(input.priorQty,'Pcs sebelumnya',0,100000000)};
    s.mode=input.mode==='max'?'max':'target';
    if(['on','off','na','unknown'].includes(input.rapidBoost))s.rapidBoost=input.rapidBoost;
    s.growthLimit=amount(input.growthLimit??50,'Batas kenaikan',10,50);
    if(s.growthLimit%10)fail('Pilih batas kenaikan 10 sampai 50% dengan kelipatan 10.');
    s.stage='auto';
    s.launchDays=amount(input.launchDays??7,'Hari tes produk baru',3,30);
    s.bepRoas=bepPolicy.readBep(input.bepRoas);
    if(Number.isNaN(s.bepRoas))fail('ROAS impas harus 0,01 sampai 1000 dengan maksimal dua angka desimal.');
    s.roas=input.roas===''||input.roas===null||input.roas===undefined?null:Number(input.roas);
    if(s.roas!==null&&(!Number.isFinite(s.roas)||s.roas<=0||s.roas>1000))fail('Target ROAS tidak valid.');
    if(s.cap<s.base||s.base<1||s.lossLimit<1||s.maxTest<1||s.manualCap!==null&&s.manualCap<s.base)fail('Periksa batas harian, budget awal dan batas tes.');
    return s;
}
const statusKey=v=>norm(v).replace(/[^a-z0-9]/g,'');
const returned=t=>t.returnCompleted===true||statusKey(t.orderOutcome)==='returned'||[t.status,t.statusPencairan,t.statusDataMarketplace,t.orderOutcome].some(v=>['retur','returpengembalian','dikembalikan','pengembalian','dibatalkan','batal','cancelled','canceled','returned','baranghilang','hilang','lost'].includes(statusKey(v)));
const inactive=t=>t.archived===true||!!t.deletedAt||t.deleted===true||t.isDeleted===true||['deleted','dihapus','void','nonaktif'].includes(statusKey(t.status));
const confirmed=t=>t.konfirmasiSuksesCairManual===true||['sudahcair','id_sukses_terkonfirmasi','idsuksesterkonfirmasi','cocok'].includes(statusKey(t.statusDataMarketplace))||statusKey(t.statusPencairan)==='sudahcair';
const same=(a,b)=>a&&b&&(a.rapidBoost||'unknown')===(b.rapidBoost||'unknown')&&a.base===b.base&&a.cap===b.cap&&a.roas===b.roas&&(a.mode||'target')===(b.mode||'target');
function summarizeTrends(rows,asOf,today='') {
    const map=new Map(rows.map(r=>[r.date,r]));
    const sum=(w,k)=>w.reduce((n,r)=>n+(Number(r[k])||0),0);
    const blocked=new Set(['Tidak tahu','Dijeda / stok / promo berubah','Saldo habis','Tambahan tidak jalan','Iklan dijeda','Stok bermasalah','Promo berubah']);
    function period(end,n) {
        const start=shift(end,1-n),w=Array.from({length:n},(_,i)=>map.get(shift(start,i))||{});
        const logged=w.filter(r=>r.logged),days=logged.length;
        const qty=sum(w,'qty'),orders=sum(w,'orderCount'),recordedSpend=sum(logged,'spend');
        const todayPartial=end===today;
        const orderDataComplete=w.every(r=>r.date&&!r.proxyQty&&!r.unresolved&&!r.duplicate);
        const spendComplete=days===n&&!todayPartial;
        const complete=orderDataComplete&&spendComplete;
        const omzet=w.every(r=>Number.isFinite(r.omzet)&&!r.missingPriceQty)?sum(w,'omzet'):null;
        const spend=days?recordedSpend:null;
        const actualComplete=complete&&w.every(r=>r.final===true&&Number.isFinite(r.profit));
        const profit=actualComplete?sum(w,'profit'):null;
        const conditionsOk=complete&&w.every(r=>!blocked.has(r.condition));
        const uniform=conditionsOk&&w.every(r=>same(r.settings,w[0].settings));
        const optional=k=>w.every(r=>r.logged&&Number.isFinite(r[k]))?sum(w,k):null;
        return {start,end,days,n,todayPartial,complete,spendComplete,orderDataComplete,conditionsOk,uniform,qty,orders,omzet,spend,cpa:complete&&qty?recordedSpend/qty:null,cpo:complete&&orders?recordedSpend/orders:null,profit,actualComplete,views:optional('views'),clicks:optional('clicks'),cart:optional('cart')};
    }
    const delta=(a,b)=>Number.isFinite(a)&&Number.isFinite(b)&&b>0?(a-b)/b*100:null;
    return [1,3,7,14,30].map(n=>{
        const end=n===1?asOf:asOf===today?shift(asOf,-1):asOf;
        const current=period(end,n),previous=period(shift(end,-n),n);
        const comparable=current.conditionsOk&&previous.conditionsOk;
        const growth=comparable?{qty:delta(current.qty,previous.qty),orders:delta(current.orders,previous.orders),omzet:delta(current.omzet,previous.omzet),spend:delta(current.spend,previous.spend),cpa:delta(current.cpa,previous.cpa),cpo:delta(current.cpo,previous.cpo)}:null;
        const profitGrowth=current.actualComplete&&previous.actualComplete?current.profit-previous.profit:null;
        let note='Belum cukup catatan yang dapat dibandingkan.';
        if(current.todayPartial)note='Hari ini masih berjalan. Pantau biaya dan pesanan, jangan simpulkan tren.';
        else if(!current.complete)note='Lengkapi catatan biaya dan data pesanan. Angka yang tersedia masih sementara.';
        else if(!comparable)note='Data pembanding belum lengkap atau ada gangguan iklan. Jangan simpulkan perubahan strategi.';
        else if(current.qty>previous.qty*1.05&&current.cpa!==null&&previous.cpa!==null&&current.cpa<=previous.cpa*1.1)note='Penjualan tumbuh dengan biaya per pcs relatif terjaga.';
        else if(current.qty<previous.qty*.85||current.cpa!==null&&previous.cpa!==null&&current.cpa>previous.cpa*1.2&&current.qty<=previous.qty*1.1)note='Performa melemah. Periksa stok, penayangan dan pengaturan; jangan ubah iklan hanya dari indikator ini.';
        else note='Tidak terlihat perubahan besar yang cukup untuk menyimpulkan tren.';
        if(comparable&&(!current.uniform||!previous.uniform))note+=' Pengaturan berubah dalam periode; bandingkan dengan hati-hati.';
        return {n,current,previous,comparable,growth,profitGrowth,note};
    });
}
// Compare two settled weeks. Stock is a temporary scenario, never a historical daily metric.
const {analyze,selectGrowth,shipmentRecorded,remainingSale}=require('./ads-analytics.cjs');
async function context(db,uid,channelId,platform){
    const root=db.collection('settings').doc(uid); const snap=await root.get();const data=snap.data()||{};
    const channels=(data.marketplaces||[]).filter(c=>(platform==='tiktok'?/tiktok|tokopedia/i:/shopee/i).test(c.name||'')).map(c=>({id:String(c.id),name:c.name}));
    const channel=channels.find(c=>c.id===text(channelId));
    if(!channel)fail('Pilih channel marketplace yang sudah dibuat di Pengaturan.');
    const models=[...new Set((data.modelProduk||[]).map(m=>text(m.namaModel)).filter(Boolean))].sort((a,b)=>a.localeCompare(b,'id'));
    return {root,channel,channels,models,modelById:new Map((data.modelProduk||[]).map(m=>[String(m.id),text(m.namaModel)]))};
}
function modelOf(item,ctx){return ctx.modelById.get(String(item.model_id||item.modelProdukId||item.modelId||''))||ctx.models.find(m=>norm(m)===norm(item.namaModel||item.nama||item.modelName))||'';}
async function shopeeAds({db,userId,input}){
    const action=text(input.adsAction),platform=input.platform==='tiktok'?'tiktok':'shopee';
    if(action==='channels'){
        const snap=await db.collection('settings').doc(userId).get();const d=snap.data()||{};
        return {channels:(d.marketplaces||[]).filter(c=>(platform==='tiktok'?/tiktok|tokopedia/i:/shopee/i).test(c.name||'')).map(c=>({id:String(c.id),name:c.name})),models:[...new Set((d.modelProduk||[]).map(m=>text(m.namaModel)).filter(Boolean))].sort((a,b)=>a.localeCompare(b,'id'))};
    }
    const ctx=await context(db,userId,input.channelId,platform);
    const logs=ctx.root.collection(platform+'_ads_daily'), reports=ctx.root.collection(platform+'_ads_income');
    if(action==='import'){
        const list=input.orders;
        if(!Array.isArray(list)||!list.length||list.length>3000)fail('Gunakan ekspor maksimal 3.000 baris pesanan per file.');
        const total=amount(input.total,'Total dana dilepas',-100000000000);
        let sum=0;const entries=new Map();
        for(const x of list){
            const orderId=text(x.orderId), date=dayKey(x.orderDate), release=dayKey(x.releaseDate);
            if(!/^[a-z0-9_-]{1,100}$/i.test(orderId)||!date||!release)fail('Nomor atau tanggal pesanan tidak valid dalam laporan.');
            const net=amount(x.net,'Penghasilan',-100000000000),topup=amount(x.topup??0,'Isi saldo otomatis',-100000000000,0);
            const k=id(ctx.channel.id,orderId.toUpperCase(),release);
            if(entries.has(k))fail('Ada rincian pesanan dan tanggal pencairan ganda dalam data impor.');
            const parts=Array.isArray(x.parts)?x.parts.map(p=>({productId:text(p.productId).slice(0,100),skuId:text(p.skuId).slice(0,100),net:amount(p.net,'Penghasilan SKU',-100000000000),topup:amount(p.topup??0,'Saldo SKU',-100000000000,0)})):null;
            if(parts&&parts.length&&parts.reduce((n,p)=>n+p.net,0)!==net)fail('Rincian SKU tidak cocok dengan total pesanan.');
            entries.set(k,{channelId:ctx.channel.id,orderId:orderId.toUpperCase(),date,release,net,topup,parts:parts||[]});sum+=net;
        }
        if(sum!==total)fail('Jumlah rincian tidak sama dengan Summary. Impor dibatalkan.');
        const refs=[...entries].map(([k,v])=>({ref:reports.doc(k),v}));
        // Upsert one document per order/release date. Reimport is idempotent.
        for(let i=0;i<refs.length;i+=400)await journalAdsWrite(db,userId,refs.slice(i,i+400).map(x=>({ref:x.ref,data:x.v,collectionName:platform+'_ads_income'})));
        return {count:refs.length,total};
    }
    const model=text(input.model);
    if(!ctx.models.includes(model))fail('Pilih model yang tersedia di Pengaturan.');
    const date=dayKey(input.date);const today=dayKey(new Date());
    if(!date||date>today)fail('Pilih tanggal hari ini atau sebelumnya.');
    // A stable finance document ID makes posting safe across retries, tabs and devices.
    const expenseRefFor = day => db.collection('keuangan').doc('ads_' + id(userId,platform,ctx.channel.id,model,day));
    if(action==='post_expense'){
        const expected=amount(input.expectedSpend,'Biaya iklan terpakai');
        const logRef=logs.doc(id(ctx.channel.id,model,date)),expenseRef=expenseRefFor(date);
        return db.runTransaction(async transaction=>{
            const [logSnap,expenseSnap]=await Promise.all([transaction.get(logRef),transaction.get(expenseRef)]);
            if(!logSnap.exists)fail('Simpan catatan iklan harian terlebih dahulu.',409);
            const log=logSnap.data();
            if(log.channelId!==ctx.channel.id||log.model!==model||log.date!==date)fail('Catatan iklan tidak cocok.',409);
            const spend=amount(log.spend,'Biaya iklan terpakai');
            if(spend!==expected)fail('Biaya iklan berubah. Muat ulang riwayat sebelum mencatat pengeluaran.',409);
            const previous=expenseSnap.exists?expenseSnap.data():null;
            if(previous&&(previous.userId!==userId||previous.source!=='ads_daily_expense'))fail('ID pengeluaran tidak cocok.',409);
            if(spend===0){
                if(previous)transaction.delete(expenseRef);
                return {deletedExpenseId:expenseRef.id,removed:true};
            }
            const category='Iklan '+(platform==='tiktok'?'TikTok':'Shopee');
            const record={id:expenseRef.id,userId,jenis:'pengeluaran',tipeBiaya:'operasional',kategori:category,kategoriId:'',jumlah:spend,amount:spend,tanggal:new Date(date+'T12:00:00+07:00'),catatan:category+' · '+ctx.channel.name+' · '+model+' · '+date+' (biaya terpakai)',source:'ads_daily_expense',channelId:ctx.channel.id,channel:ctx.channel.name,platform,model,adsDate:date,status:'aktif'};
            transaction.set(expenseRef,record);
            return {expense:record,already:!!previous&&previous.jumlah===spend};
        });
    }
    if(action==='save'){
        const s=settings({...input.settings,rapidBoost:platform==='shopee'?input.settings?.rapidBoost:undefined,margin:null,...(platform==='tiktok'?{base:input.settings.cap}:{})});
        const spend=amount(input.spend,'Iklan terpakai');const condition=text(input.condition);
        if(!conditions.includes(condition))fail('Pilih kondisi iklan.');
        const record={channelId:ctx.channel.id,model,date,spend,condition,settings:s,omzet:optional(input.omzet,'Omzet'),views:optional(input.views,'Tayangan'),clicks:optional(input.clicks,'Klik'),cart:optional(input.cart,'Tambah keranjang')};
        if(record.views!==null&&record.clicks!==null&&record.clicks>record.views)fail('Klik tidak boleh melebihi tayangan.');
        await journalAdsWrite(db,userId,[{ref:logs.doc(id(ctx.channel.id,model,date)),data:record,collectionName:platform+'_ads_daily'}]);return {saved:true};
    }
    if(action!=='load')fail('Tindakan tidak dikenal.');
    const [txSnap,logSnap,reportSnap]=await Promise.all([
        db.collection('transactions').where('userId','==',userId).where('channelId','==',ctx.channel.id).get(),logs.where('channelId','==',ctx.channel.id).where('model','==',model).get(),reports.where('channelId','==',ctx.channel.id).get()
    ]);
    const allReports=new Map();
    reportSnap.forEach(doc=>{const r=doc.data(),k=String(r.orderId).toUpperCase();if(!allReports.has(k))allReports.set(k,[]);allReports.get(k).push(r);});
    const grouped=new Map();
    txSnap.forEach(doc=>{
        const t=doc.data();if(inactive(t)||t.stockDeductionApplied===false||String(t.channelId||'')!==ctx.channel.id||!text(t.marketplaceOrderId))return;
        const key=text(t.marketplaceOrderId).toUpperCase();if(!grouped.has(key))grouped.set(key,[]);grouped.get(key).push(t);
    });
    const daily=new Map();let cumulative=0,unmatched=0,mixed=0,autoCount=0,payoutMismatch=0;let marginNet=0,marginHpp=0,marginQty=0;
    const getDay=d=>{if(!daily.has(d))daily.set(d,{date:d,qty:0,orderCount:0,hpp:0,settledQty:0,pendingQty:0,actualNet:0,actualCount:0,activeCount:0,omzet:0,missingPriceQty:0,proxyQty:0,unresolved:false,duplicate:false});return daily.get(d);};
    for(const [key,txs] of grouped){
        const t=txs[0],sale=remainingSale(t),items=sale.items,rs=allReports.get(key)||[];
        const selected=items.filter(i=>modelOf(i,ctx)===model);
        const selectedAny=txs.some(tx=>(tx.items||[]).some(i=>modelOf(i,ctx)===model));
        if(!selectedAny)continue;
        const dateFromReport=rs.length&&rs.every(r=>r.date===rs[0].date)?rs[0].date:'';
        const actualDate=dayKey(t.tanggalPesanan)||dateFromReport;
        const d=actualDate||dayKey(t.tanggalTerkirim||t.tanggal);if(!d||d>date)continue;
        const day=getDay(d);
        if(txs.length!==1){day.duplicate=true;day.unresolved=true;continue;}
        if(sale.invalid){day.unresolved=true;continue;}
        if(!shipmentRecorded(t))continue;
        if(sale.empty||(sale.partial&&!selected.length))continue;
        const excluded=!sale.partial&&returned(t);
        const qty=selected.reduce((n,i)=>n+(Number(i.qty)||0),0),hpp=selected.reduce((n,i)=>n+(Number(i.hpp)||0)*(Number(i.qty)||0),0);
        if(!Number.isSafeInteger(qty)||qty<=0){day.unresolved=true;continue;}
        // Count distinct, confirmed non-returned orders per model, even if HPP is incomplete.
        if(!excluded)day.orderCount++;
        const isMixed=items.some(i=>modelOf(i,ctx)!==model);
        if(excluded){day.settlementIssue=true;if(!isMixed&&rs.length){day.actualNet+=rs.reduce((n,r)=>n+r.net-r.topup,0);}continue;}
        if(selected.some(i=>!Number.isFinite(Number(i.hpp))||Number(i.hpp)<=0)){day.unresolved=true;continue;}
        cumulative+=qty;day.qty+=qty;day.hpp+=hpp;day.activeCount++;
        for(const i of selected){if(Number.isSafeInteger(i.omzetProduk)&&i.omzetProduk>=0)day.omzet+=i.omzetProduk;else day.missingPriceQty+=Number(i.qty)||0;}
        if(!actualDate)day.shipDateQty=(day.shipDateQty||0)+qty;
        if(sale.partial){day.pendingQty+=qty;continue;}
        if(rs.length||confirmed(t))day.settledQty+=qty;else day.pendingQty+=qty;
        let net=null;
        const orderPayout=confirmed(t)&&Number.isSafeInteger(t.totalDanaDilepasRincian)&&t.totalDanaDilepasRincian>=0;
        if(orderPayout)autoCount++;
        // Retain legacy detailed reports, but use only one income source.
        const reportNet=rs.length?rs.reduce((n,r)=>n+r.net,0):null;
        if(orderPayout&&rs.length&&reportNet!==t.totalDanaDilepasRincian){
            payoutMismatch++;day.settlementIssue=true;continue;
        }
        if(!isMixed&&rs.length)net=rs.reduce((n,r)=>n+r.net-r.topup,0);
        else if(isMixed&&rs.length){
            let valid=true,total=0;
            for(const r of rs){
                const parts=r.parts||[];
                if(!parts.length||parts.reduce((n,p)=>n+p.net,0)!==r.net||parts.reduce((n,p)=>n+p.topup,0)!==r.topup){valid=false;break;}
                for(const p of parts){
                    const matches=items.filter(i=>(p.skuId&&i.platformSkuId===p.skuId)||(p.productId&&i.platformProductId===p.productId));
                    const names=[...new Set(matches.map(i=>modelOf(i,ctx)))];
                    if(names.length!==1||!names[0]){valid=false;break;}
                    if(names[0]===model)total+=p.net-p.topup;
                }
                if(!valid)break;
            }
            if(valid)net=total;else {mixed++;day.settlementIssue=true;}
        } else if(orderPayout){
            if(isMixed){mixed++;day.settlementIssue=true;}
            else net=t.totalDanaDilepasRincian; // Daily spend is deducted below; no settlement checkbox required.
        }
        if(net!==null){day.actualCount++;day.actualNet+=net;if(d>=shift(date,-89)){marginQty+=qty;marginHpp+=hpp;marginNet+=net;}}
    }
    for(const k of allReports.keys())if(!grouped.has(k))unmatched++;
    const saved=logSnap.docs.map(d=>d.data()).filter(r=>r.model===model&&r.date<=date).sort((a,b)=>a.date.localeCompare(b.date));
    const current=saved.length?saved[saved.length-1].settings:initial;
    const byDate=new Map(saved.map(r=>[r.date,r]));let active=initial;
    const start=shift(date,-181);let rows=[];
    // Keep full test history when available, but bound daily calculation to last 366 days.
    const earliest=saved[0]?.date&&saved[0].date<start? (saved[0].date<shift(date,-365)?shift(date,-365):saved[0].date):start;
    for(const r of saved)if(r.date<earliest)active=r.settings;
    for(let d=earliest;d<=date;d=shift(d,1)){
        const source=byDate.get(d);if(source)active=source.settings;const day=daily.get(d)||{date:d,qty:0,orderCount:0,hpp:0,settledQty:0,pendingQty:0,actualNet:0,actualCount:0,activeCount:0,omzet:0,missingPriceQty:0,proxyQty:0,unresolved:false,duplicate:false};
        const final=!day.settlementIssue&&day.actualCount===day.activeCount&&!day.unresolved&&!day.proxyQty&&day.pendingQty===0&&d<today;
        const beforeAds=final?day.actualNet-day.hpp:null;
        const valid=!!source&&Number.isFinite(beforeAds)&&!day.unresolved&&!day.duplicate;
        rows.push({...day,cpo:source&&day.orderCount?source.spend/day.orderCount:null,logged:!!source,settings:active,cap:active.cap,spend:source?.spend??0,condition:source?.condition||'',omzet:day.missingPriceQty?null:day.omzet,views:source?.views??null,clicks:source?.clicks??null,cart:source?.cart??null,beforeAds,profit:source&&Number.isFinite(beforeAds)?beforeAds-source.spend:null,valid,final});
    }
    const history=rows.slice(-30);
    const loggedRows=history.filter(row=>row.logged);
    if(loggedRows.length){
        const expenseSnapshots=await db.getAll(...loggedRows.map(row=>expenseRefFor(row.date)));
        expenseSnapshots.forEach((snapshot,i)=>{
            const record=snapshot.exists?snapshot.data():null;
            if(record&&record.userId===userId&&record.source==='ads_daily_expense'&&!['deleted','nonaktif','dihapus','void'].includes(statusKey(record.status))){
                loggedRows[i].expensePosted=true;
                loggedRows[i].expenseAmount=Number(record.jumlah);
            }
        });
    }
    return {current,rows:history,trends:summarizeTrends(rows,date,today),analysis:analyze(rows,current,date,platform,today,{firstLog:saved[0]?.date,cumulative:cumulative+(current.priorQty||0),totalSpend:saved.reduce((n,r)=>n+(Number(r.spend)||0),0)}),cumulative:cumulative+(current.priorQty||0),marginSuggestion:marginQty?Math.floor((marginNet-marginHpp)/marginQty):null,marginQty,unmatched,mixed,autoCount,payoutMismatch,reportCount:reportSnap.size,otherOrders:grouped.size,conditions};
}
module.exports={selectGrowth,shopeeAds,dayKey,analyze,settings,summarizeTrends};
