/* eslint-disable @typescript-eslint/no-explicit-any -- the demo API JSON payloads are inspected loosely here. */
import assert from "node:assert/strict";
import test from "node:test";
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { JSDOM } from "jsdom";
import { DEMO_MESSAGES, handleDemoRequest } from "../lib/demo/handler.ts";
import {
  buildDemoDataset, DEMO_BASE_TEXTS, DEMO_CATALOG, DEMO_DISCIPLINES, DEMO_QUESTION_SEEDS, DEMO_SIMULATION_TITLE,
  DEMO_SUBTOPICS, DEMO_TOPICS,
} from "../lib/demo/dataset.ts";
import { DEMO_GRAPH_EDGES, DEMO_MEDIA } from "../lib/demo/media.ts";
import { calculateMetrics } from "../lib/study-metrics.ts";
import { createUiLoader } from "./helpers/ui-module.ts";

const SITE = "https://banco-questoes.example.workers.dev";
const NOW = Date.UTC(2026, 11, 8, 15, 0, 0);
const data = buildDemoDataset(NOW);

async function call(path: string, init: RequestInit = {}, locale: "en" | "pt-BR" = "en") {
  const response = await handleDemoRequest(new Request(`${SITE}${path}`, init), locale, NOW);
  const type = response.headers.get("content-type") ?? "";
  return { response, body: type.includes("json") ? await response.json() as Record<string, any> : null };
}
const seed = (id: number) => DEMO_QUESTION_SEEDS.find((entry) => entry.id === id)!;
const keyText = (id: number) => seed(id).options.find(([label]) => label === seed(id).answerKey)![1];

// ------------------------------------------------------------ dataset integrity

test("Demo: 15 questões nas 4 disciplinas pedidas, com gabarito existente e alternativas A–E", () => {
  assert.equal(DEMO_QUESTION_SEEDS.length, 15);
  const perDiscipline = Object.fromEntries(DEMO_DISCIPLINES.map((d) => [d.name, DEMO_QUESTION_SEEDS.filter((q) => q.disciplineId === d.id).length]));
  assert.deepEqual(perDiscipline, { "Algorithms & Data Structures": 4, Calculus: 4, "Discrete Mathematics": 4, Physics: 3 });
  for (const question of DEMO_QUESTION_SEEDS) {
    const labels = question.options.map(([label]) => label);
    assert.deepEqual(labels, ["A", "B", "C", "D", "E"], `${question.id}`);
    assert.ok(labels.includes(question.answerKey), `${question.id} answerKey`);
    assert.equal(new Set(question.options.map(([, content]) => content)).size, 5, `${question.id} distinct options`);
    assert.match(question.comment, new RegExp(`^Answer: ${question.answerKey}\\.`), `${question.id} comment states the key`);
    assert.match(question.comment, /Why the (distractors fail|other statements are false)/, `${question.id} explains distractors`);
  }
  assert.equal(new Set(DEMO_QUESTION_SEEDS.map((q) => q.id)).size, 15);
});

test("Demo: hierarquia, cadastros e anos consistentes", () => {
  for (const question of DEMO_QUESTION_SEEDS) {
    const topic = DEMO_TOPICS.find((t) => t.id === question.topicId)!;
    const subtopic = DEMO_SUBTOPICS.find((s) => s.id === question.subtopicId)!;
    assert.equal(topic.disciplineId, question.disciplineId, `${question.id} topic`);
    assert.equal(subtopic.topicId, question.topicId, `${question.id} subtopic`);
    for (const [kind, id] of [["board", question.boardId], ["organization", question.organizationId], ["contest", question.contestId], ["role", question.roleId], ["difficulty", question.difficultyId]] as const)
      assert.ok(DEMO_CATALOG.some((entity) => entity.kind === kind && entity.id === id), `${question.id} ${kind}`);
    assert.ok(question.year >= 2023 && question.year <= 2026);
    if (question.baseTextId) assert.ok(DEMO_BASE_TEXTS.some((text) => text.id === question.baseTextId));
  }
  assert.deepEqual(DEMO_CATALOG.filter((e) => e.kind === "difficulty").map((e) => e.name), ["Easy", "Medium", "Hard"]);
  assert.deepEqual(DEMO_BASE_TEXTS.map((text) => DEMO_QUESTION_SEEDS.filter((q) => q.baseTextId === text.id).map((q) => q.disciplineId)), [[1, 1], [4, 4]]);
  assert.deepEqual(data.questions.filter((q) => q.status === "Em revisão").map((q) => q.id), [111]);
});

test("Demo: mídia existe, pertence a donos reais e cobre questões e textos-base", () => {
  for (const item of DEMO_MEDIA) {
    if (item.owner === "question") assert.ok(DEMO_QUESTION_SEEDS.some((q) => q.id === item.ownerId), `${item.id}`);
    else assert.ok(DEMO_BASE_TEXTS.some((text) => text.id === item.ownerId), `${item.id}`);
    assert.ok(item.altText.length > 60, `${item.id} descriptive alt text`);
    const document = new JSDOM(item.svg, { contentType: "image/svg+xml" }).window.document;
    assert.equal(document.documentElement.nodeName, "svg", `${item.id} well-formed SVG`);
    assert.equal(document.querySelector("script, foreignObject"), null);
  }
  assert.ok(DEMO_MEDIA.filter((item) => item.owner === "question").length >= 2);
  assert.ok(DEMO_MEDIA.filter((item) => item.owner === "baseText").length >= 1);
  const q107 = data.questions.find((q) => q.id === 107)!, q113 = data.questions.find((q) => q.id === 113)!;
  assert.equal(q107.images?.length, 1);
  assert.equal(q113.baseTextImages?.length, 1);
});

// The dataset is read by STEM faculty: every key is recomputed here from first principles.
test("Demo: exatidão — cada gabarito confere com o cálculo independente", () => {
  // 101: recursion tree of T(n) = 2T(n/2) + n log2 n grows like n log² n.
  const T = (n: number): number => (n === 1 ? 1 : 2 * T(n / 2) + n * Math.log2(n));
  const ratio = (n: number) => T(n) / (n * Math.log2(n) ** 2);
  assert.ok(Math.abs(ratio(2 ** 20) - ratio(2 ** 19)) < 0.01 && ratio(2 ** 20) > 0.45 && ratio(2 ** 20) < 0.6);
  assert.equal(keyText(101), "Θ(n log² n)");

  // 102: the procedure is a lower-bound search.
  const search = (A: number[], x: number) => { let lo = 0, hi = A.length; while (lo < hi) { const mid = lo + Math.floor((hi - lo) / 2); if (A[mid] < x) lo = mid + 1; else hi = mid; } return lo; };
  for (const [A, x, expected] of [[[1, 3, 3, 5], 3, 1], [[1, 3, 3, 5], 4, 3], [[1, 3], 9, 2], [[], 1, 0]] as const) assert.equal(search([...A], x), expected);
  assert.match(keyText(102), /smallest index i with A\[i\] ≥ x, or n/);

  // 103/104: Dijkstra (finalize on extraction) vs. the true distance on G.
  const vertices = ["S", "A", "B", "C", "T"];
  const dijkstra = () => {
    const dist: Record<string, number> = Object.fromEntries(vertices.map((v) => [v, Infinity])), done = new Set<string>();
    dist.S = 0;
    while (done.size < vertices.length) {
      const u = vertices.filter((v) => !done.has(v)).sort((a, b) => dist[a] - dist[b])[0];
      done.add(u);
      for (const [from, to, w] of DEMO_GRAPH_EDGES) if (from === u && !done.has(to) && dist[u] + w < dist[to]) dist[to] = dist[u] + w;
    }
    return dist;
  };
  const bellmanFord = () => {
    const dist: Record<string, number> = Object.fromEntries(vertices.map((v) => [v, Infinity])); dist.S = 0;
    for (let i = 0; i < vertices.length; i++) for (const [from, to, w] of DEMO_GRAPH_EDGES) if (dist[from] + w < dist[to]) dist[to] = dist[from] + w;
    return dist;
  };
  assert.equal(dijkstra().T, 7);
  assert.equal(bellmanFord().T, 6);
  assert.equal(keyText(103), "It reports 7, while dist(T) = 6.");
  const order = ["S", "B", "A", "C", "T"];
  for (const [from, to] of DEMO_GRAPH_EDGES) assert.ok(order.indexOf(from) < order.indexOf(to), `${from}->${to}`);
  assert.equal(keyText(104), "S, B, A, C, T; dist(T) = 6");

  // 105: limit, 106: FTC + chain rule, 107: improper integral, 108: optimization.
  const f105 = (x: number) => (Math.exp(x) - 1 - x) / (x * x);
  assert.ok(Math.abs(f105(1e-4) - 0.5) < 1e-3);
  assert.equal(keyText(105), "1/2");
  const F = (x: number) => { let sum = 0; const n = 20000, a = 1, b = x * x; for (let i = 0; i < n; i++) { const t = a + ((i + 0.5) * (b - a)) / n; sum += Math.sqrt(1 + t ** 3); } return (sum * (b - a)) / n; };
  assert.ok(Math.abs((F(2 + 1e-3) - F(2 - 1e-3)) / 2e-3 - 4 * Math.sqrt(65)) < 0.05);
  assert.equal(keyText(106), "4√65");
  // ∫ from 1 to R of x^(−2) dx by the midpoint rule on u = 1/x (dx = −du/u²): the integrand becomes 1, so the area is 1 − 1/R.
  const R = 1e6; let area = 0; const steps = 100000; for (let i = 0; i < steps; i++) { const x0 = 1 + ((R - 1) * i) / steps, x1 = 1 + ((R - 1) * (i + 1)) / steps; area += 1 / x0 - 1 / x1; }
  assert.ok(Math.abs(area - 1) < 1e-5);
  assert.match(keyText(107), /p > 1, and I\(2\) = 1\.$/);
  let best = { x: 0, v: 0 };
  for (let x = 0.001; x < 6; x += 0.001) { const v = x * (12 - 2 * x) ** 2; if (v > best.v) best = { x, v }; }
  assert.ok(Math.abs(best.x - 2) < 0.01 && Math.abs(best.v - 128) < 0.01);
  assert.equal(keyText(108), "x = 2 cm; V = 128 cm³");

  // 109: brute force, 110: modular exponentiation, 111: K5 edge bound and parity.
  let none = 0; for (let n = 1; n <= 1000; n++) if (n % 2 && n % 3 && n % 5) none++;
  assert.equal(none, 266);
  assert.equal(keyText(109), "266");
  let power = 1; for (let i = 0; i < 100; i++) power = (power * 3) % 7;
  assert.equal(power, 4);
  assert.equal(keyText(110), "4");
  assert.ok(10 > 3 * 5 - 6 && (7 * 3) % 2 === 1);
  assert.match(keyText(111), /two distinct vertices of the same degree/);

  // 113–115: physics with the passage's numbers.
  const g = 9.8, m = 2.0, mu = 0.2, d = 5.0, sin = 0.5, cos = 0.866;
  const a = g * (sin - mu * cos), v = Math.sqrt(2 * a * d);
  assert.equal(v.toFixed(1), "5.7");
  assert.equal(keyText(113), "5.7 m/s");
  const friction = mu * m * g * cos * d;
  assert.ok(Math.abs(m * g * d * sin - (0.5 * m * v * v + friction)) < 1e-9, "energy balance");
  assert.equal((friction / (m * 900)).toExponential(1), "9.4e-3");
  assert.equal(keyText(114), "9.4 × 10⁻³ K");
  const tau = 2.0e3 * 50e-6;
  assert.equal(tau, 0.1);
  assert.equal((12 * (1 - Math.exp(-0.1 / tau))).toFixed(1), "7.6");
  assert.equal(keyText(115), "7.6 V");
});

test("Demo: figuras usam exatamente os números dos enunciados", () => {
  const svg = (id: number) => DEMO_MEDIA.find((item) => item.id === id)!.svg;
  const graph = new JSDOM(svg(9001), { contentType: "image/svg+xml" }).window.document;
  for (const [from, to, weight] of DEMO_GRAPH_EDGES) {
    assert.equal(graph.querySelector(`[data-edge="${from}-${to}"]`)?.textContent, weight < 0 ? `−${-weight}` : String(weight), `${from}->${to}`);
    assert.match(DEMO_BASE_TEXTS[0].content, new RegExp(`${from} → ${to} : ${weight < 0 ? "−" : ""}${Math.abs(weight)}\\b`));
  }
  assert.deepEqual([...graph.querySelectorAll("[data-vertex]")].map((node) => node.textContent), ["S", "A", "B", "C", "T"]);
  for (const label of ["θ = 30°", "d = 5.0 m", "m = 2.0 kg", "μₖ = 0.20", "g = 9.8 m/s²"]) assert.ok(svg(9002).includes(label), label);
  for (const label of ["R = 2.0 kΩ", "C = 50 μF", "12 V", ">S<"]) assert.ok(svg(9003).includes(label), label);
  for (const label of ["y = 1/x<", "y = 1/x²", "x ≥ 1"]) assert.ok(svg(9004).includes(label), label);
  for (const item of DEMO_MEDIA) assert.match(item.svg, /fill="#fbfaf6"/, "paper background for dark theme");
});

test("Demo: todo o acervo, figuras e cadastros estão em inglês (sem português)", () => {
  const portuguese = /[ãõçÃÕÇáàâéêíóôúÁÀÂÉÊÍÓÔÚ]|\b(de|que|não|uma|para|com|questão|resposta|alternativa|correta|texto|assunto|disciplina|banca|cargo|órgão|concurso|fácil|médio|difícil|então|porque|pelo|pela|são|também|simulado|caderno)\b/i;
  const svgText = (svg: string) => new JSDOM(svg, { contentType: "image/svg+xml" }).window.document.documentElement.textContent ?? "";
  const fields: Array<[string, string]> = [
    ...DEMO_QUESTION_SEEDS.flatMap((q): Array<[string, string]> => [[`${q.id} statement`, q.statement], [`${q.id} comment`, q.comment], [`${q.id} notes`, q.notes ?? ""], ...q.options.map(([label, content]): [string, string] => [`${q.id} ${label}`, content])]),
    ...DEMO_BASE_TEXTS.flatMap((t): Array<[string, string]> => [[`passage ${t.id} title`, t.title], [`passage ${t.id}`, t.content]]),
    ...DEMO_MEDIA.flatMap((m): Array<[string, string]> => [[`media ${m.id} alt`, m.altText], [`media ${m.id} svg`, svgText(m.svg)], [`media ${m.id} name`, m.originalName]]),
    ...[...DEMO_DISCIPLINES, ...DEMO_TOPICS, ...DEMO_SUBTOPICS, ...DEMO_CATALOG].map((e): [string, string] => [`catalog ${e.id}`, e.name]),
    ["mock exam title", DEMO_SIMULATION_TITLE],
    ["source name", data.questions[0].sourceName ?? ""],
  ];
  // Proper names keep their spelling (L'Hôpital).
  for (const [where, text] of fields) assert.doesNotMatch(text.replace(/L'Hôpital/g, ""), portuguese, where);
});

test("Demo: placar do simulado e painel batem com as tentativas (calculateMetrics)", async () => {
  const sim = data.simulation;
  const expected = calculateMetrics(sim.questions.filter((q) => q.isCorrect !== null).map((q) => ({ isCorrect: q.isCorrect, confidence: q.confidence, result: q.result })));
  assert.deepEqual(sim.metrics, expected);
  assert.deepEqual([expected.correct, expected.errors, expected.blanks, expected.grossPercent, expected.masteryPercent], [4, 1, 1, 67, 48]);
  const { body: list } = await call("/api/simulations?limit=5");
  assert.equal(list!.simulations.length, 1);
  assert.equal(list!.simulations[0].status, "Finalizado");
  assert.equal(list!.simulations[0].grossPercent, 67);
  const { body: detail } = await call("/api/simulations/1");
  assert.equal(detail!.simulation.questions.length, 6);
  assert.ok(detail!.simulation.questions.every((q: any) => q.answerKey && q.comment), "finished exam reveals keys");
  assert.equal(detail!.simulation.questions.find((q: any) => q.id === 115).images.length, 1);
  assert.equal(detail!.simulation.questions.find((q: any) => q.id === 113).baseTextImages.length, 1);

  const all = calculateMetrics(data.attempts.filter((a) => a.isCorrect !== null));
  const { body: dashboard } = await call("/api/dashboard");
  assert.equal(dashboard!.questionCount, 15);
  assert.equal(dashboard!.overallAttempts, all.considered);
  assert.equal(dashboard!.grossAccuracy, all.grossPercent);
  assert.equal(dashboard!.masteryRate, all.masteryPercent);
  assert.equal(dashboard!.recentAttempts.length, 5);
  assert.ok(dashboard!.answeredToday > 0 && dashboard!.strongestTopic && dashboard!.reviewTopic);
  const { body: stats } = await call("/api/statistics?period=all");
  assert.deepEqual(stats!.summary, all);
  assert.equal(stats!.byDiscipline.length, 4);
});

// ----------------------------------------------------------------- endpoints

test("Demo: todos os endpoints de leitura respondem com os contratos da API", async () => {
  const meta = (await call("/api/meta")).body!;
  assert.deepEqual(Object.keys(meta).sort(), ["boards", "contests", "difficulties", "disciplines", "organizations", "roles", "subtopics", "topics", "years"]);
  assert.deepEqual(meta.years, [2026, 2025, 2024, 2023]);
  const bank = (await call("/api/questions?page=1&pageSize=25")).body!;
  assert.equal(bank.total, 15);
  assert.equal(bank.questions[0].options, undefined, "list rows carry no options, as in the API");
  const detail = (await call("/api/questions/115")).body!.question;
  assert.equal(detail.options.length, 5);
  assert.equal(detail.answerKey, "C");
  assert.equal(detail.images[0].mimeType, "image/svg+xml");
  assert.equal((await call("/api/questions/999")).response.status, 404);
  assert.equal((await call("/api/attempts?limit=100")).body!.total, data.attempts.length);
  assert.ok((await call("/api/review?limit=100")).body!.items.length >= 5);
  assert.equal((await call("/api/classifications")).body!.questions.length, 1);
  assert.deepEqual((await call("/api/imports")).body, { imports: [] });
  const settings = (await call("/api/settings/entities")).body!;
  assert.equal(settings.entities.length, DEMO_DISCIPLINES.length + DEMO_TOPICS.length + DEMO_SUBTOPICS.length + DEMO_CATALOG.length);
  assert.equal(settings.technicalLogCount, 0);
  const summary = (await call("/api/base-texts?summary=1&page=1")).body!;
  assert.deepEqual(summary.baseTexts.map((t: any) => [t.id, t.questionCount, t.imageCount]), [[2, 2, 1], [1, 2, 1]]);
  const passage = (await call("/api/base-texts?id=1")).body!.baseText;
  assert.equal(passage.images[0].id, 9001);
  assert.equal((await call("/api/media/audit")).body!.ok, true);
});

test("Demo: mídia por dono e binários SVG com headers seguros; 404 para IDs inexistentes", async () => {
  const listed = (await call("/api/media?owner=baseText&id=2")).body!;
  assert.deepEqual(listed.images.map((image: any) => image.id), [9002]);
  assert.deepEqual(Object.keys(listed.images[0]).sort(), ["altText", "id", "mimeType", "originalName", "sizeBytes", "sortOrder"]);
  assert.deepEqual((await call("/api/media?owner=question&id=107")).body!.images.map((image: any) => image.id), [9004]);
  assert.deepEqual((await call("/api/media?owner=question&id=101")).body!.images, []);
  assert.equal((await call("/api/media?owner=question&id=999")).response.status, 404);
  assert.equal((await call("/api/media?owner=candidate&id=1")).response.status, 404);
  for (const item of DEMO_MEDIA) {
    const { response } = await call(`/api/media/${item.id}`);
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("content-type"), "image/svg+xml");
    assert.equal(response.headers.get("x-content-type-options"), "nosniff");
    assert.match(response.headers.get("content-security-policy") ?? "", /default-src 'none'/);
    const bytes = new Uint8Array(await response.arrayBuffer());
    const asset = data.questions.flatMap((q) => [...(q.images ?? []), ...(q.baseTextImages ?? [])]).find((image) => image.id === item.id)!;
    assert.equal(bytes.byteLength, asset.sizeBytes);
    assert.equal(response.headers.get("content-length"), String(bytes.byteLength));
  }
  const missing = await call("/api/media/12345");
  assert.equal(missing.response.status, 404);
  assert.equal(missing.body!.error, "Image not found.");
});

test("Demo: filtros reais do Banco e da Prática (busca sem acento, #ID, cadastros, contagem, sessão e lote)", async () => {
  const ids = async (query: string) => ((await call(`/api/questions?${query}`)).body!.questions as Array<{ id: number }>).map((q) => q.id).sort((a, b) => a - b);
  assert.deepEqual(await ids("q=D%C3%8DJKSTRA%20negative"), [103, 104]);
  assert.deepEqual(await ids("q=%23110"), [110]);
  assert.deepEqual(await ids("disciplineIds=4"), [113, 114, 115]);
  assert.deepEqual(await ids("disciplineIds=1&topicIds=12"), [103, 104]);
  assert.deepEqual(await ids("disciplineIds=2&topicIds=22&subtopicIds=222"), [107]);
  assert.deepEqual(await ids("boardIds=2002&years=2026"), [103, 104, 113, 114]);
  assert.deepEqual(await ids("difficultyIds=2401"), [105, 107, 110]);
  assert.deepEqual(await ids("roleIds=2303&organizationIds=2103&contestIds=2203"), [105, 107]);
  assert.deepEqual(await ids(`status=${encodeURIComponent("Em revisão")}`), [111]);
  assert.equal((await call("/api/questions?boardIds=999")).response.status, 400);
  assert.equal((await call("/api/questions?disciplineIds=1&topicIds=21")).response.status, 400);
  assert.deepEqual((await call("/api/questions?random=1&count=1&disciplineIds=")).body, { total: 14 });
  const session = (await call("/api/questions?random=1&disciplineIds=&session=1&quantity=8")).body!;
  assert.equal(session.ids.length, 8);
  assert.equal(new Set(session.ids).size, 8);
  assert.ok(!session.ids.includes(111), "Under Review questions are not practiced");
  assert.equal(session.distribution.reduce((n: number, d: any) => n + d.quantity, 0), 8);
  assert.equal((await call("/api/questions?random=1&disciplineIds=&session=1&quantity=40")).response.status, 409);
  const batch = (await call(`/api/questions?random=1&batch=1&pageSize=3&ids=${session.ids.join(",")}`)).body!;
  assert.deepEqual(batch.questions.map((q: any) => q.id), session.ids.slice(0, 3));
  assert.ok(batch.questions.every((q: any) => q.answerKey === undefined && q.comment === undefined && q.options.length === 5));
  const single = (await call("/api/questions?random=1&ids=115")).body!.question;
  assert.equal(single.id, 115);
  assert.equal(single.answerKey, undefined);
  assert.equal(single.images.length, 1);
  assert.equal((await call("/api/questions?random=1&review=1&count=1&disciplineIds=")).body!.total > 0, true);
});

test("Demo: POST /api/attempts corrige na hora (resultado, gabarito, resolução) sem gravar", async () => {
  const answer = async (body: Record<string, unknown>) => call("/api/attempts", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const right = await answer({ questionId: 115, selectedOption: "c", confidence: "Seguro" });
  assert.equal(right.response.status, 201);
  assert.equal(right.body!.attempt.result, "ACERTO");
  assert.equal(right.body!.attempt.isCorrect, true);
  assert.equal(right.body!.answerKey, "C");
  assert.match(right.body!.comment, /τ = R·C/);
  assert.equal(right.body!.persisted, false);
  assert.equal((await answer({ questionId: 103, selectedOption: "A", confidence: "Seguro" })).body!.attempt.result, "ERRO");
  assert.equal((await answer({ questionId: 107, selectedOption: "B", confidence: "Dúvida" })).body!.attempt.result, "ACERTO COM DÚVIDA");
  assert.equal((await answer({ questionId: 107, selectedOption: null })).body!.attempt.result, "BRANCO");
  assert.equal((await answer({ questionId: 107, selectedOption: "Z" })).response.status, 400);
  assert.equal((await answer({ questionId: 999, selectedOption: "A" })).response.status, 404);
  assert.equal((await call("/api/attempts?limit=250")).body!.total, data.attempts.length, "history unchanged");
});

test("Demo (servidor): escritas recebem 403 no idioma ativo; só o workspace do navegador grava", async () => {
  const writes: Array<[string, string]> = [
    ["POST", "/api/questions"], ["PATCH", "/api/questions/101"], ["DELETE", "/api/questions/101"], ["POST", "/api/questions/bulk"],
    ["POST", "/api/media"], ["PATCH", "/api/media/9001"], ["DELETE", "/api/media/9001"], ["POST", "/api/media/order"],
    ["POST", "/api/settings/entities"], ["PATCH", "/api/settings/entities"], ["DELETE", "/api/settings/entities"], ["POST", "/api/settings/entities/bulk"],
    ["PATCH", "/api/base-texts"], ["DELETE", "/api/base-texts"], ["POST", "/api/simulations"], ["PATCH", "/api/simulations/1"],
    ["DELETE", "/api/simulations/1"], ["POST", "/api/imports"], ["PATCH", "/api/classifications"], ["POST", "/api/review"],
    ["DELETE", "/api/attempts"], ["POST", "/api/maintenance"], ["POST", "/api/meta"], ["PUT", "/api/questions/101"],
  ];
  for (const [method, path] of writes) {
    for (const locale of ["en", "pt-BR"] as const) {
      const { response, body } = await call(path, { method, headers: { "content-type": "application/json" }, body: "{}" }, locale);
      assert.equal(response.status, 403, `${method} ${path}`);
      assert.equal(body!.error, DEMO_MESSAGES[locale].readOnly);
      assert.equal(body!.code, "DEMO_READ_ONLY");
    }
  }
  assert.equal(DEMO_MESSAGES.en.readOnly, "Demo changes are saved only in your browser. Reload the page and try again.");
  assert.equal(DEMO_MESSAGES["pt-BR"].readOnly, "As alterações da demo ficam salvas apenas no seu navegador. Recarregue a página e tente novamente.");
  for (const path of ["/api/questions/101?impact=1", "/api/simulations/1?impact=1", "/api/settings/entities?impact=1&kind=topic&id=11"])
    assert.equal((await call(path)).response.status, 403, path);
});

// ------------------------------------------------------------------- banner

test("Demo: faixa no AppShell só aparece em sessão demo, com Reset demo e Exit demo (POST /auth/logout)", () => {
  const load = createUiLoader({
    "next/navigation": { usePathname: () => "/" },
    "next-themes": { useTheme: () => ({ theme: "light", setTheme: () => {} }) },
    "@/hooks/use-webmcp-tools": { useWebMcpTools: () => {} },
  }, { locale: "en" });
  const { AppShell } = load<typeof import("../components/shell/app-shell.tsx")>("components/shell/app-shell.tsx");
  const demo = renderToStaticMarkup(h(AppShell, { demoMode: true, children: "Content" }));
  const banner = demo.match(/<div class="shell-demo-banner"[\s\S]*?<\/form><\/div><\/div>/)?.[0] ?? "";
  assert.match(banner, /role="status"/);
  assert.match(banner, /Demo workspace — sample CS, Math &amp; Physics questions\. Your changes are saved only in this browser\./);
  assert.doesNotMatch(banner, /read-only/i);
  const reset = banner.match(/<button[^>]*data-demo-reset[^>]*>[\s\S]*?<\/button>/)?.[0] ?? "";
  assert.match(reset, /type="button"/);
  assert.match(reset, /aria-label="Reset demo: restore the initial sample data"/, "label-in-name (WCAG 2.5.3): the name starts with the visible text");
  assert.match(reset, />Reset demo</);
  assert.match(banner, /<form (?=[^>]*action="\/auth\/logout")(?=[^>]*method="post")[^>]*>/);
  assert.match(banner, />Exit demo</);
  assert.doesNotMatch(renderToStaticMarkup(h(AppShell, { children: "Content" })), /shell-demo-banner/);
});
