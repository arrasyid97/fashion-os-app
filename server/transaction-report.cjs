'use strict';
const R=require('./reporting-core.cjs');
const shop=t=>String(t.channelId||t.channel||'').trim();
const release=t=>R.reportDate(t.tanggalPencairan||t.tanggalTerkirim||t.tanggal||t.createdAt);
function index(rows,stores){
 const names=new Map(stores.map(c=>[String(c.id),c.name])),channels=new Map(),years=new Set();
 const entries=R.uniqueOrders(rows);
 for(const e of entries){
  const t=e.t;
  e.day=R.saleDay(t);e.id=shop(t)||'__unknown';e.name=names.get(e.id)||t.channel||shop(t)||'Tanpa toko';
  e.state=R.reportOrderState(t);e.release=e.state==='settled'?release(t):'';
  channels.set(e.id,e.name);
  if(e.day)years.add(Number(e.day.slice(0,4)));
  if(e.release)years.add(Number(e.release.slice(0,4)));
 }
 return {entries,years:[...years],channels:[...channels]};
}
function analyze(data,finance,year,channel,today){
 const shops=new Map(),models=new Map(),variants=new Map(),issues=[],months=Array.from({length:12},()=>R.emptySummary());
 const total=R.emptySummary(),december=R.emptySummary(),previous=R.emptySummary(),paid=[],buckets=new Map();
 function bucket(day,id){
  const key=JSON.stringify([day.slice(0,7),id]);
  if(!buckets.has(key))buckets.set(key,{start:day.slice(0,7)+'-01',paid:[],records:[],receipts:0});
  return buckets.get(key);
 }
 const end=year===Number(today.slice(0,4))?today:year+'-12-31';
 const before=(year-1)+end.slice(4);
 let receipts=0,missing=0,unplaced=0,conflicts=0;
 for(const e of data.entries){
  if(channel&&channel!==e.id)continue;
  const {t,day,state}=e;
  if(!day||!months[Number(day.slice(5,7))-1])unplaced++;
  if(e.conflict&&e.dates.some(d=>d>=year+'-01-01'&&d<=end))conflicts++;
  if(!e.conflict&&e.release>=year+'-01-01'&&e.release<=end){
   paid.push(t);
   const group=bucket(e.release,e.id);
   group.paid.push(t);
   const amount=R.reportIncome(t);
   if(amount==null||!t.tanggalPencairan)missing++;
   receipts+=amount??0;group.receipts+=amount??0;
  }
  if(day.startsWith((year-1)+"-12-"))R.addOrder(december,e);
  if(day>=(year-1)+'-01-01'&&day<=before)R.addOrder(previous,e);
  if(!day||day<year+'-01-01'||day>end)continue;
  const month=months[Number(day.slice(5,7))-1];if(!month)continue;
  if(!shops.has(e.id))shops.set(e.id,{...R.emptySummary(),name:e.name,id:e.id});
  for(const summary of [total,month,shops.get(e.id)])R.addOrder(summary,e);
  if(e.copies||state==='review')issues.push({name:e.name,day,id:t.marketplaceOrderId||t.id,reason:e.conflict?'Isi berbeda · nilai dikecualikan':e.copies?e.copies+' salinan diabaikan':'Status berbeda'});
  if(e.conflict||!['pending','settled','review'].includes(state))continue;
  for(const item of t.items||[]){
   const name=item.nama||item.product_name||item.sku||'Tanpa model';
   const qty=Number(item.qty??item.jumlah)||0;
   const variant=[name,item.warna||item.color,item.ukuran||item.varian||item.variant].filter(Boolean).join(' · ');
   for(const [map,key] of [[models,name],[variants,variant]])map.set(key,(map.get(key)||0)+qty);
  }
 }
 const deductions=finance.filter(r=>r.sumber==='marketplace_adjustment'&&r.jenis==='pengeluaran'&&R.reportIsActive(r)&&(!channel||shop(r)===channel)&&R.reportDate(r.tanggal)>=year+'-01-01'&&R.reportDate(r.tanggal)<=end).reduce((n,r)=>n+Number(r.jumlah||0),0);
 const relevant=finance.filter(r=>r.isMarketplaceIncomeReport&&(!channel||(shop(r)||'__unknown')===channel));
 for(const r of R.releaseRows(relevant.filter(R.reportIsActive))){
  const day=R.reportDate(r.periodeSelesai||r.tanggal);
  if(day>=year+'-01-01'&&day<=end)bucket(day,shop(r)||'__unknown').records.push({...r,releaseBreakdown:[]});
 }
 let book=0;
 const differences=[];
 for(const [key,b] of buckets){
  const value=R.reportFinancePeriod(b.paid,b.records,b.start,end).payoutAmount;
  book+=value;
  if(value!==b.receipts){
   const [month,id]=JSON.parse(key);
   differences.push({month,name:data.channels.find(c=>c[0]===id)?.[1]||id,delta:value-b.receipts});
  }
 }
 const rank=m=>[...m].sort((a,b)=>b[1]-a[1]).slice(0,10);
 return {total,december,previous,months,shops:[...shops.values()].sort((a,b)=>b.omzet-a.omzet),models:rank(models),variants:rank(variants),issues,unplaced,
  reconciliation:{deductions,receipts,book,missing,conflicts,count:paid.length,delta:book-receipts,differences}};
}
module.exports={index,analyze};
