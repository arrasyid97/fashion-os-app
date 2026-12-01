<template>
 <section class="grid min-w-0 gap-4 xl:grid-cols-2" aria-label="Grafik performa iklan">
  <article v-for="chart in charts" :key="chart.id" class="min-w-0 rounded-xl border border-slate-200 bg-white p-4 sm:p-5 shadow-sm">
   <div class="mb-4 flex flex-wrap items-start justify-between gap-2">
    <div class="min-w-0"><h3 class="font-bold text-slate-800">{{chart.title}}</h3><p class="mt-1 text-xs leading-5 text-slate-500">{{chart.subtitle}}</p></div>
    <span v-if="chart.note" class="rounded-md bg-slate-100 px-2 py-1 text-xs text-slate-600">{{chart.note}}</span>
   </div>
   <div v-if="chart.data.labels.length" class="relative min-w-0 overflow-hidden" :style="{height:chart.height+'px'}">
    <canvas :ref="el=>setCanvas(chart.id,el)" role="img" :aria-label="chart.title+'; rincian angka tersedia pada tabel performa produk.'"></canvas>
   </div>
   <div v-else class="flex min-h-[180px] items-center justify-center rounded-lg bg-slate-50 p-4 text-center text-sm text-slate-500">{{chart.empty||'Belum ada aktivitas pada periode ini.'}}</div>
   <div v-if="chart.id==='profit'&&incomplete" class="mt-3 text-xs leading-5 text-amber-700">{{incomplete}} baris belum lengkap tidak dimasukkan ke grafik laba.</div>
  </article>
 </section>
</template>
<script setup>
/* global defineProps */
import {computed,watch,nextTick,onMounted,onBeforeUnmount} from 'vue';
import Chart from 'chart.js/auto';
const props=defineProps({rows:{type:Array,default:()=>[]},groupBy:{type:String,default:'model'}});
const canvas=new Map(),instances=new Map();
let revision=0,disposed=false;
const setCanvas=(id,el)=>{if(el)canvas.set(id,el);else canvas.delete(id);};
const rows=computed(()=>props.rows.filter(r=>r.active));
const incomplete=computed(()=>rows.value.filter(r=>r.profit===null).length);
const name=r=>props.groupBy==='shop'?r.model+' · '+r.channel:r.model;
const money=v=>'Rp'+Math.round(v).toLocaleString('id-ID');
const short=v=>new Intl.NumberFormat('id-ID',{notation:'compact',maximumFractionDigits:1}).format(v);
const colors={profit:'#059669',loss:'#dc2626',neutral:'#94a3b8',omzet:'#4f46e5',ads:'#f59e0b',qty:'#0d9488',pending:'#d97706'};
const sorted=(rs,field)=>rs.slice().sort((a,b)=>(b[field]??0)-(a[field]??0)||name(a).localeCompare(name(b),'id'));
const top=(rs,field)=>sorted(rs,field).slice(0,12);
const shortLabel=v=>v.length>32?v.slice(0,30)+'…':v;
const chartData=(rs,datasets)=>({labels:rs.map(name),datasets});
const series=(label,values,color)=>({label,data:values,backgroundColor:color,borderRadius:5,maxBarThickness:24});
const height=rs=>Math.max(220,rs.length*41+62);
const charts=computed(()=>{
 const all=rows.value;
 const known=sorted(all.filter(r=>r.profit!==null),'profit');
 // Keep both extremes visible when there are many models.
 const profits=known.length>12?[...known.slice(0,6),...known.slice(-6)]:known;
 const sales=top(all.filter(r=>r.qty>0||r.spend>0||r.omzet>0),'omzet');
 const units=top(all.filter(r=>r.qty>0),'qty');
 const efficiency=top(all.filter(r=>r.spend>0&&!r.missingDays&&!r.missingPrice&&!r.invalidLog).map(r=>({...r,ratio:r.omzet/r.spend})),'ratio');
 const statusGroups=[['Untung','profit',colors.profit],['Rugi','loss',colors.loss],['Impas','break_even',colors.neutral],['Belum lengkap','incomplete',colors.pending]];
 const groups=statusGroups.map(([label,k,color])=>({label,color,n:all.filter(r=>r.status===k).length})).filter(g=>g.n);
 return [
 {id:'profit',title:'Laba / rugi per model',subtitle:'Setelah biaya iklan, sebelum operasional umum. Hijau untung, merah rugi.',note:known.length>12?'6 tertinggi & 6 terendah':'',height:height(profits),kind:'money',type:'bar',data:chartData(profits,[series('Laba setelah iklan',profits.map(r=>r.profit),profits.map(r=>r.profit<0?colors.loss:r.profit>0?colors.profit:colors.neutral))]),empty:'Laba belum dapat dihitung. Lengkapi pencairan dan catatan iklan.'},
 {id:'sales',title:'Omzet vs biaya iklan',subtitle:'Nilai tercatat per model; omzet dapat mencakup harga master dan penjualan organik.',note:all.length>12?'Maks. 12 model':'',height:height(sales)*1.15,kind:'money',type:'bar',data:chartData(sales,[series('Omzet tercatat',sales.map(r=>r.missingPrice?null:r.omzet),colors.omzet),series('Iklan tercatat',sales.map(r=>r.loggedDays?r.spend:null),colors.ads)])},
 {id:'qty',title:'Produk terlaris',subtitle:'Pcs penjualan aktif yang tercatat; tidak termasuk retur.',note:units.length===12?'Maks. 12 model':'',height:height(units),kind:'qty',type:'bar',data:chartData(units,[series('Pcs terjual',units.map(r=>r.qty),colors.qty)])},
 {id:'efficiency',title:'Efektivitas iklan',subtitle:'Omzet tercatat ÷ iklan terpakai. Termasuk penjualan organik; bukan ROAS atribusi marketplace.',height:height(efficiency),kind:'ratio',type:'bar',data:chartData(efficiency,[series('Omzet / iklan',efficiency.map(r=>r.ratio),colors.omzet)]),empty:'Belum ada model dengan biaya iklan positif dan data omzet/iklan lengkap.'},
 {id:'status',title:'Komposisi status produk',subtitle:'Distribusi model untung, rugi, impas, dan belum lengkap sesuai filter.',height:260,kind:'qty',type:'doughnut',data:{labels:groups.map(g=>g.label),datasets:[{data:groups.map(g=>g.n),backgroundColor:groups.map(g=>g.color),borderColor:'#fff',borderWidth:3,hoverOffset:5}]}}
 ];
});
function clear(){for(const c of instances.values())c.destroy();instances.clear();}
function format(value,kind){return kind==='money'?money(value):kind==='ratio'?Number(value).toFixed(2)+'x':Number(value).toLocaleString('id-ID');}
async function draw(){
 const current=++revision;await nextTick();
 if(disposed||current!==revision)return;
 clear();
 for(const chart of charts.value){
  const el=canvas.get(chart.id);if(!el||!chart.data.labels.length)continue;
  const donut=chart.type==='doughnut';
  const options={responsive:true,maintainAspectRatio:false,animation:false,layout:{padding:{right:8}},plugins:{
    legend:{display:donut||chart.data.datasets.length>1,position:'bottom',labels:{usePointStyle:true,boxWidth:9,padding:16,color:'#475569'}},
    tooltip:{callbacks:{label:ctx=>(ctx.dataset.label?ctx.dataset.label+': ':'')+format(donut?ctx.parsed:ctx.parsed.x,chart.kind)}}
  }};
  if(donut)options.cutout='66%';
  else{
   options.indexAxis='y';
   options.scales={x:{beginAtZero:true,grid:{color:'#e2e8f0'},ticks:{color:'#64748b',maxTicksLimit:5,callback:v=>chart.kind==='ratio'?v+'x':chart.kind==='money'?'Rp'+short(v):short(v)}},y:{grid:{display:false},ticks:{color:'#334155',autoSkip:false,callback:function(v){return shortLabel(this.getLabelForValue(v));}}}};
  }
  instances.set(chart.id,new Chart(el,{type:chart.type,data:chart.data,options}));
 }
}
watch(charts,draw,{flush:'post'});
onMounted(draw);
onBeforeUnmount(()=>{disposed=true;revision++;clear();canvas.clear();});
</script>
