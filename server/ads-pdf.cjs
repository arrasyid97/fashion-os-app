'use strict';
// Share the workbook's summary, evaluation and daily rows without loading SheetJS.
const num=n=>Number.isFinite(n)?Math.round(n).toLocaleString('id-ID'):'—';
const rp=n=>Number.isFinite(n)?'Rp'+num(n):'—';
const ratio=n=>Number.isFinite(n)?n.toFixed(2).replace('.',',')+'×':'—';
const date=d=>new Date(d+'T00:00:00Z').toLocaleDateString('id-ID',{day:'numeric',month:'short',year:'numeric',timeZone:'UTC'});
const clean=v=>String(v??'').replace(/≥/g,'>=').replace(/≤/g,'<=').replace(/→/g,' ke ').replace(/[^\x20-\xff–—•]/gu,' ').replace(/\s+/g,' ').trim();
const ink='#14273D',muted='#475E73',teal='#006C62',pale='#F0F5F8',white='#FFFFFF';
function renderAdsPdf(PDF,{summaryRows,evaluations,dailyRows,performance,until}){
 const s=summaryRows[0],e=evaluations[0];
 if(summaryRows.length!==1||!e||!dailyRows.length)throw Error('Pilih satu toko dan model aktif dengan satu catatan per tanggal.');
 const doc=new PDF({unit:'pt',format:[360,650],compress:true,putOnlyUsedFonts:true});
 doc.setProperties({title:'Fashion OS - '+s[2]+' - '+until});
 function box(x,y,w,h,color,r=10){
  doc.setFillColor(color).roundedRect(x,y,w,h,r,r,'F');
 }
 function font(size,bold){
  doc.setFont('helvetica',bold?'bold':'normal').setFontSize(size);
 }
 function text(value,x,y,size=13,color=ink,bold=false,width=320,right=false){
  let str=clean(value);
  font(size,bold);
  while(size>10&&doc.getTextWidth(str)>width)font(--size,bold);
  if(doc.getTextWidth(str)>width){
   while(str.length&&doc.getTextWidth(str+'...')>width)str=str.slice(0,-1);
   str+='...';
  }
  doc.setTextColor(color).text(str,x,y,{align:right?'right':'left'});
 }
 function header(title,first=false){
  if(!first)doc.addPage();
  text('FASHION OS    /    '+s[0].toUpperCase(),18,26,11,teal,true,180);
  text(date(until),342,26,11,muted,false,135,true);
  text(title,18,56,23,ink,true);
  text(s[2]+'  ·  '+s[1],18,77,13,muted,true);
 }
 header('Performa iklan',true);
 box(18,92,324,121,ink);
 text('ROAS setelah biaya',32,116,13,white,true);
 text(ratio(s[15]),32,158,34,'#80EFCE',true,290);
 text(date(s[3])+' – '+date(until),32,181,13,white,true);
 text(s[5]+' hari tercatat  ·  '+s[6],32,200,12,white,false,294);
 const metrics=[['Omzet terkirim',rp(s[14])],['Total biaya iklan',rp(s[7])],['Pesanan',num(s[12])],['Terjual',num(s[13])+' pcs'],['Klik',num(s[9])],['Biaya per klik',rp(s[10])]];
 metrics.forEach(([label,value],i)=>{
  const x=18+i%2*166,y=224+Math.floor(i/2)*73;
  box(x,y,158,65,pale);
  text(label,x+12,y+23,12,muted);
  text(value,x+12,y+49,18,ink,true,135);
 });
 text('Status pencairan',18,464,15,ink,true);
 text(num(s[18])+' pcs cair',18,488,13,teal,true,150);
 text(num(s[17])+' pcs belum cair',342,488,13,muted,true,166,true);
 box(18,500,324,7,'#DCE6EC',3);
 if(s[18]>0&&s[13]>0)doc.setFillColor(teal).rect(18,500,324*s[18]/s[13],7,'F');
 font(12,false);
 const note='ROAS = omzet terkirim termasuk organik ÷ total biaya. Biaya mencakup pemakaian, PPN 11% dan estimasi admin 1%. Hanya hari yang diisi.'+
  (dailyRows.some(r=>/Duplikat|Perlu diperiksa|belum lengkap|Hari berjalan/.test(r[4]))?' Angka sementara. Lihat status harian.':'');
 doc.setTextColor(muted).text(doc.splitTextToSize(note,321),18,532,{lineHeightFactor:1.35});
 header('Evaluasi iklan');
 let y=104;
 function reserve(h){
  if(y+h>612){header('Evaluasi lanjutan');y=104;}
 }
 function paragraph(label,value){
  if(!value)return;
  font(14,false);
  const lines=doc.splitTextToSize(clean(value),316);
  reserve(Math.min(500,40+lines.length*19));
  text(label,18,y,12,teal,true);y+=21;
  for(const line of lines){reserve(5);text(line,18,y,14);y+=19;}
  y+=14;
 }
 paragraph('Rincian total biaya iklan','Pemakaian '+rp(s[19])+' · PPN '+rp(s[20])+' · Estimasi admin '+rp(s[21]));
 paragraph('Saran Fashion OS',e[6]);
 paragraph('Alasan',e[7]);
 paragraph('Langkah berikutnya',e[8]);
 paragraph('Setelan saat evaluasi','Target '+ratio(e[10])+'  ·  Impas '+ratio(e[11])+(e[9]?'  ·  Akselerasi '+e[9]:''));
 if(performance.length){
  reserve(70+performance.length*34);
  text('ROAS per periode',18,y,15,ink,true);y+=25;
  const cols=[18,151,243,338];
  const row=(cells,bold)=>cells.forEach((v,i)=>text(v,cols[i],y,12,bold?muted:ink,!bold,i?78:80,!!i));
  row(['Periode','Hari valid','Reguler','Event'],true);y+=25;
  for(const p of performance){row([p[4]+' hari',p[5]+'/'+p[4],ratio(p[9]),ratio(p[13])]);y+=34;}
 }
 paragraph('Catatan event',e[20]);
 if(e[21])paragraph('Tinjau kembali',date(e[21]));
 // Keep complete days together, even with long status messages.
 y=650;
 for(const r of [...dailyRows].reverse()){
  font(12,false);
  const lines=doc.splitTextToSize(clean(r[4]),296);
  const h=108+lines.length*15;
  if(y+h>614){header('Rincian harian');y=92;}
  box(18,y,324,h,pale);
  text(date(r[3]),30,y+22,14,ink,true,152);
  text('ROAS  '+ratio(r[14]),330,y+22,14,teal,true,144,true);
  text('Omzet  '+rp(r[13]),30,y+45,13,ink,true,149);
  text('Iklan  '+rp(r[5]),330,y+45,13,ink,true,148,true);
  text(num(r[11])+' pesanan  ·  '+num(r[12])+' pcs  ·  '+num(r[7])+' klik',30,y+65,13,ink,false,298);
  text('CPC '+rp(r[8])+'  ·  Target '+ratio(r[27])+'  ·  Impas '+ratio(r[28]),30,y+84,12,muted,false,298);
  lines.forEach((line,i)=>text(line,30,y+104+i*15,12,muted,false,300));
  y+=h+9;
 }
 const pages=doc.getNumberOfPages();
 for(let i=1;i<=pages;i++){
  doc.setPage(i);
  doc.setDrawColor('#DCE6EC').line(18,620,342,620);
  text('Pendataan Iklan',18,639,11,muted);
  text(i+' / '+pages,342,639,11,muted,true,120,true);
 }
 return doc;
}
module.exports={renderAdsPdf};
