'use strict';
const R=require('./reporting-core.cjs');
const day=R.reportDate;
const norm=x=>String(x??'').trim().toLowerCase();
const key=(platform,channel,model,date)=>JSON.stringify([norm(platform),String(channel),norm(model),date]);
const money=x=>Number.isSafeInteger(x)&&x>=0;
const total=(rows,f)=>rows.reduce((s,x)=>s+f(x),0);
const active=r=>R.reportIsActive(r)&&r.allocationV2;
function baseline(records,start){
 return records.filter(active).reduce((a,r)=>r.allocationV2.origin<a?r.allocationV2.origin:a,start);
}

// Cumulative rounding keeps the last rupiah on the same top-up across reports.
function fraction(value,used,size){
 if(!size||!used||!value)return 0;
 return Number(BigInt(value)*BigInt(used)/BigInt(size));
}
function feeAllocation(manual,rows,start,previous,existing,fail){
 const fees={opening:0,added:0,unused:0,pending:0,paid:0,loss:0,empty:0,previousCharged:0,unmatchedSpend:0,charged:0};
 const legacyThrough=[...previous.map(x=>({end:x.periodEnd,s:x.allocationV2})),...(existing?[{end:'9999-12-31',s:existing}]:[])].filter(x=>!x.s.fees).map(x=>x.end).sort().pop()||'';
 const pools=new Map();
 const pool=(platform,channel)=>JSON.stringify([norm(platform),String(channel||'')]);
 let all=0;
 for(const e of manual){
  if(!e.principal)continue;
  const fee=e.date<=legacyThrough?0:e.value-e.principal;
  if(!money(fee)||!money(e.principal)){fail('Periksa biaya top-up '+e.date);continue;}
  if(!e.platform&&fee){fail('Tentukan Shopee atau TikTok di kategori top-up '+e.date+' agar biaya dapat dialokasikan.');continue;}
  const k=pool(e.platform,e.channelId);
  if(!pools.has(k))pools.set(k,[]);
  pools.get(k).push({date:e.date,id:String(e.id),size:e.principal,used:0,fee});
  all+=fee;
  if(e.date>=start)fees.added+=fee;
 }
 for(const list of pools.values())list.sort((a,b)=>a.date.localeCompare(b.date)||a.id.localeCompare(b.id));
 const ordered=[...rows].sort((a,b)=>a.date.localeCompare(b.date)||key(a.platform,a.channelId,a.model,a.date).localeCompare(key(b.platform,b.channelId,b.model,b.date)));
 const consume=(list,date,amount)=>{
  let spent=0,cost=0;
  for(const lot of list||[]){
   if(lot.date>date||spent===amount)break;
   const take=Math.min(amount-spent,lot.size-lot.used);
   cost+=fraction(lot.fee,lot.used+take,lot.size)-fraction(lot.fee,lot.used,lot.size);
   lot.used+=take;spent+=take;
  }
  return {spent,cost};
 };
 // Apply store credit first, then share unassigned platform credit pro rata per day.
 for(const scoped of [true,false]){
  const days=new Map();
  for(const g of ordered){
   if(scoped){g.fee=0;g.covered=0;}
   const k=pool(g.platform,scoped?g.channelId:'');
   const id=g.date+k;
   if(!days.has(id))days.set(id,{k,date:g.date,groups:[]});
   days.get(id).groups.push(g);
  }
  for(const {k,date,groups} of days.values()){
   const needed=total(groups,g=>g.spend-g.covered);
   if(!needed)continue;
   const {spent,cost}=consume(pools.get(k),date,needed);
   let offset=0;
   for(const g of groups){
    const next=offset+g.spend-g.covered;
    g.fee+=fraction(cost,next,needed)-fraction(cost,offset,needed);
    g.covered+=fraction(spent,next,needed)-fraction(spent,offset,needed);
    offset=next;
   }
  }
 }
 for(const g of ordered){
  if(g.date>=start)fees.unmatchedSpend+=g.spend-g.covered;
  if(!g.qty)fees[g.date>=start?'empty':'previousCharged']+=g.fee;
  let offset=0;
  for(const line of g.lines){
   const next=offset+line.cost;
   line.fee=fraction(g.fee,next,g.spend)-fraction(g.fee,offset,g.spend);
   fees[line.bucket]+=line.fee;offset=next;
  }
 }
 for(const list of pools.values())for(const lot of list)fees.unused+=lot.fee-fraction(lot.fee,lot.used,lot.size);
 fees.charged=fees.paid+fees.loss+fees.empty;
 fees.opening=all-fees.added-fees.previousCharged;
 if(all!==fees.previousCharged+fees.charged+fees.pending+fees.unused)fail('Alokasi pajak dan admin belum seimbang.');
 return fees;
}
function allocate(data,options,book){
 const {start,end,transactions,settings,ads,finance,records}=data;
 const locked=records.filter(active);
 const weeklyStart=data.week?locked.filter(r=>r.allocationV2.weeklyKeys).reduce((a,r)=>r.periodStart<a?r.periodStart:a,start):null;
 const origin=baseline(records,start);
 const previous=locked.filter(r=>r.periodEnd<start);
 const same=locked.find(r=>r.periodStart===start&&r.periodEnd===end);
 const bases=new Map(previous.map(r=>[r.periodStart,r.profitBasis]));
 const prior=total([...bases.values()],Number);
 const issues=new Set(),groups=new Map(),seen=new Set(),named=new Map();
 const range=d=>d>=origin&&d<=end;
 const type=k=>(settings.categories||[]).find(c=>c.name===k)?.type;
 const fail=x=>issues.add(x);
 if(locked.some(r=>r.periodStart>end&&!same))fail('Sudah ada periode berikutnya yang dikunci.');
 if(locked.some(r=>r.allocationV2.origin!==origin))fail('Tanggal awal pembagian tidak konsisten.');
 if(previous.length){
  const last=previous.map(r=>r.periodEnd).sort().at(-1);
  const next=new Date(Date.parse(last)+86400000).toISOString().slice(0,10);
  if(start!==next)fail('Mulai dari '+next+' untuk memasukkan seluruh koreksi dan kerugian.');
 }
 for(const m of settings.modelProduk||[])named.set(String(m.id),m.namaModel);
 for(const a of ads){
  const d=day(a.date);
  if(!range(d))continue;
  const k=key(a.platform,a.channelId,a.model,d);
  if(groups.has(k)||!money(a.spend)||!a.channelId||!norm(a.model)){fail('Periksa data iklan ganda atau tidak lengkap pada '+d);continue;}
  groups.set(k,{date:d,model:a.model,platform:a.platform,channelId:a.channelId,spend:a.spend,fromDaily:!!a.fromDaily,lines:[],posted:0});
 }
 const manual=[];
 for(const e of finance){
  if(!R.reportIsActive(e)||!range(day(e.tanggal))||!['pengeluaran','biaya'].includes(e.jenis)||e.excludeFromProfitCalculation||e.isCapitalPartnershipTransfer||e.isProfitDistribution)continue;
  const value=R.reportAmount(e.jumlah??e.amount??e.nominal);
  if(e.source==='ads_daily_expense'){
   const g=groups.get(key(e.platform,e.channelId,e.model,day(e.adsDate)));
   if(!g||g.linked||!money(value)||day(e.tanggal)!==g.date||!R.reportIsAdsExpense(e)||R.reportExpenseType(e,type)==='produksi')fail('Pembukuan iklan tidak cocok pada '+day(e.tanggal));
   else {g.posted=value;g.linked=true;}
  }else if(R.reportIsAdsExpense(e)&&R.reportExpenseType(e,type)!=='produksi'){
   if(!money(value))fail('Nominal iklan manual tidak valid.');
   const adminText=String(e.catatan||'').match(/Biaya Admin:\s*Rp\s*([\d.]+)/i);
   const admin=e.adAdmin??(adminText?Number(adminText[1].replace(/\./g,'')):0);
   if(!money(admin)||admin>value)fail('Periksa admin '+day(e.tanggal));
   const store=(settings.marketplaces||[]).find(x=>e.channelId&&String(x.id)===String(e.channelId));
   const label=[e.platform,store?.platform,store?.name,e.kategori,e.tipe].filter(Boolean).join(' ');
   const shopee=/shopee/i.test(label),tiktok=/tik\s*tok|tokopedia/i.test(label);
   const platform=shopee===tiktok?'':shopee?'shopee':'tiktok';
   manual.push({platform,channelId:e.channelId||'',admin,saved:e.adPrincipal??null,tax:e.adTax??null,id:e.id,date:day(e.tanggal),label:String(e.catatan||e.kategori),value});
  }
 }
 const inputs=Array.isArray(options.splits)?options.splits:[];
 const provided=new Map(inputs.map(x=>[x?.id,x?.principal]));
 if(provided.size!==inputs.length)fail('Rincian saldo ganda.');
 if(records.some(r=>R.reportIsActive(r)&&!r.allocationV2&&r.periodStart===start&&r.periodEnd===end&&['profit_share','owner_profit_share'].includes(r.recordType)))fail('Periode ini sudah dibayar dengan aturan lama.');
 const historical=new Map(previous.flatMap(r=>r.allocationV2.splits||[]).map(x=>[x.id,x.principal]));
 const oldIds=new Set(previous.flatMap(r=>r.allocationV2.topups||[]));
 const existing=same?.allocationV2;
 const splits=[];
 for(const e of manual){
  const old=e.date<start;
  let v=old?(historical.get(e.id)??(oldIds.has(e.id)?e.value:e.saved??0)):e.saved??provided.get(e.id);
  if(existing&&!old){
   const stored=existing.splits?.find(x=>x.id===e.id)?.principal??(existing.topups.includes(e.id)?e.value:0);
   if(v!=null&&v!==stored)fail('Rincian berbeda dari periode terkunci.');
   v=stored;
  }
  if(!money(v)||v>e.value-e.admin||(e.saved!=null&&(!money(e.tax)||e.tax+e.admin+e.saved!==e.value||e.saved!==v))){
   fail('Periksa saldo iklan '+e.date+' · Rp'+e.value);
   v=0;
  }
  e.principal=v;
  if(!old)splits.push({id:e.id,principal:v});
 }
 splits.sort((a,b)=>a.id.localeCompare(b.id));
 if(inputs.some(x=>!splits.some(s=>s.id===x?.id&&s.principal===x.principal)))fail('Periksa kembali rincian saldo.');
 const topups=splits.filter(x=>x.principal>0).map(x=>x.id).sort();
 const principal=total(manual,e=>e.principal);
 const rows=[...groups.values()];
 const spent=total(rows,g=>g.spend);
 const currentSpend=total(rows.filter(g=>g.date>=start),g=>g.spend);
 if(options.actual!==currentSpend||!money(options.actual))fail('Muat ulang dan cocokkan pemakaian di Pendataan Iklan.');
 for(const t of transactions){
  const state=R.reportOrderState(t);
  if(state==='inactive'||!t.marketplaceOrderId)continue;
  const d=day(t.tanggalPesanan)||day(t.tanggalTerkirim)||day(t.tanggal);
  if(!d){fail('Tanggal pesanan kosong '+t.marketplaceOrderId);continue;}
  if(d<origin&&state==='settled'&&range(day(t.tanggalPencairan))&&!locked.length)fail('Pesanan '+t.marketplaceOrderId+' berasal dari '+d+'. Majukan tanggal awal untuk menyertakan iklannya.');
  if(!range(d))continue;
  const id=JSON.stringify([t.channelId,norm(t.marketplaceOrderId)]);
  if(state!=='cancelled'){
   if(seen.has(id))fail('Periksa ID ganda '+t.marketplaceOrderId);
   seen.add(id);
  }
  const resolved=day(state==='settled'?t.tanggalPencairan:state==='returned'?t.tanggalRetur:state==='cancelled'?t.cancelledAt:state==='lost'?(t.tanggalHilang||t.lostAt||t.updatedAt):null);
  if(['returned','lost','settled','cancelled'].includes(state)&&(!resolved||resolved<d))fail('Periksa tanggal penyelesaian '+t.marketplaceOrderId);
  if(!t.items?.length||!t.channelId||!t.platform||state==='review')fail('Periksa rincian '+t.marketplaceOrderId);
  for(const item of t.items||[]){
   const qty=Number(item.qty??item.jumlah);
   const model=item.namaModel||item.nama||item.modelName;
   const current=named.get(String(item.model_id||item.modelId));
   const find=m=>groups.get(key(t.platform,t.channelId,m,d));
   const g=find(model)||find(current);
   if(!g&&data.week&&d>=weeklyStart)continue;
   if(!g){fail('Isi iklan harian termasuk Rp0 untuk '+(model||current||t.marketplaceOrderId)+' · '+d+' · '+(t.channel||t.platform));continue;}
   if(!money(qty)||qty===0){fail('Jumlah produk tidak valid '+t.marketplaceOrderId);continue;}
   g.lines.push({id:t.marketplaceOrderId,qty,resolved,state,sort:String(t.id)});
  }
 }
 if(previous.length){
  const checked=new Set();
  for(const p of previous){
   if(checked.has(p.periodStart))continue;
   checked.add(p.periodStart);
   const used=total(rows.filter(g=>g.date>=p.periodStart&&g.date<=p.periodEnd),g=>g.spend);
   if(used!==p.allocationV2.actual)fail('Total iklan periode terkunci berubah sejak '+p.periodStart+'. Rekonsiliasi dulu.');
  }
 }
 const stats={opening:0,paid:0,loss:0,empty:0,pending:0,spent:currentSpend,previousCharged:0};
 for(const g of rows){
  if(g.posted!==g.spend)fail('Bukukan biaya '+g.model+' tanggal '+g.date+' di Pendataan Iklan.');
  g.qty=total(g.lines,l=>l.qty);
  if(!g.qty)stats[g.date>=start?'empty':'previousCharged']+=g.spend;
  let rest=g.qty?g.spend%g.qty:0;
  for(const l of g.lines.sort((a,b)=>a.sort.localeCompare(b.sort))){
   const extra=Math.min(rest,l.qty);rest-=extra;
   l.cost=Math.floor(g.spend/g.qty)*l.qty+extra;
   if(weeklyStart&&g.date>=weeklyStart){
    l.bucket=g.date<start?'previousCharged':'paid';
    stats[l.bucket]+=l.cost;
    continue;
   }
   if(g.date<start&&(!l.resolved||l.resolved>=start))stats.opening+=l.cost;
   l.bucket=!l.resolved||l.resolved>end?'pending':l.resolved<start?'previousCharged':l.state==='settled'?'paid':'loss';
   stats[l.bucket]+=l.cost;
  }
 }
 const charge=stats.paid+stats.loss+stats.empty;
 stats.difference=stats.opening+currentSpend-charge-stats.pending;
 if(stats.difference!==0||spent!==stats.previousCharged+charge+stats.pending)fail('Alokasi iklan belum seimbang.');
 const cumulative=data.week?.cumulative||R.reportFinancePeriod(transactions,finance,origin,end,type);
 const base=cumulative.netProfit;
 if(!Number.isSafeInteger(base))fail('Pencairan kumulatif belum lengkap.');
 const currentPrincipal=total(splits,e=>e.principal);
 const fees=feeAllocation(manual,rows.filter(g=>!g.fromDaily),start,previous,existing,fail);
 const directFees=total(finance.filter(e=>e.adKind==='pemakaian'&&e.source==='ads_daily_expense'&&!e.excludeFromProfitCalculation&&day(e.tanggal)>=start&&day(e.tanggal)<=end),e=>e.adAdmin)+total(manual.filter(e=>e.date>=start&&!e.principal),e=>e.value);
 // Retain the amounts actually charged in locked periods, once per range.
 const previousCredit=total([...new Map(previous.map(r=>[r.periodStart,(r.allocationV2.credit?.total||0)+(r.allocationV2.credit?.adjustment||0)])).values()],Number);
 const credit=same?same.allocationV2.credit:data.credit;

 if(credit?.invalid)fail('PPN dan admin belum lengkap. Periksa rincian top-up di Keuangan.');
 const extra=credit?.total||0;
 const operatingCosts=extra+book.operatingCosts-currentSpend-currentPrincipal+charge-fees.added+fees.charged;
 const periodProfit=book.payoutAmount-book.soldHpp-operatingCosts;
 const openingLoss=locked[0]?.allocationV2.openingLoss??options.openingLoss;
 if(!money(openingLoss))fail('Isi kerugian sebelum periode pertama, termasuk Rp0 bila nihil.');
 const balance=base-previousCredit-extra-(credit?.adjustment||0)+principal+stats.pending+fees.pending+fees.unused-prior-(money(openingLoss)?openingLoss:0);
 const correction=balance-periodProfit;
 const reserve=options.reserve,cash=options.cash;
 if(!money(reserve)||!money(cash))fail('Isi kas bebas dan cadangan risiko dalam rupiah.');
 const basis=Math.max(0,balance-(money(reserve)?reserve:0));
 if(!money(basis))fail('Nilai laba tidak valid.');
 const snapshot={...(credit?{credit:{autoVat:!!credit.autoVat,missing:credit.missing||0,estimatedTax:credit.estimatedTax||0,adjustment:credit.adjustment||0,sources:credit.sources||[],tax:credit.tax,admin:credit.admin,other:credit.other||0,total:extra}}:{}),...(data.fromDaily?{adsSource:'daily'}:{}),...(data.week?{weeklyKeys:data.week.keys}:{}),origin,splits,currentPrincipal,fees,directFees,manualFees:directFees+fees.charged+extra,openingLoss:openingLoss||0,topups,actual:currentSpend,reserve:money(reserve)?reserve:0,balance,stats,correction,periodProfit,operatingCosts};
 const frozen=same?.allocationV2;
 if(frozen&&(frozen.reserve!==reserve||JSON.stringify(frozen.topups)!==JSON.stringify(topups)))fail('Gunakan cadangan dan saldo saat periode dikunci.');
 const payable=frozen?same.profitBasis:basis;
 const left=Math.max(0,payable-total(locked.filter(r=>r.periodStart===start),r=>r.amountPaid));
 if(left>cash)fail('Kas bebas belum cukup untuk seluruh sisa bagian.');
 if(frozen&&basis<payable&&left>0)fail('Ada koreksi yang menurunkan laba. Periksa sebelum pembayaran lanjutan.');
 return {snapshot:frozen||snapshot,locked:!!frozen,issues:[...issues],manual:manual.filter(e=>e.date>=start),rows:rows.filter(g=>g.date>=start||g.lines.some(l=>l.bucket!=='previousCharged')),basis:payable,calculation:{...book,operatingCosts:frozen?.operatingCosts??operatingCosts,netProfit:payable}};
}
module.exports={allocate,baseline};
