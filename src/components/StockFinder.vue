<script setup>
/* global defineProps, defineEmits */
import {computed} from 'vue';
import lookup from '../../server/stock-search.cjs';
const props=defineProps({filter:Object,source:Array,groups:Array,sort:String,ready:Boolean,minimum:Number});
const emit=defineEmits(['update','sort','reset','inspect']);
const options=computed(()=>lookup.choices(props.source,props.filter.model,props.filter.color));
const active=computed(()=>lookup.enabled(props.filter));
const cards=computed(()=>active.value?lookup.cards(props.groups):[]);
const count=computed(()=>props.groups.reduce((n,g)=>n+g.variants.length,0));
function choose(model){
 emit('update',{model:model===props.filter.model?'':model,color:'',size:''});
}
const status=p=>p.stokFisik<0?'Minus':p.stokFisik===0?'Habis':p.stokFisik<=props.minimum?'Menipis':'Tersedia';
</script>
<template>
 <section class="finder" aria-label="Cek stok cepat">
  <div class="line"><h3>Cek stok cepat</h3><button type="button" v-if="active" class="reset" @click="emit('reset')">Hapus filter</button></div>
  <input type="search" aria-label="Cari model, warna, ukuran atau SKU" placeholder="Cari REISHA vanilla XL atau SKU" :value="filter.query" @input="emit('update',{query:$event.target.value})" @keydown.esc="emit('reset')">
  <div class="pills">
   <button type="button" :aria-pressed="!filter.model" @click="choose('')">Semua model</button>
   <button type="button" v-for="m in options.models" :key="m" :aria-pressed="filter.model===m" @click="choose(m)">{{m}}</button>
  </div>
  <div class="options">
   <label>Warna<select :value="filter.color" @change="emit('update',{color:$event.target.value,size:''})"><option value="">Semua warna</option><option v-for="c in options.colors" :key="c">{{c}}</option></select></label>
   <label>Ukuran<select :value="filter.size" @change="emit('update',{size:$event.target.value})"><option value="">Semua ukuran</option><option v-for="s in options.sizes" :key="s">{{s}}</option></select></label>
   <label>Status stok<select :value="filter.status" @change="emit('update',{status:$event.target.value})"><option value="all">Semua status</option><option value="aman">Aman</option><option value="menipis">Menipis</option><option value="habis">Habis</option><option value="minus">Minus</option></select></label>
   <label>Urutan model<select :value="sort" @change="emit('sort',$event.target.value)"><option value="nama-asc">A – Z</option><option value="nama-desc">Z – A</option><option value="stok-desc">Stok terbanyak</option><option value="stok-asc">Stok terendah</option></select></label>
  </div>
  <template v-if="active && ready">
   <p role="status">{{count?count+' varian · Ketuk ukuran untuk melihat atau mengelola stok.':'Tidak ada varian yang cocok. Coba ubah pilihan atau hapus filter.'}}</p>
   <div class="results">
    <article v-for="row in cards" :key="row.key">
     <div class="line"><h4>{{row.model}} · {{row.color}}</h4><b>{{row.qty}} pcs</b></div>
     <div class="sizes">
      <button v-for="p in row.items" type="button" :key="p.docId" :title="p.sku" :data-state="status(p)" @click="emit('inspect',p)">
       <b>{{p.varian||'—'}}</b><strong>{{p.stokFisik}} pcs</strong><span>{{status(p)}}</span>
       <small v-if="row.sizeCounts.get(p.varian)>1">{{p.sku||p.docId}}</small>
      </button>
     </div>
    </article>
   </div>
  </template>
 </section>
</template>
<style scoped>
.finder{border:1px solid #dce4ee;border-radius:18px;background:#fff;color:#17273e;padding:16px;margin-bottom:16px;display:grid;gap:13px;grid-template-columns:minmax(0,1fr)}
.line,.pills{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap}
h3,h4,.line b{font-weight:700}h3{font-size:18px}h4{overflow-wrap:anywhere}
input,select{background:#f8fafc;border:1px solid #cbd5e1;border-radius:10px;padding:10px;width:100%;min-height:44px;color:#17273e;font-weight:400;font-size:16px}
select{margin-top:4px;font-size:14px;padding:8px}
.pills{justify-content:flex-start}.pills button{padding:9px 13px;border-radius:10px;font-size:13px;font-weight:600;background:#eef2ff;color:#3730a3}
.pills button[aria-pressed=true]{background:#4338ca;color:white}
.reset{color:#4338ca;font-weight:600;font-size:14px}
.options,.results,.sizes{display:grid;gap:10px;grid-template-columns:repeat(4,minmax(0,1fr))}
label,p{font-size:13px;color:#475569;min-width:0}label{font-weight:600}
.results{grid-template-columns:repeat(auto-fit,minmax(min(100%,380px),1fr))}
article{border:1px solid #dce4ee;padding:12px;border-radius:12px;font-size:14px}
.sizes{grid-template-columns:repeat(auto-fit,minmax(min(100%,75px),1fr));gap:6px;margin-top:12px}
.sizes button{display:grid;align-content:center;background:#ecfdf5;color:#06644e;border-radius:10px;padding:8px 3px;overflow-wrap:anywhere}
.sizes button[data-state=Minus]{background:#fff1f2;color:#be123c}
.sizes button[data-state=Habis]{background:#f1f5f9;color:#475569}
.sizes button[data-state=Menipis]{background:#fffbeb;color:#92400e}
strong{font-size:17px}span,small{font-size:11px}button:hover,button:focus-visible{outline:2px solid #6366f1;outline-offset:1px}
@media(max-width:680px){.options{grid-template-columns:repeat(2,minmax(0,1fr))}.finder{padding:12px}select{font-size:16px}}
</style>
