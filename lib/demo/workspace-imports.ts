// Import in the demo workspace: the same staging flow as the real API
// (worker/domain/api/imports/**, import-candidates/**): lib/import-parser.ts
// parses the text, candidates wait in review and, once confirmed, become
// questions of the local workspace. Nothing leaves the visitor's browser.
// No "@/" alias: Node loads this module directly in the tests.

import { cleanEntityName, isCatalogKind, normalizeEntityName, slugifyEntity } from "../entities.ts";
import { CLASSIFICATION_CONFIDENCES, CLOSED_CANDIDATE_STATES, COMMENT_ORIGINS, COMMENT_REVIEW_STATUSES, DUPLICATE_DECISIONS, QUESTION_STATUSES, SOURCE_TYPES, isOneOf } from "../canonical-values.ts";
import { IMPORT_BATCH_SIZE, MAX_IMPORT_DOCUMENTS, MAX_STAGED_QUESTIONS } from "../import-batch.ts";
import { ImportFormatError, normalizeComparableText, parseImportText, parseStandaloneAnswerKey } from "../import-parser.ts";
import { questionMetadataError, questionOptionsError } from "../question-validation.ts";
import type { ImportCandidate, ImportDetail, ImportSummary } from "../types.ts";
import { parseQuestionYear } from "../year.ts";
import { entity, nextId, ownerMedia, type DemoCandidateRow, type DemoEntity, type DemoImportRow, type DemoMissingEntity, type DemoState } from "./state.ts";
import { clean, done, fail, hierarchyError, now, removeMedia, type RouteInput, type WorkspaceContext, type WorkspaceResult } from "./workspace-core.ts";

type Route = (ctx: WorkspaceContext, input: RouteInput) => Promise<WorkspaceResult> | WorkspaceResult;
const commentOrigins = new Set<string>(COMMENT_ORIGINS);
const commentStatuses = new Set<string>(COMMENT_REVIEW_STATUSES);
const MISSING_WARNING = "Há entidades explícitas ainda não cadastradas. Use Criar e vincular.";
const catalogKey = { board: "boardId", organization: "organizationId", contest: "contestId", role: "roleId", difficulty: "difficultyId" } as const;

function tokenSimilarity(left: string, right: string) {
  const leftTokens = new Set(left.split(" ").filter(Boolean));
  const rightTokens = new Set(right.split(" ").filter(Boolean));
  if (leftTokens.size < 5 || rightTokens.size < 5) return 0;
  let intersection = 0;
  for (const token of leftTokens) if (rightTokens.has(token)) intersection += 1;
  return intersection / (leftTokens.size + rightTokens.size - intersection);
}

async function contentHash(text: string): Promise<string | null> {
  if (!globalThis.crypto?.subtle) return null;
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

const byName = (state: DemoState, kind: DemoEntity["kind"], name: string | null, parentId?: number | null) =>
  name ? state.entities.find((entry) => entry.kind === kind && normalizeEntityName(entry.name) === normalizeEntityName(name) && (parentId === undefined || entry.parentId === parentId)) : undefined;

// ------------------------------------------------------------------ reads

function counts(state: DemoState, importId: number) {
  const own = state.candidates.filter((candidate) => candidate.importId === importId);
  return {
    pendingCount: own.filter((candidate) => candidate.reviewState === "Pendente").length,
    reviewCount: own.filter((candidate) => candidate.reviewState === "Revisada").length,
    confirmedCount: own.filter((candidate) => candidate.reviewState === "Importada").length,
  };
}

function summary(state: DemoState, row: DemoImportRow): ImportSummary {
  return {
    id: row.id, parentImportId: row.parentImportId, originalName: row.originalName, fileType: row.fileType, sourceKind: row.sourceKind,
    size: row.size, contentHash: row.contentHash, status: row.status, detectedQuestionCount: row.detectedQuestionCount, notes: row.notes,
    errorMessage: row.errorMessage, importedAt: row.importedAt, updatedAt: row.updatedAt, progressProcessed: row.progressProcessed,
    progressTotal: row.progressTotal, isFinalized: row.isFinalized, visualReviewRequired: row.visualReviewRequired,
    lastActivityAt: row.lastActivityAt || row.updatedAt, finalizedAt: row.finalizedAt, ...counts(state, row.id),
  } as ImportSummary;
}

export function importsGet(state: DemoState) {
  return { imports: [...state.imports].sort((a, b) => b.importedAt.localeCompare(a.importedAt) || b.id - a.id).slice(0, 100).map((row) => summary(state, row)) };
}

/** Same shape as getImportById. */
export function importDetail(state: DemoState, id: number): ImportDetail | null {
  const row = state.imports.find((entry) => entry.id === id);
  if (!row) return null;
  const baseTexts = state.importBaseTexts.filter((base) => base.importId === id).sort((a, b) => a.id - b.id).map((base) => {
    const confirmed = base.confirmedBaseTextId ? state.baseTexts.find((entry) => entry.id === base.confirmedBaseTextId) : undefined;
    return { id: base.id, importId: base.importId, title: confirmed ? confirmed.title : base.title, content: base.content, questionRange: base.questionRange,
      confirmedBaseTextId: base.confirmedBaseTextId, images: [...ownerMedia(state, "importBaseText", base.id), ...ownerMedia(state, "baseText", base.confirmedBaseTextId)] };
  });
  const candidates = state.candidates.filter((candidate) => candidate.importId === id)
    .sort((a, b) => (parseInt(a.detectedNumber ?? "", 10) || 0) - (parseInt(b.detectedNumber ?? "", 10) || 0) || a.id - b.id)
    .map((candidate) => ({
      ...candidate,
      disciplineName: entity(state, "discipline", candidate.disciplineId)?.name ?? null,
      options: candidate.options.map((option) => ({ ...option })),
      images: [...ownerMedia(state, "candidate", candidate.id), ...ownerMedia(state, "question", candidate.confirmedQuestionId)],
    }) as ImportCandidate);
  return { ...summary(state, row), extractedText: row.extractedText, normalizedText: row.normalizedText, baseTexts, candidates } as ImportDetail;
}

/** Same rule as refreshImportStatus. */
export function refreshImportStatus(state: DemoState, importId: number, at: string) {
  const own = state.candidates.filter((candidate) => candidate.importId === importId);
  const imported = own.filter((candidate) => candidate.reviewState === "Importada").length;
  const discarded = own.filter((candidate) => ["Descartada", "Removida"].includes(candidate.reviewState)).length;
  const pending = own.filter((candidate) => candidate.reviewState === "Pendente").length;
  const status = own.length > 0 && imported + discarded === own.length ? "Importado" : pending > 0 ? "Revisão necessária" : "Pronto para importar";
  const row = state.imports.find((entry) => entry.id === importId);
  if (row) Object.assign(row, { status, isFinalized: status === "Importado", finalizedAt: status === "Importado" ? at : row.finalizedAt, updatedAt: at, lastActivityAt: at });
  return status;
}

/** Removes the staging rows (candidates, staged passages and their images) of one import. */
export async function removeImportStaging(ctx: WorkspaceContext, importId: number, keepImported = false) {
  const { state } = ctx;
  const candidates = state.candidates.filter((candidate) => candidate.importId === importId && (!keepImported || candidate.reviewState !== "Importada"));
  const bases = state.importBaseTexts.filter((base) => base.importId === importId && (!keepImported || !base.confirmedBaseTextId));
  const candidateIds = new Set(candidates.map((candidate) => candidate.id));
  const baseIds = new Set(bases.map((base) => base.id));
  await removeMedia(ctx, state.media.filter((image) => (image.owner === "candidate" && candidateIds.has(image.ownerId)) || (image.owner === "importBaseText" && baseIds.has(image.ownerId))).map((image) => image.id));
  state.candidates = state.candidates.filter((candidate) => !candidateIds.has(candidate.id));
  state.importBaseTexts = state.importBaseTexts.filter((base) => !baseIds.has(base.id));
}

// ----------------------------------------------------------------- create

type ImportInput = { name?: string; type?: string; size?: number; hash?: string; text?: string; notes?: string; hasVisual?: boolean };

const importCreate: Route = async (ctx, { body }) => {
  const { state } = ctx;
  const items = Array.isArray(body?.items) ? body!.items as ImportInput[] : [];
  if (items.length > MAX_IMPORT_DOCUMENTS) return fail("Envie no máximo 10 documentos por vez. Nenhum documento deste lote foi processado.");
  if (!items.length) return fail("Envie pelo menos um arquivo ou um texto para importar.");
  let parsedItems: ReturnType<typeof parseImportText>[];
  try {
    parsedItems = items.map((item) => parseImportText(typeof item.text === "string" ? item.text : ""));
  } catch (error) {
    if (error instanceof ImportFormatError) return fail(error.message);
    throw error;
  }
  const stagedQuestions = parsedItems.reduce((total, parsed) => total + parsed.candidates.length, 0);
  if (stagedQuestions > MAX_STAGED_QUESTIONS) return fail(`Este lote tem ${stagedQuestions} questões; envie no máximo ${MAX_STAGED_QUESTIONS} por vez. Divida o arquivo e importe as partes separadamente. Nenhum documento deste lote foi processado.`);
  const at = now(ctx);
  const existing = state.questions.map((row) => ({ ...row, normalized: normalizeComparableText(row.statement) }));
  const created: number[] = [];
  for (const [index, item] of items.entries()) {
    const text = typeof item.text === "string" ? item.text.trim() : "";
    const importId = nextId(state, "import");
    created.push(importId);
    const row: DemoImportRow = {
      id: importId, parentImportId: null, originalName: item.name?.trim() || `Texto colado ${index + 1}`, fileType: item.type?.trim() || "text/plain",
      sourceKind: item.name ? "Arquivo" : "Texto colado", size: Number(item.size) || new TextEncoder().encode(text).length,
      contentHash: item.hash?.trim() || (text ? await contentHash(text) : null), status: "Processando", detectedQuestionCount: 0,
      notes: item.notes?.trim() || null, errorMessage: null, extractedText: text || null, normalizedText: null, importedAt: at, updatedAt: at,
      progressProcessed: 0, progressTotal: 0, isFinalized: false, visualReviewRequired: Boolean(item.hasVisual), lastActivityAt: at, finalizedAt: null,
    };
    state.imports.push(row);
    if (!text) {
      Object.assign(row, { status: "Revisão necessária", errorMessage: "Nenhum texto pôde ser extraído. O documento pode estar escaneado e precisa de OCR/revisão manual." });
      continue;
    }
    const parsed = parsedItems[index];
    row.progressTotal = parsed.candidates.length;
    const baseIds = new Map<string, number>();
    for (const base of parsed.baseTexts) {
      const id = nextId(state, "importBaseText");
      state.importBaseTexts.push({ id, importId, title: base.title, content: base.content, questionRange: base.questionRange, confirmedBaseTextId: null });
      baseIds.set(base.key, id);
    }
    let requiresReview = parsed.warnings.length > 0;
    for (const candidate of parsed.candidates) {
      const normalized = normalizeComparableText(candidate.statement);
      const duplicates = existing.filter((question) => {
        if (question.normalized === normalized) return true;
        const metadataMatch = candidate.detectedNumber && candidate.board && candidate.year && question.originalNumber === candidate.detectedNumber
          && (!candidate.board || question.board === candidate.board) && (!candidate.year || Number(question.year) === candidate.year)
          && (!candidate.role || question.role === candidate.role);
        return metadataMatch || tokenSimilarity(normalized, question.normalized) >= 0.92;
      }).map((question) => question.id).slice(0, 10);
      const warnings = [...candidate.warnings];
      if (duplicates.length) warnings.push("Possível duplicata encontrada no banco.");
      if (candidate.classificationReviewRequired) warnings.push("Classificação automática requer revisão.");
      if (warnings.length) requiresReview = true;
      const missing: DemoMissingEntity[] = [];
      const discipline = byName(state, "discipline", candidate.suggestedDiscipline);
      if (candidate.explicitDiscipline && !discipline) missing.push({ kind: "discipline", value: candidate.explicitDiscipline, normalized: normalizeEntityName(candidate.explicitDiscipline) });
      const topic = discipline ? byName(state, "topic", candidate.suggestedTopic, discipline.id) : undefined;
      if (candidate.explicitTopic && !topic) missing.push({ kind: "topic", value: candidate.explicitTopic, normalized: normalizeEntityName(candidate.explicitTopic) });
      const subtopic = topic ? byName(state, "subtopic", candidate.suggestedSubtopic, topic.id) : undefined;
      if (candidate.explicitSubtopic && !subtopic) missing.push({ kind: "subtopic", value: candidate.explicitSubtopic, normalized: normalizeEntityName(candidate.explicitSubtopic) });
      const catalog = {
        board: byName(state, "board", candidate.board), organization: byName(state, "organization", candidate.organization), contest: byName(state, "contest", candidate.contest),
        role: byName(state, "role", candidate.role), difficulty: byName(state, "difficulty", candidate.difficulty),
      };
      for (const kind of ["board", "organization", "contest", "role", "difficulty"] as const) {
        const value = candidate[kind];
        if (value && !catalog[kind]) missing.push({ kind, value, normalized: normalizeEntityName(value) });
      }
      if (missing.length) { warnings.push(MISSING_WARNING); requiresReview = true; }
      if (candidate.conflicts.length) requiresReview = true;
      const id = nextId(state, "candidate");
      state.candidates.push({
        id, importId, baseTextCandidateId: candidate.baseTextKey ? baseIds.get(candidate.baseTextKey) ?? null : null, detectedNumber: candidate.detectedNumber,
        rawText: candidate.rawText, statement: candidate.statement, answerKey: candidate.answerKey, comment: candidate.comment, commentOrigin: candidate.commentOrigin,
        commentReviewStatus: candidate.commentReviewStatus, disciplineId: discipline?.id ?? null, topicName: candidate.suggestedTopic, topicId: topic?.id ?? null,
        subtopic: candidate.suggestedSubtopic, subtopicId: subtopic?.id ?? null, classificationMethod: candidate.classificationMethod,
        classificationConfidence: candidate.classificationConfidence, classificationReviewRequired: candidate.classificationReviewRequired,
        board: candidate.board, boardId: catalog.board?.id ?? null, organization: candidate.organization, organizationId: catalog.organization?.id ?? null,
        contest: candidate.contest, contestId: catalog.contest?.id ?? null, role: candidate.role, roleId: catalog.role?.id ?? null,
        difficulty: candidate.difficulty, difficultyId: catalog.difficulty?.id ?? null, status: candidate.status || (candidate.answerKey ? "Ativa" : "Sem gabarito"),
        year: candidate.year, confidence: candidate.confidence, warnings, metadata: candidate.metadata, conflicts: candidate.conflicts, missingEntities: missing,
        visualReviewRequired: Boolean(item.hasVisual), duplicateQuestionIds: duplicates, duplicateDecision: null, sourceType: candidate.sourceType || "Material externo",
        reviewState: "Pendente", transcriptionCorrected: false, confirmedQuestionId: null,
        options: candidate.options.map((option) => ({ id: nextId(state, "option"), label: option.label, content: option.content, position: option.position })),
      });
      row.progressProcessed += 1;
    }
    Object.assign(row, {
      normalizedText: parsed.normalizedText, status: !parsed.candidates.length || requiresReview ? "Revisão necessária" : "Pronto para importar",
      detectedQuestionCount: parsed.candidates.length, errorMessage: parsed.candidates.length ? null : parsed.warnings.join(" "), updatedAt: at, lastActivityAt: at,
    });
  }
  return done({ imports: created.map((id) => importDetail(state, id)).filter(Boolean) }, 201);
};

// ----------------------------------------------------------------- review

/** Same as resolveImportEntities: names edited in the review are resolved again. */
function resolveEntities(state: DemoState, body: Record<string, unknown>, current: DemoCandidateRow) {
  const missing: DemoMissingEntity[] = [];
  const values: Record<string, string | number | null> = {};
  let error: string | null = null;
  const disciplineId = Number(body.disciplineId || 0) || null;
  values.disciplineId = disciplineId;
  if (disciplineId) {
    if (entity(state, "discipline", disciplineId)?.active !== 1) error = "Selecione uma disciplina ativa.";
  } else {
    const value = current.missingEntities.find((entry) => entry.kind === "discipline")?.value;
    if (value) missing.push({ kind: "discipline", value, normalized: normalizeEntityName(value) });
  }
  for (const [kind, nameKey, idKey] of [
    ["topic", "topicName", "topicId"], ["subtopic", "subtopic", "subtopicId"], ["board", "board", "boardId"], ["organization", "organization", "organizationId"],
    ["contest", "contest", "contestId"], ["role", "role", "roleId"], ["difficulty", "difficulty", "difficultyId"],
  ] as const) {
    const value = cleanEntityName(body[nameKey]);
    const parentId = kind === "topic" ? disciplineId : kind === "subtopic" ? (values.topicId as number | null) : undefined;
    const row = value ? (kind === "topic" || kind === "subtopic" ? byName(state, kind, value, parentId ?? -1) : byName(state, kind, value)) : undefined;
    if ((kind === "topic" || kind === "subtopic") && Number(body[idKey] || 0)) {
      const linked = entity(state, kind, Number(body[idKey]));
      if (!linked || linked.parentId !== (parentId ?? -1) || !linked.active) error = "O assunto ou subassunto não pertence à hierarquia selecionada ou está inativo.";
    }
    if (row && !row.active) error = `O cadastro “${row.name}” está inativo. Reative-o nas configurações ou escolha outro.`;
    values[nameKey] = row?.name || value || null;
    values[idKey] = row?.active ? row.id : null;
    if (value && !row) missing.push({ kind, value, normalized: normalizeEntityName(value) });
  }
  return { values, missing, error };
}

async function reviewCandidate(ctx: WorkspaceContext, id: number, body: Record<string, unknown>, refresh: boolean): Promise<WorkspaceResult> {
  const { state } = ctx;
  const current = state.candidates.find((candidate) => candidate.id === id);
  if (!current) return fail("Candidato não encontrado.", 404);
  const parent = state.imports.find((entry) => entry.id === current.importId);
  if (parent?.status === "Cancelada") return fail("Esta importação foi cancelada.", 409);
  if (isOneOf(CLOSED_CANDIDATE_STATES, current.reviewState)) return fail("Esta candidata já foi importada, removida ou descartada e não pode ser revisada.", 409);
  if (body.action === "remove") {
    current.reviewState = "Removida";
    if (refresh) refreshImportStatus(state, current.importId, now(ctx));
    return done({ ok: true, state: "Removida" });
  }
  const validationError = questionMetadataError(body) || questionOptionsError(body.options);
  if (validationError) return fail(validationError);
  const year = parseQuestionYear(body.year);
  if (year === undefined) return fail("Informe um ano válido com quatro dígitos (AAAA).");
  const statement = clean(body.statement);
  const options = Array.isArray(body.options)
    ? body.options.map((option: Record<string, unknown>, position: number) => ({ label: clean(option?.label)?.toUpperCase() ?? "", content: clean(option?.content) ?? "", position })).filter((option) => option.label && option.content)
    : [];
  if (!statement || options.length < 2) return fail("Informe o enunciado e pelo menos duas alternativas.");
  if (new Set(options.map((option) => option.label)).size !== options.length) return fail("As alternativas devem ter rótulos diferentes.");
  const answerKey = clean(body.status) === "Anulada" ? "ANULADA" : clean(body.answerKey)?.toUpperCase() ?? null;
  if (answerKey && answerKey !== "ANULADA" && !options.some((option) => option.label === answerKey)) return fail("O gabarito não corresponde a uma alternativa.");
  const baseTextCandidateId = Number(body.baseTextCandidateId || 0) || null;
  if (baseTextCandidateId && !state.importBaseTexts.some((base) => base.id === baseTextCandidateId && base.importId === current.importId)) return fail("Texto-base inválido.");
  const duplicateDecision = clean(body.duplicateDecision);
  if (duplicateDecision && !isOneOf(DUPLICATE_DECISIONS, duplicateDecision)) return fail("Decisão de duplicata inválida.");
  const sourceType = clean(body.sourceType) || "Material externo";
  if (!isOneOf(SOURCE_TYPES, sourceType)) return fail("Origem da questão inválida.");
  const commentOrigin = clean(body.commentOrigin) || "Não informada";
  if (!commentOrigins.has(commentOrigin)) return fail("Origem do comentário inválida.");
  const commentReviewStatus = clean(body.commentReviewStatus) || "Não revisado";
  if (!commentStatuses.has(commentReviewStatus)) return fail("Status do comentário inválido.");
  const disciplineId = Number(body.disciplineId || 0);
  if (!disciplineId && body.action !== "review") return fail("Escolha uma disciplina antes de concluir a revisão.");
  const classificationConfidence = clean(body.classificationConfidence) || "Baixa";
  if (!isOneOf(CLASSIFICATION_CONFIDENCES, classificationConfidence)) return fail("Confiança da classificação inválida.");
  const warnings: string[] = [];
  let confidence = 100;
  if (!answerKey) { warnings.push("Gabarito não identificado."); confidence -= 15; }
  if (current.duplicateQuestionIds.length) { warnings.push("Possível duplicata encontrada no banco."); confidence -= 10; }
  const resolved = resolveEntities(state, body, current);
  if (resolved.error) return fail(resolved.error);
  if (resolved.missing.length && body.action !== "review") return fail("Crie e vincule as entidades ausentes antes de concluir a revisão.", 409);
  const reviewState = resolved.missing.length || !disciplineId ? "Pendente" : "Revisada";
  if (resolved.missing.length) warnings.push(MISSING_WARNING);
  if (!disciplineId) warnings.push("Escolha uma disciplina antes de concluir a revisão.");
  const finalStatus = answerKey === "ANULADA" ? "Anulada" : clean(body.status) || current.status || "Ativa";
  if (!isOneOf(QUESTION_STATUSES, finalStatus)) return fail("Escolha um status válido para a questão.");
  const value = resolved.values;
  Object.assign(current, {
    baseTextCandidateId, detectedNumber: clean(body.detectedNumber), statement, answerKey, comment: clean(body.comment), commentOrigin, commentReviewStatus,
    disciplineId: disciplineId || null, topicName: value.topicName, topicId: value.topicId, subtopic: value.subtopic, subtopicId: value.subtopicId,
    classificationMethod: "Confirmada manualmente", classificationConfidence, classificationReviewRequired: false,
    board: value.board, boardId: value.boardId, organization: value.organization, organizationId: value.organizationId, contest: value.contest, contestId: value.contestId,
    role: value.role, roleId: value.roleId, difficulty: value.difficulty, difficultyId: value.difficultyId, status: finalStatus, year, confidence, warnings,
    conflicts: [], duplicateDecision, sourceType, reviewState, missingEntities: resolved.missing, transcriptionCorrected: Boolean(body.transcriptionCorrected),
    options: options.map((option) => ({ id: nextId(state, "option"), ...option })),
  } as Partial<DemoCandidateRow>);
  if (refresh) refreshImportStatus(state, current.importId, now(ctx));
  return done({ ok: true, state: reviewState, missingEntities: resolved.missing });
}

const candidateUpdate: Route = (ctx, { body, id }) => reviewCandidate(ctx, id!, body ?? {}, true);

const candidatesReview: Route = async (ctx, { body, id }) => {
  const items = body?.candidates as Array<{ id: number; draft: Record<string, unknown> }> | undefined;
  if (!id || !Array.isArray(items) || !items.length || items.length > IMPORT_BATCH_SIZE
    || items.some((item) => !Number.isSafeInteger(item?.id) || item.id < 1 || !item.draft || typeof item.draft !== "object") || new Set(items.map((item) => item.id)).size !== items.length) {
    return fail(`Selecione de 1 a ${IMPORT_BATCH_SIZE} candidatas válidas, sem repetição por requisição.`);
  }
  const results: Array<{ id: number; ok: boolean; state?: string; reason?: string }> = [];
  let changed = false;
  for (const item of items) {
    if (!ctx.state.candidates.some((candidate) => candidate.id === item.id && candidate.importId === id)) { results.push({ id: item.id, ok: false, reason: "Candidata não pertence a esta importação." }); continue; }
    const result = await reviewCandidate(ctx, item.id, { ...item.draft, action: "review" }, false);
    const payload = result.body as { error?: string; state?: string };
    results.push(result.status < 400 ? { id: item.id, ok: true, state: payload.state } : { id: item.id, ok: false, reason: payload.error || "Revisão não salva." });
    changed ||= result.status < 400;
  }
  if (changed) refreshImportStatus(ctx.state, id, now(ctx));
  return { status: 200, body: { ok: true, saved: results.filter((item) => item.ok).length, results }, changed };
};

const candidateEntities: Route = (ctx, { body, id }) => {
  const { state } = ctx;
  const kind = String(body?.kind || "");
  const value = cleanEntityName(body?.value);
  const normalized = normalizeEntityName(value);
  if (!id || !["discipline", "topic", "subtopic", "board", "organization", "contest", "role", "difficulty"].includes(kind) || !value) return fail("Entidade inválida.");
  const candidate = state.candidates.find((entry) => entry.id === id);
  if (!candidate) return fail("Candidato não encontrado.", 404);
  if (!["Pendente", "Revisada"].includes(candidate.reviewState)) return fail("Este candidato não está mais em revisão.", 409);
  if (!candidate.missingEntities.some((entry) => entry.kind === kind && entry.normalized === normalized)) return fail("Esta pendência já foi resolvida. Atualize a revisão.", 409);
  const parentId = kind === "topic" ? Number(candidate.disciplineId || 0) : kind === "subtopic" ? Number(candidate.topicId || 0) : 0;
  if (kind === "topic" && !parentId) return fail("Vincule primeiro a disciplina.", 409);
  if (kind === "subtopic") {
    if (!parentId) return fail("Vincule primeiro o assunto.", 409);
    if (entity(state, "topic", parentId)?.parentId !== candidate.disciplineId) return fail("O assunto não pertence à disciplina desta questão.", 409);
  }
  if (!["discipline", "topic", "subtopic"].includes(kind) && !isCatalogKind(kind)) return fail("Categoria inválida.");
  const entityKind = kind as DemoEntity["kind"];
  const existing = kind === "topic" || kind === "subtopic" ? byName(state, entityKind, value, parentId) : byName(state, entityKind, value);
  if (existing && !existing.active) return fail("Este cadastro está inativo. Reative-o nas configurações antes de vincular.", 409);
  if (kind === "topic" && entity(state, "discipline", parentId)?.active !== 1) return fail("Selecione uma disciplina ativa antes de criar o assunto.", 409);
  if (kind === "subtopic" && entity(state, "topic", parentId)?.active !== 1) return fail("Selecione um assunto ativo antes de criar o subassunto.", 409);
  const rows = body?.applyAll ? state.candidates.filter((entry) => entry.importId === candidate.importId && ["Pendente", "Revisada"].includes(entry.reviewState)) : [candidate];
  const targets = rows.filter((row) => (kind !== "topic" || row.disciplineId === candidate.disciplineId) && (kind !== "subtopic" || row.topicId === candidate.topicId)
    && row.missingEntities.some((entry) => entry.kind === kind && entry.normalized === normalized));
  if (!targets.length) return fail("A pendência mudou. Atualize a revisão antes de criar a entidade.", 409);
  const linked = existing ?? (() => {
    const created: DemoEntity = { id: nextId(state, "entity"), kind: entityKind, name: value, active: 1, sortOrder: 0, parentId: kind === "topic" || kind === "subtopic" ? parentId : null, slug: kind === "discipline" ? slugifyEntity(value) : null };
    state.entities.push(created);
    return created;
  })();
  for (const row of targets) {
    row.reviewState = "Pendente";
    row.missingEntities = row.missingEntities.filter((entry) => !(entry.kind === kind && entry.normalized === normalized));
    if (kind === "discipline") row.disciplineId = linked.id;
    else if (kind === "topic") Object.assign(row, { topicId: linked.id, topicName: value });
    else if (kind === "subtopic") Object.assign(row, { subtopicId: linked.id, subtopic: value });
    else if (isCatalogKind(kind)) Object.assign(row, { [catalogKey[kind]]: linked.id, [kind]: value });
    if (!row.missingEntities.length) row.warnings = row.warnings.filter((warning) => warning !== MISSING_WARNING);
  }
  const parent = state.imports.find((entry) => entry.id === candidate.importId);
  if (parent) parent.lastActivityAt = now(ctx);
  return done({ ok: true, entityId: linked.id, linked: targets.length });
};

// ------------------------------------------------------------- finalizing

class ReviewError extends Error {}

function confirmCandidate(ctx: WorkspaceContext, candidate: DemoCandidateRow, originalName: string) {
  const { state } = ctx;
  if (isOneOf(CLOSED_CANDIDATE_STATES, candidate.reviewState)) return { id: candidate.id, state: candidate.reviewState };
  if (candidate.reviewState !== "Revisada") throw new ReviewError("Salve a revisão da questão antes de confirmá-la.");
  if (parseQuestionYear(candidate.year) === undefined) throw new ReviewError("Ano inválido; informe quatro dígitos (AAAA).");
  if (candidate.missingEntities.length) throw new ReviewError("Resolva as entidades pendentes antes de confirmar.");
  const statement = clean(candidate.statement);
  const label = candidate.detectedNumber || candidate.id;
  if (!statement || candidate.options.length < 2) throw new ReviewError(`Questão ${label}: revise o enunciado e as alternativas.`);
  let duplicates = [...candidate.duplicateQuestionIds];
  const newlyFound = state.questions.filter((row) => row.statement === statement).map((row) => row.id).filter((id) => !duplicates.includes(id));
  if (newlyFound.length) {
    duplicates = [...new Set([...duplicates, ...newlyFound])];
    Object.assign(candidate, { duplicateQuestionIds: duplicates, duplicateDecision: null, reviewState: "Pendente" });
    throw new ReviewError(`Questão ${label}: uma duplicata foi gravada desde a análise. Revise a decisão antes de confirmar.`);
  }
  const decision = clean(candidate.duplicateDecision);
  if (duplicates.length && !decision) throw new ReviewError(`Questão ${label}: escolha como tratar a possível duplicata.`);
  if (decision === "descartar") { candidate.reviewState = "Descartada"; return { id: candidate.id, state: "Descartada" }; }
  const disciplineId = Number(candidate.disciplineId || 0);
  if (!disciplineId) throw new ReviewError(`Questão ${label}: escolha uma disciplina.`);
  const topicId = Number(candidate.topicId || 0) || null;
  if (clean(candidate.topicName) && !topicId) throw new ReviewError("Vincule o assunto existente ou use Criar e vincular antes da finalização.");
  if (clean(candidate.subtopic) && !Number(candidate.subtopicId || 0)) throw new ReviewError("Vincule o subassunto existente ou use Criar e vincular antes da finalização.");
  const hierarchy = hierarchyError(state, disciplineId, topicId, Number(candidate.subtopicId || 0) || null);
  if (hierarchy) throw new ReviewError(hierarchy);
  let existing = null as (typeof state.questions)[number] | null;
  if (decision === "substituir") {
    if (duplicates.length !== 1) throw new ReviewError("Há mais de uma possível duplicata. Escolha Manter ambas, Descartar a nova ou edite a questão desejada pelo Banco.");
    existing = state.questions.find((row) => row.id === duplicates[0]) ?? null;
    if (!existing) throw new ReviewError("A questão indicada para substituição não existe mais.");
    const historical = state.attempts.some((attempt) => attempt.questionId === existing!.id) || state.simulations.some((simulation) => simulation.questions.some((item) => item.questionId === existing!.id));
    if (historical || existing.sourceType === "Oficial") throw new ReviewError("A questão existente é oficial ou possui histórico. Escolha Manter ambas ou edite-a pelo Banco de questões.");
  }
  const at = now(ctx);
  let baseTextId: number | null = null;
  if (candidate.baseTextCandidateId) {
    const base = state.importBaseTexts.find((entry) => entry.id === candidate.baseTextCandidateId);
    if (base && !base.confirmedBaseTextId) {
      base.confirmedBaseTextId = nextId(state, "baseText");
      state.baseTexts.push({ id: base.confirmedBaseTextId, title: base.title, content: base.content, createdAt: at });
      for (const image of state.media) if (image.owner === "importBaseText" && image.ownerId === base.id) Object.assign(image, { owner: "baseText", ownerId: base.confirmedBaseTextId });
    }
    baseTextId = base?.confirmedBaseTextId ?? null;
  }
  const answerKeyRaw = clean(candidate.answerKey)?.toUpperCase() ?? null;
  const status = answerKeyRaw === "ANULADA" ? "Anulada" : clean(candidate.status) || (answerKeyRaw ? "Ativa" : "Sem gabarito");
  const values = {
    statement, baseTextId, disciplineId, topicId, subtopicId: Number(candidate.subtopicId || 0) || null, subtopic: clean(candidate.subtopic),
    classificationMethod: clean(candidate.classificationMethod) || "Confirmada manualmente", classificationConfidence: clean(candidate.classificationConfidence) || "Baixa",
    classificationReviewRequired: candidate.classificationReviewRequired, answerKey: status === "Anulada" ? null : answerKeyRaw, comment: clean(candidate.comment),
    commentOrigin: clean(candidate.commentOrigin) || "Não informada", commentReviewStatus: clean(candidate.commentReviewStatus) || "Não revisado",
    difficulty: clean(candidate.difficulty) || "Média", difficultyId: Number(candidate.difficultyId || 0) || null, board: clean(candidate.board), boardId: Number(candidate.boardId || 0) || null,
    organization: clean(candidate.organization), organizationId: Number(candidate.organizationId || 0) || null, contest: clean(candidate.contest), contestId: Number(candidate.contestId || 0) || null,
    role: clean(candidate.role), roleId: Number(candidate.roleId || 0) || null, year: Number(candidate.year) || null, originalNumber: clean(candidate.detectedNumber),
    sourceType: clean(candidate.sourceType) || "Material externo", sourceName: clean(originalName), notes: candidate.transcriptionCorrected ? "Correção de transcrição realizada." : null,
    status, transcriptionCorrected: candidate.transcriptionCorrected, updatedAt: at,
    options: candidate.options.map((option) => ({ id: nextId(state, "option"), label: option.label, content: option.content, position: option.position })),
  };
  let questionId: number;
  if (existing) {
    Object.assign(existing, values);
    questionId = existing.id;
  } else {
    questionId = nextId(state, "question");
    state.questions.push({ id: questionId, ...values, createdAt: at, audits: [] });
  }
  for (const image of state.media) if (image.owner === "candidate" && image.ownerId === candidate.id) Object.assign(image, { owner: "question", ownerId: questionId });
  Object.assign(candidate, { confirmedQuestionId: questionId, reviewState: "Importada" });
  return { id: candidate.id, state: "Importada", questionId };
}

const importUpdate: Route = async (ctx, { body, id }) => {
  const { state } = ctx;
  const current = state.imports.find((entry) => entry.id === id);
  if (!current) return fail("Importação não encontrada.", 404);
  const action = String(body?.action || "");
  const own = () => state.candidates.filter((candidate) => candidate.importId === current.id);
  if (action === "cancel") {
    const confirmed = own().some((candidate) => candidate.reviewState === "Importada");
    if (!confirmed) {
      await removeImportStaging(ctx, current.id);
      state.imports = state.imports.filter((entry) => entry.id !== current.id && entry.parentImportId !== current.id);
      return done({ import: null, removed: true });
    }
    await removeImportStaging(ctx, current.id, true);
    const at = now(ctx);
    Object.assign(current, { status: "Efetivada", isFinalized: true, finalizedAt: at, updatedAt: at, lastActivityAt: at });
    return done({ import: importDetail(state, current.id), removed: false });
  }
  if (action === "apply-answer-key") {
    const text = clean(body?.text);
    if (!text) return fail("Cole o gabarito antes de relacionar.");
    const answers = parseStandaloneAnswerKey(text);
    if (!answers.size) return fail("Nenhuma resposta reconhecida no gabarito.");
    const at = now(ctx);
    state.imports.push({
      id: nextId(state, "import"), parentImportId: current.id, originalName: `Gabarito — ${current.originalName}`, fileType: "text/plain", sourceKind: "Gabarito",
      size: new TextEncoder().encode(text).length, contentHash: await contentHash(text), status: "Importado", detectedQuestionCount: answers.size, notes: null,
      errorMessage: null, extractedText: text, normalizedText: text, importedAt: at, updatedAt: at, progressProcessed: 0, progressTotal: 0, isFinalized: false,
      visualReviewRequired: false, lastActivityAt: at, finalizedAt: null,
    });
    let matched = 0;
    for (const [number, answer] of answers) {
      const candidate = own().find((entry) => Number(entry.detectedNumber) === number && entry.reviewState !== "Importada");
      if (!candidate || !["Pendente", "Revisada"].includes(candidate.reviewState)) continue;
      if (answer !== "ANULADA" && !candidate.options.some((option) => option.label === answer)) continue;
      matched += 1;
      Object.assign(candidate, {
        answerKey: answer, warnings: candidate.warnings.filter((warning) => !warning.includes("Gabarito não identificado")),
        status: answer === "ANULADA" ? "Anulada" : candidate.status, reviewState: "Pendente",
      });
    }
    refreshImportStatus(state, current.id, at);
    return done({ import: importDetail(state, current.id), matched });
  }
  if (action === "confirm") {
    if (current.status === "Cancelada") return fail("Esta importação foi cancelada.", 409);
    const ids = [...new Set((Array.isArray(body?.candidateIds) ? body!.candidateIds : []).map(Number).filter(Boolean))];
    if (ids.length > IMPORT_BATCH_SIZE) return fail(`Confirme no máximo ${IMPORT_BATCH_SIZE} candidatas por requisição.`);
    if (!ids.length || ids.some((candidateId) => !own().some((candidate) => candidate.id === candidateId))) return fail("Selecione questões desta importação para confirmar. Nenhuma foi alterada.");
    const results: Array<{ id: number; state?: string; questionId?: number; reason?: string }> = [];
    for (const candidateId of ids) {
      const candidate = own().find((row) => row.id === candidateId)!;
      if (candidate.reviewState === "Importada" || candidate.reviewState === "Descartada") { results.push({ id: candidateId, state: candidate.reviewState, questionId: candidate.confirmedQuestionId ?? undefined }); continue; }
      if (candidate.reviewState !== "Revisada") { results.push({ id: candidateId, reason: "Salve a revisão e resolva as pendências antes de confirmar." }); continue; }
      try { results.push(confirmCandidate(ctx, candidate, current.originalName)); }
      catch (error) { results.push({ id: candidateId, reason: error instanceof ReviewError ? error.message : "Falha ao gravar a próxima questão." }); }
    }
    refreshImportStatus(state, current.id, now(ctx));
    const imported = results.filter((item) => item.state === "Importada" || item.state === "Descartada").length;
    const failed = results.filter((item) => item.reason);
    return {
      status: failed.length && !imported ? 409 : 200,
      body: { import: importDetail(state, current.id), results, ...(failed.length && !imported ? { error: `${imported} de ${ids.length} selecionadas processadas. ${failed[0].reason}` } : {}) },
      changed: true,
    };
  }
  return fail("Ação de importação inválida.");
};

export const IMPORT_ROUTES: Array<{ method: string; pattern: RegExp; run: Route }> = [
  { method: "POST", pattern: /^\/api\/imports$/, run: importCreate },
  { method: "PATCH", pattern: /^\/api\/imports\/(\d+)\/reviews$/, run: candidatesReview },
  { method: "PATCH", pattern: /^\/api\/imports\/(\d+)$/, run: importUpdate },
  { method: "PATCH", pattern: /^\/api\/import-candidates\/(\d+)$/, run: candidateUpdate },
  { method: "POST", pattern: /^\/api\/import-candidates\/(\d+)\/entities$/, run: candidateEntities },
];
