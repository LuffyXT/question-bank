import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import ts from "typescript";

test("catálogo compartilhado deduplica requisições, separa inativos e invalida após mutação",async()=>{
  const listeners=new Map<string,()=>void>();
  const calls:string[]=[];
  const source=ts.transpileModule(readFileSync("lib/client-meta.ts","utf8"),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
  const evaluated={exports:{} as {getMeta:(inactive?:boolean)=>Promise<{years:number[]}>;invalidateMeta:()=>void}};
  runInNewContext(source,{module:evaluated,exports:evaluated.exports,window:{addEventListener:(name:string,fn:()=>void)=>listeners.set(name,fn)},Date,Map,
    fetch:async(url:string)=>{calls.push(url);return {ok:true,json:async()=>({years:[2037]})};},
  });
  const {getMeta}=evaluated.exports;
  const [a,b]=await Promise.all([getMeta(),getMeta()]);
  assert.deepEqual(a.years,[2037]);assert.deepEqual(b.years,[2037]);assert.equal(calls.length,1);
  await getMeta(true);assert.deepEqual(calls,["/api/meta","/api/meta?includeInactive=1"]);
  listeners.get("bank-meta-changed")?.();await getMeta();assert.equal(calls.length,3);
});
