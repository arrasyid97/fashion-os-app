'use strict';
function summary(cuts,sewing,from,to){
 const range=d=>!!d&&d>=from&&d<=to;
 const modelMap=new Map(),jobs=[],fees=new Map();
 const group=x=>{
  const key=JSON.stringify([x.model,x.color,x.size]);
  if(!modelMap.has(key))modelMap.set(key,{key,label:[x.model,x.color,x.size].filter(Boolean).join(' · '),main:0,panel:0,sent:0,open:0,good:0,reject:0,cut:0,labor:0,unknown:0});
  return modelMap.get(key);
 };
 const add=(x,kind,amount,day)=>{
  const role=kind==='cut'?'Potong kain':x.serviceType==='pemaklun'?'Maklun':'Jahit';
  const key=JSON.stringify([role,x.workerId||'',x.worker||'']);
  if(!fees.has(key))fees.set(key,{key,kind,role,worker:x.worker||'',workerId:x.workerId||'',total:0,paid:0,due:0,unknown:0,unpaid:[],dates:new Set()});
  const f=fees.get(key);
  if(amount==null){f.unknown++;return;}
  f.total+=amount;
  if(x.paid){f.paid+=x.paid.amount;f.dates.add(x.paid.date);}
  else if(amount>0){f.due+=amount;f.unpaid.push({id:x.id,amount,day});}
 };
 for(const x of cuts){
  if(!range(x.date))continue;
  const m=group(x);
  if(x.role==='panel'){m.panel+=x.qty;continue;}
  m.main+=x.qty;
  const price=x.cutRate==null?null:x.qty*x.cutRate;
  if(price==null)m.unknown++;else m.cut+=price;
  add(x,'cut',price,x.date);
 }
 for(const x of sewing){
  const open=x.status==='reserved',done=x.status==='finished'&&range(x.finishedDate);
  if(!open&&!done&&!range(x.workDate))continue;
  const m=group(x);
  if(range(x.workDate))m.sent+=x.qty;
  if(open)m.open+=x.qty;
  if(done){
   m.good+=x.good||0;m.reject+=x.reject||0;
   if(x.labor==null)m.unknown++;else m.labor+=x.labor;
   add(x,'sew',x.labor,x.finishedDate);
  }
  if(open||done)jobs.push({...x,label:m.label,open});
 }
 const totals={cut:0,sew:0,paid:0,due:0,unknown:0,open:0,good:0,reject:0,estimate:0,missingRate:0};
 for(const f of fees.values()){
  totals[f.kind]+=f.total;totals.paid+=f.paid;totals.due+=f.due;totals.unknown+=f.unknown;
 }
 for(const j of jobs)if(j.open){
  totals.open+=j.qty;
  if(j.suggestedLaborRate==null)totals.missingRate++;else totals.estimate+=j.qty*j.suggestedLaborRate;
 }
 for(const m of modelMap.values()){totals.good+=m.good;totals.reject+=m.reject;}
 return {totals,fees:[...fees.values()],models:[...modelMap.values()].sort((a,b)=>b.open-a.open||b.good-a.good),jobs:jobs.sort((a,b)=>Number(b.open)-Number(a.open)||String(b.finishedDate||b.workDate).localeCompare(String(a.finishedDate||a.workDate)))};
}
module.exports={summary};
