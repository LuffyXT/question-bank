import assert from "node:assert/strict";
import test from "node:test";
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import { mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { IMPORT_BATCH_SIZE, runImportBatches } from "../lib/import-batch.ts";

const root = fileURLToPath(new URL("../", import.meta.url));
const require = createRequire(import.meta.url);
const { Miniflare } = createRequire(require.resolve("wrangler"))("miniflare");
const secret = "only-local-test-secret";

// The bootstrap script exists only inside this throwaway Miniflare fixture.
// No SQL execution endpoint is included in the deployed Worker bundle.
const bootstrap = `export default {async fetch(request,env){
  try { await env.DB.prepare(await request.text()).run(); return new Response("ok"); }
  catch (error) { return new Response(String(error),{status:500}); }
}}`;

test("Worker privado integra D1, regras de domínio, batch e R2 sem SQL público", async (t) => {
  execFileSync(process.execPath, ["worker/build.mjs"], { cwd: root, stdio: "ignore" });
  const directory = mkdtempSync(join(tmpdir(), "banco-worker-qa-"));
  const common = {
    modules: true, compatibilityDate: "2026-05-22", cf: false,
    d1Databases: { DB: "qa-disposable" }, r2Buckets: { MEDIA: "qa-disposable" },
    d1Persist: directory, r2Persist: directory,
    bindings: { API_SHARED_SECRET: secret },
  };
  const local = new Miniflare({ ...common, script: bootstrap });
  t.after(async () => { await local.dispose(); rmSync(directory, { recursive: true, force: true }); });

  for (const file of readdirSync(resolve(root, "drizzle")).filter((name) => name.endsWith(".sql")).sort()) {
    const sql = readFileSync(resolve(root, "drizzle", file), "utf8");
    for (const statement of sql.split("--> statement-breakpoint").map((part) => part.trim()).filter(Boolean)) {
      const result = await local.dispatchFetch("https://qa.local/bootstrap", { method: "POST", body: statement });
      assert.equal(result.status, 200, `${file}: ${await result.text()}`);
    }
  }
  for (const name of ["Língua Portuguesa", "Matemática", "Informática", "Direito Administrativo", "Legislação Local"]) {
    const statement = `INSERT INTO disciplines (name,slug,normalized_name) VALUES ('${name}','${name.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g,"").replace(/[^a-z0-9]+/g,"-").replace(/-$/,"")}','${name.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g,"")}')`;
    const result = await local.dispatchFetch("https://qa.local/bootstrap", { method: "POST", body: statement });
    assert.equal(result.status, 200, await result.text());
  }
  await local.setOptions({ ...common, scriptPath: resolve(root, "worker/dist/index.js") });

  // As asserções legadas leem mensagens em português (x-locale: pt-BR). Sem o cabeçalho,
  // o Worker responde em inglês, o idioma padrão; null omite o cabeçalho.
  const invoke = async (path: string, method = "GET", body?: object | FormData, authorized = true, locale: "en" | "pt-BR" | null = "pt-BR") => {
    const serialized = body instanceof FormData
      ? new Request("https://qa.local/form", { method: "POST", body }) : null;
    return local.dispatchFetch(`https://qa.local/v1/${path}`, {
      method,
      headers: {
      ...(authorized ? { authorization: `Bearer ${secret}` } : {}),
      ...(serialized ? { "content-type": serialized.headers.get("content-type")! } : body ? { "content-type": "application/json" } : {}),
      origin: "https://site.qa", "sec-fetch-site": "same-origin", "x-banco-site-origin": "https://site.qa",
      ...(locale ? { "x-locale": locale } : {}),
      },
      ...(body ? { body: serialized ? await serialized.arrayBuffer() : JSON.stringify(body) } : {}),
    });
  };

  assert.equal((await invoke("meta", "GET", undefined, false)).status, 401);
  assert.equal((await local.dispatchFetch("https://qa.local/v1/meta", { headers: { authorization: "Bearer wrong" } })).status, 401);
  assert.equal((await invoke("query", "POST", { sql: "DELETE FROM questions" })).status, 404);
  assert.equal((await invoke("media/123/../../query")).status, 404);
  const meta = await (await invoke("meta")).json() as { disciplines: Array<{id:number}> };
  assert.equal(meta.disciplines.length, 5);

  const created = await invoke("questions", "POST", {
    statement: "QA descartável — Worker", disciplineId: meta.disciplines[0].id,
    options: [{ label: "A", content: "Certo", position: 0 }, { label: "B", content: "Errado", position: 1 }],
    answerKey: "A", comment: "Comentário de QA",
  });
  assert.equal(created.status, 201, await created.clone().text());
  const question = (await created.json() as {question:{id:number;options:Array<unknown>}}).question;
  assert.equal(question.options.length, 2);
  assert.equal((await invoke(`questions/${question.id}`)).status, 200);
  assert.equal((await invoke("questions?q=QA%20descart%C3%A1vel")).status, 200);

  const attempt = await invoke("attempts", "POST", { questionId: question.id, selectedOption: "A", confidence: "Seguro" });
  assert.equal(attempt.status, 201, await attempt.clone().text());
  assert.equal((await (await invoke("attempts")).json() as {total:number}).total, 1);

  const simulation = await invoke("simulations", "POST", { allocations: [{ disciplineId: meta.disciplines[0].id, quantity: 1 }], filters: { sourceMode: "all" } });
  assert.equal(simulation.status, 201, await simulation.clone().text());
  const { simulationId } = await simulation.json() as {simulationId:number};
  const detail = await (await invoke(`simulations/${simulationId}`)).json() as {simulation:{questions:Array<{simulationQuestionId:number}>}};
  const itemId = detail.simulation.questions[0].simulationQuestionId;
  assert.equal((await invoke(`simulations/${simulationId}`, "PATCH", { action: "answer", simulationQuestionId: itemId, selectedOption: "A", confidence: "Seguro" })).status, 200);
  assert.equal((await invoke(`simulations/${simulationId}`, "PATCH", { action: "finish" })).status, 200);
  assert.equal((await (await invoke("attempts")).json() as {total:number}).total, 2);
  const disposable = await invoke("simulations", "POST", { allocations: [{ disciplineId: meta.disciplines[0].id, quantity: 1 }], filters: { sourceMode: "all" }, title: "QA_Excluir_simulado" });
  assert.equal(disposable.status, 201, await disposable.clone().text());
  const disposableId = (await disposable.json() as {simulationId:number}).simulationId;
  const disposableDetail = await (await invoke(`simulations/${disposableId}`)).json() as {simulation:{questions:Array<{simulationQuestionId:number}>}};
  assert.equal((await invoke(`simulations/${disposableId}`, "PATCH", { action: "answer", simulationQuestionId: disposableDetail.simulation.questions[0].simulationQuestionId, selectedOption: "B", confidence: "Dúvida" })).status, 200);
  assert.equal((await invoke(`simulations/${disposableId}`, "PATCH", { action: "finish" })).status, 200);
  const simImpact = await (await invoke(`simulations/${disposableId}?impact=1`)).json() as {impact:{name:string;dependencies:Array<{label:string;count:number}>}};
  assert.equal(simImpact.impact.name,"QA_Excluir_simulado");
  assert.equal(simImpact.impact.dependencies.find((entry)=>entry.label==="Tentativas do simulado")?.count,1);

  // Idioma: sem x-locale (ou com "en") as mensagens saem em inglês; nomes do usuário e
  // valores canônicos não mudam.
  const notFoundDefault = await invoke("query", "POST", { sql: "x" }, true, null);
  assert.equal(notFoundDefault.status, 404);
  assert.deepEqual(await notFoundDefault.json(), { error: "Operation not found." });
  assert.deepEqual(await (await invoke("query", "POST", { sql: "x" })).json(), { error: "Operação não encontrada." });
  const invalidEn = await (await invoke("questions", "POST", { statement: "" }, true, "en")).json() as { error: string };
  assert.equal(invalidEn.error, "Enter 2 to 26 options (A to Z).");
  const simImpactEn = await (await invoke(`simulations/${disposableId}?impact=1`, "GET", undefined, true, "en")).json() as {impact:{name:string;dependencies:Array<{label:string;count:number;consequence:string}>}};
  assert.equal(simImpactEn.impact.name,"QA_Excluir_simulado");
  const attemptsEn = simImpactEn.impact.dependencies.find((entry)=>entry.label==="Mock exam attempts");
  assert.equal(attemptsEn?.count,1);
  assert.equal(attemptsEn?.consequence,"They will be removed from History and Analytics.");
  for (const entry of simImpactEn.impact.dependencies) assert.doesNotMatch(`${entry.label} ${entry.consequence}`, /[ãõçé]|Serão|Tentativas/, entry.label);
  const metaEn = await (await invoke("meta", "GET", undefined, true, "en")).json() as { disciplines: Array<{name:string}> };
  assert.ok(metaEn.disciplines.some((entry) => entry.name === "Língua Portuguesa"), "nomes cadastrados não são traduzidos");
  assert.equal((await invoke(`simulations/${disposableId}`, "DELETE")).status,400);
  assert.equal((await invoke(`simulations/${disposableId}?permanent=1`, "DELETE")).status,200);
  assert.equal((await invoke(`simulations/${disposableId}`)).status,404);
  assert.equal((await (await invoke("attempts")).json() as {total:number}).total,2);
  assert.equal((await (await invoke("questions?count=1")).json() as {total:number}).total,1);
  const localDb: D1Database = await local.getD1Database("DB");
  assert.deepEqual((await localDb.prepare("PRAGMA foreign_key_check").all()).results,[]);

  const png = new Uint8Array([137,80,78,71,13,10,26,10,0,0,0,0]);
  const form = new FormData();
  form.set("owner", "question"); form.set("id", String(question.id));
  form.set("file", new File([png], "qa.png", {type:"image/png"}));
  form.set("altText", "Figura temporária de QA");
  const upload = await invoke("media", "POST", form);
  assert.equal(upload.status, 201, await upload.clone().text());
  const {imageId} = await upload.json() as {imageId:number};
  const image = await invoke(`media/${imageId}`);
  assert.equal(image.status, 200);
  assert.deepEqual(new Uint8Array(await image.arrayBuffer()), png);
  assert.equal((await (await invoke("media/audit")).json() as {ok:boolean}).ok, true);
  assert.equal((await invoke(`media/${imageId}`, "DELETE")).status, 200);
  assert.equal((await invoke(`media/${imageId}`)).status, 404);
  assert.equal((await (await invoke("media/audit")).json() as {ok:boolean}).ok, true);

  const imported = await invoke("imports", "POST", {items:[{name:"QA.txt",type:"text/plain",text:"# QUESTÃO 1\nDISCIPLINA: Matemática\nENUNCIADO:\nQA importação\nA) Certo\nB) Errado\nGABARITO: A"}]});
  assert.equal(imported.status, 201, await imported.clone().text());
  const importedResult = await imported.json() as {imports:Array<{id:number;candidates:Array<{id:number}>}>};
  const candidate = importedResult.imports[0].candidates[0];
  assert.ok(candidate.id > 0);
  const reviewed = await invoke(`import-candidates/${candidate.id}`, "PATCH", candidate);
  assert.equal(reviewed.status, 200, `${await reviewed.clone().text()} ${JSON.stringify(candidate).slice(0,500)}`);
  const confirmed = await invoke(`imports/${importedResult.imports[0].id}`, "PATCH", {action:"confirm",candidateIds:[candidate.id]});
  assert.equal(confirmed.status, 200, await confirmed.clone().text());
  assert.equal((await (await invoke("questions?count=1")).json() as {total:number}).total, 2);
  await t.test("exclusão de importação compartilhada remove cada objeto R2 somente após a última referência",async()=>{
    const text="# TEXTO-BASE 1\nTexto compartilhado para limpeza.\n# QUESTÃO 701\nDISCIPLINA: Matemática\nTEXTO-BASE: 1\nEnunciado de limpeza 701\nA) Sim\nB) Não\nGABARITO: A\n# QUESTÃO 702\nDISCIPLINA: Matemática\nTEXTO-BASE: 1\nEnunciado de limpeza 702\nA) Sim\nB) Não\nGABARITO: B";
    const staged=await invoke("imports","POST",{items:[{name:"limpeza.txt",type:"text/plain",text}]});
    assert.equal(staged.status,201,await staged.clone().text());
    const record=(await staged.json() as {imports:Array<{id:number;candidates:Array<{id:number}>;baseTexts:Array<{id:number}>}>}).imports[0];
    const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a9WQAAAAASUVORK5CYII=','base64');
    for(const [owner,id] of [["candidate",record.candidates[0].id],["importBaseText",record.baseTexts[0].id]] as const){
      const form=new FormData();form.set("owner",owner);form.set("id",String(id));form.set("file",new File([png],"limpeza.png",{type:"image/png"}));
      const uploaded=await invoke("media","POST",form);assert.equal(uploaded.status,201,await uploaded.clone().text());
    }
    for(const c of record.candidates)assert.equal((await invoke(`import-candidates/${c.id}`,"PATCH",c)).status,200);
    const confirmed=await invoke(`imports/${record.id}`,"PATCH",{action:"confirm",candidateIds:record.candidates.map((c)=>c.id)});
    assert.equal(confirmed.status,200,await confirmed.clone().text());
    const saved=(await confirmed.json() as {results:Array<{questionId:number}>}).results;
    const baseId=(await localDb.prepare("SELECT base_text_id AS id FROM questions WHERE id=?").bind(saved[0].questionId).first<{id:number}>())?.id;
    const keys=(await localDb.prepare("SELECT object_key AS key FROM media_assets WHERE question_id=? OR base_text_id IN (SELECT base_text_id FROM questions WHERE id=?)").bind(saved[0].questionId,saved[0].questionId).all<{key:string}>()).results;
    assert.equal(keys.length,2);
    const bucket=await local.getR2Bucket("MEDIA");
    assert.equal((await invoke(`questions/${saved[0].questionId}`,"DELETE")).status,200);
    assert.equal((await localDb.prepare("SELECT COUNT(*) AS n FROM import_candidates WHERE import_id=?").bind(record.id).first<{n:number}>())?.n,1);
    assert.equal(await bucket.get(keys[0].key),null);
    assert.ok(await bucket.get(keys[1].key));
    assert.equal((await invoke(`questions/${saved[1].questionId}`,"DELETE")).status,200);
    assert.equal(await bucket.get(keys[1].key),null);
    assert.equal((await localDb.prepare("SELECT COUNT(*) AS n FROM imports WHERE id=?").bind(record.id).first<{n:number}>())?.n,0);
    assert.equal((await localDb.prepare("SELECT COUNT(*) AS n FROM import_candidates WHERE import_id=?").bind(record.id).first<{n:number}>())?.n,0);
    assert.equal((await localDb.prepare("SELECT COUNT(*) AS n FROM import_base_texts WHERE import_id=?").bind(record.id).first<{n:number}>())?.n,0);
    assert.equal((await localDb.prepare("SELECT COUNT(*) AS n FROM base_texts WHERE id=?").bind(baseId).first<{n:number}>())?.n,0);
    assert.deepEqual((await localDb.prepare("PRAGMA foreign_key_check").all()).results,[]);
    assert.equal((await (await invoke("media/audit")).json() as {ok:boolean}).ok,true);
  });
  await t.test("descarte de importação temporária remove staging e mídia física",async()=>{
    const text="# TEXTO-BASE 1\nTexto de descarte.\n# QUESTÃO 777\nDISCIPLINA: Matemática\nTEXTO-BASE: 1\nEnunciado pendente\nA) Sim\nB) Não\nGABARITO: A";
    const response=await invoke("imports","POST",{items:[{name:"descarte.txt",type:"text/plain",text}]});
    assert.equal(response.status,201,await response.clone().text());
    const record=(await response.json() as {imports:Array<{id:number;candidates:Array<{id:number}>;baseTexts:Array<{id:number}>}>}).imports[0];
    const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a9WQAAAAASUVORK5CYII=','base64');
    for(const [owner,id] of [["candidate",record.candidates[0].id],["importBaseText",record.baseTexts[0].id]] as const){
      const form=new FormData();form.set("owner",owner);form.set("id",String(id));form.set("file",new File([png],"descarte.png",{type:"image/png"}));
      assert.equal((await invoke("media","POST",form)).status,201);
    }
    const keys=(await localDb.prepare("SELECT object_key AS key FROM media_assets WHERE candidate_id=? OR import_base_text_id=?").bind(record.candidates[0].id,record.baseTexts[0].id).all<{key:string}>()).results;
    assert.equal(keys.length,2);
    const discarded=await invoke(`imports/${record.id}`,"PATCH",{action:"cancel"});
    assert.equal(discarded.status,200,await discarded.clone().text());
    assert.equal((await localDb.prepare("SELECT COUNT(*) AS n FROM imports WHERE id=?").bind(record.id).first<{n:number}>())?.n,0);
    assert.equal((await localDb.prepare("SELECT COUNT(*) AS n FROM import_candidate_options WHERE candidate_id=?").bind(record.candidates[0].id).first<{n:number}>())?.n,0);
    const bucket=await local.getR2Bucket("MEDIA");
    for(const {key} of keys)assert.equal(await bucket.get(key),null);
    assert.deepEqual((await localDb.prepare("PRAGMA foreign_key_check").all()).results,[]);
  });
  await t.test("lotes preservam histórico, vínculos e rascunhos com falhas por item",async()=>{
    const staged=await invoke("imports","POST",{items:[{name:"batch.txt",type:"text/plain",text:"# QUESTÃO 1\nDISCIPLINA: Matemática\nEnunciado lote A\nA) Sim\nB) Não\nGABARITO: A\n# QUESTÃO 2\nDISCIPLINA: Matemática\nEnunciado lote B\nA) Sim\nB) Não\nGABARITO: B"}]});
    assert.equal(staged.status,201,await staged.clone().text());
    const detail=(await staged.json() as {imports:Array<{id:number;candidates:Array<{id:number;year:number|null;comment:string|null}>}>}).imports[0];
    assert.equal(detail.candidates.length,2);
    const [a,b]=detail.candidates;
    const saved=await invoke(`imports/${detail.id}/reviews`,"PATCH",{candidates:[
      {id:a.id,draft:{...a,statement:"Enunciado lote A revisado",year:2037,comment:"Comentário local preservado"}},
      {id:b.id,draft:{...b,year:"ano inválido"}},
    ]});
    assert.equal(saved.status,200,await saved.clone().text());
    const saveResult=await saved.json() as {saved:number;results:Array<{id:number;ok:boolean;reason?:string}>};
    assert.equal(saveResult.saved,1);assert.equal(saveResult.results.find((item)=>item.id===b.id)?.ok,false);
    const partial=await invoke(`imports/${detail.id}`,"PATCH",{action:"confirm",candidateIds:[a.id,b.id]});
    assert.equal(partial.status,200,await partial.clone().text());
    const confirmedBatch=await partial.json() as {results:Array<{id:number;state?:string;reason?:string}>};
    assert.equal(confirmedBatch.results.find((item)=>item.id===a.id)?.state,"Importada");
    assert.match(confirmedBatch.results.find((item)=>item.id===b.id)?.reason||"",/revisão/i);
    const persisted=await localDb.prepare("SELECT id,year,comment FROM questions WHERE statement='Enunciado lote A revisado'").first<{id:number;year:number;comment:string}>();
    assert.equal(persisted?.year,2037);assert.equal(persisted?.comment,"Comentário local preservado");
    const deleted=await invoke("questions/bulk","PATCH",{ids:[question.id,persisted?.id],action:"delete"});
    assert.equal(deleted.status,200,await deleted.clone().text());
    const result=await deleted.json() as {affected:number;results:Array<{id:number;ok:boolean;reason?:string}>};
    assert.equal(result.affected,1);assert.equal(result.results.find((item)=>item.id===question.id)?.ok,false);
    assert.equal((await invoke(`questions/${question.id}`)).status,200);
    assert.equal((await invoke(`questions/${persisted?.id}`)).status,404);
    const used=await invoke("settings/entities","POST",{kind:"board",name:"Banca usada no lote"});
    const free=await invoke("settings/entities","POST",{kind:"board",name:"Banca livre no lote"});
    const usedId=(await used.json() as {entity:{id:number}}).entity.id;
    const freeId=(await free.json() as {entity:{id:number}}).entity.id;
    assert.equal((await invoke(`questions/${question.id}`,"PATCH",{statement:"QA descartável — Worker",disciplineId:meta.disciplines[0].id,boardId:usedId,options:[{label:"A",content:"Certo",position:0},{label:"B",content:"Errado",position:1}],answerKey:"A",transcriptionCorrectionConfirmed:true})).status,200);
    const entityBatch=await invoke("settings/entities/bulk","POST",{kind:"board",ids:[usedId,freeId]});
    assert.equal(entityBatch.status,200,await entityBatch.clone().text());
    // Banca é opcional na questão: o lote exclui também a usada, desvinculando a questão sem apagá-la.
    const entityResult=await entityBatch.json() as {affected:number;unlinkedQuestions:number;results:Array<{id:number;ok:boolean}>};
    assert.equal(entityResult.affected,2);assert.equal(entityResult.results.find((item)=>item.id===usedId)?.ok,true);assert.equal(entityResult.unlinkedQuestions,1);
    const unlinkedBoard=await localDb.prepare("SELECT board_id AS boardId,board FROM questions WHERE id=?").bind(question.id).first() as {boardId:number|null;board:string|null};
    assert.deepEqual(unlinkedBoard,{boardId:null,board:null});
    for(const kind of ["organization","contest","role","difficulty"]){
      const created=await invoke("settings/entities","POST",{kind,name:`Livre ${kind} para lote`});
      assert.equal(created.status,201,await created.clone().text());
      const id=(await created.json() as {entity:{id:number}}).entity.id;
      const removed=await invoke("settings/entities/bulk","POST",{kind,ids:[id]});
      assert.equal(removed.status,200,await removed.clone().text());
      assert.equal((await removed.json() as {affected:number}).affected,1);
    }
    const freeDiscipline=await invoke("settings/entities","POST",{kind:"discipline",name:"Livre para lote"});
    const disciplineId=(await freeDiscipline.json() as {entity:{id:number}}).entity.id;
    const freeTopic=await invoke("settings/entities","POST",{kind:"topic",name:"Tema livre",parentId:disciplineId});
    const topicId=(await freeTopic.json() as {entity:{id:number}}).entity.id;
    const freeSubtopic=await invoke("settings/entities","POST",{kind:"subtopic",name:"Parte livre",parentId:topicId});
    const subtopicId=(await freeSubtopic.json() as {entity:{id:number}}).entity.id;
    // Disciplina com assuntos continua preservada no lote; assunto leva junto seus subassuntos.
    const blocked=await invoke("settings/entities/bulk","POST",{kind:"discipline",ids:[disciplineId]});
    assert.equal((await blocked.json() as {affected:number}).affected,0);
    const topicRemoved=await invoke("settings/entities/bulk","POST",{kind:"topic",ids:[topicId]});
    assert.equal((await topicRemoved.json() as {affected:number}).affected,1);
    assert.equal((await localDb.prepare("SELECT COUNT(*) AS n FROM subtopics WHERE id=?").bind(subtopicId).first() as {n:number}).n,0);
    const disciplineRemoved=await invoke("settings/entities/bulk","POST",{kind:"discipline",ids:[disciplineId]});
    assert.equal((await disciplineRemoved.json() as {affected:number}).affected,1);
    assert.deepEqual((await localDb.prepare("PRAGMA foreign_key_check").all()).results,[]);
  });
  assert.equal((await invoke("imports")).status, 200);
  const extraForm=new FormData();extraForm.set("owner","question");extraForm.set("id",String(question.id));extraForm.set("file",new File([png],"remove-with-question.png",{type:"image/png"}));
  const linked=await invoke("media","POST",extraForm);
  assert.equal(linked.status,201,await linked.clone().text());
  assert.equal((await invoke(`questions/${question.id}`,"DELETE")).status,409);
  const impact=await (await invoke(`questions/${question.id}?impact=1`)).json() as {impact:{dependencies:Array<{label:string;count:number}>}};
  assert.equal(impact.impact.dependencies.find((entry)=>entry.label==="Imagens")?.count,1);
  const permanent=await invoke(`questions/${question.id}?permanent=1`,"DELETE");
  assert.equal(permanent.status,200,await permanent.clone().text());
  assert.equal((await (await invoke("questions?count=1")).json() as {total:number}).total,1);
  assert.equal((await (await invoke("attempts")).json() as {total:number}).total,0);
  assert.equal((await (await invoke("simulations")).json() as {simulations:Array<unknown>}).simulations.length,0);
  assert.equal((await (await invoke("media/audit")).json() as {ok:boolean}).ok,true);
  const second = await invoke("questions", "POST", {
    statement:"QA multidisciplinar descartável", disciplineId:meta.disciplines[0].id,
    options:[{label:"A",content:"Sim",position:0},{label:"B",content:"Não",position:1}],answerKey:"A",
  });
  assert.equal(second.status,201,await second.clone().text());
  const third=await invoke("questions","POST",{
    statement:"QA Matemática ativa",disciplineId:meta.disciplines[1].id,
    options:[{label:"A",content:"1",position:0},{label:"B",content:"2",position:1}],answerKey:"B",
  });
  assert.equal(third.status,201,await third.clone().text());
  const selected=await invoke(`questions?random=1&session=1&quantity=2&disciplineIds=${meta.disciplines[0].id},${meta.disciplines[1].id}`);
  assert.equal(selected.status,200,await selected.clone().text());
  assert.equal((await selected.json() as {ids:number[]}).ids.length,2);
  const mixed=await invoke("simulations","POST",{mode:"automatic",disciplineIds:[meta.disciplines[0].id,meta.disciplines[1].id],quantity:2,filters:{sourceMode:"all"}});
  assert.equal(mixed.status,201,await mixed.clone().text());
  const mixedId=(await mixed.json() as {simulationId:number}).simulationId;
  const mixedDetail=await (await invoke(`simulations/${mixedId}`)).json() as {simulation:{questions:Array<{disciplineId:number}>}};
  assert.deepEqual(new Set(mixedDetail.simulation.questions.map((row)=>row.disciplineId)),new Set([meta.disciplines[0].id,meta.disciplines[1].id]));
  assert.equal((await invoke(`simulations/${mixedId}?permanent=1`,"DELETE")).status,200);
  assert.equal((await (await invoke("questions?count=1")).json() as {total:number}).total,3);
  const mathId=(await localDb.prepare("SELECT id FROM disciplines WHERE name='Matemática'").first() as {id:number}).id;
  const portugueseId=(await localDb.prepare("SELECT id FROM disciplines WHERE name='Língua Portuguesa'").first() as {id:number}).id;
  await t.test("catálogo contextual valida pai, duplicata e separa nomes iguais por disciplina", async () => {
    const create = async (kind:string,name:string,parentId?:number) => invoke("settings/entities", "POST", {kind,name,parentId});
    assert.equal((await create("topic","Sem disciplina")).status,400);
    assert.equal((await create("subtopic","Sem assunto")).status,400);
    const topicResponse=await create("topic","QA V22 Porcentagem",mathId);
    assert.equal(topicResponse.status,201,await topicResponse.clone().text());
    const topic=(await topicResponse.json() as {entity:{id:number}}).entity;
    assert.equal((await create("topic"," qa v22 porcentagem ",mathId)).status,409);
    const other=await create("topic","QA V22 Porcentagem",portugueseId);
    assert.equal(other.status,201,await other.clone().text());
    const otherTopic=(await other.json() as {entity:{id:number}}).entity;
    const subResponse=await create("subtopic","QA V22 Desconto",topic.id);
    assert.equal(subResponse.status,201,await subResponse.clone().text());
    const subtopic=(await subResponse.json() as {entity:{id:number}}).entity;
    const otherSub=await create("subtopic","QA V22 Desconto",otherTopic.id);
    assert.equal(otherSub.status,201,await otherSub.clone().text());
    const boardResponse=await create("board","QA V22 Banca");
    const orgResponse=await create("organization","QA V22 Órgão");
    const contestResponse=await create("contest","QA V22 Concurso");
    for(const response of [boardResponse,orgResponse,contestResponse])assert.equal(response.status,201,await response.clone().text());
    const board=(await boardResponse.json() as {entity:{id:number}}).entity;
    const organization=(await orgResponse.json() as {entity:{id:number}}).entity;
    const contest=(await contestResponse.json() as {entity:{id:number}}).entity;
    const catalogue=await (await invoke("meta")).json() as {topics:Array<{id:number;disciplineId:number}>;subtopics:Array<{id:number;parentId:number}>;boards:Array<{id:number}>;organizations:Array<{id:number}>;contests:Array<{id:number}>};
    assert.equal(catalogue.topics.find((entry)=>entry.id===topic.id)?.disciplineId,mathId);
    assert.equal(catalogue.subtopics.find((entry)=>entry.id===subtopic.id)?.parentId,topic.id);
    assert.ok(catalogue.boards.some((entry)=>entry.id===board.id));
    assert.ok(catalogue.organizations.some((entry)=>entry.id===organization.id));
    assert.ok(catalogue.contests.some((entry)=>entry.id===contest.id));
    const payload={statement:"QA V22 questão contextual",disciplineId:mathId,topicId:topic.id,subtopicId:subtopic.id,boardId:board.id,organizationId:organization.id,contestId:contest.id,year:2026,options:[{label:"A",content:"Sim",position:0},{label:"B",content:"Não",position:1}],answerKey:"A"};
    assert.equal((await invoke("questions","POST",{...payload,disciplineId:portugueseId})).status,400);
    assert.equal((await invoke("questions","POST",{...payload,subtopicId:(await otherSub.json() as {entity:{id:number}}).entity.id})).status,400);
    assert.equal((await invoke("questions","POST",{...payload,topicId:null})).status,400);
    const created=await invoke("questions","POST",payload);
    assert.equal(created.status,201,await created.clone().text());
    const id=(await created.json() as {question:{id:number}}).question.id;
    assert.equal((await invoke(`questions/${id}`,"PATCH",{...payload,disciplineId:portugueseId})).status,400);
    const refreshed=await (await invoke("meta")).json() as {years:number[]};
    assert.deepEqual(refreshed.years,[2026]);
    const count=async (query:string)=> (await (await invoke(`questions?count=1&${query}`)).json() as {total:number}).total;
    assert.equal(await count(`disciplineIds=${portugueseId},${mathId}&boardIds=${board.id}&years=2025,2026`),1);
    assert.equal(await count(`boardIds=${board.id}&organizationIds=${organization.id}&contestIds=${contest.id}&years=2026`),1);
    assert.equal(await count(`boardIds=${board.id}&years=2025`),0);
    assert.equal((await invoke("questions?boardIds=999999&count=1")).status,400);
    const sim=await invoke("simulations","POST",{mode:"automatic",disciplineIds:[mathId],quantity:1,filters:{sourceMode:"all",boardIds:[board.id],organizationIds:[organization.id],contestIds:[contest.id],years:[2025,2026]}});
    assert.equal(sim.status,201,await sim.clone().text());
    const simId=(await sim.json() as {simulationId:number}).simulationId;
    assert.equal((await invoke(`simulations/${simId}?permanent=1`,"DELETE")).status,200);
    assert.equal((await invoke("simulations","POST",{mode:"automatic",disciplineIds:[mathId],quantity:1,filters:{sourceMode:"all",boardIds:[board.id],years:[2025]}})).status,409);
    assert.deepEqual((await localDb.prepare("PRAGMA foreign_key_check").all()).results,[]);
  });
  await t.test("importação vincula a hierarquia exata e exige confirmação da ausente", async () => {
    const other=await invoke("settings/entities","POST",{kind:"topic",name:"QA V22 Somente Português",parentId:portugueseId});
    assert.equal(other.status,201,await other.clone().text());
    const pre=await localDb.prepare("SELECT id,discipline_id,name,normalized_name FROM topics WHERE name='QA V22 Porcentagem'").all();
    assert.equal(pre.results.length,2,JSON.stringify(pre.results));
    assert.ok((pre.results as Array<{discipline_id:number;normalized_name:string}>).some((row)=>Number(row.discipline_id)===mathId&&row.normalized_name==="qa v22 porcentagem"),JSON.stringify(pre.results));
    const fixture=(topic:string,subtopic:string,number:number,discipline="Matemática")=>`# QUESTÃO ${number}\nDISCIPLINA: ${discipline}\nASSUNTO: ${topic}\nSUBASSUNTO: ${subtopic}\nENUNCIADO:\nQA V22 import ${number}\nA) Certo\nB) Errado\nGABARITO: A`;
    const uploaded=await invoke("imports","POST",{items:[{name:"QA-V22.txt",type:"text/plain",text:[fixture("QA V22 Porcentagem","QA V22 Desconto",1),fixture("QA V22 Tema novo","QA V22 Subtema novo",2),fixture("QA V22 Porcentagem","QA V22 Subtema novo",3),fixture("QA V22 Somente Português","QA V22 Subtema novo",4)].join("\n\n")}]});
    assert.equal(uploaded.status,201,await uploaded.clone().text());
    const record=(await uploaded.json() as {imports:Array<{id:number;candidates:Array<{id:number;topicId:number|null;subtopicId:number|null;missingEntities:Array<{kind:string;value:string}>}>}>}).imports[0];
    assert.equal(record.candidates.length,4);
    const [exact,missingTopic,missingSub,wrongParent]=record.candidates;
    assert.ok(exact.topicId&&exact.subtopicId);
    assert.deepEqual(exact.missingEntities,[]);
    assert.equal(missingTopic.topicId,null);
    assert.deepEqual(missingTopic.missingEntities.map((entry)=>entry.kind),["topic","subtopic"]);
    assert.ok(missingSub.topicId);
    assert.equal(missingSub.subtopicId,null);
    assert.equal(wrongParent.topicId,null);
    assert.ok(wrongParent.missingEntities.some((entry)=>entry.kind==="topic"));
    const topicLink=await invoke(`import-candidates/${missingTopic.id}/entities`,"POST",{kind:"topic",value:"QA V22 Tema novo",applyAll:true});
    assert.equal(topicLink.status,200,await topicLink.clone().text());
    const topicId=(await topicLink.json() as {entityId:number}).entityId;
    const subLink=await invoke(`import-candidates/${missingTopic.id}/entities`,"POST",{kind:"subtopic",value:"QA V22 Subtema novo",applyAll:true});
    assert.equal(subLink.status,200,await subLink.clone().text());
    const differentSub=await invoke(`import-candidates/${missingSub.id}/entities`,"POST",{kind:"subtopic",value:"QA V22 Subtema novo",applyAll:true});
    assert.equal(differentSub.status,200,await differentSub.clone().text());
    assert.notEqual((await differentSub.json() as {entityId:number}).entityId,(await subLink.json() as {entityId:number}).entityId);
    const refreshed=(await (await invoke(`imports/${record.id}`)).json() as {import:{candidates:Array<{id:number;topicId:number|null;subtopicId:number|null;missingEntities:Array<unknown>}>}}).import.candidates;
    assert.equal(refreshed.find((entry)=>entry.id===missingTopic.id)?.topicId,topicId);
    assert.ok(refreshed.filter((entry)=>entry.id!==wrongParent.id).every((entry)=>entry.topicId&&entry.subtopicId&&!entry.missingEntities.length));
    assert.equal(refreshed.find((entry)=>entry.id===wrongParent.id)?.topicId,null);
    assert.equal((await localDb.prepare("SELECT COUNT(*) AS total FROM topics WHERE discipline_id=? AND name='QA V22 Somente Português'").bind(mathId).first() as {total:number})?.total,0);
    const reviewed=await invoke(`import-candidates/${missingTopic.id}`,"PATCH",(await (await invoke(`imports/${record.id}`)).json() as {import:{candidates:Array<object>}}).import.candidates.find((entry:{id?:number})=>entry.id===missingTopic.id)!);
    assert.equal(reviewed.status,200,await reviewed.clone().text());
    const confirmed=await invoke(`imports/${record.id}`,"PATCH",{action:"confirm",candidateIds:[missingTopic.id]});
    assert.equal(confirmed.status,200,await confirmed.clone().text());
    assert.equal((await localDb.prepare("SELECT COUNT(*) AS total FROM topics WHERE normalized_name='qa v22 tema novo'").first() as {total:number})?.total,1);
    assert.deepEqual((await localDb.prepare("PRAGMA foreign_key_check").all()).results,[]);
  });
  await t.test("anos livres em criação, edição, importação, filtros, Resolver e Simulados", async () => {
    const options=[{label:"A",content:"Sim",position:0},{label:"B",content:"Não",position:1}];
    const payload={statement:"QA ano livre",disciplineId:mathId,year:"2029",options,answerKey:"A"};
    for(const invalid of ["29","20299","202a",2029.5,-2029])
      assert.equal((await invoke("questions","POST",{...payload,year:invalid})).status,400);
    const created=await invoke("questions","POST",payload);
    assert.equal(created.status,201,await created.clone().text());
    const id=(await created.json() as {question:{id:number;year:number}}).question.id;
    const years=async()=> (await (await invoke("meta")).json() as {years:number[]}).years;
    assert.deepEqual((await years()).slice(0,2),[2029,2026]);
    const edited={...payload,year:"2030"};
    assert.equal((await invoke(`questions/${id}`,"PATCH",{...edited,year:"2030x"})).status,400);
    const update=await invoke(`questions/${id}`,"PATCH",edited);
    assert.equal(update.status,200,await update.clone().text());
    assert.deepEqual((await years()).slice(0,2),[2030,2026]);
    const count=async(query:string)=> (await (await invoke(`questions?count=1&${query}`)).json() as {total:number}).total;
    assert.equal(await count("years=2030"),1);
    assert.equal(await count("years=2026,2030"),2);
    assert.equal(await count(`years=2026,2030&disciplineIds=${mathId}`),2);
    assert.equal(await count(`years=2030&disciplineIds=${portugueseId}`),0);
    assert.equal((await invoke(`questions?random=1&session=1&quantity=1&disciplineIds=${mathId}&years=2030`)).status,200);
    const board=await invoke("settings/entities","POST",{kind:"board",name:"QA Ano Banca"});
    assert.equal(board.status,201,await board.clone().text());
    const boardId=(await board.json() as {entity:{id:number}}).entity.id;
    assert.equal((await invoke(`questions/${id}`,"PATCH",{...edited,boardId})).status,200);
    assert.equal(await count(`years=2030&boardIds=${boardId}&disciplineIds=${mathId}`),1);
    assert.equal(await count(`years=2026&boardIds=${boardId}`),0);
    const sim=await invoke("simulations","POST",{mode:"automatic",disciplineIds:[mathId],quantity:1,filters:{sourceMode:"all",years:[2026,2030],boardIds:[boardId]}});
    assert.equal(sim.status,201,await sim.clone().text());
    const simId=(await sim.json() as {simulationId:number}).simulationId;
    const detail=(await (await invoke(`simulations/${simId}`)).json() as {simulation:{questions:Array<{year:number}>}}).simulation;
    assert.equal(detail.questions[0].year,2030);
    assert.equal((await invoke(`simulations/${simId}?permanent=1`,"DELETE")).status,200);

    const text=[2031,2026].map((year,index)=>`# QUESTÃO ${index+1}\nDISCIPLINA: Matemática\nANO: ${year}\nENUNCIADO:\nQA ano importado ${year}\nA) Sim\nB) Não\nGABARITO: A`).join("\n\n");
    assert.equal((await invoke("imports","POST",{items:[{name:"inválido.txt",text:text.replace("ANO: 2031","ANO: 20311") }]})).status,400);
    const upload=await invoke("imports","POST",{items:[{name:"anos.txt",text}]});
    assert.equal(upload.status,201,await upload.clone().text());
    const record=(await upload.json() as {imports:Array<{id:number;candidates:Array<{id:number;year:number}>}>}).imports[0];
    assert.deepEqual(record.candidates.map((candidate)=>candidate.year),[2031,2026]);
    for(const candidate of record.candidates){
      assert.equal((await invoke(`import-candidates/${candidate.id}`,"PATCH",{...candidate,year:25,statement:`QA ano importado ${candidate.year}`,disciplineId:mathId,options,answerKey:"A"})).status,400);
      const review=await invoke(`import-candidates/${candidate.id}`,"PATCH",{...candidate,statement:`QA ano importado ${candidate.year}`,disciplineId:mathId,options,answerKey:"A"});
      assert.equal(review.status,200,await review.clone().text());
    }
    const confirmed=await invoke(`imports/${record.id}`,"PATCH",{action:"confirm",candidateIds:record.candidates.map((candidate)=>candidate.id)});
    assert.equal(confirmed.status,200,await confirmed.clone().text());
    assert.deepEqual((await years()).slice(0,3),[2031,2030,2026]);
    assert.equal(await count("years=2031"),1);
    assert.equal(await count("years=2026,2031"),3);
    assert.equal((await localDb.prepare("SELECT COUNT(*) AS total FROM catalog_entities WHERE kind='year'").first() as {total:number}).total,0);
    assert.deepEqual((await localDb.prepare("PRAGMA foreign_key_check").all()).results,[]);
  });
  await t.test("exemplo oficial do formato percorre parser, staging, entidades, D1, R2 e consulta final", async()=>{
    const text=readFileSync(resolve(root,'docs/import-example.txt'),'utf8');
    const uploaded=await invoke('imports','POST',{items:[{name:'import-example.txt',type:'text/plain',text}]});
    assert.equal(uploaded.status,201,await uploaded.clone().text());
    type Candidate={id:number;detectedNumber:string;reviewState:string;missingEntities:Array<{kind:string;value:string}>;options:Array<{label:string;content:string}>;[key:string]:unknown};
    type Detail={id:number;candidates:Candidate[];baseTexts:Array<{id:number;content:string}>};
    let record=(await uploaded.json() as {imports:Detail[]}).imports[0];
    const refresh=async()=>{record=(await (await invoke(`imports/${record.id}`)).json() as {import:Detail}).import;};
    assert.equal(record.candidates.length,6);assert.equal(record.baseTexts.length,2);
    assert.deepEqual(record.candidates.map((c)=>c.options.length),[4,2,6,2,2,2]);
    // A real, decodable 1px PNG is uploaded into both staging owners.
    const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a9WQAAAAASUVORK5CYII=','base64');
    for(const [owner,id] of [['candidate',record.candidates[0].id],['importBaseText',record.baseTexts[0].id]] as const){
      const form=new FormData();form.set('owner',owner);form.set('id',String(id));form.set('file',new File([png],'exemplo.png',{type:'image/png'}));form.set('altText','Figura demonstrativa');
      const image=await invoke('media','POST',form);assert.equal(image.status,201,await image.clone().text());
      const imageId=(await image.json() as {imageId:number}).imageId;
      assert.deepEqual(Buffer.from(await (await invoke(`media/${imageId}`)).arrayBuffer()),png);
    }
    for(const original of record.candidates){
      await refresh();let c=record.candidates.find((row)=>row.id===original.id)!;
      while(c.missingEntities.length){
        const entry=c.missingEntities[0];
        const linked=await invoke(`import-candidates/${c.id}/entities`,'POST',{kind:entry.kind,value:entry.value,applyAll:true});
        assert.equal(linked.status,200,await linked.clone().text());
        await refresh();c=record.candidates.find((row)=>row.id===original.id)!;
      }
      const saved=await invoke(`import-candidates/${c.id}`,'PATCH',{...c,action:'review'});
      assert.equal(saved.status,200,await saved.clone().text());
    }
    await refresh();assert.ok(record.candidates.every((c)=>c.reviewState==='Revisada'));
    const confirmed=await runImportBatches(record.candidates,async(chunk)=>{
      const response=await invoke(`imports/${record.id}`,'PATCH',{action:'confirm',candidateIds:chunk.map((c)=>c.id)});
      return {status:response.status,payload:await response.json() as {results:Array<{id:number;state:string;questionId:number}>}};
    });
    assert.ok(confirmed.every((item)=>item.ok));
    const result={results:(await (await invoke(`imports/${record.id}`)).json() as {import:{candidates:Array<{id:number;confirmedQuestionId:number}>}}).import.candidates.map((c)=>({questionId:c.confirmedQuestionId}))};
    const saved=[];
    for(const row of result.results){
      const response=await invoke(`questions/${row.questionId}`);assert.equal(response.status,200);
      saved.push((await response.json() as {question:Record<string,unknown>}).question);
    }
    assert.equal(saved[0].year,2037);assert.equal(saved[0].board,'Banca demonstrativa');
    assert.equal(saved[0].organization,'Órgão demonstrativo');assert.equal(saved[0].contest,'Concurso demonstrativo');assert.equal(saved[0].role,'Cargo demonstrativo');
    assert.equal(saved[0].sourceType,'Gerada por IA');assert.equal(saved[0].commentOrigin,'ChatGPT');assert.equal(saved[0].commentReviewStatus,'Não revisado');
    assert.equal(saved[0].baseTextId,saved[1].baseTextId);assert.notEqual(saved[0].baseTextId,saved[2].baseTextId);
    assert.equal((saved[0].images as unknown[]).length,1);assert.equal((saved[1].baseTextImages as unknown[]).length,1);
    assert.match(String(saved[2].baseTextContent),/```python\nvalores/);assert.match(String(saved[2].baseTextContent),/α ≤ β/);
    assert.equal(saved[3].status,'Anulada');assert.equal(saved[3].answerKey,null);
    assert.match(String(saved[4].statement),/Art\. 1º/);assert.match((saved[4].options as Array<{content:string}>)[0].content,/\n\nEssas exigências/);
    assert.equal(saved[5].year,null);assert.equal(saved[5].status,'Sem gabarito');assert.equal(saved[5].answerKey,null);
    assert.equal((await (await invoke('media/audit')).json() as {ok:boolean}).ok,true);
    assert.deepEqual((await localDb.prepare('PRAGMA foreign_key_check').all()).results,[]);
  });
  await t.test("rota autenticada renomeia texto-base sem tocar conteúdo, vínculos ou R2",async()=>{
    const payload={disciplineId:meta.disciplines[0].id,options:[{label:"A",content:"Sim",position:0},{label:"B",content:"Não",position:1}],answerKey:"A"};
    const first=await invoke("questions","POST",{...payload,statement:"Base para renomear um",baseTextTitle:"Original",baseTextContent:"Conteúdo intocado"});
    assert.equal(first.status,201,await first.clone().text());
    const a=(await first.json() as {question:{id:number;baseTextId:number}}).question;
    const second=await invoke("questions","POST",{...payload,statement:"Base para renomear dois",baseTextId:a.baseTextId});
    assert.equal(second.status,201,await second.clone().text());
    const b=(await second.json() as {question:{id:number;baseTextId:number}}).question;
    const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a9WQAAAAASUVORK5CYII=','base64');
    const form=new FormData();form.set("owner","baseText");form.set("id",String(a.baseTextId));form.set("file",new File([png],"base.png",{type:"image/png"}));
    const upload=await invoke("media","POST",form);assert.equal(upload.status,201,await upload.clone().text());
    const imageId=(await upload.json() as {imageId:number}).imageId;
    const before=await localDb.prepare("SELECT id,title,content FROM base_texts WHERE id=?").bind(a.baseTextId).first<{id:number;title:string;content:string}>();
    assert.equal((await invoke("base-texts","PATCH",{id:a.baseTextId,title:"  "})).status,400);
    assert.equal((await invoke("base-texts","PATCH",{id:a.baseTextId,title:"Inválido"},false)).status,401);
    const renamed=await invoke("base-texts","PATCH",{id:a.baseTextId,title:"  Título São João  "});
    assert.equal(renamed.status,200,await renamed.clone().text());
    const after=await localDb.prepare("SELECT id,title,content FROM base_texts WHERE id=?").bind(a.baseTextId).first<{id:number;title:string;content:string}>();
    assert.equal(after?.id,before?.id);assert.equal(after?.content,before?.content);assert.equal(after?.title,"Título São João");
    const content="  Os investimentos chegam a R$ 118 milhões.\n\n  Segundo parágrafo — 中文\n";
    assert.equal((await invoke("base-texts","PATCH",{id:a.baseTextId,content})).status,200);
    assert.equal((await invoke("base-texts","PATCH",{id:a.baseTextId,title:"Título atualizado",content:content+"Fim"})).status,200);
    assert.equal((await invoke("base-texts","PATCH",{id:a.baseTextId,content:123})).status,400);
    assert.equal((await invoke("base-texts","PATCH",{id:a.baseTextId,content:"\n  "})).status,400);
    assert.equal((await invoke("base-texts","PATCH",{id:a.baseTextId,content:"x".repeat(200_001)})).status,413);
    assert.equal((await invoke("base-texts","PATCH",{id:a.baseTextId+900,content})).status,404);
    const updated=await localDb.prepare("SELECT id,title,content FROM base_texts WHERE id=?").bind(a.baseTextId).first<{id:number;title:string;content:string}>();
    assert.equal(updated?.id,a.baseTextId);assert.equal(updated?.title,"Título atualizado");assert.equal(updated?.content,content+"Fim");
    for(const id of [a.id,b.id]){
      const detail=await (await invoke(`questions/${id}`)).json() as {question:{baseTextId:number;baseTextTitle:string;baseTextContent:string}};
      assert.equal(detail.question.baseTextId,a.baseTextId);assert.equal(detail.question.baseTextTitle,"Título atualizado");assert.equal(detail.question.baseTextContent,content+"Fim");
    }
    const summary=await (await invoke("base-texts?summary=1&page=1")).json() as {baseTexts:Array<{id:number;questionCount:number}>};
    assert.equal(summary.baseTexts.find((item)=>item.id===a.baseTextId)?.questionCount,2);
    assert.deepEqual(Buffer.from(await (await invoke(`media/${imageId}`)).arrayBuffer()),png);
    assert.deepEqual((await localDb.prepare("PRAGMA foreign_key_check").all()).results,[]);
  });
  await t.test("Lote de status: anular e desanular recalculam tentativas e simulados finalizados, sem apagar nada",async()=>{
    const created=await invoke("settings/entities","POST",{kind:"discipline",name:"QA Lote Anulação"});const discipline=(await created.json() as {entity:{id:number}}).entity.id;
    const row=async(sql:string,...binds:unknown[])=>await localDb.prepare(sql).bind(...binds).first() as Record<string,unknown>;
    const all=async(sql:string,...binds:unknown[])=>((await localDb.prepare(sql).bind(...binds).all()).results??[]) as Array<Record<string,unknown>>;
    const options=[{label:"A",content:"Sim",position:0},{label:"B",content:"Não",position:1}];
    const ids:number[]=[];
    for(const statement of ["QA lote anulação 1","QA lote anulação 2"]){
      const r=await invoke("questions","POST",{statement,disciplineId:discipline,options,answerKey:"A"});assert.equal(r.status,201,await r.clone().text());ids.push((await r.json() as {question:{id:number}}).question.id);
    }
    for(const id of ids)assert.equal((await invoke("attempts","POST",{questionId:id,selectedOption:"A",confidence:"Seguro"})).status,201);
    const simulation=await invoke("simulations","POST",{allocations:[{disciplineId:discipline,quantity:2}],filters:{sourceMode:"all"},title:"QA simulado do lote"});
    const {simulationId}=await simulation.json() as {simulationId:number};
    const detail=await (await invoke(`simulations/${simulationId}`)).json() as {simulation:{questions:Array<{simulationQuestionId:number}>}};
    for(const item of detail.simulation.questions)assert.equal((await invoke(`simulations/${simulationId}`,"PATCH",{action:"answer",simulationQuestionId:item.simulationQuestionId,selectedOption:"A",confidence:"Seguro"})).status,200);
    assert.equal((await invoke(`simulations/${simulationId}`,"PATCH",{action:"finish"})).status,200);
    assert.deepEqual(await row("SELECT correct_count AS c,gross_percent AS g FROM simulations WHERE id=?",simulationId),{c:2,g:100});
    const attempts=()=>all("SELECT result AS r,is_correct AS ok FROM attempts WHERE question_id IN (?,?) ORDER BY id",ids[0],ids[1]);
    const before=await attempts();assert.equal(before.length,4);

    // Status que não mexe no gabarito efetivo não recalcula nada.
    const outdated=await invoke("questions/bulk","PATCH",{ids:[ids[0]],action:"status",value:"Desatualizada"});
    assert.deepEqual(await outdated.json(),{ok:true,affected:1,regradedQuestions:0,recalculatedAttempts:0,recalculatedSimulations:0});
    // Anular só a primeira: as tentativas dela saem das estatísticas; a segunda fica intacta.
    const annulled=await invoke("questions/bulk","PATCH",{ids:[ids[0]],action:"status",value:"Anulada"});
    assert.deepEqual(await annulled.json(),{ok:true,affected:1,regradedQuestions:1,recalculatedAttempts:2,recalculatedSimulations:1});
    assert.deepEqual(await all("SELECT question_id AS q,result AS r,is_correct AS ok FROM attempts WHERE question_id IN (?,?) ORDER BY question_id,id",ids[0],ids[1]),[
      {q:ids[0],r:"SEM GABARITO",ok:null},{q:ids[0],r:"SEM GABARITO",ok:null},{q:ids[1],r:"ACERTO",ok:1},{q:ids[1],r:"ACERTO",ok:1}]);
    assert.deepEqual(await row("SELECT correct_count AS c,gross_percent AS g FROM simulations WHERE id=?",simulationId),{c:1,g:100});
    assert.deepEqual(await row("SELECT status,answer_key AS k FROM questions WHERE id=?",ids[0]),{status:"Anulada",k:"A"},"o gabarito gravado é mantido");
    // Anular as duas (a primeira já está anulada: só a segunda é recalculada).
    const both=await invoke("questions/bulk","PATCH",{ids,action:"status",value:"Anulada"});
    assert.deepEqual(await both.json(),{ok:true,affected:2,regradedQuestions:1,recalculatedAttempts:2,recalculatedSimulations:1});
    assert.deepEqual(await row("SELECT correct_count AS c,error_count AS e,gross_percent AS g FROM simulations WHERE id=?",simulationId),{c:0,e:0,g:0});
    // Desanular restaura a correção original.
    const restored=await invoke("questions/bulk","PATCH",{ids,action:"status",value:"Ativa"});
    assert.deepEqual(await restored.json(),{ok:true,affected:2,regradedQuestions:2,recalculatedAttempts:4,recalculatedSimulations:1});
    assert.deepEqual(await attempts(),before);
    assert.deepEqual(await row("SELECT correct_count AS c,gross_percent AS g FROM simulations WHERE id=?",simulationId),{c:2,g:100});
    assert.deepEqual((await localDb.prepare("PRAGMA foreign_key_check").all()).results,[]);
  });
  await t.test("Filtros de cargo e dificuldade: isolados e combinados na listagem, contagem, sessão, lote, questão única e simulado",async()=>{
    const entity=async(kind:string,name:string)=>{const r=await invoke("settings/entities","POST",{kind,name});assert.equal(r.status,201,await r.clone().text());return (await r.json() as {entity:{id:number}}).entity.id;};
    const discipline=await entity("discipline","QA Cargos e Dificuldades");
    const analista=await entity("role","QA Analista Judiciário"),tecnico=await entity("role","QA Técnico Judiciário");
    const facil=await entity("difficulty","QA Fácil"),dificil=await entity("difficulty","QA Difícil");
    const options=[{label:"A",content:"Sim",position:0},{label:"B",content:"Não",position:1}];
    const make=async(statement:string,extra:Record<string,unknown>)=>{const r=await invoke("questions","POST",{statement,disciplineId:discipline,options,answerKey:"A",...extra});assert.equal(r.status,201,await r.clone().text());return (await r.json() as {question:{id:number}}).question.id;};
    const a=await make("QA cargo analista fácil",{roleId:analista,difficultyId:facil});
    const b=await make("QA cargo analista difícil",{roleId:analista,difficultyId:dificil});
    const c=await make("QA cargo técnico difícil",{roleId:tecnico,difficultyId:dificil});
    const d=await make("QA sem cargo nem dificuldade",{});
    const scope=`disciplineIds=${discipline}`;
    const json=async(path:string)=>{const r=await invoke(path);return {status:r.status,body:await r.json() as Record<string,unknown>};};
    const list=async(filters:string)=>{const r=await json(`questions?pageSize=100&${scope}&${filters}`);assert.equal(r.status,200,JSON.stringify(r.body));return (r.body.questions as Array<{id:number}>).map((x)=>x.id).sort((x,y)=>x-y);};
    assert.deepEqual(await list(""),[a,b,c,d]);
    assert.deepEqual(await list(`roleIds=${analista}`),[a,b]);
    assert.deepEqual(await list(`difficultyIds=${dificil}`),[b,c]);
    assert.deepEqual(await list(`roleIds=${analista}&difficultyIds=${dificil}`),[b],"combinados: os dois precisam valer");
    assert.deepEqual(await list(`roleIds=${analista},${tecnico}`),[a,b,c],"vários cargos: qualquer um deles");
    assert.deepEqual(await list(`roleIds=${analista}&difficultyIds=${facil},${dificil}`),[a,b]);
    assert.deepEqual((await json(`questions?random=1&count=1&${scope}&roleIds=${analista}`)).body,{total:2});
    assert.deepEqual((await json(`questions?random=1&count=1&${scope}&roleIds=${analista}&difficultyIds=${dificil}`)).body,{total:1});
    const session=await json(`questions?random=1&session=1&quantity=1&${scope}&roleIds=${analista}&difficultyIds=${dificil}`);assert.equal(session.status,200);assert.deepEqual(session.body.ids,[b]);
    assert.equal((await json(`questions?random=1&session=1&quantity=2&${scope}&roleIds=${analista}&difficultyIds=${dificil}`)).status,409);
    const batch=await json(`questions?random=1&batch=1&pageSize=10&${scope}&roleIds=${tecnico}`);assert.deepEqual((batch.body.questions as Array<{id:number}>).map((x)=>x.id),[c]);
    assert.equal((await json(`questions?random=1&ids=${a}&${scope}&difficultyIds=${dificil}`)).body.question,null,"questão única fora do filtro não é servida");
    assert.equal(((await json(`questions?random=1&ids=${b}&${scope}&difficultyIds=${dificil}`)).body.question as {id:number}).id,b);
    assert.equal((await json(`questions?${scope}&roleIds=${facil}`)).status,400,"ID de dificuldade não vale como cargo");
    assert.equal((await json(`questions?${scope}&difficultyIds=abc`)).status,400);
    const many=Array.from({length:100},(_,i)=>i+1).join(",");
    assert.equal((await json(`questions?${scope}&roleIds=${many}&difficultyIds=${many}`)).status,400,"100 IDs por filtro são validados sem estourar o limite do D1");
    const created=async(filters:Record<string,unknown>,quantity=1)=>{const r=await invoke("simulations","POST",{allocations:[{disciplineId:discipline,quantity}],filters:{sourceMode:"all",...filters},title:"QA simulado por cargo"});return {status:r.status,body:await r.json() as {simulationId?:number}};};
    const simulation=await created({roleIds:[analista],difficultyIds:[dificil]});assert.equal(simulation.status,201,JSON.stringify(simulation.body));
    const detail=await (await invoke(`simulations/${simulation.body.simulationId}`)).json() as {simulation:{questions:Array<{id:number}>}};
    assert.deepEqual(detail.simulation.questions.map((x)=>x.id),[b]);
    assert.equal((await created({roleIds:[analista],difficultyIds:[dificil]},2)).status,409);
    assert.equal((await created({difficultyIds:[analista]})).status,400);
    assert.equal((await invoke("settings/entities","PATCH",{kind:"role",id:tecnico,action:"toggle",active:false})).status,200);
    assert.equal((await json(`questions?${scope}&roleIds=${tecnico}`)).status,400,"cargo desativado não filtra");
    assert.equal((await created({roleIds:[tecnico]})).status,400);
  });

  await t.test("Histórico de tentativas: não respondidas e já respondidas na listagem, contagem, sessão, lote e simulado",async()=>{
    const r=await invoke("settings/entities","POST",{kind:"discipline",name:"QA Histórico de Tentativas"});assert.equal(r.status,201);
    const discipline=(await r.json() as {entity:{id:number}}).entity.id;
    const options=[{label:"A",content:"Sim",position:0},{label:"B",content:"Não",position:1}];
    const make=async(statement:string)=>{const m=await invoke("questions","POST",{statement,disciplineId:discipline,options,answerKey:"A"});assert.equal(m.status,201,await m.clone().text());return (await m.json() as {question:{id:number}}).question.id;};
    const a=await make("QA histórico respondida"),b=await make("QA histórico sem tentativa 1"),c=await make("QA histórico sem tentativa 2");
    assert.equal((await invoke("attempts","POST",{questionId:a,selectedOption:"B",confidence:"Chute"})).status,201);
    const scope=`disciplineIds=${discipline}`;
    const json=async(path:string)=>{const q=await invoke(path);return {status:q.status,body:await q.json() as Record<string,unknown>};};
    const list=async(filters:string)=>{const q=await json(`questions?pageSize=100&${scope}&${filters}`);assert.equal(q.status,200,JSON.stringify(q.body));return (q.body.questions as Array<{id:number}>).map((x)=>x.id).sort((x,y)=>x-y);};
    assert.deepEqual(await list(""),[a,b,c]);
    assert.deepEqual(await list("history=all"),[a,b,c]);
    assert.deepEqual(await list("history=unanswered"),[b,c]);
    assert.deepEqual(await list("history=answered"),[a]);
    assert.equal((await json(`questions?${scope}&history=never`)).status,400);
    const en=await invoke(`questions?${scope}&history=never`,"GET",undefined,true,null);assert.equal((await en.json() as {error:string}).error,"Invalid attempt history filter.");
    assert.deepEqual((await json(`questions?random=1&count=1&${scope}&history=unanswered`)).body,{total:2});
    const session=await json(`questions?random=1&session=1&quantity=1&${scope}&history=answered`);assert.deepEqual(session.body.ids,[a]);
    assert.equal((await json(`questions?random=1&session=1&quantity=2&${scope}&history=answered`)).status,409);
    const batch=await json(`questions?random=1&batch=1&pageSize=10&${scope}&history=answered`);assert.deepEqual((batch.body.questions as Array<{id:number}>).map((x)=>x.id),[a]);
    const created=async(filters:Record<string,unknown>)=>{const q=await invoke("simulations","POST",{allocations:[{disciplineId:discipline,quantity:1}],filters:{sourceMode:"all",...filters},title:"QA histórico"});return {status:q.status,body:await q.json() as {simulationId?:number;error?:string}};};
    const answeredOnly=await created({answeredOnly:true});assert.equal(answeredOnly.status,201,JSON.stringify(answeredOnly.body));
    const picked=await (await invoke(`simulations/${answeredOnly.body.simulationId}`)).json() as {simulation:{questions:Array<{id:number}>}};
    assert.deepEqual(picked.simulation.questions.map((x)=>x.id),[a]);
    const neverAnswered=await created({neverAnswered:true});assert.equal(neverAnswered.status,201);
    const fresh=await (await invoke(`simulations/${neverAnswered.body.simulationId}`)).json() as {simulation:{questions:Array<{id:number}>}};
    assert.ok([b,c].includes(fresh.simulation.questions[0].id));
    const both=await created({neverAnswered:true,answeredOnly:true});assert.equal(both.status,400);assert.equal(both.body.error,"Escolha apenas um filtro de histórico.");
  });

  await t.test("Sessão de 100 questões: fila (ids) e vistas (exclude) passam do limite de 100 parâmetros do D1 sem erro",async()=>{
    const entity=async(body:Record<string,unknown>)=>{const r=await invoke("settings/entities","POST",body);assert.equal(r.status,201,await r.clone().text());return (await r.json() as {entity:{id:number}}).entity.id;};
    const discipline=await entity({kind:"discipline",name:"QA Sessão de 100"});
    const big=await entity({kind:"topic",name:"QA Bloco grande",parentId:discipline}),small=await entity({kind:"topic",name:"QA Bloco pequeno",parentId:discipline});
    const options=[{label:"A",content:"Sim",position:0},{label:"B",content:"Não",position:1}];
    const ids:number[]=[];
    for(let i=0;i<100;i++){const r=await invoke("questions","POST",{statement:`QA sessão grande ${i}`,disciplineId:discipline,topicId:i<99?big:small,options,answerKey:"A"});assert.equal(r.status,201,await r.clone().text());ids.push((await r.json() as {question:{id:number}}).question.id);}
    const json=async(path:string)=>{const q=await invoke(path);return {status:q.status,body:await q.json() as Record<string,unknown>};};
    const scope=`disciplineIds=${discipline}&topicIds=${big},${small}`;
    const session=await json(`questions?random=1&session=1&quantity=100&${scope}`);assert.equal(session.status,200,JSON.stringify(session.body));
    const queue=session.body.ids as number[];assert.equal(queue.length,100);assert.deepEqual([...queue].sort((a,b)=>a-b),ids);
    const last=await json(`questions?random=1&${scope}&ids=${queue.join(",")}&exclude=${queue.slice(0,99).join(",")}`);
    assert.equal(last.status,200,JSON.stringify(last.body));assert.equal((last.body.question as {id:number}).id,queue[99],"the 100th question of the queue is served");
    const done=await json(`questions?random=1&${scope}&ids=${queue.join(",")}&exclude=${queue.slice(1).join(",")}`);assert.equal((done.body.question as {id:number}).id,queue[0]);
    const count=await json(`questions?count=1&${scope}&ids=${queue.join(",")}&exclude=${queue.slice(0,50).join(",")}`);assert.deepEqual(count.body,{total:50});
    const sim=await invoke("simulations","POST",{allocations:[{disciplineId:discipline,topicId:big,quantity:99},{disciplineId:discipline,topicId:small,quantity:1}],filters:{sourceMode:"all"},title:"QA simulado de 100"});
    assert.equal(sim.status,201,await sim.clone().text());
    const detail=await (await invoke(`simulations/${(await sim.json() as {simulationId:number}).simulationId}`)).json() as {simulation:{questions:Array<{id:number}>}};
    assert.deepEqual(detail.simulation.questions.map((x)=>x.id).sort((a,b)=>a-b),ids);
  });

  await t.test("Staging de 40 questões: um batch por documento, textos-base e alternativas ligados, limite validado antes de gravar e rollback integral",async()=>{
    const question=(n:number,extra="")=>`# QUESTÃO ${n}\nDISCIPLINA: Matemática\nBANCA: QA Banca Staging\nANO: 2031\n${extra}ENUNCIADO:\nQA staging enunciado único número ${n} sobre conjuntos ${"xyz".repeat(n%7)}\nALTERNATIVAS:\nA) Opção ${n}-a\nB) Opção ${n}-b\nC) Opção ${n}-c\nD) Opção ${n}-d\nE) Opção ${n}-e\nGABARITO: C\n`;
    const passages="# TEXTO-BASE 1\nTÍTULO: QA Passagem 1\nTexto da primeira passagem.\n\n# TEXTO-BASE 2\nTÍTULO: QA Passagem 2\nTexto da segunda passagem.\n\n";
    const doc=(from:number,to:number,head="")=>head+Array.from({length:to-from+1},(_,i)=>question(from+i,from+i===1?"TEXTO-BASE: TEXTO-BASE 1\n":from+i===2?"TEXTO-BASE: TEXTO-BASE 2\n":"")).join("\n");
    const imports=async()=>Number((await localDb.prepare("SELECT COUNT(*) AS n FROM imports").first<{n:number}>())!.n);
    const before=await imports();
    const over=await invoke("imports","POST",{items:[{name:"qa-41.txt",type:"text/plain",text:doc(1,41,passages)}]});
    assert.equal(over.status,400);assert.match((await over.json() as {error:string}).error,/Este lote tem 41 questões; envie no máximo 40 por vez/);
    const split=await invoke("imports","POST",{items:[{name:"a.txt",type:"text/plain",text:doc(1,21,passages)},{name:"b.txt",type:"text/plain",text:doc(22,41)}]},true,null);
    assert.equal(split.status,400);assert.match((await split.json() as {error:string}).error,/^This batch has 41 questions; send at most 40 at a time\./);
    assert.equal(await imports(),before,"nothing is written when the cap is exceeded");
    const staged=await invoke("imports","POST",{items:[{name:"qa-40.txt",type:"text/plain",text:doc(1,40,passages)}]});
    assert.equal(staged.status,201,await staged.clone().text());
    const [detail]=(await staged.json() as {imports:Array<{id:number;status:string;detectedQuestionCount:number;progressProcessed:number;progressTotal:number;baseTexts:Array<{id:number;title:string}>;candidates:Array<{detectedNumber:string;baseTextCandidateId:number|null;answerKey:string;options:Array<{label:string;content:string;position:number}>}>}>}).imports;
    assert.equal(detail.candidates.length,40);assert.equal(detail.detectedQuestionCount,40);
    assert.deepEqual([detail.progressProcessed,detail.progressTotal],[40,40]);
    assert.deepEqual(detail.baseTexts.map((b)=>b.title),["QA Passagem 1","QA Passagem 2"]);
    for(const [index,candidate] of detail.candidates.entries()){
      const n=index+1;assert.equal(candidate.detectedNumber,String(n));assert.equal(candidate.answerKey,"C");
      assert.deepEqual(candidate.options.map((o)=>[o.label,o.content,o.position]),["a","b","c","d","e"].map((l,i)=>[l.toUpperCase(),`Opção ${n}-${l}`,i]),`options of question ${n}`);
      assert.equal(candidate.baseTextCandidateId,n===1?detail.baseTexts[0].id:n===2?detail.baseTexts[1].id:null,`passage of question ${n}`);
    }
    const two=await invoke("imports","POST",{items:[{name:"c.txt",type:"text/plain",text:doc(1,20,passages)},{name:"d.txt",type:"text/plain",text:doc(21,40)}]});
    assert.equal(two.status,201);const pair=(await two.json() as {imports:Array<{candidates:unknown[];baseTexts:unknown[]}>}).imports;
    assert.deepEqual(pair.map((i)=>[i.candidates.length,i.baseTexts.length]),[[20,2],[20,0]],"each document keeps its own staging");
    await localDb.prepare("CREATE TRIGGER qa_staging_abort BEFORE INSERT ON import_candidate_options WHEN NEW.content='Opção 30-e' BEGIN SELECT RAISE(ABORT,'qa'); END").run();
    try{
      const failed=await invoke("imports","POST",{items:[{name:"qa-falha.txt",type:"text/plain",text:doc(1,40,passages)}]});
      assert.equal(failed.status,201);const [broken]=(await failed.json() as {imports:Array<{id:number;status:string;candidates:unknown[];baseTexts:unknown[];extractedText:string|null}>}).imports;
      assert.equal(broken.status,"Falhou");assert.deepEqual([broken.candidates.length,broken.baseTexts.length],[0,0],"the batch rolled back as a whole");
      assert.ok(broken.extractedText?.includes("QUESTÃO 40"),"the extracted text is preserved");
      const orphans=await localDb.prepare("SELECT (SELECT COUNT(*) FROM import_candidates WHERE import_id=?1)+(SELECT COUNT(*) FROM import_base_texts WHERE import_id=?1) AS n").bind(broken.id).first<{n:number}>();
      assert.equal(orphans!.n,0);
      assert.equal(Number((await localDb.prepare("SELECT COUNT(*) AS n FROM import_candidate_options o LEFT JOIN import_candidates c ON c.id=o.candidate_id WHERE c.id IS NULL").first<{n:number}>())!.n),0,"no orphan options");
    }finally{await localDb.prepare("DROP TRIGGER qa_staging_abort").run();}
  });

  await t.test("Busca de questões: ignora acentos e maiúsculas, procura no texto-base e por #ID, e vale para contagem, sessão e lote",async()=>{
    const created=await invoke("settings/entities","POST",{kind:"discipline",name:"QA Busca de Questões"});const discipline=(await created.json() as {entity:{id:number}}).entity.id;
    const options=[{label:"A",content:"Sim",position:0},{label:"B",content:"Não",position:1}];
    const make=async(body:Record<string,unknown>)=>{const r=await invoke("questions","POST",{disciplineId:discipline,options,answerKey:"A",...body});assert.equal(r.status,201,await r.clone().text());return (await r.json() as {question:{id:number}}).question.id;};
    const a=await make({statement:"Sobre a CONCORDÂNCIA nominal, assinale a correta."});
    const b=await make({statement:"Questão sobre o texto.",baseTextTitle:"Crônica do Coração",baseTextContent:"Um texto-base com acentuação: ação, órgão e pôr do sol."});
    const c=await make({statement:"Percentual de 50% com sublinhado_literal."});
    const scope=`disciplineIds=${discipline}`;
    const found=async(q:string)=>{const r=await invoke(`questions?q=${encodeURIComponent(q)}&pageSize=100&${scope}`);assert.equal(r.status,200,await r.clone().text());return (await r.json() as {questions:Array<{id:number}>}).questions.map((x)=>x.id).sort((x,y)=>x-y);};
    assert.deepEqual(await found("concordancia NOMINAL"),[a]);
    assert.deepEqual(await found("nominal   concordância"),[a],"termos em qualquer ordem");
    assert.deepEqual(await found("CORACAO"),[b],"título do texto-base");
    assert.deepEqual(await found("orgao por do sol"),[b],"conteúdo do texto-base, sem acentos");
    assert.deepEqual(await found(`#${b}`),[b]);
    assert.deepEqual(await found(`#${b} concordancia`),[]);
    assert.ok((await found(String(a))).includes(a),"número sem # também procura o ID");
    assert.deepEqual(await found("%"),[c],"% é literal, não curinga");
    assert.deepEqual(await found("sublinhado_literal"),[c]);
    assert.deepEqual(await found("inexistente"),[]);
    const json=async(path:string)=>{const r=await invoke(path);return {status:r.status,body:await r.json() as Record<string,unknown>};};
    assert.deepEqual((await json(`questions?random=1&count=1&q=coracao&${scope}`)).body,{total:1});
    assert.deepEqual((await json(`questions?random=1&count=1&q=${encodeURIComponent("assinale")}&${scope}`)).body,{total:1});
    const session=await json(`questions?random=1&session=1&quantity=1&q=coracao&${scope}`);assert.equal(session.status,200);assert.deepEqual(session.body.ids,[b]);
    assert.equal((await json(`questions?random=1&session=1&quantity=2&q=coracao&${scope}`)).status,409);
    const batch=await json(`questions?random=1&batch=1&pageSize=10&q=concordancia&${scope}`);assert.deepEqual((batch.body.questions as Array<{id:number}>).map((x)=>x.id),[a]);
    const single=await json(`questions?random=1&ids=${b}&q=${encodeURIComponent("pôr do sol")}&${scope}`);assert.equal((single.body.question as {id:number}).id,b);
  });

  await t.test("Questão definitiva: edição completa, texto-base, hierarquia, recálculo de gabarito e exclusão completa (D1 + R2)",async()=>{
    const create=async(kind:string,name:string,parentId?:number)=>{const r=await invoke("settings/entities","POST",{kind,name,parentId});assert.equal(r.status,201,await r.clone().text());return (await r.json() as {entity:{id:number}}).entity.id;};
    const row=async(sql:string,...binds:unknown[])=>await localDb.prepare(sql).bind(...binds).first() as Record<string,unknown>;
    const all=async(sql:string,...binds:unknown[])=>((await localDb.prepare(sql).bind(...binds).all()).results??[]) as Array<Record<string,unknown>>;
    const count=async(sql:string,...binds:unknown[])=>Number((await row(sql,...binds)).n);
    const discipline=await create("discipline","QA Questão Editável"),otherDiscipline=await create("discipline","QA Questão Outra");
    const topic=await create("topic","QA Q Tópico",discipline),topic2=await create("topic","QA Q Tópico 2",discipline),foreignTopic=await create("topic","QA Q Tópico alheio",otherDiscipline);
    const sub=await create("subtopic","QA Q Sub",topic),sub2=await create("subtopic","QA Q Sub 2",topic2);
    const board=await create("board","QA Q Banca"),board2=await create("board","QA Q Banca 2"),organization=await create("organization","QA Q Órgão"),difficulty=await create("difficulty","QA Q Difícil");
    const options=[{label:"A",content:"Alternativa A",position:0},{label:"B",content:"Alternativa B",position:1},{label:"C",content:"Alternativa C",position:2}];
    const created=await invoke("questions","POST",{statement:"QA enunciado original",disciplineId:discipline,topicId:topic,subtopicId:sub,subtopic:"QA Q Sub",boardId:board,organizationId:organization,difficultyId:difficulty,baseTextTitle:"QA Base própria",baseTextContent:"Conteúdo da base própria",options,answerKey:"A",year:"2024"});
    assert.equal(created.status,201,await created.clone().text());
    const question=(await created.json() as {question:{id:number;baseTextId:number}}).question;const id=question.id,ownBase=question.baseTextId;
    const other=await invoke("questions","POST",{statement:"QA outra questão com base",disciplineId:otherDiscipline,baseTextTitle:"QA Base compartilhada",baseTextContent:"Conteúdo compartilhado",options,answerKey:"B"});
    const sharedBase=(await other.json() as {question:{baseTextId:number}}).question.baseTextId;
    // Histórico: duas tentativas de estudo, um simulado finalizado e uma marcação manual de revisão.
    assert.equal((await invoke("attempts","POST",{questionId:id,selectedOption:"A",confidence:"Seguro"})).status,201);
    assert.equal((await invoke("attempts","POST",{questionId:id,selectedOption:"B",confidence:"Dúvida"})).status,201);
    const simulation=await invoke("simulations","POST",{allocations:[{disciplineId:discipline,quantity:1}],filters:{sourceMode:"all"},title:"QA simulado da questão"});
    assert.equal(simulation.status,201,await simulation.clone().text());
    const {simulationId}=await simulation.json() as {simulationId:number};
    const simDetail=await (await invoke(`simulations/${simulationId}`)).json() as {simulation:{questions:Array<{simulationQuestionId:number;id:number}>}};
    assert.deepEqual(simDetail.simulation.questions.map((q)=>q.id),[id]);
    assert.equal((await invoke(`simulations/${simulationId}`,"PATCH",{action:"answer",simulationQuestionId:simDetail.simulation.questions[0].simulationQuestionId,selectedOption:"B",confidence:"Seguro"})).status,200);
    assert.equal((await invoke(`simulations/${simulationId}`,"PATCH",{action:"finish"})).status,200);
    assert.deepEqual(await row("SELECT correct_count AS c,error_count AS e,gross_percent AS g FROM simulations WHERE id=?",simulationId),{c:0,e:1,g:0});
    assert.equal((await invoke("review","POST",{questionId:id,marked:true})).status,201);
    assert.equal(await count("SELECT COUNT(*) AS n FROM attempts WHERE question_id=?",id),3);

    const base={statement:"QA enunciado original",disciplineId:discipline,topicId:topic,subtopicId:sub,subtopic:"QA Q Sub",boardId:board,organizationId:organization,difficultyId:difficulty,baseTextId:ownBase,baseTextTitle:"QA Base própria",baseTextContent:"Conteúdo da base própria",options,answerKey:"A",year:"2024",status:"Ativa",sourceType:"Manual"};
    const patch=(body:Record<string,unknown>)=>invoke(`questions/${id}`,"PATCH",{...base,...body});

    // Hierarquia inválida é recusada sem alterar nada.
    assert.equal((await patch({topicId:foreignTopic,subtopicId:null,subtopic:""})).status,400);
    assert.equal((await patch({topicId:topic,subtopicId:sub2,subtopic:"QA Q Sub 2"})).status,400);
    assert.equal((await patch({subtopicId:sub,topicId:null})).status,400);
    assert.equal((await patch({disciplineId:999999})).status,400);
    assert.equal((await patch({baseTextId:999999,baseTextContent:""})).status,400);
    assert.equal(String((await row("SELECT statement FROM questions WHERE id=?",id)).statement),"QA enunciado original");

    // Edição completa: enunciado literal, alternativas (editar, remover C, adicionar D), gabarito, classificação, catálogos e metadados.
    const statement="## Enunciado *editado*\n\n  Linha com recuo e **markdown**  \n- item";
    const edited=await patch({statement,options:[{label:"A",content:"A editada",position:0},{label:"B",content:"Alternativa B",position:1},{label:"D",content:"Nova D",position:2}],answerKey:"B",
      topicId:topic2,subtopicId:sub2,subtopic:"texto divergente",boardId:board2,organizationId:"",organization:"",difficultyId:"",difficulty:"",contest:"Concurso livre",role:"Cargo livre",year:"2025",originalNumber:"77-B",
      comment:"Resolução **comentada**",commentOrigin:"Manual",commentReviewStatus:"Revisado",classificationMethod:"Confirmada manualmente",classificationConfidence:"Média",classificationReviewRequired:true,
      sourceName:"Apostila QA",notes:"Notas QA",status:"Em revisão"});
    assert.equal(edited.status,200,await edited.clone().text());
    const editedPayload=await edited.json() as {answerKeyChanged:boolean;recalculatedAttempts:number;recalculatedSimulations:number;question:{statement:string;options:Array<{label:string;content:string}>}};
    assert.equal(editedPayload.answerKeyChanged,true);assert.equal(editedPayload.recalculatedAttempts,3);assert.equal(editedPayload.recalculatedSimulations,1);
    assert.equal(editedPayload.question.statement,statement.trim());
    assert.deepEqual(editedPayload.question.options.map((o)=>[o.label,o.content]),[["A","A editada"],["B","Alternativa B"],["D","Nova D"]]);
    assert.deepEqual(await row(`SELECT discipline_id AS d,topic_id AS t,subtopic_id AS s,subtopic,board_id AS boardId,board,organization_id AS organizationId,organization,difficulty_id AS difficultyId,difficulty,
      contest_id AS contestId,contest,role_id AS roleId,role,year,original_number AS n,answer_key AS k,comment,comment_origin AS co,comment_review_status AS cr,classification_method AS cm,
      classification_confidence AS cc,classification_review_required AS crr,source_name AS sn,notes,status,base_text_id AS b FROM questions WHERE id=?`,id),
      {d:discipline,t:topic2,s:sub2,subtopic:"QA Q Sub 2",boardId:board2,board:"QA Q Banca 2",organizationId:null,organization:null,difficultyId:null,difficulty:"Média",
       contestId:null,contest:"Concurso livre",roleId:null,role:"Cargo livre",year:2025,n:"77-B",k:"B",comment:"Resolução **comentada**",co:"Manual",cr:"Revisado",cm:"Confirmada manualmente",
       cc:"Média",crr:1,sn:"Apostila QA",notes:"Notas QA",status:"Em revisão",b:ownBase});
    assert.deepEqual(await all("SELECT label,position FROM question_options WHERE question_id=? ORDER BY position",id),[{label:"A",position:0},{label:"B",position:1},{label:"D",position:2}]);
    // Recálculo: nada apagado; A virou erro, B (dúvida) virou acerto com dúvida; simulado finalizado acompanha.
    assert.deepEqual(await all("SELECT selected_option AS o,confidence AS c,result AS r,is_correct AS ok,session_type AS s FROM attempts WHERE question_id=? ORDER BY id",id),[
      {o:"A",c:"Seguro",r:"ERRO",ok:0,s:"Estudo"},{o:"B",c:"Dúvida",r:"ACERTO COM DÚVIDA",ok:1,s:"Estudo"},{o:"B",c:"Seguro",r:"ACERTO",ok:1,s:"Simulado"}]);
    assert.deepEqual(await row("SELECT result AS r,is_correct AS ok FROM simulation_questions WHERE simulation_id=?",simulationId),{r:"ACERTO",ok:1});
    assert.deepEqual(await row("SELECT correct_count AS c,error_count AS e,safe_correct_count AS s,gross_percent AS g,mastery_percent AS m FROM simulations WHERE id=?",simulationId),{c:1,e:0,s:1,g:100,m:100});
    assert.equal(await count("SELECT COUNT(*) AS n FROM question_review_marks WHERE question_id=?",id),1);

    // Sem troca de gabarito, nada é recalculado.
    const same=await patch({...{statement,answerKey:"B",status:"Em revisão",topicId:topic2,subtopicId:sub2,options:[{label:"A",content:"A editada",position:0},{label:"B",content:"Alternativa B",position:1},{label:"D",content:"Nova D",position:2}]}});
    assert.equal((await same.json() as {recalculatedAttempts:number}).recalculatedAttempts,0);
    // Anular: tentativas ficam "SEM GABARITO" (fora das estatísticas), sem apagar nenhuma.
    const annulled=await patch({statement,status:"Anulada",answerKey:"",topicId:topic2,subtopicId:sub2,options:[{label:"A",content:"A editada",position:0},{label:"B",content:"Alternativa B",position:1},{label:"D",content:"Nova D",position:2}]});
    assert.equal((await annulled.json() as {recalculatedAttempts:number}).recalculatedAttempts,3);
    assert.deepEqual(await all("SELECT result AS r,is_correct AS ok FROM attempts WHERE question_id=? ORDER BY id",id),[{r:"SEM GABARITO",ok:null},{r:"SEM GABARITO",ok:null},{r:"SEM GABARITO",ok:null}]);
    assert.deepEqual(await row("SELECT correct_count AS c,error_count AS e,gross_percent AS g FROM simulations WHERE id=?",simulationId),{c:0,e:0,g:0});

    // Texto-base: trocar por um existente, manter só pelo ID, desvincular (NULL) sem apagar o texto.
    const keep={statement,answerKey:"A",topicId:topic2,subtopicId:sub2};
    assert.equal((await patch({...keep,baseTextId:sharedBase,baseTextTitle:"",baseTextContent:""})).status,200);
    assert.equal(Number((await row("SELECT base_text_id AS b FROM questions WHERE id=?",id)).b),sharedBase);
    assert.equal((await patch({...keep,baseTextId:sharedBase,baseTextTitle:"",baseTextContent:""})).status,200);
    assert.equal(Number((await row("SELECT base_text_id AS b FROM questions WHERE id=?",id)).b),sharedBase,"mesmo ID sem conteúdo mantém o vínculo");
    assert.equal((await patch({...keep,baseTextId:null,baseTextTitle:"",baseTextContent:""})).status,200);
    assert.equal((await row("SELECT base_text_id AS b FROM questions WHERE id=?",id)).b,null);
    assert.equal(await count("SELECT COUNT(*) AS n FROM base_texts WHERE id IN (?,?)",ownBase,sharedBase),2);
    assert.equal(await count("SELECT COUNT(*) AS n FROM attempts WHERE question_id=?",id),3,"edições nunca apagam tentativas");

    // Exclusão completa: imagem no R2, histórico, simulado e marcação somem; nada fica órfão.
    const png=Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a9WQAAAAASUVORK5CYII=","base64");
    const form=new FormData();form.set("owner","question");form.set("id",String(id));form.set("altText","Figura da questão");form.set("file",new File([png],"questao.png",{type:"image/png"}));
    const uploaded=await invoke("media","POST",form);assert.equal(uploaded.status,201,await uploaded.clone().text());
    const imageId=(await uploaded.json() as {imageId:number}).imageId;const key=String((await row("SELECT object_key AS k FROM media_assets WHERE id=?",imageId)).k);
    const bucket=await local.getR2Bucket("MEDIA");assert.ok(await bucket.get(key));
    const impact=await (await invoke(`questions/${id}?impact=1`)).json() as {impact:{requiresPermanent:boolean;dependencies:Array<{label:string;count:number}>}};
    assert.equal(impact.impact.requiresPermanent,true);
    assert.deepEqual(Object.fromEntries(impact.impact.dependencies.map((d)=>[d.label,d.count])),{"Tentativas":3,"Vínculos de simulado":1,"Marcações de revisão":1,"Imagens":1});
    assert.equal((await invoke(`questions/${id}`,"DELETE")).status,409);
    assert.equal(await count("SELECT COUNT(*) AS n FROM questions WHERE id=?",id),1);
    const deleted=await invoke(`questions/${id}?permanent=1`,"DELETE");assert.equal(deleted.status,200,await deleted.clone().text());
    assert.deepEqual(await deleted.json(),{ok:true,id,deletedAttempts:3,removedFromSimulations:1,removedImages:1,message:`Questão #${id} excluída permanentemente.`});
    for(const table of ["questions WHERE id","question_options WHERE question_id","attempts WHERE question_id","simulation_questions WHERE question_id","question_review_marks WHERE question_id","question_transcription_audits WHERE question_id","media_assets WHERE question_id"])
      assert.equal(await count(`SELECT COUNT(*) AS n FROM ${table}=?`,id),0,table);
    assert.equal(await bucket.get(key),null);
    assert.equal(await count("SELECT COUNT(*) AS n FROM simulations WHERE id=?",simulationId),0,"simulado que só tinha esta questão é removido");
    assert.equal(await count("SELECT COUNT(*) AS n FROM base_texts WHERE id=?",sharedBase),1,"texto-base de outra questão é preservado");
    assert.equal((await invoke(`questions/${id}?permanent=1`,"DELETE")).status,404);
    assert.equal((await invoke(`questions/${id}`)).status,404);
    assert.deepEqual((await localDb.prepare("PRAGMA foreign_key_check").all()).results,[]);
    assert.equal((await (await invoke("media/audit")).json() as {ok:boolean}).ok,true);
  });
  await t.test("Organização do banco: edição completa, duplicidade, desvinculação sem apagar questões e imagens de texto-base",async()=>{
    const create=async(kind:string,name:string,parentId?:number)=>{const r=await invoke("settings/entities","POST",{kind,name,parentId});assert.equal(r.status,201,await r.clone().text());return (await r.json() as {entity:{id:number}}).entity.id;};
    const row=async(sql:string,...binds:unknown[])=>await localDb.prepare(sql).bind(...binds).first() as Record<string,unknown>;
    const count=async(sql:string,...binds:unknown[])=>Number((await row(sql,...binds)).n);
    const edit=(body:Record<string,unknown>)=>invoke("settings/entities","PATCH",{action:"update",...body});
    const origin=await create("discipline","QA Edição Origem"),destination=await create("discipline","QA Edição Destino");
    const topic=await create("topic","QA Tópico móvel",origin),sub=await create("subtopic","QA Sub móvel",topic);
    const board=await create("board","QA Banca removível"),difficulty=await create("difficulty","QA Dificuldade removível");
    const options=[{label:"A",content:"Sim",position:0},{label:"B",content:"Não",position:1}];
    const created=await invoke("questions","POST",{statement:"QA hierarquia móvel",disciplineId:origin,topicId:topic,subtopicId:sub,subtopic:"QA Sub móvel",boardId:board,difficultyId:difficulty,options,answerKey:"A"});
    assert.equal(created.status,201,await created.clone().text());
    const questionId=(await created.json() as {question:{id:number}}).question.id;
    assert.equal((await invoke("attempts","POST",{questionId,selectedOption:"A",confidence:"Seguro"})).status,201);
    const staged=await invoke("imports","POST",{items:[{name:"org.txt",type:"text/plain",text:"# QUESTÃO 1\nDISCIPLINA: Matemática\nEnunciado de candidata da organização\nA) Sim\nB) Não\nGABARITO: A"}]});
    assert.equal(staged.status,201,await staged.clone().text());
    const candidateId=(await staged.json() as {imports:Array<{candidates:Array<{id:number}>}>}).imports[0].candidates[0].id;
    await localDb.prepare("UPDATE import_candidates SET discipline_id=?,topic_id=?,subtopic_id=? WHERE id=?").bind(origin,topic,sub,candidateId).run();
    const questionsBefore=await count("SELECT COUNT(*) AS n FROM questions"),attemptsBefore=await count("SELECT COUNT(*) AS n FROM attempts");

    // Validações e duplicidade no mesmo escopo/pai (inclusive slug de disciplina).
    await create("topic","QA Duplicado",destination);
    assert.equal((await edit({kind:"topic",id:topic,name:"qa duplicado",parentId:destination})).status,409);
    assert.equal((await edit({kind:"discipline",id:origin,name:"QA Edição Destino"})).status,409);
    assert.equal((await edit({kind:"discipline",id:origin,name:"QA-Edição-Destino"})).status,409);
    assert.equal((await edit({kind:"topic",id:topic,parentId:999999})).status,400);
    assert.equal((await edit({kind:"topic",id:topic,sortOrder:-1})).status,400);
    assert.equal((await edit({kind:"topic",id:topic,name:"x"})).status,400);
    assert.equal((await edit({kind:"topic",id:topic,active:"sim"})).status,400);
    assert.equal((await edit({kind:"topic",id:topic,name:"QA Tópico móvel",parentId:destination},)).status,200,"mesmo nome em outra disciplina é permitido");
    assert.equal((await edit({kind:"topic",id:topic,parentId:origin})).status,200);

    // Edição completa do assunto: nome + status + ordem + troca de disciplina, com dependentes no mesmo batch.
    const moved=await edit({kind:"topic",id:topic,name:"QA Tópico movido",active:false,sortOrder:7,parentId:destination});
    assert.equal(moved.status,200,await moved.clone().text());
    const movedPayload=await moved.json() as {parentChanged:boolean;movedQuestions:number};
    assert.equal(movedPayload.parentChanged,true);assert.equal(movedPayload.movedQuestions,1);
    assert.deepEqual(await row("SELECT discipline_id AS disciplineId,name,active,sort_order AS sortOrder FROM topics WHERE id=?",topic),{disciplineId:destination,name:"QA Tópico movido",active:0,sortOrder:7});
    assert.deepEqual(await row("SELECT discipline_id AS disciplineId,topic_id AS topicId,subtopic_id AS subtopicId FROM questions WHERE id=?",questionId),{disciplineId:destination,topicId:topic,subtopicId:sub});
    assert.equal(Number((await row("SELECT topic_id AS topicId FROM subtopics WHERE id=?",sub)).topicId),topic);
    assert.deepEqual(await row("SELECT discipline_id AS disciplineId,topic_name AS topicName FROM import_candidates WHERE id=?",candidateId),{disciplineId:destination,topicName:"QA Tópico movido"});
    assert.equal((await edit({kind:"topic",id:topic,name:"QA Tópico movido 2"})).status,200);
    assert.deepEqual(await row("SELECT discipline_id AS disciplineId,active,sort_order AS sortOrder FROM topics WHERE id=?",topic),{disciplineId:destination,active:0,sortOrder:7},"campos omitidos são preservados");
    const metaTopic=(await (await invoke("settings/entities")).json() as {entities:Array<{kind:string;id:number;sortOrder:number;active:number}>}).entities.find((entry)=>entry.kind==="topic"&&entry.id===topic)!;
    assert.equal(metaTopic.sortOrder,7);assert.equal(Number(metaTopic.active),0);

    // Subassunto troca de assunto entre disciplinas; destino inativo é recusado.
    const back=await create("topic","QA Tópico de volta",origin);
    assert.equal((await edit({kind:"subtopic",id:sub,parentId:topic})).status,200,"o pai atual (mesmo inativo) pode ser mantido");
    const inactiveTarget=await create("topic","QA Tópico inativo",origin);
    assert.equal((await invoke("settings/entities","PATCH",{kind:"topic",id:inactiveTarget,action:"toggle",active:false})).status,200);
    assert.equal((await edit({kind:"subtopic",id:sub,parentId:inactiveTarget})).status,400);
    const subMoved=await edit({kind:"subtopic",id:sub,name:"QA Sub renomeado",parentId:back});
    assert.equal(subMoved.status,200,await subMoved.clone().text());
    assert.deepEqual(await row("SELECT discipline_id AS disciplineId,topic_id AS topicId,subtopic_id AS subtopicId,subtopic FROM questions WHERE id=?",questionId),{disciplineId:origin,topicId:back,subtopicId:sub,subtopic:"QA Sub renomeado"});
    assert.deepEqual(await row("SELECT discipline_id AS disciplineId,topic_id AS topicId,subtopic FROM import_candidates WHERE id=?",candidateId),{disciplineId:origin,topicId:back,subtopic:"QA Sub renomeado"});

    // Exclusão de cadastros opcionais em uso: desvincula (= NULL), nunca apaga questões.
    const boardImpact=await (await invoke(`settings/entities?impact=1&kind=board&id=${board}`)).json() as {impact:{requiresPermanent:boolean;preservesQuestions:boolean;dependencies:Array<{label:string;count:number}>}};
    assert.equal(boardImpact.impact.requiresPermanent,false);assert.equal(boardImpact.impact.preservesQuestions,true);assert.equal(boardImpact.impact.dependencies.find((d)=>d.label==="Questões")?.count,1);
    const boardDeleted=await invoke(`settings/entities?kind=board&id=${board}`,"DELETE");
    assert.equal(boardDeleted.status,200,await boardDeleted.clone().text());
    assert.equal((await boardDeleted.json() as {unlinkedQuestions:number}).unlinkedQuestions,1);
    assert.deepEqual(await row("SELECT board_id AS boardId,board FROM questions WHERE id=?",questionId),{boardId:null,board:null});
    assert.equal((await invoke(`settings/entities?kind=difficulty&id=${difficulty}`,"DELETE")).status,200);
    assert.deepEqual(await row("SELECT difficulty_id AS difficultyId,difficulty FROM questions WHERE id=?",questionId),{difficultyId:null,difficulty:"Média"});
    const topicImpact=await (await invoke(`settings/entities?impact=1&kind=topic&id=${back}`)).json() as {impact:{requiresPermanent:boolean;dependencies:Array<{label:string;count:number}>}};
    assert.equal(topicImpact.impact.requiresPermanent,false);
    assert.deepEqual(topicImpact.impact.dependencies.filter((d)=>["Questões","Subassuntos","Candidatas de importação"].includes(d.label)).map((d)=>[d.label,d.count]),[["Questões",1],["Subassuntos",1],["Candidatas de importação",1]]);
    assert.equal((await invoke(`settings/entities?kind=topic&id=${back}`,"DELETE")).status,200);
    assert.deepEqual(await row("SELECT discipline_id AS disciplineId,topic_id AS topicId,subtopic_id AS subtopicId,subtopic,classification_review_required AS review FROM questions WHERE id=?",questionId),{disciplineId:origin,topicId:null,subtopicId:null,subtopic:null,review:1});
    assert.equal(await count("SELECT COUNT(*) AS n FROM subtopics WHERE id=?",sub),0);
    assert.deepEqual(await row("SELECT topic_id AS topicId,subtopic_id AS subtopicId,review_state AS state,classification_review_required AS review FROM import_candidates WHERE id=?",candidateId),{topicId:null,subtopicId:null,state:"Pendente",review:1});
    assert.equal((await invoke(`settings/entities?kind=topic&id=${back}`,"DELETE")).status,404);

    // Disciplina é obrigatória: com questões, exige o fluxo permanente explícito.
    const disciplineImpact=await (await invoke(`settings/entities?impact=1&kind=discipline&id=${origin}`)).json() as {impact:{requiresPermanent:boolean;preservesQuestions:boolean}};
    assert.equal(disciplineImpact.impact.requiresPermanent,true);assert.equal(disciplineImpact.impact.preservesQuestions,false);
    assert.equal((await invoke(`settings/entities?kind=discipline&id=${origin}`,"DELETE")).status,409);
    assert.equal(await count("SELECT COUNT(*) AS n FROM questions"),questionsBefore,"nenhuma questão foi apagada");
    assert.equal(await count("SELECT COUNT(*) AS n FROM attempts"),attemptsBefore,"histórico preservado");
    assert.equal((await invoke(`questions/${questionId}`)).status,200);

    // Imagens de texto-base definitivo: listar no detalhe, contar no resumo, enviar ao R2 e remover.
    const withBase=await invoke("questions","POST",{statement:"QA texto-base com imagens",disciplineId:destination,baseTextTitle:"QA Base com imagens",baseTextContent:"Conteúdo com figuras",options,answerKey:"A"});
    assert.equal(withBase.status,201,await withBase.clone().text());
    const baseId=(await withBase.json() as {question:{baseTextId:number}}).question.baseTextId;
    const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a9WQAAAAASUVORK5CYII=','base64');
    const imageIds:number[]=[];
    for(const name of ["primeira.png","segunda.png"]){
      const form=new FormData();form.set("owner","baseText");form.set("id",String(baseId));form.set("altText",`Figura ${name}`);form.set("file",new File([png],name,{type:"image/png"}));
      const uploaded=await invoke("media","POST",form);assert.equal(uploaded.status,201,await uploaded.clone().text());
      imageIds.push((await uploaded.json() as {imageId:number}).imageId);
    }
    const detail=await (await invoke(`base-texts?id=${baseId}`)).json() as {baseText:{images:Array<{id:number;originalName:string;altText:string}>}};
    assert.deepEqual(detail.baseText.images.map((image)=>[image.id,image.originalName,image.altText]),[[imageIds[0],"primeira.png","Figura primeira.png"],[imageIds[1],"segunda.png","Figura segunda.png"]]);
    const summary=await (await invoke("base-texts?summary=1&page=1")).json() as {baseTexts:Array<{id:number;imageCount:number}>};
    assert.equal(summary.baseTexts.find((item)=>item.id===baseId)?.imageCount,2);
    const key=String((await row("SELECT object_key AS k FROM media_assets WHERE id=?",imageIds[0])).k);
    const bucket=await local.getR2Bucket("MEDIA");assert.ok(await bucket.get(key));
    assert.equal((await invoke(`media/${imageIds[0]}`,"DELETE")).status,200);
    assert.equal(await bucket.get(key),null);
    const after=await (await invoke(`base-texts?id=${baseId}`)).json() as {baseText:{images:Array<{id:number}>}};
    assert.deepEqual(after.baseText.images.map((image)=>image.id),[imageIds[1]]);
    assert.deepEqual((await localDb.prepare("PRAGMA foreign_key_check").all()).results,[]);
    assert.equal((await (await invoke("media/audit")).json() as {ok:boolean}).ok,true);
  });
  await t.test("DELETE de texto-base desvincula questões e importação, remove só o texto e suas imagens",async()=>{
    const text="# TEXTO-BASE 1\nTexto-base que será excluído.\n# QUESTÃO 801\nDISCIPLINA: Matemática\nTEXTO-BASE: 1\nEnunciado vinculado 801\nA) Sim\nB) Não\nGABARITO: A\n# QUESTÃO 802\nDISCIPLINA: Matemática\nTEXTO-BASE: 1\nEnunciado vinculado 802\nA) Sim\nB) Não\nGABARITO: B";
    const staged=await invoke("imports","POST",{items:[{name:"exclusao-texto-base.txt",type:"text/plain",text}]});
    assert.equal(staged.status,201,await staged.clone().text());
    const record=(await staged.json() as {imports:Array<{id:number;candidates:Array<{id:number}>;baseTexts:Array<{id:number}>}>}).imports[0];
    const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a9WQAAAAASUVORK5CYII=','base64');
    const form=new FormData();form.set("owner","importBaseText");form.set("id",String(record.baseTexts[0].id));form.set("file",new File([png],"exclusao.png",{type:"image/png"}));
    assert.equal((await invoke("media","POST",form)).status,201);
    for(const c of record.candidates)assert.equal((await invoke(`import-candidates/${c.id}`,"PATCH",c)).status,200);
    const confirmed=await invoke(`imports/${record.id}`,"PATCH",{action:"confirm",candidateIds:record.candidates.map((c)=>c.id)});
    assert.equal(confirmed.status,200,await confirmed.clone().text());
    const questionIds=(await confirmed.json() as {results:Array<{questionId:number}>}).results.map((row)=>row.questionId);
    assert.equal(questionIds.length,2);
    const baseId=(await localDb.prepare("SELECT base_text_id AS id FROM questions WHERE id=?").bind(questionIds[0]).first() as {id:number}).id;
    assert.ok(baseId);
    assert.equal((await invoke("attempts","POST",{questionId:questionIds[0],selectedOption:"A",confidence:"Seguro"})).status,201);
    const count=async(sql:string,...binds:unknown[])=>(await localDb.prepare(sql).bind(...binds).first() as {n:number}).n;
    const importLinks=await count("SELECT COUNT(*) AS n FROM import_base_texts WHERE confirmed_base_text_id=?",baseId);
    assert.ok(importLinks>=1,"a importação temporária referencia o texto-base definitivo");
    const keys=(await localDb.prepare("SELECT object_key AS key FROM media_assets WHERE base_text_id=?").bind(baseId).all() as {results:Array<{key:string}>}).results.map((row)=>row.key);
    assert.equal(keys.length,1);
    const bucket=await local.getR2Bucket("MEDIA");assert.ok(await bucket.get(keys[0]));
    const questionsBefore=await count("SELECT COUNT(*) AS n FROM questions");
    const attemptsBefore=await count("SELECT COUNT(*) AS n FROM attempts");
    const optionsBefore=await count("SELECT COUNT(*) AS n FROM question_options WHERE question_id IN (?,?)",...questionIds);

    assert.equal((await invoke(`base-texts?id=${baseId}`,"DELETE",undefined,false)).status,401);
    for(const bad of ["","0","-1","abc","1.5"])assert.equal((await invoke(`base-texts?id=${bad}`,"DELETE")).status,400,bad);
    assert.equal((await invoke("base-texts","DELETE")).status,400);
    assert.equal((await invoke(`base-texts?id=${baseId+9000}`,"DELETE")).status,404);
    assert.equal(await count("SELECT COUNT(*) AS n FROM base_texts WHERE id=?",baseId),1,"rejeições não alteram nada");

    const removed=await invoke(`base-texts?id=${baseId}`,"DELETE");
    assert.equal(removed.status,200,await removed.clone().text());
    const payload=await removed.json() as {ok:boolean;id:number;unlinkedQuestions:number;unlinkedImportBaseTexts:number;removedImages:number;message:string};
    assert.deepEqual({ok:payload.ok,id:payload.id,unlinkedQuestions:payload.unlinkedQuestions,unlinkedImportBaseTexts:payload.unlinkedImportBaseTexts,removedImages:payload.removedImages},{ok:true,id:baseId,unlinkedQuestions:2,unlinkedImportBaseTexts:importLinks,removedImages:1});
    assert.match(payload.message,/2 questão\(ões\) ficaram sem texto-base/);

    assert.equal(await count("SELECT COUNT(*) AS n FROM base_texts WHERE id=?",baseId),0);
    assert.equal(await count("SELECT COUNT(*) AS n FROM questions"),questionsBefore,"nenhuma questão apagada");
    assert.equal(await count("SELECT COUNT(*) AS n FROM questions WHERE id IN (?,?) AND base_text_id IS NULL",...questionIds),2);
    assert.equal(await count("SELECT COUNT(*) AS n FROM attempts"),attemptsBefore,"histórico de estudo preservado");
    assert.equal(await count("SELECT COUNT(*) AS n FROM question_options WHERE question_id IN (?,?)",...questionIds),optionsBefore);
    assert.equal(await count("SELECT COUNT(*) AS n FROM import_base_texts WHERE id=? AND confirmed_base_text_id IS NULL",record.baseTexts[0].id),1);
    assert.equal(await count("SELECT COUNT(*) AS n FROM media_assets WHERE base_text_id=?",baseId),0);
    assert.equal(await bucket.get(keys[0]),null);
    for(const id of questionIds){
      const detail=await invoke(`questions/${id}`);assert.equal(detail.status,200);
      const question=(await detail.json() as {question:{baseTextId:number|null;statement:string}}).question;
      assert.equal(question.baseTextId,null);assert.match(question.statement,/Enunciado vinculado/);
    }
    assert.equal((await invoke(`base-texts?id=${baseId}`)).status,404);
    assert.equal((await invoke(`base-texts?id=${baseId}`,"DELETE")).status,404);

    const lone=await invoke("questions","POST",{disciplineId:meta.disciplines[0].id,statement:"Texto-base sem imagem",baseTextTitle:"Sozinho",baseTextContent:"Conteúdo sem imagem",options:[{label:"A",content:"Sim",position:0},{label:"B",content:"Não",position:1}],answerKey:"A"});
    assert.equal(lone.status,201,await lone.clone().text());
    const loneQuestion=(await lone.json() as {question:{id:number;baseTextId:number}}).question;
    const loneResult=await (await invoke(`base-texts?id=${loneQuestion.baseTextId}`,"DELETE")).json() as {unlinkedQuestions:number;removedImages:number};
    assert.equal(loneResult.unlinkedQuestions,1);assert.equal(loneResult.removedImages,0);
    assert.equal(await count("SELECT COUNT(*) AS n FROM questions WHERE id=? AND base_text_id IS NULL",loneQuestion.id),1);
    assert.deepEqual((await localDb.prepare("PRAGMA foreign_key_check").all()).results,[]);
    assert.equal((await (await invoke("media/audit")).json() as {ok:boolean}).ok,true);
  });
  for(const total of [53,130])await t.test(`${total} revisões e confirmações atravessam sublotes reais sem duplicar`,async()=>{
    const text=Array.from({length:total},(_,i)=>`# QUESTÃO ${i+1}\nDISCIPLINA: Matemática\nEnunciado exclusivo do lote grande ${total}-${i+1}\nA) Certo\nB) Errado\nGABARITO: A`).join("\n\n");
    // One request stages at most MAX_STAGED_QUESTIONS (40): stage the parts through the real route,
    // then gather their candidates into the first import, as one large staging to review and confirm.
    const blocks=text.split("\n\n"),importIds:number[]=[];
    for(let start=0;start<blocks.length;start+=40){
      const part=await invoke("imports","POST",{items:[{name:`${total}-${start}.txt`,type:"text/plain",text:blocks.slice(start,start+40).join("\n\n")}]});
      assert.equal(part.status,201,await part.clone().text());importIds.push((await part.json() as {imports:Array<{id:number}>}).imports[0].id);
    }
    for(const id of importIds.slice(1)){
      await localDb.batch([localDb.prepare("UPDATE import_candidates SET import_id=? WHERE import_id=?").bind(importIds[0],id),localDb.prepare("DELETE FROM imports WHERE id=?").bind(id)]);
    }
    await localDb.prepare("UPDATE imports SET detected_question_count=?,progress_processed=?,progress_total=? WHERE id=?").bind(total,total,total,importIds[0]).run();
    const detail=(await (await invoke(`imports/${importIds[0]}`)).json() as {import:{id:number;candidates:Array<{id:number;reviewState:string}>}}).import;
    assert.equal(detail.candidates.length,total);
    const oversized=await invoke(`imports/${detail.id}/reviews`,"PATCH",{candidates:detail.candidates.slice(0,3).map((candidate)=>({id:candidate.id,draft:candidate}))});
    assert.equal(oversized.status,400);
    const before=(await localDb.prepare("SELECT COUNT(*) AS n FROM questions").first<{n:number}>())!.n;
    const reviewCalls:number[]=[];
    const saved=await runImportBatches(detail.candidates,async(chunk)=>{
      reviewCalls.push(chunk.length);
      const response=await invoke(`imports/${detail.id}/reviews`,"PATCH",{candidates:chunk.map((candidate)=>({id:candidate.id,draft:candidate}))});
      return {status:response.status,payload:await response.json() as {results:Array<{id:number;ok:boolean;state:string}>;error?:string}};
    });
    assert.equal(saved.filter((row)=>row.ok&&row.state==="Revisada").length,total,JSON.stringify(saved.filter((row)=>!row.ok)));
    assert.equal(reviewCalls.length,Math.ceil(total/IMPORT_BATCH_SIZE));
    const confirmCalls:number[]=[];
    const confirmed=await runImportBatches(saved.map((row)=>({id:row.id})),async(chunk)=>{
      confirmCalls.push(chunk.length);
      const response=await invoke(`imports/${detail.id}`,"PATCH",{action:"confirm",candidateIds:chunk.map((row)=>row.id)});
      return {status:response.status,payload:await response.json() as {results:Array<{id:number;state:string;reason?:string}>;error?:string}};
    });
    assert.equal(confirmed.filter((row)=>row.ok&&row.state==="Importada").length,total,JSON.stringify(confirmed.filter((row)=>!row.ok)));
    assert.equal(confirmCalls.length,Math.ceil(total/IMPORT_BATCH_SIZE));
    const after=(await localDb.prepare("SELECT COUNT(*) AS n FROM questions").first<{n:number}>())!.n;
    assert.equal(after-before,total);
    const replay=await invoke(`imports/${detail.id}`,"PATCH",{action:"confirm",candidateIds:[detail.candidates[0].id]});
    assert.equal(replay.status,200,await replay.clone().text());
    assert.equal((await localDb.prepare("SELECT COUNT(*) AS n FROM questions").first<{n:number}>())!.n,after);
    assert.deepEqual((await localDb.prepare("PRAGMA foreign_key_check").all()).results,[]);
  });
  await t.test("TÍTULO do TXT atravessa staging e D1; vínculo local e imagens permanecem",async()=>{
    const title="UniRV • Assistente Administrativo • 2024 • Texto 01";
    const firstText=`# TEXTO-BASE 1\n\nTÍTULO:   ${title}   \n\nConteúdo compartilhado.\n\nTÍTULO: linha literal no texto.\n# QUESTÃO 1\nDISCIPLINA: Língua Portuguesa\nTEXTO-BASE: TEXTO-BASE 1\nENUNCIADO:\nQuestão A do título\nALTERNATIVAS:\nA) Sim\nB) Não\nGABARITO: A\n# QUESTÃO 2\nDISCIPLINA: Língua Portuguesa\nTEXTO-BASE: TEXTO-BASE 1\nENUNCIADO:\nQuestão B do título\nALTERNATIVAS:\nA) Sim\nB) Não\nGABARITO: B\n# TEXTO-BASE 2\nTÍTULO:  \n\nSegundo conteúdo.\n# QUESTÃO 3\nDISCIPLINA: Língua Portuguesa\nTEXTO-BASE: TEXTO-BASE 2\nENUNCIADO:\nQuestão C do título\nALTERNATIVAS:\nA) Sim\nB) Não\nGABARITO: A`;
    const stage=await invoke("imports","POST",{items:[{name:"titulo-A.txt",type:"text/plain",text:firstText}]});
    assert.equal(stage.status,201,await stage.clone().text());
    const first=(await stage.json() as {imports:Array<{id:number;baseTexts:Array<{id:number;title:string;content:string}>;candidates:Array<{id:number}>}>}).imports[0];
    assert.equal(first.baseTexts[0].title,title);
    assert.equal(first.baseTexts[0].content,"Conteúdo compartilhado.\n\nTÍTULO: linha literal no texto.");
    assert.equal(first.baseTexts[1].title,"TEXTO-BASE 2");
    const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a9WQAAAAASUVORK5CYII=','base64');
    const form=new FormData();form.set("owner","importBaseText");form.set("id",String(first.baseTexts[0].id));form.set("file",new File([png],"titulo.png",{type:"image/png"}));
    assert.equal((await invoke("media","POST",form)).status,201);
    for(const candidate of first.candidates){
      const reviewed=await invoke(`import-candidates/${candidate.id}`,"PATCH",{...candidate,action:"review"});
      assert.equal(reviewed.status,200,await reviewed.clone().text());
    }
    const confirmed=await runImportBatches(first.candidates,async(chunk)=>{
      const response=await invoke(`imports/${first.id}`,"PATCH",{action:"confirm",candidateIds:chunk.map((row)=>row.id)});
      return {status:response.status,payload:await response.json() as {results:Array<{id:number;state:string;reason?:string}>}};
    });
    assert.ok(confirmed.every((row)=>row.ok&&row.state==="Importada"),JSON.stringify(confirmed));
    const ids=(await localDb.prepare("SELECT confirmed_question_id AS id FROM import_candidates WHERE import_id=? ORDER BY id").bind(first.id).all<{id:number}>()).results.map((row)=>row.id);
    const baseIds=(await localDb.prepare("SELECT id,base_text_id AS baseId FROM questions WHERE id IN (SELECT value FROM json_each(?)) ORDER BY id").bind(JSON.stringify(ids)).all<{id:number;baseId:number}>()).results;
    assert.equal(baseIds.length,3);
    assert.equal(baseIds[0].baseId,baseIds[1].baseId);
    assert.notEqual(baseIds[1].baseId,baseIds[2].baseId);
    const stored=await localDb.prepare("SELECT title,content FROM base_texts WHERE id=?").bind(baseIds[0].baseId).first<{title:string;content:string}>();
    assert.equal(stored?.title,title);
    assert.equal(stored?.content,first.baseTexts[0].content);
    assert.equal((await localDb.prepare("SELECT COUNT(*) AS n FROM media_assets WHERE base_text_id=? AND state='active'").bind(baseIds[0].baseId).first<{n:number}>())?.n,1);
    const question=(await (await invoke(`questions/${ids[1]}`)).json() as {question:{baseTextId:number;baseTextTitle:string}}).question;
    assert.equal(question.baseTextId,baseIds[0].baseId);assert.equal(question.baseTextTitle,title);
    const secondText="# TEXTO-BASE 1\nTÍTULO: Prova B • Texto 01\nConteúdo B.\n# QUESTÃO 1\nDISCIPLINA: Língua Portuguesa\nTEXTO-BASE: TEXTO-BASE 1\nENUNCIADO:\nQuestão de outra importação\nALTERNATIVAS:\nA) Sim\nB) Não\nGABARITO: A";
    const another=await invoke("imports","POST",{items:[{name:"titulo-B.txt",type:"text/plain",text:secondText}]});
    assert.equal(another.status,201,await another.clone().text());
    const second=(await another.json() as {imports:Array<{id:number;candidates:Array<{id:number}>;baseTexts:Array<{title:string}>}>}).imports[0];
    assert.equal(second.baseTexts[0].title,"Prova B • Texto 01");
    assert.equal((await invoke(`import-candidates/${second.candidates[0].id}`,"PATCH",{...second.candidates[0],action:"review"})).status,200);
    assert.equal((await invoke(`imports/${second.id}`,"PATCH",{action:"confirm",candidateIds:[second.candidates[0].id]})).status,200);
    const otherId=(await localDb.prepare("SELECT base_text_id AS id FROM questions WHERE statement='Questão de outra importação'").first<{id:number}>())?.id;
    assert.ok(otherId);assert.notEqual(otherId,baseIds[0].baseId);
    assert.equal((await localDb.prepare("SELECT title FROM base_texts WHERE id=?").bind(otherId).first<{title:string}>())?.title,"Prova B • Texto 01");
    assert.deepEqual((await localDb.prepare("PRAGMA foreign_key_check").all()).results,[]);
  });
  await t.test("Classificação 9C pelo Worker compilado: IDs, validação, rollback e editor",async()=>{
    const classificationDb: D1Database = localDb;
    const discipline=(await classificationDb.prepare("INSERT INTO disciplines(name,slug,normalized_name) VALUES('QA classificação 9C','qa-classification-9c','qa classificacao 9c') RETURNING id").first<{id:number}>())!;
    const createTopic=async(name:string)=>(await classificationDb.prepare("INSERT INTO topics(discipline_id,name,normalized_name) VALUES(?,?,?) RETURNING id").bind(discipline.id,name,name.toLowerCase()).first<{id:number}>())!.id;
    const topicA=await createTopic("Assunto A"),topicB=await createTopic("Assunto B");
    const createSub=async(topic:number,name:string)=>(await classificationDb.prepare("INSERT INTO subtopics(topic_id,name,normalized_name) VALUES(?,?,?) RETURNING id").bind(topic,name,name.toLowerCase()).first<{id:number}>())!.id;
    const subA=await createSub(topicA,"Subassunto A"),subB=await createSub(topicB,"Subassunto B");
    const created=await invoke("questions","POST",{statement:"Questão isolada 9C",disciplineId:discipline.id,topicId:topicA,topicName:"Assunto A",subtopicId:subA,subtopic:"Subassunto A",options:[{label:"A",content:"Sim"},{label:"B",content:"Não"}],answerKey:"A"});
    assert.equal(created.status,201,await created.clone().text());const id=(await created.json() as {question:{id:number}}).question.id;
    const body={action:"update-one",ids:[id],disciplineId:discipline.id,topicName:"Assunto B",subtopic:"Subassunto B",classificationConfidence:"Alta"};
    const applied=await invoke("classifications","PATCH",body);assert.equal(applied.status,200,await applied.clone().text());
    const result=await applied.json() as {updatedIds:number[];commitState:string};assert.deepEqual(result.updatedIds,[id]);assert.equal(result.commitState,"committed");
    assert.equal((await classificationDb.prepare("SELECT subtopic_id AS id FROM questions WHERE id=?").bind(id).first<{id:number}>())?.id,subB);
    assert.equal((await invoke("classifications","PATCH",{action:"confirm",ids:[id]})).status,200);
    const rejected=await invoke("classifications","PATCH",{...body,subtopic:"Texto não cadastrado"});assert.equal(rejected.status,400);
    await classificationDb.prepare(`CREATE TRIGGER audit_classification_failure BEFORE UPDATE ON questions WHEN NEW.id=${id} BEGIN SELECT RAISE(ABORT,'QA rollback classification'); END`).run();
    const failed=await invoke("classifications","PATCH",{...body,action:"batch-apply",topicName:"Assunto residual proibido",subtopic:""});assert.equal(failed.status,500,await failed.clone().text());
    assert.equal((await failed.json() as {commitState:string}).commitState,"rolled_back");
    assert.equal((await classificationDb.prepare("SELECT COUNT(*) AS n FROM topics WHERE name='Assunto residual proibido'").first<{n:number}>())?.n,0);
    await classificationDb.prepare("DROP TRIGGER audit_classification_failure").run();
    const current=(await (await invoke(`questions/${id}`)).json() as {question:Record<string,unknown>}).question;
    const edited=await invoke(`questions/${id}`,"PATCH",{...current,statement:"Questão editada após classificação 9C"});assert.equal(edited.status,200,await edited.clone().text());
    assert.equal((await classificationDb.prepare("SELECT subtopic_id AS id FROM questions WHERE id=?").bind(id).first<{id:number}>())?.id,subB);
  });
  await t.test("Histórico 13B.1 pelo Worker compilado: contagem, conflito e rollback",async()=>{
    const atomicDb:D1Database=localDb;
    const disciplineResponse=await invoke("settings/entities","POST",{kind:"discipline",name:"Histórico atômico 13B1"});
    assert.equal(disciplineResponse.status,201);
    const disciplineId=(await disciplineResponse.json()as{entity:{id:number}}).entity.id;
    const created=await invoke("questions","POST",{statement:"Histórico descartável",disciplineId,answerKey:"A",options:[{label:"A",content:"Sim",position:0},{label:"B",content:"Não",position:1}]});
    assert.equal(created.status,201);const questionId=(await created.json()as{question:{id:number}}).question.id;
    const answer=()=>invoke("attempts","POST",{questionId,selectedOption:"A",confidence:"Seguro"});
    assert.equal((await answer()).status,201);
    const confirmation=await invoke(`attempts?disciplineId=${disciplineId}&limit=1`);assert.equal((await confirmation.json()as{total:number}).total,1);
    assert.equal((await answer()).status,201);
    const ids=async()=>((await atomicDb.prepare("SELECT id FROM attempts WHERE question_id=? ORDER BY id").bind(questionId).all<{id:number}>()).results).map(r=>r.id);
    const before=await ids();assert.equal(before.length,2);
    const conflict=await invoke("attempts","DELETE",{mode:"filtered",disciplineId,expectedCount:1});assert.equal(conflict.status,409);assert.match((await conflict.json()as{error:string}).error,/Nenhuma tentativa/);assert.deepEqual(await ids(),before);
    await atomicDb.prepare(`CREATE TRIGGER history_atomic_ignore BEFORE DELETE ON attempts WHEN OLD.id=${before[1]} BEGIN SELECT RAISE(IGNORE); END`).run();
    const partial=await invoke("attempts","DELETE",{mode:"filtered",disciplineId,expectedCount:2});assert.equal(partial.status,409);assert.deepEqual(await ids(),before);
    await atomicDb.prepare("DROP TRIGGER history_atomic_ignore").run();
    const removed=await invoke("attempts","DELETE",{mode:"selected",ids:[before[0]],expectedCount:1});assert.equal(removed.status,200);assert.equal((await removed.json()as{affected:number}).affected,1);assert.deepEqual(await ids(),[before[1]]);
  });
  assert.deepEqual((await localDb.prepare("PRAGMA foreign_key_check").all()).results,[]);
  // Database and bucket disappear with this local fixture. No remote binding is used.
});
