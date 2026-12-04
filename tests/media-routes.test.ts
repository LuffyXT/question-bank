import assert from "node:assert/strict";
import test from "node:test";
import { DatabaseSync } from "node:sqlite";
import { readFileSync,readdirSync } from "node:fs";
import { resolve,dirname } from "node:path";
import { createRequire } from "node:module";
import { runInNewContext } from "node:vm";
import ts from "typescript";

const png=new Uint8Array([137,80,78,71,13,10,26,10,0,0,0,0]);
const nativeRequire=createRequire(import.meta.url);

function fixture(){
  const sqlite=new DatabaseSync(":memory:");sqlite.exec("PRAGMA foreign_keys=ON");
  for(const file of readdirSync("drizzle").filter((name)=>name.endsWith(".sql")).sort())sqlite.exec(readFileSync(`drizzle/${file}`,"utf8"));
  const files=new Map<string,{bytes:ArrayBuffer;mime:string}>();
  let loggedIn=true,failR2=false,failDb=false;
  function prepare(sql:string,args:unknown[]=[]){
    function execute(){if(failDb&&/INSERT INTO media_assets/.test(sql)){failDb=false;throw new Error("simulated DB failure");}
      const results=sqlite.prepare(sql).all(...args as []);return {results,meta:{changes:sqlite.prepare("SELECT changes() AS n").get()?.n}};}
    return {bind:(...values:unknown[])=>prepare(sql,values),first:async()=>execute().results[0]??null,all:async()=>execute(),run:async()=>execute(),execute};
  }
  const db={prepare,batch:async(statements:ReturnType<typeof prepare>[])=>{
    sqlite.exec("BEGIN");try{const results=statements.map((statement)=>statement.execute());sqlite.exec("COMMIT");return results;}catch(error){sqlite.exec("ROLLBACK");throw error;}
  }};
  const cache=new Map<string,Record<string,unknown>>();
  function load(file:string):Record<string,(...args:unknown[])=>Promise<Response>>{
    const path=resolve(file.replace(/^app\/api\//,"worker/domain/api/"));if(cache.has(path))return cache.get(path) as ReturnType<typeof load>;
    const compiledModule={exports:{}};cache.set(path,compiledModule.exports);
    const source=ts.transpileModule(readFileSync(path,"utf8"),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,esModuleInterop:true}}).outputText;
    function localRequire(name:string):unknown{
      if(name==="@/db")return {getD1:()=>db};
      if(name==="@/lib/server/session-user")return {getSessionUser:async()=>loggedIn?{email:"qa@example.com"}:null};
      if(name==="@/lib/server/r2-media")return {requestMediaObject:async(key:string,method:string,body?:ArrayBuffer,mime?:string)=>{
        if(failR2)return new Response(null,{status:403});
        if(method==="PUT"){files.set(key,{bytes:body!,mime:mime!});return new Response(null,{status:200});}
        if(method==="GET"){const found=files.get(key);return found?new Response(found.bytes,{status:200,headers:{etag:'"qa-etag"'}}):new Response(null,{status:404});}
        files.delete(key);return new Response(null,{status:204});
      }};
      if(name==="next/server")return {NextResponse:{json:(value:unknown,init?:ResponseInit)=>Response.json(value,init)}};
      if(name.startsWith("@/")||name.startsWith("."))return load(resolve(name.startsWith("@/")?process.cwd():dirname(path),name.startsWith("@/")?name.slice(2):name)+".ts");
      return nativeRequire(name);
    }
    runInNewContext(source,{module:compiledModule,exports:compiledModule.exports,require:localRequire,console:{error:()=>{}},crypto:globalThis.crypto,File,FormData,Headers,Response,URL,AbortSignal,Map,Set,ArrayBuffer,Uint8Array});
    return compiledModule.exports as ReturnType<typeof load>;
  }
  const question=()=>{
    const discipline=sqlite.prepare("INSERT INTO disciplines (name,slug,normalized_name) VALUES ('QA','qa','qa') RETURNING id").get() as {id:number};
    return (sqlite.prepare("INSERT INTO questions (statement,discipline_id) VALUES ('Questão QA',?) RETURNING id").get(discipline.id) as {id:number}).id;
  };
  async function call(route:string,method:string,{id,owner="question",file,body,mediaId,origin="https://qa.local"}:{id?:number;owner?:string;file?:File;body?:unknown;mediaId?:number;origin?:string}={}){
    const form=new FormData();if(owner)form.set("owner",owner);if(id)form.set("id",String(id));if(file)form.set("file",file);
    const url=`https://qa.local/api/media${mediaId?`/${mediaId}`:""}?owner=${owner}&id=${id||""}&key=arbitrary`;
    const request={url,nextUrl:new URL(url),headers:new Headers({origin,"sec-fetch-site":"same-origin"}),formData:async()=>form,json:async()=>body};
    return load(route)[method](request,{params:Promise.resolve({id:String(mediaId||0)})});
  }
  return {sqlite,files,question,call,close:()=>sqlite.close(),unauthorized:()=>{loggedIn=false;},failR2:()=>{failR2=true;},failDb:()=>{failDb=true;}};
}

const mediaRoute="app/api/media/route.ts",singleRoute="app/api/media/[id]/route.ts",orderRoute="app/api/media/order/route.ts";
const file=()=>new File([png],"figura.png",{type:"image/png"});

test("upload, mídia privada, descrição, ordem e exclusão funcionam sem chave arbitrária",async(t)=>{
  const f=fixture();t.after(f.close);const id=f.question();
  const first=await f.call(mediaRoute,"POST",{id,file:file()});
  assert.equal(first.status,201);const a=(await first.json() as {imageId:number}).imageId;
  const second=await f.call(mediaRoute,"POST",{id,file:file()});
  assert.equal(second.status,201);const b=(await second.json() as {imageId:number}).imageId;
  assert.equal(f.files.size,2);
  const patched=await f.call(singleRoute,"PATCH",{mediaId:a,body:{altText:"Gráfico com duas barras"}});assert.equal(patched.status,200);
  assert.equal((await f.call(orderRoute,"POST",{body:{owner:"question",id,ids:[b,a]}})).status,200);
  const listed=await f.call(mediaRoute,"GET",{id});const images=(await listed.json() as {images:Array<{id:number;altText:string}>}).images;
  assert.deepEqual(images.map((image)=>image.id),[b,a]);assert.equal(images[1].altText,"Gráfico com duas barras");
  const read=await f.call(singleRoute,"GET",{mediaId:a});assert.equal(read.status,200);
  assert.equal(read.headers.get("content-type"),"image/png");assert.equal(read.headers.get("x-content-type-options"),"nosniff");
  assert.deepEqual(new Uint8Array(await read.arrayBuffer()),png);
  assert.equal((await f.call(singleRoute,"DELETE",{mediaId:a})).status,200);
  assert.equal((await f.call(singleRoute,"GET",{mediaId:a})).status,404);
  assert.equal(f.files.size,1);
});

test("upload inválido ou falha no D1 não deixa objeto no R2",async(t)=>{
  const f=fixture();t.after(f.close);const id=f.question();
  const bad=await f.call(mediaRoute,"POST",{id,file:new File([png],"figura.png",{type:"image/svg+xml"})});
  assert.equal(bad.status,400);assert.equal(f.files.size,0);
  f.failDb();const failed=await f.call(mediaRoute,"POST",{id,file:file()});
  assert.equal(failed.status,500);assert.equal(f.files.size,0);
  assert.equal(f.sqlite.prepare("SELECT COUNT(*) AS n FROM media_assets").get()?.n,0);
});

test("credencial do Site, owner e metadado são obrigatórios",async(t)=>{
  const f=fixture();t.after(f.close);const id=f.question();
  assert.equal((await f.call(mediaRoute,"POST",{id,file:file(),origin:"https://evil.example"})).status,403);
  assert.equal((await f.call(singleRoute,"GET",{mediaId:999})).status,404);
  assert.equal((await f.call(mediaRoute,"POST",{id:999,file:file()})).status,409);
  f.unauthorized();
  assert.equal((await f.call(mediaRoute,"GET",{id})).status,401);
  assert.equal((await f.call(mediaRoute,"POST",{id,file:file()})).status,401);
});

test("erro do provedor não cria metadado e objeto ausente é informado",async(t)=>{
  const f=fixture();t.after(f.close);const id=f.question();
  const saved=await f.call(mediaRoute,"POST",{id,file:file()});const imageId=(await saved.json() as {imageId:number}).imageId;
  f.files.clear();assert.equal((await f.call(singleRoute,"GET",{mediaId:imageId})).status,404);
  f.failR2();assert.equal((await f.call(mediaRoute,"POST",{id,file:file()})).status,502);
  assert.equal((await f.call(singleRoute,"DELETE",{mediaId:imageId})).status,503);
  assert.equal(f.sqlite.prepare("SELECT state FROM media_assets WHERE id=?").get(imageId)?.state,"active");
  assert.equal(f.sqlite.prepare("SELECT COUNT(*) AS n FROM media_assets").get()?.n,1);
});
