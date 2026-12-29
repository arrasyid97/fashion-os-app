'use strict';
const headers=['Tanggal QC','Model','Warna','Ukuran','SKU','Pekerja','Jasa','Diserahkan','Lolos QC','Tidak lolos','Biaya bahan','Jasa jahit / maklun','Potong & proses lain','Total modal','HPP per pcs','Status upah','Tanggal serah','ID batch'];
function finished(rows,from,to){
 return rows.filter(x=>x.status==='finished'&&x.finishedDate>=from&&x.finishedDate<=to)
 .sort((a,b)=>b.finishedDate.localeCompare(a.finishedDate)||String(a.model).localeCompare(String(b.model)));
}
function table(rows){
 return [headers,...rows.map(x=>[x.finishedDate,x.model,x.color,x.size,x.sku,x.worker,x.serviceType,x.qty,x.good,x.reject,x.materialCost,x.labor,x.accessories,x.totalCost,x.hpp,x.paid?'Lunas':x.labor==null?'Tarif belum ada':x.labor===0?'Tanpa biaya':'Belum lunas',x.workDate,x.id])];
}
function summary(rows){
 const groups=new Map();
 for(const x of rows){
  const key=JSON.stringify([x.model,x.color,x.size]);
  if(!groups.has(key))groups.set(key,[x.model,x.color,x.size,0,0,0,0,0,0]);
  const g=groups.get(key);g[3]++;
  [x.qty,x.good,x.reject,x.labor,x.totalCost].forEach((v,i)=>{g[4+i]=Number.isFinite(v)&&g[4+i]!=null?g[4+i]+v:null;});
 }
 return [['Model','Warna','Ukuran','Batch','Diserahkan','Lolos QC','Tidak lolos','Jasa jahit / maklun','Total modal'],...groups.values()];
}
function sheet(title,matrix,widths,money){
 const range={sheetId:title==='Ringkasan'?0:1,startRowIndex:0,endRowIndex:matrix.length,startColumnIndex:0,endColumnIndex:widths.length};
 const rows=matrix.map((line,i)=>({values:line.map((v,j)=>{
  const cell=v==null?{}:{userEnteredValue:Number.isFinite(v)?{numberValue:v}:{stringValue:String(v)}};
  if(i&&money.includes(j))cell.userEnteredFormat={numberFormat:{type:'NUMBER',pattern:'"Rp" #,##0'}};
  return cell;
 })}));
 widths.forEach((_,j)=>{rows[0].values[j].userEnteredFormat={backgroundColor:{red:0.09,green:0.18,blue:0.31},textFormat:{bold:true,foregroundColor:{red:1,green:1,blue:1}},verticalAlignment:'MIDDLE'};});
 return {properties:{sheetId:range.sheetId,title,gridProperties:{rowCount:matrix.length+5,columnCount:widths.length,frozenRowCount:1,frozenColumnCount:2,hideGridlines:true}},
 basicFilter:{range},bandedRanges:[{range:{...range,startRowIndex:1},rowProperties:{firstBandColor:{red:0.94,green:0.97,blue:0.99},secondBandColor:{red:1,green:1,blue:1}}}],
 data:[{rowData:rows,columnMetadata:widths.map(pixelSize=>({pixelSize})),rowMetadata:[{pixelSize:38}]}]};
}
function workbook(rows,title){
 if(!rows.length)throw Error('Tidak ada hasil QC.');
 return {properties:{title,locale:'id_ID',timeZone:'Asia/Jakarta'},sheets:[
 sheet('Ringkasan',summary(rows),[200,155,105,95,135,120,130,210,175],[7,8]),
 sheet('Hasil QC',table(rows),[140,180,140,100,260,175,130,140,115,120,155,210,210,160,155,155,155,240],[10,11,12,13,14])
 ]};
}
function copyText(rows){
 return table(rows).map(line=>line.map(v=>String(v??'').replace(/[\t\r\n]/g,' ').replace(/^(?=\s*[=+@-])/,"'")).join('\t')).join('\n');
}
module.exports={finished,table,summary,workbook,copyText};
