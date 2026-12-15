<script setup>
/* global defineProps, defineExpose */
import {ref,computed,watch,onMounted} from 'vue';
import {auth} from '../firebase.js';
const props=defineProps({userId:String});
const today=()=>new Date(Date.now()+7*3600000).toISOString().slice(0,10);
const from=ref(today().slice(0,7)+'-01'),to=ref(today()),kind=ref('all'),worker=ref(''),location=ref(''),model=ref(''),busy=ref(false),error=ref(''),loaded=ref(false),data=ref({cuts:[],sewing:[]}),expanded=ref(false);
let generation=0;
const norm=v=>String(v??'').trim().replace(/\s+/g,' ').toLowerCase();
const money=v=>new Intl.NumberFormat('id-ID',{style:'currency',currency:'IDR',maximumFractionDigits:0}).format(v||0);
const inPeriod=d=>!!d&&d>=from.value&&d<=to.value;
async function reload(){
 const g=++generation,uid=props.userId;loaded.value=false;data.value={cuts:[],sewing:[]};error.value='';
 if(!uid||!from.value||!to.value||from.value>to.value){busy.value=false;return;}
 busy.value=true;
 try{const u=auth.currentUser;if(!u||u.uid!==uid)throw Error('Silakan masuk kembali.');
 const token=await u.getIdToken();const res=await fetch('/api/combination-production',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},body:JSON.stringify({action:'report',from:from.value,to:to.value}),cache:'no-store'});const body=await res.json();if(!res.ok)throw Error(body.message||'Laporan gagal dimuat.');
 if(g===generation&&uid===props.userId){data.value=body;loaded.value=true;}
 }catch(e){if(g===generation)error.value=e.message;}finally{if(g===generation)busy.value=false;}
}
defineExpose({reload});
watch(()=>props.userId,()=>{worker.value='';location.value='';model.value='';reload();});
watch([from,to],()=>{generation++;loaded.value=false;busy.value=false;data.value={cuts:[],sewing:[]};error.value='';});
onMounted(reload);
const allRows=computed(()=>[...data.value.cuts.map(x=>({...x,kind:'cut'})),...data.value.sewing.map(x=>({...x,kind:'sew'}))]);
const options=k=>[...new Map(allRows.value.map(x=>x[k]||'Belum tercatat').map(v=>[norm(v),v])).values()].sort((a,b)=>a.localeCompare(b,'id'));
const matches=x=>(!worker.value||norm(x.worker||'Belum tercatat')===norm(worker.value))&&(!location.value||norm(x.location||'Belum tercatat')===norm(location.value))&&(!model.value||norm(x.model)===norm(model.value));
const cuts=computed(()=>kind.value==='sew'?[]:data.value.cuts.filter(matches));
const sewing=computed(()=>kind.value==='cut'?[]:data.value.sewing.filter(matches));
const rows=computed(()=>{
 const grouped=new Map();
 const group=(x,role)=>{const name=x.worker||'Belum tercatat',place=x.location||'Belum tercatat',key=JSON.stringify([role,norm(name),norm(place)]);if(!grouped.has(key))grouped.set(key,{key,name,place,role,main:0,panel:0,sent:0,good:0,reject:0,labor:0,cutEstimate:0,unknown:0,openEstimate:0,open:0});return grouped.get(key);};
 for(const x of cuts.value){const r=group(x,'Tukang potong');if(x.role==='panel')r.panel+=Number(x.qty)||0;else{r.main+=Number(x.qty)||0;if(x.cutRate==null)r.unknown++;else r.cutEstimate+=Number(x.qty)*Number(x.cutRate);}}
 for(const x of sewing.value){const r=group(x,x.serviceType==='pemaklun'?'Pemaklun':'Penjahit');if(inPeriod(x.workDate))r.sent+=Number(x.qty)||0;if(x.status==='reserved'&&inPeriod(x.workDate)){r.open+=Number(x.qty)||0;if(x.suggestedLaborRate==null)r.unknown++;else r.openEstimate+=Number(x.qty)*Number(x.suggestedLaborRate);}if(inPeriod(x.finishedDate)){r.good+=Number(x.good)||0;r.reject+=Number(x.reject)||0;if(x.labor==null)r.unknown++;else r.labor+=Number(x.labor);}}
 return [...grouped.values()].sort((a,b)=>a.role.localeCompare(b.role,'id')||a.name.localeCompare(b.name,'id'));
});
const totals=computed(()=>rows.value.reduce((a,r)=>{for(const k of ['main','panel','sent','good','reject','labor','cutEstimate','unknown','open','openEstimate'])a[k]+=r[k];return a;},{main:0,panel:0,sent:0,good:0,reject:0,labor:0,cutEstimate:0,unknown:0,open:0,openEstimate:0}));
const detail=computed(()=>[...cuts.value.map(x=>({...x,day:x.date,roleLabel:x.role==='panel'?'Potong panel':'Potong utama',output:x.qty,amount:x.role==='main'&&x.cutRate!=null?x.qty*x.cutRate:null})),...sewing.value.flatMap(x=>[...(inPeriod(x.workDate)?[{...x,id:x.id+'-sent',day:x.workDate,roleLabel:'Penyerahan jahit',output:x.qty,amount:null}]:[]),...(inPeriod(x.finishedDate)?[{...x,id:x.id+'-qc',day:x.finishedDate,roleLabel:'Setoran / QC',output:x.good,amount:x.labor}]:[])])].sort((a,b)=>b.day.localeCompare(a.day)));
function csv(){const safe=v=>{let s=String(v??'');if(/^[=+\-@\t\r]/.test(s))s="'"+s;return '"'+s.replace(/"/g,'""')+'"';};const lines=[['Tanggal','Kegiatan','Pekerja','Lokasi','Model','Warna','Ukuran','Hasil','Biaya tercatat/estimasi potong'],...detail.value.map(x=>[x.day,x.roleLabel,x.worker,x.location,x.model,x.color,x.size,x.output,x.amount])];const blob=new Blob(['\ufeff'+lines.map(x=>x.map(safe).join(',')).join('\r\n')],{type:'text/csv;charset=utf-8'});const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download='laporan-produksi-'+from.value+'-'+to.value+'.csv';a.click();URL.revokeObjectURL(url);}
</script>
<template>
<section class="border border-slate-200 rounded-2xl p-4 sm:p-5 mb-5 space-y-4 bg-white">
 <div class="flex flex-wrap justify-between gap-2 items-start"><div><p class="text-xs font-bold tracking-widest text-slate-500">FASHION OS / LAPORAN OPERASIONAL</p><h3 class="text-lg font-bold text-slate-800">Laporan &amp; Analisis Pekerja</h3><p class="text-xs text-slate-500">Hasil pemotongan, penyerahan jahit, setoran QC dan biaya jasa berdasarkan periode.</p></div><button type="button" @click="csv" :disabled="!loaded||busy||data.truncated||!detail.length" class="border rounded-lg px-3 py-2 text-sm font-semibold disabled:opacity-50">Ekspor CSV</button></div>
 <div class="grid grid-cols-2 lg:grid-cols-6 gap-2 text-xs font-medium">
  <label>Dari tanggal<input type="date" v-model="from" class="report-field"></label><label>Sampai tanggal<input type="date" v-model="to" class="report-field"></label>
  <label>Jenis pekerjaan<select v-model="kind" class="report-field"><option value="all">Semua</option><option value="cut">Pemotongan</option><option value="sew">Jahit / maklun</option></select></label>
  <label>Pekerja<select v-model="worker" class="report-field"><option value="">Semua</option><option v-for="x in options('worker')" :key="x">{{x}}</option></select></label>
  <label>Lokasi<select v-model="location" class="report-field"><option value="">Semua</option><option v-for="x in options('location')" :key="x">{{x}}</option></select></label>
  <label>Model<select v-model="model" class="report-field"><option value="">Semua</option><option v-for="x in options('model')" :key="x">{{x}}</option></select></label>
 </div>
 <div class="flex gap-2 items-center"><button type="button" @click="reload" :disabled="busy||!from||!to||from>to" class="bg-indigo-600 text-white rounded-lg px-4 py-2 text-sm font-semibold disabled:opacity-50">{{busy?'Memuat…':'Tampilkan laporan'}}</button><span v-if="loaded" class="text-xs text-slate-500">{{from}} — {{to}}</span></div>
 <p v-if="error" role="alert" class="text-sm text-red-700">{{error}}</p><p v-if="data.truncated" class="text-sm text-amber-800">Data melebihi batas laporan. Persempit tanggal sebelum menghitung upah.</p>
 <template v-if="loaded&&!data.truncated">
  <div class="grid grid-cols-2 lg:grid-cols-4 gap-2">
   <div class="metric">Potongan utama<strong>{{totals.main}} set</strong></div><div class="metric">Potongan panel<strong>{{totals.panel}} set</strong></div><div class="metric">Diserahkan untuk jahit<strong>{{totals.sent}} pcs</strong></div><div class="metric">Lolos QC<strong>{{totals.good}} pcs</strong><small>Tidak lolos: {{totals.reject}} pcs</small></div>
   <div class="metric">Estimasi cutting utama<strong>{{money(totals.cutEstimate)}}</strong></div><div class="metric">Jasa jahit aktual (QC)<strong>{{money(totals.labor)}}</strong></div><div class="metric">Belum selesai (penyerahan periode)<strong>{{totals.open}} pcs</strong></div><div class="metric">Estimasi jasa belum selesai<strong>{{money(totals.openEstimate)}}</strong></div>
  </div>
  <p class="text-xs text-slate-500">Cutting menggunakan tarif master yang dikunci saat potong utama; panel ditampilkan terpisah dan belum memiliki tarif sendiri. Biaya jahit aktual dihitung pada tanggal setoran QC. Ini bukan catatan pembayaran gaji. {{totals.unknown?'Ada '+totals.unknown+' catatan tanpa tarif; tidak dianggap gratis.':''}}</p>
  <div class="overflow-x-auto"><table class="report-table"><thead><tr><th>Pekerja / lokasi</th><th>Jenis</th><th>Utama</th><th>Panel</th><th>Diserahkan</th><th>Lolos QC</th><th>Tidak lolos</th><th>Estimasi cutting</th><th>Jasa aktual</th><th>Estimasi jasa terbuka</th></tr></thead><tbody><tr v-for="r in rows" :key="r.key"><td><strong>{{r.name}}</strong><small class="block text-slate-500">{{r.place}}</small></td><td>{{r.role}}</td><td>{{r.main}}</td><td>{{r.panel}}</td><td>{{r.sent}}</td><td>{{r.good}}</td><td>{{r.reject}}</td><td>{{r.role==='Tukang potong'?money(r.cutEstimate):'—'}}<small v-if="r.unknown" class="block text-amber-700">Tarif belum lengkap</small></td><td>{{r.role==='Tukang potong'?'—':money(r.labor)}}</td><td>{{r.role==='Tukang potong'?'—':money(r.openEstimate)}}</td></tr><tr v-if="!rows.length"><td colspan="10">Tidak ada data sesuai filter.</td></tr></tbody></table></div>
  <button type="button" @click="expanded=!expanded" class="text-indigo-700 text-sm font-semibold">{{expanded?'Tutup':'Lihat'}} rincian transaksi ({{detail.length}})</button>
  <div v-if="expanded" class="overflow-auto max-h-96"><table class="report-table"><thead><tr><th>Tanggal</th><th>Kegiatan</th><th>Pekerja / lokasi</th><th>Varian</th><th>Jumlah</th><th>Biaya</th></tr></thead><tbody><tr v-for="x in detail" :key="x.id"><td>{{x.day}}</td><td>{{x.roleLabel}}</td><td>{{x.worker||'Belum tercatat'}}<small class="block">{{x.location||'Belum tercatat'}}</small></td><td>{{x.model}} · {{x.color}} · {{x.size}}</td><td>{{x.output}}</td><td>{{x.amount==null?'—':money(x.amount)}}</td></tr></tbody></table></div>
 </template>
 <p class="text-xs text-slate-500">Sumber: transaksi workspace pemotongan, stok potongan dan batch QC, termasuk lot yang sudah habis. Batch produksi melalui formulir lama tersedia di laporan lama terpisah. Data pekerja/lokasi lama yang belum tercatat tidak ditebak.</p>
</section>
</template>
<style scoped>
.report-field{display:block;width:100%;padding:8px;margin-top:4px;border:1px solid #cbd5e1;border-radius:8px;background:white;font-size:13px}.metric{border:1px solid #e2e8f0;border-radius:10px;padding:12px;font-size:12px;color:#64748b}.metric strong{display:block;color:#1e293b;font-size:19px;font-weight:700;margin-top:5px}.metric small{display:block}.report-table{width:100%;border-collapse:collapse;font-size:12px;white-space:nowrap}.report-table th,.report-table td{text-align:left;padding:10px;border-bottom:1px solid #e2e8f0}.report-table th{background:#f8fafc;color:#475569;font-weight:700;position:sticky;top:0}
</style>