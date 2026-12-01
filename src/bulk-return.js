export function parseBulkOrderIds(raw){
 const seen=new Map(),invalid=[];let duplicates=0;
 for(const v of String(raw??'').split(/[\s,;]+/).filter(Boolean)){
  if(!/^[a-z0-9_-]{3,120}$/i.test(v)){invalid.push(v);continue;}
  const k=v.toUpperCase();if(seen.has(k))duplicates++;else seen.set(k,v);
 }
 return {ids:[...seen.values()],invalid,duplicates};
}

export async function previewAllBulkOrders(ids,request,onProgress=()=>{},isActive=()=>true){
 const result=[];
 // Limit per request only; the complete pasted list has no fixed count limit.
 for(let i=0;i<ids.length;i+=30){
  if(!isActive())throw Error('Pencarian dihentikan karena halaman atau akun berubah.');
  const batch=ids.slice(i,i+30);
  onProgress(i,ids.length);
  const data=await request(batch);
  if(!isActive())throw Error('Pencarian dihentikan karena halaman atau akun berubah.');
  if(!Array.isArray(data.rows)||data.rows.length!==batch.length||data.rows.some((r,j)=>r.orderId!==batch[j]))throw Error('Hasil pencarian tidak lengkap. Cari ulang sebelum mencatat retur.');
  result.push(...data.rows);
 }
 onProgress(ids.length,ids.length);
 return result;
}
