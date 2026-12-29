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
const returned=t=>t.returnCompleted===true||statusKey(t.orderOutcome)==='returned'||[t.statusPencairan,t.statusDataMarketplace,t.orderOutcome].some(v=>['retur','returpengembalian','dikembalikan','pengembalian','dibatalkan','batal','cancelled','canceled','returned','baranghilang','hilang','lost'].includes(statusKey(v)));
const inactive=t=>t.deleted===true||t.isDeleted===true||['deleted','dihapus','void','nonaktif'].includes(statusKey(t.status));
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
function selectGrowth(result,stock){
    const plan=result.growth;
    if(!plan||!plan.options.length)return result;
    const checked=Number.isSafeInteger(stock)&&stock>=0;
    const choice=checked&&plan.options.find(o=>o.stockNeeded<=stock);
    const base=result.current;
    if(!choice)return {...result,cap:base.cap,base:base.base,choice:null,
        action:checked?'Pertahankan anggaran':'Cek stok sebelum menaikkan anggaran',
        reason:checked?'Stok siap jual belum cukup untuk kenaikan terkecil selama tujuh hari.':'Masukkan stok yang tersedia untuk model dan toko ini. Kurangi pesanan yang sudah dipesan dan alokasi toko lain.'};
    return {...result,choice,cap:choice.cap,base:base.base===base.cap?choice.cap:base.base,
        action:'Uji naik anggaran '+choice.percent+'%',
        reason:'Penjualan dan laba terjaga. Uji satu kenaikan selama tujuh hari penuh. Pertahankan target dan setelan lain. Evaluasi ulang sebelum menaikkan lagi.'};
}
function analyze(rows,s,asOf,platform='shopee',today='',meta={}) {
    return bepPolicy.evaluate(analyzePerformance(rows,s,asOf,platform,today,meta),platform,rows);
}
function analyzePerformance(rows,s,asOf,platform='shopee',today='',meta={}) {
    const map=new Map(rows.map(r=>[r.date,r]));
    const window=end=>Array.from({length:7},(_,i)=>map.get(shift(end,i-6))||{});
    const sum=(w,k)=>w.reduce((n,r)=>n+(Number(r[k])||0),0);
    const blocked=new Set(['Tidak tahu','Dijeda / stok / promo berubah','Saldo habis','Tambahan tidak jalan','Iklan dijeda','Stok bermasalah','Promo berubah']);
    const summarize=w=>{
        const qty=sum(w,'qty'),orders=sum(w,'orderCount'),spend=sum(w,'spend'),cap=sum(w,'cap'),hpp=sum(w,'hpp');
        const records=w.every(r=>r.logged&&r.settings&&!r.proxyQty&&!r.duplicate);
        const complete=records&&w.every(r=>!r.unresolved&&!blocked.has(r.condition));
        const omzet=w.every(r=>Number.isFinite(r.omzet)&&!r.missingPriceQty)?sum(w,'omzet'):null;
        const actualComplete=records&&w.every(r=>r.final===true&&Number.isFinite(r.profit));
        const profit=actualComplete?sum(w,'profit'):null;
        return {duplicate:w.some(r=>r.duplicate),proxyQty:w.some(r=>r.proxyQty),complete,actualComplete,days:w.filter(r=>r.logged).length,qty,orders,cpo:orders?spend/orders:null,spend,cap,hpp,omzet,profit,per:profit!==null&&qty?profit/qty:null,cpa:qty?spend/qty:null,ratio:spend&&omzet!==null?omzet/spend:null,room:omzet===null?null:omzet-hpp-spend-qty*s.target,serapan:cap?spend/cap:null,early:w.filter(r=>r.condition==='Batas habis sebelum jam 18'&&r.spend>=r.cap*.9).length,positiveDays:w.filter(r=>r.qty>0).length,final:w.filter(r=>r.final).length};
    };
    const end=asOf===today?shift(asOf,-1):asOf;
    const w=window(end),prev=window(shift(end,-7)),a=summarize(w),b=summarize(prev);
    const last=map.get(asOf)||{},base=last.settings||s,previousSet=prev[6]?.settings;
    let cap=base.cap,budget=base.base,roas=base.roas,action='Pertahankan',reason='Kumpulkan data tujuh hari penuh.',phase='Mengumpulkan data',phaseReason='';
    const targetName=platform==='tiktok'?'Target ROI':'Target ROAS';
    const targetMode=platform==='shopee'?base.rapidBoost!=='na':(base.mode||'target')==='target';
    const hasTarget=targetMode&&Number.isFinite(base.roas)&&base.roas>0;
    const consistent=w.every(r=>r.logged&&same(r.settings,base));
    const compare=consistent&&a.complete&&b.complete&&previousSet&&prev.every(r=>r.logged&&same(r.settings,previousSet));
    const recent=rows.filter(r=>r.date<=end&&r.logged).sort((x,y)=>y.date.localeCompare(x.date));
    const first=meta.firstLog||recent[recent.length-1]?.date;
    const age=first?Math.floor((Date.parse(end)-Date.parse(first))/86400000)+1:0;
    const qtyAll=Number.isFinite(meta.cumulative)?meta.cumulative-(asOf===today?(last.qty||0):0):sum(rows.filter(r=>r.date<=end),'qty')+(base.priorQty||0);
    const launch=qtyAll<30&&(age<=(base.launchDays||7)||qtyAll<10||recent.length<3);
    const launchSpend=Number.isFinite(meta.totalSpend)?meta.totalSpend-(asOf===today?(last.spend||0):0):sum(recent,'spend');
    const launchBudget=base.maxTest||175000;
    let actual=null,actualPrevious=null,best=null,comparableActual=null;
    for(let i=0;i<90;i++){
        const e=shift(end,-i),x=window(e),z=summarize(x),p=x[6]?.settings;
        if(!z.actualComplete||z.qty<=0)continue;
        const uniform=p&&x.every(r=>same(r.settings,p));
        const entry={...z,end:e,settings:uniform?p:null};
        if(!actual)actual=entry;
        else if(!actualPrevious&&e<=shift(actual.end,-7))actualPrevious=entry;
        if(uniform&&same(p,base)&&!comparableActual&&e>=shift(end,-28))comparableActual=entry;
        if(uniform&&z.per>=s.target&&e>=shift(end,-84)&&(!best||z.profit>best.profit))best={cap:p.cap,base:p.base,roas:p.roas,mode:p.mode||'target',profit:z.profit,per:z.per,end:e,qty:z.qty};
    }
    const actualFresh=actual&&actual.end>=shift(end,-28);
    let roomPerDay=0;
    const reference=comparableActual;
    if(reference&&reference.omzet!==null&&reference.qty>=5&&reference.per>=base.target&&a.omzet!==null&&a.qty>0){
        const oldUnit=reference.omzet/reference.qty-reference.hpp/reference.qty;
        const newUnit=a.omzet/a.qty-a.hpp/a.qty;
        const conservativeUnit=(reference.profit+reference.spend)/reference.qty+Math.min(0,newUnit-oldUnit);
        roomPerDay=Math.max(0,(conservativeUnit-base.target)*Math.min(a.qty,reference.qty)/7);
    }
    const boost=base.rapidBoost||'unknown';
    const priorBoost=previousSet?.rapidBoost||'unknown';
    const validDay=r=>r.logged&&r.settings&&!r.proxyQty&&!r.duplicate&&!r.unresolved&&
        r.condition&&!blocked.has(r.condition)&&Number.isFinite(r.omzet)&&!r.missingPriceQty&&
        Number.isSafeInteger(r.spend)&&r.spend>=0;
    const ready7=consistent&&w.every(validDay);
    const ready14=!!(ready7&&compare&&prev.every(validDay));
    // Only consecutive closed days with the current settings count toward a target test.
    let streak=0;
    while(streak<14){
        const row=map.get(shift(end,-streak));
        if(!row||!validDay(row)||!same(row.settings,base))break;
        streak++;
    }
    const before=window(shift(end,-14)),old=before[0].settings;
    const baseline=streak===14&&old&&old.roas>0&&old.roas!==base.roas&&
        same({...old,roas:base.roas},base)&&before.every(r=>validDay(r)&&same(r.settings,old)&&r.spend<=r.cap)
        ?{...summarize(before),target:old.roas}:null;
    const evaluation={
        streak,baseline,eligibleOn:shift(end,14-streak),
        end,start:shift(end,-6),previousStart:shift(end,-13),previousEnd:shift(end,-7),
        ready7,ready14,valid7:w.filter(validDay).length,valid14:[...prev,...w].filter(validDay).length,
        issues:[...prev,...w].map((r,i)=>{
            const why=!r.logged?'Belum dicatat':!r.condition||r.condition==='Tidak tahu'?'Cek kondisi iklan':
                blocked.has(r.condition)?'Kondisi tidak normal':!validDay(r)?'Cek pesanan, harga dan biaya':
                !same(r.settings,i<7?previousSet:base)?'Setelan berbeda':null;
            return why?{date:shift(end,i-13),why}:null;
        }).filter(Boolean),
        boost,priorBoost
    };
    const outlook=base.bepRoas?bepPolicy.outlook(Array.from({length:60},(_,i)=>{
        const row=map.get(shift(end,-i));
        return row&&validDay(row)?row:null;
    }),base.bepRoas,hasTarget?base.roas:null,ready7,ready14):null;
    if(outlook)outlook.reviewDate=shift(end,7);
    const alert=last.logged&&last.spend>last.cap?'Pemakaian melebihi batas tercatat. Periksa anggaran di marketplace.':
        last.condition==='Saldo habis'?'Saldo habis. Periksa saldo toko.':
        last.condition==='Tambahan tidak jalan'?'Periksa tambahan anggaran Shopee.':'';
    // Spend coverage is independent of order settlement and campaign conditions.
    function usage(days,until=end){
        const period=Array.from({length:days},(_,i)=>map.get(shift(until,i+1-days)));
        const logged=period.filter(r=>r?.logged&&Number.isSafeInteger(r.spend)&&r.spend>=0&&Number.isSafeInteger(r.cap)&&r.cap>0);
        const n=logged.length,paid=sum(logged,'spend'),limit=sum(logged,'cap');
        const rates=logged.map(r=>r.spend/r.cap);
        const series=logged.map(r=>r.spend);
        return {start:shift(until,1-days),end:until,days,n,paid,limit,ratio:n?paid/limit:null,avg:n?paid/n:null,avgLimit:n?limit/n:null,
            min:n?Math.min(...series):null,max:n?Math.max(...series):null,
            near:rates.filter(v=>v>=.9).length,over:rates.filter(v=>v>1).length,
            spread:n?Math.round((Math.max(...rates)-Math.min(...rates))*100):null,
            zeros:logged.filter(r=>r.spend===0).length};
    }
    const utilization=[usage(7),usage(14),usage(30)];
    const u=utilization[0],prior=usage(7,shift(end,-7));
    const nearLimit=u.near>=4&&u.ratio>=.9;
    const lowBoth=u.ratio<.7&&prior.ratio<.7;
    const variable=u.spread>=30;
    const usageNote=u.n<7?'Belum ada tujuh hari penuh. Hari kosong tidak dihitung sebagai Rp0.':
        u.over?'Ada pemakaian di atas batas. Cocokkan batas harian dengan laporan.':
        u.paid===0?'Tidak ada pemakaian selama tujuh hari. Cek status iklan dan saldo.':
        nearLimit?'Pemakaian sering mendekati batas. Periksa laba sebelum menambah anggaran.':
        (variable?'Serapan harian berfluktuasi. ':'')+
        (prior.n===7&&lowBoth?'Selama dua pekan batas jauh di atas pemakaian. Cek trafik, saldo, stok dan target.':
        'Batas masih longgar. Tidak perlu menghabiskan sisa anggaran.');
    const trialSpend=Math.min(u.limit,Math.round(u.paid*1.1));
    const trial=u.n===7&&!u.over&&u.paid>0&&trialSpend>u.paid&&a.actualComplete&&a.complete&&consistent&&a.qty>0?
        {paid:trialSpend,profit:a.profit-(trialSpend-u.paid),per:(a.profit-(trialSpend-u.paid))/a.qty}:null;
    const finish=()=>({outlook,utilization,usageNote,trial,evaluation,alert,phase,phaseReason,action,reason,base:budget,cap,roas,current:base,week:a,previous:b,actual,actualPrevious,best,compare:!!compare,launchSpend,age,roomPerDay});
    if(launch){phase='Produk baru / pengujian';phaseReason='Riwayat masih pendek atau penjualan awal sedikit. Batas tes tetap berlaku setelah hari tes berakhir.';}
    else if(compare&&a.qty>b.qty*1.05&&a.cpa!==null&&(b.cpa===null||a.cpa<=b.cpa*1.15)){phase='Pertumbuhan';phaseReason='Penjualan meningkat; biaya per pcs masih terkendali.';}
    else if(compare&&(a.qty<b.qty*.85||a.cpa!==null&&b.cpa!==null&&a.cpa>b.cpa*1.25&&a.qty<=b.qty*1.1)){phase='Penurunan';phaseReason='Performa melemah dalam dua periode pembanding, bukan karena satu hari buruk.';}
    else if(compare){phase='Stabil';phaseReason='Performa relatif stabil berdasarkan dua periode tujuh hari.';}
    else{phase='Validasi / adaptasi';phaseReason='Produk sudah melewati fase awal, tetapi pembanding atau pengaturan baru belum cukup untuk menyimpulkan tren.';}
    const step=Math.min(.1,Math.max(.01,(base.step||10)/100));
    const changeTarget=(direction,why)=>{if(!hasTarget)return false;const next=Math.min(1000,Math.max(.01,Math.round(base.roas*(1+direction*step)*100)/100));if(next===base.roas)return false;roas=next;action='Uji '+(direction>0?'naikkan ':'turunkan ')+targetName;reason=why;return true;};
    const reduceBudget=()=>{const proposed=Math.max(1000,Math.floor(base.cap*(1-step)/1000)*1000);if(proposed>=base.cap)return false;cap=proposed;budget=Math.min(base.base,cap);return true;};
    const latestActualUnder=actualFresh&&actual.per<base.target;
    const targetOnlyChange=compare&&previousSet.base===base.base&&previousSet.cap===base.cap&&(previousSet.mode||'target')===(base.mode||'target')&&Number.isFinite(previousSet.roas)&&previousSet.roas!==base.roas;
    const capOnlyChange=compare&&previousSet.roas===base.roas&&(previousSet.mode||'target')===(base.mode||'target')&&previousSet.cap!==base.cap&&(previousSet.base===base.base||platform==='tiktok'||previousSet.base===previousSet.cap&&base.base===base.cap);
    const hold=(title,detail)=>{action=title;reason=detail;return finish();};
    if(!ready7){
        phase='Mengumpulkan data';phaseReason='';
        return hold('Pantau dulu',launch&&launchSpend>=launchBudget?
          'Batas biaya tes tercapai. Periksa pengeluaran sebelum melanjutkan.':
          'Tunggu tujuh hari penuh dengan setelan yang sama. Periksa tanggal yang ditandai di bawah.');
    }
    if(a.actualComplete&&a.profit<0&&a.profit<=-base.lossLimit)
        return hold('Jeda dan evaluasi','Rugi tujuh hari penuh mencapai batas rugi. Periksa biaya dan pesanan sebelum melanjutkan.');
    if(a.omzet-a.hpp-a.spend < -base.lossLimit)
        return hold('Periksa risiko rugi','Potensi rugi tujuh hari melewati batas. Tahan pengeluaran sampai pencairan terkonfirmasi.');
    if(launch&&launchSpend>=launchBudget)return hold('Periksa batas tes','Biaya tes produk sudah mencapai batas. Periksa hasil sebelum menambah pengeluaran.');
    if(!ready14)return hold('Evaluasi awal · 7 hari',
        (a.actualComplete&&a.per!==null?(a.per>=base.target?'Laba per pcs mencapai target. ':'Laba per pcs di bawah target. '):'Cek pencairan dan pesanan. ')+
        'Pertahankan setelan sampai ada dua pekan lengkap untuk dibandingkan.');
    if(!a.actualComplete||!b.actualComplete)
        return hold('Tunggu pencairan','Lengkapi laba aktual kedua pekan sebelum mengubah anggaran, target atau akselerasi.');
    if(u.over||prior.over)return hold('Periksa batas harian','Ada pemakaian di atas batas selama 14 hari. Periksa laporan sebelum mengubah setelan.');
    if(!a.spend||!b.spend)return hold('Periksa pemakaian','Perlu pemakaian iklan di kedua pekan untuk membandingkan hasil.');
    if(platform==='shopee'){
        if(boost==='unknown'||priorBoost==='unknown')
            return hold('Cek Akselerasi Performa','Lengkapi status dari riwayat Shopee jika diketahui. Jangan menebak status lama.');
        if(boost!==priorBoost){
            if(!['on','off'].includes(boost)||!['on','off'].includes(priorBoost)||!hasTarget||
               !same({...previousSet,rapidBoost:boost},base))
                return hold('Pisahkan perubahan','Mode, target atau anggaran ikut berbeda. Bandingkan dua pekan dengan hanya satu perubahan.');
            if(a.qty<5||b.qty<5||a.positiveDays<3||b.positiveDays<3)
                return hold('Sampel belum cukup','Perlu minimal 5 pcs dan 3 hari penjualan di masing-masing pekan.');
            const on=boost==='on'?a:b,off=boost==='off'?a:b;
            if(on.profit>off.profit&&on.per>=base.target&&on.cpa<=off.cpa*1.1&&on.qty>=off.qty)
                return hold(boost==='on'?'Pertahankan akselerasi aktif':'Uji aktifkan kembali akselerasi',
                    'Pekan aktif menghasilkan laba lebih tinggi dan mencapai target per pcs. Jaga anggaran dan ROAS tetap sama selama tujuh hari.');
            if(off.profit>on.profit&&off.per>=base.target&&off.cpa<=on.cpa)
                return hold(boost==='off'?'Pertahankan akselerasi nonaktif':'Uji matikan akselerasi',
                    'Pekan nonaktif lebih menguntungkan dengan biaya per pcs tidak lebih tinggi. Pantau tujuh hari tanpa mengubah target atau anggaran.');
            return hold('Belum ada pilihan yang jelas','Selisih laba dan biaya per pcs belum mendukung satu status. Cek pengaruh promo, stok dan penjualan organik.');
        }
        if(boost!=='na'&&!hasTarget)return hold('Lengkapi target ROAS','Isi target GMV Max ROAS yang benar pada pengaturan iklan.');
    }
    if(a.qty<5||b.qty<5||a.positiveDays<3||b.positiveDays<3)
        return hold('Sampel belum cukup','Perlu minimal 5 pcs dan 3 hari penjualan per pekan. Periksa biaya dan pesanan sebelum menambah anggaran.');
    if(!same(previousSet,base)&&!capOnlyChange&&!targetOnlyChange)
        return hold('Pisahkan perubahan','Bandingkan dua pekan dengan hanya satu perubahan setelan agar hasilnya bisa dinilai.');
    if(lowBoth&&a.profit<=0)return hold('Tahan biaya iklan','Iklan kurang terserap dan laba tidak positif. Batasi pengeluaran. Bandingkan biaya per pesanan dan jumlah pesanan sebelum menambah trafik.');
    if(platform==='shopee'&&hasTarget&&same(previousSet,base)&&!launch){
        if(boost==='on'&&a.per<base.target&&b.per<base.target&&a.cpa>=b.cpa)
            return hold('Uji matikan akselerasi','Laba per pcs di bawah target dua pekan dan biaya per pcs tidak turun. Uji tujuh hari dengan target dan anggaran tetap.');
        if(boost==='off'&&!variable&&a.serapan!==null&&b.serapan!==null&&a.serapan<0.5&&b.serapan<0.65&&a.qty<=b.qty&&a.per>=base.target&&b.per>=base.target&&
           [a,b].every(z=>z.profit-z.spend*(1/0.7-1)>=base.target*z.qty))
            return hold('Uji aktifkan akselerasi','Serapan rendah dua pekan. Simulasi kenaikan biaya pada omzet tetap masih memenuhi target per pcs. Cek stok dan uji tujuh hari tanpa mengubah setelan lain.');
    }
    if(launch){
        if(launchSpend>=launchBudget){action='Tahan pengeluaran dan evaluasi';reason='Batas total biaya tes awal tercapai. Jangan menambah dana hanya karena masa belajar belum selesai; periksa penjualan, konten dan pencairan.';}
        else{action='Lanjutkan pengujian';reason='Produk baru perlu waktu membangun penjualan. Pertahankan pengaturan dalam batas tes; satu-dua hari lambat bukan alasan langsung mengubah target.';}
        return finish();
    }
    if(!a.complete||!consistent||a.omzet===null){reason='Kumpulkan tujuh hari penuh dengan pengaturan yang sama dan lengkapi catatan serta impor pesanan. Laba aktual tetap dihitung terpisah jika lengkap.';return finish();}
    if(a.qty===0&&a.spend>=launchBudget){action='Jeda dan periksa pesanan';reason='Biaya tes tercapai tanpa penjualan tercatat. Pastikan impor pesanan lengkap.';return finish();}
    if(!compare){reason='Butuh dua periode lengkap untuk menilai perubahan. Jangan mengubah target hanya karena fluktuasi jangka pendek.';return finish();}
    const growing=a.qty>b.qty*1.05;
    const cpaWorse=a.cpa!==null&&b.cpa!==null&&a.cpa>b.cpa*1.2;
    const deteriorated=(cpaWorse&&a.qty<=b.qty*1.1&&a.spend>b.spend)||(a.qty<b.qty*.8&&a.spend>=b.spend*.9);
    const actualImproved=actual&&actualPrevious&&actual.end>=shift(end,-14)&&actual.profit>actualPrevious.profit&&actual.per>=base.target;
    const maxCap=base.manualCap??Infinity;
    if(targetOnlyChange&&deteriorated&&!actualImproved&&hasTarget&&previousSet.roas>=base.roas){roas=previousSet.roas;action='Uji kembali '+targetName+' sebelumnya';reason='Setelah target dilonggarkan, biaya/pcs memburuk tanpa pertumbuhan sebanding. Kembali ke target sebelumnya; anggaran tetap.';return finish();}
    if(targetOnlyChange&&deteriorated&&!actualImproved&&hasTarget&&previousSet.roas<base.roas&&roomPerDay>=base.cap){roas=previousSet.roas;action='Uji kembali '+targetName+' sebelumnya';reason='Setelah target diperketat, penjualan menurun tanpa perbaikan biaya; laba aktual sebanding masih memberi ruang untuk target sebelumnya. Anggaran tetap.';return finish();}
    if(capOnlyChange&&deteriorated&&previousSet.cap<base.cap&&!actualImproved){cap=previousSet.cap;budget=Math.min(base.base,cap);action='Uji kembali anggaran sebelumnya';reason='Kenaikan anggaran tidak diikuti pertumbuhan penjualan sebanding. Pertahankan target; uji batas sebelumnya.';return finish();}
    if((deteriorated&&!actualImproved)||(latestActualUnder&&actual.profit<0&&!growing)){
        if(changeTarget(1,'Biaya iklan per pcs memburuk tanpa pertumbuhan cukup atau laba aktual merugi. Uji target lebih selektif; anggaran tetap. Evaluasi tujuh hari.'))return finish();
        if(reduceBudget()){action='Uji turunkan anggaran';reason='Biaya dan penjualan tidak seimbang. Pada Max Delivery atau tanpa target, kurangi anggaran bertahap.';return finish();}
    }
    const constrained=nearLimit;
    const efficient=a.cpa!==null&&b.cpa!==null&&a.cpa<=b.cpa*1.1;
    const floor=Math.max(1,base.target);
    const growthRoom=a.per>=floor&&b.per>=floor&&a.profit>=b.profit&&roomPerDay>base.cap&&base.cap<maxCap&&!latestActualUnder;
    if(constrained&&a.qty>=b.qty&&efficient&&growthRoom){
        if(!same(previousSet,base))return hold('Pertahankan setelan','Tunggu dua pekan dengan anggaran, target dan mode yang sama sebelum menambah anggaran.');

        const growthPct=100*(a.qty-b.qty)/b.qty;
        const limit=base.growthLimit??50;
        const options=[];
        const blocks=[];
        for(const percent of [50,40,30,20,10]){
            const proposed=Math.floor(base.cap*(100+percent)/100);
            const stockNeeded=Math.ceil(a.qty*(100+percent)/100);
            const simulated=a.profit+a.spend-7*proposed;
            const projectedSpend=Math.min(7*proposed,Math.round(a.spend*(100+percent)/100));
            const required=percent===50?Math.max(20000,floor):floor;
            const block=percent>limit?'Batas kenaikan pilihanmu':
                proposed>maxCap?'Melebihi batas anggaran harian':
                proposed<=base.cap?'Nominal terlalu kecil':
                growthPct<(percent-10)/2?'Pertumbuhan pcs belum mencapai '+((percent-10)/2)+'%':
                percent>=30&&(a.serapan<.9||b.serapan<.9)?'Serapan perlu 90% di kedua pekan':
                percent>=30&&a.cpa>b.cpa?'Biaya per pcs naik':
                percent===50&&Math.min(a.per,b.per)<required?'Laba kedua pekan perlu minimal Rp20.000/pcs dan memenuhi target':
                proposed>roomPerDay||simulated<floor*a.qty?'Laba simulasi di bawah target':bepPolicy.growthBlock(outlook,percent,a.omzet,proposed);
            if(block)blocks.push({percent,block});
            else options.push({fullRoas:a.omzet/(7*proposed),percent,cap:proposed,stockNeeded,simulated,per:simulated/a.qty,projectedSpend,projectedProfit:a.profit+a.spend-projectedSpend});
        }
        const result=finish();
        result.growth={options,blocks,growthPct,limit,floor};
        if(!options.length)return {...result,action:'Pertahankan anggaran',reason:blocks[blocks.length-1].block+'.'};
        return selectGrowth(result,meta.stock);
    }
    if(constrained&&a.qty>=b.qty&&efficient&&base.cap<maxCap&&!growthRoom)
        return hold('Pertahankan anggaran','Kenaikan perlu laba per pcs sesuai target di kedua pekan, total laba tidak turun, serta ruang biaya untuk tambahan anggaran.');
    if(constrained&&base.cap>=maxCap)return hold('Batas anggaran tercapai','Batas maksimal harian yang kamu tetapkan tetap berlaku.');
    const slow=a.qty<=b.qty*1.05;
    const underDelivery=a.serapan!==null&&a.serapan<.5&&b.serapan!==null&&b.serapan<.65;
    if(!constrained&&variable)
        return hold('Pertahankan batas harian','Selisih serapan tertinggi dan terendah mencapai '+u.spread+' poin persentase. Cek hari promo, stok dan saldo. Jangan menaikkan batas berdasarkan satu hari ramai.');
    if(underDelivery&&slow&&same(previousSet,base)&&b.per>=base.target&&hasTarget&&a.positiveDays>=3&&roomPerDay>=base.cap&&!latestActualUnder){
        if(changeTarget(-1,'Anggaran kurang terserap dalam dua periode dan penjualan melambat. Uji target lebih longgar; bahkan jika anggaran terpakai penuh, riwayat laba aktual masih memberi ruang. Anggaran tetap.'))return finish();
    }
    if(latestActualUnder){reason='Laba aktual belum mencapai target sisa. Jika penjualan bertumbuh, jangan buru-buru memperketat target; pantau biaya serta pencairan berikutnya.';return finish();}
    if(underDelivery&&slow){reason=targetMode?'Penayangan rendah bisa terkait target ketat, stok, permintaan atau materi iklan. Ruang laba aktual belum cukup untuk melonggarkan target; periksa rekomendasi marketplace.':'Max Delivery tidak memiliki Target ROI yang bisa diturunkan. Periksa materi, stok, permintaan dan alokasi anggaran.';return finish();}
    if(!constrained){
        if(lowBoth&&slow&&hasTarget)return hold('Periksa target dan trafik','Target mungkin terlalu ketat. Periksa tayangan, klik, stok dan materi iklan. Uji hanya satu perubahan setelah penyebabnya lebih jelas.');
        return hold('Pertahankan batas harian',growing?'Penjualan naik tanpa perlu menambah batas. Pantau laba per pcs.':'Anggaran belum menjadi kendala yang jelas. Pantau laba dan biaya per pcs tanpa mengejar serapan penuh.');
    }
    reason=growing||actualImproved?'Penjualan atau laba berkembang. Pertahankan momentum, jangan mengubah pengaturan hanya untuk mengejar angka target.':'Belum ada bukti kuat untuk mengubah pengaturan. Prioritaskan tren jangka panjang dan evaluasi berkala.';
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
        const t=doc.data();if(inactive(t)||String(t.channelId||'')!==ctx.channel.id||!text(t.marketplaceOrderId))return;
        const key=text(t.marketplaceOrderId).toUpperCase();if(!grouped.has(key))grouped.set(key,[]);grouped.get(key).push(t);
    });
    const daily=new Map();let cumulative=0,unmatched=0,mixed=0,autoCount=0,payoutMismatch=0;let marginNet=0,marginHpp=0,marginQty=0;
    const getDay=d=>{if(!daily.has(d))daily.set(d,{date:d,qty:0,orderCount:0,hpp:0,settledQty:0,pendingQty:0,actualNet:0,actualCount:0,activeCount:0,omzet:0,missingPriceQty:0,proxyQty:0,unresolved:false,duplicate:false});return daily.get(d);};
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
        if(!qty){day.unresolved=true;continue;}
        // Count distinct, confirmed non-returned orders per model, even if HPP is incomplete.
        if(!returned(t))day.orderCount++;
        if(selected.some(i=>!Number.isFinite(Number(i.hpp))||Number(i.hpp)<=0)){day.unresolved=true;continue;}
        const isMixed=items.some(i=>modelOf(i,ctx)!==model);
        if(returned(t)){day.unresolved=true;if(!isMixed&&rs.length){day.actualNet+=rs.reduce((n,r)=>n+r.net-r.topup,0);}continue;}
        cumulative+=qty;day.qty+=qty;day.hpp+=hpp;day.activeCount++;
        for(const i of selected){if(Number.isSafeInteger(i.omzetProduk)&&i.omzetProduk>=0)day.omzet+=i.omzetProduk;else day.missingPriceQty+=Number(i.qty)||0;}
        if(!actualDate)day.proxyQty+=qty;
        if(rs.length||confirmed(t))day.settledQty+=qty;else day.pendingQty+=qty;
        let net=null;
        const orderPayout=confirmed(t)&&Number.isSafeInteger(t.totalDanaDilepasRincian)&&t.totalDanaDilepasRincian>=0;
        if(orderPayout)autoCount++;
        // Retain legacy detailed reports, but use only one income source.
        const reportNet=rs.length?rs.reduce((n,r)=>n+r.net,0):null;
        if(orderPayout&&rs.length&&reportNet!==t.totalDanaDilepasRincian){
            payoutMismatch++;day.unresolved=true;continue;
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
            if(valid)net=total;else {mixed++;day.unresolved=true;}
        } else if(orderPayout){
            if(isMixed){mixed++;day.unresolved=true;}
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
        const final=day.actualCount===day.activeCount&&!day.unresolved&&!day.proxyQty&&day.pendingQty===0&&d<today;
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
