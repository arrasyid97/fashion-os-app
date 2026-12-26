"use strict";
const R=require('./reporting-core.cjs');
const amount=R.reportAmount;
const money=v=>Number.isSafeInteger(v)&&v>=0;
const sum=(rows,fn)=>rows.reduce((n,r)=>n+(fn(r)??0),0);
const norm=v=>String(v??'').trim().toLowerCase();
const day=R.reportDate;
const validDate=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v;
const within=(v,a,b)=>!!day(v)&&day(v)>=a&&day(v)<=b;
const payoutDate=t=>t.tanggalPencairan||t.tanggalTerkirim||t.tanggal||t.createdAt;
const adKey=r=>JSON.stringify([norm(r.platform),String(r.channelId||''),norm(r.model),day(r.adsDate||r.date||r.tanggal)]);
function assess(data){
 const {transactions,finance,partners,records,ads,returns=[],income=[],settings,start,end,today,allocationOptions}=data;
 const checks=[];
 const check=(id,label,issues,detail,scope='finance')=>checks.push({id,label,issues,ok:issues===0,detail,scope});
 const original=finance.filter(R.reportIsActive),ts=transactions.filter(t=>R.reportOrderState(t)!=='inactive');
 const type=k=>(settings.categories||[]).find(c=>c.name===k)?.type;
 const W=require('./weekly-profit.cjs');
 const schedule={...W.period(end),start:W.schedule(start,records).start};
 const f=allocationOptions?.weekly?W.withDailySpend(original,ads,records,start,end):original;
 const fromDaily=f!==original;
 const week=allocationOptions?.weekly?W.weekly(ts,f,records,start,end,today,type):null;
 const priorWeeks=records.filter(r=>R.reportIsActive(r)&&r.allocationV2?.weeklyKeys);
 if(week){
  const errors=[...week.issues];
  if(schedule.start!==start||schedule.end!==end||today<schedule.due)errors.push('Pilih minggu penuh di kalender. Jadwal bagi hasil '+schedule.due);
  if(records.some(r=>R.reportIsActive(r)&&r.periodStart===start&&r.periodEnd===end&&r.allocationV2&&!r.allocationV2.weeklyKeys))errors.push('Periode lama sudah terkunci.');
  check('weekly','Jadwal dan pesanan susulan',errors.length,errors.join(' ')||week.late.length+' susulan dari '+week.rows.length+' pesanan cair.','payment');
 }else if(allocationOptions&&priorWeeks.some(r=>r.periodStart<=end)){
  check('weekly','Jadwal bagi hasil',1,'Gunakan kalender mingguan untuk melanjutkan pembagian.','payment');
 }
 const book=week?.book||R.reportFinancePeriod(ts,f,start,end,type);
 // The finance ledger is authoritative for partner distributions. Ordinary
 // cash reports retain their separate reconciliation with daily entries.
 // A manual daily total replaces the model breakdown for this platform/day.
 // Project only in memory. Keep the ledger amount (including admin) in book.
 const slot=e=>JSON.stringify([norm(e.platform),day(e.tanggal||e.date)]);
 const totals=new Set();
 let badTotals=0;
 const projected=f.map(e=>{
  if(!week||e.adKind!=='pemakaian'||e.excludeFromProfitCalculation||e.isProfitDistribution||e.isCapitalPartnershipTransfer||!['pengeluaran','biaya'].includes(e.jenis))return e;
  const id=slot(e);
  if(within(e.tanggal,require('./profit-allocation.cjs').baseline(records,start),end)){
   if(totals.has(id)||!['shopee','tiktok'].includes(e.platform)||!money(e.adSpend)||!e.adSpend||!money(e.adAdmin)||e.adSpend+e.adAdmin!==amount(e.jumlah)||!R.reportIsAdsExpense(e)||R.reportExpenseType(e,type)!=='operasional')badTotals++;
   totals.add(id);
  }
  return {...e,source:'ads_daily_expense',channelId:'__manual__',model:'Semua toko',adsDate:day(e.tanggal),jumlah:e.adSpend};
 });
 if(week){
  badTotals+=f.filter(e=>e.source==='ads_daily_expense'&&!e.excludeFromProfitCalculation&&totals.has(slot(e))).length;
  check('manualAds','Pengeluaran iklan harian',badTotals,'Gunakan satu total per platform dan tanggal atau rincian per model. Periksa nominal dan biaya ganda.','payment');
 }
 const ledgerAds=projected.filter(e=>e.source==='ads_daily_expense'&&['pengeluaran','biaya'].includes(e.jenis)&&!e.excludeFromProfitCalculation&&!e.isCapitalPartnershipTransfer&&!e.isProfitDistribution)
  .map(e=>({...e,date:day(e.tanggal),spend:amount(e.jumlah??e.amount??e.nominal)}));
 const sourceAds=week?ledgerAds:ads;
 const credit=fromDaily?require('./ad-credit.cjs').allocateCredit(original,ads,start,end,records,allocationOptions.creditSources):null;
 const allocation=allocationOptions?require('./profit-allocation.cjs').allocate({...data,finance:projected,week,credit,fromDaily,ads:sourceAds},allocationOptions,book):null;
 const dailyReport=data.financeDaily&&!allocationOptions;
 const M=dailyReport?require('./monthly-finance.cjs'):null;
 const c=dailyReport?M.period(M.prepare(original,{shopee_ads_daily:data.shopee_ads,tiktok_ads_daily:data.tiktok_ads},records),ts,start,end,type):allocation?.calculation||book;
 if(allocation)check('allocation','Alokasi iklan dan batas pembayaran',allocation.issues.length,allocation.issues.slice(0,5).join(' • ')||'Alokasi seimbang. Cocokkan rincian dengan laporan toko.','payment');
 if(allocation&&!week&&allocation.snapshot.origin<start){
  const history=assess({...data,start:allocation.snapshot.origin,allocationOptions:null});
  const bad=history.checks.filter(x=>x.scope==='finance'&&x.id!=='ads'&&!x.ok);
  check('history','Koreksi kumulatif sejak '+allocation.snapshot.origin,bad.length,bad.map(x=>x.label).join(', ')||'Pencairan dan HPP periode sebelumnya diperiksa ulang.','payment');
 }
 const settled=week?.all||ts.filter(t=>R.reportOrderState(t)==='settled'&&within(payoutDate(t),week?allocation.snapshot.origin:start,week?week.cutoff:end));
 const releaseEntries=R.releaseRows(f);
 const batchRows=week?ts.filter(t=>R.reportOrderState(t)==='settled'):settled;
 const payouts=releaseEntries.filter(r=>r.isMarketplaceIncomeReport===true&&(week?
  (within(r.periodeSelesai||r.tanggal,allocation.snapshot.origin,week.cutoff)||settled.some(t=>R.reportIncomeCoverage(t,r))):within(r.periodeSelesai||r.tanggal,start,end)));
 const groups=new Map();
 for(const t of ts){if(!t.marketplaceOrderId||['returned','cancelled','lost'].includes(R.reportOrderState(t)))continue;const k=JSON.stringify([R.reportChannel(t),norm(t.marketplaceOrderId)]);if(!groups.has(k))groups.set(k,[]);groups.get(k).push(t);}
 const dup=[...groups.values()].filter(g=>g.length>1&&g.some(t=>within(payoutDate(t),week?allocation.snapshot.origin:start,week?week.cutoff:end))).length;
 const review=ts.filter(t=>[t.status,t.statusPencairan,t.statusDataMarketplace].some(v=>['selisih','duplikat','duplicate','mismatch'].includes(R.statusKey(v)))&&within(payoutDate(t),week?allocation.snapshot.origin:start,week?week.cutoff:end)).length;
 check('orders','Transaksi dan tanggal pencairan',dup+review+settled.filter(t=>!validDate(day(t.tanggalPencairan))).length+ts.filter(t=>R.reportOrderState(t)==='settled'&&!day(payoutDate(t))).length,(week?week.rows.length:settled.length)+' pesanan cair; '+dup+' grup ID ganda.');
 let mismatch=0;
 for(const p of payouts){
  const a=day(p.periodeMulai),b=day(p.periodeSelesai||p.tanggal),covered=batchRows.filter(t=>R.reportIncomeCoverage(t,p));
  if(!a||(!week&&a<start)||a>b||!R.reportChannel(p)||!money(amount(p.jumlah??p.amount??p.nominal))||!covered.length||covered.some(t=>R.reportIncome(t)===null)||sum(covered,R.reportIncome)!==amount(p.jumlah??p.amount??p.nominal))mismatch++;
 }
 for(const p of releaseEntries.filter(r=>r.isMarketplaceIncomeReport===true&&!payouts.includes(r))){const a=day(p.periodeMulai),b=day(p.periodeSelesai||p.tanggal);if(!week&&a&&b&&a<=end&&b>=start)mismatch++;}
 for(const t of settled)if(payouts.filter(p=>R.reportIncomeCoverage(t,p)).length>1||!money(R.reportIncome(t)))mismatch++;
 check('payout','Pencairan marketplace',mismatch+(c.missingSummary?1:0),'Ringkasan harus cocok dengan rincian; periode pencairan tidak boleh terpotong.');
 check('hpp','HPP produk terjual',settled.filter(t=>{const items=t.items||[];return !items.length||items.some(i=>!Number.isFinite(Number(i.hpp))||Number(i.hpp)<=0||!Number.isSafeInteger(Number(i.qty??i.jumlah))||Number(i.qty??i.jumlah)<=0)||Math.abs(R.reportHpp(t)-sum(items,i=>Number(i.hpp)*Number(i.qty??i.jumlah)))>0.01;}).length,'Perbandingan HPP pesanan dengan rincian produk.');
 const checkFrom=week?allocation.snapshot.origin:start;
 const expenses=projected.filter(r=>['pengeluaran','biaya'].includes(r.jenis)&&within(r.tanggal,checkFrom,end)&&!r.excludeFromProfitCalculation&&!r.isCapitalPartnershipTransfer&&!r.isProfitDistribution);
 check('expenses','Nominal dan jenis biaya',expenses.filter(r=>!money(amount(r.jumlah??r.amount??r.nominal))||!['operasional','produksi'].includes(R.reportExpenseType(r,type))).length,'Pengeluaran produksi yang masuk HPP tidak dipotong ulang.');
 const logs=new Map(),posted=new Map();let badAds=0;
 for(const l of sourceAds){if(!within(l.date,checkFrom,end))continue;const k=adKey(l);if(logs.has(k)||!money(l.spend)||!l.channelId||!l.model){badAds++;continue;}logs.set(k,l.spend);}
 for(const e of expenses.filter(r=>r.source==='ads_daily_expense')){const k=adKey(e),v=amount(e.jumlah??e.amount??e.nominal);if(posted.has(k)||!money(v)||R.reportExpenseType(e,type)!=='operasional'||day(e.tanggal)!==day(e.adsDate)){badAds++;continue;}posted.set(k,v);}
 if(!dailyReport)for(const [k,v] of logs)if((posted.get(k)??0)!==v)badAds++;
 for(const [k,v] of posted)if(!logs.has(k)||logs.get(k)!==v)badAds++;
 if(fromDaily){
  const invalid=ads.filter(a=>R.reportIsActive(a)&&within(a.date,start,end)&&!money(a.spend));
  if(invalid.length)check('invalidAds','Nominal Pendataan Iklan',invalid.length,'Periksa nominal biaya harian.','payment');
 }
 const manual=expenses.filter(r=>R.reportIsAdsExpense(r)&&r.source!=='ads_daily_expense').length;
 if(dailyReport)check('ads','Pemakaian iklan dan biaya top-up',badAds+(c.issue?1:0)+c.legacyCount,c.issue||(c.legacyCount?'Laporan masih sementara. '+c.legacyCount+' catatan lama belum teridentifikasi sebagai saldo atau biaya langsung.':c.estimated?'PPN sebagian diperkirakan 11%. Admin hanya dihitung dari top-up yang dikenali.':logs.size+' catatan harian. Top-up tidak dipotong dua kali.'));
 else check('ads',fromDaily?'Pendataan Iklan':week?'Pemakaian iklan di Keuangan':'Iklan terpakai dan pembukuan',badAds+(allocation?0:manual),logs.size+' catatan iklan; '+manual+' biaya iklan manual tanpa tautan. Catatan kosong bukan bukti tidak beriklan.');
 const topups=income.filter(r=>within(r.release,week?allocation.snapshot.origin:start,week?week.cutoff:end)&&Number(r.topup||0)!==0).length;
 check('topup','Potongan saldo iklan',topups,'Rincian pencairan dengan top-up harus direkonsiliasi manual agar tidak dipotong dua kali.');
 const pending=week?week.pending.length:ts.filter(t=>R.reportOrderState(t)==='pending'&&within(t.tanggalTerkirim||t.tanggal,start,end)).length;
 const lost=ts.filter(t=>R.reportOrderState(t)==='lost'&&within(payoutDate(t),week?allocation.snapshot.origin:start,week?week.cutoff:end));
 const missingLoss=lost.filter(t=>!f.some(r=>r.transactionId===t.id&&r.sumber==='marketplace_order_loss'&&amount(r.jumlah??r.amount)===R.reportHpp(t))).length;
 const afterPaid=ts.filter(t=>R.reportOrderState(t)==='returned'&&R.statusKey(t.statusPencairanSebelumRetur)==='sudahcair'&&(within(t.tanggalRetur,checkFrom,week?week.cutoff:end)||within(t.tanggalPencairan,checkFrom,week?week.cutoff:end))).length;
 const returnIds=new Set(ts.map(t=>t.id));
 const orphanReturns=returns.filter(r=>R.reportIsActive(r)&&within(r.tanggal,checkFrom,end)&&r.originalTransactionId&&!returnIds.has(r.originalTransactionId)).length;
 check('returns','Retur, barang hilang dan dana gantung',missingLoss+afterPaid+orphanReturns,pending+' pesanan belum cair tidak masuk laba. Retur setelah cair memerlukan rekonsiliasi refund.');
 const all=records.filter(R.reportIsActive).filter(r=>['profit_share','owner_profit_share'].includes(r.recordType)||(!r.recordType&&(r.investorShare||r.totalPayment)));
 const unknown=all.filter(r=>!validDate(r.periodStart)||!validDate(r.periodEnd)||r.periodStart>r.periodEnd);
 const exact=all.filter(r=>r.periodStart===start&&r.periodEnd===end);
 const pct=sum(partners,p=>amount(p.profitShare));
 const invalid=partners.filter(p=>amount(p.profitShare)===null||amount(p.profitShare)<0||amount(p.profitShare)>100).length;
 const profit=Math.max(0,c.netProfit??0),ownerPct=Math.max(0,100-pct);
 const shares=partners.map(p=>({id:p.id,name:p.name||'Pemodal',percent:amount(p.profitShare)||0,due:Math.floor(profit*(amount(p.profitShare)||0)/100),paid:sum(exact.filter(r=>r.recordType==='profit_share'&&r.investorId===p.id),r=>amount(r.amountPaid??r.investorShare))}));
 shares.push({id:'owner',name:'Pemilik/Pengelola',percent:ownerPct,due:Math.floor(profit*ownerPct/100),paid:sum(exact.filter(r=>r.recordType==='owner_profit_share'),r=>amount(r.amountPaid))});
 const beneficiaries=shares.map(s=>({...s,remaining:Math.max(0,s.due-s.paid)}));
 let badPayment=unknown.length+invalid+(pct>100?1:0)+(R.reportDistributionOverlap(records,start,end)?1:0);
 for(const r of exact){const s=shares.find(x=>x.id===(r.recordType==='owner_profit_share'?'owner':r.investorId));if(!s||!money(amount(r.amountPaid??r.investorShare))||amount(r.profitBasis)!==c.netProfit||amount(r.profitSharePercentage)!==s.percent)badPayment++;}
 badPayment+=shares.filter(s=>s.paid>s.due).length;
 const distributed=f.filter(r=>r.isProfitDistribution===true&&day(r.periodeMulai)===start&&day(r.periodeSelesai)===end);
 if(sum(distributed,r=>amount(r.jumlah??r.amount))!==sum(exact,r=>amount(r.amountPaid??r.investorShare)))badPayment++;
 check('shares','Riwayat pembagian laba',badPayment,'Periode tumpang tindih, perubahan laba/porsi setelah pembayaran, atau pembayaran lama tanpa periode jelas harus diperiksa.','payment');
 check('period','Periode telah selesai',end<today&&start<=end?0:1,'Hari berjalan belum dapat ditutup.');
 const financeOk=checks.filter(x=>x.scope==='finance').every(x=>x.ok)&&c.netProfit!==null;
 return {...(allocation?{allocation,book}:{}),checks,financeOk,ok:financeOk&&checks.every(x=>x.ok)&&partners.length>0&&c.settledOrders>0,calculation:c,beneficiaries};
}
module.exports={assess,validDate,money};
