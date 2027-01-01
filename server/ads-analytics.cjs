const adCosts=require('./ad-evaluation-cost.cjs');
const events=require('./ad-events.cjs');
const demandPolicy=require('./ad-demand.cjs');
const text = v => String(v ?? '').trim();
const norm = v => text(v).normalize('NFKC').toLowerCase().replace(/\s+/g, ' ');
const fail = (message, status=400) => { throw Object.assign(new Error(message), {status}); };
const fmt = new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Jakarta',year:'numeric',month:'2-digit',day:'2-digit'});
function dayKey(v) {
    if (!v) return '';
    if (v?.toDate) v=v.toDate();
    if (v?.seconds !== undefined || v?._seconds !== undefined) v=new Date((v.seconds??v._seconds)*1000);
    if(typeof v==='number' && v>1e12)v=new Date(v);
    if(typeof v==='string')v=v.trim().replace(/^(\d{1,2})[\/-](\d{1,2})[\/-](\d{4})(?=$|[ T])/,'$3-$2-$1');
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
const initial={bepRoas:null,base:25000,cap:25000,roas:null,margin:null,target:10000,lossLimit:null,manualCap:null,step:10,minTest:100000,maxTest:175000,priorQty:0,mode:'target',stage:'auto',launchDays:7};
function settings(input={}) {
    const s={base:amount(input.base,'Budget awal'),cap:amount(input.cap,'Batas harian'),margin:optional(input.margin,'Perkiraan sisa sebelum iklan',-1000000000),target:amount(input.target,'Target sisa per baju'),lossLimit:optional(input.lossLimit,'Ambang jeda')||null,manualCap:optional(input.manualCap,'Batas manual')||null,step:10,minTest:amount(input.minTest,'Minimal biaya tes'),maxTest:amount(input.maxTest,'Maksimal biaya tes'),priorQty:0};
    s.mode=input.mode==='max'?'max':'target';
    if(['on','off','na','unknown'].includes(input.rapidBoost))s.rapidBoost=input.rapidBoost;
    s.growthLimit=50;
    s.stage='auto';
    s.launchDays=7;
    s.bepRoas=bepPolicy.readBep(input.bepRoas);
    if(Number.isNaN(s.bepRoas))fail('ROAS impas harus 0,01 sampai 1000 dengan maksimal dua angka desimal.');
    s.roas=input.roas===''||input.roas===null||input.roas===undefined?null:Number(input.roas);
    if(s.roas!==null&&(!Number.isFinite(s.roas)||s.roas<=0||s.roas>1000))fail('Target ROAS tidak valid.');
    if(s.cap<s.base||s.base<1||s.maxTest<1)fail('Periksa batas harian, budget awal dan batas tes.');
    return s;
}
const statusKey=v=>norm(v).replace(/[^a-z0-9]/g,'');
const returned=t=>t.returnCompleted===true||statusKey(t.orderOutcome)==='returned'||[t.status,t.statusPencairan,t.statusDataMarketplace,t.orderOutcome].some(v=>['retur','returpengembalian','dikembalikan','pengembalian','dibatalkan','batal','cancelled','canceled','returned','baranghilang','hilang','lost'].includes(statusKey(v)));
const inactive=t=>t.archived===true||!!t.deletedAt||t.deleted===true||t.isDeleted===true||['deleted','dihapus','void','nonaktif'].includes(statusKey(t.status));
const confirmed=t=>t.konfirmasiSuksesCairManual===true||statusKey(t.statusPencairan)==='sudahcair';
const same=(a,b)=>a&&b&&(a.rapidBoost||'unknown')===(b.rapidBoost||'unknown')&&a.base===b.base&&a.cap===b.cap&&a.roas===b.roas&&(a.mode||'target')===(b.mode||'target');
function summarizeTrends(rows,asOf,today='') {
    const map=new Map(rows.map(r=>[r.date,r]));
    const sum=(w,k)=>w.reduce((n,r)=>n+(Number(r[k])||0),0);
    const blocked=new Set(['Tidak tahu','Dijeda / stok / promo berubah','Saldo habis','Tambahan tidak jalan','Iklan dijeda','Stok bermasalah','Promo berubah']);
    function period(end,n) {
        const start=shift(end,1-n),w=Array.from({length:n},(_,i)=>map.get(shift(start,i))||{});
        const validCost=r=>r.logged&&Number.isSafeInteger(r.spend)&&r.spend>=0;
        const logged=w.filter(validCost),days=logged.length;
        const missingDates=w.flatMap((r,i)=>validCost(r)?[]:[shift(start,i)]);
        const qty=sum(w,'qty'),orders=sum(w,'orderCount'),recordedSpend=sum(logged,'spend');
        const todayPartial=end===today;
        const orderDataComplete=w.every(r=>r.date&&!r.proxyQty&&!r.unresolved&&!r.duplicate);
        const spendComplete=days===n&&!todayPartial;

        const omzet=w.every(r=>Number.isFinite(r.omzet)&&!r.missingPriceQty)?sum(w,'omzet'):null;
        const complete=orderDataComplete&&spendComplete&&omzet!==null;
        const spend=days?recordedSpend:null;
        // The range's full shipment totals and recorded spend are indicative only.
        // Keep comparisons, growth and payouts gated on full coverage.
        const canDivide=orderDataComplete&&(spend>0||spendComplete&&spend===0);
        const roas=orderDataComplete&&omzet!==null&&spend>0?omzet/spend:null;
        const cpa=canDivide&&qty>0?spend/qty:null;
        const cpo=canDivide&&orders>0?spend/orders:null;
        const actualComplete=complete&&w.every(r=>r.final===true&&Number.isFinite(r.profit));
        const profit=actualComplete?sum(w,'profit'):null;
        const conditionsOk=complete&&w.every(r=>!blocked.has(r.condition));
        const uniform=conditionsOk&&w.every(r=>same(r.settings,w[0].settings));
        const optional=k=>w.every(r=>r.logged&&Number.isFinite(r[k]))?sum(w,k):null;
        return {start,end,days,n,todayPartial,complete,spendComplete,orderDataComplete,conditionsOk,uniform,qty,orders,omzet,spend,roas,cpa,cpo,missingDates,profit,actualComplete,views:optional('views'),clicks:optional('clicks'),cart:optional('cart')};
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
        else if([current,previous].some(r=>r.missingDates.length))note='Angka sementara memakai seluruh penjualan periode dan hanya biaya yang tercatat. ROAS bisa terlihat terlalu tinggi dan biaya per pesanan terlalu rendah. Angka ini tidak dipakai untuk menyarankan kenaikan.';
        else if(!current.complete||!previous.complete)note='Ada data pesanan atau omzet yang belum lengkap. Rasio yang terdampak belum ditampilkan.';
        else if(!current.spend||!previous.spend)note='ROAS tidak bisa dihitung untuk periode dengan biaya iklan Rp0.';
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
        reason:'Pesanan dan sisa setelah iklan mendukung kenaikan. Uji satu kenaikan selama tujuh hari penuh. Pertahankan target dan setelan lain. Evaluasi ulang sebelum menaikkan lagi.'};
}
// Shipment figures are never posted to accounting. Compare both weeks on the same basis.
function assessPeriod(w,bep,useActual){
    const gross=w.omzet-w.hpp;
    const room=w.complete&&w.omzet!==null&&bep>0&&(!w.qty||w.hpp>0)
        ?Math.floor(Math.min(w.omzet/bep,gross)):null;
    w.signal=useActual&&w.actualComplete?w.profit:room===null?null:room-w.spend;
    w.scored=Number.isFinite(w.signal);
    w.unit=w.scored&&w.qty?w.signal/w.qty:null;
}
function weeklyAdjustment(a,b) {
    const severe = a.signal < 0 || a.qty <= b.qty * .8 ||
        (b.cpa > 0 && a.cpa >= b.cpa * 1.3);
    return severe ? .10 : .05;
}
function analyze(rows,s,asOf,platform='shopee',today='',meta={}) {
    const result=bepPolicy.evaluate(analyzePerformance(rows,s,asOf,platform,today,meta),platform,rows);
    const guarded=platform==='shopee'?demandPolicy.guard(result,rows,asOf):result;
    return events.assess(guarded,rows,asOf,platform);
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
        return {duplicate:w.some(r=>r.duplicate),proxyQty:w.some(r=>r.proxyQty),complete,actualComplete,days:w.filter(r=>r.logged).length,qty,orders,cpo:orders?spend/orders:null,spend,cap,hpp,omzet,profit,per:profit!==null&&qty?profit/qty:null,cpa:qty?spend/qty:null,ratio:spend&&omzet!==null?omzet/spend:null,room:omzet===null?null:omzet-hpp-spend-qty*s.target,serapan:cap?w.reduce((n,r)=>n+(adCosts.usage(r)||0),0)/cap:null,early:w.filter(r=>r.condition==='Batas habis sebelum jam 18'&&adCosts.usage(r)>=r.cap*.9).length,positiveDays:w.filter(r=>r.qty>0).length,final:w.filter(r=>r.final).length};
    };
    const end=asOf===today?shift(asOf,-1):asOf;
    const w=window(end),prev=window(shift(end,-7)),a=summarize(w),b=summarize(prev);
    const last=map.get(asOf)||{},stored=last.settings||s,previousSet=prev[6]?.settings;
    // Keep the effective threshold out of editable settings and historical records.
    const base={...stored,manualCap:Number(stored.manualCap)>0?Number(stored.manualCap):null};
    let cap=base.cap,budget=base.base,roas=base.roas,action='Pertahankan',reason='Kumpulkan data tujuh hari penuh.',phase='Mengumpulkan data',phaseReason='';
    const targetName=platform==='tiktok'?'Target ROI':'Target ROAS';
    const targetMode=platform==='shopee'?base.rapidBoost!=='na':(base.mode||'target')==='target';
    const hasTarget=targetMode&&Number.isFinite(base.roas)&&base.roas>0;
    const consistent=w.every(r=>r.logged&&same(r.settings,base));
    const compare=consistent&&a.complete&&b.complete&&previousSet&&prev.every(r=>r.logged&&same(r.settings,previousSet));
    const recent=rows.filter(r=>r.date<=end&&r.logged).sort((x,y)=>y.date.localeCompare(x.date));
    const first=meta.firstLog||recent[recent.length-1]?.date;
    const age=first?Math.floor((Date.parse(end)-Date.parse(first))/86400000)+1:0;
    const qtyAll=Number.isFinite(meta.cumulative)?meta.cumulative-(asOf===today?(last.qty||0):0):sum(rows.filter(r=>r.date<=end),'qty');
    const launch=qtyAll<30&&(age<=7||qtyAll<10||recent.length<3);
    const launchSpend=Number.isFinite(meta.totalSpend)?meta.totalSpend-(asOf===today?(adCosts.usage(last)||0):0):recent.reduce((n,r)=>n+(adCosts.usage(r)||0),0);
    const launchBudget=base.maxTest||175000;
    let actual=null,actualPrevious=null,best=null;
    for(let i=0;i<90;i++){
        const e=shift(end,-i),x=window(e),z=summarize(x),p=x[6]?.settings;
        if(!z.actualComplete||z.qty<=0)continue;
        const uniform=p&&x.every(r=>same(r.settings,p));
        const entry={...z,end:e,settings:uniform?p:null};
        if(!actual)actual=entry;
        else if(!actualPrevious&&e<=shift(actual.end,-7))actualPrevious=entry;

        if(uniform&&z.per>=s.target&&e>=shift(end,-84)&&(!best||z.profit>best.profit))best={cap:p.cap,base:p.base,roas:p.roas,mode:p.mode||'target',profit:z.profit,per:z.per,end:e,qty:z.qty};
    }
    const bep=bepPolicy.readBep(base.bepRoas);
    const estimated=!(a.actualComplete&&b.actualComplete);
    for(const period of [a,b])assessPeriod(period,bep,!estimated);
    const fullCost=amount=>adCosts.breakdown(amount).totalCost;
    const roomPerDay=[a,b].every(z=>z.scored&&z.qty>0)
        ?Math.max(0,Math.min(...[a,b].map(z=>(z.signal+z.spend-base.target*z.qty)/7/1.12))):0;
    const boost=base.rapidBoost||'unknown';
    const priorBoost=previousSet?.rapidBoost||'unknown';
    const validDay=r=>r.logged&&r.settings&&(!r.qty||Number.isFinite(r.hpp)&&r.hpp>0)&&!r.proxyQty&&!r.duplicate&&!r.unresolved&&
        r.condition&&!blocked.has(r.condition)&&Number.isFinite(r.omzet)&&!r.missingPriceQty&&
        Number.isSafeInteger(r.spend)&&r.spend>=0;
    const spendSample=w.filter(r=>validDay(r)&&r.spend>0&&same(r.settings,base))
        .map(adCosts.usage).sort((x,y)=>x-y);
    const middle=Math.floor(spendSample.length/2);
    const typical=spendSample.length<3?null:Math.round((spendSample[middle]+spendSample[Math.floor((spendSample.length-1)/2)])/2);
    const daily=Number(base.base)||Number(base.cap)||25000;
    const automatic=Math.max(1,Math.min(daily,typical??daily));
    const savedLimit=Number(stored.lossLimit);
    base.lossLimit=Number.isSafeInteger(savedLimit)&&savedLimit>0?savedLimit:automatic;
    const risk={automatic,typical,sample:spendSample.length,manual:savedLimit>0};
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
        same({...old,roas:base.roas},base)&&before.every(r=>validDay(r)&&same(r.settings,old)&&adCosts.usage(r)<=r.cap)
        ?{...summarize(before),target:old.roas}:null;
    if(baseline&& (estimated||baseline.actualComplete))assessPeriod(baseline,bep,!estimated);
    const priorOn=platform==='shopee'&&boost==='off'&&streak===14&&
        before.every(r=>validDay(r)&&r.settings.rapidBoost==='on'&&same({...r.settings,rapidBoost:'off'},base)&&adCosts.usage(r)<=r.cap&&
          !r.unmatchedSpecial&&!r.demand?.some(x=>x.special||x.repeat||x.qty>=5))?summarize(before):null;
    if(priorOn&&(estimated||priorOn.actualComplete))assessPeriod(priorOn,bep,!estimated);
    const evaluation={
        estimated,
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
    const alert=last.logged&&adCosts.usage(last)>last.cap?'Pemakaian melebihi batas tercatat. Periksa anggaran di marketplace.':
        last.condition==='Saldo habis'?'Saldo habis. Periksa saldo toko.':
        last.condition==='Tambahan tidak jalan'?'Periksa tambahan anggaran Shopee.':'';
    // Spend coverage is independent of order settlement and campaign conditions.
    function usage(days,until=end){
        const period=Array.from({length:days},(_,i)=>map.get(shift(until,i+1-days)));
        const logged=period.filter(r=>r?.logged&&Number.isSafeInteger(r.spend)&&r.spend>=0&&Number.isSafeInteger(r.cap)&&r.cap>0);
        const n=logged.length,paid=logged.reduce((n,r)=>n+adCosts.usage(r),0),limit=sum(logged,'cap');
        const rates=logged.map(r=>adCosts.usage(r)/r.cap);
        const series=logged.map(adCosts.usage);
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
    const trial=u.n===7&&!u.over&&u.paid>0&&trialSpend>u.paid&&a.scored&&a.complete&&consistent&&a.qty>0?
        {paid:trialSpend,profit:a.signal-(trialSpend-u.paid),per:(a.signal-(trialSpend-u.paid))/a.qty}:null;
    const finish=()=>({risk,outlook,utilization,usageNote,trial,evaluation,alert,phase,phaseReason,action,reason,base:budget,cap,roas,current:base,week:a,previous:b,actual,actualPrevious,best,compare:!!compare,launchSpend,age,roomPerDay});
    if(launch){phase='Produk baru / pengujian';phaseReason='Riwayat masih pendek atau penjualan awal sedikit. Batas tes tetap berlaku setelah hari tes berakhir.';}
    else if(compare&&a.qty>b.qty*1.05&&a.cpa!==null&&(b.cpa===null||a.cpa<=b.cpa*1.15)){phase='Pertumbuhan';phaseReason='Penjualan meningkat; biaya per pcs masih terkendali.';}
    else if(compare&&(a.qty<b.qty*.85||a.cpa!==null&&b.cpa!==null&&a.cpa>b.cpa*1.25&&a.qty<=b.qty*1.1)){phase='Penurunan';phaseReason='Performa melemah dalam dua periode pembanding, bukan karena satu hari buruk.';}
    else if(compare){phase='Stabil';phaseReason='Performa relatif stabil berdasarkan dua periode tujuh hari.';}
    else{phase='Validasi / adaptasi';phaseReason='Produk sudah melewati fase awal, tetapi pembanding atau pengaturan baru belum cukup untuk menyimpulkan tren.';}
    // Compare complete weeks. Legacy manual percentages do not drive advice.
    const step=weeklyAdjustment(a,b);
    const changeTarget=(direction,why)=>{if(!hasTarget)return false;const next=Math.min(1000,Math.max(.01,Math.round(base.roas*(1+direction*step)*100)/100));if(next===base.roas)return false;roas=next;action='Uji '+(direction>0?'naikkan ':'turunkan ')+targetName;reason=why;return true;};
    const reduceBudget=()=>{const proposed=Math.max(1000,Math.round(base.cap*(1-step)));if(proposed>=base.cap)return false;cap=proposed;budget=Math.min(base.base,cap);return true;};
    const belowGoal=a.scored&&a.unit<base.target;
    const targetOnlyChange=compare&&previousSet.base===base.base&&previousSet.cap===base.cap&&(previousSet.mode||'target')===(base.mode||'target')&&Number.isFinite(previousSet.roas)&&previousSet.roas!==base.roas;
    const capOnlyChange=compare&&previousSet.roas===base.roas&&(previousSet.mode||'target')===(base.mode||'target')&&previousSet.cap!==base.cap&&(previousSet.base===base.base||platform==='tiktok'||previousSet.base===previousSet.cap&&base.base===base.cap);
    const hold=(title,detail)=>{action=title;reason=detail;return finish();};
    const recentDays=w.slice(-3);
    if(bep&&recentDays.every(validDay)){
        const spend=sum(recentDays,'spend'),sales=sum(recentDays,'omzet');
        const final=recentDays.every(r=>r.final&&Number.isFinite(r.profit));
        const gap=final?-sum(recentDays,'profit'):spend-Math.floor(Math.min(sales/bep,sales-sum(recentDays,'hpp')));
        evaluation.recent={final,orders:sum(recentDays,'orderCount'),spend,gap};
        if(gap>=base.lossLimit)
            return hold('Jeda dan evaluasi','Kekurangan tiga hari mencapai batas rugi. Hentikan tambahan biaya dan cek pesanan yang masih diproses atau belum tercatat.');
    }
    if(!ready7){
        phase='Mengumpulkan data';phaseReason='';
        return hold('Pantau dulu',launch&&launchSpend>=launchBudget?
          'Batas biaya tes tercapai. Periksa pengeluaran sebelum melanjutkan.':
          'Tunggu tujuh hari penuh dengan setelan yang sama. Periksa tanggal yang ditandai di bawah.');
    }
    if(a.actualComplete&&a.profit<0&&a.profit<=-base.lossLimit)
        return hold('Jeda dan evaluasi','Rugi tujuh hari penuh mencapai batas rugi. Periksa biaya dan pesanan sebelum melanjutkan.');
    if(a.omzet-a.hpp-a.spend < -base.lossLimit)
        return hold('Periksa risiko rugi','Potensi rugi tujuh hari melewati batas. Tahan pengeluaran dan periksa pesanan terkirim.');
    if(launch&&launchSpend>=launchBudget)return hold('Periksa batas tes','Biaya tes produk sudah mencapai batas. Periksa hasil sebelum menambah pengeluaran.');
    if(!a.scored||(ready14&&!b.scored))
        return hold('Pantau biaya per pesanan','Gunakan ROAS impas, omzet terkirim dan HPP lengkap untuk menilai ruang biaya iklan.');
    if(a.signal<=-base.lossLimit)
        return hold('Jeda dan evaluasi','Selisih biaya tujuh hari mencapai batas rugi berdasarkan pesanan terkirim. Tahan pengeluaran.');
    if(platform==='shopee'&&boost==='on'&&hasTarget&&bep&&a.spend>0&&a.unit<base.target&&
       a.ratio<=bep&&a.orders>=5&&!u.over&&!alert)
        return hold('Uji matikan akselerasi','ROAS tujuh hari belum melewati impas dan sisa per pcs di bawah sasaran. Uji tujuh hari dengan anggaran dan target tetap.');
    if(a.spend>0&&a.orders===0)
        return hold('Jeda dan cek pesanan','Iklan terpakai tujuh hari tanpa pesanan terkirim. Pastikan pengiriman sudah tercatat sebelum meneruskan biaya.');
    if(!ready14)return hold('Evaluasi awal · 7 hari',
        (a.scored&&a.unit!==null?(a.unit>=base.target?'Sisa per pcs mencapai target. ':'Sisa per pcs di bawah target. '):'Pantau pesanan terkirim. ')+
        'Pertahankan setelan sampai ada dua pekan lengkap untuk dibandingkan.');
    if(u.over||prior.over)return hold('Periksa batas harian','Ada pemakaian di atas batas selama 14 hari. Periksa laporan sebelum mengubah setelan.');
    if(!a.spend||!b.spend)return hold('Periksa pemakaian','Perlu pemakaian iklan di kedua pekan untuk membandingkan hasil.');
    if(platform==='shopee'){
        if(boost==='unknown'||priorBoost==='unknown')
            return hold('Cek Akselerasi Performa','Lengkapi status dari riwayat Shopee jika diketahui. Jangan menebak status lama.');
        if(boost!==priorBoost){
            if(!['on','off'].includes(boost)||!['on','off'].includes(priorBoost)||!hasTarget||
               !same({...previousSet,rapidBoost:boost},base))
                return hold('Pisahkan perubahan','Mode, target atau anggaran ikut berbeda. Bandingkan dua pekan dengan hanya satu perubahan.');
            if(a.orders<5||b.orders<5||a.qty<5||b.qty<5||a.positiveDays<3||b.positiveDays<3)
                return hold('Sampel belum cukup','Perlu minimal 5 pesanan dan 3 hari penjualan di masing-masing pekan.');
            const on=boost==='on'?a:b,off=boost==='off'?a:b;
            if(on.signal>off.signal&&on.unit>=base.target&&on.cpa<=off.cpa*1.1&&on.qty>=off.qty&&on.orders>=off.orders&&on.cpo<=off.cpo*1.1)
                return hold(boost==='on'?'Pertahankan akselerasi aktif':'Uji aktifkan kembali akselerasi',
                    'Pekan aktif menghasilkan sisa setelah iklan lebih tinggi dan mencapai target per pcs. Jaga anggaran dan ROAS tetap sama selama tujuh hari.');
            if(off.signal>on.signal&&off.unit>=base.target&&off.cpa<=on.cpa)
                return hold(boost==='off'?'Pertahankan akselerasi nonaktif':'Uji matikan akselerasi',
                    'Pekan nonaktif menyisakan lebih banyak dana dengan biaya per pcs tidak lebih tinggi. Pantau tujuh hari tanpa mengubah target atau anggaran.');
            return hold('Belum ada pilihan yang jelas','Selisih laba dan biaya per pcs belum mendukung satu status. Cek pengaruh promo, stok dan penjualan organik.');
        }
        if(boost!=='na'&&!hasTarget)return hold('Lengkapi target ROAS','Isi target GMV Max ROAS yang benar pada pengaturan iklan.');
    }
    if(a.orders<5||b.orders<5||a.qty<5||b.qty<5||a.positiveDays<3||b.positiveDays<3)
        return hold('Sampel belum cukup','Perlu minimal 5 pesanan dan 3 hari penjualan per pekan. Periksa biaya dan pesanan sebelum menambah anggaran.');
    if(!same(previousSet,base)&&!capOnlyChange&&!targetOnlyChange)
        return hold('Pisahkan perubahan','Bandingkan dua pekan dengan hanya satu perubahan setelan agar hasilnya bisa dinilai.');
    if(lowBoth&&a.signal<=0)return hold('Tahan biaya iklan','Iklan kurang terserap dan laba tidak positif. Batasi pengeluaran. Bandingkan biaya per pesanan dan jumlah pesanan sebelum menambah trafik.');
    if(platform==='shopee'&&hasTarget&&same(previousSet,base)&&!launch){
        if(boost==='on'&&a.unit<base.target&&b.unit<base.target&&a.cpa>=b.cpa)
            return hold('Uji matikan akselerasi','Sisa per pcs di bawah target dua pekan dan biaya per pcs tidak turun. Uji tujuh hari dengan target dan anggaran tetap.');
        if(boost==='off'&&priorOn?.scored&&priorOn.orders>=5&&priorOn.positiveDays>=3&&priorOn.spend>0){
            if(priorOn.unit<base.target||priorOn.ratio<=bep||[a,b].every(z=>z.signal>=priorOn.signal&&z.cpo<=priorOn.cpo))
                return hold('Pertahankan akselerasi nonaktif','Pekan aktif sebelumnya kurang efisien atau belum memenuhi sasaran sisa per pcs.');
            if([a,b].every(z=>priorOn.orders>=z.orders*1.1&&priorOn.signal>z.signal&&priorOn.cpo<=z.cpo*1.1&&z.ratio>bep))
                return hold('Uji aktifkan kembali akselerasi','Pekan aktif mencatat minimal 10% lebih banyak pesanan dan sisa lebih tinggi dibanding masing-masing dari dua pekan nonaktif. Pertahankan target dan anggaran.');
        }
        if(boost==='off'&&!variable&&a.serapan!==null&&b.serapan!==null&&a.serapan<0.5&&b.serapan<0.65&&a.qty<=b.qty&&a.orders<=b.orders&&a.cpo<=b.cpo*1.1&&a.unit>=base.target&&b.unit>=base.target&&
           [a,b].every(z=>z.signal-z.spend*(1/0.7-1)>=base.target*z.qty))
            return hold('Uji aktifkan akselerasi','Serapan rendah dua pekan. Simulasi kenaikan biaya pada omzet tetap masih memenuhi target per pcs. Cek stok dan uji tujuh hari tanpa mengubah setelan lain.');
    }
    if(launch){
        if(launchSpend>=launchBudget){action='Tahan pengeluaran dan evaluasi';reason='Batas total biaya tes awal tercapai. Jangan menambah dana hanya karena masa belajar belum selesai; periksa penjualan, konten dan biaya per pesanan.';}
        else{action='Lanjutkan pengujian';reason='Produk baru perlu waktu membangun penjualan. Pertahankan pengaturan dalam batas tes; satu-dua hari lambat bukan alasan langsung mengubah target.';}
        return finish();
    }
    if(!a.complete||!consistent||a.omzet===null){reason='Kumpulkan tujuh hari penuh dengan pengaturan yang sama dan lengkapi catatan serta impor pesanan. Sisa setelah iklan tetap dihitung terpisah jika lengkap.';return finish();}
    if(a.qty===0&&launchSpend>=launchBudget){action='Jeda dan periksa pesanan';reason='Biaya tes tercapai tanpa penjualan tercatat. Pastikan impor pesanan lengkap.';return finish();}
    if(!compare){reason='Butuh dua periode lengkap untuk menilai perubahan. Jangan mengubah target hanya karena fluktuasi jangka pendek.';return finish();}
    const growing=a.qty>b.qty*1.05;
    const cpaWorse=a.cpa!==null&&b.cpa!==null&&a.cpa>b.cpa*1.2;
    const deteriorated=(cpaWorse&&a.qty<=b.qty*1.1&&a.spend>b.spend)||(a.qty<b.qty*.8&&a.spend>=b.spend*.9);
    const improving=a.signal>b.signal&&a.unit>=base.target;
    const maxCap=base.manualCap??Infinity;
    if(targetOnlyChange&&deteriorated&&!improving&&hasTarget&&previousSet.roas>=base.roas){roas=previousSet.roas;action='Uji kembali '+targetName+' sebelumnya';reason='Setelah target dilonggarkan, biaya/pcs memburuk tanpa pertumbuhan sebanding. Kembali ke target sebelumnya; anggaran tetap.';return finish();}
    if(targetOnlyChange&&deteriorated&&!improving&&hasTarget&&previousSet.roas<base.roas&&roomPerDay>=base.cap){roas=previousSet.roas;action='Uji kembali '+targetName+' sebelumnya';reason='Setelah target diperketat, penjualan menurun tanpa perbaikan biaya; sisa setelah iklan sebanding masih memberi ruang untuk target sebelumnya. Anggaran tetap.';return finish();}
    if(capOnlyChange&&deteriorated&&previousSet.cap<base.cap&&!improving){cap=previousSet.cap;budget=Math.min(base.base,cap);action='Uji kembali anggaran sebelumnya';reason='Kenaikan anggaran tidak diikuti pertumbuhan penjualan sebanding. Pertahankan target; uji batas sebelumnya.';return finish();}
    if((deteriorated&&!improving)||(belowGoal&&a.signal<0&&!growing)){
        if(changeTarget(1,'Biaya iklan per pcs memburuk tanpa pertumbuhan cukup atau sisa setelah iklan merugi. Uji target lebih selektif; anggaran tetap. Evaluasi tujuh hari.'))return finish();
        if(reduceBudget()){action='Uji turunkan anggaran';reason='Biaya dan penjualan tidak seimbang. Pada Max Delivery atau tanpa target, kurangi anggaran bertahap.';return finish();}
    }
    const constrained=nearLimit;
    const efficient=a.orders>=b.orders&&a.cpo<=b.cpo*1.1&&a.cpa!==null&&b.cpa!==null&&a.cpa<=b.cpa*1.1;
    const floor=Math.max(1,base.target);
    const growthRoom=a.unit>=floor&&b.unit>=floor&&a.signal>=b.signal&&roomPerDay>base.cap&&base.cap<maxCap&&!belowGoal;
    if(constrained&&a.qty>=b.qty&&efficient&&growthRoom){
        if(!same(previousSet,base))return hold('Pertahankan setelan','Tunggu dua pekan dengan anggaran, target dan mode yang sama sebelum menambah anggaran.');

        const growthPct=100*(a.qty-b.qty)/b.qty;
        const limit=estimated?20:50;
        const options=[];
        const blocks=[];
        for(const percent of (estimated?[20,10]:[50,40,30,20,10])){
            const proposed=Math.floor(base.cap*(100+percent)/100);
            const stockNeeded=Math.ceil(a.qty*(100+percent)/100);
            const dailyCost=fullCost(proposed);
            const simulated=a.signal+a.spend-7*dailyCost;
            const projectedSpend=Math.min(7*dailyCost,Math.round(a.spend*(100+percent)/100));
            const required=percent===50?Math.max(20000,floor):floor;
            const block=
                estimated&&percent===20&&(!outlook?.month.actual||outlook.month.actual<=bep||outlook.month.state==='between'||a.orders<b.orders*1.1||a.cpo>b.cpo||a.cpa>b.cpa||outlook.trend<0||outlook.longTrend<0)?'Uji 20% perlu 30 hari kuat, pesanan naik 10% dan biaya per pesanan serta per pcs tidak naik':
                estimated&&Math.floor((a.signal+a.spend)*.9)-7*dailyCost<floor*a.qty?'Cadangan 10% belum cukup saat anggaran habis':
                proposed>maxCap?'Melebihi batas anggaran harian':
                proposed<=base.cap?'Nominal terlalu kecil':
                growthPct<(percent-10)/2?'Pertumbuhan pcs belum mencapai '+((percent-10)/2)+'%':
                percent>=30&&(a.serapan<.9||b.serapan<.9)?'Serapan perlu 90% di kedua pekan':
                percent>=30&&a.cpa>b.cpa?'Biaya per pcs naik':
                percent===50&&Math.min(a.unit,b.unit)<required?'Laba kedua pekan perlu minimal Rp20.000/pcs dan memenuhi target':
                proposed>roomPerDay||simulated<floor*a.qty?'Laba simulasi di bawah target':bepPolicy.growthBlock(outlook,percent,a.omzet,dailyCost);
            if(block)blocks.push({percent,block});
            else options.push({fullRoas:a.omzet/(7*dailyCost),percent,cap:proposed,stockNeeded,simulated,per:simulated/a.qty,projectedSpend,projectedProfit:a.signal+a.spend-projectedSpend});
        }
        const result=finish();
        result.growth={options,blocks,growthPct,limit,floor};
        if(!options.length)return {...result,action:'Pertahankan anggaran',reason:blocks[blocks.length-1].block+'.'};
        return selectGrowth(result,meta.stock);
    }
    if(constrained&&a.qty>=b.qty&&efficient&&base.cap<maxCap&&!growthRoom)
        return hold('Pertahankan anggaran','Kenaikan perlu sisa per pcs sesuai target di kedua pekan, total sisa tidak turun, serta ruang biaya untuk tambahan anggaran.');
    if(constrained&&base.cap>=maxCap)return hold('Batas anggaran tercapai','Batas maksimal harian yang kamu tetapkan tetap berlaku.');
    const slow=a.qty<=b.qty*1.05;
    const underDelivery=a.serapan!==null&&a.serapan<.5&&b.serapan!==null&&b.serapan<.65;
    if(!constrained&&variable)
        return hold('Pertahankan batas harian','Selisih serapan tertinggi dan terendah mencapai '+u.spread+' poin persentase. Cek hari promo, stok dan saldo. Jangan menaikkan batas berdasarkan satu hari ramai.');
    if(underDelivery&&slow&&same(previousSet,base)&&b.unit>=base.target&&hasTarget&&a.positiveDays>=3&&roomPerDay>=base.cap&&!belowGoal){
        if(changeTarget(-1,'Anggaran kurang terserap dalam dua periode dan penjualan melambat. Uji target lebih longgar; bahkan jika anggaran terpakai penuh, riwayat sisa setelah iklan masih memberi ruang. Anggaran tetap.'))return finish();
    }
    if(belowGoal){reason='Sisa setelah iklan belum mencapai target sisa. Jika penjualan bertumbuh, jangan buru-buru memperketat target; pantau biaya dan konversi.';return finish();}
    if(underDelivery&&slow){reason=targetMode?'Penayangan rendah bisa terkait target ketat, stok, permintaan atau materi iklan. Ruang sisa setelah iklan belum cukup untuk melonggarkan target; periksa rekomendasi marketplace.':'Max Delivery tidak memiliki Target ROI yang bisa diturunkan. Periksa materi, stok, permintaan dan alokasi anggaran.';return finish();}
    if(!constrained){
        if(lowBoth&&slow&&hasTarget)return hold('Periksa target dan trafik','Target mungkin terlalu ketat. Periksa tayangan, klik, stok dan materi iklan. Uji hanya satu perubahan setelah penyebabnya lebih jelas.');
        return hold('Pertahankan batas harian',growing?'Penjualan naik tanpa perlu menambah batas. Pantau sisa per pcs.':'Anggaran belum menjadi kendala yang jelas. Pantau laba dan biaya per pcs tanpa mengejar serapan penuh.');
    }
    reason=growing||improving?'Penjualan atau laba berkembang. Pertahankan momentum, jangan mengubah pengaturan hanya untuk mengejar angka target.':'Belum ada bukti kuat untuk mengubah pengaturan. Prioritaskan tren jangka panjang dan evaluasi berkala.';
    return finish();
}
function adsContext(data,channelId,platform){
 const channels=(data.marketplaces||[]).filter(c=>(platform==='tiktok'?/tiktok|tokopedia/i:/shopee/i).test(c.name||'')).map(c=>({id:String(c.id),name:c.name}));
 const channel=channels.find(c=>c.id===text(channelId));
 const models=[...new Set((data.modelProduk||[]).map(m=>text(m.namaModel)).filter(Boolean))].sort((a,b)=>a.localeCompare(b,'id'));
 return {channel,channels,models,modelById:new Map((data.modelProduk||[]).map(m=>[String(m.id),text(m.namaModel)]))};
}
function modelOf(item,ctx){return ctx.modelById.get(String(item.model_id||item.modelProdukId||item.modelId||''))||ctx.models.find(m=>norm(m)===norm(item.namaModel||item.nama||item.modelName))||'';}
// Match historical returns to original SKU lines without mutating the order.
function shipmentRecorded(t){
    if(t.stockDeductionApplied===false)return false;
    if(dayKey(t.tanggalTerkirim)||dayKey(t.shipmentConfirmedAt))return true;
    if(['belumdikirim','dikemas','menunggupengiriman','dibuat','pending','diproses'].includes(statusKey(t.status)))return false;
    return t.stockDeductionApplied===true||confirmed(t)||['terkirim','dikirim','selesai','sudahcair','shipped'].includes(statusKey(t.status))||
        !!dayKey(t.tanggal);
}
function remainingSale(t){
    const original=t.items||[];
    if(!Array.isArray(t.returnedBySku)||!t.returnedBySku.length||t.returnCompleted===true||
       [t.status,t.statusPencairan,t.statusDataMarketplace,t.orderOutcome].some(v=>['dibatalkan','batal','cancelled','canceled','hilang','baranghilang','lost'].includes(statusKey(v))))return {items:original};
    const left=new Map();
    for(const r of t.returnedBySku){
        const qty=Number(r.qty),sku=text(r.sku);
        if(!sku||!Number.isSafeInteger(qty)||qty<0)return {invalid:true,items:original};
        left.set(sku,(left.get(sku)||0)+qty);
    }
    const items=[];
    let removed=0;
    for(const item of original){
        const sku=text(item.sku),q=Number(item.qty),pending=left.get(sku)||0;
        if(!pending){items.push(item);continue;}
        if(!Number.isSafeInteger(q)||q<1)return {invalid:true,items:original};
        const n=Math.min(q,pending),qty=q-n;
        left.set(sku,pending-n);removed+=n;
        if(qty)items.push({...item,qty,omzetProduk:Number.isSafeInteger(item.omzetProduk)?Math.round(item.omzetProduk*qty/q):null});
    }
    if([...left.values()].some(Boolean))return {invalid:true,items:original};
    return {items,partial:removed>0&&items.length>0,empty:removed>0&&!items.length};
}
function calculateAds({ctx,model,date,today,platform,transactions,logRows,reportRows,expenses,exportMarkers=false}){
 if(!ctx.channel||!ctx.models.includes(model))fail('Pilih toko dan model yang tersedia di Pengaturan.');
 reportRows=reportRows.filter(r=>String(r.channelId)===ctx.channel.id);
    const allReports=new Map();
    reportRows.forEach(r=>{const k=String(r.orderId).toUpperCase();if(!allReports.has(k))allReports.set(k,[]);allReports.get(k).push(r);});
    const grouped=new Map();
    transactions.forEach(t=>{if(inactive(t)||t.stockDeductionApplied===false||String(t.channelId||'')!==ctx.channel.id||!text(t.marketplaceOrderId))return;
        const key=text(t.marketplaceOrderId).toUpperCase();if(!grouped.has(key))grouped.set(key,[]);grouped.get(key).push(t);
    });
    const shippedDates=new Map();const daily=new Map();let cumulative=0,unmatched=0,mixed=0,autoCount=0,payoutMismatch=0;let marginNet=0,marginHpp=0,marginQty=0;
    const getDay=d=>{if(!daily.has(d))daily.set(d,{date:d,qty:0,orderCount:0,hpp:0,settledQty:0,pendingQty:0,actualNet:0,actualCount:0,activeCount:0,omzet:0,missingPriceQty:0,proxyQty:0,unresolved:false,duplicate:false});return daily.get(d);};
    for(const [key,txs] of grouped){
        const t=txs[0],sale=remainingSale(t),items=sale.items,rs=allReports.get(key)||[];
        const selected=items.filter(i=>modelOf(i,ctx)===model);
        const selectedAny=txs.some(tx=>(tx.items||[]).some(i=>modelOf(i,ctx)===model));
        if(!selectedAny)continue;
        const dateFromReport=rs.length&&rs.every(r=>r.date===rs[0].date)?rs[0].date:'';
        const actualDate=dayKey(t.tanggalPesanan)||dateFromReport;
        const shipped=dayKey(t.tanggalTerkirim)||dayKey(t.tanggal);const d=actualDate||shipped;if(!d||d>date)continue;
        const day=getDay(d);
        if(txs.length!==1){day.duplicate=true;day.unresolved=true;continue;}
        if(sale.invalid){day.unresolved=true;continue;}
        if(!shipmentRecorded(t))continue;
        if(sale.empty||(sale.partial&&!selected.length))continue;
        const excluded=!sale.partial&&returned(t);
        const qty=selected.reduce((n,i)=>n+(Number(i.qty)||0),0),hpp=selected.reduce((n,i)=>n+(Number(i.hpp)||0)*(Number(i.qty)||0),0);
        if(!Number.isSafeInteger(qty)||qty<=0){day.unresolved=true;continue;}
        // Count distinct, confirmed non-returned orders per model, even if HPP is incomplete.
        if(!excluded){
            day.orderCount++;
            if(shipped===date)shippedDates.set(d,(shippedDates.get(d)||0)+qty);
        }
        const missingCost=selected.some(i=>!Number.isFinite(Number(i.hpp))||Number(i.hpp)<=0);
        const isMixed=(t.items||[]).some(i=>modelOf(i,ctx)!==model);
        if(excluded){day.settlementIssue=true;if(!isMixed&&rs.length){day.actualNet+=rs.reduce((n,r)=>n+r.net-r.topup,0);}continue;}
        demandPolicy.collect(day,t,qty,selected);
        cumulative+=qty;day.qty+=qty;if(missingCost){day.missingCost=true;day.unresolved=true;}else day.hpp+=hpp;day.activeCount++;
        for(const i of selected){if(Number.isSafeInteger(i.omzetProduk)&&i.omzetProduk>=0)day.omzet+=i.omzetProduk;else day.missingPriceQty+=Number(i.qty)||0;}
        if(!actualDate)day.shipDateQty=(day.shipDateQty||0)+qty;
        const rawPayout=t.totalDanaDilepasRincian??t.penghasilanBersihMarketplace;
        const payout=typeof rawPayout==='number'||(typeof rawPayout==='string'&&rawPayout.trim())?Number(rawPayout):NaN;
        if(!confirmed(t)){day.pendingQty+=qty;continue;}
        if(!Number.isSafeInteger(payout)||payout<0){day.missingPayout=true;continue;}
        day.settledQty+=qty;
        if(missingCost)continue;
        // An existing settlement can predate the refund. Do not claim final profit.
        if(sale.partial&&(t.returnAfterSettlement!==false||!confirmed(t)||rs.length))continue;
        let net=null;
        autoCount++;
        // Retain legacy detailed reports, but use only one income source.
        const reportNet=rs.length?rs.reduce((n,r)=>n+r.net,0):null;
        if(rs.length&&reportNet!==payout){
            payoutMismatch++;day.settlementIssue=true;continue;
        }
        if(!isMixed)net=payout;
        else if(rs.length){
            let valid=true,total=0;
            for(const r of rs){
                const parts=r.parts||[];
                if(!parts.length||parts.reduce((n,p)=>n+p.net,0)!==r.net||parts.reduce((n,p)=>n+p.topup,0)!==r.topup){valid=false;break;}
                for(const p of parts){
                    const matches=items.filter(i=>(p.skuId&&i.platformSkuId===p.skuId)||(p.productId&&i.platformProductId===p.productId));
                    const names=[...new Set(matches.map(i=>modelOf(i,ctx)))];
                    if(names.length!==1||!names[0]){valid=false;break;}
                    if(names[0]===model)total+=p.net;
                }
                if(!valid)break;
            }
            if(valid)net=total;else {mixed++;day.settlementIssue=true;}
        } else {
            mixed++;day.settlementIssue=true;
        }
        if(net!==null){day.actualCount++;day.actualNet+=net;if(d>=shift(date,-89)){marginQty+=qty;marginHpp+=hpp;marginNet+=net;}}
    }
    for(const k of allReports.keys())if(!grouped.has(k))unmatched++;
    const saved=logRows.filter(r=>String(r.channelId)===ctx.channel.id&&r.model===model&&r.date<=date).sort((a,b)=>a.date.localeCompare(b.date));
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
        const costs=adCosts.breakdown(source?.spend??0);
        const estimatedProfit=source&&!day.duplicate&&!day.missingCost&&!day.missingPriceQty&&(!day.unresolved||day.activeCount>0)&&Number.isFinite(day.omzet)&&Number.isFinite(source.spend)?day.omzet-day.hpp-costs.totalCost:null;
        rows.push({...day,...costs,exhaustedAt:source?.exhaustedAt||null,specialOrders:source?.specialOrders||[],estimatedProfit,cpo:source&&day.orderCount?costs.totalCost/day.orderCount:null,logged:!!source,settings:active,cap:active.cap,spend:source?.spend??0,condition:source?.condition||'',omzet:day.missingPriceQty?null:day.omzet,views:source?.views??null,clicks:source?.clicks??null,cart:source?.cart??null,beforeAds,profit:source&&Number.isFinite(beforeAds)?beforeAds-costs.totalCost:null,valid,final});
    }
    // Use the same filtered, shipped baskets as the evaluation, before removing identifiers.
    let markers;
    if(exportMarkers){
        const manual=new Map();
        for(const log of saved)for(const id of log.specialOrders||[]){
            const order=text(id).toUpperCase();
            if(order)manual.set(order,{order,date:log.date,matchedDate:null});
        }
        for(const day of daily.values())for(const basket of day.baskets||[]){
            const marker=manual.get(basket.id);
            if(marker)marker.matchedDate=day.date;
        }
        markers=Array.from(manual.values());
    }
    demandPolicy.annotate(rows,saved);
    const evaluationRows=adCosts.evaluationRows(rows);
    const history=rows.slice(-30);
    const posted=new Map();
    for(const r of expenses||[]){
        if(r.source!=='ads_daily_expense'||inactive(r)||String(r.channelId)!==ctx.channel.id||r.model!==model||r.platform!==platform)continue;
        posted.set(dayKey(r.adsDate||r.tanggal),Number(r.jumlah??r.amount));
    }
    for(const row of history)if(row.logged&&posted.has(row.date)){row.expensePosted=true;row.expenseAmount=posted.get(row.date);}
    return {...(exportMarkers?{markers}:{}),shippedDates:Array.from(shippedDates,([date,qty])=>({date,qty})),current,rows:history,trends:summarizeTrends(evaluationRows,date,today),analysis:analyze(evaluationRows,current,date,platform,today,{firstLog:saved[0]?.date,cumulative,totalSpend:saved.reduce((n,r)=>n+(Number(r.spend)||0),0)}),cumulative,marginSuggestion:marginQty?Math.floor((marginNet-marginHpp)/marginQty):null,marginQty,unmatched,mixed,autoCount,payoutMismatch,reportCount:reportRows.length,otherOrders:grouped.size,conditions};
}
module.exports={shipmentRecorded,remainingSale,selectGrowth,adsContext,calculateAds,dayKey,analyze,settings,summarizeTrends};
