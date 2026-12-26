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
function legacyAdmin(e){
 const text=String(e.catatan||'');
 const match=text.match(/(?:biaya\s*)?admin(?:\s+bank|\s+transfer)?\s*[:=]?\s*(?:rp\.?\s*)?([\d.]+)/i);
 return R.reportAmount(e.adAdmin??e.adminFee)??(match?Number(match[1].replace(/\./g,'')):/tunai|cash/i.test(text)?0:1000);
}
function legacyCredit(e){
 if(e.adKind||e.adPrincipal!=null||!R.reportIsAdsExpense(e)||!platform(e))return null;
 const text=String(e.catatan||'');
 if(/refund|pengembalian|tanpa isi saldo|biaya langsung|pemakaian harian/i.test(text))return null;
 const paid=R.reportAmount(e.jumlah??e.amount??e.nominal);
 const fee=legacyAdmin(e);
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
function allocateCredit(finance,logs,start,end,records=[],choices=[],report=null){
 // Reuse only confirmed sources from earlier payments. One period can have
 // several beneficiaries; their identical source records must count once.
 const saved=new Map(),confirmed=[],issues=[];
 const remember=(x,locked)=>{
  if(!x||!['shopee','tiktok'].includes(x.platform)||!money(x.size)||!x.size||
    typeof x.date!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(x.date)||x.date>end||
    !Number.isFinite(Date.parse(x.date))||new Date(Date.parse(x.date)).toISOString().slice(0,10)!==x.date||
    !['opening','receipt'].includes(x.kind)){issues.push('Sumber saldo tidak valid.');return;}
  const key=x.kind==='opening'?'opening:'+x.platform:'receipt:'+x.id;
  if(saved.has(key)){
   if(!locked&&JSON.stringify(saved.get(key))!==JSON.stringify(x))issues.push('Sumber saldo sudah digunakan.');
   return;
  }
  saved.set(key,x);
 };
 for(const r of records)if(R.reportIsActive(r)&&r.periodEnd<start){
  for(const x of r.allocationV2?.credit?.sources||[])remember(x,true);
 }
 if(Array.isArray(choices))for(const x of choices)remember(x,false);
 else issues.push('Periksa sumber saldo.');

 const pools=new Map(),days=new Map(),used=[],legacy=[],review=[],gaps=[];
 let tax=0,admin=0,other=0,missing=0,invalid=0;
 const pool=(name,store)=>JSON.stringify([name,String(store||'')]);
 for(const e of finance){
  if(!R.reportIsActive(e)||!['pengeluaran','biaya'].includes(e.jenis)||e.excludeFromProfitCalculation||e.isCapitalPartnershipTransfer||e.isProfitDistribution||e.source==='ads_daily_expense'||e.adKind==='pemakaian'||e.adKind==='biaya')continue;
  const date=day(e.tanggal),name=platform(e);
  if(date>end)continue;
  let parsed=legacyCredit(e);
  const key='receipt:'+e.id;
  const x=saved.get(key);
  if(x&&!parsed&&!e.adKind&&e.adPrincipal==null&&R.reportIsAdsExpense(e)){
   const paid=R.reportAmount(e.jumlah??e.amount??e.nominal);
   const vat=Math.round(x.size*11/100),fee=legacyAdmin(e),other=paid-x.size-vat-fee;
   if(e.id&&x.id===e.id&&name===x.platform&&x.date===date&&paid===x.paid&&money(fee)&&money(other)){
    parsed={size:x.size,vat,fee,other};
    confirmed.push({kind:'receipt',id:e.id,date,platform:name,paid,size:x.size});
    saved.delete(key);
   }
  }
  if(!parsed&&e.adKind!=='saldo'&&!(e.adPrincipal>0&&R.reportIsAdsExpense(e))){
   if(!e.adKind&&e.adPrincipal==null&&R.reportIsAdsExpense(e))review.push({id:e.id,store:e.channelId,date,platform:name,fee:legacyAdmin(e),paid:R.reportAmount(e.jumlah??e.amount??e.nominal)});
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
 for(const x of saved.values()){
  if(x.kind!=='opening'||!money(x.left)||!x.left||x.left>x.size||!money(x.fee)||x.fee>1000000){
   issues.push('Periksa kembali bukti top-up atau saldo awal.');continue;
  }
  const id=pool(x.platform,'');
  if(!pools.has(id))pools.set(id,[]);
  pools.get(id).push({date:x.date,name:x.platform,id:'opening',time:-1,size:x.size,vat:Math.round(x.size*11/100),fee:x.fee,other:0,n:x.size-x.left});
  confirmed.push({kind:'opening',platform:x.platform,date:x.date,size:x.size,left:x.left,fee:x.fee});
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
 // Reprice earlier automatic estimates only when the underlying evidence
 // changes. Multiple beneficiaries share one accounting period.
 const prior=new Map();
 for(const r of records){
  const c=r.allocationV2?.credit;
  if(!R.reportIsActive(r)||!c?.autoVat||r.periodEnd>=start||prior.has(r.periodStart))continue;
  prior.set(r.periodStart,{start:r.periodStart,end:r.periodEnd,charged:c.total+(c.adjustment||0),actual:0,uncovered:0});
 }
 const history=[...prior.values()].sort((a,b)=>a.start.localeCompare(b.start));
 let cursor=0;
 const cursors=new Map();
 for(const row of ordered){
  while(cursor<history.length&&history[cursor].end<row.date)cursor++;
  const past=history[cursor]?.start<=row.date?history[cursor]:null;
  for(const store of [row.store,'']){
   const key=pool(row.name,store),lots=pools.get(key)||[];
   let pos=cursors.get(key)||0;
   while(row.left&&pos<lots.length){
    const lot=lots[pos];
    if(lot.date>row.date)break;
    const before=lot.n,take=Math.min(row.left,lot.size-before);
    lot.n+=take;row.left-=take;
    const part=x=>share(x,lot.n,lot.size)-share(x,before,lot.size);
    if(past)past.actual+=part(lot.vat)+part(lot.fee)+part(lot.other);
    if(row.date>=start){
     tax+=part(lot.vat);admin+=part(lot.fee);other+=part(lot.other);
     used.push({date:row.date,platform:lot.name,topup:lot.date,size:lot.size,spend:take,admin:part(lot.fee),tax:part(lot.vat),other:part(lot.other)});
    }
    if(lot.n===lot.size)pos++;
   }
   cursors.set(key,pos);
  }
  if(past)past.uncovered+=row.left;
  if(row.date>=start&&row.left){
   missing+=row.left;
   gaps.push({date:row.date,platform:row.name,store:row.store,amount:row.left});
  }
 }
 // Apply the configured 11% once on the uncovered amount. Never invent
 // an opening credit or consume a later deposit to pay an earlier spend.
 const vat11=n=>Number((BigInt(n)*11n+50n)/100n);
 const estimatedTax=vat11(missing);
 if(report)report.balance=Array.from(pools.values()).reduce((n,lots)=>n+lots.reduce((s,lot)=>s+lot.size-lot.n,0),0);
 tax+=estimatedTax;
 const adjustment=history.reduce((v,h)=>v+h.actual+vat11(h.uncovered)-h.charged,0);
 return {autoVat:true,estimatedTax,adjustment,sources:confirmed,issues,tax,admin,other,missing,invalid:invalid+issues.length,total:tax+admin+other,used,legacy,review,gaps};
}
module.exports={allocateCredit};
