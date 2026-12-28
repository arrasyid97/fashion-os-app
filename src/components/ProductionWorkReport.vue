<script setup>
/* global defineProps, defineExpose, defineEmits */
import {ref,computed,watch,onMounted} from 'vue';
import {auth} from '../firebase.js';
import production from '../../server/production-summary.cjs';
const props=defineProps({userId:String,subscriptionActive:Boolean});
const emit=defineEmits(['started','scope']);
const today=()=>new Date(Date.now()+7*3600000).toISOString().slice(0,10);
const from=ref(today().slice(0,7)+'-01'),to=ref(today()),kind=ref('all'),worker=ref(''),model=ref(''),busy=ref(false),error=ref(''),loaded=ref(false),data=ref({cuts:[],sewing:[]});
let generation=0;
const norm=v=>String(v??'').trim().replace(/\s+/g,' ').toLowerCase();
const money=v=>new Intl.NumberFormat('id-ID',{style:'currency',currency:'IDR',maximumFractionDigits:0}).format(v||0);
const inPeriod=d=>!!d&&d>=from.value&&d<=to.value;
async function reload(){
 const g=++generation,uid=props.userId;loaded.value=false;data.value={cuts:[],sewing:[]};error.value='';
 if(!uid||!from.value||!to.value||from.value>to.value){busy.value=false;return;}
 busy.value=true;
 try{const u=auth.currentUser;if(!u||u.uid!==uid)throw Error('Silakan masuk kembali.');
 const token=await u.getIdToken();const res=await fetch('/api/combination-production',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},body:JSON.stringify({action:'report',archive:archive.value,from:from.value,to:to.value}),cache:'no-store'});const body=await res.json();if(!res.ok)throw Error(body.message||'Laporan gagal dimuat.');
 if(g===generation&&uid===props.userId){data.value=body;loaded.value=true;emit('scope',!!body.live);}
 }catch(e){if(g===generation)error.value=e.message;}finally{if(g===generation)busy.value=false;}
}
defineExpose({reload});
watch(()=>props.userId,()=>{worker.value='';model.value='';reload();});
watch([from,to],()=>{generation++;loaded.value=false;busy.value=false;data.value={cuts:[],sewing:[]};error.value='';});
onMounted(reload);
const losses=computed(()=>(data.value.defects||[]).filter(d=>!model.value||norm(d.model)===norm(model.value)).sort((a,b)=>b.date.localeCompare(a.date)));
const allRows=computed(()=>[...data.value.cuts.map(x=>({...x,kind:'cut'})),...data.value.sewing.map(x=>({...x,kind:'sew'}))]);
const options=k=>[...new Map(allRows.value.map(x=>x[k]||'Belum tercatat').map(v=>[norm(v),v])).values()].sort((a,b)=>a.localeCompare(b,'id'));
const matches=x=>(!worker.value||norm(x.worker||'Belum tercatat')===norm(worker.value))&&(!model.value||norm(x.model)===norm(model.value));
const cuts=computed(()=>kind.value==='sew'?[]:data.value.cuts.filter(matches));
const sewing=computed(()=>kind.value==='cut'?[]:data.value.sewing.filter(matches));
const rows=computed(()=>{
 const grouped=new Map();
 const group=(x,role)=>{const name=x.worker||'Belum tercatat',key=JSON.stringify([role,x.workerId||norm(name)]);if(!grouped.has(key))grouped.set(key,{key,name,role,main:0,panel:0,sent:0,good:0,reject:0,labor:0,cutEstimate:0,unknown:0,openEstimate:0,open:0});return grouped.get(key);};
 for(const x of cuts.value){const r=group(x,'Tukang potong');if(x.role==='panel')r.panel+=Number(x.qty)||0;else{r.main+=Number(x.qty)||0;if(x.cutRate==null)r.unknown++;else r.cutEstimate+=Number(x.qty)*Number(x.cutRate);}}
 for(const x of sewing.value){const r=group(x,x.serviceType==='pemaklun'?'Pemaklun':'Penjahit');if(inPeriod(x.workDate))r.sent+=Number(x.qty)||0;if(x.status==='reserved'&&inPeriod(x.workDate)){r.open+=Number(x.qty)||0;if(x.suggestedLaborRate==null)r.unknown++;else r.openEstimate+=Number(x.qty)*Number(x.suggestedLaborRate);}if(inPeriod(x.finishedDate)){r.good+=Number(x.good)||0;r.reject+=Number(x.reject)||0;if(x.labor==null)r.unknown++;else r.labor+=Number(x.labor);}}
 return [...grouped.values()].sort((a,b)=>a.role.localeCompare(b.role,'id')||a.name.localeCompare(b.name,'id'));
});
const totals=computed(()=>rows.value.reduce((a,r)=>{for(const k of ['main','panel','sent','good','reject','labor','cutEstimate','unknown','open','openEstimate'])a[k]+=r[k];return a;},{main:0,panel:0,sent:0,good:0,reject:0,labor:0,cutEstimate:0,unknown:0,open:0,openEstimate:0}));
const detail=computed(()=>[...cuts.value.map(x=>({...x,day:x.date,roleLabel:x.role==='panel'?'Potong panel':'Potong utama',output:x.qty,amount:x.role==='main'&&x.cutRate!=null?x.qty*x.cutRate:null})),...sewing.value.flatMap(x=>[...(inPeriod(x.workDate)?[{...x,id:x.id+'-sent',day:x.workDate,roleLabel:'Penyerahan jahit',output:x.qty,amount:null}]:[]),...(inPeriod(x.finishedDate)?[{...x,id:x.id+'-qc',day:x.finishedDate,roleLabel:'Setoran / QC',output:x.good,amount:x.labor}]:[])])].sort((a,b)=>b.day.localeCompare(a.day)));
function csv(){const safe=v=>{let s=String(v??'');if(/^[=+\-@\t\r]/.test(s))s="'"+s;return '"'+s.replace(/"/g,'""')+'"';};const lines=[['Tanggal','Kegiatan','Pekerja','Model','Warna','Ukuran','Hasil','Biaya tercatat/estimasi potong','Sesi','Kain','Roll','Cm per set','Total cm','Cm per yard','Biaya kain'],...detail.value.map(x=>[x.day,x.roleLabel,x.worker,x.model,x.color,x.size,x.output,x.amount,x.session,x.fabric,x.measure?.roll,x.measure?.perCm,x.measure?.totalCm,x.measure?.basis,x.measure?.cost])];const blob=new Blob(['\ufeff'+lines.map(x=>x.map(safe).join(',')).join('\r\n')],{type:'text/csv;charset=utf-8'});const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download='laporan-produksi-'+from.value+'-'+to.value+'.csv';a.click();URL.revokeObjectURL(url);}
const tab=ref('Laporan per Status'),tabs=['Analisis Model','Ringkasan Jadi','Laporan per Status','Laporan Semuanya'];
const status=ref('all'),query=ref(''),archive=ref(false),saving=ref(false),paidDate=ref(today()),notice=ref('');
const report=computed(()=>production.summary(cuts.value,sewing.value,from.value,to.value));
const amount=computed(()=>report.value.totals);
const jobs=computed(()=>report.value.jobs.filter(x=>(status.value==='all'||x.open===(status.value==='open'))&&norm([x.label,x.worker,x.id].join(' ')).includes(norm(query.value))));
const visibleModels=computed(()=>report.value.models.filter(m=>tab.value!=='Ringkasan Jadi'||m.good+m.reject>0));
const subtitle=computed(()=>tab.value==='Ringkasan Jadi'?'Hasil berdasarkan tanggal QC.':tab.value==='Analisis Model'?'Potong dan serah sesuai periode. Dalam proses mencakup pekerjaan yang masih terbuka.':'');
async function post(body){
 if(saving.value||busy.value||!props.subscriptionActive||data.value.archive)return;
 const u=auth.currentUser;
 if(!u||u.uid!==props.userId){error.value='Silakan masuk kembali.';return;}
 saving.value=true;error.value='';notice.value='';
 try{
  const token=await u.getIdToken();
  const response=await fetch('/api/combination-production',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},body:JSON.stringify({...body,independent:!!data.value.independent,live:!!data.value.live,operationId:crypto.randomUUID()})});
  const r=await response.json();
  if(!response.ok)throw Error(r.message||'Perbarui laporan sebelum mencoba lagi.');
  if(r.changed==='workspace'){
   emit('started');worker.value=model.value=query.value='';kind.value=status.value='all';tab.value='Laporan per Status';
   from.value=today().slice(0,7)+'-01';to.value=today();
   notice.value='Produksi baru aktif. Data sebelumnya masuk arsip. Stok Inventaris dan kain tetap.';
  }else notice.value='Pembayaran '+money(r.total)+' tercatat di Produksi.';
  await reload();
 }catch(e){error.value=e.message;}finally{saving.value=false;}
}
function startNew(){
 if(localStorage.getItem('fashion-os-combination-pending-'+props.userId)){error.value='Selesaikan penyimpanan produksi yang tertunda sebelum mulai baru.';return;}
 if(window.confirm('Arsipkan SEMUA potongan, pekerjaan jahit, cacat kain dan hasil QC lama akun ini, termasuk di luar filter tanggal? Laporan aktif akan mulai dari nol. Stok barang jadi dan kain tidak berubah.'))post({action:'startProduction',restart:!!data.value.live,confirmArchive:true,version:data.value.version});
}
function pay(f){
 const items=f.unpaid.slice(0,150),total=items.reduce((n,x)=>n+x.amount,0);
 if(!window.confirm('Sudah membayar '+f.worker+' sebesar '+money(total)+' untuk '+items.length+' pekerjaan '+f.role+' pada '+paidDate.value+'? Hanya mencatat pelunasan di Produksi. Tidak mentransfer uang atau membuat pengeluaran di Keuangan.'))return;
 post({action:'recordWages',ids:items.map(x=>x.id),kind:f.kind,worker:f.worker,workerId:f.workerId,total,date:paidDate.value});
}
function switchArchive(target){
 archive.value=target;worker.value=model.value=query.value='';kind.value=status.value='all';notice.value='';reload();
}
</script>
<template>
<section class="border border-slate-200 rounded-2xl p-4 sm:p-5 mb-5 space-y-4 bg-white">
 <div class="flex flex-wrap justify-between gap-2 items-start"><div><p class="text-xs font-bold tracking-widest text-slate-500">FASHION OS / LAPORAN OPERASIONAL</p><h3 class="text-lg font-bold text-slate-800">Laporan Produksi</h3><p class="text-xs text-slate-500">Pantau pekerjaan, hasil jadi, dan pembayaran per pekerja.</p></div><button type="button" @click="csv" :disabled="!loaded||busy||data.truncated||!detail.length" class="border rounded-lg px-3 py-2 text-sm font-semibold disabled:opacity-50">Ekspor CSV</button></div>
 <div class="grid grid-cols-2 lg:grid-cols-5 gap-2 text-xs font-medium">
  <label>Dari tanggal<input type="date" v-model="from" class="report-field"></label><label>Sampai tanggal<input type="date" v-model="to" class="report-field"></label>
  <label>Jenis pekerjaan<select v-model="kind" class="report-field"><option value="all">Semua</option><option value="cut">Pemotongan</option><option value="sew">Jahit / maklun</option></select></label>
  <label>Pekerja<select v-model="worker" class="report-field"><option value="">Semua</option><option v-for="x in options('worker')" :key="x">{{x}}</option></select></label>
  
  <label>Model<select v-model="model" class="report-field"><option value="">Semua</option><option v-for="x in options('model')" :key="x">{{x}}</option></select></label>
 </div>
 <div class="flex gap-2 items-center"><button type="button" @click="reload" :disabled="busy||!from||!to||from>to" class="bg-indigo-600 text-white rounded-lg px-4 py-2 text-sm font-semibold disabled:opacity-50">{{busy?'Memuat…':'Tampilkan laporan'}}</button><span v-if="loaded" class="text-xs text-slate-500">{{from}} — {{to}}</span></div>
 <p v-if="error" role="alert" class="text-sm text-red-700">{{error}}</p><p v-if="data.truncated" class="text-sm text-amber-800">Data melebihi batas laporan. Persempit tanggal sebelum menghitung upah.</p>
 <div v-if="loaded" class="flex items-center justify-between flex-wrap gap-3 rounded-xl bg-slate-50 p-3">
  <template v-if="!data.live"><div class="text-sm"><b>Mulai dari nol</b><p>Arsipkan seluruh data produksi lama akun ini. Inventaris dan stok kain tetap.</p></div>
   <button class="secondary" :disabled="saving||!subscriptionActive" @click="startNew">Mulai produksi baru</button></template>
  <template v-else><button v-if="!data.independent&&!data.archive" class="secondary" :disabled="saving||!subscriptionActive" @click="startNew">Mulai produksi baru</button>
   <button v-if="data.independent&&!data.archive" class="secondary" @click="switchArchive('trial')">Arsip uji coba</button>
   <strong>{{data.archive?'Arsip produksi sebelumnya · hanya lihat':'Produksi aktif'}}</strong>
   <button class="secondary" :disabled="saving" @click="switchArchive(!data.archive)">{{data.archive?'Kembali ke produksi aktif':'Lihat arsip sebelumnya'}}</button></template>
 </div>
 <p v-if="notice" role="status" class="text-emerald-800 text-sm">{{notice}}</p>
 <template v-if="loaded&&!data.truncated">
  <div class="grid grid-cols-2 gap-3 lg:grid-cols-4">
   <div class="metric bg-amber-50">Sedang proses jahit<strong>{{amount.open}} pcs</strong><small>Semua pekerjaan terbuka</small></div>
   <div class="metric bg-emerald-50">Selesai · lolos QC<strong>{{amount.good}} pcs</strong><small>Tidak lolos {{amount.reject}} pcs</small></div>
   <div class="metric">Jasa potong kain<strong>{{money(amount.cut)}}</strong><small>{{totals.main}} set utama · {{totals.panel}} panel</small></div>
   <div class="metric">Jasa jahit dan maklun<strong>{{money(amount.sew)}}</strong><small>Berdasarkan setoran QC</small></div>
  </div>
  <p v-if="data.defectsTruncated" class="text-amber-800">Persempit rentang tanggal untuk melihat seluruh cacat kain.</p>
  <details v-else-if="losses.length" class="border rounded-xl p-3 text-sm">
   <summary class="cursor-pointer font-semibold">Cacat kain · {{losses.length}} catatan · {{money(losses.reduce((n,d)=>n+d.cost,0))}}</summary>
   <p class="text-slate-500 mt-2">Mengikuti tanggal dan model, terpisah dari upah dan HPP.</p>
   <div v-for="d in losses" :key="d.id" class="flex flex-wrap justify-between gap-2 py-2 border-t mt-2"><span>{{d.date}} · {{d.model}} · {{d.color}} · {{d.size}} · {{d.fabric}} · {{d.part}} · {{d.cm}} cm</span><b>{{money(d.cost)}}</b></div>
  </details>
  <div class="flex flex-wrap gap-2"><button v-for="name in tabs" :key="name" class="secondary" :aria-pressed="tab===name" @click="tab=name">{{name}}</button></div>
  <template v-if="tab==='Laporan per Status'">
   <div class="flex flex-wrap gap-2"><select v-model="status" aria-label="Status produksi" class="report-field !w-auto"><option value="all">Semua status</option><option value="open">Sedang proses</option><option value="done">Selesai</option></select>
    <input class="report-field flex-1 min-w-40" v-model="query" placeholder="Cari model, pekerja atau kode batch" aria-label="Cari pekerjaan">
   </div>
   <div class="overflow-auto max-h-96"><table class="report-table"><thead><tr><th>Status</th><th>Model · warna · ukuran</th><th>Pekerja</th><th>Diserahkan</th><th>Jumlah</th><th>Lolos / gagal QC</th><th>Selesai</th><th>Jasa</th></tr></thead>
    <tbody><tr v-for="j in jobs" :key="j.id"><td><b :class="j.open?'text-amber-700':'text-emerald-700'">{{j.open?'Sedang proses':'Selesai'}}</b></td><td>{{j.label}}<small class="block text-slate-500">{{j.id}}</small></td><td>{{j.worker||'—'}}</td><td>{{j.workDate}}</td><td>{{j.qty}} pcs</td><td>{{j.open?'—':j.good+' / '+j.reject}}</td><td>{{j.finishedDate||'—'}}</td><td>{{j.open?(j.suggestedLaborRate==null?'—':'Est. '+money(j.qty*j.suggestedLaborRate)):j.labor==null?'—':money(j.labor)}}</td></tr></tbody>
   </table></div>
   <p v-if="!jobs.length" class="text-sm text-slate-600">Belum ada pekerjaan jahit sesuai pilihan.</p>
   <p class="text-xs text-slate-500">Pekerjaan terbuka tetap terlihat meski diserahkan sebelum periode ini. Estimasi jahit berjalan {{money(amount.estimate)}} belum masuk tagihan. Pekerjaan selesai mengikuti tanggal QC.</p>
  </template>
  <template v-else-if="tab==='Laporan Semuanya'">
   <div class="overflow-auto max-h-96"><table class="report-table"><thead><tr><th>Tanggal</th><th>Kegiatan</th><th>Pekerja</th><th>Varian</th><th>Jumlah</th><th>Kain terpakai</th><th>Jasa</th></tr></thead>
    <tbody><tr v-for="x in detail" :key="x.id"><td>{{x.day}}</td><td>{{x.roleLabel}}</td><td>{{x.worker||'—'}}</td><td>{{x.model}} · {{x.color}} · {{x.size}}</td><td>{{x.output}}</td><td><template v-if="x.measure">{{x.fabric}} · Roll {{x.measure.roll}}<br>{{x.measure.perCm}} cm × {{x.qty}} = {{x.measure.totalCm}} cm<br>{{money(x.measure.cost)}}</template><span v-else>—</span></td><td>{{x.amount==null?'—':money(x.amount)}}</td></tr></tbody></table></div>
   <p v-if="!detail.length">Belum ada kegiatan dalam periode ini.</p>
  </template>
  <template v-else>
   <p class="text-sm">{{subtitle}}</p>
   <div class="overflow-auto max-h-96"><table class="report-table"><thead><tr><th>Model · warna · ukuran</th><template v-if="tab==='Analisis Model'"><th>Potong utama</th><th>Panel</th><th>Diserahkan</th><th>Proses</th><th>Jasa potong</th></template><th>Lolos QC</th><th>Gagal QC</th><th>Jasa jahit</th></tr></thead>
   <tbody><tr v-for="m in visibleModels" :key="m.key"><td>{{m.label}}</td><template v-if="tab==='Analisis Model'"><td>{{m.main}}</td><td>{{m.panel}}</td><td>{{m.sent}}</td><td>{{m.open}}</td><td>{{money(m.cut)}}</td></template><td>{{m.good}}</td><td>{{m.reject}}</td><td>{{money(m.labor)}}</td></tr></tbody></table></div>
   <p v-if="!visibleModels.length">Belum ada hasil sesuai pilihan.</p>
  </template>
  <div class="border-t pt-4 space-y-3">
   <h3 class="font-bold text-lg">Pembayaran pekerja</h3>
   <div class="grid gap-2 sm:grid-cols-3">
    <div class="metric">Total jasa<strong>{{money(amount.cut+amount.sew)}}</strong></div>
    <div class="metric">Sudah dibayar<strong>{{money(amount.paid)}}</strong></div>
    <div class="metric bg-indigo-50">Sisa pembayaran<strong>{{money(amount.due)}}</strong></div>
   </div>
   <p class="text-xs text-slate-600">Jasa potong memakai tarif per set utama. Panel tidak ditagih dua kali. Pembayaran mengikuti pekerjaan yang dipilih berdasarkan tanggal potong atau QC. Pencatatan di sini tidak mengirim uang atau menambah pengeluaran Keuangan.</p>
   <p v-if="amount.unknown" class="text-amber-800 text-sm">{{amount.unknown}} pekerjaan tanpa tarif belum termasuk total.</p>
   <label v-if="!data.archive&&amount.due" class="block text-sm">Tanggal pembayaran<input class="report-field !w-auto" type="date" v-model="paidDate" :max="today()"></label>
   <div class="overflow-auto"><table class="report-table"><thead><tr><th>Pekerja</th><th>Jasa</th><th>Total</th><th>Terbayar</th><th>Sisa</th><th>Status pembayaran</th></tr></thead>
   <tbody><tr v-for="f in report.fees" :key="f.key"><td>{{f.worker||'Tanpa nama'}}</td><td>{{f.role}}</td><td>{{money(f.total)}}</td><td>{{money(f.paid)}}<small class="block">{{[...f.dates].join(', ')}}</small></td><td>{{money(f.due)}}</td><td>
    <button v-if="f.due&&!data.archive&&f.worker" class="secondary" :disabled="saving||!subscriptionActive||!paidDate||paidDate>today()" @click="pay(f)">Catat lunas{{f.unpaid.length>150?' · 150 baris':''}}</button>
    <span v-else>{{f.due?'Belum dibayar':f.unknown?'Tarif belum lengkap':f.paid?'Lunas':'—'}}</span>
   </td></tr></tbody></table></div>
   <p v-if="!report.fees.length" class="text-sm">Belum ada jasa yang ditagihkan.</p>
  </div>
  <details><summary class="text-indigo-700 cursor-pointer font-semibold text-sm">Produktivitas per pekerja</summary>
  <div class="overflow-x-auto"><table class="report-table"><thead><tr><th>Pekerja</th><th>Jenis</th><th>Utama</th><th>Panel</th><th>Diserahkan</th><th>Lolos QC</th><th>Tidak lolos</th><th>Estimasi cutting</th><th>Jasa aktual</th><th>Estimasi jasa terbuka</th></tr></thead><tbody><tr v-for="r in rows" :key="r.key"><td><strong>{{r.name}}</strong></td><td>{{r.role}}</td><td>{{r.main}}</td><td>{{r.panel}}</td><td>{{r.sent}}</td><td>{{r.good}}</td><td>{{r.reject}}</td><td>{{r.role==='Tukang potong'?money(r.cutEstimate):'—'}}<small v-if="r.unknown" class="block text-amber-700">Tarif belum lengkap</small></td><td>{{r.role==='Tukang potong'?'—':money(r.labor)}}</td><td>{{r.role==='Tukang potong'?'—':money(r.openEstimate)}}</td></tr><tr v-if="!rows.length"><td colspan="10">Tidak ada data sesuai filter.</td></tr></tbody></table></div>
  </details>
 </template>
</section>
</template>
<style scoped>
.secondary{font-size:13px;line-height:1.3;border-radius:10px;border:1px solid #cbd5e1;color:#334155;background:white;padding:10px 13px;font-weight:600}
.secondary:hover,.secondary[aria-pressed=true]{color:white;background:#4338ca;border-color:#4338ca}
.secondary:disabled{opacity:.5}
.report-table thead th{position:sticky;top:0;background:#f1f5f9}

.report-field{display:block;width:100%;padding:8px;margin-top:4px;border:1px solid #cbd5e1;border-radius:8px;background:white;font-size:13px}.metric{border:1px solid #e2e8f0;border-radius:10px;padding:12px;font-size:12px;color:#64748b}.metric strong{display:block;color:#1e293b;font-size:19px;font-weight:700;margin-top:5px}.metric small{display:block}.report-table{width:100%;border-collapse:collapse;font-size:12px;white-space:nowrap}.report-table th,.report-table td{text-align:left;padding:10px;border-bottom:1px solid #e2e8f0}.report-table th{background:#f8fafc;color:#475569;font-weight:700;position:sticky;top:0}
</style>