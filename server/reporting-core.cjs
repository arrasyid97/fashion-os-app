function statusKey(v){return String(v??'').trim().toLowerCase().replace(/[^a-z0-9]/g,'');}

function reportOrderState(t){
 const keys=[t.status,t.statusPencairan,t.statusDataMarketplace,t.orderOutcome].map(statusKey);
 if(t.deleted===true||t.isDeleted===true||keys.some(k=>['deleted','dihapus','void','nonaktif'].includes(k)))return 'inactive';
 if(keys.some(k=>['baranghilang','hilang','lost'].includes(k)))return 'lost';
 if(keys.some(k=>['dibatalkan','batal','cancelled','canceled'].includes(k)))return 'cancelled';
 if(t.returnCompleted===true||keys.some(k=>['retur','returpengembalian','dikembalikan','pengembalian','returned'].includes(k)))return 'returned';
 if(t.konfirmasiSuksesCairManual===true||keys.some(k=>['sudahcair','idsuksesterkonfirmasi','cocok'].includes(k)))return 'settled';
 if(keys.some(k=>['selisih','duplikat','duplicate','mismatch'].includes(k)))return 'review';
 return 'pending';
}

const jakartaDay=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Jakarta',year:'numeric',month:'2-digit',day:'2-digit'});
function reportDate(v){
 if(!v)return '';
 if(v?.toDate)v=v.toDate(); else if(v?.seconds!==undefined)v=new Date(v.seconds*1000);
 if(typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v))return v;
 const d=v instanceof Date?v:new Date(v);if(!Number.isFinite(d.getTime()))return '';
 const p=Object.fromEntries(jakartaDay.formatToParts(d).map(x=>[x.type,x.value]));
 return p.year+'-'+p.month+'-'+p.day;
}

function reportAmount(v){return v!==null&&v!==undefined&&v!==''&&Number.isFinite(Number(v))?Number(v):null;}

function reportQty(t){return (t.items||[]).reduce((n,i)=>n+(reportAmount(i.qty??i.jumlah)||0),0);}

function reportHpp(t){return reportAmount(t.totalHpp)??(t.items||[]).reduce((n,i)=>n+(reportAmount(i.hpp)||0)*(reportAmount(i.qty??i.jumlah)||0),0);}

function reportGross(t){
 const items=t.items||[];if(!items.length||items.some(i=>reportAmount(i.omzetProduk)===null))return null;
 return items.reduce((n,i)=>n+reportAmount(i.omzetProduk),0);
}

function reportTransactions(rows){
 const r={totalOrders:0,totalQty:0,totalHpp:0,successfulOrders:0,pendingOrders:0,returnedOrders:0,lostOrders:0,cancelledOrders:0,reviewOrders:0,omzet:0,missingPriceOrders:0,pendingHpp:0};
 for(const t of rows){const state=reportOrderState(t);if(state==='inactive')continue;r.totalOrders++;
 const field={settled:'successfulOrders',pending:'pendingOrders',returned:'returnedOrders',lost:'lostOrders',cancelled:'cancelledOrders',review:'reviewOrders'}[state];r[field]++;
 if(!['settled','pending','review'].includes(state))continue;
 r.totalQty+=reportQty(t);r.totalHpp+=reportHpp(t);if(state==='pending'||state==='review')r.pendingHpp+=reportHpp(t);
 const gross=reportGross(t);if(gross===null)r.missingPriceOrders++;else r.omzet+=gross;
 }return r;
}

function reportIsActive(record){return !record.deleted&&!record.isDeleted&&!['deleted','dihapus','void','nonaktif'].includes(statusKey(record.status));}

function reportIsAdsExpense(record){return /(^|[^a-z])(iklan|advertising|ads)([^a-z]|$)/i.test(String(record.kategori||record.tipe||''));}

function reportIncome(t){return reportAmount(t.totalDanaDilepasRincian)??reportAmount(t.penghasilanBersihMarketplace);}

function reportChannel(t){return String(t.channelId||t.channel||'').trim().toLowerCase();}

function releaseRows(records){
 return records.flatMap(r=>{
  if(!r.isMarketplaceIncomeReport||!Array.isArray(r.releaseBreakdown)||!r.releaseBreakdown.length)return [r];
  return r.releaseBreakdown.map(({date,amount})=>({...r,bookingStart:reportDate(r.periodeMulai),bookingEnd:reportDate(r.periodeSelesai),periodeMulai:date,periodeSelesai:date,tanggal:date,jumlah:amount,amount,nominal:amount}));
 });
}
function reportIncomeCoverage(t,record){
 if(reportChannel(t)!==reportChannel(record)||!reportChannel(t))return false;
 if((record.settlementBatchId||t.settlementBatchId)&&record.settlementBatchId!==t.settlementBatchId)return false;
 if(record.bookingStart){
  if(reportDate(t.periodePencairanMulai)!==record.bookingStart||reportDate(t.periodePencairanSelesai)!==record.bookingEnd)return false;
 }else if(t.separateReleaseDate)return false;
 const day=reportDate(t.tanggalPencairan||t.tanggalTerkirim||t.tanggal||t.createdAt);
 const start=reportDate(record.periodeMulai),end=reportDate(record.periodeSelesai||record.tanggal);
 return !!day&&!!end&&(start?day>=start&&day<=end:day.slice(0,7)===end.slice(0,7));
}

function reportExpenseType(record, categoryType) {
 const explicit=record.tipeBiaya || (categoryType && categoryType(record.kategori));
 if(explicit)return explicit;
 const category=String(record.kategori||'').toLowerCase();
 return ['kain','jahit','maklun','supplier','produksi','bahan','aksesoris','resleting','kancing','label','hangtag','bordir','payet','obras','kerugian stok'].some(k=>category.includes(k))?'produksi':'operasional';
}

function reportFinancePeriod(transactions, records, start, end, categoryType) {
 const inPeriod=value=>{const d=reportDate(value);return !!d&&d>=start&&d<=end;};
 const active=(records||[]).filter(reportIsActive);
 const payouts=releaseRows(active).filter(r=>r.isMarketplaceIncomeReport===true&&inPeriod(r.periodeSelesai||r.tanggal));
 const settled=(transactions||[]).filter(t=>reportOrderState(t)==='settled'&&inPeriod(t.tanggalPencairan||t.tanggalTerkirim||t.tanggal||t.createdAt));
 const sum=(rows,fn)=>rows.reduce((total,row)=>total+(fn(row)??0),0);
 const value=r=>reportAmount(r.jumlah??r.amount??r.nominal);
 const uncovered=settled.filter(t=>!payouts.some(r=>reportIncomeCoverage(t,r)));
 const payoutAmount=sum(payouts,value)+sum(uncovered,reportIncome);
 const soldHpp=sum(settled,reportHpp);
 const transactionFees=sum(settled,t=>reportAmount(t.biaya?.total??t.totalBiaya));
 const expenses=active.filter(r=>inPeriod(r.tanggal)&&['pengeluaran','biaya'].includes(r.jenis)&&r.excludeFromProfitCalculation!==true&&r.isCapitalPartnershipTransfer!==true&&r.isProfitDistribution!==true&&!/bagi hasil|pengembalian modal|pembayaran bagian pengelola/i.test(String(r.kategori||'')));
 const operating=expenses.filter(r=>reportExpenseType(r,categoryType)!=='produksi');
 const productionCosts=sum(expenses.filter(r=>reportExpenseType(r,categoryType)==='produksi'),value);
 const operatingCosts=sum(operating,value);
 const advertisingCosts=sum(operating.filter(reportIsAdsExpense),value);
 const missingSummary=uncovered.some(t=>reportIncome(t)===null);
 const netProfit=missingSummary?null:payoutAmount-soldHpp-operatingCosts;
 return {payoutAmount,soldHpp,transactionFees,productionCosts,operatingCosts,advertisingCosts,missingSummary,netProfit,settledOrders:settled.length};
}

function reportDistributionOverlap(records,start,end){
 return (records||[]).some(r=>{
  if(!reportIsActive(r)||!['profit_share','owner_profit_share'].includes(r.recordType))return false;
  const a=reportDate(r.periodStart),b=reportDate(r.periodEnd);
  return !!a&&!!b&&a<=end&&b>=start&&(a!==start||b!==end);
 });
}

module.exports={releaseRows,statusKey,reportOrderState,reportDate,reportAmount,reportQty,reportHpp,reportGross,reportTransactions,reportIsActive,reportIsAdsExpense,reportIncome,reportChannel,reportIncomeCoverage,reportExpenseType,reportFinancePeriod,reportDistributionOverlap};
