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
// Old transfer forms saved principal + VAT + bank fee as one amount.
// Accept only an exact reconstruction, never turn an arbitrary expense into credit.
function legacyCredit(e){
 if(e.adKind||e.adPrincipal!=null||!R.reportIsAdsExpense(e)||!platform(e))return null;
 const text=String(e.catatan||'');
 if(/refund|pengembalian|tanpa isi saldo|biaya langsung|pemakaian harian/i.test(text))return null;
 const paid=R.reportAmount(e.jumlah??e.amount??e.nominal);
 const match=text.match(/(?:biaya\s*)?admin(?:\s+bank|\s+transfer)?\s*[:=]?\s*(?:rp\.?\s*)?([\d.]+)/i);
 const fee=R.reportAmount(e.adAdmin??e.adminFee)??(match?Number(match[1].replace(/\./g,'')):/tunai|cash/i.test(text)?0:1000);
 if(!money(paid)||!money(fee)||paid<=fee)return null;
 const base=paid-fee;
 // Confirmed Shopee legacy receipt: 223000 before the separate bank fee.
 // Keep the residual distinct from VAT and the one bank charge.
 if(platform(e)==='shopee'&&base===223000&&fee===1000&&e.adTax==null){
  return {size:200000,vat:22000,fee,other:1000};
 }
 const size=Math.round(base*100/111);
 const vat=Math.round(size*11/100);
 if(size<=0||size+vat!==base||size%1000!==0)return null;
 return {size,vat,fee};
}
function allocateCredit(finance,logs,start,end){
 const pools=new Map(),days=new Map(),used=[],legacy=[],review=[],gaps=[];
 let tax=0,admin=0,other=0,missing=0,invalid=0;
 const pool=(name,store)=>JSON.stringify([name,String(store||'')]);
 for(const e of finance){
  if(!R.reportIsActive(e)||!['pengeluaran','biaya'].includes(e.jenis)||e.excludeFromProfitCalculation||e.isCapitalPartnershipTransfer||e.isProfitDistribution||e.source==='ads_daily_expense'||e.adKind==='pemakaian'||e.adKind==='biaya')continue;
  const date=day(e.tanggal),name=platform(e);
  if(date>end)continue;
  const parsed=legacyCredit(e);
  if(!parsed&&e.adKind!=='saldo'&&!(e.adPrincipal>0&&R.reportIsAdsExpense(e))){
   if(!e.adKind&&e.adPrincipal==null&&R.reportIsAdsExpense(e))review.push({date,platform:name,paid:R.reportAmount(e.jumlah??e.amount??e.nominal)});
   continue;
  }
  const size=parsed?.size??e.adPrincipal,extra=parsed?.other??0;
  const vat=parsed?.vat??e.adTax??Math.round(size*0.11),fee=parsed?.fee??e.adAdmin??1000;
  if(!date||!name||!size||![size,vat,fee].every(money)||R.reportAmount(e.jumlah??e.amount??e.nominal)!==size+vat+fee+extra){invalid++;continue;}
  if(parsed)legacy.push({date,platform:name,...parsed});
  const id=pool(name,e.channelId);
  if(!pools.has(id))pools.set(id,[]);
  pools.get(id).push({date,name,id:String(e.id),time:e.adRecordedAt||0,size,vat,fee,other:extra,n:0});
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
     tax+=part(lot.vat);admin+=part(lot.fee);other+=part(lot.other);
     used.push({date:row.date,platform:lot.name,topup:lot.date,size:lot.size,spend:take,admin:part(lot.fee),tax:part(lot.vat),other:part(lot.other)});
    }
    if(lot.n===lot.size)pos++;
   }
   cursors.set(key,pos);
  }
  if(row.date>=start&&row.left){
   missing+=row.left;
   gaps.push({date:row.date,platform:row.name,store:row.store,amount:row.left});
  }
 }
 return {tax,admin,other,missing,invalid,total:tax+admin+other,used,legacy,review,gaps};
}
module.exports={allocateCredit};
