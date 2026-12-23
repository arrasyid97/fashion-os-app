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
function allocate(data,options,book){
 const {start,end,transactions,settings,ads,finance,records}=data;
 const locked=records.filter(active);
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
  groups.set(k,{date:d,model:a.model,platform:a.platform,channelId:a.channelId,spend:a.spend,lines:[],posted:0});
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
   manual.push({admin,saved:e.adPrincipal??null,tax:e.adTax??null,id:e.id,date:day(e.tanggal),label:String(e.catatan||e.kategori),value});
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
 if(options.actual!==currentSpend||!money(options.actual))fail('Cocokkan total pemakaian aktual marketplace dengan Pendataan Iklan.');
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
   if(g.date<start&&(!l.resolved||l.resolved>=start))stats.opening+=l.cost;
   l.bucket=!l.resolved||l.resolved>end?'pending':l.resolved<start?'previousCharged':l.state==='settled'?'paid':'loss';
   stats[l.bucket]+=l.cost;
  }
 }
 const charge=stats.paid+stats.loss+stats.empty;
 stats.difference=stats.opening+currentSpend-charge-stats.pending;
 if(stats.difference!==0||spent!==stats.previousCharged+charge+stats.pending)fail('Alokasi iklan belum seimbang.');
 const cumulative=R.reportFinancePeriod(transactions,finance,origin,end,type);
 const base=cumulative.netProfit;
 if(!Number.isSafeInteger(base))fail('Pencairan kumulatif belum lengkap.');
 const currentPrincipal=total(splits,e=>e.principal);
 const operatingCosts=book.operatingCosts-currentSpend-currentPrincipal+charge;
 const periodProfit=book.payoutAmount-book.soldHpp-operatingCosts;
 const openingLoss=locked[0]?.allocationV2.openingLoss??options.openingLoss;
 if(!money(openingLoss))fail('Isi kerugian sebelum periode pertama, termasuk Rp0 bila nihil.');
 const balance=base+principal+stats.pending-prior-(money(openingLoss)?openingLoss:0);
 const correction=balance-periodProfit;
 const reserve=options.reserve,cash=options.cash;
 if(!money(reserve)||!money(cash))fail('Isi kas bebas dan cadangan risiko dalam rupiah.');
 const basis=Math.max(0,balance-(money(reserve)?reserve:0));
 if(!money(basis))fail('Nilai laba tidak valid.');
 const snapshot={origin,splits,currentPrincipal,manualFees:total(manual.filter(e=>e.date>=start),e=>e.value)-currentPrincipal,openingLoss:openingLoss||0,topups,actual:currentSpend,reserve:money(reserve)?reserve:0,balance,stats,correction,periodProfit,operatingCosts};
 const frozen=same?.allocationV2;
 if(frozen&&(frozen.reserve!==reserve||JSON.stringify(frozen.topups)!==JSON.stringify(topups)))fail('Gunakan cadangan dan saldo saat periode dikunci.');
 const payable=frozen?same.profitBasis:basis;
 const left=Math.max(0,payable-total(locked.filter(r=>r.periodStart===start),r=>r.amountPaid));
 if(left>cash)fail('Kas bebas belum cukup untuk seluruh sisa bagian.');
 if(frozen&&basis<payable&&left>0)fail('Ada koreksi yang menurunkan laba. Periksa sebelum pembayaran lanjutan.');
 return {snapshot:frozen||snapshot,locked:!!frozen,issues:[...issues],manual:manual.filter(e=>e.date>=start),rows:rows.filter(g=>g.date>=start||g.lines.some(l=>l.bucket!=='previousCharged')),basis:payable,calculation:{...book,operatingCosts:frozen?.operatingCosts??operatingCosts,netProfit:payable}};
}
module.exports={allocate,baseline};
