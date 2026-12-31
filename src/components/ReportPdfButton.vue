<script setup>
/* global defineProps */
import {inject,ref,onUnmounted} from 'vue';
import {auth} from '../firebase.js';
const props=defineProps({build:{type:Function,required:true},disabled:Boolean,label:{type:String,default:'Unduh PDF'}});
const protect=inject('protectReportPdf');
const busy=ref(false),message=ref('');
let mounted=true;
onUnmounted(()=>{mounted=false;});
function download(){
 if(busy.value||props.disabled)return;
 const uid=auth.currentUser?.uid;
 message.value='';
 protect(async()=>{
  if(!mounted||props.disabled||busy.value)return;
  busy.value=true;
  try{
   const [{jsPDF},{default:pdf}]=await Promise.all([import('jspdf'),import('../../server/business-pdf.cjs')]);
   if(!uid||!mounted||props.disabled||auth.currentUser?.uid!==uid)throw Error('Data berubah. Silakan coba lagi.');
   const report=props.build();
   const stamp=new Date(Date.now()+7*3600000).toISOString().slice(0,16).replace('T',' ');
   const doc=pdf.render(jsPDF,report,stamp);
   doc.save('Fashion-OS-'+report.title.replace(/[^a-z0-9]+/gi,'-')+'-'+stamp.replace(/[ :]/g,'-')+'.pdf');
   message.value=doc.getNumberOfPages()+' halaman';
  }catch(e){message.value='PDF gagal. '+e.message;}
  finally{busy.value=false;}
 });
}
</script>
<template>
 <div class="inline-flex flex-wrap items-center gap-2">
  <button type="button" :disabled="disabled||busy" @click="download" class="inline-flex items-center gap-2 rounded-xl bg-teal-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-teal-800 disabled:opacity-50">
   <svg aria-hidden="true" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5"/></svg>
   {{busy?'Menyiapkan…':label}}
  </button>
  <span role="status" class="text-xs">{{message}}</span>
 </div>
</template>
