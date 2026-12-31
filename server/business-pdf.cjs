'use strict';
const navy='#14273D',muted='#465D74',teal='#006C62',pale='#EFF5F8';
const clean=v=>String(v??'').replace(/[\u2010-\u2012\u2212]/g,'-').replace(/[^\x20-\xff–—•]/gu,' ').replace(/\s+/g,' ').trim();
function render(PDF,report,stamp){
 const {title,scope,metrics,note,sections}=report;
 if(!sections.some(x=>x.items.length))throw Error('Tidak ada data untuk pilihan ini.');
 const doc=new PDF({unit:'pt',format:[360,650],compress:true,putOnlyUsedFonts:true});
 doc.setProperties({title:'Fashion OS - '+title+' - '+stamp});
 const font=(size,bold)=>doc.setFont('helvetica',bold?'bold':'normal').setFontSize(size);
 const label=(s,x,y,size,color,bold=false,align='left')=>font(size,bold).setTextColor(color).text(clean(s),x,y,{align});
 const wrap=(v,w,size,bold)=>font(size,bold).splitTextToSize(clean(v),w-5);
 const box=(x,y,w,h,c)=>doc.setFillColor(c).roundedRect(x,y,w,h,9,9,'F');
 let y=0;
 function page(first=false){
  if(!first)doc.addPage();
  label('FASHION OS',18,26,12,teal,true);
  label(stamp+' WIB',342,26,11,muted,false,'right');
  label(title,18,56,22,navy,true);
  y=72;
 }
 function lines(value,size=13,color=muted,bold=false){
  for(const line of wrap(value,322,size,bold)){
   if(y+size+5>612)page();
   label(line,18,y+size,size,color,bold);y+=size+5;
  }
  y+=10;
 }
 page(true);
 lines(scope);
 const [[hero,value],...rest]=metrics;
 if(y+94>612)page();
 box(18,y,324,85,navy);
 label(hero,32,y+25,13,'#B9F2E3',true);
 let size=28;
 while(size>10&&font(size,true).getTextWidth(value)>294)size--;
 label(value,32,y+62,size,'#FFFFFF',true);y+=96;
 for(let i=0;i<rest.length;i+=2){
  const pair=rest.slice(i,i+2);
  if(y+68>612)page();
  pair.forEach(([name,amount],j)=>{
   const x=18+j*166;
   box(x,y,pair.length===1?324:158,63,pale);
   label(name,x+10,y+21,12,muted);
   let fs=17;
   while(fs>9&&font(fs,true).getTextWidth(amount)>137)fs--;
   if(font(fs,true).getTextWidth(amount)>137)throw Error('Nominal terlalu panjang untuk PDF.');
   label(amount,x+10,y+46,fs,navy,true);
  });y+=72;
 }
 lines(note,12);
 for(const section of sections){
  if(!section.items.length)continue;
  let start=true;
  const space=wrap(section.title,322,14,true).length*19+10;
  for(const item of section.items){
   const rows=[item.title,...item.lines].flatMap((s,i)=>wrap(s,299,13,i===0).map(str=>({str,bold:i===0})));
   let offset=0;
   while(offset<rows.length){

    const height=18+18*(rows.length-offset);
    if(y+(start?space:0)+Math.min(height,18*23+18)>612){page();start=true;}
    if(start){lines(section.title,14,teal,true);start=false;}
    if(y+36>612)page();
    const part=rows.slice(offset,offset+Math.floor((612-y-18)/18));
    const h=18+part.length*18;
    box(18,y,324,h,pale);
    part.forEach(({str,bold},i)=>label(str,30,y+21+18*i,13,bold?navy:muted,bold));
    y+=h+8;offset+=part.length;
   }
  }
  y+=8;
 }
 const pages=doc.getNumberOfPages();
 for(let i=1;i<=pages;i++){
  doc.setPage(i);
  doc.setDrawColor('#CFDDE6').line(18,620,342,620);
  label('Fashion OS   /   '+title,18,639,11,muted);
  label(i+' / '+pages,342,639,11,teal,true,'right');
 }
 return doc;
}
module.exports={render};
