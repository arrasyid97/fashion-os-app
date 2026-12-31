const test=require('node:test');
const assert=require('node:assert/strict');
const source=require('node:fs').readFileSync(require.resolve('../src/model-management.js'),'utf8');
const mod=import('data:text/javascript;base64,'+Buffer.from(source).toString('base64'));
const key='biayaProsesLainnya';
const rows=[5000,5000,8000,9000,3000].map((v,i)=>({
 id:String(i),namaModel:i===4?'B':'A',ukuran:i<2?'M':'L',warna:i%2?'Merah':'Hitam',
 [key]:v,hargaCutting:1000+i,amparCm:180
}));
const amounts=rs=>rs.map(r=>r[key]);
const scopes=(process,cut='one')=>({[key]:process,hargaCutting:cut});
test('Per varian, per ukuran dan semua ukuran tetap terpisah antar model',async()=>{
 const {rateEditPlan,applyRatePlans,verifyRatePlans}=await mod;
 for(const [scope,expected] of [['one',[15000,5000,8000,9000,3000]],['size',[15000,15000,8000,9000,3000]],['all',[15000,15000,15000,15000,3000]]]){
  const plan=rateEditPlan(rows,{...rows[0],[key]:'15.000'},scopes(scope));
  const saved=applyRatePlans(rows,plan);
  assert.deepEqual(amounts(saved),expected);
  assert.deepEqual(saved.map(r=>r.hargaCutting),rows.map(r=>r.hargaCutting));
  verifyRatePlans(saved,plan);
  assert.throws(()=>verifyRatePlans(rows,plan));
 }
});
test('Cutting massal tidak mengubah proses lain. Nol berlaku untuk ukuran terpilih',async()=>{
 const {rateEditPlan,applyRatePlans}=await mod;
 for(const zero of [false,true]){
  const plans=rateEditPlan(rows,{...rows[0],hargaCutting:'2.500',...(zero?{[key]:'0'}:{})},scopes(zero?'size':'one','all'));
  const saved=applyRatePlans(rows,plans);
  assert.deepEqual(amounts(saved),zero?[0,0,8000,9000,3000]:amounts(rows));
  assert.deepEqual(saved.map(r=>r.hargaCutting),[2500,2500,2500,2500,1004]);
 }
});
test('Tarif lama tidak menimpa perubahan terbaru, kolom lain tidak ikut tersimpan',async()=>{
 const {rateEditPlan,applyRatePlans}=await mod;
 const live=rows.map(r=>({...r,[key]:9500}));
 assert.deepEqual(applyRatePlans(live,rateEditPlan(rows,rows[0],scopes('one'))),live);
 assert.throws(()=>applyRatePlans(live,rateEditPlan(rows,{...rows[0],[key]:500},scopes('size'))));
 assert.throws(()=>rateEditPlan(rows,{...rows[0],ukuran:'S'},scopes('size')));
});
test('Varian baru hanya mewarisi tarif seragam dan menyimpan angka yang dimasukkan',async()=>{
 const {newSizeTemplate,buildExistingVariants,parseModelRate,ratePatch}=await mod;
 assert.equal(newSizeTemplate(rows.slice(0,2),'M')[key],5000);
 const draft=newSizeTemplate(rows.slice(2,4),'L');
 assert.equal(draft[key],'');
 const create=()=>buildExistingVariants(rows,'A',['Putih'],[draft]);
 assert.throws(create);
 draft[key]='12.500';
 assert.equal(create().fresh[0][key],12500);
 assert.deepEqual(ratePatch({[key]:'12500',hargaCutting:''}),{[key]:12500});
 for(const value of ['1.5','25.00','1e4','-2000','',null])assert.throws(()=>parseModelRate(value));
});
