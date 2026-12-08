// Camada /api/* do Modo Demo. Responde com os mesmos contratos JSON e binários
// da API real (worker/domain/api/**), mas a partir do acervo em memória de
// lib/demo/dataset.ts: nunca chama o API Worker, o D1 ou o R2. Escritas
// recebem 403 com mensagem no idioma ativo; a única exceção é POST
// /api/attempts, que corrige a resposta sem gravar nada.
// Sem alias "@/": o módulo é carregado direto pelo Node nos testes.

import { classifyAttempt } from "../attempt-result.ts";
import { normalizeEntityName } from "../entities.ts";
import type { Locale } from "../i18n/config.ts";
import { normalizeSearchText, searchTerms } from "../settings-search.ts";
import { balancedCounts, selectedIds } from "../study-selection.ts";
import { calculateReviewPriority, daysSince, masteryWeight, reviewStatus } from "../study-metrics.ts";
import type { Question, ReviewItem, StudyMetricSummary, TopicPerformance } from "../types.ts";
import {
  buildDemoDataset, DEMO_BASE_TEXTS, DEMO_CATALOG, DEMO_DISCIPLINES, DEMO_SUBTOPICS, DEMO_TOPICS,
  demoMediaFor, sqlTimestamp, type DemoAttempt, type DemoDataset,
} from "./dataset.ts";
import { demoMediaResponse, listDemoMedia } from "./media.ts";

type Messages = {
  readOnly: string; notFound: string; questionNotFound: string; simulationNotFound: string; baseTextNotFound: string;
  imageNotFound: string; recordNotFound: string; importNotFound: string; invalidAnswer: string; optionMismatch: string;
  invalidCatalogFilters: string; inactiveCatalogFilter: string; invalidDisciplineFilters: string; inactiveDiscipline: string;
  topicOutsideFilters: string; subtopicOutsideFilters: string; invalidSession: string; notEnoughQuestions: string;
  invalidPagination: string; invalidBaseText: string; invalidPage: string;
};

export const DEMO_MESSAGES: Record<Locale, Messages> = {
  en: {
    readOnly: "Demo mode is read-only. Changes are not saved.",
    notFound: "Not found.",
    questionNotFound: "Question not found.",
    simulationNotFound: "Mock exam not found.",
    baseTextNotFound: "Passage not found.",
    imageNotFound: "Image not found.",
    recordNotFound: "Record not found.",
    importNotFound: "Import not found.",
    invalidAnswer: "Invalid answer.",
    optionMismatch: "This option does not belong to the question. Refresh the question before answering.",
    invalidCatalogFilters: "Invalid catalog filters.",
    inactiveCatalogFilter: "A catalog filter is inactive or does not exist.",
    invalidDisciplineFilters: "Invalid subject filters.",
    inactiveDiscipline: "A selected subject is inactive or does not exist.",
    topicOutsideFilters: "A topic does not belong to the selected subjects.",
    subtopicOutsideFilters: "A subtopic does not belong to the selected filters.",
    invalidSession: "Invalid session.",
    notEnoughQuestions: "There are fewer questions available than the requested quantity.",
    invalidPagination: "Invalid pagination.",
    invalidBaseText: "Invalid passage.",
    invalidPage: "Invalid page.",
  },
  "pt-BR": {
    readOnly: "O modo demo é somente leitura. As alterações não são salvas.",
    notFound: "Não encontrado.",
    questionNotFound: "Questão não encontrada.",
    simulationNotFound: "Simulado não encontrado.",
    baseTextNotFound: "Texto-base não encontrado.",
    imageNotFound: "Imagem não encontrada.",
    recordNotFound: "Registro não encontrado.",
    importNotFound: "Importação não encontrada.",
    invalidAnswer: "Resposta inválida.",
    optionMismatch: "A alternativa não pertence a esta questão. Atualize a questão antes de responder.",
    invalidCatalogFilters: "Filtros de catálogo inválidos.",
    inactiveCatalogFilter: "Um filtro de catálogo está inativo ou não existe.",
    invalidDisciplineFilters: "Filtros de disciplinas inválidos.",
    inactiveDiscipline: "Uma disciplina selecionada está inativa ou não existe.",
    topicOutsideFilters: "Um assunto não pertence às disciplinas selecionadas.",
    subtopicOutsideFilters: "Um subassunto não pertence aos filtros selecionados.",
    invalidSession: "Sessão inválida.",
    notEnoughQuestions: "Há menos questões disponíveis que a quantidade solicitada.",
    invalidPagination: "Paginação inválida.",
    invalidBaseText: "Texto-base inválido.",
    invalidPage: "Página inválida.",
  },
};

const BASE_HEADERS = { "cache-control": "private, no-store", "x-banco-demo": "1" };

function json(body: unknown, status = 200): Response {
  return Response.json(body, { status, headers: BASE_HEADERS });
}

function readOnly(text: Messages): Response {
  return json({ error: text.readOnly, code: "DEMO_READ_ONLY" }, 403);
}

// ------------------------------------------------------------------ helpers

const BAD_RESULTS = ["ERRO", "ACERTO COM DÚVIDA", "ACERTO POR CHUTE"];
const CATALOG_KINDS = ["board", "organization", "contest", "role", "difficulty"] as const;

/** Study day in UTC−3, as the SQL date(answered_at, '-3 hours'). */
function studyDate(ms: number): string {
  return new Date(ms - 3 * 3_600_000).toISOString().slice(0, 10);
}

function idList(params: URLSearchParams, key: string, max: number): number[] {
  return (params.get(key) || "").split(",").map(Number).filter((value) => Number.isInteger(value) && value > 0).slice(0, max);
}

function needsReview(data: DemoDataset, questionId: number): boolean {
  return data.manualReviewIds.has(questionId) || data.attempts.some((attempt) => attempt.questionId === questionId && BAD_RESULTS.includes(attempt.result));
}

/** Same rule as lib/server/question-search.ts, in memory. */
function matchesQuestionSearch(question: Question, query: string | null): boolean {
  const terms = searchTerms(query ?? "").slice(0, 8);
  if (!terms.length) return true;
  const haystack = normalizeSearchText([
    question.statement, question.baseTextTitle, question.baseTextContent, question.board, question.role, question.topicName, question.comment,
  ].map((value) => value ?? "").join(" "));
  return terms.every((term) => {
    const id = /^#(\d+)$/.exec(term)?.[1];
    if (id) return question.id === Number(id);
    if (/^\d+$/.test(term)) return question.id === Number(term) || haystack.includes(term);
    return haystack.includes(term);
  });
}

function listItem(question: Question): Question {
  const { options: _options, transcriptionAudits: _audits, ...rest } = question;
  void _options; void _audits;
  return rest;
}

function withoutAnswer(question: Question): Question {
  const copy: Record<string, unknown> = { ...question };
  delete copy.answerKey; delete copy.comment; delete copy.commentOrigin; delete copy.commentReviewStatus;
  return copy as Question;
}

function shuffled<T>(items: T[]): T[] {
  const copy = [...items];
  for (let index = copy.length - 1; index > 0; index--) {
    const other = Math.floor(Math.random() * (index + 1));
    [copy[index], copy[other]] = [copy[other], copy[index]];
  }
  return copy;
}

// --------------------------------------------------------------- questions

function questionsGet(data: DemoDataset, params: URLSearchParams, text: Messages): Response {
  const disciplineId = Number(params.get("disciplineId") || 0);
  const topicId = Number(params.get("topicId") || 0);
  const subtopicId = Number(params.get("subtopicId") || 0);
  const multi = ["disciplineIds", "topicIds", "subtopicIds"].some((key) => params.has(key));
  const idsFor = (key: string) => selectedIds(params.getAll(key));
  const disciplineIds = multi ? idsFor("disciplineIds") : [];
  const topicIds = multi ? idsFor("topicIds") : [];
  const subtopicIds = multi ? idsFor("subtopicIds") : [];
  const catalogIds = Object.fromEntries(CATALOG_KINDS.map((kind) => [kind, idsFor(`${kind}Ids`)])) as Record<(typeof CATALOG_KINDS)[number], number[] | null>;
  const years = idsFor("years");
  if (CATALOG_KINDS.some((kind) => !catalogIds[kind]) || !years || years.some((year) => year < 1000 || year > 9999)) return json({ error: text.invalidCatalogFilters }, 400);
  for (const kind of CATALOG_KINDS) {
    if (catalogIds[kind]!.some((id) => !DEMO_CATALOG.some((entity) => entity.kind === kind && entity.id === id))) return json({ error: text.inactiveCatalogFilter }, 400);
  }
  if (!disciplineIds || !topicIds || !subtopicIds || (multi && (disciplineId || topicId || subtopicId))) return json({ error: text.invalidDisciplineFilters }, 400);
  if (multi) {
    if (disciplineIds.some((id) => !DEMO_DISCIPLINES.some((entry) => entry.id === id))) return json({ error: text.inactiveDiscipline }, 400);
    for (const id of topicIds) {
      const topic = DEMO_TOPICS.find((entry) => entry.id === id);
      if (!topic || (disciplineIds.length && !disciplineIds.includes(topic.disciplineId))) return json({ error: text.topicOutsideFilters }, 400);
    }
    for (const id of subtopicIds) {
      const subtopic = DEMO_SUBTOPICS.find((entry) => entry.id === id);
      const topic = subtopic && DEMO_TOPICS.find((entry) => entry.id === subtopic.topicId);
      if (!subtopic || !topic || (disciplineIds.length && !disciplineIds.includes(topic.disciplineId)) || (topicIds.length && !topicIds.includes(topic.id)))
        return json({ error: text.subtopicOutsideFilters }, 400);
    }
  }
  const status = params.get("status")?.trim() || null;
  const sourceType = params.get("sourceType")?.trim() || null;
  const commentFilter = params.get("comment")?.trim() || null;
  const random = params.get("random") === "1";
  const review = params.get("review") === "1";
  const includedIds = idList(params, "ids", 250);
  const excludedIds = idList(params, "exclude", 100);
  const pageSize = Math.min(Math.max(Number(params.get("pageSize") || params.get("limit") || 25), 1), 100);
  const page = Math.max(Number(params.get("page") || 1), 1);

  const matches = data.questions.filter((question) => {
    if (!matchesQuestionSearch(question, params.get("q"))) return false;
    if (disciplineId && question.disciplineId !== disciplineId) return false;
    if (disciplineIds?.length && !disciplineIds.includes(question.disciplineId)) return false;
    if (topicIds?.length && !topicIds.includes(Number(question.topicId))) return false;
    if (subtopicIds?.length && !subtopicIds.includes(Number(question.subtopicId))) return false;
    if (topicId && question.topicId !== topicId) return false;
    if (subtopicId && question.subtopicId !== subtopicId) return false;
    const catalogValue = { board: question.boardId, organization: question.organizationId, contest: question.contestId, role: question.roleId, difficulty: question.difficultyId };
    if (CATALOG_KINDS.some((kind) => catalogIds[kind]!.length && !catalogIds[kind]!.includes(Number(catalogValue[kind])))) return false;
    if (years.length && !years.includes(Number(question.year))) return false;
    if (status && question.status !== status) return false;
    if (sourceType && question.sourceType !== sourceType) return false;
    const hasComment = Boolean(question.comment?.trim());
    if (commentFilter === "with" && !hasComment) return false;
    if (commentFilter === "without" && hasComment) return false;
    if (random && (question.status !== "Ativa" || !question.answerKey)) return false;
    if (review && !needsReview(data, question.id)) return false;
    if (includedIds.length && !includedIds.includes(question.id)) return false;
    if (excludedIds.includes(question.id)) return false;
    return true;
  });

  if (params.get("count") === "1") return json({ total: matches.length });

  if (params.get("session") === "1") {
    if (!multi || !random || includedIds.length || excludedIds.length) return json({ error: text.invalidSession }, 400);
    const requested = Number(params.get("quantity"));
    const groups = [...new Set(matches.map((question) => question.disciplineId))].sort((a, b) => a - b)
      .map((id) => ({ disciplineId: id, ids: matches.filter((question) => question.disciplineId === id).map((question) => question.id) }));
    const distribution = balancedCounts(groups.map((group) => group.ids.length), requested);
    if (!distribution) return json({ error: text.notEnoughQuestions, available: matches.length }, 409);
    const buckets = groups.map((group, index) => shuffled(group.ids).slice(0, distribution[index]));
    const ids: number[] = [];
    for (let index = 0; index < requested && ids.length < requested; index++) for (const bucket of buckets) if (bucket[index]) ids.push(bucket[index]);
    return json({ ids, distribution: groups.map((group, index) => ({ disciplineId: group.disciplineId, quantity: distribution[index] })) });
  }

  if (random) {
    const ordered = includedIds.length
      ? [...matches].sort((a, b) => includedIds.indexOf(a.id) - includedIds.indexOf(b.id))
      : shuffled(matches);
    if (params.get("batch") === "1") {
      return json({ questions: ordered.slice(0, Math.min(pageSize, 10)).map((question) => {
        const safe = withoutAnswer(question);
        delete (safe as Partial<Question>).transcriptionAudits;
        return { ...safe, answerKey: undefined, comment: undefined, commentOrigin: undefined, commentReviewStatus: undefined };
      }) });
    }
    return json({ question: ordered[0] ? withoutAnswer(ordered[0]) : null });
  }

  const sorted = [...matches].sort((a, b) => b.createdAt.localeCompare(a.createdAt) || b.id - a.id);
  return json({ questions: sorted.slice((page - 1) * pageSize, page * pageSize).map(listItem), total: matches.length, page, pageSize });
}

// --------------------------------------------------------------- metrics

type Graded = DemoAttempt & { question: Question };

/** Attempts that count for statistics (same WHERE as lib/server/statistics.ts). */
function considered(data: DemoDataset): Graded[] {
  return data.attempts
    .map((attempt) => ({ ...attempt, question: data.questions.find((question) => question.id === attempt.questionId)! }))
    .filter((attempt) => attempt.question.status !== "Anulada" && attempt.question.answerKey && attempt.isCorrect !== null);
}

function aggregate(attempts: Graded[]): StudyMetricSummary & { lastAttemptAt: string | null } {
  const count = attempts.length;
  const correct = attempts.filter((attempt) => attempt.isCorrect === 1).length;
  const mastery = count ? attempts.reduce((sum, attempt) => sum + masteryWeight(attempt), 0) / count : 0;
  return {
    considered: count,
    correct,
    errors: attempts.filter((attempt) => attempt.isCorrect === 0 && attempt.confidence !== "Branco").length,
    blanks: attempts.filter((attempt) => attempt.confidence === "Branco" || attempt.result === "BRANCO").length,
    safeCorrect: attempts.filter((attempt) => attempt.isCorrect === 1 && attempt.confidence === "Seguro").length,
    doubtCorrect: attempts.filter((attempt) => attempt.isCorrect === 1 && attempt.confidence === "Dúvida").length,
    guessCorrect: attempts.filter((attempt) => attempt.isCorrect === 1 && attempt.confidence === "Chute").length,
    doubts: attempts.filter((attempt) => attempt.confidence === "Dúvida").length,
    guesses: attempts.filter((attempt) => attempt.confidence === "Chute").length,
    grossPercent: count ? Math.round((100 * correct) / count) : 0,
    masteryPercent: count ? Math.round(100 * mastery) : 0,
    lastAttemptAt: attempts.reduce<string | null>((latest, attempt) => (!latest || attempt.answeredAt > latest ? attempt.answeredAt : latest), null),
  };
}

function summaryOnly(value: ReturnType<typeof aggregate>): StudyMetricSummary {
  const { lastAttemptAt: _last, ...summary } = value;
  void _last;
  return summary;
}

function groupBy<T>(items: T[], key: (item: T) => string): T[][] {
  const groups = new Map<string, T[]>();
  for (const item of items) groups.set(key(item), [...(groups.get(key(item)) ?? []), item]);
  return [...groups.values()];
}

function performance(group: Graded[], level: "discipline" | "topic" | "subtopic"): TopicPerformance {
  const first = group[0].question;
  const metrics = aggregate(group);
  return {
    ...summaryOnly(metrics),
    disciplineId: first.disciplineId,
    disciplineName: first.disciplineName,
    topicId: level === "discipline" ? null : first.topicId ?? null,
    topicName: level === "discipline" ? "Todos os assuntos" : first.topicName || "Assunto não informado",
    subtopic: level === "subtopic" ? first.subtopic || "Subassunto não informado" : null,
    lastAttemptAt: metrics.lastAttemptAt,
  };
}

export function demoStatistics(data: DemoDataset, filters: { period?: string | null; from?: string | null; to?: string | null; sourceType?: string | null } = {}) {
  const period = filters.period || "all";
  const today = studyDate(data.nowMs);
  const shift = (days: number) => studyDate(data.nowMs - days * 86_400_000);
  const attempts = considered(data).filter((attempt) => {
    const date = studyDate(attempt.answeredAtMs);
    if (period === "today" && date !== today) return false;
    if (period === "7d" && date < shift(6)) return false;
    if (period === "30d" && date < shift(29)) return false;
    if (period === "custom" && ((filters.from && date < filters.from) || (filters.to && date > filters.to))) return false;
    if (filters.sourceType && filters.sourceType !== "Todas" && attempt.question.sourceType !== filters.sourceType) return false;
    return true;
  });
  const byDiscipline = groupBy(attempts, (attempt) => String(attempt.question.disciplineId)).map((group) => performance(group, "discipline"))
    .sort((a, b) => a.disciplineName.localeCompare(b.disciplineName));
  const byTopic = groupBy(attempts, (attempt) => `${attempt.question.disciplineId}|${attempt.question.topicId}`).map((group) => performance(group, "topic"))
    .sort((a, b) => a.disciplineName.localeCompare(b.disciplineName) || b.masteryPercent - a.masteryPercent || b.considered - a.considered);
  const bySubtopic = groupBy(attempts, (attempt) => `${attempt.question.disciplineId}|${attempt.question.topicId}|${attempt.question.subtopic}`).map((group) => performance(group, "subtopic"))
    .sort((a, b) => a.disciplineName.localeCompare(b.disciplineName) || a.topicName.localeCompare(b.topicName) || b.masteryPercent - a.masteryPercent);
  const timeline = groupBy(attempts, (attempt) => studyDate(attempt.answeredAtMs))
    .map((group) => { const metrics = aggregate(group); return { date: studyDate(group[0].answeredAtMs), considered: metrics.considered, grossPercent: metrics.grossPercent, masteryPercent: metrics.masteryPercent }; })
    .sort((a, b) => a.date.localeCompare(b.date));
  const now = new Date(data.nowMs);
  const strongestTopic = [...byTopic].filter((item) => item.considered >= 5)
    .sort((a, b) => b.masteryPercent - a.masteryPercent || b.considered - a.considered)[0] ?? null;
  const reviewTopic = [...byTopic].filter((item) => item.considered > 0)
    .map((item) => ({ ...item, reviewScore: Math.round((100 - item.masteryPercent) + item.errors * 4 + item.doubts * 2 + item.guesses * 2 + Math.min(daysSince(item.lastAttemptAt, now) ?? 0, 30)) }))
    .sort((a, b) => (b.reviewScore || 0) - (a.reviewScore || 0) || b.considered - a.considered)[0] ?? null;
  return { period, from: filters.from || null, to: filters.to || null, summary: summaryOnly(aggregate(attempts)), byDiscipline, byTopic, bySubtopic, timeline, strongestTopic, reviewTopic };
}

function attemptRow(data: DemoDataset, attempt: DemoAttempt) {
  const question = data.questions.find((entry) => entry.id === attempt.questionId)!;
  return {
    id: attempt.id, questionId: attempt.questionId, selectedOption: attempt.selectedOption, confidence: attempt.confidence,
    result: attempt.result, isCorrect: attempt.isCorrect, sessionType: attempt.sessionType, simulationId: attempt.simulationId,
    answeredAt: attempt.answeredAt, statement: question.statement, disciplineName: question.disciplineName, topicName: question.topicName ?? null,
  };
}

const newestFirst = (a: DemoAttempt, b: DemoAttempt) => b.answeredAt.localeCompare(a.answeredAt) || b.id - a.id;

export function demoDashboard(data: DemoDataset) {
  const all = demoStatistics(data, { period: "all" });
  const today = studyDate(data.nowMs);
  const todays = considered(data).filter((attempt) => studyDate(attempt.answeredAtMs) === today);
  const metrics = aggregate(todays);
  const summary = { ...summaryOnly(metrics), doubtCorrect: 0, guessCorrect: 0 };
  return {
    questionCount: data.questions.filter((question) => question.status !== "Anulada").length,
    answeredToday: summary.considered,
    correctToday: summary.correct,
    wrongToday: summary.errors,
    overallAttempts: all.summary.considered,
    grossAccuracy: all.summary.grossPercent,
    masteryRate: all.summary.masteryPercent,
    needsReview: data.questions.filter((question) => needsReview(data, question.id)).length,
    recentAttempts: [...data.attempts].sort(newestFirst).slice(0, 5).map((attempt) => attemptRow(data, attempt)),
    today: summary,
    strongestTopic: all.strongestTopic,
    reviewTopic: all.reviewTopic,
  };
}

// ------------------------------------------------------------------ review

export function demoReviewItems(data: DemoDataset, params: URLSearchParams) {
  const graded = considered(data);
  const topicMastery = new Map(groupBy(graded, (attempt) => String(attempt.question.topicId)).map((group) => [group[0].question.topicId, aggregate(group).masteryPercent]));
  const now = new Date(data.nowMs);
  const clean = (key: string) => params.get(key)?.trim() || null;
  const items: ReviewItem[] = data.questions.map((question) => {
    const own = data.attempts.filter((attempt) => attempt.questionId === question.id).sort((a, b) => a.id - b.id);
    const latest = (filter: (attempt: DemoAttempt) => boolean) => own.filter(filter).reduce<string | null>((max, attempt) => (!max || attempt.answeredAt > max ? attempt.answeredAt : max), null);
    const lastBadId = own.filter((attempt) => BAD_RESULTS.includes(attempt.result)).reduce((max, attempt) => Math.max(max, attempt.id), 0);
    const afterBad = own.filter((attempt) => attempt.id > lastBadId);
    const safe = (attempt: DemoAttempt) => attempt.isCorrect === 1 && attempt.confidence === "Seguro";
    const lastTwo = [...afterBad].sort((a, b) => b.id - a.id).slice(0, 2);
    const secureStreak = lastTwo.filter(safe).length === 2 ? 2 : afterBad.some(safe) ? 1 : 0;
    const counts = { errors: own.filter((a) => a.result === "ERRO").length, doubts: own.filter((a) => a.result === "ACERTO COM DÚVIDA").length, guesses: own.filter((a) => a.result === "ACERTO POR CHUTE").length };
    const lastAttemptAt = latest(() => true);
    const lastSafeCorrectAt = latest(safe);
    const lastResult = own.at(-1)?.result ?? null;
    const manualMarked = data.manualReviewIds.has(question.id);
    const mastery = topicMastery.get(question.topicId) ?? 0;
    const priority = calculateReviewPriority({
      errors: counts.errors, doubts: counts.doubts, guesses: counts.guesses,
      daysSinceLastAttempt: daysSince(lastAttemptAt, now), daysSinceLastSafeCorrect: daysSince(lastSafeCorrectAt, now),
      attempts: own.length, topicMasteryPercent: mastery, manualMarked, secureStreak, lastResult,
    });
    return {
      id: question.id, disciplineId: question.disciplineId, disciplineName: question.disciplineName, topicId: question.topicId ?? null, topicName: question.topicName ?? null,
      subtopic: question.subtopic ?? null, board: question.board ?? null, year: question.year ?? null, contest: question.contest ?? null, sourceType: question.sourceType,
      status: question.status, lastAttemptAt, lastResult, attemptCount: own.length, errorCount: counts.errors, doubtCount: counts.doubts, guessCount: counts.guesses,
      lastReviewedAt: latest((attempt) => ["Caderno", "Revisão recomendada"].includes(attempt.sessionType)), lastSafeCorrectAt, manualMarked, secureStreak,
      reviewStatus: reviewStatus(secureStreak), priorityScore: priority.score, priorityLevel: priority.level, topicMasteryPercent: mastery,
    };
  }).filter((item) => {
    if (!(item.errorCount > 0 || item.doubtCount > 0 || item.guessCount > 0 || item.manualMarked)) return false;
    const disciplineId = Number(params.get("disciplineId") || 0), topicId = Number(params.get("topicId") || 0);
    if (disciplineId && item.disciplineId !== disciplineId) return false;
    if (topicId && item.topicId !== topicId) return false;
    for (const [key, value] of [["subtopic", item.subtopic], ["board", item.board], ["contest", item.contest], ["sourceType", item.sourceType]] as const) {
      if (clean(key) && value !== clean(key)) return false;
    }
    const lastDay = item.lastAttemptAt?.slice(0, 10) ?? null;
    if (clean("from") && (!lastDay || lastDay < clean("from")!)) return false;
    if (clean("to") && (!lastDay || lastDay > clean("to")!)) return false;
    const reason = clean("reason");
    if (reason === "Erro" && !item.errorCount) return false;
    if (reason === "Dúvida" && !item.doubtCount) return false;
    if (reason === "Chute" && !item.guessCount) return false;
    if (reason === "Manual" && !item.manualMarked) return false;
    if (clean("status") && item.reviewStatus !== clean("status")) return false;
    return true;
  });
  const rotation = Math.floor(data.nowMs / 86_400_000);
  items.sort((a, b) => b.priorityScore - a.priorityScore || ((a.id * 37 + rotation) % 97) - ((b.id * 37 + rotation) % 97));
  const offset = Math.max(Number(params.get("offset") || 0), 0);
  const limit = Math.min(Math.max(Number(params.get("limit") || 100), 1), 250);
  return { items: items.slice(offset, offset + limit), total: items.length };
}

// ------------------------------------------------------------- mock exams

function simulationSummary(data: DemoDataset) {
  const simulation = data.simulation;
  return {
    id: simulation.id, title: simulation.title, status: simulation.status, timerMode: simulation.timerMode, timeLimitSeconds: simulation.timeLimitSeconds,
    startedAt: simulation.startedAt, finishedAt: simulation.finishedAt, elapsedSeconds: simulation.elapsedSeconds, currentPosition: simulation.currentPosition,
    totalQuestions: simulation.totalQuestions, correctCount: simulation.metrics.correct, errorCount: simulation.metrics.errors, blankCount: simulation.metrics.blanks,
    safeCorrectCount: simulation.metrics.safeCorrect, doubtCorrectCount: simulation.metrics.doubtCorrect, guessCorrectCount: simulation.metrics.guessCorrect,
    grossPercent: simulation.metrics.grossPercent, masteryPercent: simulation.metrics.masteryPercent,
    answeredCount: simulation.questions.filter((item) => item.answeredAt).length,
  };
}

function simulationDetail(data: DemoDataset) {
  return {
    ...simulationSummary(data),
    config: data.simulation.config,
    questions: data.simulation.questions.map((item) => {
      const question = data.questions.find((entry) => entry.id === item.questionId)!;
      const { transcriptionAudits: _audits, ...rest } = question;
      void _audits;
      // Finished mock exam: answer key, resolution and grading are revealed, as in getSimulationDetail.
      return { ...rest, simulationQuestionId: item.simulationQuestionId, position: item.position, selectedOption: item.selectedOption, confidence: item.confidence,
        answeredAt: item.answeredAt, result: item.result, isCorrect: item.isCorrect === null ? null : Boolean(item.isCorrect) };
    }),
  };
}

// --------------------------------------------------------------- settings

function relatedCount(data: DemoDataset, kind: string, id: number): number {
  const questions = data.questions;
  switch (kind) {
    case "discipline": return questions.filter((q) => q.disciplineId === id).length + DEMO_TOPICS.filter((t) => t.disciplineId === id).length;
    case "topic": return questions.filter((q) => q.topicId === id).length + DEMO_SUBTOPICS.filter((s) => s.topicId === id).length;
    case "subtopic": return questions.filter((q) => q.subtopicId === id).length;
    case "board": return questions.filter((q) => q.boardId === id).length;
    case "organization": return questions.filter((q) => q.organizationId === id).length;
    case "contest": return questions.filter((q) => q.contestId === id).length;
    case "role": return questions.filter((q) => q.roleId === id).length;
    case "difficulty": return questions.filter((q) => q.difficultyId === id).length;
    default: return 0;
  }
}

function settingsEntities(data: DemoDataset) {
  const discipline = (id: number) => DEMO_DISCIPLINES.find((entry) => entry.id === id)!;
  const topic = (id: number) => DEMO_TOPICS.find((entry) => entry.id === id)!;
  const byName = <T extends { name: string }>(a: T, b: T) => a.name.localeCompare(b.name);
  const disciplines = DEMO_DISCIPLINES.map((entry, index) => ({ id: entry.id, kind: "discipline", name: entry.name, normalizedName: normalizeEntityName(entry.name), active: 1, sortOrder: index, parentId: null, parentName: null, relatedCount: relatedCount(data, "discipline", entry.id) }));
  const topics = [...DEMO_TOPICS].sort((a, b) => byName(discipline(a.disciplineId), discipline(b.disciplineId)) || byName(a, b))
    .map((entry) => ({ id: entry.id, kind: "topic", name: entry.name, normalizedName: normalizeEntityName(entry.name), active: 1, sortOrder: 0, parentId: entry.disciplineId, parentName: discipline(entry.disciplineId).name, relatedCount: relatedCount(data, "topic", entry.id) }));
  const subtopics = [...DEMO_SUBTOPICS].sort((a, b) => byName(discipline(topic(a.topicId).disciplineId), discipline(topic(b.topicId).disciplineId)) || byName(topic(a.topicId), topic(b.topicId)) || byName(a, b))
    .map((entry) => ({ id: entry.id, kind: "subtopic", name: entry.name, normalizedName: normalizeEntityName(entry.name), active: 1, sortOrder: 0, parentId: entry.topicId, parentName: `${discipline(topic(entry.topicId).disciplineId).name} → ${topic(entry.topicId).name}`, relatedCount: relatedCount(data, "subtopic", entry.id) }));
  const catalog = [...DEMO_CATALOG].sort((a, b) => a.kind.localeCompare(b.kind) || a.sortOrder - b.sortOrder || byName(a, b))
    .map((entry) => ({ id: entry.id, kind: entry.kind, name: entry.name, normalizedName: normalizeEntityName(entry.name), active: 1, sortOrder: entry.sortOrder, parentId: null, parentName: null, relatedCount: relatedCount(data, entry.kind, entry.id) }));
  return { entities: [...disciplines, ...topics, ...subtopics, ...catalog], temporaryImports: [], technicalLogCount: 0 };
}

export function demoMeta(data: DemoDataset) {
  const catalog = (kind: string) => DEMO_CATALOG.filter((entry) => entry.kind === kind)
    .map((entry) => ({ id: entry.id, kind: entry.kind, name: entry.name, normalizedName: normalizeEntityName(entry.name), active: 1, sortOrder: entry.sortOrder }));
  return {
    disciplines: DEMO_DISCIPLINES.map((entry, index) => ({ id: entry.id, name: entry.name, slug: entry.slug, normalizedName: normalizeEntityName(entry.name), active: 1, sortOrder: index })),
    topics: DEMO_TOPICS.map((entry) => ({ id: entry.id, disciplineId: entry.disciplineId, name: entry.name, normalizedName: normalizeEntityName(entry.name), active: 1, sortOrder: 0 }))
      .sort((a, b) => a.name.localeCompare(b.name)),
    subtopics: DEMO_SUBTOPICS.map((entry) => ({ id: entry.id, parentId: entry.topicId, name: entry.name, normalizedName: normalizeEntityName(entry.name), active: 1, sortOrder: 0 }))
      .sort((a, b) => a.name.localeCompare(b.name)),
    boards: catalog("board"),
    organizations: catalog("organization"),
    contests: catalog("contest"),
    roles: catalog("role"),
    difficulties: catalog("difficulty"),
    years: [...new Set(data.questions.map((question) => question.year).filter((year): year is number => typeof year === "number"))].sort((a, b) => b - a),
  };
}

function baseTextsGet(data: DemoDataset, params: URLSearchParams, text: Messages): Response {
  const questionCount = (id: number) => data.questions.filter((question) => question.baseTextId === id).length;
  const newest = [...DEMO_BASE_TEXTS].sort((a, b) => a.createdDaysAgo - b.createdDaysAgo || b.id - a.id);
  if (params.has("id")) {
    const id = Number(params.get("id"));
    if (!Number.isSafeInteger(id) || id < 1) return json({ error: text.invalidBaseText }, 400);
    const baseText = DEMO_BASE_TEXTS.find((entry) => entry.id === id);
    if (!baseText) return json({ error: text.baseTextNotFound }, 404);
    return json({ baseText: { id, title: baseText.title, content: baseText.content, questionCount: questionCount(id), images: demoMediaFor("baseText", id) } });
  }
  if (params.get("summary") === "1") {
    const page = Math.max(1, Math.floor(Number(params.get("page")) || 1));
    if (!Number.isSafeInteger(page)) return json({ error: text.invalidPage }, 400);
    return json({ baseTexts: newest.slice((page - 1) * 50, page * 50).map((entry) => ({ id: entry.id, title: entry.title, questionCount: questionCount(entry.id), imageCount: demoMediaFor("baseText", entry.id).length })), total: newest.length, page });
  }
  return json({ baseTexts: newest.map((entry) => ({ id: entry.id, title: entry.title, content: entry.content, questionCount: questionCount(entry.id) })) });
}

// ----------------------------------------------------------------- answers

async function attemptsPost(data: DemoDataset, request: Request, text: Messages): Promise<Response> {
  let body: Record<string, unknown>;
  try { body = await request.json() as Record<string, unknown>; } catch { return json({ error: text.invalidAnswer }, 400); }
  if (!body || typeof body !== "object") return json({ error: text.invalidAnswer }, 400);
  const questionId = Number(body.questionId);
  const selectedOption = typeof body.selectedOption === "string" && body.selectedOption.trim() ? body.selectedOption.trim().toUpperCase() : null;
  const confidence = selectedOption ? String(body.confidence || "Seguro") : "Branco";
  const requestedSession = String(body.sessionType || "Estudo");
  const sessionType = ["Estudo", "Caderno", "Revisão recomendada"].includes(requestedSession) ? requestedSession : "Estudo";
  if (!questionId || !["Seguro", "Dúvida", "Chute", "Branco"].includes(confidence)) return json({ error: text.invalidAnswer }, 400);
  const question = data.questions.find((entry) => entry.id === questionId);
  if (!question) return json({ error: text.questionNotFound }, 404);
  if (selectedOption && !question.options?.some((option) => option.label === selectedOption)) return json({ error: text.optionMismatch }, 400);
  const { result, isCorrect } = classifyAttempt(selectedOption, question.answerKey, confidence);
  // Graded in memory only: nothing is stored, so the demo history never changes.
  return json({
    attempt: { id: data.attempts.length + 1, answeredAt: sqlTimestamp(data.nowMs), selectedOption, confidence, result, isCorrect: isCorrect === null ? null : Boolean(isCorrect), sessionType },
    answerKey: question.answerKey, comment: question.comment, commentOrigin: question.commentOrigin, commentReviewStatus: question.commentReviewStatus,
    persisted: false,
  }, 201);
}

// ------------------------------------------------------------------ router

/**
 * Answers one /api/* request of a demo session. Pure: no network, no D1, no R2.
 * Every write is refused with 403, except POST /api/attempts (graded, not saved).
 */
export async function handleDemoRequest(request: Request, locale: Locale, nowMs: number = Date.now()): Promise<Response> {
  const text = DEMO_MESSAGES[locale] ?? DEMO_MESSAGES.en;
  const url = new URL(request.url);
  const path = url.pathname.replace(/\/+$/, "");
  const params = url.searchParams;
  const method = request.method.toUpperCase();
  const read = method === "GET" || method === "HEAD";
  if (!path.startsWith("/api/")) return json({ error: text.notFound }, 404);

  if (!read) {
    if (method === "POST" && path === "/api/attempts") return attemptsPost(buildDemoDataset(nowMs), request, text);
    return readOnly(text);
  }
  // Impact previews only exist to confirm a deletion, which the demo refuses.
  if (params.get("impact") === "1") return readOnly(text);

  const mediaMatch = /^\/api\/media\/(\d+)$/.exec(path);
  if (mediaMatch) return demoMediaResponse(Number(mediaMatch[1])) ?? json({ error: text.imageNotFound }, 404);

  const data = buildDemoDataset(nowMs);
  const questionMatch = /^\/api\/questions\/(\d+)$/.exec(path);
  if (questionMatch) {
    const question = data.questions.find((entry) => entry.id === Number(questionMatch[1]));
    return question ? json({ question }) : json({ error: text.questionNotFound }, 404);
  }
  const simulationMatch = /^\/api\/simulations\/(\d+)$/.exec(path);
  if (simulationMatch) {
    return Number(simulationMatch[1]) === data.simulation.id ? json({ simulation: simulationDetail(data) }) : json({ error: text.simulationNotFound }, 404);
  }
  if (/^\/api\/imports\/\d+$/.test(path)) return json({ error: text.importNotFound }, 404);

  switch (path) {
    case "/api/meta": return json(demoMeta(data));
    case "/api/dashboard": return json(demoDashboard(data));
    case "/api/questions": return questionsGet(data, params, text);
    case "/api/statistics": return json(demoStatistics(data, { period: params.get("period") || "all", from: params.get("from"), to: params.get("to"), sourceType: params.get("sourceType") }));
    case "/api/review": return json(demoReviewItems(data, params));
    case "/api/attempts": {
      const disciplineId = Number(params.get("disciplineId") || 0);
      const result = params.get("result")?.trim();
      const limit = Math.min(Math.max(Number(params.get("limit") || 100), 1), 250);
      const offset = Math.max(Number(params.get("offset") || 0), 0);
      const rows = [...data.attempts].sort(newestFirst).map((attempt) => attemptRow(data, attempt))
        .filter((row) => (!disciplineId || data.questions.find((q) => q.id === row.questionId)?.disciplineId === disciplineId) && (!result || row.result === result));
      return json({ attempts: rows.slice(offset, offset + limit), total: rows.length });
    }
    case "/api/simulations": {
      const limit = Number(params.get("limit") || 50), offset = Number(params.get("offset") || 0);
      if (!Number.isSafeInteger(offset) || offset < 0 || !Number.isSafeInteger(limit) || limit < 1) return json({ error: text.invalidPagination }, 400);
      return json({ simulations: [simulationSummary(data)].slice(offset, offset + Math.min(limit, 100)) });
    }
    case "/api/base-texts": return baseTextsGet(data, params, text);
    case "/api/classifications": return json({ questions: data.questions.filter((question) => question.classificationReviewRequired).map((question) => ({
      id: question.id, statement: question.statement, disciplineId: question.disciplineId, disciplineName: question.disciplineName, topicName: question.topicName ?? null,
      subtopic: question.subtopic ?? null, classificationMethod: question.classificationMethod, classificationConfidence: question.classificationConfidence,
      classificationReviewRequired: true, commentReviewStatus: question.commentReviewStatus, sourceType: question.sourceType,
    })) });
    case "/api/imports": return json({ imports: [] });
    case "/api/settings/entities": return json(settingsEntities(data));
    case "/api/media": {
      const owner = params.get("owner");
      const id = Number(params.get("id"));
      const exists = owner === "question" ? data.questions.some((question) => question.id === id) : owner === "baseText" ? DEMO_BASE_TEXTS.some((entry) => entry.id === id) : false;
      if (!exists) return json({ error: text.recordNotFound }, 404);
      return json({ images: listDemoMedia(owner, id) });
    }
    case "/api/media/audit": return json({ ok: true, objectsWithoutMetadata: 0, metadataWithoutObject: 0 });
  }
  return json({ error: text.notFound }, 404);
}
