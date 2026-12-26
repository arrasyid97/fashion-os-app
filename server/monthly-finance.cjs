'use strict';
const R=require('./reporting-core.cjs');
const {allocateCredit}=require('./ad-credit.cjs');
function prepare(records,ads,history=[]){
 const normalized=[],logs=[],other=[],posted=[],invalid=new Set(),keys=new Set();
 for(const platform of ['shopee','tiktok']){
  for(const a of ads?.[platform+'_ads_daily']||[]){
   if(!R.reportIsActive(a))continue;
   const date=R.reportDate(a.date),key=JSON.stringify([date,platform,a.channelId,a.model]);
   if(!date||!Number.isSafeInteger(a.spend)||a.spend<0||keys.has(key)){
    invalid.add(date.slice(0,7));continue;
   }
   keys.add(key);logs.push({...a,platform,date});
  }
 }
 for(let e of records){
  if(!R.reportIsActive(e))continue;
  // Preserve clearly labelled old direct fees, never infer a new deposit from daily spend.
  if(!e.adKind&&R.reportIsAdsExpense(e)&&/biaya langsung|tanpa isi saldo/i.test(e.catatan||''))
   e={...e,adKind:'biaya'};
  if(!e.adKind&&R.reportIsAdsExpense(e)&&/pemakaian harian|iklan terpakai/i.test(e.catatan||'')){
   const name=String(e.platform||e.kategori||'');
   const platform=/shopee/i.test(name)?'shopee':/tik\s*tok|tokopedia/i.test(name)?'tiktok':'';
   const matches=logs.filter(a=>a.platform===platform&&a.date===R.reportDate(e.tanggal)&&(!e.channelId||e.channelId===a.channelId)&&(!e.model||a.model===e.model));
   if(matches.length&&matches.reduce((n,a)=>n+a.spend,0)===R.reportAmount(e.jumlah??e.amount??e.nominal))continue;
  }
  normalized.push(e);
  if(['pengeluaran','biaya'].includes(e.jenis)&&e.adKind!=='biaya'&&
    (R.reportIsAdsExpense(e)||e.adKind||e.source==='ads_daily_expense')){
   if((e.adKind==='pemakaian'||e.source==='ads_daily_expense')&&!e.excludeFromProfitCalculation)
    posted.push(e);
   continue;
  }
  other.push(e);
 }
 const sources=new Map();
 for(const r of history||[]){
  if(!R.reportIsActive(r)||r.partnershipTest===true)continue;
  for(const x of r.allocationV2?.credit?.sources||[]){
   if(x?.kind==='receipt'||x?.kind==='opening')sources.set(JSON.stringify([x.kind,x.id,x.platform,x.date,x.size,x.left,x.fee,x.paid]),x);
  }
 }
 return {logs,other,posted,invalid,records:normalized,historyMissing:history===null,sources:[...sources.values()],ready:['shopee','tiktok'].every(p=>Array.isArray(ads?.[p+'_ads_daily']))};
}
function orderIndex(rows){
 const entries=R.uniqueOrders(rows);
 return {rows:entries.filter(e=>!e.conflict).map(e=>e.t),conflicts:entries.filter(e=>e.conflict).flatMap(e=>e.dates)};
}
function month(data,transactions,start,end,categoryType,orders=orderIndex(transactions)){
 const {logs,other,records,posted,invalid}=data;
 const conflicting=orders.conflicts.some(d=>d>=start&&d<=end);
 transactions=orders.rows;
 const within=d=>d>=start&&d<=end;
 const book=R.reportFinancePeriod(transactions,other,start,end,categoryType);
 const daily=logs.filter(a=>within(a.date));
 const sum=(rows,fn)=>rows.reduce((n,r)=>n+fn(r),0);
 const spend=sum(daily,r=>r.spend);
 const info={};
 const choices=data.sources.filter(x=>x.date<=end);
 const c=allocateCredit(records,logs,start,end,[],choices,info);
 const legacy=c.review.filter(r=>!r.date||within(r.date));
 const unmatched=posted.some(e=>{
  const date=R.reportDate(e.adsDate||e.tanggal);
  if(!within(date))return false;
  const matches=daily.filter(a=>a.date===date&&(!e.platform||e.platform===a.platform)&&
   (!e.channelId||a.channelId===e.channelId)&&(!e.model||a.model===e.model));
  return !matches.length||sum(matches,a=>a.spend)!==Number(e.adSpend??e.jumlah??e.amount);
 });
 const settled=transactions.filter(t=>R.reportOrderState(t)==='settled'&&within(R.reportDate(t.tanggalPencairan||t.tanggalTerkirim||t.tanggal||t.createdAt)));
 const gross=settled.some(t=>R.reportGross(t)===null)?null:sum(settled,R.reportGross);
 const missingHpp=settled.some(t=>!(Number(t.totalHpp??t.totalHPP)>0)&&!(t.items?.length&&t.items.every(i=>Number(i.hpp)>0&&Number(i.qty??i.jumlah)>0)));
 const issue=conflicting?'Nomor pesanan sama dengan data berbeda':!data.ready?'Menunggu data iklan':invalid.has('')||[...invalid].some(m=>m<=start.slice(0,7))?'Data iklan ganda atau tidak valid':
  c.invalid?'Top-up tidak valid':unmatched?'Pengeluaran iklan berbeda dari catatan harian':
  missingHpp?'HPP belum lengkap':book.missingSummary?'Pencairan belum lengkap':'';
 const extra=spend+c.total;
 const netProfit=issue?null:book.netProfit-extra;
 const platformSpend=p=>daily.some(r=>r.platform===p)?sum(daily.filter(r=>r.platform===p),r=>r.spend):null;
 return {...book,gross,issue,netProfit,missingSummary:!!issue,spend,shopee:platformSpend('shopee'),tiktok:platformSpend('tiktok'),
  tax:c.tax,admin:c.admin,otherFees:c.other+book.advertisingCosts,estimated:c.missing>0||legacy.length>0||data.historyMissing,legacy,uncovered:c.missing,estimatedTax:c.estimatedTax,
  balance:!data.ready||c.invalid||unmatched||invalid.size?null:info.balance,
  operatingCosts:book.operatingCosts+extra,advertisingCosts:book.advertisingCosts+extra,
  margin:gross>0&&netProfit!==null?100*netProfit/gross:null};
}
module.exports={prepare,month,orderIndex};
function metrics(months,year,today){
 const count=year<Number(today.slice(0,4))?12:year===Number(today.slice(0,4))?Number(today.slice(5,7)):0;
 const rows=months.slice(0,count).map((m,i)=>({...m,
  nonAds:m.operatingCosts-m.advertisingCosts,
  delta:i&&m.netProfit!=null&&months[i-1].netProfit!=null?m.netProfit-months[i-1].netProfit:null}));
 const total={};
 for(const k of ['payoutAmount','gross','soldHpp','advertisingCosts','nonAds','netProfit','spend','tax','admin'])
  total[k]=!rows.length||rows.some(m=>m[k]==null)?null:rows.reduce((s,m)=>s+m[k],0);
 const margin=total.netProfit!=null&&total.gross>0?100*total.netProfit/total.gross:null;
 return {rows,total,legacy:rows.flatMap(m=>m.legacy||[]),
  uncovered:rows.reduce((n,m)=>n+(m.uncovered||0),0),estimatedTax:rows.reduce((n,m)=>n+(m.estimatedTax||0),0),estimated:rows.some(m=>m.estimated),cards:[
  ['Iklan terpakai',total.spend],['PPN dan admin',total.tax==null?null:total.tax+total.admin],
  ['Sisa saldo tercatat',rows[rows.length-1]?.balance??null],['Margin laba bersih',margin]]};
}
module.exports.metrics=metrics;
// Split at calendar boundaries so even estimated VAT rounds exactly like the monthly table.
function period(input,transactions,start,end,type){
 const parts=[],orders=orderIndex(transactions);
 for(let cursor=start;cursor<=end;){
  const d=new Date(cursor+'T00:00:00Z');
  d.setUTCMonth(d.getUTCMonth()+1,1);
  const next=d.toISOString().slice(0,10);
  parts.push(month(input,transactions,cursor,next>end?end:new Date(+d-86400000).toISOString().slice(0,10),type,orders));
  cursor=next;
 }
 const result={};
 for(const key of ['payoutAmount','soldHpp','transactionFees','productionCosts','operatingCosts','advertisingCosts','settledOrders','netProfit','tax','admin','spend'])
  result[key]=parts.some(p=>p[key]==null)?null:parts.reduce((s,p)=>s+p[key],0);
 result.issue=parts.find(p=>p.issue)?.issue||'';
 result.missingSummary=!!result.issue;
 result.legacyCount=parts.reduce((n,p)=>n+p.legacy.length,0);
 result.estimated=parts.some(p=>p.estimated);
 return result;
}
module.exports.period=period;
