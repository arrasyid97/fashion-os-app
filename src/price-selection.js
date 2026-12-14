export function scopedPriceRows(filtered,ids){const chosen=new Set(ids);return filtered.filter(p=>chosen.has(p.docId));}

export function selectFilteredIds(filtered){return [...new Set(filtered.map(p=>p.docId))];}

export function nextSizeSelection(current,size){return current.length===1&&current[0]===size?[]:[size];}

export function priceGroupSummary(rows,modelOf,sizeOf){const groups=new Map();for(const p of rows){const key=JSON.stringify([modelOf(p),sizeOf(p)]);groups.set(key,(groups.get(key)||0)+1);}return [...groups].map(([key,count])=>{const [model,size]=JSON.parse(key);return `${model} · ${size||'Tanpa ukuran'}: ${count} varian`;});}
