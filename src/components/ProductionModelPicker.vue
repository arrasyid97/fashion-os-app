<template>
<div>
    <label class="block text-xs font-medium">Model Produk</label>
    <input ref="field" type="text" :value="query" :disabled="disabled" :placeholder="chosen ? modelLabel(chosen) : 'Ketik min. 2 huruf / angka'" autocomplete="off" class="mt-1 w-full border rounded-md p-2 text-sm bg-white" @input="onInput" @focus="open=true" @keydown.escape="close" @keydown.down.prevent="move(1)" @keydown.up.prevent="move(-1)" @keydown.enter.prevent="chooseActive" @blur="close">
    <p v-if="chosen && !open" class="text-xs text-slate-600 mt-1">{{ modelLabel(chosen) }} <button type="button" :disabled="disabled" class="text-indigo-600 font-semibold ml-1" @click="begin">Ganti</button></p>
    <div v-if="open && !disabled" class="border rounded-md shadow bg-white mt-1 max-h-56 overflow-y-auto">
        <p v-if="normalizedLength < 2" class="p-2 text-xs text-slate-500">Ketik minimal 2 karakter, misal sa, hit, XL, 12.</p>
        <p v-else-if="!results.length" class="p-2 text-xs text-slate-500">Model tidak ditemukan.</p>
        <button v-for="(m,i) in results" :key="m.id" type="button" class="block text-left w-full p-2 border-b text-sm hover:bg-indigo-50" :class="i===active?'bg-indigo-50':''" @mousedown.prevent @click="choose(m)"><strong>{{ modelLabel(m) }}</strong><span v-if="m.combinationRecipe" class="block text-xs text-indigo-600">Bahan kombinasi</span></button>
    </div>
</div>
</template>
<script>
import {searchModels,searchNormalize,modelLabel} from '../production-form.js';
export default {
    name:'ProductionModelPicker',
    props:{models:{type:Array,default:()=>[]},modelValue:{type:String,default:''},disabled:Boolean},
    emits:['update:modelValue','select'],
    data(){return {query:'',open:false,active:0};},
    computed:{
        chosen(){return this.models.find(m=>m.id===this.modelValue);},
        results(){return searchModels(this.models,this.query);},
        normalizedLength(){return searchNormalize(this.query).replace(/\s/g,'').length;}
    },
    watch:{modelValue(){this.query='';this.open=false;this.active=0;}},
    methods:{
        modelLabel,
        onInput(e){this.query=e.target.value;this.open=true;this.active=0;},
        begin(){this.query='';this.open=true;this.$nextTick(()=>this.$refs.field?.focus());},
        close(){this.open=false;this.query='';this.active=0;},
        choose(m){if(!m||this.disabled)return;this.$emit('update:modelValue',m.id);this.$emit('select',m);this.close();},
        move(delta){this.open=true;if(this.results.length)this.active=(this.active+delta+this.results.length)%this.results.length;},
        chooseActive(){if(this.open&&this.results.length)this.choose(this.results[this.active]);}
    }
};
</script>
