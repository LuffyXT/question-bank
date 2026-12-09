/* eslint-disable @typescript-eslint/no-explicit-any -- the local workspace JSON payloads are inspected loosely here. */
import assert from "node:assert/strict";
import test from "node:test";

import { createDemoClient, installDemoInterceptor, isLocalApiRequest, type DemoClient } from "../lib/demo/client.ts";
import { createDemoState } from "../lib/demo/state.ts";
import { createMemoryStorage, openDemoStorage, type DemoStorage } from "../lib/demo/storage.ts";

// Workspace demo local (navegador): o mesmo lib/demo/workspace.ts do servidor, mas
// sobre o armazenamento do visitante. Aqui o IndexedDB é trocado pelo backend em
// memória, que tem a mesma interface (DemoStorage).

const SITE = "https://banco.example";
const NOW = Date.UTC(2026, 11, 8, 12, 0, 0);
const PNG = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52, 0, 0, 0, 1, 0, 0, 0, 1, 8, 6, 0, 0, 0, 0x1f, 0x15, 0xc4, 0x89]);

function workspace(storage: DemoStorage = createMemoryStorage(), locale: "en" | "pt-BR" = "en") {
  let clock = NOW;
  const client = createDemoClient({ storage, now: () => (clock += 1000), locale: () => locale });
  const call = async (path: string, init: RequestInit & { json?: unknown } = {}) => {
    const { json, ...rest } = init;
    const request = new Request(`${SITE}${path}`, json === undefined ? rest : { ...rest, headers: { "content-type": "application/json" }, body: JSON.stringify(json) });
    const response = await client.handle(request);
    const type = response.headers.get("content-type") ?? "";
    return { status: response.status, body: type.includes("json") ? await response.json() as Record<string, any> : null, response };
  };
  return { client, call, storage };
}

const PORTUGUESE = /[ãõçÃÕÇ]|\b(não|questão|questões|disciplina|tentativa|excluíd|removid|cadastro)\b/i;

async function newQuestion(call: ReturnType<typeof workspace>["call"], overrides: Record<string, unknown> = {}) {
  const meta = (await call("/api/meta")).body!;
  const discipline = meta.disciplines[0];
  return call("/api/questions", {
    method: "POST",
    json: {
      statement: "What is the time complexity of binary search on a sorted array of n elements?",
      disciplineId: discipline.id, answerKey: "B", difficulty: "Média",
      options: [{ label: "A", content: "O(n)" }, { label: "B", content: "O(log n)" }, { label: "C", content: "O(n log n)" }, { label: "D", content: "O(1)" }],
      comment: "Each step halves the search interval.", commentOrigin: "Manual", commentReviewStatus: "Revisado", sourceType: "Manual", year: "2026",
      ...overrides,
    },
  });
}

test("Workspace local: primeira visita semeia o acervo inicial, igual ao do servidor", async () => {
  const { call, storage } = workspace();
  assert.equal(await storage.loadState(), null);
  const bank = (await call("/api/questions?page=1&pageSize=50")).body!;
  assert.equal(bank.total, 15);
  const saved = await storage.loadState() as ReturnType<typeof createDemoState>;
  assert.equal(saved.questions.length, 15);
  assert.equal(saved.attempts.length, createDemoState(NOW).attempts.length);
});

test("Workspace local: Prática grava a tentativa e atualiza Dashboard, Histórico, Estatísticas, Caderno e Revisão", async () => {
  const { call } = workspace();
  const before = {
    dashboard: (await call("/api/dashboard")).body!,
    history: (await call("/api/attempts?limit=250")).body!.total as number,
    statistics: (await call("/api/statistics?period=all")).body!,
  };
  const answer = await call("/api/attempts", { method: "POST", json: { questionId: 103, selectedOption: "A", confidence: "Seguro", sessionType: "Estudo" } });
  assert.equal(answer.status, 201);
  assert.equal(answer.body!.attempt.result, "ERRO");
  assert.equal(answer.body!.persisted, undefined, "the local workspace stores the attempt");
  const history = (await call("/api/attempts?limit=250")).body!;
  assert.equal(history.total, before.history + 1);
  assert.equal(history.attempts[0].questionId, 103);
  const dashboard = (await call("/api/dashboard")).body!;
  assert.notDeepEqual(dashboard, before.dashboard);
  const statistics = (await call("/api/statistics?period=all")).body!;
  assert.equal(statistics.summary.considered, before.statistics.summary.considered + 1);
  assert.equal(statistics.summary.errors, before.statistics.summary.errors + 1);
  const notebook = (await call("/api/questions?notebook=1&page=1&pageSize=50")).body!;
  assert.ok(notebook.questions.some((question: any) => question.id === 103), "a wrong answer goes to the error notebook");
  const review = (await call("/api/review")).body!;
  assert.ok(review.items.some((item: any) => item.questionId === 103 || item.id === 103), "and to the recommended review");
  const detail = (await call("/api/questions/103")).body!.question;
  assert.equal(detail.attemptCount, createDemoState(NOW).attempts.filter((attempt) => attempt.questionId === 103).length + 1);
});

test("Workspace local: CRUD de questões (criar, editar com regrade, duplicar, excluir com impacto)", async () => {
  const { call } = workspace();
  const created = await newQuestion(call);
  assert.equal(created.status, 201);
  const id = created.body!.question.id as number;
  assert.ok(id > 115);
  assert.equal((await call("/api/questions?page=1&pageSize=50")).body!.total, 16);
  assert.equal((await call(`/api/questions?q=%23${id}&page=1&pageSize=50`)).body!.questions[0].id, id);
  assert.equal((await call("/api/questions?q=binary%20search&page=1&pageSize=50")).body!.questions[0].id, id);

  assert.equal((await call("/api/attempts", { method: "POST", json: { questionId: id, selectedOption: "C", confidence: "Seguro" } })).body!.attempt.result, "ERRO");
  const edited = await call(`/api/questions/${id}`, {
    method: "PATCH",
    json: { ...created.body!.question, answerKey: "C", options: created.body!.question.options, year: "2025" },
  });
  assert.equal(edited.status, 200);
  assert.equal(edited.body!.answerKeyChanged, true);
  assert.equal(edited.body!.recalculatedAttempts, 1);
  assert.equal(edited.body!.question.year, 2025);
  const regraded = (await call("/api/attempts?limit=250")).body!.attempts.find((attempt: any) => attempt.questionId === id);
  assert.equal(regraded.result, "ACERTO");

  const copy = await newQuestion(call, { statement: `${created.body!.question.statement} (copy)` });
  assert.equal(copy.status, 201);
  assert.notEqual(copy.body!.question.id, id);

  const blocked = await call(`/api/questions/${id}`, { method: "DELETE" });
  assert.equal(blocked.status, 409, "history requires a permanent deletion");
  assert.ok(blocked.body!.impact.dependencies.some((entry: any) => entry.label === "Attempts" || entry.count === 1));
  const impact = (await call(`/api/questions/${id}?impact=1`)).body!.impact;
  assert.equal(impact.requiresPermanent, true);
  const deleted = await call(`/api/questions/${id}?permanent=1`, { method: "DELETE" });
  assert.equal(deleted.status, 200);
  assert.equal(deleted.body!.deletedAttempts, 1);
  assert.equal(deleted.body!.message, `Question #${id} permanently deleted.`);
  assert.equal((await call(`/api/questions/${id}`)).status, 404);
  assert.equal((await call("/api/questions?page=1&pageSize=50")).body!.total, 16);

  const invalid = await newQuestion(call, { answerKey: "Z" });
  assert.equal(invalid.status, 400);
  assert.doesNotMatch(invalid.body!.error, PORTUGUESE, "server messages are translated in English");
});

test("Workspace local: Configurações (8 cadastros), textos-base, revisão e limpeza do histórico", async () => {
  const { call } = workspace();
  const settings = (await call("/api/settings/entities")).body!;
  const discipline = settings.entities.find((entry: any) => entry.kind === "discipline");
  for (const kind of ["board", "organization", "contest", "role", "difficulty"]) {
    const made = await call("/api/settings/entities", { method: "POST", json: { kind, name: `Local ${kind} entry` } });
    assert.equal(made.status, 201, kind);
    const renamed = await call("/api/settings/entities", { method: "PATCH", json: { kind, id: made.body!.entity.id, action: "update", name: `Renamed ${kind}` } });
    assert.equal(renamed.status, 200, kind);
    assert.equal(renamed.body!.message, "Entry updated.");
    const removed = await call(`/api/settings/entities?kind=${kind}&id=${made.body!.entity.id}`, { method: "DELETE" });
    assert.equal(removed.status, 200, kind);
  }
  const subject = await call("/api/settings/entities", { method: "POST", json: { kind: "discipline", name: "Linear Algebra" } });
  assert.equal(subject.status, 201);
  const topic = await call("/api/settings/entities", { method: "POST", json: { kind: "topic", name: "Eigenvalues", parentId: subject.body!.entity.id } });
  const subtopic = await call("/api/settings/entities", { method: "POST", json: { kind: "subtopic", name: "Spectral theorem", parentId: topic.body!.entity.id } });
  assert.equal(subtopic.status, 201);
  assert.equal((await call("/api/settings/entities", { method: "POST", json: { kind: "discipline", name: "linear algebra" } })).status, 409);
  const meta = (await call("/api/meta")).body!;
  assert.ok(meta.disciplines.some((entry: any) => entry.name === "Linear Algebra"));
  const topicImpact = (await call(`/api/settings/entities?impact=1&kind=topic&id=${topic.body!.entity.id}`)).body!.impact;
  assert.equal(topicImpact.preservesQuestions, true);
  assert.equal((await call(`/api/settings/entities?kind=discipline&id=${discipline.id}`, { method: "DELETE" })).status, 409, "a subject in use needs confirmation");

  const passages = (await call("/api/base-texts?page=1&pageSize=20")).body!;
  const passage = passages.baseTexts[0];
  assert.ok(passage, "seeded passages are listed");
  const updated = await call("/api/base-texts", { method: "PATCH", json: { id: passage.id, title: "Edited passage title" } });
  assert.equal(updated.status, 200);
  assert.equal(updated.body!.title, "Edited passage title");
  const removedPassage = await call(`/api/base-texts?id=${passage.id}`, { method: "DELETE" });
  assert.equal(removedPassage.status, 200);
  assert.ok(removedPassage.body!.unlinkedQuestions >= 1);

  assert.equal((await call("/api/review", { method: "POST", json: { questionId: 101, marked: true } })).status, 201);
  assert.equal((await call("/api/questions/101")).body!.question.manualReview, true);
  assert.equal((await call("/api/review", { method: "POST", json: { questionId: 101, marked: false } })).body!.marked, false);

  const total = (await call("/api/attempts?limit=250")).body!.total as number;
  assert.equal((await call("/api/attempts", { method: "DELETE", json: { mode: "all", expectedCount: total + 1 } })).status, 409);
  const cleared = await call("/api/attempts", { method: "DELETE", json: { mode: "all", expectedCount: total } });
  assert.equal(cleared.status, 200);
  assert.equal(cleared.body!.affected, total);
  assert.equal((await call("/api/attempts?limit=250")).body!.total, 0);
});

test("Workspace local: imagens enviadas ficam no armazenamento local (upload, binário, descrição, ordem, exclusão)", async () => {
  const { call, storage } = workspace();
  const upload = async (name: string) => {
    const form = new FormData();
    form.set("owner", "question"); form.set("id", "101"); form.set("altText", `Figure ${name}`);
    form.set("file", new File([PNG], `${name}.png`, { type: "image/png" }));
    return call("/api/media", { method: "POST", body: form });
  };
  const first = await upload("one"), second = await upload("two");
  assert.equal(first.status, 201);
  const imageId = first.body!.imageId as number;
  assert.ok(await storage.blobs.get(imageId), "the Blob is stored locally");
  const binary = await call(`/api/media/${imageId}`);
  assert.equal(binary.status, 200);
  assert.equal(binary.response.headers.get("content-type"), "image/png");
  assert.equal(binary.response.headers.get("x-content-type-options"), "nosniff");
  assert.deepEqual(new Uint8Array(await binary.response.arrayBuffer()), PNG);
  const list = (await call("/api/media?owner=question&id=101")).body!.images;
  assert.deepEqual(list.map((image: any) => image.id), [imageId, second.body!.imageId]);
  assert.equal((await call(`/api/media/${imageId}`, { method: "PATCH", json: { altText: "New description" } })).status, 200);
  assert.equal((await call("/api/media/order", { method: "POST", json: { owner: "question", id: 101, ids: [second.body!.imageId, imageId] } })).status, 200);
  const reordered = (await call("/api/questions/101")).body!.question.images;
  assert.deepEqual(reordered.map((image: any) => image.id), [second.body!.imageId, imageId]);
  assert.equal(reordered[1].altText, "New description");
  const rejected = new FormData();
  rejected.set("owner", "question"); rejected.set("id", "101"); rejected.set("file", new File(["<script>"], "x.png", { type: "image/png" }));
  assert.equal((await call("/api/media", { method: "POST", body: rejected })).status, 400);
  assert.equal((await call(`/api/media/${imageId}`, { method: "DELETE" })).status, 200);
  assert.equal(await storage.blobs.get(imageId), null, "deleting the image deletes the Blob");
  assert.equal((await call(`/api/media/${imageId}`)).status, 404);
  const builtIn = await call("/api/media/9003");
  assert.equal(builtIn.response.headers.get("content-type"), "image/svg+xml");
});

test("Workspace local: simulado de ponta a ponta (criar, responder, finalizar com métricas, excluir)", async () => {
  const { call } = workspace();
  const historyBefore = (await call("/api/attempts?limit=250")).body!.total as number;
  const meta = (await call("/api/meta")).body!;
  const created = await call("/api/simulations", {
    method: "POST",
    json: { mode: "automatic", quantity: 4, disciplineIds: meta.disciplines.map((entry: any) => entry.id), title: "Local mock exam", timerMode: "Crescente", filters: {} },
  });
  assert.equal(created.status, 201);
  const id = created.body!.simulationId as number;
  assert.equal(created.body!.totalQuestions, 4);
  const list = (await call("/api/simulations")).body!.simulations;
  assert.equal(list[0].id, id);
  let detail = (await call(`/api/simulations/${id}`)).body!.simulation;
  assert.equal(detail.status, "Em andamento");
  assert.ok(detail.questions.every((item: any) => item.answerKey === undefined || item.answerKey === null), "the key stays hidden until the end");
  const [first, second] = detail.questions;
  const full = (await call(`/api/questions/${first.id}`)).body!.question;
  const answered = await call(`/api/simulations/${id}`, { method: "PATCH", json: { action: "answer", simulationQuestionId: first.simulationQuestionId, selectedOption: full.answerKey, confidence: "Seguro", position: 1 } });
  assert.equal(answered.status, 200);
  await call(`/api/simulations/${id}`, { method: "PATCH", json: { action: "answer", simulationQuestionId: second.simulationQuestionId, selectedOption: null, position: 1 } });
  const finished = await call(`/api/simulations/${id}`, { method: "PATCH", json: { action: "finish" } });
  assert.equal(finished.status, 200);
  detail = finished.body!.simulation;
  assert.equal(detail.status, "Finalizado");
  assert.equal(detail.correctCount, 1);
  assert.equal(detail.blankCount, 3);
  assert.equal(detail.grossPercent, 25);
  assert.ok(detail.questions.every((item: any) => item.answerKey), "and is revealed after finishing");
  assert.equal((await call(`/api/simulations/${id}`, { method: "PATCH", json: { action: "answer", simulationQuestionId: first.simulationQuestionId, selectedOption: "A" } })).status, 409);
  assert.equal((await call("/api/attempts?limit=250")).body!.total, historyBefore + 4, "a finished mock exam enters the history");
  assert.equal((await call(`/api/simulations/${id}`, { method: "DELETE" })).status, 400, "deleting needs permanent=1");
  assert.equal((await call(`/api/simulations/${id}?impact=1`)).body!.impact.requiresPermanent, true);
  assert.equal((await call(`/api/simulations/${id}?permanent=1`, { method: "DELETE" })).body!.deleted, true);
  assert.equal((await call("/api/attempts?limit=250")).body!.total, historyBefore);
  assert.equal((await call(`/api/simulations/${id}`)).status, 404);
});

test("Workspace local: importação de texto vira candidatas e, revisadas, questões do workspace", async () => {
  const { call } = workspace();
  const text = [
    "QUESTÃO 1",
    "Which data structure gives O(1) average lookup by key?",
    "A) Linked list",
    "B) Hash table",
    "C) Binary heap",
    "D) Stack",
    "GABARITO: B",
  ].join("\n");
  const created = await call("/api/imports", { method: "POST", json: { items: [{ text, notes: "local" }] } });
  assert.equal(created.status, 201);
  const imported = created.body!.imports[0];
  assert.equal(imported.detectedQuestionCount, 1);
  const candidate = imported.candidates[0];
  assert.equal(candidate.answerKey, "B");
  assert.equal((await call("/api/imports")).body!.imports[0].id, imported.id);
  const meta = (await call("/api/meta")).body!;
  const reviewed = await call(`/api/import-candidates/${candidate.id}`, {
    method: "PATCH",
    json: { ...candidate, action: "review", disciplineId: meta.disciplines[0].id, topicName: "", subtopic: "", board: "", organization: "", contest: "", role: "", difficulty: "", year: "", duplicateDecision: candidate.duplicateQuestionIds.length ? "manter" : null },
  });
  assert.equal(reviewed.status, 200, JSON.stringify(reviewed.body));
  assert.equal(reviewed.body!.state, "Revisada");
  const confirmed = await call(`/api/imports/${imported.id}`, { method: "PATCH", json: { action: "confirm", candidateIds: [candidate.id] } });
  assert.equal(confirmed.status, 200, JSON.stringify(confirmed.body));
  const questionId = confirmed.body!.results[0].questionId as number;
  assert.equal(confirmed.body!.import.status, "Importado");
  const question = (await call(`/api/questions/${questionId}`)).body!.question;
  assert.equal(question.answerKey, "B");
  assert.equal((await call("/api/questions?page=1&pageSize=50")).body!.total, 16);
});

test("Workspace local: persiste ao reabrir o armazenamento; outro navegador começa limpo; Reset restaura", async () => {
  const shared = createMemoryStorage();
  const tabA = workspace(shared);
  const created = await newQuestion(tabA.call);
  await tabA.call("/api/attempts", { method: "POST", json: { questionId: 101, selectedOption: "A", confidence: "Seguro" } });
  const historyA = (await tabA.call("/api/attempts?limit=250")).body!.total;

  const reopened = workspace(shared);
  assert.equal((await reopened.call(`/api/questions/${created.body!.question.id}`)).status, 200, "same browser: the change is restored");
  assert.equal((await reopened.call("/api/attempts?limit=250")).body!.total, historyA);

  const otherBrowser = workspace(createMemoryStorage());
  assert.equal((await otherBrowser.call("/api/questions?page=1&pageSize=50")).body!.total, 15, "another browser sees the clean seed");
  assert.equal((await otherBrowser.call(`/api/questions/${created.body!.question.id}`)).status, 404);

  await reopened.client.reset();
  assert.equal((await tabA.call("/api/questions?page=1&pageSize=50")).body!.total, 15, "reset brings the initial state back");
  assert.equal((await tabA.call("/api/attempts?limit=250")).body!.total, createDemoState(NOW).attempts.length);
});

test("Workspace local: estado de versão desconhecida ou corrompido é ressemeado", async () => {
  const storage = createMemoryStorage();
  await storage.saveState({ version: 999, questions: "broken" });
  const { call } = workspace(storage);
  assert.equal((await call("/api/questions?page=1&pageSize=50")).body!.total, 15);
});

test("Workspace local: escritas simultâneas na mesma aba são serializadas (nada se perde)", async () => {
  const { call } = workspace();
  const before = (await call("/api/attempts?limit=250")).body!.total as number;
  await Promise.all(Array.from({ length: 6 }, () => call("/api/attempts", { method: "POST", json: { questionId: 102, selectedOption: "A", confidence: "Chute" } })));
  assert.equal((await call("/api/attempts?limit=250")).body!.total, before + 6);
});

test("Workspace local: mensagens em pt-BR quando o idioma ativo é português", async () => {
  const { call } = workspace(createMemoryStorage(), "pt-BR");
  const missing = await call("/api/questions/9999");
  assert.equal(missing.body!.error, "Questão não encontrada.");
});

test("Interceptador: só /api/* da própria origem; data:, blob:, outras origens e páginas passam direto", async () => {
  const location = { href: `${SITE}/practice`, origin: SITE };
  assert.equal(isLocalApiRequest("/api/questions", location), true);
  assert.equal(isLocalApiRequest(`${SITE}/api/meta`, location), true);
  assert.equal(isLocalApiRequest(new URL(`${SITE}/api/media/1`), location), true);
  assert.equal(isLocalApiRequest(new Request(`${SITE}/api/dashboard`), location), true);
  for (const outside of ["/practice", "/auth/logout", "data:image/png;base64,AAAA", "blob:https://banco.example/123", "https://other.example/api/questions", "/apiary"]) {
    assert.equal(isLocalApiRequest(outside, location), false, outside);
  }

  const network: string[] = [];
  const host = { fetch: (async (input: RequestInfo | URL) => { network.push(String(input instanceof Request ? input.url : input)); return new Response("network"); }) as typeof fetch, location };
  const handled: string[] = [];
  const client: DemoClient = { handle: async (request) => { handled.push(`${request.method} ${new URL(request.url).pathname}`); return Response.json({ ok: true }); }, reset: async () => {} };
  const uninstall = installDemoInterceptor(client, host);
  await host.fetch("/api/questions?page=1");
  await host.fetch("/api/attempts", { method: "POST", body: "{}" });
  await host.fetch("data:image/png;base64,AAAA");
  await host.fetch("https://other.example/api/questions");
  assert.deepEqual(handled, ["GET /api/questions", "POST /api/attempts"]);
  assert.deepEqual(network, ["data:image/png;base64,AAAA", "https://other.example/api/questions"]);
  uninstall();
  await host.fetch("/api/meta");
  assert.equal(network.at(-1), "/api/meta", "after uninstall everything goes to the network again");
});

test("Armazenamento: sem IndexedDB (ou se abrir falhar) cai para memória", async () => {
  assert.equal((await openDemoStorage(undefined)).kind, "memory");
  const broken = { open: () => { throw new Error("blocked"); } } as unknown as IDBFactory;
  assert.equal((await openDemoStorage(broken)).kind, "memory");
});

test("Workspace local: histórico de tentativas separa não respondidas e já respondidas, como o Worker", async () => {
  const { call } = workspace();
  const count = async (history: string) => (await call(`/api/questions?count=1${history ? `&history=${history}` : ""}`)).body!.total as number;
  const all = await count(""), unanswered = await count("unanswered"), answered = await count("answered");
  assert.equal(await count("all"), all);
  assert.ok(unanswered > 0 && answered > 0, "the dataset has both kinds");
  assert.equal(unanswered + answered, all);
  const answeredIds = new Set(createDemoState(NOW).attempts.map((attempt) => attempt.questionId));
  assert.equal(answered, answeredIds.size);
  const list = (await call("/api/questions?history=unanswered&pageSize=100")).body!.questions as Array<{ id: number }>;
  assert.ok(list.every((question) => !answeredIds.has(question.id)));
  const target = list[0].id;
  const full = (await call(`/api/questions/${target}`)).body!.question;
  assert.equal((await call("/api/attempts", { method: "POST", json: { questionId: target, selectedOption: full.options[0].label, confidence: "Seguro", sessionType: "Estudo" } })).status, 201);
  assert.equal(await count("unanswered"), unanswered - 1, "an answered question leaves the unanswered filter");
  assert.equal(await count("answered"), answered + 1);
  const invalid = await call("/api/questions?history=never");
  assert.equal(invalid.status, 400);
  assert.equal(invalid.body!.error, "Invalid attempt history filter.");
});

test("Workspace local: simulado com answeredOnly sorteia só questões já respondidas e recusa os dois filtros juntos", async () => {
  const { call } = workspace();
  const meta = (await call("/api/meta")).body!;
  const answeredIds = new Set(createDemoState(NOW).attempts.map((attempt) => attempt.questionId));
  const both = await call("/api/simulations", { method: "POST", json: { mode: "automatic", quantity: 2, disciplineIds: [], filters: { neverAnswered: true, answeredOnly: true } } });
  assert.equal(both.status, 400);
  assert.equal(both.body!.error, "Choose only one attempt history filter.");
  const discipline = meta.disciplines.find((entry: any) => [...answeredIds].some((id) => createDemoState(NOW).questions.find((row) => row.id === id)?.disciplineId === entry.id));
  const created = await call("/api/simulations", { method: "POST", json: { mode: "automatic", quantity: 1, disciplineIds: [discipline.id], filters: { sourceMode: "all", answeredOnly: true } } });
  assert.equal(created.status, 201);
  const detail = (await call(`/api/simulations/${created.body!.simulationId}`)).body!.simulation;
  assert.equal(detail.questions.length, 1);
  assert.ok(detail.questions.every((item: any) => answeredIds.has(item.id)));
});

test("Workspace local: fila longa (ids) e vistas (exclude) servem a última questão, como o Worker", async () => {
  const { call } = workspace();
  const all = ((await call("/api/questions?pageSize=100")).body!.questions as Array<{ id: number; status: string; answerKey: string | null }>)
    .filter((question) => question.status === "Ativa").map((question) => question.id);
  const queue = [...all, ...Array.from({ length: 100 - all.length }, (_, index) => 9000 + index)];
  assert.equal(queue.length, 100);
  const last = await call(`/api/questions?random=1&ids=${queue.join(",")}&exclude=${all.slice(0, -1).join(",")}`);
  assert.equal(last.status, 200);
  assert.equal(last.body!.question.id, all.at(-1));
});

test("Workspace local: importação recusa mais de 40 questões por requisição antes de gravar, como o Worker", async () => {
  const { call } = workspace(createMemoryStorage(), "pt-BR");
  const question = (n: number) => `# QUESTÃO ${n}\nDISCIPLINA: Algorithms\nEnunciado local ${n}\nA) Sim\nB) Não\nGABARITO: A`;
  const text = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => question(from + i)).join("\n\n");
  const before = ((await call("/api/imports")).body!.imports as unknown[]).length;
  const over = await call("/api/imports", { method: "POST", json: { items: [{ name: "a.txt", text: text(1, 30) }, { name: "b.txt", text: text(31, 41) }] } });
  assert.equal(over.status, 400);
  assert.match(String(over.body!.error), /^Este lote tem 41 questões; envie no máximo 40 por vez\./);
  assert.equal(((await call("/api/imports")).body!.imports as unknown[]).length, before);
  const staged = await call("/api/imports", { method: "POST", json: { items: [{ name: "c.txt", text: text(1, 40) }] } });
  assert.equal(staged.status, 201);
  assert.equal((staged.body!.imports as Array<{ candidates: unknown[] }>)[0].candidates.length, 40);
});
