import assert from "node:assert/strict";
import test from "node:test";
import { groupBatchFailures, IMPORT_BATCH_SIZE, runImportBatches } from "../lib/import-batch.ts";

for(const total of [1,5,20,53,100,130]){
  test(`${total} selecionadas são consolidadas em sublotes de até ${IMPORT_BATCH_SIZE}`,async()=>{
    const items=Array.from({length:total},(_,index)=>({id:index+1,draft:`edição ${index+1}`}));
    const calls:number[][]=[];
    const result=await runImportBatches(items,async(chunk)=>{
      calls.push(chunk.map((item)=>item.id));
      return {status:200,payload:{results:chunk.map((item)=>({id:item.id,ok:true,state:"Revisada"}))}};
    });
    assert.equal(calls.length,Math.ceil(total/IMPORT_BATCH_SIZE));
    assert.ok(calls.every((chunk)=>chunk.length<=IMPORT_BATCH_SIZE));
    assert.deepEqual(calls.flat(),items.map((item)=>item.id));
    assert.deepEqual(result.map((item)=>item.id),items.map((item)=>item.id));
    assert.equal(result.filter((item)=>item.ok).length,total);
    const confirmed=await runImportBatches(result.filter((item)=>item.ok&&item.state==="Revisada"),async(chunk)=>({status:200,payload:{results:chunk.map((item)=>({id:item.id,state:"Importada"}))}}));
    assert.equal(confirmed.filter((item)=>item.ok&&item.state==="Importada").length,total);
  });
}

test("falhas individuais e sublotes não descartam dados locais nem impedem os próximos",async()=>{
  const drafts=Array.from({length:20},(_,index)=>({id:index+1,year:index===9?"inválido":"2030",comment:`local ${index+1}`}));
  const dirty=new Set(drafts.map((item)=>item.id));
  const selected=drafts.map((item)=>item.id);
  let calls=0;
  const result=await runImportBatches(drafts,async(chunk)=>{
    calls++;
    if(calls===3)throw new Error("transport");
    return {status:200,payload:{results:chunk.map(({id,year})=>year==="inválido"?{id,ok:false,reason:"Ano inválido"}:{id,ok:true,state:"Revisada"})}};
  });
  for(const row of result)if(row.ok)dirty.delete(row.id);
  assert.equal(result.filter((item)=>item.ok).length,17);
  assert.deepEqual([...dirty],[5,6,10]);
  assert.deepEqual(selected,drafts.map((item)=>item.id));
  assert.equal(drafts[9].year,"inválido");
  assert.equal(drafts[4].comment,"local 5");
  assert.equal(calls,Math.ceil(20/IMPORT_BATCH_SIZE));
  assert.equal(groupBatchFailures(result).length,2);
});

test("429 admite uma tentativa adicional; timeout ambíguo não sofre retry",async()=>{
  let calls=0;
  const result=await runImportBatches([{id:1},{id:2}],async(chunk)=>{
    calls++;
    return calls===1?{status:429,payload:{error:"Limite temporário"}}:{status:200,payload:{results:chunk.map((row)=>({id:row.id,ok:true}))}};
  });
  assert.equal(calls,2);assert.equal(result.filter((row)=>row.ok).length,2);
  calls=0;
  const ambiguous=await runImportBatches([{id:1}],async()=>{calls++;return {status:504,payload:{error:"Timeout; confira o estado salvo."}};});
  assert.equal(calls,1);assert.equal(ambiguous[0].ok,false);
  assert.match(ambiguous[0].reason||"",/confira/i);
});

test("salvar e confirmar sequencialmente só envia revisadas, sem repetir IDs",async()=>{
  const seen:number[]=[];
  const saved=await runImportBatches(Array.from({length:53},(_,i)=>({id:i+1})),async(chunk)=>({status:200,payload:{results:chunk.map(({id})=>id%10===0?{id,ok:false,reason:"Pendência"}:{id,ok:true,state:"Revisada"})}}));
  const confirmed=await runImportBatches(saved.filter((item)=>item.ok&&item.state==="Revisada"),async(chunk)=>{
    seen.push(...chunk.map((item)=>item.id));
    return {status:200,payload:{results:chunk.map(({id})=>({id,state:"Importada"}))}};
  });
  assert.equal(saved.filter((row)=>row.ok).length,48);
  assert.equal(confirmed.filter((row)=>row.ok).length,48);
  assert.equal(new Set(seen).size,48);
  assert.ok(seen.every((id)=>id%10!==0));
});
