const test=require('node:test');
const assert=require('node:assert/strict');
const {recipe,componentKey,allocateLots,calcCutCost,qcCost,cutOutput,planMassCuts,bagRepairDetails,rollBalanceKind}=require('../server/combination-production.cjs');
const r={pattern:'SALFA-V1',mainFabric:'Golden Crush',panelName:'Panel tengah',panelFabric:'Golden Crush',panelColor:'Cream',panelYard:0.6};
const black={id:'M1',namaModel:'Salfa',warna:'Hitam',ukuran:'M',combinationRecipe:r};
const mah={...black,id:'M2',warna:'Mahogany'};
test('same panel across colors, isolate sizes, patterns and main variants',()=>{
    assert.equal(componentKey(black,'panel'),componentKey(mah,'panel'));
    assert.notEqual(componentKey(black,'main'),componentKey(mah,'main'));
    assert.notEqual(componentKey(black,'panel'),componentKey({...mah,ukuran:'XL'},'panel'));
    assert.notEqual(componentKey(black,'panel'),componentKey({...mah,combinationRecipe:{...r,pattern:'V2'}},'panel'));
});
test('FIFO: 10 old plus 12 new, 18 remain, exact cost preserved',()=>{
    const result=allocateLots([{id:'C2',createdMs:2,remaining:30,costRemaining:270000},{id:'C1',createdMs:1,remaining:10,costRemaining:80000}],22);
    assert.deepEqual(result.map(x=>[x.qty,x.cost,x.remaining,x.costRemaining]),[[10,80000,0,0],[12,108000,18,162000]]);
    assert.throws(()=>allocateLots([{id:'C1',remaining:10,costRemaining:80000}],22),/kurang/);
});
test('rounding preserves residual cost; QC HPP excludes unused lots',()=>{
    const a=allocateLots([{id:'X',remaining:3,costRemaining:100}],2)[0];
    assert.equal(a.cost+a.costRemaining,100);
    assert.equal(qcCost(1618000,330000,110000,22).hpp,93545.45);
    assert.equal(qcCost(1000,0,0,0).hpp,null);
    assert.equal(calcCutCost({hargaBeliPerYard:10000,jumlahBeliYard:50,biayaAdminBatch:1000},10),100200);
    assert.throws(()=>recipe({...r,panelYard:0}));
});

test('mixed scraps: preserve unknown cost status, no fictitious yard movement',()=>{
    assert.deepEqual(bagRepairDetails({bagCostStatus:'unknown',confirmBagUnknown:true,totalCm:''}),{sourceCode:'Karung sisa produksi',bagCostStatus:'unknown',costUnverified:true,totalCm:null,cost:0,yard:0});
    assert.equal(bagRepairDetails({bagCostStatus:'charged',confirmBagCharged:true,totalCm:80}).costUnverified,false);
    assert.throws(()=>bagRepairDetails({bagCostStatus:'charged'}));
    assert.throws(()=>bagRepairDetails({bagCostStatus:'unknown'}));
    assert.throws(()=>bagRepairDetails({bagCostStatus:'charged',confirmBagCharged:true,totalCm:-1}));
});
test('roll balance recommendations are based on recorded yard',()=>{
    assert.equal(rollBalanceKind({jumlahBeliYard:60,sisaYard:25}),'used');
    assert.equal(rollBalanceKind({jumlahBeliYard:60,sisaYard:60}),'full');
    assert.equal(rollBalanceKind({sisaYard:25}),'unknown');
});

test('actual output, estimate and discrepancy use 90 cm per yard',()=>{
    const a=cutOutput(135,19,30);
    assert.equal(a.estimatedQty,20);assert.equal(a.delta,-1);assert.equal(a.yard,28.5);
    assert.equal(cutOutput(135,19,30,30).yard,30);
    assert.equal(cutOutput(135,20,30).delta,0);
    assert.equal(cutOutput(135,'',30).yard,null);
    const stock={id:'F1',namaKain:'Golden Crush',warna:'Hitam',sisaYard:30,jumlahBeliYard:30,hargaBeliPerYard:10000};
    const row={modelId:'M1',role:'main',fabricId:'F1',method:'output',qty:19,lengthCm:135};
    const plan=planMassCuts([row],[black],new Map([['F1',stock]]));
    assert.equal(plan.remaining.get('F1'),1.5);assert.equal(plan.planned[0].measurement.delta,-1);assert.equal(plan.planned[0].cost,285000);
    assert.throws(()=>planMassCuts([{...row,qty:21}],[black],new Map([['F1',stock]])),/melebihi saldo/);
});
