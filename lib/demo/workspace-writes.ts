// Writes of the demo workspace. Each route repeats the validation, integrity
// rules and response shape of the real route in worker/domain/api/**, but
// changes the in-memory DemoState instead of D1/R2.
// No "@/" alias: Node loads this module directly in the tests.

import { classifyAttempt } from "../attempt-result.ts";
import { ANSWER_CONFIDENCES, ATTEMPT_CONFIDENCES, CLASSIFICATION_CONFIDENCES, CLASSIFICATION_METHODS, CLOSED_CANDIDATE_STATES, COMMENT_ORIGINS, COMMENT_REVIEW_STATUSES, QUESTION_STATUSES, SESSION_TYPES, TIMER_MODES, isOneOf } from "../canonical-values.ts";
import { cleanEntityName, normalizeEntityName, slugifyEntity, type EntityKind } from "../entities.ts";
import { classifyQuestionText } from "../import-parser.ts";
import { MAX_IMAGE_BYTES, validateImage } from "../media-validation.ts";
import { questionMetadataError, questionOptionsError } from "../question-validation.ts";
import { balancedCounts, selectedIds } from "../study-selection.ts";
import { calculateMetrics } from "../study-metrics.ts";
import type { QuestionOption } from "../types.ts";
import { parseQuestionYear } from "../year.ts";
import { entity, nextId, toQuestion, type DemoEntity, type DemoQuestionRow, type DemoSimulationRow, type DemoState } from "./state.ts";
import {
  clean, copyMedia, done, fail, hierarchyError, mediaOwnerExists, now, ok, parseMediaOwner, pendingClassifications, removeMedia, shuffled, simulationDetail,
  type RouteInput, type WorkspaceContext, type WorkspaceResult,
} from "./workspace-core.ts";
import { IMPORT_ROUTES, refreshImportStatus, removeImportStaging } from "./workspace-imports.ts";

type Route = (ctx: WorkspaceContext, input: RouteInput) => Promise<WorkspaceResult> | WorkspaceResult;

const commentOrigins = new Set<string>(COMMENT_ORIGINS);
const commentStatuses = new Set<string>(COMMENT_REVIEW_STATUSES);
const classificationMethods = new Set<string>(CLASSIFICATION_METHODS);
const classificationConfidences = new Set<string>(CLASSIFICATION_CONFIDENCES);
const CATALOG_KINDS = ["board", "organization", "contest", "role", "difficulty"] as const;
type CatalogKind = (typeof CATALOG_KINDS)[number];
const ENTITY_KINDS: EntityKind[] = ["discipline", "topic", "subtopic", ...CATALOG_KINDS];
const MAX_SORT_ORDER = 100_000;
const validId = (id: number) => Number.isSafeInteger(id) && id > 0;

/** Same as lib/server/answer-regrade.ts: an annulled question (or key "ANULADA") has no key. */
export function effectiveAnswerKey(status: string | null | undefined, answerKey: string | null | undefined) {
  if (status === "Anulada") return null;
  const key = answerKey?.trim().toUpperCase() || null;
  return key === "ANULADA" ? null : key;
}

function simulationTotals(simulation: DemoSimulationRow) {
  const metrics = calculateMetrics(simulation.questions.filter((item) => item.isCorrect !== null)
    .map((item) => ({ isCorrect: item.isCorrect, confidence: item.selectedOption ? item.confidence : "Branco", result: item.result })));
  simulation.correctCount = metrics.correct; simulation.errorCount = metrics.errors; simulation.blankCount = metrics.blanks;
  simulation.safeCorrectCount = metrics.safeCorrect; simulation.doubtCorrectCount = metrics.doubtCorrect; simulation.guessCorrectCount = metrics.guessCorrect;
  simulation.grossPercent = metrics.grossPercent; simulation.masteryPercent = metrics.masteryPercent;
}

/** Same rule as answerKeyRegradeForChanges: every attempt and every finished mock exam answer is graded again. */
function regrade(state: DemoState, changes: Map<number, string | null>) {
  if (!changes.size) return { attempts: 0, simulations: 0 };
  let attempts = 0;
  for (const attempt of state.attempts) {
    if (!changes.has(attempt.questionId)) continue;
    attempts += 1;
    const graded = classifyAttempt(attempt.selectedOption, changes.get(attempt.questionId), attempt.confidence);
    attempt.result = graded.result; attempt.isCorrect = graded.isCorrect;
  }
  let simulations = 0;
  for (const simulation of state.simulations) {
    if (simulation.status !== "Finalizado" || !simulation.questions.some((item) => changes.has(item.questionId))) continue;
    simulations += 1;
    for (const item of simulation.questions) {
      if (!changes.has(item.questionId)) continue;
      const confidence = item.selectedOption ? item.confidence : "Branco";
      const graded = classifyAttempt(item.selectedOption || null, changes.get(item.questionId), confidence);
      item.result = graded.result; item.isCorrect = graded.isCorrect;
    }
    simulationTotals(simulation);
  }
  return { attempts, simulations };
}

function catalogValue(state: DemoState, kind: CatalogKind, rawId: unknown, fallback: unknown) {
  const id = Number(rawId || 0);
  const row = id ? entity(state, kind, id) : undefined;
  return row ? { id: row.id, name: row.name } : { id: null, name: clean(fallback) };
}

type OptionInput = { label: string; content: string; position: number };
function optionsFrom(raw: unknown): OptionInput[] {
  if (!Array.isArray(raw)) return [];
  return raw.map((option: Record<string, unknown>, position: number) => ({ label: clean(option?.label)?.toUpperCase() ?? "", content: clean(option?.content) ?? "", position }))
    .filter((option) => option.label && option.content);
}

function withOptionIds(state: DemoState, options: OptionInput[]): QuestionOption[] {
  return options.map((option) => ({ id: nextId(state, "option"), label: option.label, content: option.content, position: option.position }));
}

// --------------------------------------------------------------- questions

function parseQuestionBody(state: DemoState, body: Record<string, unknown>) {
  const validationError = questionMetadataError(body) || questionOptionsError(body.options);
  if (validationError) return { error: validationError };
  const year = parseQuestionYear(body.year);
  if (year === undefined) return { error: "Informe um ano válido com quatro dígitos (AAAA)." };
  const statement = clean(body.statement);
  const disciplineId = Number(body.disciplineId);
  const options = optionsFrom(body.options);
  const annulled = clean(body.status) === "Anulada" || clean(body.answerKey)?.toUpperCase() === "ANULADA";
  const answerKey = annulled ? null : clean(body.answerKey)?.toUpperCase() ?? null;
  if (!statement || !disciplineId || options.length < 2) return { error: "Informe disciplina, enunciado e pelo menos duas alternativas." };
  if (answerKey && !options.some((option) => option.label === answerKey)) return { error: "O gabarito deve corresponder a uma das alternativas." };
  if (new Set(options.map((option) => option.label)).size !== options.length) return { error: "As alternativas devem ter rótulos diferentes." };
  const topicId = Number(body.topicId || 0) || null;
  const subtopicId = Number(body.subtopicId || 0) || null;
  if (clean(body.topicName) && !topicId) return { error: "Selecione o assunto existente ou use Criar e selecionar." };
  if (clean(body.subtopic) && !subtopicId) return { error: "Selecione o subassunto existente ou use Criar e selecionar." };
  const commentOrigin = clean(body.commentOrigin) ?? "Não informada";
  const commentReviewStatus = clean(body.commentReviewStatus) ?? "Não revisado";
  return {
    value: {
      year, statement, disciplineId, options, annulled, answerKey, topicId, subtopicId,
      commentOrigin: commentOrigins.has(commentOrigin) ? commentOrigin : "Não informada",
      commentReviewStatus: commentStatuses.has(commentReviewStatus) ? commentReviewStatus : "Não revisado",
      catalog: {
        difficulty: catalogValue(state, "difficulty", body.difficultyId, body.difficulty || "Média"),
        board: catalogValue(state, "board", body.boardId, body.board),
        organization: catalogValue(state, "organization", body.organizationId, body.organization),
        contest: catalogValue(state, "contest", body.contestId, body.contest),
        role: catalogValue(state, "role", body.roleId, body.role),
      },
    },
  };
}

const questionCreate: Route = (ctx, { body }) => {
  const { state } = ctx;
  if (!body) return fail("Não foi possível salvar a questão. Seus dados foram preservados na tela.", 500);
  const parsed = parseQuestionBody(state, body);
  if (!parsed.value) return fail(parsed.error!);
  const value = parsed.value;
  const hierarchy = hierarchyError(state, value.disciplineId, value.topicId, value.subtopicId);
  if (hierarchy) return fail(hierarchy);
  const method = clean(body.classificationMethod) ?? "Manual";
  const confidence = clean(body.classificationConfidence) ?? "Alta";
  const requestedBase = Number(body.baseTextId || 0);
  let baseTextId = requestedBase && state.baseTexts.some((entry) => entry.id === requestedBase) ? requestedBase : null;
  const baseContent = clean(body.baseTextContent);
  if (!baseTextId && baseContent) {
    baseTextId = nextId(state, "baseText");
    state.baseTexts.push({ id: baseTextId, title: clean(body.baseTextTitle), content: baseContent, createdAt: now(ctx) });
  }
  const id = nextId(state, "question");
  const { catalog } = value;
  state.questions.push({
    id, statement: value.statement!, baseTextId, disciplineId: value.disciplineId, topicId: value.topicId, subtopicId: value.subtopicId,
    subtopic: clean(body.subtopic), classificationMethod: classificationMethods.has(method) ? method : "Manual",
    classificationConfidence: classificationConfidences.has(confidence) ? confidence : "Alta",
    classificationReviewRequired: Boolean(body.classificationReviewRequired), answerKey: value.answerKey, comment: clean(body.comment),
    commentOrigin: value.commentOrigin, commentReviewStatus: value.commentReviewStatus,
    difficulty: catalog.difficulty.name ?? "Média", difficultyId: catalog.difficulty.id, board: catalog.board.name, boardId: catalog.board.id,
    organization: catalog.organization.name, organizationId: catalog.organization.id, contest: catalog.contest.name, contestId: catalog.contest.id,
    role: catalog.role.name, roleId: catalog.role.id, year: value.year, originalNumber: clean(body.originalNumber),
    sourceType: clean(body.sourceType) ?? "Manual", sourceName: clean(body.sourceName), notes: clean(body.notes),
    status: value.annulled ? "Anulada" : clean(body.status) ?? (value.answerKey ? "Ativa" : "Sem gabarito"),
    transcriptionCorrected: Boolean(body.transcriptionCorrected), createdAt: now(ctx), updatedAt: now(ctx),
    options: withOptionIds(state, value.options), audits: [],
  });
  return done({ question: toQuestion(state, state.questions.at(-1)!) }, 201);
};

const questionUpdate: Route = async (ctx, { body, id }) => {
  const { state } = ctx;
  const row = state.questions.find((entry) => entry.id === id);
  if (!row) return fail("Questão não encontrada.", 404);
  if (!body) return fail("Não foi possível atualizar a questão.", 500);
  const current = toQuestion(state, row);
  const parsed = parseQuestionBody(state, body);
  if (!parsed.value) return fail(parsed.error!);
  const value = parsed.value;
  const contentChanges = ([
    ["statement", current.statement, value.statement!],
    ["base_text", current.baseTextContent || "", clean(body.baseTextContent) || ""],
    ["options", JSON.stringify(current.options?.map((option) => ({ label: option.label, content: option.content })) || []), JSON.stringify(value.options.map((option) => ({ label: option.label, content: option.content })))],
  ] as Array<[string, string, string]>).filter((entry) => entry[1] !== entry[2]);
  if (current.sourceType === "Oficial" && contentChanges.length && !body.transcriptionCorrectionConfirmed) {
    return fail("ALTERAÇÃO DE QUESTÃO OFICIAL", 409, { confirmationRequired: true, message: "Você está alterando o conteúdo original de uma questão oficial. Deseja registrar esta alteração como correção de transcrição?" });
  }
  const hierarchy = hierarchyError(state, value.disciplineId, value.topicId, value.subtopicId, current);
  if (hierarchy) return fail(hierarchy);
  let baseTextId = row.baseTextId;
  const baseTextContent = clean(body.baseTextContent);
  const baseTextTitle = clean(body.baseTextTitle);
  const requestedBaseTextId = Number(body.baseTextId || 0) || null;
  let copyFrom: number | null = null;
  if (requestedBaseTextId && requestedBaseTextId !== baseTextId) {
    if (!state.baseTexts.some((entry) => entry.id === requestedBaseTextId)) return fail("Texto-base não encontrado.");
    baseTextId = requestedBaseTextId;
  } else if (requestedBaseTextId && requestedBaseTextId === baseTextId && !baseTextContent) {
    // Same ID without content: keep the current link.
  } else if (baseTextContent) {
    // Copy on edit: another question may use the same original base text.
    if (baseTextContent !== current.baseTextContent || baseTextTitle !== current.baseTextTitle) {
      copyFrom = row.baseTextId;
      baseTextId = nextId(state, "baseText");
      state.baseTexts.push({ id: baseTextId, title: baseTextTitle, content: baseTextContent, createdAt: now(ctx) });
    }
  } else {
    baseTextId = null;
  }
  if (copyFrom) {
    for (const image of state.media.filter((entry) => entry.owner === "baseText" && entry.ownerId === copyFrom)) {
      try { await copyMedia(ctx, image.id, "baseText", baseTextId!); }
      catch { return fail("A alteração não foi concluída. Confira o texto-base e as imagens; tente novamente.", 500); }
    }
  }
  const newStatus = value.annulled ? "Anulada" : clean(body.status) ?? (value.answerKey ? "Ativa" : "Sem gabarito");
  const nextKey = effectiveAnswerKey(newStatus, value.answerKey);
  const answerKeyChanged = effectiveAnswerKey(row.status, row.answerKey) !== nextKey;
  const method = clean(body.classificationMethod) ?? row.classificationMethod;
  const confidence = clean(body.classificationConfidence) ?? row.classificationConfidence;
  const official = current.sourceType === "Oficial" && contentChanges.length > 0;
  const { catalog } = value;
  Object.assign(row, {
    statement: value.statement!, baseTextId, disciplineId: value.disciplineId, topicId: value.topicId, subtopicId: value.subtopicId,
    subtopic: value.subtopicId ? entity(state, "subtopic", value.subtopicId)?.name ?? null : null,
    classificationMethod: classificationMethods.has(method) ? method : row.classificationMethod,
    classificationConfidence: classificationConfidences.has(confidence) ? confidence : row.classificationConfidence,
    classificationReviewRequired: Boolean(body.classificationReviewRequired), answerKey: value.answerKey, comment: clean(body.comment),
    commentOrigin: value.commentOrigin, commentReviewStatus: value.commentReviewStatus,
    difficulty: catalog.difficulty.name ?? "Média", difficultyId: catalog.difficulty.id, board: catalog.board.name, boardId: catalog.board.id,
    organization: catalog.organization.name, organizationId: catalog.organization.id, contest: catalog.contest.name, contestId: catalog.contest.id,
    role: catalog.role.name, roleId: catalog.role.id, year: value.year, originalNumber: clean(body.originalNumber),
    sourceType: official ? "Oficial" : clean(body.sourceType) ?? "Manual", sourceName: clean(body.sourceName), notes: clean(body.notes),
    status: newStatus, transcriptionCorrected: Boolean(body.transcriptionCorrected) || official, updatedAt: now(ctx),
    options: withOptionIds(state, value.options),
  } satisfies Partial<DemoQuestionRow>);
  if (official) {
    for (const [field, oldValue, newValue] of contentChanges) row.audits.push({ id: nextId(state, "audit"), field, oldValue, newValue, createdAt: now(ctx) });
  }
  const regraded = answerKeyChanged ? regrade(state, new Map([[row.id, nextKey]])) : { attempts: 0, simulations: 0 };
  return done({ question: toQuestion(state, row), answerKeyChanged, recalculatedAttempts: regraded.attempts, recalculatedSimulations: regraded.simulations });
};

type Dependency = { label: string; count: number; consequence: string };
type DeletionImpact = { name: string; dependencies: Dependency[]; requiresPermanent: boolean; preservesQuestions?: boolean };
const relation = (label: string, count: number, consequence: string): Dependency => ({ label, count, consequence });

function questionImpactOf(state: DemoState, id: number): DeletionImpact | null {
  const row = state.questions.find((entry) => entry.id === id);
  if (!row) return null;
  const attempts = state.attempts.filter((attempt) => attempt.questionId === id).length;
  const simulations = state.simulations.reduce((total, simulation) => total + simulation.questions.filter((item) => item.questionId === id).length, 0);
  const marks = state.reviewMarks.includes(id) ? 1 : 0;
  const origins = state.candidates.filter((candidate) => candidate.confirmedQuestionId === id);
  const media = state.media.filter((image) => (image.owner === "question" && image.ownerId === id) || (image.owner === "candidate" && origins.some((candidate) => candidate.id === image.ownerId))).length;
  const shared = row.baseTextId ? state.questions.filter((entry) => entry.baseTextId === row.baseTextId && entry.id !== id).length : 0;
  const dependencies = [
    relation("Tentativas", attempts, "Serão excluídas do Histórico e das estatísticas."),
    relation("Vínculos de simulado", simulations, "A questão será retirada dos simulados; os demais itens permanecem e os resultados serão recalculados."),
    relation("Marcações de revisão", marks, "Serão excluídas."),
    relation("Auditorias de transcrição", row.audits.length, "Serão excluídas com a questão."),
    relation("Imagens", media, "As imagens exclusivas serão removidas do armazenamento e do banco."),
    relation("Candidatas de importação", origins.length, "As candidatas de origem e seus dados exclusivos serão removidos; outras candidatas da importação permanecem."),
    relation("Texto-base vinculado", row.baseTextId ? 1 : 0, shared ? `Será preservado para outras ${shared} questão(ões).` : "Será removido se nenhuma outra questão ou candidata o utilizar."),
  ].filter((entry) => entry.count > 0);
  return { name: row.statement, dependencies, requiresPermanent: attempts + simulations > 0 };
}

/** Same effect as permanentlyDeleteQuestions: history, mock exam items, staging origins, exclusive images and orphan passages. */
export async function deleteQuestions(ctx: WorkspaceContext, ids: number[]) {
  const { state } = ctx;
  const set = new Set(ids);
  state.attempts = state.attempts.filter((attempt) => !set.has(attempt.questionId));
  for (const simulation of [...state.simulations]) {
    if (!simulation.questions.some((item) => set.has(item.questionId))) continue;
    simulation.questions = simulation.questions.filter((item) => !set.has(item.questionId));
    if (!simulation.questions.length) {
      for (const attempt of state.attempts) if (attempt.simulationId === simulation.id) attempt.simulationId = null;
      state.simulations = state.simulations.filter((entry) => entry.id !== simulation.id);
    } else {
      simulation.totalQuestions = simulation.questions.length;
      simulation.currentPosition = Math.min(simulation.currentPosition, simulation.questions.length - 1);
      simulationTotals(simulation);
    }
  }
  const origins = state.candidates.filter((candidate) => candidate.confirmedQuestionId !== null && set.has(candidate.confirmedQuestionId));
  const originIds = new Set(origins.map((candidate) => candidate.id));
  const baseIds = new Set(state.questions.filter((row) => set.has(row.id) && row.baseTextId).map((row) => row.baseTextId!));
  const orphanBase = (baseId: number) => !state.questions.some((row) => row.baseTextId === baseId && !set.has(row.id))
    && !state.importBaseTexts.some((base) => base.confirmedBaseTextId === baseId && !origins.some((candidate) => candidate.baseTextCandidateId === base.id));
  const mediaIds = state.media.filter((image) => (image.owner === "question" && set.has(image.ownerId))
    || (image.owner === "candidate" && originIds.has(image.ownerId))
    || (image.owner === "baseText" && baseIds.has(image.ownerId) && orphanBase(image.ownerId))).map((image) => image.id);
  await removeMedia(ctx, mediaIds);
  const touchedImports = new Set(origins.map((candidate) => candidate.importId));
  state.candidates = state.candidates.filter((candidate) => !originIds.has(candidate.id));
  state.questions = state.questions.filter((row) => !set.has(row.id));
  state.reviewMarks = state.reviewMarks.filter((questionId) => !set.has(questionId));
  state.baseTexts = state.baseTexts.filter((base) => !baseIds.has(base.id) || !orphanBase(base.id));
  for (const importId of touchedImports) {
    state.importBaseTexts = state.importBaseTexts.filter((base) => base.importId !== importId || state.candidates.some((candidate) => candidate.baseTextCandidateId === base.id));
    const empty = !state.candidates.some((candidate) => candidate.importId === importId) && !state.importBaseTexts.some((base) => base.importId === importId);
    if (empty) state.imports = state.imports.filter((entry) => entry.id !== importId && entry.parentImportId !== importId);
  }
}

const questionDelete: Route = async (ctx, { id, params }) => {
  if (!id) return fail("Questão inválida.");
  const impact = questionImpactOf(ctx.state, id);
  if (!impact) return fail("Questão não encontrada.", 404);
  if (impact.requiresPermanent && params.get("permanent") !== "1") {
    return fail("A questão possui histórico. Consulte os relacionamentos antes de confirmar a exclusão permanente.", 409, { impact });
  }
  await deleteQuestions(ctx, [id]);
  const count = (label: string) => impact.dependencies.find((entry) => entry.label === label)?.count ?? 0;
  return done({ ok: true, id, deletedAttempts: count("Tentativas"), removedFromSimulations: count("Vínculos de simulado"), removedImages: count("Imagens"), message: `Questão #${id} excluída permanentemente.` });
};

const questionsBulk: Route = async (ctx, { body }) => {
  const { state } = ctx;
  if (!body || !Array.isArray(body.ids) || body.ids.some((id: unknown) => !Number.isSafeInteger(id) || Number(id) < 1)) return fail("Seleção de questões inválida.");
  const ids = [...new Set(body.ids as number[])];
  if (!ids.length) return fail("Selecione pelo menos uma questão.");
  if (ids.length > 500) return fail("Selecione no máximo 500 questões por operação. Nenhuma questão foi alterada.");
  const action = String(body.action || "");
  if (action === "delete") {
    const results = ids.map((id) => {
      const row = state.questions.find((entry) => entry.id === id);
      const historical = state.attempts.some((attempt) => attempt.questionId === id) || state.simulations.some((simulation) => simulation.questions.some((item) => item.questionId === id));
      return { id, ok: Boolean(row && !historical), reason: !row ? "Questão não encontrada." : historical ? "Possui histórico ou vínculo de simulado; use a exclusão individual para avaliar o impacto." : undefined };
    });
    const permitted = results.filter((result) => result.ok).map((result) => result.id);
    if (permitted.length) await deleteQuestions(ctx, permitted);
    return { status: 200, body: { ok: true, affected: permitted.length, results }, changed: permitted.length > 0 };
  }
  const rows = state.questions.filter((row) => ids.includes(row.id));
  if (rows.length !== ids.length) return fail("Uma questão selecionada não está mais disponível. Atualize a seleção; nada foi alterado.", 409);
  if (action === "status" && !isOneOf(QUESTION_STATUSES, String(body.value))) return fail("Status inválido.");
  if (action === "mark-review") state.reviewMarks = [...new Set([...state.reviewMarks, ...ids])];
  else if (action === "unmark-review") state.reviewMarks = state.reviewMarks.filter((id) => !ids.includes(id));
  else if (action === "status") {
    const status = String(body.value);
    const changes = new Map<number, string | null>();
    for (const row of rows) {
      if (effectiveAnswerKey(row.status, row.answerKey) !== effectiveAnswerKey(status, row.answerKey)) changes.set(row.id, effectiveAnswerKey(status, row.answerKey));
      row.status = status; row.updatedAt = now(ctx);
    }
    const regraded = regrade(state, changes);
    return done({ ok: true, affected: ids.length, regradedQuestions: changes.size, recalculatedAttempts: regraded.attempts, recalculatedSimulations: regraded.simulations });
  } else if (action === "discipline") {
    const discipline = entity(state, "discipline", Number(body.value));
    if (!discipline?.active) return fail("Disciplina não encontrada ou inativa.");
    for (const row of rows) Object.assign(row, { disciplineId: discipline.id, topicId: null, subtopicId: null, subtopic: null, updatedAt: now(ctx) });
  } else if (action === "topic") {
    const topic = entity(state, "topic", Number(body.value));
    if (!topic?.active) return fail("Assunto não encontrado ou inativo.");
    for (const row of rows) Object.assign(row, { disciplineId: topic.parentId, topicId: topic.id, subtopicId: null, subtopic: null, updatedAt: now(ctx) });
  } else if (action === "subtopic") {
    const subtopic = entity(state, "subtopic", Number(body.value));
    const topic = subtopic && entity(state, "topic", subtopic.parentId);
    if (!subtopic?.active || !topic?.active) return fail("Subassunto não encontrado ou inativo.");
    for (const row of rows) Object.assign(row, { disciplineId: topic.parentId, topicId: topic.id, subtopicId: subtopic.id, subtopic: subtopic.name, updatedAt: now(ctx) });
  } else return fail("Ação em lote inválida.");
  return done({ ok: true, affected: ids.length });
};

// ----------------------------------------------------------------- answers

const allowedSessionTypes = new Set<string>(SESSION_TYPES);
const allowedConfidence = new Set<string>(ATTEMPT_CONFIDENCES);

const attemptCreate: Route = (ctx, { body }) => {
  const { state } = ctx;
  if (!body) return fail("Resposta inválida.");
  const questionId = Number(body.questionId);
  const selectedOption = typeof body.selectedOption === "string" && body.selectedOption.trim() ? body.selectedOption.trim().toUpperCase() : null;
  const confidence = selectedOption ? String(body.confidence || "Seguro") : "Branco";
  const requested = String(body.sessionType || "Estudo");
  const sessionType = allowedSessionTypes.has(requested) ? requested : "Estudo";
  if (!questionId || !allowedConfidence.has(confidence)) return fail("Resposta inválida.");
  const row = state.questions.find((entry) => entry.id === questionId);
  if (!row) return fail("Questão não encontrada.", 404);
  if (selectedOption && !row.options.some((option) => option.label === selectedOption)) return fail("A alternativa não pertence a esta questão. Atualize a questão antes de responder.");
  const { result, isCorrect } = classifyAttempt(selectedOption, row.answerKey, confidence);
  const id = nextId(state, "attempt");
  const answeredAt = now(ctx);
  state.attempts.push({ id, questionId, selectedOption, confidence, result, isCorrect, sessionType, simulationId: null, answeredAt, answeredAtMs: ctx.nowMs });
  return done({
    attempt: { id, answeredAt, selectedOption, confidence, result, isCorrect: isCorrect === null ? null : Boolean(isCorrect), sessionType },
    answerKey: row.answerKey, comment: row.comment, commentOrigin: row.commentOrigin, commentReviewStatus: row.commentReviewStatus,
  }, 201);
};

const attemptsDelete: Route = (ctx, { body }) => {
  const { state } = ctx;
  if (!body) return fail("Não foi possível validar a exclusão. Nenhuma tentativa foi excluída por esta solicitação.", 500);
  const mode = String(body.mode || "");
  const expected = Number(body.expectedCount);
  if (!Number.isSafeInteger(expected) || expected < 1) return fail("Confirme a quantidade de tentativas.");
  let matches: (attempt: (typeof state.attempts)[number]) => boolean;
  if (mode === "selected") {
    const ids = Array.isArray(body.ids) ? [...new Set(body.ids.map(Number))] : [];
    if (!ids.length || ids.length > 500 || ids.some((id) => !Number.isSafeInteger(id) || id < 1) || expected !== ids.length) return fail("Seleção inválida. Atualize o Histórico.");
    matches = (attempt) => ids.includes(attempt.id);
  } else if (mode === "filtered") {
    const disciplineId = body.disciplineId == null ? null : Number(body.disciplineId);
    const result = typeof body.result === "string" ? body.result.trim() : "";
    if (disciplineId !== null && (!Number.isSafeInteger(disciplineId) || disciplineId < 1)) return fail("Filtro inválido.");
    if (!disciplineId && !result) return fail("Nenhum filtro ativo. Use Limpar todo o histórico para excluir todas.");
    matches = (attempt) => (!disciplineId || state.questions.find((row) => row.id === attempt.questionId)?.disciplineId === disciplineId) && (!result || attempt.result === result);
  } else if (mode === "all") matches = () => true;
  else return fail("Modo de exclusão inválido.");
  const affected = state.attempts.filter(matches).length;
  if (affected !== expected) return fail("O Histórico mudou e não corresponde à confirmação. Nenhuma tentativa foi excluída por esta solicitação. Atualize a página e confirme novamente.", 409);
  state.attempts = state.attempts.filter((attempt) => !matches(attempt));
  return done({ ok: true, affected, message: `${affected} tentativa(s) removida(s).` });
};

const reviewMark: Route = (ctx, { body }) => {
  const questionId = Number(body?.questionId);
  if (!questionId) return fail("Questão inválida.");
  if (!ctx.state.questions.some((row) => row.id === questionId)) return fail("Questão não encontrada.", 404);
  if (body?.marked === false) {
    ctx.state.reviewMarks = ctx.state.reviewMarks.filter((id) => id !== questionId);
    return done({ questionId, marked: false });
  }
  if (!ctx.state.reviewMarks.includes(questionId)) ctx.state.reviewMarks.push(questionId);
  return done({ questionId, marked: true }, 201);
};

// ------------------------------------------------------------- mock exams

type Allocation = { disciplineId: number; topicId: number | null; subtopicId: number | null; quantity: number };
type SimulationFilters = {
  excludeAnnulled?: boolean; sourceMode?: string; neverAnswered?: boolean; answeredOnly?: boolean; previouslyWrong?: boolean; markedReview?: boolean;
  withComment?: boolean; classifiedOnly?: boolean; boardIds?: number[]; organizationIds?: number[]; contestIds?: number[];
  roleIds?: number[]; difficultyIds?: number[]; years?: number[];
};

/** Same conditions as eligibility() in worker/domain/api/simulations/route.ts. */
function eligible(state: DemoState, filters: SimulationFilters, allocation: Allocation, excluded: number[]) {
  return state.questions.filter((row) => {
    if (row.disciplineId !== allocation.disciplineId || !row.answerKey || row.status === "Desatualizada") return false;
    if (allocation.topicId && row.topicId !== allocation.topicId) return false;
    if (allocation.subtopicId && row.subtopicId !== allocation.subtopicId) return false;
    if (excluded.includes(row.id)) return false;
    if (filters.excludeAnnulled !== false && row.status === "Anulada") return false;
    if (filters.sourceMode === "official" && row.sourceType !== "Oficial") return false;
    if (filters.sourceMode === "official-external" && !["Oficial", "Material externo"].includes(row.sourceType)) return false;
    for (const [value, ids] of [[row.boardId, filters.boardIds], [row.organizationId, filters.organizationIds], [row.contestId, filters.contestIds], [row.roleId, filters.roleIds], [row.difficultyId, filters.difficultyIds], [row.year, filters.years]] as const) {
      if (ids?.length && !ids.includes(Number(value))) return false;
    }
    if (filters.neverAnswered && state.attempts.some((attempt) => attempt.questionId === row.id)) return false;
    if (filters.answeredOnly && !state.attempts.some((attempt) => attempt.questionId === row.id)) return false;
    if (filters.previouslyWrong && !state.attempts.some((attempt) => attempt.questionId === row.id && attempt.result === "ERRO")) return false;
    if (filters.markedReview && !state.reviewMarks.includes(row.id)) return false;
    if (filters.withComment && !row.comment?.trim()) return false;
    if (filters.classifiedOnly && row.classificationReviewRequired) return false;
    return true;
  });
}

const simulationCreate: Route = (ctx, { body }) => {
  const { state } = ctx;
  if (!body) return fail("Não foi possível criar o simulado.", 500);
  const filters = { ...((body.filters || {}) as SimulationFilters) };
  if (filters.neverAnswered && filters.answeredOnly) return fail("Escolha apenas um filtro de histórico.");
  for (const [key, kind] of [["boardIds", "board"], ["organizationIds", "organization"], ["contestIds", "contest"], ["roleIds", "role"], ["difficultyIds", "difficulty"], ["years", "year"]] as const) {
    const raw = filters[key] as unknown;
    if (raw === undefined) continue;
    const ids = Array.isArray(raw) ? selectedIds(raw.map(String)) : null;
    if (!ids || (kind === "year" && ids.some((year) => year < 1000 || year > 9999))) return fail("Seleção de filtros inválida.");
    if (kind !== "year" && ids.some((id) => entity(state, kind, id)?.active !== 1)) return fail("Um filtro de catálogo está inativo ou não existe.");
    filters[key] = ids;
  }
  const activeDisciplines = state.entities.filter((entry) => entry.kind === "discipline" && entry.active).sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name));
  let inputAllocations = Array.isArray(body.allocations) ? body.allocations as Array<Record<string, unknown>> : [];
  if (body.mode === "automatic") {
    const selected = Array.isArray(body.disciplineIds) ? body.disciplineIds.map(Number) : [];
    if (selected.length > 100 || selected.some((id) => !Number.isSafeInteger(id) || id < 1) || new Set(selected).size !== selected.length) return fail("Seleção de disciplinas inválida.");
    const disciplines = activeDisciplines.filter((entry) => !selected.length || selected.includes(entry.id));
    if (!disciplines.length || (selected.length && disciplines.length !== selected.length)) return fail("Uma disciplina selecionada está inativa ou não existe.");
    const availability = disciplines.map((discipline) => eligible(state, filters, { disciplineId: discipline.id, topicId: null, subtopicId: null, quantity: 0 }, []).length);
    const desired = Number(body.quantity);
    const counts = balancedCounts(availability, desired);
    if (!counts) return fail("Há menos questões disponíveis que a quantidade solicitada.", 409, {
      insufficient: disciplines.map((entry, index) => ({ disciplineId: entry.id, disciplineName: entry.name, quantity: Math.ceil(desired / disciplines.length), available: availability[index] })).filter((entry) => entry.available < entry.quantity),
      available: availability.reduce((total, value) => total + value, 0),
    });
    inputAllocations = disciplines.flatMap((entry, index) => counts[index] ? [{ disciplineId: entry.id, topicId: null, subtopicId: null, quantity: counts[index] }] : []);
  } else if (body.mode && body.mode !== "custom") return fail("Modo de simulado inválido.");
  const allocationMap = new Map<string, Allocation>();
  for (const entry of inputAllocations) {
    const disciplineId = Number(entry.disciplineId), topicId = Number(entry.topicId) || null, subtopicId = Number(entry.subtopicId) || null;
    const quantity = Math.floor(Number(entry.quantity));
    if (disciplineId > 0 && quantity > 0) {
      const key = `${disciplineId}:${topicId || 0}:${subtopicId || 0}`;
      allocationMap.set(key, { disciplineId, topicId, subtopicId, quantity: (allocationMap.get(key)?.quantity || 0) + quantity });
    }
  }
  const allocations = [...allocationMap.values()];
  const requestedTotal = allocations.reduce((sum, item) => sum + item.quantity, 0);
  if (!allocations.length || requestedTotal > 100) return fail("Defina entre 1 e 100 questões distribuídas por disciplina.");
  const availability: Array<Allocation & { available: number; disciplineName: string }> = [];
  const selected: number[] = [];
  for (const allocation of allocations) {
    if (allocation.subtopicId) {
      const subtopic = entity(state, "subtopic", allocation.subtopicId);
      const topic = subtopic && entity(state, "topic", subtopic.parentId);
      if (!subtopic?.active || !topic?.active || topic.parentId !== allocation.disciplineId || topic.id !== allocation.topicId) return fail("O subassunto não pertence ao assunto e à disciplina selecionados.");
    }
    if (allocation.topicId) {
      const topic = entity(state, "topic", allocation.topicId);
      if (!topic?.active || topic.parentId !== allocation.disciplineId) return fail("O assunto não pertence à disciplina selecionada ou está inativo.");
    }
    const discipline = entity(state, "discipline", allocation.disciplineId);
    if (!discipline?.active) return fail("Uma das disciplinas está inativa ou não existe.");
    const pool = eligible(state, filters, allocation, selected);
    availability.push({ ...allocation, available: pool.length, disciplineName: discipline.name });
    // Never-answered questions first, then random (same ORDER BY as the Worker).
    const answered = (id: number) => state.attempts.some((attempt) => attempt.questionId === id);
    const ordered = [...shuffled(pool.filter((row) => !answered(row.id))), ...shuffled(pool.filter((row) => answered(row.id)))];
    selected.push(...ordered.slice(0, Math.min(allocation.quantity, pool.length)).map((row) => row.id));
  }
  const insufficient = availability.filter((item) => item.available < item.quantity);
  if (insufficient.length && body.allowPartial !== true) return fail("Não há questões suficientes para a configuração escolhida.", 409, { insufficient, availability });
  if (!selected.length) return fail("Nenhuma questão atende aos filtros informados.", 400, { availability });
  const timerModes = new Set<string>(TIMER_MODES);
  const timerMode = timerModes.has(String(body.timerMode)) ? String(body.timerMode) : "Sem cronômetro";
  const timeLimitSeconds = timerMode === "Tempo limite" ? Math.min(Math.max(Number(body.timeLimitSeconds) || 0, 60), 86_400) : null;
  const id = nextId(state, "simulation");
  state.simulations.push({
    id, title: clean(body.title), status: "Em andamento", timerMode, timeLimitSeconds, startedAt: now(ctx), startedAtMs: ctx.nowMs, finishedAt: null,
    elapsedSeconds: 0, currentPosition: 0, totalQuestions: selected.length,
    config: { allocations, filters: { ...filters, excludeAnnulled: filters.excludeAnnulled !== false }, availability },
    correctCount: 0, errorCount: 0, blankCount: 0, safeCorrectCount: 0, doubtCorrectCount: 0, guessCorrectCount: 0, grossPercent: 0, masteryPercent: 0,
    createdAtMs: ctx.nowMs,
    questions: selected.map((questionId, position) => ({ simulationQuestionId: nextId(state, "simulationQuestion"), position, questionId, selectedOption: null, confidence: "Branco", result: "", isCorrect: null, answeredAt: null })),
  });
  return done({ simulationId: id, totalQuestions: selected.length, availability, partial: insufficient.length > 0 }, 201);
};

const simulationUpdate: Route = (ctx, { body, id }) => {
  const { state } = ctx;
  const simulation = state.simulations.find((entry) => entry.id === id);
  if (!simulation) return fail("Simulado não encontrado.", 404);
  if (!body) return fail("Não foi possível atualizar o simulado.", 500);
  if (body.action === "answer") {
    if (simulation.status === "Finalizado") return fail("Este simulado já foi finalizado.", 409);
    const simulationQuestionId = Number(body.simulationQuestionId);
    const item = simulation.questions.find((entry) => entry.simulationQuestionId === simulationQuestionId);
    if (!item) return fail("Questão não pertence ao simulado.");
    const row = state.questions.find((entry) => entry.id === item.questionId);
    const selectedOption = typeof body.selectedOption === "string" && body.selectedOption.trim() ? body.selectedOption.trim().toUpperCase() : null;
    if (selectedOption && !row?.options.some((option) => option.label === selectedOption)) return fail("Alternativa inválida.");
    const confidence = selectedOption && isOneOf(ANSWER_CONFIDENCES, String(body.confidence)) ? String(body.confidence) : "Branco";
    item.selectedOption = selectedOption; item.confidence = confidence; item.answeredAt = now(ctx);
    simulation.currentPosition = Math.min(Math.max(Number(body.position ?? item.position), 0), simulation.totalQuestions - 1);
    return done({ answer: { simulationQuestionId, selectedOption, confidence, answered: true } });
  }
  if (body.action === "position") {
    if (simulation.status === "Finalizado") return ok({ ok: true });
    simulation.currentPosition = Math.min(Math.max(Number(body.position) || 0, 0), Math.max(simulation.totalQuestions - 1, 0));
    return done({ position: simulation.currentPosition });
  }
  if (body.action === "finish") {
    if (simulation.status === "Finalizado") return ok({ simulation: simulationDetail(state, simulation) });
    for (const item of simulation.questions) {
      const row = state.questions.find((entry) => entry.id === item.questionId);
      const confidence = item.selectedOption ? item.confidence : "Branco";
      const graded = row?.status === "Anulada" ? { result: "SEM GABARITO", isCorrect: null } : classifyAttempt(item.selectedOption || null, row?.answerKey, confidence);
      item.result = graded.result; item.isCorrect = graded.isCorrect;
      // INSERT OR IGNORE: one "Simulado" attempt per question of this mock exam.
      if (!state.attempts.some((attempt) => attempt.simulationId === simulation.id && attempt.questionId === item.questionId && attempt.sessionType === "Simulado")) {
        state.attempts.push({ id: nextId(state, "attempt"), questionId: item.questionId, selectedOption: item.selectedOption || null, confidence, result: graded.result,
          isCorrect: graded.isCorrect, sessionType: "Simulado", simulationId: simulation.id, answeredAt: now(ctx), answeredAtMs: ctx.nowMs });
      }
    }
    simulationTotals(simulation);
    simulation.status = "Finalizado";
    simulation.finishedAt = now(ctx);
    simulation.elapsedSeconds = Math.max(0, Math.floor((ctx.nowMs - simulation.startedAtMs) / 1000));
    return done({ simulation: simulationDetail(state, simulation) });
  }
  return fail("Ação de simulado inválida.");
};

function simulationImpactOf(state: DemoState, id: number): DeletionImpact | null {
  const simulation = state.simulations.find((entry) => entry.id === id);
  if (!simulation) return null;
  const history = state.attempts.filter((attempt) => attempt.simulationId === id && attempt.sessionType === "Simulado").length;
  const retained = state.attempts.filter((attempt) => attempt.simulationId === id && attempt.sessionType !== "Simulado").length;
  return {
    name: simulation.title || `Simulado #${id}`,
    dependencies: [
      relation("Questões vinculadas", simulation.questions.length, "Os vínculos e as respostas salvas serão removidos; as questões originais permanecerão no Banco."),
      relation("Respostas salvas", simulation.questions.filter((item) => item.answeredAt).length, "Serão removidas com o simulado."),
      relation("Tentativas do simulado", history, "Serão removidas do Histórico e das estatísticas."),
      relation("Tentativas de outros estudos", retained, "Serão preservadas no Histórico, sem vínculo com este simulado."),
    ].filter((entry) => entry.count > 0),
    requiresPermanent: true,
  };
}

const simulationDelete: Route = (ctx, { id, params }) => {
  if (!id || params.get("permanent") !== "1") return fail("Confirme a exclusão permanente do simulado.");
  const { state } = ctx;
  if (!state.simulations.some((entry) => entry.id === id)) return fail("Simulado não encontrado.", 404);
  state.attempts = state.attempts.filter((attempt) => !(attempt.simulationId === id && attempt.sessionType === "Simulado"));
  for (const attempt of state.attempts) if (attempt.simulationId === id) attempt.simulationId = null;
  state.simulations = state.simulations.filter((entry) => entry.id !== id);
  return done({ deleted: true });
};

// --------------------------------------------------------------- settings

const validKind = (value: unknown): value is EntityKind => typeof value === "string" && (ENTITY_KINDS as string[]).includes(value);
const isCatalog = (kind: EntityKind): kind is CatalogKind => (CATALOG_KINDS as readonly string[]).includes(kind);
const children = (state: DemoState, kind: "topic" | "subtopic", parentId: number) => state.entities.filter((entry) => entry.kind === kind && entry.parentId === parentId);
const sameName = (entry: DemoEntity, normalized: string) => normalizeEntityName(entry.name) === normalized;

function addEntity(state: DemoState, kind: EntityKind, name: string, parentId: number | null): DemoEntity {
  const created: DemoEntity = { id: nextId(state, "entity"), kind, name, active: 1, sortOrder: 0, parentId, slug: kind === "discipline" ? slugifyEntity(name) : null };
  state.entities.push(created);
  return created;
}

const disciplineCreate: Route = (ctx, { body }) => {
  const name = cleanEntityName(body?.name);
  const normalized = normalizeEntityName(name);
  const slug = slugifyEntity(name);
  if (name.length < 2 || !slug) return fail("Informe um nome válido para a disciplina.");
  if (ctx.state.entities.some((entry) => entry.kind === "discipline" && (sameName(entry, normalized) || entry.slug === slug))) return fail("Já existe uma entidade cadastrada com este nome.", 409);
  const created = addEntity(ctx.state, "discipline", name, null);
  return done({ discipline: { id: created.id, name, slug, normalizedName: normalized, active: 1, sortOrder: 0 } }, 201);
};

const entityCreate: Route = (ctx, { body }) => {
  const { state } = ctx;
  if (!body || !validKind(body.kind)) return fail("Categoria inválida.");
  const kind = body.kind;
  const name = cleanEntityName(body.name);
  const normalized = normalizeEntityName(name);
  const parentId = Number(body.parentId || 0);
  if (name.length < 2 || !normalized) return fail("Informe um nome válido.");
  if (kind === "topic" && (!parentId || entity(state, "discipline", parentId)?.active !== 1)) return fail("Selecione uma disciplina ativa antes de criar o assunto.");
  if (kind === "subtopic") {
    const topic = parentId ? entity(state, "topic", parentId) : undefined;
    if (!topic?.active || entity(state, "discipline", topic.parentId)?.active !== 1) return fail("Selecione um assunto ativo da disciplina antes de criar o subassunto.");
  }
  const existing = kind === "discipline" ? state.entities.some((entry) => entry.kind === kind && (sameName(entry, normalized) || entry.slug === slugifyEntity(name)))
    : kind === "topic" || kind === "subtopic" ? children(state, kind, parentId).some((entry) => sameName(entry, normalized))
      : state.entities.some((entry) => entry.kind === kind && sameName(entry, normalized));
  if (existing) return fail("Já existe uma entidade cadastrada com este nome.", 409);
  const created = addEntity(state, kind, name, kind === "topic" || kind === "subtopic" ? parentId : null);
  return done({ entity: { id: created.id, name: created.name } }, 201);
};

function mergeEntity(state: DemoState, kind: EntityKind, source: DemoEntity, target: DemoEntity) {
  const moveQuestions = (match: (row: DemoQuestionRow) => boolean, change: Partial<DemoQuestionRow>) => { for (const row of state.questions) if (match(row)) Object.assign(row, change); };
  const moveCandidates = (match: (row: DemoState["candidates"][number]) => boolean, change: Partial<DemoState["candidates"][number]>) => { for (const row of state.candidates) if (match(row)) Object.assign(row, change); };
  const remove = (id: number, entryKind: EntityKind) => { state.entities = state.entities.filter((entry) => !(entry.kind === entryKind && entry.id === id)); };
  const mergeSubtopicsInto = (fromTopic: number, toTopic: number) => {
    for (const child of children(state, "subtopic", fromTopic)) {
      const equivalent = children(state, "subtopic", toTopic).find((entry) => sameName(entry, normalizeEntityName(child.name)));
      if (equivalent) {
        moveQuestions((row) => row.subtopicId === child.id, { subtopicId: equivalent.id, subtopic: equivalent.name });
        moveCandidates((row) => row.subtopicId === child.id, { subtopicId: equivalent.id, subtopic: equivalent.name });
        remove(child.id, "subtopic");
      } else child.parentId = toTopic;
    }
  };
  if (kind === "discipline") {
    for (const topic of children(state, "topic", source.id)) {
      const equivalent = children(state, "topic", target.id).find((entry) => sameName(entry, normalizeEntityName(topic.name)));
      if (equivalent) {
        mergeSubtopicsInto(topic.id, equivalent.id);
        moveQuestions((row) => row.topicId === topic.id, { topicId: equivalent.id });
        moveCandidates((row) => row.topicId === topic.id, { topicId: equivalent.id });
        remove(topic.id, "topic");
      } else topic.parentId = target.id;
    }
    moveQuestions((row) => row.disciplineId === source.id, { disciplineId: target.id });
    moveCandidates((row) => row.disciplineId === source.id, { disciplineId: target.id });
  } else if (kind === "topic") {
    mergeSubtopicsInto(source.id, target.id);
    moveQuestions((row) => row.topicId === source.id, { disciplineId: target.parentId!, topicId: target.id });
    moveCandidates((row) => row.topicId === source.id, { disciplineId: target.parentId, topicId: target.id, topicName: target.name });
  } else if (kind === "subtopic") {
    const topic = entity(state, "topic", target.parentId)!;
    moveQuestions((row) => row.subtopicId === source.id, { disciplineId: topic.parentId!, topicId: topic.id, subtopicId: target.id, subtopic: target.name });
    moveCandidates((row) => row.subtopicId === source.id, { disciplineId: topic.parentId, topicId: topic.id, topicName: topic.name, subtopicId: target.id, subtopic: target.name });
  } else {
    const key = `${kind}Id` as const;
    moveQuestions((row) => row[key] === source.id, { [key]: target.id, [kind]: target.name });
    moveCandidates((row) => row[key] === source.id, { [key]: target.id, [kind]: target.name });
  }
  remove(source.id, kind);
}

const entityUpdate: Route = (ctx, { body }) => {
  const { state } = ctx;
  if (!body || !validKind(body.kind)) return fail("Categoria inválida.");
  const kind = body.kind;
  const id = Number(body.id || 0);
  const action = String(body.action || "update");
  const source = id ? entity(state, kind, id) : undefined;
  if (!source) return fail("Entidade não encontrada.", 404);
  if (action === "toggle") {
    source.active = body.active ? 1 : 0;
    return done({ ok: true });
  }
  if (action === "merge") {
    const targetId = Number(body.targetId || 0);
    const target = targetId && targetId !== id ? entity(state, kind, targetId) : undefined;
    if (!target) return fail("Escolha uma entidade de destino válida.");
    mergeEntity(state, kind, source, target);
    return done({ ok: true, message: "Entidades mescladas." });
  }
  if (action !== "update") return fail("Ação inválida.");
  const name = cleanEntityName(body.name ?? source.name);
  const normalized = normalizeEntityName(name);
  if (name.length < 2 || !normalized) return fail("Informe um nome válido, com pelo menos 2 caracteres.");
  const sortOrder = body.sortOrder === undefined ? source.sortOrder : Number(body.sortOrder);
  if (!Number.isSafeInteger(sortOrder) || sortOrder < 0 || sortOrder > MAX_SORT_ORDER) return fail(`A ordem de exibição deve ser um número inteiro entre 0 e ${MAX_SORT_ORDER}.`);
  if (body.active !== undefined && typeof body.active !== "boolean" && body.active !== 0 && body.active !== 1) return fail("Status inválido.");
  const active = body.active === undefined ? source.active : body.active ? 1 : 0;
  const hierarchical = kind === "topic" || kind === "subtopic";
  const currentParent = Number(source.parentId || 0);
  const parentId = hierarchical ? (body.parentId === undefined || body.parentId === null || body.parentId === "" ? currentParent : Number(body.parentId)) : 0;
  const parentChanged = hierarchical && parentId !== currentParent;
  if (hierarchical && (!Number.isSafeInteger(parentId) || parentId < 1)) return fail(kind === "topic" ? "Selecione a disciplina do assunto." : "Selecione o assunto do subassunto.");
  let topicParent: DemoEntity | undefined;
  if (kind === "topic") {
    const discipline = entity(state, "discipline", parentId);
    if (!discipline || (parentChanged && !discipline.active)) return fail("Selecione uma disciplina ativa para o assunto.");
  } else if (kind === "subtopic") {
    topicParent = entity(state, "topic", parentId);
    const discipline = topicParent && entity(state, "discipline", topicParent.parentId);
    if (!topicParent || (parentChanged && (!topicParent.active || !discipline?.active))) return fail("Selecione um assunto ativo, de uma disciplina ativa, para o subassunto.");
  }
  const duplicate = kind === "discipline" ? state.entities.some((entry) => entry.kind === kind && entry.id !== id && (sameName(entry, normalized) || entry.slug === slugifyEntity(name)))
    : hierarchical ? children(state, kind, parentId).some((entry) => entry.id !== id && sameName(entry, normalized))
      : state.entities.some((entry) => entry.kind === kind && entry.id !== id && sameName(entry, normalized));
  if (duplicate) return fail(kind === "topic" ? "Já existe um assunto com este nome nesta disciplina." : kind === "subtopic" ? "Já existe um subassunto com este nome neste assunto." : "Já existe uma entidade cadastrada com este nome.", 409);
  Object.assign(source, { name, active, sortOrder, ...(kind === "discipline" ? { slug: slugifyEntity(name) } : {}), ...(hierarchical ? { parentId } : {}) });
  let movedQuestions = 0;
  if (kind === "topic") {
    const childIds = children(state, "subtopic", id).map((entry) => entry.id);
    for (const row of state.questions) {
      if (row.topicId === id && row.disciplineId !== parentId) { row.disciplineId = parentId; movedQuestions += 1; }
      else if (row.subtopicId && childIds.includes(row.subtopicId) && (row.topicId !== id || row.disciplineId !== parentId)) { row.disciplineId = parentId; row.topicId = id; movedQuestions += 1; }
    }
    for (const row of state.candidates) {
      if (row.topicId === id) Object.assign(row, { disciplineId: parentId, topicName: name });
      else if (row.subtopicId && childIds.includes(row.subtopicId)) Object.assign(row, { disciplineId: parentId, topicId: id, topicName: name });
    }
  } else if (kind === "subtopic") {
    for (const row of state.questions) if (row.subtopicId === id) { Object.assign(row, { disciplineId: topicParent!.parentId, topicId: parentId, subtopic: name }); movedQuestions += 1; }
    for (const row of state.candidates) if (row.subtopicId === id) Object.assign(row, { disciplineId: topicParent!.parentId, topicId: parentId, topicName: topicParent!.name, subtopic: name });
  } else if (isCatalog(kind)) {
    for (const row of state.questions) if (row[`${kind}Id`] === id) Object.assign(row, { [kind]: name });
    for (const row of state.candidates) if (row[`${kind}Id`] === id) Object.assign(row, { [kind]: name });
  }
  const moved = parentChanged ? movedQuestions : 0;
  return done({ ok: true, parentChanged, movedQuestions: moved, message: parentChanged ? `Cadastro atualizado; ${moved} questão(ões) acompanharam a nova hierarquia.` : "Cadastro atualizado." });
};

const optionalEntityLabels = { topic: "assunto", subtopic: "subassunto", board: "banca", organization: "órgão", contest: "concurso", role: "cargo", difficulty: "dificuldade" } as const;

/** Questions touched by an entity, as entityScope() in lib/server/deletion.ts. */
function scopedQuestions(state: DemoState, kind: EntityKind, id: number) {
  if (kind === "discipline") {
    const topics = children(state, "topic", id).map((entry) => entry.id);
    const subtopics = state.entities.filter((entry) => entry.kind === "subtopic" && topics.includes(Number(entry.parentId))).map((entry) => entry.id);
    return state.questions.filter((row) => row.disciplineId === id || (row.topicId && topics.includes(row.topicId)) || (row.subtopicId && subtopics.includes(row.subtopicId)));
  }
  if (kind === "topic") {
    const subtopics = children(state, "subtopic", id).map((entry) => entry.id);
    return state.questions.filter((row) => row.topicId === id || (row.subtopicId && subtopics.includes(row.subtopicId)));
  }
  if (kind === "subtopic") return state.questions.filter((row) => row.subtopicId === id);
  return state.questions.filter((row) => row[`${kind as CatalogKind}Id`] === id);
}

function scopedCandidates(state: DemoState, kind: EntityKind, id: number) {
  if (kind === "discipline") {
    const topics = children(state, "topic", id).map((entry) => entry.id);
    const subtopics = state.entities.filter((entry) => entry.kind === "subtopic" && topics.includes(Number(entry.parentId))).map((entry) => entry.id);
    return state.candidates.filter((row) => row.disciplineId === id || (row.topicId && topics.includes(row.topicId)) || (row.subtopicId && subtopics.includes(row.subtopicId)));
  }
  if (kind === "topic") {
    const subtopics = children(state, "subtopic", id).map((entry) => entry.id);
    return state.candidates.filter((row) => row.topicId === id || (row.subtopicId && subtopics.includes(row.subtopicId)));
  }
  if (kind === "subtopic") return state.candidates.filter((row) => row.subtopicId === id);
  return state.candidates.filter((row) => row[`${kind as CatalogKind}Id`] === id);
}

function entityImpactOf(state: DemoState, kind: EntityKind, id: number): DeletionImpact | null {
  const row = validId(id) ? entity(state, kind, id) : undefined;
  if (!row) return null;
  const questions = scopedQuestions(state, kind, id);
  const candidates = scopedCandidates(state, kind, id).length;
  const childCount = kind === "discipline" ? children(state, "topic", id).length : kind === "topic" ? children(state, "subtopic", id).length : 0;
  const candidateRelation = relation("Candidatas de importação", candidates, "Serão mantidas na importação e voltarão à revisão, sem o vínculo excluído.");
  if (kind !== "discipline") {
    const label = optionalEntityLabels[kind];
    const consequence = kind === "topic"
      ? "Ficarão sem este assunto (e sem subassunto, quando for deste assunto) e serão marcadas para revisão de classificação. Nenhuma questão será apagada."
      : kind === "subtopic"
        ? "Ficarão sem este subassunto (a disciplina e o assunto são mantidos) e serão marcadas para revisão de classificação. Nenhuma questão será apagada."
        : kind === "difficulty"
          ? "Ficarão sem dificuldade cadastrada; o texto exibido volta ao padrão “Média”. Nenhuma questão será apagada."
          : `Ficarão sem ${label}. Nenhuma questão será apagada.`;
    const dependencies = [
      relation("Questões", questions.length, consequence),
      relation("Subassuntos", childCount, "Serão excluídos junto com o assunto; questões e candidatas vinculadas a eles ficarão sem subassunto."),
      candidateRelation,
    ].filter((entry) => entry.count > 0);
    return { name: row.name, dependencies, requiresPermanent: false, preservesQuestions: true };
  }
  const ids = new Set(questions.map((question) => question.id));
  const topics = children(state, "topic", id).map((entry) => entry.id);
  const dependencies = [
    relation("Questões", questions.length, "A disciplina é obrigatória nas questões: elas serão excluídas permanentemente com suas tentativas, vínculos de simulado, auditorias e imagens. Para preservá-las, mescle esta disciplina com outra antes de excluir."),
    relation("Tentativas", state.attempts.filter((attempt) => ids.has(attempt.questionId)).length, "Serão removidas do Histórico e das estatísticas."),
    relation("Vínculos de simulado", state.simulations.reduce((total, simulation) => total + simulation.questions.filter((item) => ids.has(item.questionId)).length, 0), "Esses itens sairão dos simulados, que serão recalculados; os outros itens permanecem."),
    relation("Imagens de questões", state.media.filter((image) => image.owner === "question" && ids.has(image.ownerId)).length, "Serão removidas do R2 e do D1."),
    relation("Assuntos", childCount, "Serão removidos com esta disciplina."),
    relation("Subassuntos", state.entities.filter((entry) => entry.kind === "subtopic" && topics.includes(Number(entry.parentId))).length, "Serão removidos com os assuntos desta disciplina."),
    candidateRelation,
  ].filter((entry) => entry.count > 0);
  return { name: row.name, dependencies, requiresPermanent: questions.length + candidates + childCount > 0, preservesQuestions: false };
}

/** Same as deleteEntity: optional links are cleared (no question deleted); a discipline deletes its questions. */
async function deleteEntity(ctx: WorkspaceContext, kind: EntityKind, id: number, permanent: boolean) {
  const { state } = ctx;
  const impact = entityImpactOf(state, kind, id);
  if (!impact) return null;
  if (impact.requiresPermanent && !permanent) return { impact, blocked: true, unlinkedQuestions: 0 };
  const backToReview = (row: DemoState["candidates"][number]) => { row.classificationReviewRequired = true; if (row.reviewState !== "Importada") row.reviewState = "Pendente"; };
  let unlinked = 0;
  if (kind === "topic") {
    const childIds = children(state, "subtopic", id).map((entry) => entry.id);
    for (const row of state.questions) {
      if (row.topicId !== id && !(row.subtopicId && childIds.includes(row.subtopicId))) continue;
      unlinked += 1;
      if (row.topicId === id) row.topicId = null;
      if (row.subtopicId && childIds.includes(row.subtopicId)) { row.subtopicId = null; row.subtopic = null; }
      row.classificationReviewRequired = true; row.updatedAt = now(ctx);
    }
    for (const row of state.candidates) if (row.topicId === id || (row.subtopicId && childIds.includes(row.subtopicId))) { row.topicId = null; row.subtopicId = null; backToReview(row); }
    state.entities = state.entities.filter((entry) => !(entry.kind === "subtopic" && entry.parentId === id));
  } else if (kind === "subtopic") {
    for (const row of state.questions) if (row.subtopicId === id) { unlinked += 1; Object.assign(row, { subtopicId: null, subtopic: null, classificationReviewRequired: true, updatedAt: now(ctx) }); }
    for (const row of state.candidates) if (row.subtopicId === id) { row.subtopicId = null; backToReview(row); }
  } else if (isCatalog(kind)) {
    for (const row of state.questions) if (row[`${kind}Id`] === id) { unlinked += 1; Object.assign(row, { [`${kind}Id`]: null, [kind]: kind === "difficulty" ? "Média" : null, updatedAt: now(ctx) }); }
    for (const row of state.candidates) if (row[`${kind}Id`] === id) { Object.assign(row, { [`${kind}Id`]: null }); backToReview(row); }
  } else {
    const topics = children(state, "topic", id).map((entry) => entry.id);
    const questionIds = scopedQuestions(state, kind, id).map((row) => row.id);
    if (questionIds.length) await deleteQuestions(ctx, questionIds);
    for (const row of scopedCandidates(state, kind, id)) { row.disciplineId = null; row.topicId = null; row.subtopicId = null; backToReview(row); }
    state.entities = state.entities.filter((entry) => !(entry.kind === "subtopic" && topics.includes(Number(entry.parentId))) && !(entry.kind === "topic" && entry.parentId === id));
  }
  state.entities = state.entities.filter((entry) => !(entry.kind === kind && entry.id === id));
  return { impact, blocked: false, unlinkedQuestions: unlinked };
}

const entityImpactGet = (ctx: WorkspaceContext, params: URLSearchParams): WorkspaceResult => {
  const kind = params.get("kind");
  if (!validKind(kind)) return fail("Categoria inválida.");
  const impact = entityImpactOf(ctx.state, kind, Number(params.get("id")));
  return impact ? ok({ impact }) : fail("Entidade não encontrada.", 404);
};

const entityDelete: Route = async (ctx, { params }) => {
  const kind = params.get("kind");
  const id = Number(params.get("id") || 0);
  if (!validKind(kind)) return fail("Categoria inválida.");
  const result = await deleteEntity(ctx, kind, id, params.get("permanent") === "1");
  if (!result) return fail("Entidade não encontrada.", 404);
  if (result.blocked) return fail("Confira os relacionamentos antes de excluir permanentemente.", 409, { impact: result.impact });
  const unlinked = result.unlinkedQuestions;
  return done({ ok: true, unlinkedQuestions: unlinked, message: unlinked ? `Cadastro excluído; ${unlinked} questão(ões) desvinculada(s), nenhuma apagada.` : "Cadastro excluído." });
};

const entityBulkDelete: Route = async (ctx, { body }) => {
  if (!body || !validKind(body.kind)) return fail("Categoria inválida.");
  const ids = body.ids;
  if (!Array.isArray(ids) || !ids.length || ids.length > 100 || ids.some((id) => !Number.isSafeInteger(id) || id < 1) || new Set(ids).size !== ids.length) {
    return fail("Selecione de 1 a 100 cadastros válidos, sem repetição.");
  }
  const results: Array<{ id: number; ok: boolean; reason?: string; unlinkedQuestions?: number }> = [];
  for (const id of ids as number[]) {
    const result = await deleteEntity(ctx, body.kind, id, false);
    if (!result) results.push({ id, ok: false, reason: "Não foi possível excluir. Atualize a lista e confira os vínculos." });
    else if (result.blocked) results.push({ id, ok: false, reason: "Disciplina em uso por questões, candidatas ou assuntos. Mescle-a com outra ou use a exclusão individual." });
    else results.push({ id, ok: true, unlinkedQuestions: result.unlinkedQuestions });
  }
  const affected = results.filter((result) => result.ok).length;
  return { status: 200, body: { ok: true, affected, unlinkedQuestions: results.reduce((total, result) => total + (result.unlinkedQuestions ?? 0), 0), results }, changed: affected > 0 };
};

// --------------------------------------------------------------- passages

const baseTextUpdate: Route = (ctx, { body }) => {
  const id = body?.id;
  if (typeof id !== "number" || !Number.isSafeInteger(id) || id < 1) return fail("Texto-base inválido.");
  const hasTitle = Object.prototype.hasOwnProperty.call(body, "title");
  const hasContent = Object.prototype.hasOwnProperty.call(body, "content");
  if (!hasTitle && !hasContent) return fail("Informe o título ou o conteúdo do texto-base.");
  const title = typeof body!.title === "string" ? body!.title.trim() : "";
  const content = body!.content;
  if (hasTitle && !title) return fail("Informe o título do texto-base.");
  if (hasContent && (typeof content !== "string" || !content.trim())) return fail("Informe o conteúdo do texto-base como texto.");
  if (hasContent && typeof content === "string" && content.length > 200_000) return fail("O conteúdo do texto-base excede 200.000 caracteres.", 413);
  const row = ctx.state.baseTexts.find((entry) => entry.id === id);
  if (!row) return fail("Texto-base não encontrado.", 404);
  if (hasTitle) row.title = title;
  if (hasContent) row.content = content as string;
  return done({ ok: true, id, ...(hasTitle ? { title } : {}), ...(hasContent ? { content } : {}) });
};

const baseTextDelete: Route = async (ctx, { params }) => {
  const { state } = ctx;
  const id = Number(params.get("id"));
  if (!params.has("id") || !Number.isSafeInteger(id) || id < 1) return fail("Texto-base inválido.");
  if (!state.baseTexts.some((entry) => entry.id === id)) return fail("Texto-base não encontrado.", 404);
  const images = state.media.filter((image) => image.owner === "baseText" && image.ownerId === id).map((image) => image.id);
  await removeMedia(ctx, images);
  let unlinkedQuestions = 0;
  for (const row of state.questions) if (row.baseTextId === id) { row.baseTextId = null; row.updatedAt = now(ctx); unlinkedQuestions += 1; }
  let unlinkedImportBaseTexts = 0;
  for (const base of state.importBaseTexts) if (base.confirmedBaseTextId === id) { base.confirmedBaseTextId = null; unlinkedImportBaseTexts += 1; }
  state.baseTexts = state.baseTexts.filter((entry) => entry.id !== id);
  return done({ ok: true, id, unlinkedQuestions, unlinkedImportBaseTexts, removedImages: images.length, message: unlinkedQuestions ? `Texto-base excluído; ${unlinkedQuestions} questão(ões) ficaram sem texto-base.` : "Texto-base excluído." });
};

// ------------------------------------------------------------------ media

function canUpload(state: DemoState, owner: DemoState["media"][number]["owner"], id: number) {
  if (!mediaOwnerExists(state, owner, id)) return false;
  if (owner === "candidate") {
    const candidate = state.candidates.find((entry) => entry.id === id)!;
    const parent = state.imports.find((entry) => entry.id === candidate.importId);
    return !!parent && !parent.isFinalized && !isOneOf(CLOSED_CANDIDATE_STATES, candidate.reviewState);
  }
  if (owner === "importBaseText") {
    const base = state.importBaseTexts.find((entry) => entry.id === id)!;
    const parent = state.imports.find((entry) => entry.id === base.importId);
    return !!parent && !base.confirmedBaseTextId && !parent.isFinalized;
  }
  return true;
}

const mediaUpload: Route = async (ctx, { request }) => {
  const { state } = ctx;
  if (!ctx.blobs) return fail("O armazenamento não aceitou a imagem. Nada foi vinculado.", 502);
  let form: FormData;
  try { form = await request.formData(); } catch { return fail("Não foi possível enviar a imagem. Verifique o arquivo e tente novamente.", 500); }
  const owner = parseMediaOwner(form.get("owner"));
  const id = Number(form.get("id"));
  const file = form.get("file");
  if (!owner || !canUpload(state, owner, id)) return fail("Este registro não aceita novos anexos.", 409);
  if (!file || typeof file === "string") return fail("Escolha um arquivo de imagem.");
  if (file.size > MAX_IMAGE_BYTES) return fail("Cada imagem deve ter no máximo 8 MB.", 413);
  const bytes = new Uint8Array(await file.arrayBuffer());
  const checked = validateImage(file.name, file.type, bytes);
  if ("error" in checked) return fail(checked.error!);
  const imageId = nextId(state, "media");
  await ctx.blobs.put(imageId, new Blob([bytes], { type: checked.mimeType }));
  const siblings = state.media.filter((row) => row.owner === owner && row.ownerId === id);
  state.media.push({
    id: imageId, owner, ownerId: id, originalName: file.name.split(/[\\/]/).at(-1)?.replace(/[\x00-\x1f\x7f]/g, "").slice(0, 160) || "Imagem",
    mimeType: checked.mimeType, sizeBytes: bytes.byteLength, sortOrder: siblings.length ? Math.max(...siblings.map((row) => row.sortOrder)) + 1 : 0,
    altText: String(form.get("altText") || "").trim().slice(0, 500), builtIn: false,
  });
  return done({ imageId }, 201);
};

const mediaUpdate: Route = (ctx, { body, id }) => {
  const altText = typeof body?.altText === "string" ? body.altText.trim().slice(0, 500) : null;
  const sortOrder = Number(body?.sortOrder);
  const validOrder = Number.isSafeInteger(sortOrder) && sortOrder >= 0;
  if (altText === null && !validOrder) return fail("Informe descrição ou posição válida.");
  const row = ctx.state.media.find((entry) => entry.id === id);
  if (!row) return fail("Imagem não encontrada.", 404);
  if (altText !== null) row.altText = altText;
  if (validOrder) row.sortOrder = sortOrder;
  return done({ ok: true });
};

const mediaDelete: Route = async (ctx, { id }) => {
  if (!id || !ctx.state.media.some((entry) => entry.id === id)) return fail("Imagem não encontrada.", 404);
  await removeMedia(ctx, [id]);
  return done({ ok: true });
};

const mediaOrder: Route = (ctx, { body }) => {
  const owner = parseMediaOwner(body?.owner), id = Number(body?.id), ids = body?.ids;
  if (!owner || !validId(id) || !Array.isArray(ids) || ids.length > 100 || !ids.length || ids.some((item) => !Number.isSafeInteger(item) || item < 1) || new Set(ids).size !== ids.length) return fail("Seleção de imagens inválida.");
  const rows = ctx.state.media.filter((row) => row.owner === owner && row.ownerId === id);
  if (rows.length !== ids.length) return fail("A lista de imagens mudou. Atualize antes de ordenar.", 409);
  if (!ids.every((imageId) => rows.some((row) => row.id === imageId))) return fail("A seleção contém imagens de outro registro.", 403);
  ids.forEach((imageId, index) => { rows.find((row) => row.id === imageId)!.sortOrder = index; });
  return done({ ok: true });
};

// ----------------------------------------------------------- classification

class ClassificationError extends Error {
  status: number;
  issues: Array<{ id: number; reason: string }>;
  constructor(message: string, status = 400, issues: Array<{ id: number; reason: string }> = []) { super(message); this.status = status; this.issues = issues; }
}

const classificationUpdate: Route = (ctx, { body }) => {
  const { state } = ctx;
  if (!body) return fail("Informe um objeto JSON válido.", 400, { code: "CLASSIFICATION_VALIDATION", commitState: "not_started" });
  try {
    const action = String(body.action || "");
    const automatic = action === "reclassify-automatic";
    if (!["update-one", "batch-apply", "confirm", "reclassify-automatic"].includes(action)) throw new ClassificationError("Ação de classificação inválida.");
    const ids = Array.isArray(body.ids) ? [...new Set(body.ids.map(Number).filter((id) => Number.isInteger(id) && id > 0))] : [];
    if (!automatic && !ids.length) throw new ClassificationError("Selecione pelo menos uma questão.");
    const records = automatic ? state.questions.filter((row) => row.classificationMethod === "Automática") : state.questions.filter((row) => ids.includes(row.id));
    const missing = automatic ? [] : ids.filter((id) => !records.some((row) => row.id === id));
    if (missing.length) throw new ClassificationError("Há questões que não existem mais. Atualize a fila e revise a seleção.", 404, missing.map((id) => ({ id, reason: "Questão não encontrada." })));
    type Plan = { row: DemoQuestionRow; disciplineId: number; topicId: number | null; newTopic: string | null; subtopicId: number | null; subtopic: string | null; method: string; confidence: string; review: boolean };
    const plans: Plan[] = [], unresolved: Array<{ id: number; reason: string }> = [], skippedIds: number[] = [];
    const previous = (row: DemoQuestionRow): Plan => ({ row, disciplineId: row.disciplineId, topicId: row.topicId, newTopic: null, subtopicId: row.subtopicId, subtopic: row.subtopic, method: row.classificationMethod, confidence: row.classificationConfidence, review: row.classificationReviewRequired });
    const chainError = (row: DemoQuestionRow, requireResolved: boolean) => {
      if (!entity(state, "discipline", row.disciplineId)) return "A disciplina registrada não existe.";
      const topic = entity(state, "topic", row.topicId);
      if (row.topicId !== null && (!topic || topic.parentId !== row.disciplineId)) return "O assunto não pertence à disciplina registrada.";
      const subtopic = entity(state, "subtopic", row.subtopicId);
      if (row.subtopicId !== null && (!subtopic || !topic || subtopic.parentId !== topic.id)) return "O subassunto não pertence ao assunto registrado.";
      const legacy = row.subtopicId ? subtopic?.name ?? row.subtopic : row.subtopic;
      if (requireResolved && ((subtopic && legacy !== subtopic.name) || (!subtopic && clean(row.subtopic)))) return "O subassunto não está vinculado ao nome canônico. Selecione ou crie o cadastro no editor da questão antes de confirmar.";
      return null;
    };
    const topicsNamed = (disciplineId: number, name: string | null) => name ? children(state, "topic", disciplineId).filter((entry) => sameName(entry, normalizeEntityName(name))) : [];
    const subtopicsNamed = (topicId: number | null, name: string | null) => name && topicId ? children(state, "subtopic", topicId).filter((entry) => sameName(entry, normalizeEntityName(name))) : [];
    if (action === "confirm") {
      const issues: Array<{ id: number; reason: string }> = [];
      for (const row of records) {
        if (row.classificationMethod === "Manual") { skippedIds.push(row.id); continue; }
        const reason = chainError(row, true);
        if (reason) issues.push({ id: row.id, reason });
        else plans.push({ ...previous(row), method: "Confirmada manualmente", review: false });
      }
      if (issues.length) throw new ClassificationError("A seleção contém classificações não resolvidas. Regularize os vínculos no editor da questão antes de confirmar.", 400, issues);
    } else if (!automatic) {
      const disciplineId = Number(body.disciplineId || 0), confidence = clean(body.classificationConfidence) || "Alta";
      if (!disciplineId || !isOneOf(CLASSIFICATION_CONFIDENCES, confidence)) throw new ClassificationError("Informe disciplina e confiança válidas.");
      const discipline = entity(state, "discipline", disciplineId);
      if (!discipline) throw new ClassificationError("Disciplina não encontrada.", 404);
      const stop = (message: string): never => { throw new ClassificationError(message, 400, ids.map((id) => ({ id, reason: message }))); };
      if (!discipline.active) stop("Selecione uma disciplina ativa.");
      const topicName = clean(body.topicName), subtopicName = clean(body.subtopic);
      const matches = topicsNamed(disciplineId, topicName);
      if (matches.length > 1) stop("Há assuntos homônimos na mesma disciplina. Regularize o catálogo em Configurações.");
      const topic = matches[0] ?? null;
      if (topic && !topic.active) stop("O assunto está inativo. Reative o cadastro em Configurações ou selecione outro.");
      const subs = subtopicsNamed(topic?.id ?? null, subtopicName);
      if (subtopicName && (subs.length !== 1 || !subs[0].active)) stop("Subassunto não encontrado, ambíguo ou inativo neste assunto. Selecione ou crie o subassunto no editor da questão antes de salvar.");
      const sub = subtopicName ? subs[0] : null;
      for (const row of records) plans.push({ row, disciplineId, topicId: topic?.id ?? null, newTopic: topicName && !topic ? topicName : null, subtopicId: sub?.id ?? null, subtopic: sub?.name ?? null, method: "Confirmada manualmente", confidence, review: false });
    } else {
      for (const row of records) {
        const base = row.baseTextId ? state.baseTexts.find((entry) => entry.id === row.baseTextId)?.content ?? "" : "";
        const suggestion = classifyQuestionText(`${base}\n${row.statement}\n${row.options.map((option) => option.content).join(" ")}`);
        const disciplines = state.entities.filter((entry) => entry.kind === "discipline" && entry.name === suggestion.discipline && entry.active);
        const fallback = (reason: string) => {
          const invalid = chainError(row, row.subtopicId !== null);
          if (invalid) throw new ClassificationError("Há uma hierarquia anterior inválida. Regularize a questão antes de reclassificar o conjunto.", 400, [{ id: row.id, reason: invalid }]);
          plans.push({ ...previous(row), confidence: "Baixa", review: true });
          unresolved.push({ id: row.id, reason });
        };
        if (disciplines.length !== 1) { fallback("A sugestão não identifica uma disciplina ativa inequívoca."); continue; }
        const disciplineId = disciplines[0].id;
        const matches = topicsNamed(disciplineId, suggestion.topic);
        const topic = matches.length === 1 ? matches[0] : null;
        if (matches.length > 1 || (topic && !topic.active)) { fallback("O assunto sugerido está ambíguo ou inativo."); continue; }
        const subs = subtopicsNamed(topic?.id ?? null, suggestion.subtopic);
        const sub = suggestion.subtopic && subs.length === 1 && subs[0].active ? subs[0] : null;
        const pending = Boolean(suggestion.subtopic && !sub);
        if (pending) unresolved.push({ id: row.id, reason: "Subassunto sugerido sem vínculo ativo inequívoco. Use o editor da questão para selecionar ou criar o cadastro." });
        plans.push({ row, disciplineId, topicId: topic?.id ?? null, newTopic: !pending && !topic ? suggestion.topic : null, subtopicId: sub?.id ?? null, subtopic: sub?.name ?? suggestion.subtopic, method: "Automática", confidence: suggestion.confidence, review: pending || suggestion.reviewRequired });
      }
    }
    for (const plan of plans) {
      let topicId = plan.topicId;
      if (plan.newTopic) topicId = (children(state, "topic", plan.disciplineId).find((entry) => entry.name === plan.newTopic) ?? addEntity(state, "topic", plan.newTopic, plan.disciplineId)).id;
      Object.assign(plan.row, { disciplineId: plan.disciplineId, topicId, subtopicId: plan.subtopicId, subtopic: plan.subtopic, classificationMethod: plan.method, classificationConfidence: plan.confidence, classificationReviewRequired: plan.review, updatedAt: now(ctx) });
    }
    const updatedIds = plans.map((plan) => plan.row.id);
    return done({ ok: true, updated: updatedIds.length, updatedIds, skippedIds, unresolved, commitState: "committed", atomicity: "request", questions: pendingClassifications(state) });
  } catch (error) {
    if (error instanceof ClassificationError) return fail(error.message, error.status, { code: "CLASSIFICATION_VALIDATION", commitState: "not_started", issues: error.issues });
    throw error;
  }
};

// -------------------------------------------------------------- maintenance

const maintenance: Route = async (ctx, { body }) => {
  const { state } = ctx;
  if (body?.action === "clear-logs") return ok({ ok: true, removed: 0, message: "Registros técnicos removidos. O histórico de estudo foi preservado." });
  if (body?.action === "cleanup-import") {
    const importId = Number(body.importId || 0);
    const current = state.imports.find((entry) => entry.id === importId);
    if (!current) return fail("Importação temporária não encontrada.", 404);
    const confirmed = state.candidates.some((candidate) => candidate.importId === importId && candidate.reviewState === "Importada");
    if (confirmed || ["Importado", "Efetivada"].includes(current.status)) return fail("Esta importação já possui questões efetivadas e não pode ser tratada como staging temporário.", 409);
    await removeImportStaging(ctx, importId);
    state.imports = state.imports.filter((entry) => entry.id !== importId && entry.parentImportId !== importId);
    return done({ ok: true, message: "Importação temporária e seus candidatos foram removidos." });
  }
  return fail("Ação de manutenção inválida.");
};

// ------------------------------------------------------------------ table

type Entry = { method: string; pattern: RegExp; run: Route; raw?: boolean };
const ROUTES: Entry[] = [
  { method: "POST", pattern: /^\/api\/questions$/, run: questionCreate },
  { method: "PATCH", pattern: /^\/api\/questions\/bulk$/, run: questionsBulk },
  { method: "PATCH", pattern: /^\/api\/questions\/(\d+)$/, run: questionUpdate },
  { method: "DELETE", pattern: /^\/api\/questions\/(\d+)$/, run: questionDelete },
  { method: "POST", pattern: /^\/api\/attempts$/, run: attemptCreate },
  { method: "DELETE", pattern: /^\/api\/attempts$/, run: attemptsDelete },
  { method: "POST", pattern: /^\/api\/review$/, run: reviewMark },
  { method: "POST", pattern: /^\/api\/simulations$/, run: simulationCreate },
  { method: "PATCH", pattern: /^\/api\/simulations\/(\d+)$/, run: simulationUpdate },
  { method: "DELETE", pattern: /^\/api\/simulations\/(\d+)$/, run: simulationDelete },
  { method: "POST", pattern: /^\/api\/meta$/, run: disciplineCreate },
  { method: "POST", pattern: /^\/api\/settings\/entities$/, run: entityCreate },
  { method: "PATCH", pattern: /^\/api\/settings\/entities$/, run: entityUpdate },
  { method: "DELETE", pattern: /^\/api\/settings\/entities$/, run: entityDelete },
  { method: "POST", pattern: /^\/api\/settings\/entities\/bulk$/, run: entityBulkDelete },
  { method: "PATCH", pattern: /^\/api\/base-texts$/, run: baseTextUpdate },
  { method: "DELETE", pattern: /^\/api\/base-texts$/, run: baseTextDelete },
  { method: "POST", pattern: /^\/api\/media$/, run: mediaUpload, raw: true },
  { method: "POST", pattern: /^\/api\/media\/order$/, run: mediaOrder },
  { method: "PATCH", pattern: /^\/api\/media\/(\d+)$/, run: mediaUpdate },
  { method: "DELETE", pattern: /^\/api\/media\/(\d+)$/, run: mediaDelete },
  { method: "PATCH", pattern: /^\/api\/classifications$/, run: classificationUpdate },
  { method: "POST", pattern: /^\/api\/maintenance$/, run: maintenance },
  ...IMPORT_ROUTES,
];

export const WRITE_ROUTES = {
  match(method: string, path: string) {
    for (const entry of ROUTES) {
      if (entry.method !== method) continue;
      const match = entry.pattern.exec(path);
      if (match) return { run: entry.run, raw: entry.raw, id: match[1] ? Number(match[1]) : undefined };
    }
    return null;
  },
  questionImpact: (ctx: WorkspaceContext, id: number) => ok({ impact: questionImpactOf(ctx.state, id) }),
  simulationImpact: (ctx: WorkspaceContext, id: number) => ok({ impact: simulationImpactOf(ctx.state, id) }),
  entityImpactGet,
};

export { refreshImportStatus };
