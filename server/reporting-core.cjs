function statusKey(v){return String(v??'').trim().toLowerCase().replace(/[^a-z0-9]/g,'');}

function reportOrderState(t){
 const keys=[t.status,t.statusPencairan,t.statusDataMarketplace,t.orderOutcome].map(statusKey);
 if(t.deleted===true||t.isDeleted===true||t.deletedAt||t.archived===true||keys.some(k=>['deleted','dihapus','void','nonaktif'].includes(k)))return 'inactive';
 if(keys.some(k=>['baranghilang','hilang','lost'].includes(k)))return 'lost';
 if(keys.some(k=>['dibatalkan','batal','cancelled','canceled'].includes(k)))return 'cancelled';
 if(t.returnCompleted===true||keys.some(k=>['retur','returpengembalian','dikembalikan','pengembalian','returned'].includes(k)))return 'returned';
 if(keys.some(k=>['selisih','duplikat','duplicate','mismatch'].includes(k)))return 'review';
 if(['belumcair','pending','waiting','menunggu','menunggupencairan'].includes(keys[1]))return 'pending';
 if(t.konfirmasiSuksesCairManual===true||keys.some(k=>['sudahcair','idsuksesterkonfirmasi'].includes(k)))return 'settled';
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

function reportQty(t){
 const n=(t.items||[]).reduce((n,i)=>n+(reportAmount(i.qty??i.jumlah)||0),0);
 return n||reportAmount(t.totalQty)||0;
}
function reportHpp(t){
 const saved=reportAmount(t.totalHpp)??reportAmount(t.totalHPP);
 return saved>0?saved:(t.items||[]).reduce((n,i)=>n+(reportAmount(i.hpp)||0)*(reportAmount(i.qty??i.jumlah)||0),0);
}
function reportGross(t){
 const items=t.items||[];
 if(!items.length||items.some(i=>reportAmount(i.omzetProduk)===null))return reportAmount(t.totalOmzetProduk);
 return items.reduce((n,i)=>n+reportAmount(i.omzetProduk),0);
}
function saleDay(t){return reportDate(t.tanggalTerkirim||t.tanggal||t.tanggalPesanan||t.createdAt);}
function orderKey(t){
 const shop=reportChannel(t),id=String(t.marketplaceOrderId||'').trim().toLowerCase();
 return shop&&id?JSON.stringify([shop,id]):'';
}
function fingerprint(t){
 return JSON.stringify([reportOrderState(t),saleDay(t),reportDate(t.tanggalPencairan),reportIncome(t),reportGross(t),reportHpp(t),reportQty(t),t.ongkirPembeli||0,t.settlementBatchId,
 (t.items||[]).map(i=>JSON.stringify([i.sku,i.nama,i.warna,i.varian||i.ukuran,i.qty??i.jumlah,i.hpp,i.omzetProduk])).sort()]);
}
function uniqueOrders(rows){
 const seen=new Map(),entries=[];
 for(const t of rows){
  if(reportOrderState(t)==='inactive')continue;
  const key=orderKey(t),found=key&&seen.get(key);
  if(!found){
   const entry={t,copies:0,conflict:false};
   if(key)seen.set(key,entry);
   entries.push(entry);continue;
  }
  found.copies++;
  const paidDay=r=>reportOrderState(r)==='settled'?reportDate(r.tanggalPencairan||r.tanggalTerkirim||r.tanggal||r.createdAt):'';
  if(!found.dates)found.dates=[paidDay(found.t)];
  found.dates.push(paidDay(t));
  if(fingerprint(t)!==fingerprint(found.t))found.conflict=true;
  if(saleDay(t)<saleDay(found.t))found.t=t;
 }
 return entries;
}
function emptySummary(){
 return {totalOrders:0,totalQty:0,totalHpp:0,successfulOrders:0,pendingOrders:0,returnedOrders:0,lostOrders:0,cancelledOrders:0,reviewOrders:0,omzet:0,missingPriceOrders:0,pendingHpp:0,missingHpp:0,copies:0,conflicts:0,active:0};
}
function addOrder(r,{t,copies,conflict}){
 r.totalOrders++;r.copies+=copies;
 if(conflict){r.conflicts++;r.reviewOrders++;return;}
 const state=reportOrderState(t);
 const field={settled:'successfulOrders',pending:'pendingOrders',returned:'returnedOrders',lost:'lostOrders',cancelled:'cancelledOrders',review:'reviewOrders'}[state];r[field]++;
 if(!['settled','pending','review'].includes(state))return;
 r.active++;
 const hpp=reportHpp(t);
 if(!(Number(t.totalHpp)>0||Number(t.totalHPP)>0||t.items?.length&&t.items.every(i=>Number(i.hpp)>0&&Number(i.qty??i.jumlah)>0)))r.missingHpp++;
 r.totalQty+=reportQty(t);r.totalHpp+=hpp;if(state!=='settled')r.pendingHpp+=hpp;
 const gross=reportGross(t);if(gross===null)r.missingPriceOrders++;else r.omzet+=gross;
}
function reportTransactions(rows){
 const r=emptySummary();
 for(const entry of uniqueOrders(rows))addOrder(r,entry);
 return r;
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
 const byBatch=new Map();
 const batchKey=r=>JSON.stringify([reportChannel(r),r.settlementBatchId||'']);
 for(const p of payouts){
  const key=batchKey(p);
  if(!byBatch.has(key))byBatch.set(key,[]);
  byBatch.get(key).push(p);
 }
 const uncovered=settled.filter(t=>!byBatch.get(batchKey(t))?.some(r=>reportIncomeCoverage(t,r)));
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

module.exports={uniqueOrders,emptySummary,addOrder,saleDay,releaseRows,statusKey,reportOrderState,reportDate,reportAmount,reportQty,reportHpp,reportGross,reportTransactions,reportIsActive,reportIsAdsExpense,reportIncome,reportChannel,reportIncomeCoverage,reportExpenseType,reportFinancePeriod,reportDistributionOverlap};
