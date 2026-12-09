import assert from "node:assert/strict";
import test from "node:test";
import { DatabaseSync } from "node:sqlite";
import { readFileSync, readdirSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { createRequire } from "node:module";
import { runInNewContext } from "node:vm";
import ts from "typescript";
import type { Question, ImportDetail, ImportCandidate, SimulationDetail, ManagedEntity } from "../lib/types.ts";
type ApiBody = {error:string;entity:{id:number};entities:ManagedEntity[];question:Question;imports:ImportDetail[];import:ImportDetail;simulation:SimulationDetail;simulations:Array<{id:number}>;simulationId:number;linked:number;matched:number;impact:{name:string;dependencies:Array<{label:string;count:number}>;requiresPermanent:boolean;preservesQuestions?:boolean};affected:number;total:number;ids:number[];distribution:Array<{disciplineId:number;quantity:number}>;results:Array<{id:number;reason?:string}>;baseText:{id:number;title:string;content:string};baseTexts:Array<{id:number;title:string;questionCount:number}>;title:string};

// Executes the actual route handlers against an isolated, in-memory SQLite DB.
// Uses the existing Drizzle migrations; no remote binding, HTTP or production QA.
function fixture() {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec("PRAGMA foreign_keys=ON");
  for (const file of readdirSync("drizzle").filter((file)=>file.endsWith(".sql")).sort()) sqlite.exec(readFileSync(`drizzle/${file}`,"utf8"));
  let failure: RegExp | null = null;
  let queryCount = 0;
  // D1 bills a db.batch() as one query against the 50-per-invocation limit: count those separately.
  let d1Queries = 0, inBatch = false;
  function prepare(sql: string, args: unknown[] = []) {
    function execute() {
      queryCount++;
      if(!inBatch) d1Queries++;
      if(failure?.test(sql)) { failure=null; throw new Error("QA injected storage failure"); }
      // Match D1's SQL-error boundary (including errors deliberately raised by
      // transactional guards); a raw node:sqlite error has a different envelope.
      let results: Record<string, unknown>[];
      try { results=sqlite.prepare(sql).all(...args as []); }
      catch(error) { throw new Error(`D1_ERROR: ${error instanceof Error ? error.message : String(error)}: SQLITE_ERROR`); }
      const meta=sqlite.prepare("SELECT changes() AS changes,last_insert_rowid() AS last_row_id").get();
      return {results,meta,success:true};
    }
    return {bind:(...values:unknown[])=>prepare(sql,values), first:async()=>execute().results[0]??null, all:async()=>execute(), run:async()=>execute(), execute};
  }
  const d1 = {prepare, batch:async(statements:ReturnType<typeof prepare>[])=>{
    d1Queries++;inBatch=true;
    sqlite.exec("BEGIN");
    try { const result=statements.map((statement)=>statement.execute());sqlite.exec("COMMIT");return result; }
    catch(error){sqlite.exec("ROLLBACK");throw error;}
    finally{inBatch=false;}
  }};
  const cache = new Map<string,unknown>();
  const nativeRequire = createRequire(import.meta.url);
  function load(file:string):Record<string, (...args:unknown[])=>Promise<Response>> {
    const path=resolve(file.replace(/^app\/api\//,"worker/domain/api/"));
    if(cache.has(path)) return cache.get(path) as ReturnType<typeof load>;
    const compiledModule={exports:{}};
    cache.set(path,compiledModule.exports);
    const source=ts.transpileModule(readFileSync(path,"utf8"),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,esModuleInterop:true}}).outputText;
    const localRequire=(name:string):unknown=>{
      if(name==="@/db" || (path.replaceAll("\\","/").endsWith("/db/defaults.ts") && name==="./index")) return {getD1:()=>d1};
      if(name==="next/server") return {NextResponse:{json:(value:unknown,init?:ResponseInit)=>Response.json(value,init)}};
      if(name.startsWith("@/")||name.startsWith(".")) {
        const sourcePath=resolve(name.startsWith("@/")?process.cwd():dirname(path),name.startsWith("@/")?name.slice(2):name);
        return load(sourcePath.endsWith(".ts")?sourcePath:sourcePath+".ts");
      }
      return nativeRequire(name);
    };
    runInNewContext(source,{module:compiledModule,exports:compiledModule.exports,require:localRequire,console:{error:()=>{}},crypto:globalThis.crypto,TextEncoder,URL,Response,Map,Set,Date});
    return compiledModule.exports;
  }
  async function call(route:string,method:string,body?:unknown,id?:number,query="") {
    queryCount=0;d1Queries=0;
    const handler=load(route)[method];
    const response=await handler({json:async()=>body,nextUrl:new URL(`http://qa.local/${id??""}${query}`)},{params:Promise.resolve({id:String(id)})});
    return {status:response.status,body:await response.json() as ApiBody,queries:queryCount,d1Queries};
  }
  async function entity(kind:string,name:string,parentId?:number) {
    const result=await call("app/api/settings/entities/route.ts","POST",{kind,name,parentId});
    assert.equal(result.status,201,JSON.stringify(result.body));return Number(result.body.entity.id);
  }
  const options=[{label:"A",content:"Certo",position:0},{label:"B",content:"Errado",position:1}];
  async function question(disciplineId:number,extra:Record<string,unknown>={}) {
    const result=await call("app/api/questions/route.ts","POST",{statement:"QA descartável",disciplineId,options,answerKey:"A",...extra});
    assert.equal(result.status,201,JSON.stringify(result.body));return result.body.question;
  }
  async function imported(text:string) {
    const result=await call("app/api/imports/route.ts","POST",{items:[{name:"QA.txt",type:"text/plain",text}]});
    assert.equal(result.status,201,JSON.stringify(result.body));return result.body.imports[0];
  }
  return {sqlite,call,entity,question,imported,options,fail:(pattern:RegExp)=>{failure=pattern;}};
}

const candidateRoute="app/api/import-candidates/[id]/route.ts";
const importRoute="app/api/imports/[id]/route.ts";
const questionRoute="app/api/questions/[id]/route.ts";
const entityRoute="app/api/settings/entities/route.ts";
const block=(n:number,extra="")=>`# QUESTÃO ${n}\nDISCIPLINA: QA\n${extra}\nEnunciado QA ${n}\nA) Certo\nB) Errado\nGABARITO: A`;

test("renomear texto-base atualiza só o título e preserva ID, conteúdo, duas questões, histórico e imagens",async(t)=>{
  const f=fixture();t.after(()=>f.sqlite.close());const d=await f.entity("discipline","QA");
  const first=await f.question(d,{statement:"Questão um",baseTextTitle:"Título anterior",baseTextContent:"Conteúdo compartilhado — α"});
  const id=first.baseTextId!;
  const second=await f.question(d,{statement:"Questão dois",baseTextId:id});
  f.sqlite.prepare("INSERT INTO media_assets(base_text_id,object_key,original_name,mime_type,size_bytes) VALUES (?,'base-texts/1/aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa.png','imagem.png','image/png',10)").run(id);
  assert.equal((await f.call("app/api/attempts/route.ts","POST",{questionId:first.id,selectedOption:"A",confidence:"Seguro"})).status,201);
  const snapshot=(table:string)=>f.sqlite.prepare(`SELECT * FROM ${table} ORDER BY id`).all();
  const before={base:snapshot("base_texts"),questions:snapshot("questions"),options:snapshot("question_options"),attempts:snapshot("attempts"),media:snapshot("media_assets")};
  const route="app/api/base-texts/route.ts";
  assert.equal((await f.call(route,"PATCH",{id,title:"  \u00c1rvore 中文  "})).status,200);
  const after=snapshot("base_texts");
  assert.equal(after.length,1);assert.equal(after[0].id,id);assert.equal(after[0].title,"Árvore 中文");
  assert.equal(after[0].content,before.base[0].content);
  for(const table of ["questions","question_options","attempts","media_assets"] as const)
    assert.deepEqual(snapshot(table),before[table==="question_options"?"options":table==="media_assets"?"media":table]);
  assert.deepEqual(f.sqlite.prepare("SELECT id,base_text_id FROM questions ORDER BY id").all().map((row)=>[row.id,row.base_text_id]),[[first.id,id],[second.id,id]]);
  assert.equal((await f.call(questionRoute,"GET",undefined,first.id)).body.question.baseTextTitle,"Árvore 中文");
  assert.equal((await f.call(questionRoute,"GET",undefined,second.id)).body.question.baseTextTitle,"Árvore 中文");
  const list=await f.call(route,"GET",undefined,undefined,"?summary=1&page=1");
  assert.equal(list.body.baseTexts[0].questionCount,2);assert.equal(list.body.baseTexts[0].title,"Árvore 中文");
  assert.equal((await f.call(route,"GET",undefined,undefined,`?id=${id}`)).body.baseText.content,before.base[0].content);
  assert.equal((await f.call(route,"PATCH",{id,title:"  "})).status,400);
  const edited="  Os investimentos chegam a R$ 118 milhões.\n\n  Parágrafo 中文 — α\n\n\n```js\n  const valor = 1;\n```  ";
  assert.equal((await f.call(route,"PATCH",{id,content:edited})).status,200);
  assert.equal(f.sqlite.prepare("SELECT content FROM base_texts WHERE id=?").get(id)?.content,edited);
  assert.equal((await f.call(route,"PATCH",{id,title:"  Nome final  ",content:edited+"\nFim"})).status,200);
  const finalBase=f.sqlite.prepare("SELECT title,content FROM base_texts WHERE id=?").get(id);
  assert.equal(finalBase?.title,"Nome final");assert.equal(finalBase?.content,edited+"\nFim");
  for(const questionId of [first.id,second.id]){
    const current=(await f.call(questionRoute,"GET",undefined,questionId)).body.question;
    assert.equal(current.baseTextId,id);assert.equal(current.baseTextContent,edited+"\nFim");
  }
  for(const table of ["questions","question_options","attempts","media_assets"] as const)
    assert.deepEqual(snapshot(table),before[table==="question_options"?"options":table==="media_assets"?"media":table]);
  assert.equal((await f.call(route,"GET",undefined,undefined,`?id=${id}`)).body.baseText.content,edited+"\nFim");
  assert.equal((await f.call(route,"PATCH",{id,content:42})).status,400);
  assert.equal((await f.call(route,"PATCH",{id,content:"  \n  "})).status,400);
  assert.equal((await f.call(route,"PATCH",{id,content:"x".repeat(200_001)})).status,413);
  assert.equal((await f.call(route,"PATCH",{id})).status,400);
  assert.equal((await f.call(route,"PATCH",{id:id+900,content:"Ausente"})).status,404);
  assert.equal(f.sqlite.prepare("SELECT content FROM base_texts WHERE id=?").get(id)?.content,edited+"\nFim");
  f.sqlite.prepare("INSERT INTO base_texts(title,content) VALUES ('Outro','Outro texto')").run();
  const duplicate=Number(f.sqlite.prepare("SELECT MAX(id) AS id FROM base_texts").get()?.id);
  assert.equal((await f.call(route,"PATCH",{id:duplicate,title:"Nome final"})).status,200);
  assert.equal(f.sqlite.prepare("SELECT COUNT(*) AS n FROM base_texts WHERE title='Nome final'").get()?.n,2);
  assert.deepEqual(f.sqlite.prepare("PRAGMA foreign_key_check").all(),[]);
});

test("importação confirmada mostra o título definitivo atual sem alterar o staging",async(t)=>{
  const f=fixture();t.after(()=>f.sqlite.close());await f.entity("discipline","QA");
  const imp=await f.imported("# TEXTO-BASE 1\nTexto compartilhado.\n"+block(1,"TEXTO-BASE: 1"));
  const candidate=imp.candidates[0];
  assert.equal((await f.call(candidateRoute,"PATCH",candidate,candidate.id)).status,200);
  assert.equal((await f.call(importRoute,"PATCH",{action:"confirm",candidateIds:[candidate.id]},imp.id)).status,200);
  const baseId=Number(f.sqlite.prepare("SELECT confirmed_base_text_id AS id FROM import_base_texts WHERE import_id=?").get(imp.id)?.id);
  const original=f.sqlite.prepare("SELECT title,content FROM import_base_texts WHERE import_id=?").get(imp.id);
  assert.equal((await f.call("app/api/base-texts/route.ts","PATCH",{id:baseId,title:"Título definitivo novo",content:"Texto definitivo corrigido.\n\nOutro parágrafo."})).status,200);
  const refreshed=(await f.call(importRoute,"GET",undefined,imp.id)).body.import;
  assert.equal(refreshed.baseTexts[0].title,"Título definitivo novo");
  assert.equal(f.sqlite.prepare("SELECT content FROM base_texts WHERE id=?").get(baseId)?.content,"Texto definitivo corrigido.\n\nOutro parágrafo.");
  assert.deepEqual(f.sqlite.prepare("SELECT title,content FROM import_base_texts WHERE import_id=?").get(imp.id),original);
});

test("revisão resolve nomes editados, remove IDs antigos e atualiza pendências",async(t)=>{
  const f=fixture();t.after(()=>f.sqlite.close());await f.entity('discipline','QA');
  const oldBoard=await f.entity('board','Banca antiga'), newBoard=await f.entity('board','Banca nova');
  const imp=await f.imported(block(1,'BANCA: Banca antiga\nASSUNTO: Assunto ausente\nDIFICULDADE: Especial'));
  const c=imp.candidates[0];assert.equal(c.boardId,oldBoard);
  const edited={...c,action:'review',board:'  BANCA   NÓVA ',topicName:'Tema corrigido',difficulty:'',year:2036};
  const saved=await f.call(candidateRoute,'PATCH',edited,c.id);
  assert.equal(saved.status,200,JSON.stringify(saved.body));
  let next=(await f.call(importRoute,'GET',undefined,imp.id)).body.import.candidates[0];
  assert.equal(next.boardId,newBoard);assert.equal(next.board,'Banca nova');
  assert.equal(next.difficultyId,null);assert.equal(next.difficulty,null);assert.equal(next.year,2036);
  assert.equal(next.reviewState,'Pendente');assert.deepEqual(next.missingEntities!.map((e)=>[e.kind,e.value]),[['topic','Tema corrigido']]);
  assert.equal((await f.call('app/api/import-candidates/[id]/entities/route.ts','POST',{kind:'topic',value:'Assunto ausente'},c.id)).status,409);
  assert.equal((await f.call('app/api/import-candidates/[id]/entities/route.ts','POST',{kind:'topic',value:'Tema corrigido'},c.id)).status,200);
  next=(await f.call(importRoute,'GET',undefined,imp.id)).body.import.candidates[0];
  assert.equal((await f.call(candidateRoute,'PATCH',{...next,board:''},c.id)).status,200);
  next=(await f.call(importRoute,'GET',undefined,imp.id)).body.import.candidates[0];
  assert.equal(next.boardId,null);assert.equal(next.board,null);assert.equal(next.reviewState,'Revisada');
  assert.equal((await f.call(importRoute,'PATCH',{action:'confirm',candidateIds:[c.id]},imp.id)).status,200);
  assert.equal(f.sqlite.prepare('SELECT year FROM questions').get()?.year,2036);
});

test("alterar o pai salva nova pendência no pai correto e não duplica entidade existente",async(t)=>{
  const f=fixture();t.after(()=>f.sqlite.close());const first=await f.entity('discipline','QA'),second=await f.entity('discipline','Outro');
  await f.entity('topic','Tema',first);
  const imp=await f.imported(block(1,'ASSUNTO: Tema\nSUBASSUNTO: Parte'));
  const c=imp.candidates[0];
  assert.equal((await f.call(candidateRoute,'PATCH',{...c,action:'review',disciplineId:second,topicId:null,subtopicId:null},c.id)).status,200);
  const linkRoute='app/api/import-candidates/[id]/entities/route.ts';
  const topic=await f.entity('topic','Tema',second);
  assert.equal((await f.call(linkRoute,'POST',{kind:'topic',value:'Tema',applyAll:true},c.id)).status,200);
  assert.equal((await f.call(linkRoute,'POST',{kind:'subtopic',value:'Parte'},c.id)).status,200);
  const next=(await f.call(importRoute,'GET',undefined,imp.id)).body.import.candidates[0];
  assert.equal(next.topicId,topic);assert.equal(next.disciplineId,second);assert.equal(next.missingEntities!.length,0);
  assert.equal(f.sqlite.prepare('SELECT COUNT(*) AS n FROM topics WHERE discipline_id=?').get(second)?.n,1);
  assert.equal(f.sqlite.prepare('SELECT topic_id FROM subtopics').get()?.topic_id,topic);
  assert.deepEqual(f.sqlite.prepare('PRAGMA foreign_key_check').all(),[]);
});

test("validações de opções, origem, comentário, status e anuladas são uniformes",async(t)=>{
  const f=fixture();t.after(()=>f.sqlite.close());const disciplineId=await f.entity('discipline','QA');
  const q=await f.question(disciplineId);const imp=await f.imported(block(2)),c=imp.candidates[0];
  const routes=[['app/api/questions/route.ts','POST',undefined,{...q}], [questionRoute,'PATCH',q.id,{...q}], [candidateRoute,'PATCH',c.id,{...c}]] as const;
  for (const [route,method,id,payload] of routes) {
    for (const invalid of [{status:'Talvez'},{sourceType:'Errada'},{commentOrigin:'Errada'},{commentReviewStatus:'Talvez'}, {options:[...f.options,{label:'C',content:''}]},{options:[{label:'AA',content:'um'},{label:'B',content:'dois'}]},{year:[2026]}]) {
      assert.equal((await f.call(route,method,{...payload,...invalid},id)).status,400,JSON.stringify(invalid));
    }
    const result=await f.call(route,method,{...payload,status:'Anulada',answerKey:'Z'},id);
    assert.ok([200,201].includes(result.status),JSON.stringify(result.body));
    if (route!==candidateRoute) {assert.equal(result.body.question.answerKey,null);assert.equal(result.body.question.status,'Anulada');}
  }
  assert.equal((await f.call(importRoute,'PATCH',{action:'confirm',candidateIds:[c.id]},imp.id)).status,200);
  const stored=f.sqlite.prepare("SELECT status,answer_key FROM questions WHERE original_number='2'").get();
  assert.equal(stored?.status,'Anulada');assert.equal(stored?.answer_key,null);
});

test("lote com ano inválido não grava staging e linhas de conteúdo não são anos",async(t)=>{
  const f=fixture();t.after(()=>f.sqlite.close());await f.entity('discipline','QA');
  const result=await f.call('app/api/imports/route.ts','POST',{items:[{text:block(1)},{text:block(2,'**ANO: 20366**')}]});
  assert.equal(result.status,400);assert.match(result.body.error,/ano inválido/);
  assert.equal(f.sqlite.prepare('SELECT COUNT(*) AS n FROM imports').get()?.n,0);
  const imp=await f.imported(block(1,'ENUNCIADO:\nANO: campo do exemplo'));
  assert.equal(imp.candidates[0].year,null);assert.match(imp.candidates[0].statement,/ANO: campo/);
});

test("reimportação preparada antes da primeira confirmação exige decisão atualizada",async(t)=>{
  const f=fixture();t.after(()=>f.sqlite.close());await f.entity('discipline','QA');
  const a=await f.imported(block(1)),b=await f.imported(block(1));
  for(const imp of [a,b])assert.equal((await f.call(candidateRoute,'PATCH',imp.candidates[0],imp.candidates[0].id)).status,200);
  const confirm=(imp:ImportDetail)=>f.call(importRoute,'PATCH',{action:'confirm',candidateIds:[imp.candidates[0].id]},imp.id);
  assert.equal((await confirm(a)).status,200);assert.equal((await confirm(b)).status,409);
  const c=(await f.call(importRoute,'GET',undefined,b.id)).body.import.candidates[0];
  assert.equal(c.reviewState,'Pendente');assert.equal(c.duplicateQuestionIds.length,1);
  assert.equal((await f.call(candidateRoute,'PATCH',{...c,duplicateDecision:'descartar'},c.id)).status,200);
  assert.equal((await confirm(b)).status,200);
  assert.equal(f.sqlite.prepare('SELECT COUNT(*) AS n FROM questions').get()?.n,1);
});

test("mídia promovida continua visível na revisão de texto-base compartilhado",async(t)=>{
  const f=fixture();t.after(()=>f.sqlite.close());await f.entity('discipline','QA');
  const imp=await f.imported('# TEXTO-BASE 1\nTexto comum.\n'+block(1,'TEXTO-BASE: 1')+'\n'+block(2,'TEXTO-BASE: 1'));
  const c=imp.candidates[0],base=imp.baseTexts[0];
  f.sqlite.prepare("INSERT INTO media_assets (candidate_id,object_key,original_name,mime_type,size_bytes) VALUES (?,'qa-question','qa.png','image/png',10)").run(c.id);
  f.sqlite.prepare("INSERT INTO media_assets (import_base_text_id,object_key,original_name,mime_type,size_bytes) VALUES (?,'qa-base','base.png','image/png',10)").run(base.id);
  assert.equal((await f.call(candidateRoute,'PATCH',c,c.id)).status,200);
  assert.equal((await f.call(importRoute,'PATCH',{action:'confirm',candidateIds:[c.id]},imp.id)).status,200);
  const next=(await f.call(importRoute,'GET',undefined,imp.id)).body.import;
  assert.equal(next.candidates[0].images?.length,1);assert.equal(next.baseTexts[0].images?.length,1);
  assert.equal(next.candidates[1].baseTextCandidateId,base.id);
  assert.equal(f.sqlite.prepare('SELECT COUNT(*) AS n FROM media_assets').get()?.n,2);
});

test("simulado em andamento expõe impacto e exclui respostas próprias sem apagar a questão",async(t)=>{
  const f=fixture();t.after(()=>f.sqlite.close());const d=await f.entity("discipline","QA");const question=await f.question(d);
  const created=await f.call("app/api/simulations/route.ts","POST",{allocations:[{disciplineId:d,quantity:1}],filters:{sourceMode:"all"},title:"QA_Simulado"});
  assert.equal(created.status,201,JSON.stringify(created.body));const id=created.body.simulationId,route="app/api/simulations/[id]/route.ts";
  const detail=(await f.call(route,"GET",undefined,id)).body.simulation;
  assert.equal((await f.call(route,"PATCH",{action:"answer",simulationQuestionId:detail.questions[0].simulationQuestionId,selectedOption:"A",confidence:"Seguro"},id)).status,200);
  // An unrelated study attempt must remain even if an old record points to this simulation.
  assert.equal((await f.call("app/api/attempts/route.ts","POST",{questionId:question.id,selectedOption:"B",confidence:"Dúvida"})).status,201);
  f.sqlite.prepare("UPDATE attempts SET simulation_id=? WHERE session_type='Estudo'").run(id);
  const impact=(await f.call(route,"GET",undefined,id,"?impact=1")).body.impact;
  assert.equal(impact.name,"QA_Simulado");
  assert.equal(impact.dependencies.find((entry)=>entry.label==="Questões vinculadas")?.count,1);
  assert.equal(impact.dependencies.find((entry)=>entry.label==="Respostas salvas")?.count,1);
  assert.equal(impact.dependencies.find((entry)=>entry.label==="Tentativas de outros estudos")?.count,1);
  assert.equal((await f.call(route,"DELETE",undefined,id)).status,400);
  assert.equal((await f.call(route,"DELETE",undefined,id,"?permanent=1")).status,200);
  assert.equal(f.sqlite.prepare("SELECT COUNT(*) AS n FROM simulations WHERE id=?").get(id)?.n,0);
  assert.equal(f.sqlite.prepare("SELECT COUNT(*) AS n FROM simulation_questions WHERE simulation_id=?").get(id)?.n,0);
  assert.equal(f.sqlite.prepare("SELECT COUNT(*) AS n FROM questions WHERE id=?").get(question.id)?.n,1);
  assert.equal(f.sqlite.prepare("SELECT simulation_id FROM attempts WHERE session_type='Estudo'").get()?.simulation_id,null);
  assert.deepEqual(f.sqlite.prepare("PRAGMA foreign_key_check").all(),[]);
});

test("simulado finalizado remove só seu histórico e falha transacional não deixa estado parcial",async(t)=>{
  const f=fixture();t.after(()=>f.sqlite.close());const d=await f.entity("discipline","QA");const question=await f.question(d);
  const created=await f.call("app/api/simulations/route.ts","POST",{allocations:[{disciplineId:d,quantity:1}],filters:{sourceMode:"all"}});
  const id=created.body.simulationId,route="app/api/simulations/[id]/route.ts";
  const detail=(await f.call(route,"GET",undefined,id)).body.simulation;
  await f.call(route,"PATCH",{action:"answer",simulationQuestionId:detail.questions[0].simulationQuestionId,selectedOption:"A",confidence:"Seguro"},id);
  assert.equal((await f.call(route,"PATCH",{action:"finish"},id)).status,200);
  assert.equal(f.sqlite.prepare("SELECT COUNT(*) AS n FROM attempts WHERE simulation_id=?").get(id)?.n,1);
  const impact=(await f.call(route,"GET",undefined,id,"?impact=1")).body.impact;
  assert.equal(impact.dependencies.find((entry)=>entry.label==="Tentativas do simulado")?.count,1);
  f.fail(/DELETE FROM simulations WHERE id/);
  assert.equal((await f.call(route,"DELETE",undefined,id,"?permanent=1")).status,500);
  assert.equal(f.sqlite.prepare("SELECT COUNT(*) AS n FROM attempts WHERE simulation_id=?").get(id)?.n,1);
  assert.equal(f.sqlite.prepare("SELECT COUNT(*) AS n FROM simulation_questions WHERE simulation_id=?").get(id)?.n,1);
  assert.equal((await f.call(route,"DELETE",undefined,id,"?permanent=1")).status,200);
  assert.equal(f.sqlite.prepare("SELECT COUNT(*) AS n FROM attempts WHERE simulation_id=?").get(id)?.n,0);
  assert.equal(f.sqlite.prepare("SELECT COUNT(*) AS n FROM questions WHERE id=?").get(question.id)?.n,1);
  assert.equal((await f.call(route,"GET",undefined,id,"?impact=1")).status,404);
  assert.deepEqual(f.sqlite.prepare("PRAGMA foreign_key_check").all(),[]);
});

test("histórico de simulados pagina além de 100 sem repetir nem perder itens",async(t)=>{
  const f=fixture();t.after(()=>f.sqlite.close());const d=await f.entity("discipline","QA");await f.question(d);
  // Isolated fixture creates lightweight rows; production data is untouched.
  for(let i=0;i<105;i++)f.sqlite.prepare("INSERT INTO simulations(title) VALUES (?)").run(`QA_${i}`);
  const route="app/api/simulations/route.ts";
  const first=(await f.call(route,"GET",undefined,undefined,"?limit=21&offset=0")).body.simulations;
  const last=(await f.call(route,"GET",undefined,undefined,"?limit=21&offset=100")).body.simulations;
  assert.equal(first.length,21);assert.equal(last.length,5);
  assert.notEqual(first[0].id,last[0].id);
  assert.equal((await f.call(route,"GET",undefined,undefined,"?limit=20&offset=-1")).status,400);
  assert.deepEqual(f.sqlite.prepare("PRAGMA foreign_key_check").all(),[]);
});

test("Histórico exclui seleção, filtro e todos sem afetar outras tentativas",async(t)=>{
  const f=fixture();t.after(()=>f.sqlite.close());const first=await f.entity("discipline","QA");const second=await f.entity("discipline","QA dois");
  const a=await f.question(first),b=await f.question(first),c=await f.question(second);
  const route="app/api/attempts/route.ts";
  for(const id of [a.id,b.id,c.id])assert.equal((await f.call(route,"POST",{questionId:id,selectedOption:"A",confidence:"Seguro"})).status,201);
  const id=Number(f.sqlite.prepare("SELECT id FROM attempts WHERE question_id=?").get(a.id)?.id);
  assert.equal((await f.call(route,"DELETE",{mode:"selected",ids:[id],expectedCount:1})).status,200);
  assert.equal((await f.call(route,"DELETE",{mode:"filtered",disciplineId:first,expectedCount:2})).status,409);
  assert.equal((await f.call(route,"DELETE",{mode:"filtered",disciplineId:first,expectedCount:1})).status,200);
  assert.equal(f.sqlite.prepare("SELECT COUNT(*) AS n FROM attempts WHERE question_id=?").get(c.id)?.n,1);
  assert.equal((await f.call(route,"DELETE",{mode:"all",expectedCount:1})).status,200);
  assert.equal(f.sqlite.prepare("SELECT COUNT(*) AS n FROM attempts").get()?.n,0);
  assert.deepEqual(f.sqlite.prepare("PRAGMA foreign_key_check").all(),[]);
});

test("exclusão permanente da questão apresenta impacto e mantém outros itens do simulado",async(t)=>{
  const f=fixture();t.after(()=>f.sqlite.close());const d=await f.entity("discipline","QA");const a=await f.question(d),b=await f.question(d);
  assert.equal((await f.call("app/api/attempts/route.ts","POST",{questionId:a.id,selectedOption:"A",confidence:"Seguro"})).status,201);
  const sim=await f.call("app/api/simulations/route.ts","POST",{allocations:[{disciplineId:d,quantity:2}],filters:{sourceMode:"all"}});
  assert.equal(sim.status,201,JSON.stringify(sim.body));
  const simRoute="app/api/simulations/[id]/route.ts";
  const initial=(await f.call(simRoute,"GET",undefined,sim.body.simulationId)).body.simulation;
  const remainingItem=initial.questions.find((row)=>row.id===b.id)!;
  assert.equal((await f.call(simRoute,"PATCH",{action:"answer",simulationQuestionId:remainingItem.simulationQuestionId,selectedOption:"A",confidence:"Seguro"},sim.body.simulationId)).status,200);
  assert.equal((await f.call(simRoute,"PATCH",{action:"finish"},sim.body.simulationId)).status,200);
  const preview=await f.call(questionRoute,"GET",undefined,a.id,"?impact=1");
  assert.equal(preview.body.impact.dependencies.find((entry)=>entry.label==="Tentativas")?.count,2);
  assert.equal(preview.body.impact.dependencies.find((entry)=>entry.label==="Vínculos de simulado")?.count,1);
  assert.equal((await f.call(questionRoute,"DELETE",undefined,a.id)).status,409);
  assert.equal((await f.call(questionRoute,"DELETE",undefined,a.id,"?permanent=1")).status,200);
  assert.equal(f.sqlite.prepare("SELECT COUNT(*) AS n FROM questions WHERE id=?").get(b.id)?.n,1);
  assert.equal(f.sqlite.prepare("SELECT COUNT(*) AS n FROM attempts WHERE question_id=?").get(a.id)?.n,0);
  const state=(await f.call(simRoute,"GET",undefined,sim.body.simulationId)).body.simulation;
  assert.equal(state.totalQuestions,1);assert.equal(state.questions[0].id,b.id);
  assert.equal(state.correctCount,1);assert.equal(state.grossPercent,100);
  assert.equal(f.sqlite.prepare("SELECT COUNT(*) AS n FROM attempts WHERE question_id=?").get(b.id)?.n,1);
  assert.deepEqual(f.sqlite.prepare("PRAGMA foreign_key_check").all(),[]);
});

test("exclusão física de questão manual remove opções e marcação sem afetar disciplinas",async(t)=>{
  const f=fixture();t.after(()=>f.sqlite.close());const d=await f.entity("discipline","QA");const q=await f.question(d);
  f.sqlite.prepare("INSERT INTO question_review_marks(question_id) VALUES (?)").run(q.id);
  f.sqlite.prepare("INSERT INTO question_transcription_audits(question_id,field) VALUES (?,'statement')").run(q.id);
  assert.equal((await f.call(questionRoute,"DELETE",undefined,q.id)).status,200);
  for(const table of ["questions","question_options","question_review_marks","question_transcription_audits"]){
    assert.equal(f.sqlite.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get()?.n,0,table);
  }
  assert.equal(f.sqlite.prepare("SELECT COUNT(*) AS n FROM disciplines").get()?.n,1);
  assert.deepEqual(f.sqlite.prepare("PRAGMA foreign_key_check").all(),[]);
});

test("questões importadas removem staging exclusivo e preservam texto-base e import compartilhados",async(t)=>{
  const f=fixture();t.after(()=>f.sqlite.close());await f.entity("discipline","QA");
  const imp=await f.imported("# TEXTO-BASE 1\nTexto compartilhado.\n"+block(1,"TEXTO-BASE: 1")+"\n"+block(2,"TEXTO-BASE: 1"));
  for(const c of imp.candidates)assert.equal((await f.call(candidateRoute,"PATCH",c,c.id)).status,200);
  assert.equal((await f.call(importRoute,"PATCH",{action:"confirm",candidateIds:imp.candidates.map((c)=>c.id)},imp.id)).status,200);
  const ids=f.sqlite.prepare("SELECT id FROM questions ORDER BY id").all().map((r)=>Number(r.id));
  assert.equal(ids.length,2);
  assert.equal((await f.call(questionRoute,"DELETE",undefined,ids[0])).status,200);
  assert.equal(f.sqlite.prepare("SELECT COUNT(*) AS n FROM import_candidates WHERE id=?").get(imp.candidates[0].id)?.n,0);
  assert.equal(f.sqlite.prepare("SELECT COUNT(*) AS n FROM import_candidates").get()?.n,1);
  assert.equal(f.sqlite.prepare("SELECT COUNT(*) AS n FROM import_candidate_options").get()?.n,2);
  assert.equal(f.sqlite.prepare("SELECT COUNT(*) AS n FROM imports").get()?.n,1);
  assert.equal(f.sqlite.prepare("SELECT COUNT(*) AS n FROM base_texts").get()?.n,1);
  assert.equal(f.sqlite.prepare("SELECT COUNT(*) AS n FROM import_base_texts").get()?.n,1);
  assert.equal((await f.call(questionRoute,"DELETE",undefined,ids[1])).status,200);
  for(const table of ["questions","question_options","import_candidates","import_candidate_options","imports","import_base_texts","base_texts"])
    assert.equal(f.sqlite.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get()?.n,0,table);
  assert.deepEqual(f.sqlite.prepare("PRAGMA foreign_key_check").all(),[]);
});

test("lote misto remove somente questões permitidas e seu staging",async(t)=>{
  const f=fixture();t.after(()=>f.sqlite.close());const d=await f.entity("discipline","QA"),manual=await f.question(d);
  const imp=await f.imported(block(3));const candidate=imp.candidates[0];
  assert.equal((await f.call(candidateRoute,"PATCH",candidate,candidate.id)).status,200);
  assert.equal((await f.call(importRoute,"PATCH",{action:"confirm",candidateIds:[candidate.id]},imp.id)).status,200);
  const importedId=Number(f.sqlite.prepare("SELECT confirmed_question_id AS id FROM import_candidates WHERE id=?").get(candidate.id)?.id);
  assert.equal((await f.call("app/api/attempts/route.ts","POST",{questionId:manual.id,selectedOption:"A",confidence:"Seguro"})).status,201);
  const result=await f.call("app/api/questions/bulk/route.ts","PATCH",{ids:[manual.id,importedId],action:"delete"});
  assert.equal(result.status,200,JSON.stringify(result.body));assert.equal(result.body.affected,1);
  assert.equal(f.sqlite.prepare("SELECT COUNT(*) AS n FROM questions WHERE id=?").get(manual.id)?.n,1);
  for(const table of ["import_candidates","import_candidate_options","imports"])
    assert.equal(f.sqlite.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get()?.n,0,table);
  assert.deepEqual(f.sqlite.prepare("PRAGMA foreign_key_check").all(),[]);
});

test("falha transacional na exclusão mantém questão, candidata e texto-base para retry",async(t)=>{
  const f=fixture();t.after(()=>f.sqlite.close());await f.entity("discipline","QA");
  const imp=await f.imported("# TEXTO-BASE 1\nTexto para rollback.\n"+block(9,"TEXTO-BASE: 1"));
  const c=imp.candidates[0];assert.equal((await f.call(candidateRoute,"PATCH",c,c.id)).status,200);
  assert.equal((await f.call(importRoute,"PATCH",{action:"confirm",candidateIds:[c.id]},imp.id)).status,200);
  const id=Number(f.sqlite.prepare("SELECT confirmed_question_id AS id FROM import_candidates WHERE id=?").get(c.id)?.id);
  f.fail(/DELETE FROM import_base_texts WHERE id IN/);
  assert.equal((await f.call(questionRoute,"DELETE",undefined,id)).status,500);
  for(const table of ["questions","question_options","import_candidates","import_candidate_options","imports","import_base_texts","base_texts"])
    assert.ok(Number(f.sqlite.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get()?.n)>0,table);
  assert.equal((await f.call(questionRoute,"DELETE",undefined,id)).status,200);
  assert.deepEqual(f.sqlite.prepare("PRAGMA foreign_key_check").all(),[]);
});

test("logs não bloqueiam Assunto e Subassunto e candidatos pendentes são preservados",async(t)=>{
  const f=fixture();t.after(()=>f.sqlite.close());const d=await f.entity("discipline","QA");const topic=await f.entity("topic","Assunto QA",d);const sub=await f.entity("subtopic","Subassunto QA",topic);
  f.sqlite.prepare("INSERT INTO technical_logs(category,message,metadata) VALUES ('Configuração','QA',?)").run(JSON.stringify({kind:"subtopic",id:sub}));
  assert.equal((await f.call(entityRoute,"DELETE",undefined,undefined,`?kind=subtopic&id=${sub}`)).status,200);
  assert.equal(f.sqlite.prepare("SELECT COUNT(*) AS n FROM technical_logs WHERE json_extract(metadata,'$.kind')='subtopic' AND json_extract(metadata,'$.id')=?").get(sub)?.n,0);
  const sub2=await f.entity("subtopic","Sub QA dois",topic);
  const imp=await f.imported(block(1));
  f.sqlite.prepare("UPDATE import_candidates SET topic_id=?,subtopic_id=?,discipline_id=? WHERE id=?").run(topic,sub2,d,imp.candidates[0].id);
  const impact=(await f.call(entityRoute,"GET",undefined,undefined,`?impact=1&kind=topic&id=${topic}`)).body.impact;
  assert.equal(impact.dependencies.find((entry)=>entry.label==="Subassuntos")?.count,1);
  assert.equal(impact.dependencies.find((entry)=>entry.label==="Candidatas de importação")?.count,1);
  assert.equal(impact.preservesQuestions,true);
  assert.equal((await f.call(entityRoute,"DELETE",undefined,undefined,`?kind=topic&id=${topic}`)).status,200);
  assert.equal(f.sqlite.prepare("SELECT topic_id,subtopic_id,review_state FROM import_candidates WHERE id=?").get(imp.candidates[0].id)?.review_state,"Pendente");
  assert.deepEqual(f.sqlite.prepare("PRAGMA foreign_key_check").all(),[]);
});

test("Subassunto sem questão, mas vinculado a candidata, é excluído desvinculando a candidata sem apagar staging",async(t)=>{
  const f=fixture();t.after(()=>f.sqlite.close());const d=await f.entity("discipline","QA");const topic=await f.entity("topic","Assunto QA",d);const sub=await f.entity("subtopic","Sub QA",topic);
  const imp=await f.imported(block(1));
  f.sqlite.prepare("UPDATE import_candidates SET discipline_id=?,topic_id=?,subtopic_id=? WHERE id=?").run(d,topic,sub,imp.candidates[0].id);
  const impact=(await f.call(entityRoute,"GET",undefined,undefined,`?impact=1&kind=subtopic&id=${sub}`)).body.impact;
  assert.equal(impact.dependencies.find((entry)=>entry.label==="Candidatas de importação")?.count,1);
  assert.equal(impact.preservesQuestions,true);
  assert.equal((await f.call(entityRoute,"DELETE",undefined,undefined,`?kind=subtopic&id=${sub}`)).status,200);
  assert.equal(f.sqlite.prepare("SELECT topic_id,subtopic_id,review_state FROM import_candidates WHERE id=?").get(imp.candidates[0].id)?.topic_id,topic);
  assert.equal(f.sqlite.prepare("SELECT subtopic_id FROM import_candidates WHERE id=?").get(imp.candidates[0].id)?.subtopic_id,null);
  assert.deepEqual(f.sqlite.prepare("PRAGMA foreign_key_check").all(),[]);
});

test("exclusão de Subassunto com questão desvincula sem apagar e mesclagem/desativação continuam funcionais",async(t)=>{
  const f=fixture();t.after(()=>f.sqlite.close());const d=await f.entity("discipline","QA");const topic=await f.entity("topic","Assunto QA",d);const a=await f.entity("subtopic","Sub A",topic);const b=await f.entity("subtopic","Sub B",topic);
  const q=await f.question(d,{topicId:topic,subtopicId:a});
  assert.equal((await f.call(entityRoute,"PATCH",{kind:"subtopic",id:b,action:"toggle",active:false})).status,200);
  assert.equal((await f.call(entityRoute,"PATCH",{kind:"subtopic",id:b,action:"toggle",active:true})).status,200);
  assert.equal((await f.call(entityRoute,"PATCH",{kind:"subtopic",id:a,action:"merge",targetId:b})).status,200);
  assert.equal(f.sqlite.prepare("SELECT subtopic_id FROM questions WHERE id=?").get(q.id)?.subtopic_id,b);
  assert.equal((await f.call(entityRoute,"DELETE",undefined,undefined,`?kind=subtopic&id=${b}`)).status,200);
  const kept=f.sqlite.prepare("SELECT topic_id,subtopic_id,classification_review_required FROM questions WHERE id=?").get(q.id);
  assert.deepEqual({...kept},{topic_id:topic,subtopic_id:null,classification_review_required:1});
  assert.deepEqual(f.sqlite.prepare("PRAGMA foreign_key_check").all(),[]);
});

test("falha na exclusão de Assunto reverte questão, histórico e estrutura juntos",async(t)=>{
  const f=fixture();t.after(()=>f.sqlite.close());const d=await f.entity("discipline","QA");const topic=await f.entity("topic","Assunto QA",d);const q=await f.question(d,{topicId:topic});
  await f.call("app/api/attempts/route.ts","POST",{questionId:q.id,selectedOption:"A",confidence:"Seguro"});
  f.fail(/DELETE FROM topics WHERE id/);
  assert.equal((await f.call(entityRoute,"DELETE",undefined,undefined,`?kind=topic&id=${topic}&permanent=1`)).status,500);
  assert.equal(f.sqlite.prepare("SELECT COUNT(*) AS n FROM questions WHERE id=?").get(q.id)?.n,1);
  assert.equal(f.sqlite.prepare("SELECT COUNT(*) AS n FROM attempts WHERE question_id=?").get(q.id)?.n,1);
  assert.equal(f.sqlite.prepare("SELECT COUNT(*) AS n FROM topics WHERE id=?").get(topic)?.n,1);
  assert.deepEqual(f.sqlite.prepare("PRAGMA foreign_key_check").all(),[]);
});

test("carregar configurações não recria categorias nem remove Trânsito",async(t)=>{
  const f=fixture();t.after(()=>f.sqlite.close());
  const id=await f.entity("discipline","Trânsito");
  const removed=await f.entity("discipline","Matemática");
  f.sqlite.prepare("DELETE FROM disciplines WHERE id=?").run(removed);
  f.sqlite.prepare("UPDATE disciplines SET active=0 WHERE id=?").run(id);
  const difficulty=await f.entity("difficulty","Média");
  f.sqlite.prepare("DELETE FROM catalog_entities WHERE id=?").run(difficulty);
  const result=await f.call(entityRoute,"GET");
  assert.equal(result.status,200);
  assert.equal(result.body.entities.length,1);
  assert.equal(result.body.entities[0].id,id);
  assert.equal(f.sqlite.prepare("SELECT active FROM disciplines WHERE id=?").get(id)?.active,0);
});

test("questão e alternativas sofrem rollback juntas em falha",async(t)=>{
  const f=fixture();t.after(()=>f.sqlite.close());const discipline=await f.entity("discipline","QA");
  f.fail(/INSERT INTO question_options/);
  const result=await f.call("app/api/questions/route.ts","POST",{statement:"QA falha",disciplineId:discipline,options:f.options,answerKey:"A"});
  assert.equal(result.status,500);
  assert.equal(f.sqlite.prepare("SELECT count(*) AS n FROM questions").get()?.n,0);
});

test("edição oficial preserva origem, auditoria e texto-base de outras questões",async(t)=>{
  const f=fixture();t.after(()=>f.sqlite.close());const discipline=await f.entity("discipline","QA");
  const first=await f.question(discipline,{sourceType:"Oficial",baseTextContent:"Texto original"});
  const second=await f.question(discipline,{baseTextId:first.baseTextId});
  const edit={...first,statement:"QA corrigida",sourceType:"Manual",baseTextContent:"Texto corrigido"};
  assert.equal((await f.call(questionRoute,"PATCH",edit,first.id)).status,409);
  const saved=await f.call(questionRoute,"PATCH",{...edit,transcriptionCorrectionConfirmed:true},first.id);
  assert.equal(saved.status,200,JSON.stringify(saved.body));
  assert.equal(saved.body.question.sourceType,"Oficial");
  assert.ok(saved.body.question.transcriptionAudits!.length>=2);
  assert.equal((await f.call(questionRoute,"GET",undefined,second.id)).body.question.baseTextContent,"Texto original");
  f.fail(/INSERT INTO question_options/);
  assert.equal((await f.call(questionRoute,"PATCH",{...saved.body.question,statement:"QA não deve salvar",transcriptionCorrectionConfirmed:true},first.id)).status,500);
  assert.equal((await f.call(questionRoute,"GET",undefined,first.id)).body.question.statement,"QA corrigida");
});

test("revisão de candidato faz rollback de texto e alternativas",async(t)=>{
  const f=fixture();t.after(()=>f.sqlite.close());await f.entity("discipline","QA");
  const imp=await f.imported(block(1));const candidate=imp.candidates[0];
  f.fail(/INSERT INTO import_candidate_options/);
  const result=await f.call(candidateRoute,"PATCH",{...candidate,statement:"Não salvar"},candidate.id);
  assert.equal(result.status,500);
  const refreshed=(await f.call(importRoute,"GET",undefined,imp.id)).body.import;
  assert.equal(refreshed.candidates[0].statement,candidate.statement);
  assert.equal(refreshed.candidates[0].reviewState,"Pendente");
});

test("confirmação exige seleção explícita e revisão; repetição não duplica",async(t)=>{
  const f=fixture();t.after(()=>f.sqlite.close());await f.entity("discipline","QA");
  const imp=await f.imported(block(1));const candidate=imp.candidates[0];
  assert.equal((await f.call(importRoute,"PATCH",{action:"confirm",candidateIds:[candidate.id]},imp.id)).status,409);
  assert.equal((await f.call(candidateRoute,"PATCH",candidate,candidate.id)).status,200);
  assert.equal((await f.call(importRoute,"PATCH",{action:"confirm",candidateIds:[]},imp.id)).status,400);
  assert.equal(f.sqlite.prepare("SELECT count(*) AS n FROM questions").get()?.n,0);
  const result=await f.call(importRoute,"PATCH",{action:"confirm",candidateIds:[candidate.id]},imp.id);
  assert.equal(result.status,200,JSON.stringify(result.body));
  await f.call(importRoute,"PATCH",{action:"confirm",candidateIds:[candidate.id]},imp.id);
  assert.equal(f.sqlite.prepare("SELECT count(*) AS n FROM questions").get()?.n,1);
  assert.equal(f.sqlite.prepare("SELECT count(*) AS n FROM question_options").get()?.n,2);
  await f.call(importRoute,"PATCH",{action:"cancel"},imp.id);
  assert.equal(f.sqlite.prepare("SELECT count(*) AS n FROM questions").get()?.n,1);
});

test("uma revisão consulta D1 várias vezes; o limite por requisição rejeita três candidatas",async(t)=>{
  const f=fixture();t.after(()=>f.sqlite.close());await f.entity("discipline","QA");
  const imp=await f.imported([1,2,3].map((i)=>block(i)).join("\n"));
  const single=await f.call(candidateRoute,"PATCH",imp.candidates[0],imp.candidates[0].id);
  assert.equal(single.status,200);
  assert.ok(single.queries>=5,`A revisão deve exercitar as consultas reais; recebeu ${single.queries}`);
  const bulk=await f.call("app/api/imports/[id]/reviews/route.ts","PATCH",{candidates:imp.candidates.map((c)=>({id:c.id,draft:c}))},imp.id);
  assert.equal(bulk.status,400);
  const confirm=await f.call(importRoute,"PATCH",{action:"confirm",candidateIds:imp.candidates.map((c)=>c.id)},imp.id);
  assert.equal(confirm.status,400);
  assert.equal(f.sqlite.prepare("SELECT COUNT(*) AS n FROM questions").get()?.n,0);
});

test("falha ao confirmar não deixa questão incompleta; pendência pode ser retomada",async(t)=>{
  const f=fixture();t.after(()=>f.sqlite.close());await f.entity("discipline","QA");
  const imp=await f.imported(block(1));const candidate=imp.candidates[0];
  await f.call(candidateRoute,"PATCH",candidate,candidate.id);
  f.fail(/INSERT INTO question_options/);
  const result=await f.call(importRoute,"PATCH",{action:"confirm",candidateIds:[candidate.id]},imp.id);
  assert.equal(result.status,409);
  assert.match(result.body.error,/0 de 1/);
  assert.equal(result.body.import.candidates[0].reviewState,"Revisada");
  assert.equal(f.sqlite.prepare("SELECT count(*) AS n FROM questions").get()?.n,0);
});

test("texto-base compartilhado é criado uma única vez na confirmação",async(t)=>{
  const f=fixture();t.after(()=>f.sqlite.close());await f.entity("discipline","QA");
  const imp=await f.imported("# TEXTO-BASE 1\nTexto comum.\n"+block(1,"TEXTO-BASE: TEXTO-BASE 1")+"\n"+block(2,"TEXTO-BASE: TEXTO-BASE 1"));
  for(const c of imp.candidates) assert.equal((await f.call(candidateRoute,"PATCH",c,c.id)).status,200);
  const result=await f.call(importRoute,"PATCH",{action:"confirm",candidateIds:imp.candidates.map((c:ImportCandidate)=>c.id)},imp.id);
  assert.equal(result.status,200,JSON.stringify(result.body));
  assert.equal(f.sqlite.prepare("SELECT count(*) AS n FROM base_texts").get()?.n,1);
  assert.equal(f.sqlite.prepare("SELECT count(DISTINCT base_text_id) AS n FROM questions").get()?.n,1);
});

test("imagens de candidata e texto-base passam ao registro definitivo sem duplicação",async(t)=>{
  const f=fixture();t.after(()=>f.sqlite.close());await f.entity("discipline","QA");
  const imp=await f.imported("# TEXTO-BASE 1\nTexto comum.\n"+block(1,"TEXTO-BASE: TEXTO-BASE 1")+"\n"+block(2,"TEXTO-BASE: TEXTO-BASE 1"));
  const base=imp.baseTexts[0], candidate=imp.candidates[0];
  f.sqlite.prepare("INSERT INTO media_assets (candidate_id,object_key,original_name,mime_type,size_bytes,alt_text) VALUES (?,?,?,?,?,?)")
    .run(candidate.id,`candidates/${candidate.id}/aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa.png`,"questao.png","image/png",64,"Gráfico da pergunta");
  f.sqlite.prepare("INSERT INTO media_assets (import_base_text_id,object_key,original_name,mime_type,size_bytes,alt_text) VALUES (?,?,?,?,?,?)")
    .run(base.id,`import-base-texts/${base.id}/bbbbbbbb-bbbb-4bbb-bbbb-bbbbbbbbbbbb.webp`,"texto.webp","image/webp",88,"Mapa compartilhado");
  const pending=(await f.call(importRoute,"GET",undefined,imp.id)).body.import;
  assert.equal(pending.candidates[0].images?.[0].altText,"Gráfico da pergunta");
  assert.equal(pending.baseTexts[0].images?.[0].altText,"Mapa compartilhado");
  for(const entry of imp.candidates)assert.equal((await f.call(candidateRoute,"PATCH",entry,entry.id)).status,200);
  const result=await f.call(importRoute,"PATCH",{action:"confirm",candidateIds:imp.candidates.map((c:ImportCandidate)=>c.id)},imp.id);
  assert.equal(result.status,200,JSON.stringify(result.body));
  const rows=f.sqlite.prepare("SELECT candidate_id,import_base_text_id,question_id,base_text_id FROM media_assets ORDER BY id").all();
  assert.equal(rows.length,2);
  assert.equal(rows[0].candidate_id,null);assert.ok(rows[0].question_id);
  assert.equal(rows[1].import_base_text_id,null);assert.ok(rows[1].base_text_id);
  const first=(await f.call(questionRoute,"GET",undefined,Number(rows[0].question_id))).body.question;
  assert.equal(first.images?.[0].altText,"Gráfico da pergunta");
  assert.equal(first.baseTextImages?.[0].altText,"Mapa compartilhado");
  const second=(await f.call(questionRoute,"GET",undefined,result.body.import.candidates[1].confirmedQuestionId as number)).body.question;
  assert.equal(second.baseTextImages?.[0].id,first.baseTextImages?.[0].id);
});

test("falha na promoção de mídia preserva staging e não grava questão pela metade",async(t)=>{
  const f=fixture();t.after(()=>f.sqlite.close());await f.entity("discipline","QA");
  const imp=await f.imported(block(1));const candidate=imp.candidates[0];
  f.sqlite.prepare("INSERT INTO media_assets (candidate_id,object_key,original_name,mime_type,size_bytes) VALUES (?,?,?,?,?)")
    .run(candidate.id,`candidates/${candidate.id}/aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa.png`,"imagem.png","image/png",64);
  assert.equal((await f.call(candidateRoute,"PATCH",candidate,candidate.id)).status,200);
  f.fail(/UPDATE media_assets SET question_id/);
  assert.equal((await f.call(importRoute,"PATCH",{action:"confirm",candidateIds:[candidate.id]},imp.id)).status,409);
  assert.equal(f.sqlite.prepare("SELECT COUNT(*) AS n FROM questions").get()?.n,0);
  assert.equal(f.sqlite.prepare("SELECT candidate_id,question_id FROM media_assets").get()?.candidate_id,candidate.id);
});

test("criar e vincular assunto em massa respeita a disciplina superior",async(t)=>{
  const f=fixture();t.after(()=>f.sqlite.close());await f.entity("discipline","QA");await f.entity("discipline","QA outra");
  const imp=await f.imported(block(1,"ASSUNTO: Mesmo nome")+"\n"+block(2,"ASSUNTO: Mesmo nome").replace("DISCIPLINA: QA","DISCIPLINA: QA outra"));
  const result=await f.call("app/api/import-candidates/[id]/entities/route.ts","POST",{kind:"topic",value:"Mesmo nome",applyAll:true},imp.candidates[0].id);
  assert.equal(result.status,200);assert.equal(result.body.linked,1);
  const next=(await f.call(importRoute,"GET",undefined,imp.id)).body.import;
  assert.equal(next.candidates[1].topicId,null);
  assert.equal(next.candidates[1].missingEntities!.length,1);
});

test("candidata não cria assunto implicitamente e somente é confirmada após vínculo",async(t)=>{
  const f=fixture();t.after(()=>f.sqlite.close());const d=await f.entity("discipline","QA");
  const imp=await f.imported(block(1,"ASSUNTO: Inexistente"));const c=imp.candidates[0];
  assert.equal((await f.call(candidateRoute,"PATCH",c,c.id)).status,409);
  assert.equal(f.sqlite.prepare("SELECT COUNT(*) AS n FROM topics").get()?.n,0);
  const linked=await f.call("app/api/import-candidates/[id]/entities/route.ts","POST",{kind:"topic",value:"Inexistente",applyAll:true},c.id);
  assert.equal(linked.status,200);
  const next=(await f.call(importRoute,"GET",undefined,imp.id)).body.import.candidates[0];
  assert.equal(next.disciplineId,d);
  assert.ok(next.topicId);
  assert.equal((await f.call(candidateRoute,"PATCH",next,next.id)).status,200);
  assert.equal((await f.call(importRoute,"PATCH",{action:"confirm",candidateIds:[c.id]},imp.id)).status,200);
  assert.equal(f.sqlite.prepare("SELECT COUNT(*) AS n FROM topics").get()?.n,1);
});

test("contagem e lote de estudo respeitam disciplina, assunto e subassunto e ocultam correção",async(t)=>{
  const f=fixture();t.after(()=>f.sqlite.close());
  const d=await f.entity("discipline","QA");const other=await f.entity("discipline","Outro");
  const topic=await f.entity("topic","Assunto",d);const sub=await f.entity("subtopic","Subassunto",topic);
  const a=await f.question(d,{topicId:topic,subtopicId:sub,statement:"Alvo 1",comment:"Explicação 1"});
  await f.question(d,{topicId:topic,statement:"Alvo 2"});
  await f.question(other,{statement:"Fora"});
  const params=`?random=1&disciplineId=${d}&topicId=${topic}`;
  const count=await f.call("app/api/questions/route.ts","GET",undefined,undefined,params+"&count=1");
  assert.equal((count.body as unknown as {total:number}).total,2);
  const filtered=await f.call("app/api/questions/route.ts","GET",undefined,undefined,params+`&subtopicId=${sub}&batch=1`);
  const questions=(filtered.body as unknown as {questions:Question[]}).questions;
  assert.equal(questions.length,1);
  assert.equal(questions[0].id,a.id);
  assert.equal(questions[0].answerKey,undefined);
  assert.equal(questions[0].comment,undefined);
  assert.equal(questions[0].options?.length,2);
});

test("simulado respeita a hierarquia e não repete questões entre recortes sobrepostos",async(t)=>{
  const f=fixture();t.after(()=>f.sqlite.close());
  const d=await f.entity("discipline","QA");const other=await f.entity("discipline","Outra");
  const topic=await f.entity("topic","Assunto",d);const sub=await f.entity("subtopic","Subassunto",topic);
  const first=await f.question(d,{topicId:topic,subtopicId:sub,statement:"Primeira"});
  const second=await f.question(d,{topicId:topic,subtopicId:sub,statement:"Segunda"});
  assert.equal((await f.call("app/api/simulations/route.ts","POST",{allocations:[{disciplineId:other,topicId:topic,subtopicId:sub,quantity:1}] })).status,400);
  const result=await f.call("app/api/simulations/route.ts","POST",{
    allocations:[{disciplineId:d,topicId:topic,subtopicId:sub,quantity:1},{disciplineId:d,topicId:topic,quantity:1}],
  });
  assert.equal(result.status,201,JSON.stringify(result.body));
  const ids=f.sqlite.prepare("SELECT question_id FROM simulation_questions WHERE simulation_id=? ORDER BY position").all(result.body.simulationId).map((row)=>row.question_id);
  assert.equal(ids.length,2);
  assert.equal(new Set(ids).size,2);
  assert.ok(ids.every((id)=>[first.id,second.id].includes(Number(id))));
});

test("mesclagem entre assuntos de disciplinas distintas preserva a hierarquia",async(t)=>{
  const f=fixture();t.after(()=>f.sqlite.close());const d1=await f.entity("discipline","QA");const d2=await f.entity("discipline","QA dois");
  const a=await f.entity("topic","Assunto A",d1);const b=await f.entity("topic","Assunto B",d2);
  const sa=await f.entity("subtopic","Mesmo subassunto",a);const sb=await f.entity("subtopic","Mesmo subassunto",b);
  const q=await f.question(d1,{topicId:a,subtopicId:sa});
  const merged=await f.call(entityRoute,"PATCH",{kind:"topic",id:a,action:"merge",targetId:b});
  assert.equal(merged.status,200,JSON.stringify(merged.body));
  const saved=(await f.call(questionRoute,"GET",undefined,q.id)).body.question;
  assert.equal(saved.disciplineId,d2);assert.equal(saved.topicId,b);assert.equal(saved.subtopicId,sb);
});

test("gabarito separado anulado altera status e exige nova revisão",async(t)=>{
  const f=fixture();t.after(()=>f.sqlite.close());await f.entity("discipline","QA");const imp=await f.imported(block(1));
  await f.call(candidateRoute,"PATCH",imp.candidates[0],imp.candidates[0].id);
  const result=await f.call(importRoute,"PATCH",{action:"apply-answer-key",text:"1 ANULADA\n999 A"},imp.id);
  assert.equal(result.status,200);assert.equal(result.body.matched,1);
  assert.equal(result.body.import.candidates[0].status,"Anulada");
  assert.equal(result.body.import.candidates[0].reviewState,"Pendente");
});

test("gabarito separado reverte registro e alterações dos candidatos em falha",async(t)=>{
  const f=fixture();t.after(()=>f.sqlite.close());await f.entity("discipline","QA");
  const imp=await f.imported(block(1));
  const before=f.sqlite.prepare("SELECT count(*) AS n FROM imports").get()?.n;
  f.fail(/UPDATE import_candidates SET answer_key/);
  const result=await f.call(importRoute,"PATCH",{action:"apply-answer-key",text:"1 ANULADA"},imp.id);
  assert.equal(result.status,500);
  assert.equal(f.sqlite.prepare("SELECT count(*) AS n FROM imports").get()?.n,before);
  const next=(await f.call(importRoute,"GET",undefined,imp.id)).body.import;
  assert.equal(next.candidates[0].answerKey,"A");
  assert.equal(next.candidates[0].status,imp.candidates[0].status);
});

test("finalização de simulado reverte tudo em falha e é idempotente",async(t)=>{
  const f=fixture();t.after(()=>f.sqlite.close());const d=await f.entity("discipline","QA");await f.question(d);
  const created=await f.call("app/api/simulations/route.ts","POST",{title:"QA",allocations:[{disciplineId:d,quantity:1}],filters:{sourceMode:"all"}});
  assert.equal(created.status,201,JSON.stringify(created.body));
  const id=created.body.simulationId;
  const route="app/api/simulations/[id]/route.ts";
  const detail=(await f.call(route,"GET",undefined,id)).body.simulation;
  const sq=detail.questions[0];
  await f.call(route,"PATCH",{action:"answer",simulationQuestionId:sq.simulationQuestionId,selectedOption:"A",confidence:"Seguro"},id);
  f.fail(/INSERT OR IGNORE INTO attempts/);
  assert.equal((await f.call(route,"PATCH",{action:"finish"},id)).status,500);
  assert.equal(f.sqlite.prepare("SELECT status FROM simulations WHERE id=?").get(id)?.status,"Em andamento");
  assert.equal(f.sqlite.prepare("SELECT count(*) AS n FROM attempts").get()?.n,0);
  const finished=await f.call(route,"PATCH",{action:"finish"},id);
  assert.equal(finished.status,200);assert.equal(finished.body.simulation.correctCount,1);
  await f.call(route,"PATCH",{action:"finish"},id);
  assert.equal(f.sqlite.prepare("SELECT count(*) AS n FROM attempts").get()?.n,1);
});

test("importação com 130 candidatas abre inteira e lote só altera IDs selecionados",async(t)=>{
  const f=fixture();t.after(()=>f.sqlite.close());const d=await f.entity("discipline","QA");
  // One request stages at most 40 questions; stage 40+40+40+10 and gather them into one import.
  const parts:number[]=[];
  for(let start=1;start<=130;start+=40){
    const staged=await f.call("app/api/imports/route.ts","POST",{items:[{name:"QA.txt",type:"text/plain",text:Array.from({length:Math.min(40,131-start)},(_,i)=>block(start+i)).join("\n")}]});
    assert.equal(staged.status,201,JSON.stringify(staged.body));parts.push(Number(staged.body.imports[0].id));
  }
  for(const id of parts.slice(1)){f.sqlite.prepare("UPDATE import_candidates SET import_id=? WHERE import_id=?").run(parts[0],id);f.sqlite.prepare("DELETE FROM imports WHERE id=?").run(id);}
  const imp=(await f.call(importRoute,"GET",undefined,parts[0])).body.import;
  assert.equal(imp.candidates.length,130);assert.equal(imp.candidates[129].options.length,2);
  const a=await f.question(d);const b=await f.question(d);
  const result=await f.call("app/api/questions/bulk/route.ts","PATCH",{ids:[a.id],action:"status",value:"Desatualizada"});
  assert.equal(result.status,200,JSON.stringify(result.body));
  assert.equal((await f.call(questionRoute,"GET",undefined,a.id)).body.question.status,"Desatualizada");
  assert.equal((await f.call(questionRoute,"GET",undefined,b.id)).body.question.status,"Ativa");
});

test("simulado comum não inclui questões desatualizadas",async(t)=>{
  const f=fixture();t.after(()=>f.sqlite.close());const d=await f.entity("discipline","QA");
  await f.question(d,{status:"Desatualizada"});
  const created=await f.call("app/api/simulations/route.ts","POST",{allocations:[{disciplineId:d,quantity:1}],filters:{sourceMode:"all"}});
  assert.equal(created.status,409);
  assert.equal(f.sqlite.prepare("SELECT count(*) AS n FROM simulations").get()?.n,0);
});

test("lote parcialmente concluído identifica sucessos e mantém a pendência",async(t)=>{
  const f=fixture();t.after(()=>f.sqlite.close());const d=await f.entity("discipline","QA");
  const old=await f.question(d,{sourceType:"Oficial",statement:"Questão que já possui conteúdo protegido"});
  const imp=await f.imported(block(1)+"\n"+block(2));
  for(const c of imp.candidates) await f.call(candidateRoute,"PATCH",c,c.id);
  f.sqlite.prepare("UPDATE import_candidates SET duplicate_question_ids=?,duplicate_decision='substituir' WHERE id=?").run(JSON.stringify([old.id]),imp.candidates[1].id);
  const result=await f.call(importRoute,"PATCH",{action:"confirm",candidateIds:imp.candidates.map((c:ImportCandidate)=>c.id)},imp.id);
  assert.equal(result.status,200);assert.equal(result.body.results.filter((item:{reason?:string})=>item.reason).length,1);
  assert.equal(result.body.import.candidates[0].reviewState,"Importada");
  assert.equal(result.body.import.candidates[1].reviewState,"Revisada");
  assert.equal((await f.call(questionRoute,"GET",undefined,old.id)).body.question.statement,old.statement);
});

test("tentativa com alternativa inexistente não contamina o histórico",async(t)=>{
  const f=fixture();t.after(()=>f.sqlite.close());const d=await f.entity("discipline","QA");const q=await f.question(d);
  const result=await f.call("app/api/attempts/route.ts","POST",{questionId:q.id,selectedOption:"Z",confidence:"Seguro"});
  assert.equal(result.status,400);
  assert.equal(f.sqlite.prepare("SELECT count(*) AS n FROM attempts").get()?.n,0);
});

test("cadastro e edição aceitam questão sem gabarito",async(t)=>{
  const f=fixture();t.after(()=>f.sqlite.close());const d=await f.entity("discipline","QA");
  const q=await f.question(d,{answerKey:"",status:"Sem gabarito"});
  assert.equal(q.answerKey,null);
  const saved=await f.call(questionRoute,"PATCH",{...q,statement:"QA sem resposta oficial",answerKey:""},q.id);
  assert.equal(saved.status,200,JSON.stringify(saved.body));
  assert.equal(saved.body.question.answerKey,null);
});

test("falha na criação não deixa simulado vazio",async(t)=>{
  const f=fixture();t.after(()=>f.sqlite.close());const d=await f.entity("discipline","QA");await f.question(d);
  f.fail(/INSERT INTO simulation_questions/);
  const result=await f.call("app/api/simulations/route.ts","POST",{allocations:[{disciplineId:d,quantity:1}],filters:{sourceMode:"all"}});
  assert.equal(result.status,500);
  assert.equal(f.sqlite.prepare("SELECT count(*) AS n FROM simulations").get()?.n,0);
});

test("Resolver distribui sessão aleatória entre disciplinas sem repetir questões",async(t)=>{
  const f=fixture();t.after(()=>f.sqlite.close());const a=await f.entity("discipline","QA A");const b=await f.entity("discipline","QA B");
  await f.question(a,{statement:"A1"});const bQuestions:Question[]=[];
  for(let n=1;n<=4;n++)bQuestions.push(await f.question(b,{statement:`B${n}`}));
  const path="app/api/questions/route.ts";
  const session=await f.call(path,"GET",undefined,undefined,`?random=1&session=1&quantity=4&disciplineIds=${a},${b}`);
  assert.equal(session.status,200,JSON.stringify(session.body));assert.equal(session.body.ids.length,4);
  assert.equal(new Set(session.body.ids).size,4);
  const subjects=session.body.ids.map((id)=>Number(f.sqlite.prepare("SELECT discipline_id FROM questions WHERE id=?").get(id)?.discipline_id));
  assert.equal(subjects.filter((id)=>id===a).length,1);assert.equal(subjects.filter((id)=>id===b).length,3);
  assert.equal((await f.call(path,"GET",undefined,undefined,`?random=1&session=1&quantity=6&disciplineIds=${a},${b}`)).status,409);
  f.sqlite.prepare("UPDATE disciplines SET active=0 WHERE id=?").run(a);
  assert.equal((await f.call(path,"GET",undefined,undefined,`?random=1&session=1&quantity=1&disciplineIds=${a}`)).status,400);
  const all=await f.call(path,"GET",undefined,undefined,"?random=1&session=1&quantity=3&disciplineIds=");
  assert.equal(all.status,200,JSON.stringify(all.body));assert.ok(all.body.ids.every((id)=>bQuestions.some((q)=>q.id===id)));
});

test("Resolver aceita assuntos de pais diferentes e rejeita hierarquia inválida",async(t)=>{
  const f=fixture();t.after(()=>f.sqlite.close());const a=await f.entity("discipline","QA A");const b=await f.entity("discipline","QA B");
  const ta=await f.entity("topic","Assunto A",a);const tb=await f.entity("topic","Assunto B",b);
  const sa=await f.entity("subtopic","Parte A",ta);const sb=await f.entity("subtopic","Parte B",tb);
  await f.question(a,{topicId:ta,subtopicId:sa});await f.question(b,{topicId:tb,subtopicId:sb});
  const path="app/api/questions/route.ts";
  const valid=await f.call(path,"GET",undefined,undefined,`?random=1&session=1&quantity=2&disciplineIds=${a},${b}&topicIds=${ta},${tb}&subtopicIds=${sa},${sb}`);
  assert.equal(valid.status,200,JSON.stringify(valid.body));assert.equal(valid.body.ids.length,2);
  assert.equal((await f.call(path,"GET",undefined,undefined,`?random=1&count=1&disciplineIds=${a}&topicIds=${tb}`)).status,400);
  assert.equal((await f.call(path,"GET",undefined,undefined,`?random=1&count=1&disciplineIds=${a},${b}&topicIds=${ta}&subtopicIds=${sb}`)).status,400);
});

test("Simulado automático compensa disciplina curta e relatório preserva disciplinas",async(t)=>{
  const f=fixture();t.after(()=>f.sqlite.close());const a=await f.entity("discipline","QA A");const b=await f.entity("discipline","QA B");
  await f.question(a);for(let n=0;n<3;n++)await f.question(b);
  const path="app/api/simulations/route.ts",body={mode:"automatic",disciplineIds:[a,b],quantity:4,filters:{sourceMode:"all"}};
  const created=await f.call(path,"POST",body);assert.equal(created.status,201,JSON.stringify(created.body));
  const sim=await f.call("app/api/simulations/[id]/route.ts","GET",undefined,created.body.simulationId);
  assert.equal(sim.body.simulation.questions.length,4);assert.equal(new Set(sim.body.simulation.questions.map((q)=>q.id)).size,4);
  assert.deepEqual(new Set(sim.body.simulation.questions.map((q)=>q.disciplineId)),new Set([a,b]));
  const insufficient=await f.call(path,"POST",{...body,quantity:5});assert.equal(insufficient.status,409);
  f.sqlite.prepare("UPDATE disciplines SET active=0 WHERE id=?").run(a);
  assert.equal((await f.call(path,"POST",body)).status,400);
  assert.deepEqual(f.sqlite.prepare("PRAGMA foreign_key_check").all(),[]);
});

test("staging: 40 questões em um documento ou em 10 documentos cabem no orçamento de consultas do D1 Free",async(t)=>{
  const { stagingQueryBudget, MAX_STAGED_QUESTIONS } = await import("../lib/import-batch.ts");
  const f=fixture();t.after(()=>f.sqlite.close());
  const text=(from:number,count:number)=>"# TEXTO-BASE 1\nTexto compartilhado.\n"+Array.from({length:count},(_,i)=>block(from+i,"TEXTO-BASE: 1")).join("\n");
  const one=await f.call("app/api/imports/route.ts","POST",{items:[{name:"QA.txt",type:"text/plain",text:text(1,MAX_STAGED_QUESTIONS)}]});
  assert.equal(one.status,201,JSON.stringify(one.body));assert.equal(one.body.imports[0].candidates.length,40);
  assert.ok(one.d1Queries<=stagingQueryBudget(1),`1 documento: ${one.d1Queries} consultas`);
  const small=await f.call("app/api/imports/route.ts","POST",{items:[{name:"QA.txt",type:"text/plain",text:text(1,1)}]});
  assert.equal(small.d1Queries,one.d1Queries,"o custo não cresce com o número de questões");
  const ten=await f.call("app/api/imports/route.ts","POST",{items:Array.from({length:10},(_,i)=>({name:`QA-${i}.txt`,type:"text/plain",text:text(i*4+1,4)}))});
  assert.equal(ten.status,201,JSON.stringify(ten.body));assert.equal(ten.body.imports.length,10);
  assert.ok(ten.d1Queries<=stagingQueryBudget(10)&&stagingQueryBudget(10)<=50,`10 documentos: ${ten.d1Queries} consultas`);
});
