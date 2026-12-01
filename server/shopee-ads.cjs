const { createHash } = require('node:crypto');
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
const initial={base:25000,cap:25000,roas:null,margin:null,target:10000,lossLimit:25000,manualCap:null,step:10,minTest:100000,maxTest:175000,priorQty:0,mode:'target',stage:'auto',launchDays:7};
function settings(input={}) {
    const s={base:amount(input.base,'Budget awal'),cap:amount(input.cap,'Batas harian'),margin:optional(input.margin,'Perkiraan sisa sebelum iklan',-1000000000),target:amount(input.target,'Target sisa per baju'),lossLimit:amount(input.lossLimit,'Batas rugi'),manualCap:optional(input.manualCap,'Batas manual'),step:amount(input.step,'Persen perubahan',1,20),minTest:amount(input.minTest,'Minimal biaya tes'),maxTest:amount(input.maxTest,'Maksimal biaya tes'),priorQty:amount(input.priorQty,'Pcs sebelumnya',0,100000000)};
    s.mode=input.mode==='max'?'max':'target';
    s.stage=input.stage==='launch'?'launch':'auto';
    s.launchDays=amount(input.launchDays??7,'Hari tes produk baru',3,30);
    s.roas=input.roas===''||input.roas===null||input.roas===undefined?null:Number(input.roas);
    if(s.roas!==null&&(!Number.isFinite(s.roas)||s.roas<=0||s.roas>1000))fail('Target ROAS tidak valid.');
    if(s.cap<s.base||s.base<1||s.lossLimit<1||s.maxTest<s.minTest||s.manualCap!==null&&s.manualCap<s.base)fail('Periksa batas harian, budget awal dan batas tes.');
    return s;
}
const statusKey=v=>norm(v).replace(/[^a-z0-9]/g,'');
const returned=t=>t.returnCompleted===true||statusKey(t.orderOutcome)==='returned'||[t.statusPencairan,t.statusDataMarketplace,t.orderOutcome].some(v=>['retur','returpengembalian','dikembalikan','pengembalian','dibatalkan','batal','cancelled','canceled','returned','baranghilang','hilang','lost'].includes(statusKey(v)));
const inactive=t=>t.deleted===true||t.isDeleted===true||['deleted','dihapus','void','nonaktif'].includes(statusKey(t.status));
const confirmed=t=>t.konfirmasiSuksesCairManual===true||['sudahcair','id_sukses_terkonfirmasi','idsuksesterkonfirmasi','cocok'].includes(statusKey(t.statusDataMarketplace))||statusKey(t.statusPencairan)==='sudahcair';
const same=(a,b)=>a&&b&&a.base===b.base&&a.cap===b.cap&&a.roas===b.roas&&(a.mode||'target')===(b.mode||'target');
function analyze(rows,s,asOf,platform='shopee',today='') {
    const map=new Map(rows.map(r=>[r.date,r]));
    const window=end=>Array.from({length:7},(_,i)=>map.get(shift(end,i-6))||{});
    const sum=(w,k)=>w.reduce((n,r)=>n+(Number(r[k])||0),0);
    const summarize=w=>{
        const qty=sum(w,'qty'),spend=sum(w,'spend'),cap=sum(w,'cap'),hpp=sum(w,'hpp');
        const complete=w.every(r=>r.logged&&r.settings&&!r.proxyQty&&!r.unresolved&&!r.duplicate&&r.condition!=='Tidak tahu'&&r.condition!=='Dijeda / stok / promo berubah');
        const omzetKnown=w.every(r=>Number.isFinite(r.omzet)&&!r.missingPriceQty);
        const omzet=omzetKnown?sum(w,'omzet'):null;
        const actualComplete=complete&&w.every(r=>r.final===true);
        const profit=actualComplete?sum(w,'profit'):null;
        return {complete,actualComplete,days:w.filter(r=>r.logged).length,qty,spend,cap,hpp,omzet,profit,per:profit!==null&&qty?profit/qty:null,cpa:qty?spend/qty:null,ratio:spend&&omzet!==null?omzet/spend:null,room:omzet===null?null:omzet-hpp-spend-qty*s.target,serapan:cap?spend/cap:null,early:w.filter(r=>r.condition==='Batas habis sebelum jam 18'&&r.spend>=r.cap*.9).length,positiveDays:w.filter(r=>r.qty>0).length,final:w.filter(r=>r.final).length};
    };
    // Today's unfinished day is displayed, never used as a completed seven-day comparison.
    const end=asOf===today?shift(asOf,-1):asOf;
    const w=window(end),prev=window(shift(end,-7)),a=summarize(w),b=summarize(prev);
    const last=map.get(asOf)||{},base=last.settings||s;let cap=base.cap,budget=base.base,roas=base.roas,action='Pertahankan',reason='Kumpulkan data tujuh hari penuh.',phase='Stabil';
    const consistent=w.every(r=>r.logged&&same(r.settings,base));
    const compare=consistent&&a.complete&&b.complete&&prev.every(r=>same(r.settings,prev[0].settings));
    const recent=rows.filter(r=>r.date<=asOf&&r.logged).sort((x,y)=>y.date.localeCompare(x.date));
    const first=recent[recent.length-1];
    const age=first?Math.floor((Date.parse(asOf)-Date.parse(first.date))/86400000)+1:0;
    const qtyAll=sum(rows,'qty')+(base.priorQty||0);
    const launch=age<=(base.launchDays||7)&&(base.stage==='launch'||qtyAll<30);
    const launchSpend=sum(recent,'spend');
    let actual=null,actualPrevious=null,best=null;
    for(let i=0;i<90;i++){
        const e=shift(end,-i),x=window(e),z=summarize(x);
        if(z.actualComplete&&z.qty>0){
            if(!actual){actual={...z,end:e};continue;}
            if(!actualPrevious&&e<=shift(actual.end,-7)){actualPrevious={...z,end:e};}
            const p=x[6].settings;
            if(p&&x.every(r=>same(r.settings,p))&&z.per>=s.target&&(!best||z.profit>best.profit))best={cap:p.cap,base:p.base,roas:p.roas,mode:p.mode,profit:z.profit,end:e,qty:z.qty};
        }
    }
    const finish=()=>({phase,action,reason,base:budget,cap,roas,current:base,week:a,previous:b,actual,actualPrevious,best,compare,launchSpend,age});
    if(launch)phase='Produk baru / pengujian';
    else if(compare&&a.qty>b.qty&&a.cpa!==null&&b.cpa!==null&&a.cpa<=b.cpa*1.05)phase='Pertumbuhan';
    else if(compare&&(a.qty<b.qty*.9||a.cpa!==null&&b.cpa!==null&&a.cpa>b.cpa*1.2))phase='Penurunan';
    if(last.logged&&last.spend>last.cap){action='Periksa batas';reason='Pemakaian melebihi batas yang dicatat; cek pengaturan marketplace.';return finish();}
    if(last.condition==='Saldo habis'){action='Isi saldo';reason='Saldo habis, bukan alasan menaikkan anggaran.';return finish();}
    if(last.condition==='Tambahan tidak jalan'){action='Periksa tambahan anggaran';reason='Periksa pengaturan tambahan di Shopee.';return finish();}
    if(actual&&actual.profit<=-base.lossLimit&&actual.end>=shift(end,-14)){action='Jeda dan evaluasi';reason='Periode pencairan lengkap menunjukkan rugi melampaui batas pengujian.';return finish();}
    if(a.complete&&a.room!==null&&a.omzet-a.hpp-a.spend< -base.lossLimit){action='Jeda dan periksa';reason='Bahkan sebelum potongan marketplace, biaya sudah melebihi ruang produk.';return finish();}
    if(launch){
        if(launchSpend>=base.maxTest){action='Tahan pengeluaran dan evaluasi';reason='Batas biaya pengujian produk baru tercapai. Periksa pencairan, pesanan dan iklan sebelum melanjutkan.';}
        else{action='Lanjutkan pengujian';reason='Produk baru perlu waktu. Pertahankan anggaran dan pantau pcs serta biaya per pcs; jangan naikkan hanya karena awalnya boncos.';}
        return finish();
    }
    if(!a.complete||!consistent||a.omzet===null){reason='Data tujuh hari belum lengkap atau pengaturan berubah. Jangan menaikkan anggaran.';return finish();}
    if(!compare){reason='Butuh pembanding tujuh hari sebelumnya yang lengkap.';return finish();}
    if(a.qty===0&&a.spend>=base.maxTest){action='Jeda dan periksa pesanan';reason='Biaya pengujian tercapai tanpa penjualan tercatat. Pastikan impor pesanan lengkap.';return finish();}
    if(actual&&actual.end>=shift(end,-28)&&actual.per<s.target){reason='Laba aktual terakhir belum mencapai target. Jangan naikkan anggaran.';if(actual.profit<0)action='Evaluasi penurunan anggaran';return finish();}
    if(a.cpa!==null&&b.cpa!==null&&a.cpa>b.cpa*1.2&&a.qty<=b.qty*1.1&&a.spend>b.spend){action='Uji kembali pengaturan sebelumnya';const prevSet=prev[6].settings;cap=Math.max(base.base,Math.min(base.cap,prevSet.cap));if(platform==='tiktok')budget=cap;reason='Biaya per pcs memburuk tanpa pertumbuhan penjualan sebanding. Uji anggaran sebelumnya; jangan ubah banyak pengaturan sekaligus.';return finish();}
    const constrained=platform==='tiktok'?a.serapan>=.9:a.early>=3&&a.serapan>=.9;
    if(constrained&&a.qty>=b.qty&&a.cpa!==null&&b.cpa!==null&&a.cpa<=b.cpa*1.05&&a.room>0){
        if(!actual||actual.end<shift(end,-28)||actual.per<s.target){reason='Efisiensi membaik, tetapi laba aktual yang cukup baru belum mendukung kenaikan.';return finish();}
        const roomPerDay=(actual.profit+actual.spend-actual.qty*s.target)/7;
        const proposed=Math.floor(Math.min(base.cap*(1+(base.step||10)/100),roomPerDay,base.manualCap??Infinity)/1000)*1000;
        if(proposed>base.cap){cap=proposed;if(platform==='tiktok'||base.base===base.cap)budget=proposed;action='Uji naik anggaran';reason='Batas terpakai, biaya per pcs terjaga dan periode aktual mendukung. Ubah bertahap.';return finish();}
    }
    reason=phase==='Pertumbuhan'?'Penjualan tumbuh dengan biaya per pcs terkendali. Pertahankan pengaturan.':'Belum ada bukti kuat untuk mengubah anggaran atau target.';
    return finish();
}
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
        for(let i=0;i<refs.length;i+=400){const batch=db.batch();for(const x of refs.slice(i,i+400))batch.set(x.ref,x.v);await batch.commit();}
        return {count:refs.length,total};
    }
    const model=text(input.model);
    if(!ctx.models.includes(model))fail('Pilih model yang tersedia di Pengaturan.');
    const date=dayKey(input.date);const today=dayKey(new Date());
    if(!date||date>today)fail('Pilih tanggal hari ini atau sebelumnya.');
    if(action==='save'){
        const s=settings({...input.settings,margin:null,...(platform==='tiktok'?{base:input.settings.cap}:{})});
        const spend=amount(input.spend,'Iklan terpakai');const condition=text(input.condition);
        if(!conditions.includes(condition))fail('Pilih kondisi iklan.');
        const record={channelId:ctx.channel.id,model,date,spend,condition,settings:s,omzet:optional(input.omzet,'Omzet'),views:optional(input.views,'Tayangan'),clicks:optional(input.clicks,'Klik'),cart:optional(input.cart,'Tambah keranjang')};
        if(record.views!==null&&record.clicks!==null&&record.clicks>record.views)fail('Klik tidak boleh melebihi tayangan.');
        await logs.doc(id(ctx.channel.id,model,date)).set(record);return {saved:true};
    }
    if(action!=='load')fail('Tindakan tidak dikenal.');
    const [txSnap,logSnap,reportSnap]=await Promise.all([
        db.collection('transactions').where('userId','==',userId).get(),logs.where('channelId','==',ctx.channel.id).get(),reports.where('channelId','==',ctx.channel.id).get()
    ]);
    const allReports=new Map();
    reportSnap.forEach(doc=>{const r=doc.data(),k=String(r.orderId).toUpperCase();if(!allReports.has(k))allReports.set(k,[]);allReports.get(k).push(r);});
    const grouped=new Map();
    txSnap.forEach(doc=>{
        const t=doc.data();if(inactive(t)||String(t.channelId||'')!==ctx.channel.id||!text(t.marketplaceOrderId))return;
        const key=text(t.marketplaceOrderId).toUpperCase();if(!grouped.has(key))grouped.set(key,[]);grouped.get(key).push(t);
    });
    const daily=new Map();let cumulative=0,unmatched=0,mixed=0;let marginNet=0,marginHpp=0,marginQty=0;
    const getDay=d=>{if(!daily.has(d))daily.set(d,{date:d,qty:0,hpp:0,settledQty:0,pendingQty:0,actualNet:0,actualCount:0,activeCount:0,omzet:0,missingPriceQty:0,proxyQty:0,unresolved:false,duplicate:false});return daily.get(d);};
    for(const [key,txs] of grouped){
        const t=txs[0],items=t.items||[],rs=allReports.get(key)||[];
        const selected=items.filter(i=>modelOf(i,ctx)===model);
        const selectedAny=txs.some(tx=>(tx.items||[]).some(i=>modelOf(i,ctx)===model));
        if(!selectedAny)continue;
        const dateFromReport=rs.length&&rs.every(r=>r.date===rs[0].date)?rs[0].date:'';
        const actualDate=dayKey(t.tanggalPesanan)||dateFromReport;
        const d=actualDate||dayKey(t.tanggalTerkirim||t.tanggal);if(!d||d>date)continue;
        const day=getDay(d);
        if(txs.length!==1){day.duplicate=true;day.unresolved=true;continue;}
        const qty=selected.reduce((n,i)=>n+(Number(i.qty)||0),0),hpp=selected.reduce((n,i)=>n+(Number(i.hpp)||0)*(Number(i.qty)||0),0);
        if(!qty||selected.some(i=>!Number.isFinite(Number(i.hpp))||Number(i.hpp)<=0)){day.unresolved=true;continue;}
        const isMixed=items.some(i=>modelOf(i,ctx)!==model);
        if(returned(t)){day.unresolved=true;if(!isMixed&&rs.length){day.actualNet+=rs.reduce((n,r)=>n+r.net-r.topup,0);}continue;}
        cumulative+=qty;day.qty+=qty;day.hpp+=hpp;day.activeCount++;
        for(const i of selected){if(Number.isSafeInteger(i.omzetProduk)&&i.omzetProduk>=0)day.omzet+=i.omzetProduk;else day.missingPriceQty+=Number(i.qty)||0;}
        if(!actualDate)day.proxyQty+=qty;
        if(rs.length||confirmed(t))day.settledQty+=qty;else day.pendingQty+=qty;
        let net=null;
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
            if(valid)net=total;else {mixed++;day.unresolved=true;}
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
        const source=byDate.get(d);if(source)active=source.settings;const day=daily.get(d)||{date:d,qty:0,hpp:0,settledQty:0,pendingQty:0,actualNet:0,actualCount:0,activeCount:0,omzet:0,missingPriceQty:0,proxyQty:0,unresolved:false,duplicate:false};
        const final=day.actualCount===day.activeCount&&!day.unresolved&&!day.proxyQty&&day.pendingQty===0&&d<today;
        const beforeAds=final?day.actualNet-day.hpp:null;
        const valid=!!source&&Number.isFinite(beforeAds)&&!day.unresolved&&!day.duplicate;
        rows.push({...day,logged:!!source,settings:active,cap:active.cap,spend:source?.spend??0,condition:source?.condition||'',omzet:day.missingPriceQty?null:day.omzet,views:source?.views??null,clicks:source?.clicks??null,cart:source?.cart??null,beforeAds,profit:source&&Number.isFinite(beforeAds)?beforeAds-source.spend:null,valid,final});
    }
    return {current,rows:rows.slice(-30),analysis:analyze(rows,current,date,platform,today),cumulative:cumulative+(current.priorQty||0),marginSuggestion:marginQty?Math.floor((marginNet-marginHpp)/marginQty):null,marginQty,unmatched,mixed,reportCount:reportSnap.size,otherOrders:grouped.size,conditions};
}
module.exports={shopeeAds,dayKey,analyze,settings};
