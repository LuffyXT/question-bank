import assert from "node:assert/strict";
import test from "node:test";
import {createRequire} from "node:module";
import {execFileSync} from "node:child_process";
import {mkdtempSync,readFileSync,readdirSync,rmSync,writeFileSync} from "node:fs";
import {join} from "node:path";
import {tmpdir} from "node:os";
import type {NextRequest} from "next/server";
import type {StatisticsData} from "../lib/types";
import {createUiLoader} from "./helpers/ui-module.ts";

type Row = Record<string,string|number|null>;
type Outcome = {status:number;body:Record<string,unknown>};
type Handler = {DELETE(request:NextRequest):Promise<Response>;GET(request:NextRequest):Promise<Response>};
type Prepared = D1PreparedStatement & {actual:D1PreparedStatement;sql:string};
const require=createRequire(import.meta.url);
const {Miniflare}=createRequire(require.resolve("wrangler"))("miniflare");
const base="8f25940640a3fab61ac0517cc9931fe93e385e4d";

test("Histórico 13B.1: atomicidade e diferencial no D1 descartável com schema real",async(t)=>{
 const mf=new Miniflare({modules:true,compatibilityDate:"2026-05-22",cf:false,d1Databases:{DB:"history-atomic-disposable"},d1Persist:false,script:'export default {fetch(){return new Response("local only")}}'});
 const db:D1Database=await mf.getD1Database("DB");t.after(()=>mf.dispose());
 const directory=mkdtempSync(join(tmpdir(),"p3-history-delete-"));t.after(()=>rmSync(directory,{recursive:true,force:true}));
 const oldPath=join(directory,"attempts-before.ts");writeFileSync(oldPath,execFileSync("git",["show",`${base}:worker/domain/api/attempts/route.ts`]));
 for(const name of readdirSync("drizzle").filter(n=>n.endsWith(".sql")).sort())for(const sql of readFileSync(`drizzle/${name}`,"utf8").split("--> statement-breakpoint").map(s=>s.trim()).filter(Boolean))await db.prepare(sql).run();
 let interleave:(()=>Promise<void>)|null=null,failFinal=false,failResponse=false,transport:"before"|"after"|null=null;
 const batches:string[][]=[];
 async function concurrent(){const hook=interleave;interleave=null;if(hook)await hook();}
 function wrap(actual:D1PreparedStatement,sql:string):Prepared{return {
  actual,sql,bind:(...values:unknown[])=>wrap(actual.bind(...values),sql),
  first:actual.first.bind(actual),all:actual.all.bind(actual),raw:actual.raw.bind(actual),
  async run<T>(){if(/^DELETE FROM attempts AS a/.test(sql))await concurrent();return actual.run<T>();},
 };}
 const adapter={prepare:(sql:string)=>wrap(db.prepare(sql),sql),async batch<T>(statements:Prepared[]){
  const atomic=statements.some(s=>s.sql.includes("AS history_delete_guard"));
  if(atomic){batches.push(statements.map(s=>s.sql));await concurrent();if(transport==="before")throw new Error("Simulated transport loss before delivery");}
  const actual=statements.map((s,index)=>atomic&&failFinal&&index===2?db.prepare("SELECT * FROM history_missing_table"):s.actual);
  const result=await db.batch<T>(actual);
  if(atomic&&transport==="after")throw new Error("Simulated transport loss after commit");return result;
 }};
 const load=createUiLoader({"@/db":{getD1:()=>adapter},"next/server":{NextResponse:{json(body:Record<string,unknown>,init?:ResponseInit){if(failResponse&&body.ok){failResponse=false;throw new Error("Response serialization failed after commit");}return Response.json(body,init);}}}});
 const current=load<Handler>("worker/domain/api/attempts/route.ts"),previous=load<Handler>(oldPath);
 const request=(body?:object,url="https://local.invalid/api/attempts")=>Object.assign(new Request(url,{method:body?"DELETE":"GET",...(body?{headers:{"content-type":"application/json"},body:JSON.stringify(body)}:{})}),{nextUrl:new URL(url)})as NextRequest;
 const call=async(body:object,handler=current):Promise<Outcome>=>{const r=await handler.DELETE(request(body));return {status:r.status,body:await r.json()};};
 const run=(sql:string,...args:unknown[])=>db.prepare(sql).bind(...args).run();
 const rows=async(sql="SELECT * FROM attempts ORDER BY id",...args:unknown[])=>(await db.prepare(sql).bind(...args).all<Row>()).results;
 const ids=async()=>(await rows()).map(r=>Number(r.id));
 const insert=(id:number,question=1)=>run("INSERT INTO attempts(id,question_id,selected_option,confidence,result,is_correct,session_type,answered_at) VALUES (?,?,'A','Seguro','ACERTO',1,'Estudo','2026-10-19 12:00:00')",id,question);
 async function seed(n=3){
  interleave=null;failFinal=false;failResponse=false;transport=null;batches.length=0;
  await run("DROP TRIGGER IF EXISTS history_failure");await run("DELETE FROM attempts");await run("DELETE FROM simulation_questions");await run("DELETE FROM simulations");await run("DELETE FROM question_options");await run("DELETE FROM question_review_marks");await run("DELETE FROM questions");await run("DELETE FROM topics");await run("DELETE FROM disciplines");
  await run("INSERT INTO disciplines(id,name,slug,normalized_name) VALUES(1,'História','historia','historia'),(2,'Matemática','matematica','matematica')");
  await run("INSERT INTO topics(id,discipline_id,name) VALUES(1,1,'Tema'),(2,2,'Outro')");
  await run("INSERT INTO questions(id,statement,discipline_id,topic_id,answer_key,status) VALUES(1,'Fixture local',1,1,'A','Ativa'),(2,'Outra fixture',2,2,'A','Ativa')");
  for(let id=1;id<=n;id++)await insert(id,id===3?2:1);
 }
 const savedError=console.error;console.error=()=>{};t.after(()=>{console.error=savedError;});
 const scenario=(name:string,fn:()=>Promise<void>)=>t.test(name,async(s)=>{await seed();await fn();assert.deepEqual(await rows("PRAGMA foreign_key_check"),[]);s.diagnostic(JSON.stringify({scenario:name,finalIds:await ids()}));});

 await scenario("D05: antes apaga2 e responde409; depois409 preserva as2 tentativas",async()=>{
  const observed=[];
  for(const handler of [previous,current]){
   await seed(1);const preflight=await handler.GET(request(undefined,"https://local.invalid/api/attempts?limit=1"));const confirmed=Number((await preflight.json()as{total:number}).total);assert.equal(confirmed,1);
   interleave=async()=>{await insert(2);};const response=await call({mode:"all",expectedCount:confirmed},handler);observed.push({response,remaining:await ids()});
  }
  assert.equal(observed[0].response.status,409);assert.equal(observed[0].response.body.affected,2);assert.deepEqual(observed[0].remaining,[]);
  assert.equal(observed[1].response.status,409);assert.match(String(observed[1].response.body.error),/Nenhuma tentativa foi excluída/);assert.equal(observed[1].response.body.affected,undefined);assert.deepEqual(observed[1].remaining,[1,2]);
  t.diagnostic(JSON.stringify({case:"D05",confirmed:1,before:observed[0],after:observed[1]}));
 });
 await scenario("Filtrada: inserção concorrente no recorte causa409 sem exclusão",async()=>{
  await seed(1);interleave=async()=>{await insert(2);};const r=await call({mode:"filtered",disciplineId:1,result:"ACERTO",expectedCount:1});assert.equal(r.status,409);assert.deepEqual(await ids(),[1,2]);
 });
 await scenario("Filtrada: inserção fora do recorte permanece; quantidade excluída é exata",async()=>{
  await seed(1);interleave=async()=>{await insert(2,2);};const r=await call({mode:"filtered",disciplineId:1,expectedCount:1});assert.equal(r.status,200);assert.equal(r.body.affected,1);assert.deepEqual(await ids(),[2]);
 });
 await scenario("Selecionada: nova tentativa não pertence aos IDs confirmados",async()=>{
  await seed(1);interleave=async()=>{await insert(2);};const r=await call({mode:"selected",ids:[1],expectedCount:1});assert.equal(r.status,200);assert.equal(r.body.affected,1);assert.deepEqual(await ids(),[2]);
 });
 for(const mode of ["selected","filtered","all"]as const)await scenario(`${mode}: exclusão concorrente de um alvo causa409 sem excluir os restantes`,async()=>{
  await seed(2);interleave=async()=>{await run("DELETE FROM attempts WHERE id=2");};const r=await call({mode,ids:[1,2],disciplineId:1,expectedCount:2});assert.equal(r.status,409);assert.deepEqual(await ids(),[1]);
 });
 await scenario("IDs já excluídos/inexistentes não autorizam apagar subconjunto restante",async()=>{
  for(const selection of [[1,999],[999]]){const before=await rows();assert.equal((await call({mode:"selected",ids:selection,expectedCount:selection.length})).status,409);assert.deepEqual(await rows(),before);}
 });
 await scenario("IDs duplicados mantêm dedup e quantidade única do contrato anterior",async()=>{
  assert.equal((await call({mode:"selected",ids:[1,1,2],expectedCount:3})).status,400);assert.deepEqual(await ids(),[1,2,3]);const r=await call({mode:"selected",ids:[1,1,2],expectedCount:2});assert.equal(r.status,200);assert.equal(r.body.affected,2);assert.deepEqual(await ids(),[3]);
 });
 await scenario("Seleção vazia, IDs inválidos, modo/filtro/contagem inválidos mantêm400 sem escrita",async()=>{
  const invalid=[{mode:"selected",ids:[],expectedCount:1},{mode:"selected",ids:[-1],expectedCount:1},{mode:"selected",ids:[Number.MAX_SAFE_INTEGER+1],expectedCount:1},{mode:"all",expectedCount:0},{mode:"all",expectedCount:1.5},{mode:"invalid",expectedCount:1},{mode:"filtered",expectedCount:1},{mode:"filtered",disciplineId:-1,expectedCount:1}];
  const before=await rows();for(const body of invalid){assert.equal((await call(body)).status,400,JSON.stringify(body));assert.deepEqual(await rows(),before);}
 });
 await scenario("Diferencial sem concorrência: individual/seleção/filtros/todos preservam resposta e banco",async()=>{
  for(const body of [{mode:"selected",ids:[1],expectedCount:1},{mode:"selected",ids:[1,2],expectedCount:2},{mode:"filtered",disciplineId:1,expectedCount:2},{mode:"filtered",result:"ACERTO",expectedCount:3},{mode:"filtered",disciplineId:2,result:"ACERTO",expectedCount:1},{mode:"all",expectedCount:3},{mode:"all",expectedCount:1},{mode:"selected",ids:[999],expectedCount:1}]){
   await seed();const old=await call(body,previous),oldRows=await rows();await seed();const next=await call(body),nextRows=await rows();assert.equal(next.status,old.status);if(old.status===200)assert.deepEqual(next.body,old.body);else assert.equal(typeof next.body.error,"string");assert.deepEqual(nextRows,oldRows);
  }
 });
 await scenario("Falha SQL no DELETE reverte todas as linhas da chamada",async()=>{
  await run("CREATE TRIGGER history_failure BEFORE DELETE ON attempts WHEN OLD.id=2 BEGIN SELECT RAISE(ABORT,'history failure'); END");const before=await rows();const r=await call({mode:"all",expectedCount:3});assert.equal(r.status,500);assert.match(String(r.body.error),/revertida/);assert.deepEqual(await rows(),before);
 });
 await scenario("Falha SQL após DELETE prova rollback da mesma unidade D1",async()=>{
  const before=await rows();failFinal=true;const r=await call({mode:"all",expectedCount:3});assert.equal(r.status,500);assert.match(String(r.body.error),/revertida/);assert.deepEqual(await rows(),before);assert.equal(batches.length,1);assert.equal(batches[0].length,3);
 });
 await scenario("Asserção changes após DELETE parcial lança e restaura linhas já apagadas",async()=>{
  await run("CREATE TRIGGER history_failure BEFORE DELETE ON attempts WHEN OLD.id=2 BEGIN SELECT RAISE(IGNORE); END");const before=await rows();const r=await call({mode:"all",expectedCount:3});assert.equal(r.status,409);assert.match(String(r.body.error),/Nenhuma tentativa/);assert.deepEqual(await rows(),before);
 });
 for(const when of ["before","after"]as const)await scenario(`Transporte ${when} entrega500 desconhecido sem anunciar rollback ou repetir`,async()=>{
  transport=when;const r=await call({mode:"selected",ids:[1],expectedCount:1});assert.equal(r.status,500);assert.match(String(r.body.error),/confirmar o resultado/);assert.doesNotMatch(String(r.body.error),/revertida|Nenhuma tentativa/);assert.deepEqual(await ids(),when==="before"?[1,2,3]:[2,3]);assert.equal(batches.length,1);
 });
 await scenario("Erro de resposta após commit informa persistência sem excluir outras tentativas",async()=>{
  failResponse=true;const r=await call({mode:"selected",ids:[1],expectedCount:1});assert.equal(r.status,500);assert.match(String(r.body.error),/exclusão de 1 tentativa\(s\) foi gravada/);assert.deepEqual(await ids(),[2,3]);assert.equal(batches.length,1);
 });
 await scenario("Seleção acima500 é recusada; selected500 e all1203 usam um batch sem chunk",async()=>{
  await seed(0);await run("WITH RECURSIVE n(id) AS (SELECT 1 UNION ALL SELECT id+1 FROM n WHERE id<1203) INSERT INTO attempts(id,question_id,confidence,result,is_correct) SELECT id,1,'Seguro','ACERTO',1 FROM n");
  const tooMany=Array.from({length:501},(_,i)=>i+1);assert.equal((await call({mode:"selected",ids:tooMany,expectedCount:501})).status,400);assert.equal((await ids()).length,1203);
  const r=await call({mode:"selected",ids:tooMany.slice(0,500),expectedCount:500});assert.equal(r.status,200);assert.equal(r.body.affected,500);assert.equal((await ids()).length,703);assert.equal(batches.length,1);
  await seed(0);await run("WITH RECURSIVE n(id) AS (SELECT 1 UNION ALL SELECT id+1 FROM n WHERE id<1203) INSERT INTO attempts(id,question_id,confidence,result,is_correct) SELECT id,1,'Seguro','ACERTO',1 FROM n");
  const all=await call({mode:"all",expectedCount:1203});assert.equal(all.status,200);assert.equal(all.body.affected,1203);assert.deepEqual(await ids(),[]);assert.equal(batches.length,1);
  await seed(0);await run("WITH RECURSIVE n(id) AS (SELECT 1 UNION ALL SELECT id+1 FROM n WHERE id<1203) INSERT INTO attempts(id,question_id,confidence,result,is_correct) SELECT id,1,'Seguro','ACERTO',1 FROM n");
  const filtered=await call({mode:"filtered",disciplineId:1,expectedCount:1203});assert.equal(filtered.status,200);assert.equal(filtered.body.affected,1203);assert.deepEqual(await ids(),[]);assert.equal(batches.length,1);
 });
 await scenario("Estatísticas e Caderno refletem só a tentativa excluída; simulado/questões intactos",async()=>{
  await run("UPDATE attempts SET is_correct=0,result='ERRO' WHERE id IN (1,3)");
  await run("INSERT INTO simulations(id,title,total_questions,correct_count,error_count,gross_percent,mastery_percent,status) VALUES(1,'Resultado salvo',2,1,1,50,50,'Finalizado')");
  await run("INSERT INTO simulation_questions(simulation_id,question_id,position,selected_option,confidence,result,is_correct,answered_at) VALUES(1,1,0,'A','Seguro','ACERTO',1,'2026-10-19 12:00:00')");await run("UPDATE attempts SET simulation_id=1,session_type='Simulado' WHERE id=1");
  const untouched=async()=>Promise.all([rows("SELECT * FROM questions ORDER BY id"),rows("SELECT * FROM simulations"),rows("SELECT * FROM simulation_questions")]);const before=await untouched();
  const stats=load<{getStatistics(options:object):Promise<StatisticsData>}>("lib/server/statistics.ts");
  const review=load<{getReviewItems():Promise<{items:Array<{id:number;attemptCount:number;errorCount:number}>}>}>("lib/server/review.ts");
  assert.equal((await stats.getStatistics({period:"all"})).summary.considered,3);assert.equal((await review.getReviewItems()).items.find(r=>r.id===1)?.attemptCount,2);
  const result=await call({mode:"selected",ids:[1],expectedCount:1});assert.equal(result.status,200);assert.equal(result.body.affected,1);
  const after=await stats.getStatistics({period:"all"});assert.equal(after.summary.considered,2);assert.equal(after.summary.errors,1);assert.deepEqual(await ids(),[2,3]);const next=await review.getReviewItems();assert.equal(next.items.find(r=>r.id===1),undefined);assert.equal((await rows("SELECT COUNT(*) AS n FROM attempts WHERE question_id=1"))[0].n,1);assert.equal(next.items.find(r=>r.id===2)?.errorCount,1);assert.deepEqual(await untouched(),before);
 });
});
