'use strict';
function fail(message,status=400){throw Object.assign(new Error(message),{status});}
function quote({lines,mode,amount,shipping=0}){
 if(!Array.isArray(lines)||!lines.length||lines.length>100)fail('Pilih 1 sampai 100 varian per transaksi.');
 if(!['unit','same','bundle'].includes(mode))fail('Pilih cara mengisi harga.');
 const seen=new Set();
 let count=0;
 for(const row of lines){
  if(!row||typeof row.id!=='string'||!row.id||row.id.length>500||row.id.includes('/')||['.','..','__proto__','constructor','prototype'].includes(row.id)||seen.has(row.id))fail('Varian tidak valid atau ganda. Ubah jumlah pada baris yang sama.');
  seen.add(row.id);
  if(!Number.isSafeInteger(row.qty)||row.qty<1||row.qty>100000)fail('Jumlah harus berupa pcs bulat dan positif.');
  count+=row.qty;
 }
 const positive=n=>Number.isSafeInteger(n)&&n>0;
 if(mode!=='unit'&&!positive(amount))fail('Masukkan nominal rupiah.');
 if(mode==='bundle'&&amount<count)fail('Total borongan terlalu kecil.');
 let rest=mode==='bundle'?amount%count:0,total=0;
 const items=lines.map(({id,qty,price})=>{
  const unit=mode==='unit'?price:mode==='same'?amount:Math.floor(amount/count);
  if(!positive(unit))fail('Isi harga per pcs untuk setiap varian.');
  const extra=Math.min(rest,qty);rest-=extra;
  const subtotal=unit*qty+extra;
  total+=subtotal;
  if(!positive(total))fail('Nominal terlalu besar.');
  return {id,qty,subtotal};
 });
 if(!Number.isSafeInteger(shipping)||shipping<0)fail('Ongkir harus dalam rupiah bulat, minimal Rp0.');
 if(!Number.isSafeInteger(total+shipping))fail('Total pembayaran terlalu besar.');
 return {items,count,total,shipping,payment:total+shipping};
}
function variant(p,models){
 const id=p.model_id||p.modelId||'';
 const model=models.find(m=>id&&String(m.id)===String(id));
 return {model_id:id,nama:model?.namaModel||p.product_name||p.nama||p.sku||'Produk',warna:p.color||p.warna||model?.warna||'',varian:p.variant||p.varian||p.ukuran||model?.ukuran||'',sku:p.sku||''};
}
module.exports={quote,variant,fail};
