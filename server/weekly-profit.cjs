'use strict';
const R=require('./reporting-core.cjs');
const day=R.reportDate;
function period(date){
 const month=date.slice(0,7), n=Number(date.slice(8));
 const last=new Date(Date.UTC(+month.slice(0,4),+month.slice(5),0)).toISOString().slice(0,10);
 const start=month+(n<=7?'-01':n<=14?'-08':n<=21?'-15':'-22');
 const end=n<=7?month+'-07':n<=14?month+'-14':n<=21?month+'-21':last;
 return {start,end,due:new Date(Date.parse(end)+7*86400000).toISOString().slice(0,10)};
}
// A legacy payment may have ended partway through a calendar week.
function schedule(date,records){
 const w=period(date);
 for(const r of records){
  if(!R.reportIsActive(r)||!['profit_share','owner_profit_share'].includes(r.recordType))continue;
  if(r.periodEnd>=w.start&&r.periodEnd<w.end&&!r.allocationV2?.weeklyKeys){
   w.start=new Date(Date.parse(r.periodEnd)+86400000).toISOString().slice(0,10);
  }
 }
 return w;
}
const sale=t=>day(t.tanggalPesanan)||day(t.tanggalTerkirim)||day(t.tanggal)||day(t.createdAt);
const key=t=>JSON.stringify([R.reportChannel(t),String(t.marketplaceOrderId||t.id||'').trim().toLowerCase()]);
function weekly(ts,finance,records,start,end,today,type){
 const {due}=period(end), cutoff=due<today?due:today;
 const paid=records.filter(r=>R.reportIsActive(r)&&['profit_share','owner_profit_share'].includes(r.recordType)&&r.periodEnd<=end);
 const earlier=paid.filter(r=>r.periodEnd<start);
 const origin=earlier.reduce((a,r)=>r.allocationV2?.origin<a?r.allocationV2.origin:a,start);
 const prior=new Set(earlier.flatMap(r=>r.allocationV2?.weeklyKeys||[]));
 const legacy=earlier.filter(r=>!r.allocationV2?.weeklyKeys);
 const frozen=paid.find(r=>r.periodStart===start&&r.periodEnd===end)?.allocationV2?.weeklyKeys;
 const allowed=frozen&&new Set(frozen);
 const rows=[],all=[],pending=[],late=[],issues=[];
 const seen=new Set();
 for(const t of ts){
  const d=sale(t),release=day(t.tanggalPencairan),state=R.reportOrderState(t),id=key(t);
  if(!d&&state==='settled'&&release>=origin&&release<=cutoff)issues.push('Tanggal pesanan belum lengkap.');
  if(!d||d>end||!['pending','settled'].includes(state))continue;
  const counted=prior.has(id)||legacy.some(r=>release>=r.periodStart&&release<=r.periodEnd);
  if(d<origin&&!counted&&(!release||release<origin))continue;
  if(state!=='settled'||!release||release>cutoff){
   if(!counted)pending.push(t);
   if(state==='settled'&&!release)issues.push('Tanggal pencairan belum lengkap.');
   continue;
  }
  if(!counted&&allowed&&!allowed.has(id)){pending.push(t);continue;}
  if(seen.has(id))issues.push('Ada nomor pesanan ganda.');
  seen.add(id);
  if(release<d||!t.marketplaceOrderId||!R.reportChannel(t)||!Number.isSafeInteger(R.reportIncome(t))||R.reportIncome(t)<0)issues.push('Periksa tanggal, nomor, toko dan dana dilepas.');
  all.push(t);
  if(!counted){rows.push(t);if(d<start)late.push(t);}
 }
 if(allowed&&rows.length!==allowed.size)issues.push('Pesanan periode terkunci berubah.');
 for(const id of prior)if(!seen.has(id))issues.push('Periksa perubahan atau retur pesanan yang pernah dibagikan.');
 function calculate(list,from){
  // Keep expenses on their original dates. Never add a batch total to individual releases.
  const costs=R.reportFinancePeriod([],finance.filter(r=>!r.isMarketplaceIncomeReport),from,end,type);
  const sum=fn=>list.reduce((n,t)=>n+(fn(t)??0),0);
  const payoutAmount=sum(R.reportIncome),soldHpp=sum(R.reportHpp);
  return {...costs,payoutAmount,soldHpp,settledOrders:list.length,transactionFees:sum(t=>R.reportAmount(t.biaya?.total??t.totalBiaya)),
   missingSummary:issues.length>0,netProfit:issues.length?null:payoutAmount-soldHpp-costs.operatingCosts};
 }
 return {rows,all,late,pending,issues:[...new Set(issues)],due,cutoff,keys:rows.map(key).sort(),book:calculate(rows,start),cumulative:calculate(all,origin)};
}
module.exports={weekly,period,sale,schedule};

// Build a read-only expense view shared by the calendar and payment validation.
// Preserve the original basis for distributions locked before the switch.
function withDailySpend(finance,ads,records,start,end){
 const locks=records.filter(r=>R.reportIsActive(r)&&r.allocationV2&&r.periodEnd<=end);
 const old=locks.filter(r=>r.allocationV2.adsSource!=='daily');
 if(old.some(r=>r.periodStart===start&&r.periodEnd===end))return finance;
 const from=locks.filter(r=>r.allocationV2.adsSource==='daily').reduce((s,r)=>r.periodStart<s?r.periodStart:s,start);
 const inRange=v=>day(v)>=from&&day(v)<=end;
 const keep=finance.filter(e=>!inRange(e.tanggal)||!['pengeluaran','biaya'].includes(e.jenis)||
  !(R.reportIsAdsExpense(e)||e.source==='ads_daily_expense'||e.adKind));
 const daily=ads.filter(a=>R.reportIsActive(a)&&inRange(a.date)).map(a=>({
  id:JSON.stringify([a.platform,a.channelId,a.model,day(a.date)]),
  channelId:a.channelId,channel:a.channel,model:a.model,platform:a.platform,
  adsDate:day(a.date),tanggal:day(a.date),jumlah:a.spend,source:'ads_daily_expense',
  kategori:'Iklan '+a.platform,jenis:'pengeluaran',tipeBiaya:'operasional',fromDaily:true
 }));
 return keep.concat(daily);
}
module.exports.withDailySpend=withDailySpend;
