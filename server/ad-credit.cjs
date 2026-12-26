'use strict';
const R=require('./reporting-core.cjs');
const day=R.reportDate;
const money=n=>Number.isSafeInteger(n)&&n>=0;
const platform=e=>{
 const label=String(e.platform||e.kategori||e.tipe||'');
 return /shopee/i.test(label)?'shopee':/tik\s*tok|tokopedia/i.test(label)?'tiktok':'';
};
// Round cumulative portions, not individual daily payments. The final portion
// consumes exactly the remaining rupiah, even across monthly boundaries.
const share=(fee,n,size)=>Number((BigInt(fee)*BigInt(n)+BigInt(size)/2n)/BigInt(size));
function allocateCredit(finance,logs,start,end){
 const pools=new Map(),days=new Map(),used=[];
 let tax=0,admin=0,missing=0,invalid=0;
 const pool=(name,store)=>JSON.stringify([name,String(store||'')]);
 for(const e of finance){
  if(!R.reportIsActive(e)||!['pengeluaran','biaya'].includes(e.jenis)||e.excludeFromProfitCalculation||e.isCapitalPartnershipTransfer||e.isProfitDistribution||e.source==='ads_daily_expense'||e.adKind==='pemakaian'||e.adKind==='biaya')continue;
  if(e.adKind!=='saldo'&&!(e.adPrincipal>0&&R.reportIsAdsExpense(e)))continue;
  const date=day(e.tanggal),name=platform(e),size=e.adPrincipal;
  if(date>end)continue;
  const vat=e.adTax??Math.round(size*0.11),fee=e.adAdmin??1000;
  if(!date||!name||!size||![size,vat,fee].every(money)||R.reportAmount(e.jumlah??e.amount??e.nominal)!==size+vat+fee){invalid++;continue;}
  const id=pool(name,e.channelId);
  if(!pools.has(id))pools.set(id,[]);
  pools.get(id).push({date,name,id:String(e.id),time:e.adRecordedAt||0,size,vat,fee,n:0});
 }
 for(const lots of pools.values())lots.sort((a,b)=>a.date.localeCompare(b.date)||a.time-b.time||a.id.localeCompare(b.id));
 for(const a of logs){
  const date=day(a.date),name=platform(a);
  if(!R.reportIsActive(a)||!date||date>end||!name||!money(a.spend)||!a.spend)continue;
  const key=JSON.stringify([date,name,a.channelId]);
  if(!days.has(key))days.set(key,{date,name,store:a.channelId,left:0});
  days.get(key).left+=a.spend;
 }
 const ordered=[...days.values()].sort((a,b)=>a.date.localeCompare(b.date)||String(a.store).localeCompare(String(b.store)));
 const cursors=new Map();
 for(const row of ordered){
  for(const store of [row.store,'']){
   const key=pool(row.name,store),lots=pools.get(key)||[];
   let pos=cursors.get(key)||0;
   while(row.left&&pos<lots.length){
    const lot=lots[pos];
    if(lot.date>row.date)break;
    const before=lot.n,take=Math.min(row.left,lot.size-before);
    lot.n+=take;row.left-=take;
    if(row.date>=start){
     const part=x=>share(x,lot.n,lot.size)-share(x,before,lot.size);
     tax+=part(lot.vat);admin+=part(lot.fee);
     used.push({date:row.date,platform:lot.name,topup:lot.date,size:lot.size,spend:take,admin:part(lot.fee),tax:part(lot.vat)});
    }
    if(lot.n===lot.size)pos++;
   }
   cursors.set(key,pos);
  }
  if(row.date>=start)missing+=row.left;
 }
 return {tax,admin,missing,invalid,total:tax+admin,used};
}
module.exports={allocateCredit};
