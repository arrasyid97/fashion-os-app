async function reportAdsSummary({db,userId,input}){
 const year=Number(input.year);
 if(!Number.isInteger(year)||year<2000||year>2100)throw Object.assign(Error('Tahun laporan tidak valid.'),{status:400});
 const months=Array.from({length:12},()=>({shopee:0,tiktok:0,shopeeCount:0,tiktokCount:0}));
 const root=db.collection('settings').doc(userId);
 await Promise.all(['shopee','tiktok'].map(async platform=>{
  const snapshot=await root.collection(platform+'_ads_daily').where('date','>=',year+'-01-01').where('date','<=',year+'-12-31').get();
  snapshot.forEach(doc=>{
   const row=doc.data(),date=String(row.date||''),value=row.spend;
   if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||date.slice(0,4)!==String(year)||typeof value!=='number'||!Number.isFinite(value)||value<0)return;
   const month=months[Number(date.slice(5,7))-1];if(!month)return;
   month[platform]+=value;month[platform+'Count']++;
  });
 }));
 return {months};
}
module.exports={reportAdsSummary};
