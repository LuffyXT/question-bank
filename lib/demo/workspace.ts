// Demo mode workspace: serves /api/* with the same JSON contracts as the real
// API (worker/domain/api/**), reading and changing an in-memory DemoState.
// It is pure, shared logic: the server uses it with a fresh, throwaway state
// (read-only), and the visitor's browser with the state saved in its IndexedDB
// (lib/demo/client.ts). Never calls the network, D1 or R2.
// Messages follow the Worker's Portuguese text; the caller applies
// localizePayload, exactly as worker/index.ts does.
// No "@/" alias: Node loads this module directly in the tests.

import { parseAttemptHistory } from "../attempt-history.ts";
import { normalizeEntityName } from "../entities.ts";
import { WEAK_RESULTS } from "../canonical-values.ts";
import { normalizeSearchText, searchTerms } from "../settings-search.ts";
import { balancedCounts, selectedIds } from "../study-selection.ts";
import { calculateReviewPriority, daysSince, masteryWeight, reviewStatus } from "../study-metrics.ts";
import type { Question, ReviewItem, StudyMetricSummary, TopicPerformance } from "../types.ts";
import { sqlTimestamp, type DemoAttempt } from "./dataset.ts";
import { demoMediaBytes } from "./media.ts";
import { entity, ownerMedia, toQuestion, type DemoState } from "./state.ts";
import {
  fail, mediaOwnerExists, ok, parseMediaOwner, pendingClassifications, shuffled, simulationDetail, simulationSummary,
  type WorkspaceContext, type WorkspaceResult,
} from "./workspace-core.ts";
import { importDetail, importsGet } from "./workspace-imports.ts";
import { WRITE_ROUTES } from "./workspace-writes.ts";

export * from "./workspace-core.ts";
// ------------------------------------------------------------------ views

/** Read model shared by dashboard, statistics and review (same shape as the old in-memory dataset). */
export type DemoView = { nowMs: number; questions: Question[]; attempts: DemoAttempt[]; manualReviewIds: Set<number> };

export function demoView(state: DemoState, nowMs: number): DemoView {
  return { nowMs, questions: state.questions.map((row) => toQuestion(state, row)), attempts: state.attempts, manualReviewIds: new Set(state.reviewMarks) };
}

const BAD_RESULTS: readonly string[] = WEAK_RESULTS;
const CATALOG_KINDS = ["board", "organization", "contest", "role", "difficulty"] as const;

/** Study day in UTC−3, as the SQL date(answered_at, '-3 hours'). */
function studyDate(ms: number): string {
  return new Date(ms - 3 * 3_600_000).toISOString().slice(0, 10);
}

function idList(params: URLSearchParams, key: string, max: number): number[] {
  return (params.get(key) || "").split(",").map(Number).filter((value) => Number.isInteger(value) && value > 0).slice(0, max);
}

function needsReview(view: DemoView, questionId: number): boolean {
  return view.manualReviewIds.has(questionId) || view.attempts.some((attempt) => attempt.questionId === questionId && BAD_RESULTS.includes(attempt.result));
}

/** Same rule as lib/server/question-search.ts, in memory. */
export function matchesQuestionSearch(question: Question, query: string | null): boolean {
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

// --------------------------------------------------------------- questions

function questionsGet(ctx: WorkspaceContext, params: URLSearchParams): WorkspaceResult {
  const { state } = ctx;
  const view = demoView(state, ctx.nowMs);
  const active = (kind: Parameters<typeof entity>[1], id: number) => entity(state, kind, id)?.active === 1;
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
  if (CATALOG_KINDS.some((kind) => !catalogIds[kind]) || !years || years.some((year) => year < 1000 || year > 9999)) return fail("Filtros de catálogo inválidos.");
  for (const kind of CATALOG_KINDS) {
    if (catalogIds[kind]!.some((id) => !active(kind, id))) return fail("Um filtro de catálogo está inativo ou não existe.");
  }
  if (!disciplineIds || !topicIds || !subtopicIds || (multi && (disciplineId || topicId || subtopicId))) return fail("Filtros de disciplinas inválidos.");
  if (multi) {
    if (disciplineIds.some((id) => !active("discipline", id))) return fail("Uma disciplina selecionada está inativa ou não existe.");
    for (const id of topicIds) {
      const topic = entity(state, "topic", id);
      if (!topic || !topic.active || (disciplineIds.length && !disciplineIds.includes(Number(topic.parentId)))) return fail("Um assunto não pertence às disciplinas selecionadas.");
    }
    for (const id of subtopicIds) {
      const subtopic = entity(state, "subtopic", id);
      const topic = subtopic && entity(state, "topic", subtopic.parentId);
      if (!subtopic || !subtopic.active || !topic || (disciplineIds.length && !disciplineIds.includes(Number(topic.parentId))) || (topicIds.length && !topicIds.includes(topic.id)))
        return fail("Um subassunto não pertence aos filtros selecionados.");
    }
  }
  const history = parseAttemptHistory(params.get("history"));
  if (!history) return fail("Filtro de histórico inválido.");
  const status = params.get("status")?.trim() || null;
  const sourceType = params.get("sourceType")?.trim() || null;
  const commentFilter = params.get("comment")?.trim() || null;
  const random = params.get("random") === "1";
  const review = params.get("review") === "1";
  const includedIds = idList(params, "ids", 250);
  const excludedIds = idList(params, "exclude", 100);
  const pageSize = Math.min(Math.max(Number(params.get("pageSize") || params.get("limit") || 25), 1), 100);
  const page = Math.max(Number(params.get("page") || 1), 1);
  const activeDisciplines = new Set(state.entities.filter((entry) => entry.kind === "discipline" && entry.active).map((entry) => entry.id));

  const matches = view.questions.filter((question) => {
    if (!matchesQuestionSearch(question, params.get("q"))) return false;
    if (disciplineId && question.disciplineId !== disciplineId) return false;
    if (multi && !disciplineIds.length && !activeDisciplines.has(question.disciplineId)) return false;
    if (disciplineIds.length && !disciplineIds.includes(question.disciplineId)) return false;
    if (topicIds.length && !topicIds.includes(Number(question.topicId))) return false;
    if (subtopicIds.length && !subtopicIds.includes(Number(question.subtopicId))) return false;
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
    if (review && !needsReview(view, question.id)) return false;
    if (history !== "all" && view.attempts.some((attempt) => attempt.questionId === question.id) !== (history === "answered")) return false;
    if (includedIds.length && !includedIds.includes(question.id)) return false;
    if (excludedIds.includes(question.id)) return false;
    return true;
  });

  if (params.get("count") === "1") return ok({ total: matches.length });

  if (params.get("session") === "1") {
    if (!multi || !random || includedIds.length || excludedIds.length) return fail("Sessão inválida.");
    const requested = Number(params.get("quantity"));
    const groups = [...new Set(matches.map((question) => question.disciplineId))].sort((a, b) => a - b)
      .map((id) => ({ disciplineId: id, ids: matches.filter((question) => question.disciplineId === id).map((question) => question.id) }));
    const distribution = balancedCounts(groups.map((group) => group.ids.length), requested);
    if (!distribution) return fail("Há menos questões disponíveis que a quantidade solicitada.", 409, { available: matches.length });
    const buckets = groups.map((group, index) => shuffled(group.ids).slice(0, distribution[index]));
    const ids: number[] = [];
    for (let index = 0; index < requested && ids.length < requested; index++) for (const bucket of buckets) if (bucket[index]) ids.push(bucket[index]);
    return ok({ ids, distribution: groups.map((group, index) => ({ disciplineId: group.disciplineId, quantity: distribution[index] })) });
  }

  if (random) {
    const ordered = includedIds.length
      ? [...matches].sort((a, b) => includedIds.indexOf(a.id) - includedIds.indexOf(b.id))
      : shuffled(matches);
    if (params.get("batch") === "1") {
      return ok({ questions: ordered.slice(0, Math.min(pageSize, 10)).map((question) => {
        const safe = withoutAnswer(question);
        delete (safe as Partial<Question>).transcriptionAudits;
        return { ...safe, answerKey: undefined, comment: undefined, commentOrigin: undefined, commentReviewStatus: undefined };
      }) });
    }
    return ok({ question: ordered[0] ? withoutAnswer(ordered[0]) : null });
  }

  const sorted = [...matches].sort((a, b) => b.createdAt.localeCompare(a.createdAt) || b.id - a.id);
  return ok({ questions: sorted.slice((page - 1) * pageSize, page * pageSize).map(listItem), total: matches.length, page, pageSize });
}

// --------------------------------------------------------------- metrics

type Graded = DemoAttempt & { question: Question };

/** Attempts that count for statistics (same WHERE as lib/server/statistics.ts). */
function considered(view: DemoView): Graded[] {
  const byId = new Map(view.questions.map((question) => [question.id, question]));
  return view.attempts
    .map((attempt) => ({ ...attempt, question: byId.get(attempt.questionId)! }))
    .filter((attempt) => attempt.question && attempt.question.status !== "Anulada" && attempt.question.answerKey && attempt.isCorrect !== null);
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

export function demoStatistics(view: DemoView, filters: { period?: string | null; from?: string | null; to?: string | null; sourceType?: string | null } = {}) {
  const period = filters.period || "all";
  const today = studyDate(view.nowMs);
  const shift = (days: number) => studyDate(view.nowMs - days * 86_400_000);
  const attempts = considered(view).filter((attempt) => {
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
  const now = new Date(view.nowMs);
  const strongestTopic = [...byTopic].filter((item) => item.considered >= 5)
    .sort((a, b) => b.masteryPercent - a.masteryPercent || b.considered - a.considered)[0] ?? null;
  const reviewTopic = [...byTopic].filter((item) => item.considered > 0)
    .map((item) => ({ ...item, reviewScore: Math.round((100 - item.masteryPercent) + item.errors * 4 + item.doubts * 2 + item.guesses * 2 + Math.min(daysSince(item.lastAttemptAt, now) ?? 0, 30)) }))
    .sort((a, b) => (b.reviewScore || 0) - (a.reviewScore || 0) || b.considered - a.considered)[0] ?? null;
  return { period, from: filters.from || null, to: filters.to || null, summary: summaryOnly(aggregate(attempts)), byDiscipline, byTopic, bySubtopic, timeline, strongestTopic, reviewTopic };
}

function attemptRow(view: DemoView, attempt: DemoAttempt) {
  const question = view.questions.find((entry) => entry.id === attempt.questionId);
  return {
    id: attempt.id, questionId: attempt.questionId, selectedOption: attempt.selectedOption, confidence: attempt.confidence,
    result: attempt.result, isCorrect: attempt.isCorrect, sessionType: attempt.sessionType, simulationId: attempt.simulationId,
    answeredAt: attempt.answeredAt, statement: question?.statement ?? "", disciplineName: question?.disciplineName ?? "", topicName: question?.topicName ?? null,
  };
}

const newestFirst = (a: DemoAttempt, b: DemoAttempt) => b.answeredAt.localeCompare(a.answeredAt) || b.id - a.id;

export function demoDashboard(view: DemoView) {
  const all = demoStatistics(view, { period: "all" });
  const today = studyDate(view.nowMs);
  const todays = considered(view).filter((attempt) => studyDate(attempt.answeredAtMs) === today);
  const metrics = aggregate(todays);
  const summary = { ...summaryOnly(metrics), doubtCorrect: 0, guessCorrect: 0 };
  return {
    questionCount: view.questions.filter((question) => question.status !== "Anulada").length,
    answeredToday: summary.considered,
    correctToday: summary.correct,
    wrongToday: summary.errors,
    overallAttempts: all.summary.considered,
    grossAccuracy: all.summary.grossPercent,
    masteryRate: all.summary.masteryPercent,
    needsReview: view.questions.filter((question) => needsReview(view, question.id)).length,
    recentAttempts: [...view.attempts].sort(newestFirst).slice(0, 5).map((attempt) => attemptRow(view, attempt)),
    today: summary,
    strongestTopic: all.strongestTopic,
    reviewTopic: all.reviewTopic,
  };
}

// ------------------------------------------------------------------ review

export function demoReviewItems(view: DemoView, params: URLSearchParams) {
  const graded = considered(view);
  const topicMastery = new Map(groupBy(graded, (attempt) => String(attempt.question.topicId)).map((group) => [group[0].question.topicId, aggregate(group).masteryPercent]));
  const now = new Date(view.nowMs);
  const clean = (key: string) => params.get(key)?.trim() || null;
  const items: ReviewItem[] = view.questions.map((question) => {
    const own = view.attempts.filter((attempt) => attempt.questionId === question.id).sort((a, b) => a.id - b.id);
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
    const manualMarked = view.manualReviewIds.has(question.id);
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
  const rotation = Math.floor(view.nowMs / 86_400_000);
  items.sort((a, b) => b.priorityScore - a.priorityScore || ((a.id * 37 + rotation) % 97) - ((b.id * 37 + rotation) % 97));
  const offset = Math.max(Number(params.get("offset") || 0), 0);
  const limit = Math.min(Math.max(Number(params.get("limit") || 100), 1), 250);
  return { items: items.slice(offset, offset + limit), total: items.length };
}

// ------------------------------------------------------------- mock exams

// --------------------------------------------------------------- settings

function relatedCount(state: DemoState, kind: string, id: number): number {
  const questions = state.questions;
  const candidates = state.candidates;
  const children = (childKind: string) => state.entities.filter((entry) => entry.kind === childKind && entry.parentId === id).length;
  switch (kind) {
    case "discipline": return questions.filter((q) => q.disciplineId === id).length + candidates.filter((c) => c.disciplineId === id).length + children("topic");
    case "topic": return questions.filter((q) => q.topicId === id).length + candidates.filter((c) => c.topicId === id).length + children("subtopic");
    case "subtopic": return questions.filter((q) => q.subtopicId === id).length + candidates.filter((c) => c.subtopicId === id).length;
    case "board": return questions.filter((q) => q.boardId === id).length + candidates.filter((c) => c.boardId === id).length;
    case "organization": return questions.filter((q) => q.organizationId === id).length + candidates.filter((c) => c.organizationId === id).length;
    case "contest": return questions.filter((q) => q.contestId === id).length + candidates.filter((c) => c.contestId === id).length;
    case "role": return questions.filter((q) => q.roleId === id).length + candidates.filter((c) => c.roleId === id).length;
    case "difficulty": return questions.filter((q) => q.difficultyId === id).length + candidates.filter((c) => c.difficultyId === id).length;
    default: return 0;
  }
}

function settingsEntities(state: DemoState) {
  const name = (kind: Parameters<typeof entity>[1], id: number | null) => entity(state, kind, id)?.name ?? "";
  const byOrder = (a: { sortOrder: number; name: string }, b: { sortOrder: number; name: string }) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name);
  const of = (kind: string) => state.entities.filter((entry) => entry.kind === kind);
  const row = (entry: (typeof state.entities)[number], parentName: string | null) => ({
    id: entry.id, kind: entry.kind, name: entry.name, normalizedName: normalizeEntityName(entry.name), active: entry.active, sortOrder: entry.sortOrder,
    parentId: entry.parentId, parentName, relatedCount: relatedCount(state, entry.kind, entry.id),
  });
  const disciplines = of("discipline").sort(byOrder).map((entry) => row(entry, null));
  const topics = of("topic").sort((a, b) => name("discipline", a.parentId).localeCompare(name("discipline", b.parentId)) || byOrder(a, b))
    .map((entry) => row(entry, name("discipline", entry.parentId)));
  const topicOf = (subtopic: (typeof state.entities)[number]) => entity(state, "topic", subtopic.parentId);
  const subtopics = of("subtopic").sort((a, b) => {
    const ta = topicOf(a), tb = topicOf(b);
    return name("discipline", ta?.parentId ?? null).localeCompare(name("discipline", tb?.parentId ?? null)) || (ta?.name ?? "").localeCompare(tb?.name ?? "") || byOrder(a, b);
  }).map((entry) => { const topic = topicOf(entry); return row(entry, `${name("discipline", topic?.parentId ?? null)} → ${topic?.name ?? ""}`); });
  const catalog = state.entities.filter((entry) => (CATALOG_KINDS as readonly string[]).includes(entry.kind))
    .sort((a, b) => a.kind.localeCompare(b.kind) || byOrder(a, b)).map((entry) => row(entry, null));
  const temporaryImports = state.imports.filter((entry) => !entry.isFinalized && !["Importado", "Efetivada"].includes(entry.status))
    .sort((a, b) => b.importedAt.localeCompare(a.importedAt) || b.id - a.id).slice(0, 100)
    .map((entry) => ({ id: entry.id, originalName: entry.originalName, status: entry.status, candidateCount: entry.detectedQuestionCount, importedAt: entry.importedAt,
      updatedAt: entry.updatedAt, lastActivityAt: entry.lastActivityAt || entry.updatedAt,
      confirmedCount: state.candidates.filter((candidate) => candidate.importId === entry.id && candidate.reviewState === "Importada").length }));
  return { entities: [...disciplines, ...topics, ...subtopics, ...catalog], temporaryImports, technicalLogCount: 0 };
}

export function demoMeta(state: DemoState, includeInactive = false) {
  const visible = (kind: string) => state.entities.filter((entry) => entry.kind === kind && (includeInactive || entry.active))
    .sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name));
  const catalog = (kind: string) => visible(kind).map((entry) => ({ id: entry.id, kind: entry.kind, name: entry.name, normalizedName: normalizeEntityName(entry.name), active: entry.active, sortOrder: entry.sortOrder }));
  return {
    disciplines: visible("discipline").map((entry) => ({ id: entry.id, name: entry.name, slug: entry.slug, normalizedName: normalizeEntityName(entry.name), active: entry.active, sortOrder: entry.sortOrder })),
    topics: visible("topic").map((entry) => ({ id: entry.id, disciplineId: entry.parentId, name: entry.name, normalizedName: normalizeEntityName(entry.name), active: entry.active, sortOrder: entry.sortOrder })),
    subtopics: visible("subtopic").map((entry) => ({ id: entry.id, parentId: entry.parentId, name: entry.name, normalizedName: normalizeEntityName(entry.name), active: entry.active, sortOrder: entry.sortOrder })),
    boards: catalog("board"),
    organizations: catalog("organization"),
    contests: catalog("contest"),
    roles: catalog("role"),
    difficulties: catalog("difficulty"),
    years: [...new Set(state.questions.map((question) => question.year).filter((year): year is number => typeof year === "number"))].sort((a, b) => b - a),
  };
}

function baseTextsGet(state: DemoState, params: URLSearchParams): WorkspaceResult {
  const questionCount = (id: number) => state.questions.filter((question) => question.baseTextId === id).length;
  const newest = [...state.baseTexts].sort((a, b) => b.createdAt.localeCompare(a.createdAt) || b.id - a.id);
  if (params.has("id")) {
    const id = Number(params.get("id"));
    if (!Number.isSafeInteger(id) || id < 1) return fail("Texto-base inválido.");
    const baseText = state.baseTexts.find((entry) => entry.id === id);
    if (!baseText) return fail("Texto-base não encontrado.", 404);
    return ok({ baseText: { id, title: baseText.title, content: baseText.content, questionCount: questionCount(id), images: ownerMedia(state, "baseText", id) } });
  }
  if (params.get("summary") === "1") {
    const page = Math.max(1, Math.floor(Number(params.get("page")) || 1));
    if (!Number.isSafeInteger(page)) return fail("Página inválida.");
    return ok({ baseTexts: newest.slice((page - 1) * 50, page * 50).map((entry) => ({ id: entry.id, title: entry.title, questionCount: questionCount(entry.id), imageCount: ownerMedia(state, "baseText", entry.id).length })), total: newest.length, page });
  }
  return ok({ baseTexts: newest.map((entry) => ({ id: entry.id, title: entry.title, content: entry.content, questionCount: questionCount(entry.id) })) });
}

// ------------------------------------------------------------------ reads

async function read(ctx: WorkspaceContext, path: string, params: URLSearchParams): Promise<WorkspaceResult> {
  const { state } = ctx;
  const mediaMatch = /^\/api\/media\/(\d+)$/.exec(path);
  if (mediaMatch) {
    const row = state.media.find((entry) => entry.id === Number(mediaMatch[1]));
    if (!row) return fail("Imagem não encontrada.", 404);
    if (row.builtIn) {
      const bytes = demoMediaBytes(row.sourceId ?? row.id);
      return bytes ? { status: 200, binary: { data: bytes, mimeType: row.mimeType }, changed: false } : fail("Imagem não encontrada.", 404);
    }
    const blob = await ctx.blobs?.get(row.id);
    return blob ? { status: 200, binary: { data: blob, mimeType: row.mimeType }, changed: false } : fail("Imagem não encontrada.", 404);
  }
  const questionMatch = /^\/api\/questions\/(\d+)$/.exec(path);
  if (questionMatch) {
    const id = Number(questionMatch[1]);
    const row = state.questions.find((entry) => entry.id === id);
    if (!row) return fail("Questão não encontrada.", 404);
    if (params.get("impact") === "1") return WRITE_ROUTES.questionImpact(ctx, id);
    return ok({ question: toQuestion(state, row) });
  }
  const simulationMatch = /^\/api\/simulations\/(\d+)$/.exec(path);
  if (simulationMatch) {
    const id = Number(simulationMatch[1]);
    const simulation = state.simulations.find((entry) => entry.id === id);
    if (!simulation) return fail("Simulado não encontrado.", 404);
    if (params.get("impact") === "1") return WRITE_ROUTES.simulationImpact(ctx, id);
    return ok({ simulation: simulationDetail(state, simulation) });
  }
  const importMatch = /^\/api\/imports\/(\d+)$/.exec(path);
  if (importMatch) {
    const detail = importDetail(state, Number(importMatch[1]));
    return detail ? ok({ import: detail }) : fail("Importação não encontrada.", 404);
  }

  switch (path) {
    case "/api/meta": return ok(demoMeta(state, params.get("includeInactive") === "1"));
    case "/api/dashboard": return ok(demoDashboard(demoView(state, ctx.nowMs)));
    case "/api/questions": return questionsGet(ctx, params);
    case "/api/statistics": return ok(demoStatistics(demoView(state, ctx.nowMs), { period: params.get("period") || "all", from: params.get("from"), to: params.get("to"), sourceType: params.get("sourceType") }));
    case "/api/review": return ok(demoReviewItems(demoView(state, ctx.nowMs), params));
    case "/api/attempts": {
      const view = demoView(state, ctx.nowMs);
      const disciplineId = Number(params.get("disciplineId") || 0);
      const result = params.get("result")?.trim();
      const limit = Math.min(Math.max(Number(params.get("limit") || 100), 1), 250);
      const offset = Math.max(Number(params.get("offset") || 0), 0);
      const rows = [...state.attempts].sort(newestFirst).map((attempt) => attemptRow(view, attempt))
        .filter((row) => (!disciplineId || view.questions.find((q) => q.id === row.questionId)?.disciplineId === disciplineId) && (!result || row.result === result));
      return ok({ attempts: rows.slice(offset, offset + limit), total: rows.length });
    }
    case "/api/simulations": {
      const limit = Number(params.get("limit") || 50), offset = Number(params.get("offset") || 0);
      if (!Number.isSafeInteger(offset) || offset < 0 || !Number.isSafeInteger(limit) || limit < 1) return fail("Paginação inválida.");
      const sorted = [...state.simulations].sort((a, b) => b.createdAtMs - a.createdAtMs || b.id - a.id);
      return ok({ simulations: sorted.slice(offset, offset + Math.min(limit, 100)).map(simulationSummary) });
    }
    case "/api/base-texts": return baseTextsGet(state, params);
    case "/api/classifications": return ok({ questions: pendingClassifications(state) });
    case "/api/imports": return ok(importsGet(state));
    case "/api/settings/entities": {
      if (params.get("impact") === "1") return WRITE_ROUTES.entityImpactGet(ctx, params);
      return ok(settingsEntities(state));
    }
    case "/api/media": {
      const owner = parseMediaOwner(params.get("owner"));
      const id = Number(params.get("id"));
      if (!owner || !mediaOwnerExists(state, owner, id)) return fail("Registro não encontrado.", 404);
      return ok({ images: ownerMedia(state, owner, id) });
    }
    case "/api/media/audit": return ok({ ok: true, objectsWithoutMetadata: 0, metadataWithoutObject: 0 });
  }
  return fail("Não encontrado.", 404);
}

// ------------------------------------------------------------------ router

async function readJson(request: Request): Promise<Record<string, unknown> | null> {
  try {
    const value = await request.json();
    return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : null;
  } catch {
    return null;
  }
}

/**
 * Answers one /api/* request against the workspace state.
 * Reads never change the state; writes change `ctx.state` in place and return `changed: true`.
 */
export async function runWorkspace(ctx: WorkspaceContext, request: Request): Promise<WorkspaceResult> {
  const url = new URL(request.url);
  const path = url.pathname.replace(/\/+$/, "");
  const method = request.method.toUpperCase();
  if (!path.startsWith("/api/")) return fail("Não encontrado.", 404);
  if (method === "GET" || method === "HEAD") return read(ctx, path, url.searchParams);
  const route = WRITE_ROUTES.match(method, path);
  if (!route) return fail("Não encontrado.", 404);
  // Multipart uploads are read by the route itself; every other write is JSON.
  const body = route.raw ? null : await readJson(request);
  return route.run(ctx, { request, body, params: url.searchParams, id: route.id });
}

export { sqlTimestamp };
