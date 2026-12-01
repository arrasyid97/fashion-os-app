export function statusKey(v){return String(v??'').trim().toLowerCase().replace(/[^a-z0-9]/g,'');}

export function reportOrderState(t){
 const keys=[t.status,t.statusPencairan,t.statusDataMarketplace,t.orderOutcome].map(statusKey);
 if(t.deleted===true||t.isDeleted===true||keys.some(k=>['deleted','dihapus','void','nonaktif'].includes(k)))return 'inactive';
 if(keys.some(k=>['baranghilang','hilang','lost'].includes(k)))return 'lost';
 if(keys.some(k=>['dibatalkan','batal','cancelled','canceled'].includes(k)))return 'cancelled';
 if(t.returnCompleted===true||keys.some(k=>['retur','returpengembalian','dikembalikan','pengembalian','returned'].includes(k)))return 'returned';
 if(t.konfirmasiSuksesCairManual===true||keys.some(k=>['sudahcair','idsuksesterkonfirmasi','cocok'].includes(k)))return 'settled';
 if(keys.some(k=>['selisih','duplikat','duplicate','mismatch'].includes(k)))return 'review';
 return 'pending';
}

export function reportDate(v){
 if(!v)return '';
 if(v?.toDate)v=v.toDate(); else if(v?.seconds!==undefined)v=new Date(v.seconds*1000);
 if(typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v))return v;
 const d=v instanceof Date?v:new Date(v);if(!Number.isFinite(d.getTime()))return '';
 const p=Object.fromEntries(new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Jakarta',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(d).map(x=>[x.type,x.value]));
 return p.year+'-'+p.month+'-'+p.day;
}

export function reportAmount(v){return v!==null&&v!==undefined&&v!==''&&Number.isFinite(Number(v))?Number(v):null;}

export function reportQty(t){return (t.items||[]).reduce((n,i)=>n+(reportAmount(i.qty??i.jumlah)||0),0);}

export function reportHpp(t){return reportAmount(t.totalHpp)??(t.items||[]).reduce((n,i)=>n+(reportAmount(i.hpp)||0)*(reportAmount(i.qty??i.jumlah)||0),0);}

export function reportGross(t){
 const items=t.items||[];if(!items.length||items.some(i=>reportAmount(i.omzetProduk)===null))return null;
 return items.reduce((n,i)=>n+reportAmount(i.omzetProduk),0);
}

export function reportTransactions(rows){
 const r={totalOrders:0,totalQty:0,totalHpp:0,successfulOrders:0,pendingOrders:0,returnedOrders:0,lostOrders:0,cancelledOrders:0,reviewOrders:0,omzet:0,missingPriceOrders:0,pendingHpp:0};
 for(const t of rows){const state=reportOrderState(t);if(state==='inactive')continue;r.totalOrders++;
 const field={settled:'successfulOrders',pending:'pendingOrders',returned:'returnedOrders',lost:'lostOrders',cancelled:'cancelledOrders',review:'reviewOrders'}[state];r[field]++;
 if(!['settled','pending','review'].includes(state))continue;
 r.totalQty+=reportQty(t);r.totalHpp+=reportHpp(t);if(state==='pending'||state==='review')r.pendingHpp+=reportHpp(t);
 const gross=reportGross(t);if(gross===null)r.missingPriceOrders++;else r.omzet+=gross;
 }return r;
}

export function reportIsActive(record){return !record.deleted&&!record.isDeleted&&!['deleted','dihapus','void','nonaktif'].includes(statusKey(record.status));}

export function reportIsAdsExpense(record){return /(^|[^a-z])(iklan|advertising|ads)([^a-z]|$)/i.test(String(record.kategori||record.tipe||''));}

export function reportIncome(t){return reportAmount(t.totalDanaDilepasRincian)??reportAmount(t.penghasilanBersihMarketplace);}

export function reportChannel(t){return String(t.channelId||t.channel||'').trim().toLowerCase();}

export function reportIncomeCoverage(t,record){
 if(reportChannel(t)!==reportChannel(record)||!reportChannel(t))return false;
 const day=reportDate(t.tanggalPencairan||t.tanggalTerkirim||t.tanggal||t.createdAt);
 const start=reportDate(record.periodeMulai),end=reportDate(record.periodeSelesai||record.tanggal);
 return !!day&&!!end&&(start?day>=start&&day<=end:day.slice(0,7)===end.slice(0,7));
}
