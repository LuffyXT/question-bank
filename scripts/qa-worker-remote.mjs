// Execute only from an owner's authenticated terminal. The Site remains on v17.
// This test uses the public domain API and Wrangler's remote D1 admin connection
// solely to check integrity and remove rows bearing this run's unique QA marker.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
// Works from the Site checkout or next to the owner's manually deployed
// Worker package (wrangler.jsonc). Neither mode needs the Site's old D1.
const projectConfig = resolve(root, "worker/wrangler.jsonc");
const configuration = existsSync(projectConfig) ? projectConfig : resolve(process.cwd(), "wrangler.jsonc");
assert.ok(existsSync(configuration), "Coloque o script no checkout ou na pasta que contém wrangler.jsonc.");
const config = JSON.parse(readFileSync(configuration, "utf8"));
assert.equal(config.name, "banco-questoes-db-api");
assert.deepEqual(config.d1_databases?.map(({ binding, database_id }) => ({ binding, database_id })),
  [{ binding: "DB", database_id: "f134e9ca-a9b6-4dc4-a3e2-d8e58c179b5a" }]);
assert.deepEqual(config.r2_buckets?.map(({ binding, bucket_name }) => ({ binding, bucket_name })),
  [{ binding: "MEDIA", bucket_name: "banco-questoes-imagens" }]);

const localFixture = process.argv[2] === "--local-fixture";
assert.ok(process.argv.length === (localFixture ? 3 : 2), "Modo de QA inválido.");
const localUrl = process.env.BANCO_QA_LOCAL_URL;
const localPersist = process.env.BANCO_QA_LOCAL_PERSIST;
if (localFixture) {
  assert.match(localUrl ?? "", /^http:\/\/127\.0\.0\.1:\d{2,5}$/);
  assert.ok(localPersist && resolve(localPersist).startsWith(`${resolve(tmpdir())}/bq-qa-local-`));
}
const base = localFixture ? localUrl : "https://banco-questoes-db-api.gustavoabreudias86.workers.dev";
const secret = process.env.BANCO_QUESTOES_API_SECRET;
if (!secret) throw new Error("Defina BANCO_QUESTOES_API_SECRET no terminal. Não envie o segredo ao chat.");
const childEnv = { ...process.env };
delete childEnv.BANCO_QUESTOES_API_SECRET;
const localCli = resolve(root, "node_modules/wrangler/bin/wrangler.js");
const command = existsSync(localCli) ? process.execPath : process.platform === "win32" ? "npx.cmd" : "npx";
const prefix = existsSync(localCli) ? [localCli] : ["--yes", "wrangler@4.92.0"];
const tag = `QA_CUTOVER_${randomUUID().replaceAll("-", "").slice(0, 12).toUpperCase()}`;
const journal = join(tmpdir(), `${tag}.json`);
const ids = { topics: [], subtopics: [], questions: [], imports: [], simulations: [], images: [] };
const tables = [
  "disciplines", "topics", "subtopics", "catalog_entities", "questions", "question_options",
  "base_texts", "attempts", "simulations", "simulation_questions", "question_review_marks",
  "question_transcription_audits", "imports", "import_candidates", "import_candidate_options",
  "import_base_texts", "media_assets", "technical_logs",
];

function saveJournal() {
  writeFileSync(journal, JSON.stringify({ tag, ids, bucket: config.r2_buckets[0].bucket_name }, null, 2), { mode: 0o600 });
}

function rows(sql) {
  let output;
  try {
    output = execFileSync(command, [...prefix, "d1", "execute", "DB",
      ...(localFixture ? ["--local", "--persist-to", localPersist] : ["--remote"]),
      "--config", configuration, "--json", "--command", sql],
      { cwd: dirname(configuration), env: childEnv, encoding: "utf8", timeout: 90_000, stdio: ["ignore", "pipe", "pipe"] });
    const result = JSON.parse(output);
    if (!Array.isArray(result) || !result.every((entry) => entry.success)) throw new Error("D1 não confirmou a operação.");
    return result.flatMap((entry) => entry.results ?? []);
  } catch {
    throw new Error("A operação D1 remota falhou. Confira o login do Wrangler e os IDs no diário de QA.");
  }
}

function counts() {
  const record = rows(`SELECT ${tables.map((table) => `(SELECT COUNT(*) FROM ${table}) AS ${table}`).join(", ")}`)[0];
  return Object.fromEntries(tables.map((table) => [table, Number(record?.[table])]));
}

function integrity() {
  return rows("PRAGMA foreign_key_check").length;
}

async function request(path, method = "GET", body) {
  const isForm = body instanceof FormData;
  const response = await fetch(`${base}/v1/${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${secret}`,
      origin: "https://qa.private.invalid", "sec-fetch-site": "same-origin",
      "x-banco-site-origin": "https://qa.private.invalid",
      ...(!isForm && body !== undefined ? { "content-type": "application/json" } : {}),
    },
    ...(body === undefined ? {} : { body: isForm ? body : JSON.stringify(body) }),
    signal: AbortSignal.timeout(45_000),
  });
  const result = response.headers.get("content-type")?.includes("application/json")
    ? await response.json() : await response.arrayBuffer();
  return { status: response.status, body: result };
}

async function expect(path, method = "GET", body, status = 200) {
  const result = await request(path, method, body);
  assert.equal(result.status, status, `${method} ${path}: HTTP ${result.status}, esperado ${status}`);
  return result.body;
}

function remember(kind, id) {
  assert.ok(Number.isSafeInteger(id) && id > 0, `ID de ${kind} inválido`);
  ids[kind].push(id);
  saveJournal();
  return id;
}

function checkBaseline(before) {
  assert.equal(before.disciplines, 5, "O D1 não tem exatamente cinco disciplinas.");
  for (const [table, count] of Object.entries(before)) {
    if (!new Set(["disciplines", "catalog_entities", "technical_logs"]).has(table)) {
      assert.equal(count, 0, `${table} não está vazio. Nenhum QA foi criado.`);
    }
  }
  assert.equal(integrity(), 0, "Foreign keys inválidas antes do QA.");
}

async function audit() {
  const result = await expect("media/audit");
  assert.equal(result.objectsWithoutMetadata, 0, "O bucket já contém objetos sem metadados.");
  assert.equal(result.metadataWithoutObject, 0, "O D1 já contém mídias sem objeto R2.");
  return result;
}

async function run() {
  const before = counts();
  checkBaseline(before);
  await audit();
  const meta = await expect("meta");
  const names = meta.disciplines.map(({ name }) => name).sort();
  assert.deepEqual(names, ["Língua Portuguesa", "Matemática", "Informática", "Direito Administrativo", "Legislação Local"].sort());
  const disciplineId = meta.disciplines.find((entry) => entry.name === "Matemática").id;
  initialCounts = before;
  saveJournal();
  console.log(`Iniciando QA identificado como ${tag}. O D1 de origem do Site não será acessado.`);

  const topic = await expect("settings/entities", "POST", { kind: "topic", name: `${tag} Assunto`, parentId: disciplineId }, 201);
  const topicId = remember("topics", topic.entity.id);
  const subtopic = await expect("settings/entities", "POST", { kind: "subtopic", name: `${tag} Subassunto`, parentId: topicId }, 201);
  const subtopicId = remember("subtopics", subtopic.entity.id);
  const options = [{ label: "A", content: "Certo", position: 0 }, { label: "B", content: "Errado", position: 1 }];
  const main = await expect("questions", "POST", {
    statement: `${tag} Questão principal`, disciplineId, topicId, subtopicId,
    options, answerKey: "A", comment: `${tag} Comentário`, commentOrigin: "Manual",
    commentReviewStatus: "Revisado", baseTextTitle: `${tag} Texto-base`, baseTextContent: `${tag} Conteúdo compartilhado`,
  }, 201);
  const mainId = remember("questions", main.question.id);
  assert.equal(main.question.options.length, 2);
  assert.ok(main.question.baseTextId);
  const shared = await expect("questions", "POST", {
    statement: `${tag} Questão compartilhada`, disciplineId, topicId, subtopicId, baseTextId: main.question.baseTextId,
    options, answerKey: "B", comment: `${tag} Segundo comentário`,
  }, 201);
  const sharedId = remember("questions", shared.question.id);
  assert.equal(shared.question.baseTextId, main.question.baseTextId);
  const changed = await expect(`questions/${mainId}`, "PATCH", {
    statement: `${tag} Questão principal editada`, disciplineId, topicId, subtopicId,
    options, answerKey: "A", comment: `${tag} Comentário editado`, commentOrigin: "Manual", commentReviewStatus: "Revisado",
    baseTextId: main.question.baseTextId, baseTextTitle: `${tag} Texto-base`,
    baseTextContent: `${tag} Conteúdo compartilhado`, status: "Ativa",
  });
  assert.equal(changed.question.comment, `${tag} Comentário editado`);
  assert.equal((await expect(`questions/${sharedId}`)).question.baseTextId, main.question.baseTextId);
  console.log("Entidades, duas questões, alternativas, edição, comentário e texto-base compartilhado: OK.");

  // A valid 1x1 PNG. The client never supplies an R2 object key.
  const png = Uint8Array.from(Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScL/nwAAAABJRU5ErkJggg==", "base64"));
  const form = new FormData();
  form.set("owner", "question"); form.set("id", String(mainId));
  form.set("altText", `${tag} Imagem temporária`);
  form.set("file", new File([png], `${tag}.png`, { type: "image/png" }));
  const upload = await expect("media", "POST", form, 201);
  const imageId = remember("images", upload.imageId);
  const listed = await expect(`media?owner=question&id=${mainId}`);
  assert.ok(listed.images.some((entry) => entry.id === imageId), "Metadado R2/D1 não encontrado.");
  const image = await expect(`media/${imageId}`);
  assert.deepEqual(new Uint8Array(image), png);
  await expect(`media/${imageId}`, "PATCH", { altText: `${tag} Descrição alterada`, sortOrder: 0 });
  await expect(`media/${imageId}`, "DELETE");
  await expect(`media/${imageId}`, "GET", undefined, 404);
  await audit();
  console.log("R2 gravar, D1 vincular, ler, editar descrição e remover: OK.");

  const study = await expect(`questions?random=1&batch=1&disciplineId=${disciplineId}&topicId=${topicId}&subtopicId=${subtopicId}&pageSize=2`);
  assert.equal(study.questions.length, 2);
  assert.ok(study.questions.every((q) => q.answerKey === undefined && q.comment === undefined));
  const attempt = await expect("attempts", "POST", { questionId: mainId, selectedOption: "A", confidence: "Seguro" }, 201);
  assert.equal(attempt.answerKey, "A");
  assert.equal(attempt.comment, `${tag} Comentário editado`);
  assert.ok((await expect("attempts")).attempts.some((entry) => entry.questionId === mainId));
  console.log("Resolver, resposta e Histórico: OK.");

  const simulation = await expect("simulations", "POST", {
    title: `${tag} Simulado`, allocations: [{ disciplineId, topicId, subtopicId, quantity: 1 }], filters: { sourceMode: "all" },
  }, 201);
  const simulationId = remember("simulations", simulation.simulationId);
  const detail = await expect(`simulations/${simulationId}`);
  assert.equal(detail.simulation.questions.length, 1);
  const item = detail.simulation.questions[0];
  await expect(`simulations/${simulationId}`, "PATCH", { action: "answer", simulationQuestionId: item.simulationQuestionId, selectedOption: "A", confidence: "Seguro" });
  assert.equal((await expect(`simulations/${simulationId}`)).simulation.questions[0].selectedOption, "A");
  await expect(`simulations/${simulationId}`, "PATCH", { action: "finish" });
  assert.equal((await expect(`simulations/${simulationId}`)).simulation.status, "Finalizado");
  console.log("Simulado, persistência da resposta, finalização e histórico: OK.");

  const text = `# QUESTÃO 1\nDISCIPLINA: Matemática\nASSUNTO: ${tag} Assunto\nSUBASSUNTO: ${tag} Subassunto\nENUNCIADO:\n${tag} Questão importada\nA) Certo\nB) Errado\nGABARITO: A\nCOMENTÁRIO: ${tag} Importação`;
  const imported = await expect("imports", "POST", { items: [{ name: `${tag}.txt`, type: "text/plain", text }] }, 201);
  const importId = remember("imports", imported.imports[0].id);
  const candidate = imported.imports[0].candidates[0];
  await expect(`import-candidates/${candidate.id}`, "PATCH", candidate);
  const confirmation = await expect(`imports/${importId}`, "PATCH", { action: "confirm", candidateIds: [candidate.id] });
  assert.equal(confirmation.results.length, 1);
  assert.ok((await expect("imports")).imports.some((entry) => entry.id === importId));
  const importedId = remember("questions", confirmation.results[0].questionId);
  const afterImport = await expect(`questions/${importedId}`);
  assert.equal(afterImport.question.options.length, 2);
  console.log("Importação, revisão e confirmação: OK.");

  await expect("questions/bulk", "PATCH", { ids: [importedId], action: "status", value: "Em revisão" });
  assert.equal((await expect(`questions/${importedId}`)).question.status, "Em revisão");
  assert.equal((await expect(`questions/${mainId}`)).question.status, "Ativa");
  await expect("questions/bulk", "PATCH", { ids: [importedId], action: "mark-review" });
  await expect("questions/bulk", "PATCH", { ids: [importedId], action: "unmark-review" });
  await expect("questions/bulk", "PATCH", { ids: [importedId], action: "delete" });
  await expect(`questions/${importedId}`, "GET", undefined, 404);
  await expect(`questions/${mainId}`, "DELETE", undefined, 409); // History must be preserved until deliberate cleanup.
  console.log("Lote limitado à seleção, exclusão segura e proteção de histórico: OK.");
  return before;
}

async function cleanup(before) {
  console.log(`Limpando somente os registros identificados por ${tag}...`);
  // Discover media by the exact marker, even if an upload succeeded but the
  // HTTP response was interrupted before its ID could be recorded locally.
  const media = rows(`SELECT m.id FROM media_assets m JOIN questions q ON q.id=m.question_id WHERE q.statement LIKE '${tag}%'`);
  for (const { id } of media) await expect(`media/${Number(id)}`, "DELETE");
  assert.equal(rows(`SELECT COUNT(*) AS count FROM media_assets m JOIN questions q ON q.id=m.question_id WHERE q.statement LIKE '${tag}%'`)[0].count, 0);

  // Each statement is scoped to records bearing this run's marker; none acts
  // on the old Site D1. Keep foreign keys enabled and respect dependency order.
  const topicIds = [...new Set([...ids.topics, ...rows(`SELECT id FROM topics WHERE name='${tag} Assunto'`).map(({ id }) => Number(id))])];
  const subtopicIds = [...new Set([...ids.subtopics, ...rows(`SELECT id FROM subtopics WHERE name='${tag} Subassunto'`).map(({ id }) => Number(id))])];
  const statements = [
    `DELETE FROM attempts WHERE question_id IN (SELECT id FROM questions WHERE statement LIKE '${tag}%')`,
    `DELETE FROM simulations WHERE title='${tag} Simulado'`,
    `DELETE FROM imports WHERE original_name='${tag}.txt'`,
    `DELETE FROM questions WHERE statement LIKE '${tag}%'`,
    `DELETE FROM subtopics WHERE name='${tag} Subassunto'`,
    `DELETE FROM topics WHERE name='${tag} Assunto'`,
    `DELETE FROM base_texts WHERE title='${tag} Texto-base'`,
    ...[...topicIds.map((id) => `{"kind":"topic","id":${id}}`),
      ...subtopicIds.map((id) => `{"kind":"subtopic","id":${id}}`)]
      .map((metadata) => `DELETE FROM technical_logs WHERE category='Configuração' AND metadata='${metadata}'`),
  ];
  for (const statement of statements) rows(statement);
  const after = counts();
  assert.deepEqual(after, before, "As contagens não retornaram ao estado anterior. Consulte o diário de QA.");
  assert.equal(integrity(), 0, "Foreign keys inválidas após a limpeza.");
  await audit();
  rmSync(journal, { force: true });
  console.log(`LIMPEZA: OK — D1 inicial restaurado, foreign_key_check=0, auditoria R2=0/0. ${tag}`);
  console.log(JSON.stringify({ disciplines: after.disciplines, topics: after.topics, subtopics: after.subtopics,
    questions: after.questions, question_options: after.question_options, attempts: after.attempts,
    simulations: after.simulations, imports: after.imports, import_candidates: after.import_candidates,
    media_assets: after.media_assets }, null, 2));
}

let initialCounts;
let failure;
try {
  await run();
} catch (error) {
  failure = error;
  console.error(`QA FALHOU: ${error.message}`);
} finally {
  if (initialCounts) {
    try {
      // A failure may occur after a write but before the HTTP response returns.
      // Cleanup discovers this run's records by the unique QA marker as well.
      await cleanup(initialCounts);
    } catch (error) {
      failure ??= error;
      console.error(`LIMPEZA NÃO CONFIRMADA: ${error.message}. Diário: ${journal}`);
    }
  }
}
if (failure) process.exitCode = 1;
else console.log(localFixture
  ? "RESULTADO: OK — QA local com escrita e limpeza comprovados."
  : "RESULTADO: OK — QA remoto com escrita e limpeza comprovados.");
