export function parseAmount(v){if(v===null||v===undefined||String(v).trim()==='')return undefined;const n=Number(v);if(!Number.isSafeInteger(n)||n<0)throw Error('Masukkan angka rupiah bulat, minimal nol.');return n;}

export function pricePatch(draft,channels,hppOnly=false){const hpp=parseAmount(draft?.hpp);if(hpp!==undefined&&hpp<=0)throw Error('HPP harus lebih dari Rp0.');const prices={};if(!hppOnly){const allowed=new Set(channels.map(c=>String(c.id)));for(const [k,v] of Object.entries(draft?.prices||{})){if(!allowed.has(k))continue;const n=parseAmount(v);if(n!==undefined)prices[k]=n;}}return {hpp,prices};}

export function remainingDraft(draft,patch){const next={...draft,prices:{...draft?.prices}};if(patch.hpp!==undefined)delete next.hpp;for(const key of Object.keys(patch.prices))delete next.prices[key];return (next.hpp!==undefined&&String(next.hpp).trim()!==''||Object.values(next.prices).some(v=>v!==undefined&&String(v).trim()!==''))?next:null;}
