const {dayKey}=require('./shopee-ads.cjs');
const text=v=>String(v??'').trim();
const norm=v=>text(v).normalize('NFKC').toLowerCase().replace(/\s+/g,' ');
const status=v=>norm(v).replace(/[^a-z0-9]/g,'');
const platformOf=v=>/shopee/i.test(v||'')?'shopee':/tiktok|tokopedia/i.test(v||'')?'tiktok':'';
const num=v=>typeof v==='number'&&Number.isFinite(v)?v:null;
const validMoney=v=>Number.isSafeInteger(v)&&v>=0;
const inactive=t=>t.deleted===true||t.isDeleted===true||['deleted','dihapus','void','nonaktif'].includes(status(t.status));
const outcomes=t=>[t.status,t.statusPencairan,t.statusDataMarketplace,t.orderOutcome].map(status);
const returned=t=>t.returnCompleted===true||outcomes(t).some(v=>['retur','returpengembalian','dikembalikan','pengembalian','returned','baranghilang','hilang','lost','dibatalkan','batal','cancelled','canceled'].includes(v));
const confirmed=t=>t.konfirmasiSuksesCairManual===true||outcomes(t).some(v=>['sudahcair','idsuksesterkonfirmasi','cocok'].includes(v));
const dateSpan=(start,end)=>Math.round((Date.parse(end+'T00:00:00Z')-Date.parse(start+'T00:00:00Z'))/86400000)+1;
const key=(...parts)=>JSON.stringify(parts);
const fail=(message,status=400)=>{throw Object.assign(Error(message),{status});};
function aggregate({settings,transactions,logs,reports,expenses,start,end,today}){
 const days=dateSpan(start,end);
 const inRange=d=>!!d&&d>=start&&d<=end;
 const models=[...new Set((settings.modelProduk||[]).map(m=>text(m.namaModel)).filter(Boolean))];
 const modelById=new Map((settings.modelProduk||[]).map(m=>[text(m.id),text(m.namaModel)]));
 const modelByName=new Map(models.map(m=>[norm(m),m]));
 const modelName=i=>modelById.get(text(i.model_id||i.modelId||i.modelProdukId))||modelByName.get(norm(i.namaModel||i.nama||i.modelName))||text(i.namaModel||i.nama||i.modelName)||'Model belum dikenali';
 const channels=new Map((settings.marketplaces||[]).map(c=>[text(c.id),{id:text(c.id),name:text(c.name),platform:platformOf(c.name)}]).filter(([,c])=>c.id&&c.platform));
 const getChannel=(channelId,platform,name)=>{const cid=text(channelId);if(!cid)return null;let c=channels.get(cid);if(!c){const p=platformOf(platform)||platformOf(name);if(!p)return null;c={id:cid,name:text(name)||cid,platform:p};channels.set(cid,c);}return c;};
 const rows=new Map(),reportByOrder=new Map(),groups=new Map();
 function row(c,m){
   m=modelByName.get(norm(m))||text(m)||'Model belum dikenali';
   const k=key(c.id,m);
   if(!rows.has(k))rows.set(k,{id:k,channelId:c.id,channel:c.name,platform:c.platform,model:m,qty:0,orders:0,settledQty:0,pendingQty:0,omzet:0,hpp:0,net:0,spend:0,postedSpend:0,loggedDays:new Set(),missingPrice:0,missingHpp:0,missingIncome:0,proxyDate:0,proxyPrice:0,returned:0,duplicate:0,invalidLog:0,unpostedDays:0,postingMismatch:0,logs:new Map(),posted:new Map()});
   return rows.get(k);
 }
 for(const r of reports){
   if(!r.channelId||!r.orderId)continue;
   const k=key(text(r.channelId),text(r.orderId).toUpperCase());
   if(!reportByOrder.has(k))reportByOrder.set(k,[]);
   reportByOrder.get(k).push(r);
 }
 for(const t of transactions){
   if(inactive(t)||!text(t.marketplaceOrderId))continue;
   const c=getChannel(t.channelId,t.platform,t.channel);if(!c)continue;
   const k=key(c.id,text(t.marketplaceOrderId).toUpperCase());
   if(!groups.has(k))groups.set(k,[]);
   groups.get(k).push(t);
 }
 for(const [k,ts] of groups){
   const t=ts[0],c=channels.get(text(t.channelId)),rs=reportByOrder.get(k)||[];
   const fromReport=rs.length&&rs.every(r=>r.date===rs[0].date)?dayKey(rs[0].date):'';
   const orderDate=dayKey(t.tanggalPesanan)||fromReport;
   const date=orderDate||dayKey(t.tanggalTerkirim||t.tanggal);
   if(!inRange(date))continue;
   if(ts.length!==1){
     for(const m of new Set(ts.flatMap(x=>(x.items||[]).map(modelName))))row(c,m).duplicate++;
     continue;
   }
   const items=t.items||[],parts=new Map();
   for(const i of items){const m=modelName(i);if(!parts.has(m))parts.set(m,[]);parts.get(m).push(i);}
   if(!parts.size){row(c,'Model belum dikenali').missingHpp++;continue;}
   if(returned(t)){for(const m of parts.keys())row(c,m).returned++;continue;}
   let incomeByModel=null;
   const payout=confirmed(t)?(validMoney(t.totalDanaDilepasRincian)?t.totalDanaDilepasRincian:validMoney(t.penghasilanBersihMarketplace)?t.penghasilanBersihMarketplace:null):null;
   if(rs.length){
     const valid=rs.every(r=>num(r.net)!==null&&num(r.topup??0)!==null);
     const total=rs.reduce((n,r)=>n+(num(r.net)||0),0);
     if(valid&&(payout===null||payout===total)){
       if(parts.size===1)incomeByModel=new Map([[parts.keys().next().value,rs.reduce((n,r)=>n+r.net-(r.topup??0),0)]]);
       else{
         const sums=new Map();let ok=true;
         for(const r of rs){
           const detail=r.parts||[];
           if(!detail.length||detail.some(p=>num(p.net)===null||num(p.topup??0)===null)||detail.reduce((n,p)=>n+p.net,0)!==r.net||detail.reduce((n,p)=>n+(p.topup??0),0)!==(r.topup??0)){ok=false;break;}
           for(const p of detail){
             const matched=items.filter(i=>p.skuId&&i.platformSkuId===p.skuId||p.productId&&i.platformProductId===p.productId);
             const names=[...new Set(matched.map(modelName))];
             if(names.length!==1){ok=false;break;}
             sums.set(names[0],(sums.get(names[0])||0)+p.net-(p.topup??0));
           }
           if(!ok)break;
         }
         if(ok&&[...parts.keys()].every(m=>sums.has(m)))incomeByModel=sums;
       }
     }
   }else if(payout!==null){
     if(parts.size===1)incomeByModel=new Map([[parts.keys().next().value,payout]]);
     else if(Array.isArray(t.rincianPelepasanDana)&&t.rincianPelepasanDana.length){
       const sums=new Map();let ok=true;
       for(const d of t.rincianPelepasanDana){
         const matched=items.filter(i=>d.productId&&text(i.docId||i.productId||i.id)===text(d.productId));
         const names=[...new Set(matched.map(modelName))];
         if(names.length!==1||!validMoney(d.net)){ok=false;break;}
         sums.set(names[0],(sums.get(names[0])||0)+d.net);
       }
       if(ok&&[...parts.keys()].every(m=>sums.has(m))&&[...sums.values()].reduce((n,v)=>n+v,0)===payout)incomeByModel=sums;
     }
   }
   for(const [m,selected] of parts){
     const r=row(c,m);r.orders++;
     const qty=selected.reduce((n,i)=>n+(Number.isSafeInteger(i.qty)&&i.qty>0?i.qty:0),0);
     r.qty+=qty;
     if(!orderDate)r.proxyDate++;
     if(t.omzetSource==='master_price_snapshot')r.proxyPrice++;
     for(const i of selected){
       if(validMoney(i.omzetProduk))r.omzet+=i.omzetProduk;else r.missingPrice++;
       if(validMoney(i.hpp)&&i.hpp>0&&Number.isSafeInteger(i.qty)&&i.qty>0)r.hpp+=i.hpp*i.qty;else r.missingHpp++;
     }
     if(incomeByModel?.has(m)){r.net+=incomeByModel.get(m);r.settledQty+=qty;}
     else{r.missingIncome++;r.pendingQty+=qty;}
   }
 }
 for(const l of logs){
   const d=dayKey(l.date);if(!inRange(d))continue;
   const c=getChannel(l.channelId,l.platform,l.channel);if(!c)continue;
   const r=row(c,l.model);
   if(!validMoney(l.spend)||r.logs.has(d)){r.invalidLog++;continue;}
   r.logs.set(d,l.spend);r.loggedDays.add(d);r.spend+=l.spend;
 }
 for(const e of expenses){
   if(e.source!=='ads_daily_expense'||inactive(e)||!['pengeluaran','biaya'].includes(e.jenis))continue;
   const d=dayKey(e.adsDate||e.tanggal);if(!inRange(d))continue;
   const c=getChannel(e.channelId,e.platform,e.channel);if(!c)continue;
   const r=row(c,e.model),v=e.jumlah??e.amount;
   if(!validMoney(v)||r.posted.has(d)){r.postingMismatch++;continue;}
   r.posted.set(d,v);r.postedSpend+=v;
 }
 for(const c of channels.values())for(const m of models)row(c,m);
 return [...rows.values()].map(r=>{
   const active=!!(r.orders||r.loggedDays.size||r.returned||r.duplicate||r.missingHpp||r.invalidLog||r.posted.size||r.postingMismatch);
   for(const [d,v] of r.logs){if(v>0&&!r.posted.has(d))r.unpostedDays++;else if(r.posted.has(d)&&r.posted.get(d)!==v)r.postingMismatch++;}
   for(const d of r.posted.keys())if(!r.logs.has(d))r.postingMismatch++;
   const loggedDays=r.loggedDays.size;
   const missingDays=active?Math.max(0,days-loggedDays):0;
   const incomplete=active&&(missingDays>0||r.missingIncome>0||r.missingHpp>0||r.proxyDate>0||r.returned>0||r.duplicate>0||r.invalidLog>0||end>=today);
   const profit=active&&!incomplete?r.net-r.hpp-r.spend:null;
   const {logs,posted,loggedDays:ignored,...out}=r;
   return {...out,active,loggedDays,days,missingDays,profit,status:!active?'empty':incomplete?'incomplete':profit>0?'profit':profit<0?'loss':'break_even'};
 }).sort((a,b)=>a.model.localeCompare(b.model,'id')||a.channel.localeCompare(b.channel,'id'));
}
async function adsProfitMonitor({db,userId,input}){
 const start=dayKey(input.start),end=dayKey(input.end),today=dayKey(new Date());
 if(!start||!end||start>end||end>today||dateSpan(start,end)>366)fail('Pilih periode valid maksimal 366 hari dan tidak melebihi hari ini.');
 const root=db.collection('settings').doc(userId);
 const [setting,tx,expense,...others]=await Promise.all([
 root.get(),db.collection('transactions').where('userId','==',userId).get(),db.collection('keuangan').where('userId','==',userId).get(),
 ...['shopee','tiktok'].flatMap(p=>[root.collection(p+'_ads_daily').where('date','>=',start).where('date','<=',end).get(),root.collection(p+'_ads_income').get()])
 ]);
 const logs=[...others[0].docs.map(d=>({...d.data(),platform:'shopee'})),...others[2].docs.map(d=>({...d.data(),platform:'tiktok'}))];
 const reports=[...others[1].docs.map(d=>d.data()),...others[3].docs.map(d=>d.data())];
 const rows=aggregate({settings:setting.data()||{},transactions:tx.docs.map(d=>d.data()),logs,reports,expenses:expense.docs.map(d=>d.data()),start,end,today});
 return {rows,start,end,today};
}
module.exports={adsProfitMonitor,aggregate};
