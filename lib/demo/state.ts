// Estado do workspace do Modo Demo: um objeto serializável (structured clone /
// JSON) com as mesmas tabelas lógicas do D1. O navegador guarda uma cópia por
// perfil em IndexedDB (lib/demo/storage.ts); o servidor cria uma cópia nova e
// descartável a cada pedido. Nada aqui toca rede, D1 ou R2.
// Sem alias "@/": o módulo é carregado direto pelo Node nos testes.

import type { EntityKind } from "../entities.ts";
import type { MediaAsset, Question, QuestionOption } from "../types.ts";
import {
  buildDemoDataset, DEMO_BASE_TEXTS, DEMO_CATALOG, DEMO_DISCIPLINES, DEMO_SUBTOPICS, DEMO_TOPICS,
  sqlTimestamp, type DemoAttempt, type DemoSimulationQuestion,
} from "./dataset.ts";
import { DEMO_MEDIA, demoMediaAsset } from "./media.ts";

/** Bump when the shape changes: an older saved workspace is then reseeded. */
export const DEMO_STATE_VERSION = 1;

export type DemoEntity = {
  id: number;
  kind: EntityKind;
  name: string;
  active: number;
  sortOrder: number;
  /** Discipline of a topic, topic of a subtopic; null otherwise. */
  parentId: number | null;
  slug: string | null;
};

export type DemoBaseText = { id: number; title: string | null; content: string; createdAt: string };

export type DemoAudit = { id: number; field: string; oldValue: string | null; newValue: string | null; createdAt: string };

/** One row of `questions` plus its options and audits. Names are derived from the ids on read. */
export type DemoQuestionRow = {
  id: number;
  statement: string;
  baseTextId: number | null;
  disciplineId: number;
  topicId: number | null;
  subtopicId: number | null;
  /** Legacy free-text subtopic, kept only when no subtopic id is linked. */
  subtopic: string | null;
  classificationMethod: string;
  classificationConfidence: string;
  classificationReviewRequired: boolean;
  answerKey: string | null;
  comment: string | null;
  commentOrigin: string;
  commentReviewStatus: string;
  difficulty: string;
  difficultyId: number | null;
  board: string | null;
  boardId: number | null;
  organization: string | null;
  organizationId: number | null;
  contest: string | null;
  contestId: number | null;
  role: string | null;
  roleId: number | null;
  year: number | null;
  originalNumber: string | null;
  sourceType: string;
  sourceName: string | null;
  notes: string | null;
  status: string;
  transcriptionCorrected: boolean;
  createdAt: string;
  updatedAt: string;
  options: QuestionOption[];
  audits: DemoAudit[];
};

export type DemoMediaOwner = "question" | "baseText" | "candidate" | "importBaseText";

export type DemoMediaRow = {
  id: number;
  owner: DemoMediaOwner;
  ownerId: number;
  originalName: string;
  mimeType: string;
  sizeBytes: number;
  sortOrder: number;
  altText: string;
  /** Built-in SVG from lib/demo/media.ts; otherwise the bytes are a Blob in the browser store. */
  builtIn: boolean;
  /** For a copied built-in figure: the id of the original SVG in lib/demo/media.ts. */
  sourceId?: number;
};

export type DemoSimulationRow = {
  id: number;
  title: string | null;
  status: string;
  timerMode: string;
  timeLimitSeconds: number | null;
  startedAt: string;
  startedAtMs: number;
  finishedAt: string | null;
  elapsedSeconds: number;
  currentPosition: number;
  totalQuestions: number;
  config: Record<string, unknown>;
  correctCount: number;
  errorCount: number;
  blankCount: number;
  safeCorrectCount: number;
  doubtCorrectCount: number;
  guessCorrectCount: number;
  grossPercent: number;
  masteryPercent: number;
  createdAtMs: number;
  questions: DemoSimulationQuestion[];
};

export type DemoImportRow = {
  id: number;
  parentImportId: number | null;
  originalName: string;
  fileType: string;
  sourceKind: string;
  size: number;
  contentHash: string | null;
  status: string;
  detectedQuestionCount: number;
  notes: string | null;
  errorMessage: string | null;
  extractedText: string | null;
  normalizedText: string | null;
  importedAt: string;
  updatedAt: string;
  progressProcessed: number;
  progressTotal: number;
  isFinalized: boolean;
  visualReviewRequired: boolean;
  lastActivityAt: string;
  finalizedAt: string | null;
};

export type DemoImportBaseText = { id: number; importId: number; title: string | null; content: string; questionRange: string | null; confirmedBaseTextId: number | null };

export type DemoMissingEntity = { kind: string; value: string; normalized: string };

export type DemoCandidateRow = {
  id: number;
  importId: number;
  baseTextCandidateId: number | null;
  detectedNumber: string | null;
  rawText: string | null;
  statement: string;
  answerKey: string | null;
  comment: string | null;
  commentOrigin: string;
  commentReviewStatus: string;
  disciplineId: number | null;
  topicName: string | null;
  topicId: number | null;
  subtopic: string | null;
  subtopicId: number | null;
  classificationMethod: string;
  classificationConfidence: string;
  classificationReviewRequired: boolean;
  board: string | null;
  boardId: number | null;
  organization: string | null;
  organizationId: number | null;
  contest: string | null;
  contestId: number | null;
  role: string | null;
  roleId: number | null;
  difficulty: string | null;
  difficultyId: number | null;
  status: string;
  year: number | null;
  confidence: number;
  warnings: string[];
  metadata: Record<string, string | null>;
  conflicts: Array<{ field: string; values: string[] }>;
  missingEntities: DemoMissingEntity[];
  visualReviewRequired: boolean;
  duplicateQuestionIds: number[];
  duplicateDecision: string | null;
  sourceType: string;
  reviewState: string;
  transcriptionCorrected: boolean;
  confirmedQuestionId: number | null;
  options: QuestionOption[];
};

export type DemoSequences = {
  entity: number; baseText: number; question: number; option: number; audit: number; attempt: number;
  simulation: number; simulationQuestion: number; media: number; import: number; importBaseText: number; candidate: number;
};

export type DemoState = {
  version: number;
  seededAtMs: number;
  seq: DemoSequences;
  entities: DemoEntity[];
  baseTexts: DemoBaseText[];
  questions: DemoQuestionRow[];
  attempts: DemoAttempt[];
  simulations: DemoSimulationRow[];
  reviewMarks: number[];
  media: DemoMediaRow[];
  imports: DemoImportRow[];
  importBaseTexts: DemoImportBaseText[];
  candidates: DemoCandidateRow[];
};

const nextAfter = (values: number[], floor: number) => Math.max(floor, ...values) + 1;

/** Milliseconds of a SQLite CURRENT_TIMESTAMP (UTC) value. */
export function sqlToMs(value: string): number {
  return Date.parse(`${value.replace(" ", "T")}Z`);
}

/** Fresh workspace seeded from lib/demo/dataset.ts, with timestamps fixed at `nowMs`. */
export function createDemoState(nowMs: number = Date.now()): DemoState {
  const data = buildDemoDataset(nowMs);
  const entities: DemoEntity[] = [
    ...DEMO_DISCIPLINES.map((entry, index) => ({ id: entry.id, kind: "discipline" as const, name: entry.name, active: 1, sortOrder: index, parentId: null, slug: entry.slug })),
    ...DEMO_TOPICS.map((entry) => ({ id: entry.id, kind: "topic" as const, name: entry.name, active: 1, sortOrder: 0, parentId: entry.disciplineId, slug: null })),
    ...DEMO_SUBTOPICS.map((entry) => ({ id: entry.id, kind: "subtopic" as const, name: entry.name, active: 1, sortOrder: 0, parentId: entry.topicId, slug: null })),
    ...DEMO_CATALOG.map((entry) => ({ id: entry.id, kind: entry.kind, name: entry.name, active: 1, sortOrder: entry.sortOrder, parentId: null, slug: null })),
  ];
  const questions: DemoQuestionRow[] = data.questions.map((question) => ({
    id: question.id,
    statement: question.statement,
    baseTextId: question.baseTextId ?? null,
    disciplineId: question.disciplineId,
    topicId: question.topicId ?? null,
    subtopicId: question.subtopicId ?? null,
    subtopic: question.subtopic ?? null,
    classificationMethod: question.classificationMethod,
    classificationConfidence: question.classificationConfidence,
    classificationReviewRequired: question.classificationReviewRequired,
    answerKey: question.answerKey ?? null,
    comment: question.comment ?? null,
    commentOrigin: question.commentOrigin,
    commentReviewStatus: question.commentReviewStatus,
    difficulty: question.difficulty,
    difficultyId: question.difficultyId ?? null,
    board: question.board ?? null,
    boardId: question.boardId ?? null,
    organization: question.organization ?? null,
    organizationId: question.organizationId ?? null,
    contest: question.contest ?? null,
    contestId: question.contestId ?? null,
    role: question.role ?? null,
    roleId: question.roleId ?? null,
    year: question.year ?? null,
    originalNumber: question.originalNumber ?? null,
    sourceType: question.sourceType,
    sourceName: question.sourceName ?? null,
    notes: question.notes ?? null,
    status: question.status,
    transcriptionCorrected: Boolean(question.transcriptionCorrected),
    createdAt: question.createdAt,
    updatedAt: question.createdAt,
    options: (question.options ?? []).map((option) => ({ ...option })),
    audits: [],
  }));
  const baseTexts: DemoBaseText[] = DEMO_BASE_TEXTS.map((entry) => ({ id: entry.id, title: entry.title, content: entry.content, createdAt: sqlTimestamp(nowMs - entry.createdDaysAgo * 86_400_000) }));
  const simulation = data.simulation;
  const startedAtMs = sqlToMs(simulation.startedAt);
  const simulations: DemoSimulationRow[] = [{
    id: simulation.id, title: simulation.title, status: simulation.status, timerMode: simulation.timerMode, timeLimitSeconds: simulation.timeLimitSeconds,
    startedAt: simulation.startedAt, startedAtMs, finishedAt: simulation.finishedAt, elapsedSeconds: simulation.elapsedSeconds,
    currentPosition: simulation.currentPosition, totalQuestions: simulation.totalQuestions, config: simulation.config,
    correctCount: simulation.metrics.correct, errorCount: simulation.metrics.errors, blankCount: simulation.metrics.blanks,
    safeCorrectCount: simulation.metrics.safeCorrect, doubtCorrectCount: simulation.metrics.doubtCorrect, guessCorrectCount: simulation.metrics.guessCorrect,
    grossPercent: simulation.metrics.grossPercent, masteryPercent: simulation.metrics.masteryPercent, createdAtMs: startedAtMs,
    questions: simulation.questions.map((item) => ({ ...item })),
  }];
  const media: DemoMediaRow[] = DEMO_MEDIA.map((item) => {
    const asset = demoMediaAsset(item);
    return { id: item.id, owner: item.owner, ownerId: item.ownerId, originalName: asset.originalName, mimeType: asset.mimeType, sizeBytes: asset.sizeBytes, sortOrder: item.sortOrder, altText: item.altText, builtIn: true };
  });
  const options = questions.flatMap((question) => question.options.map((option) => option.id ?? 0));
  return {
    version: DEMO_STATE_VERSION,
    seededAtMs: nowMs,
    seq: {
      entity: nextAfter(entities.map((entry) => entry.id), 10_000),
      baseText: nextAfter(baseTexts.map((entry) => entry.id), 100),
      question: nextAfter(questions.map((entry) => entry.id), 1_000),
      option: nextAfter(options, 100_000),
      audit: 1,
      attempt: nextAfter(data.attempts.map((entry) => entry.id), 1_000),
      simulation: nextAfter(simulations.map((entry) => entry.id), 100),
      simulationQuestion: nextAfter(simulations.flatMap((entry) => entry.questions.map((item) => item.simulationQuestionId)), 10_000),
      // Above the built-in figures (9001–9004), so a visitor upload never shadows one.
      media: nextAfter(media.map((entry) => entry.id), 20_000),
      import: 1,
      importBaseText: 1,
      candidate: 1,
    },
    entities,
    baseTexts,
    questions,
    attempts: data.attempts.map((attempt) => ({ ...attempt })),
    simulations,
    reviewMarks: [...data.manualReviewIds],
    media,
    imports: [],
    importBaseTexts: [],
    candidates: [],
  };
}

/** Takes the next id of one table and advances its sequence. */
export function nextId(state: DemoState, table: keyof DemoSequences): number {
  const id = state.seq[table];
  state.seq[table] = id + 1;
  return id;
}

/** A saved workspace is usable only when it has the current shape. */
export function isDemoState(value: unknown): value is DemoState {
  if (!value || typeof value !== "object") return false;
  const state = value as Partial<DemoState>;
  return state.version === DEMO_STATE_VERSION && Array.isArray(state.questions) && Array.isArray(state.entities)
    && Array.isArray(state.attempts) && Array.isArray(state.simulations) && Array.isArray(state.media) && !!state.seq;
}

// ------------------------------------------------------------------ reads

export function entity(state: DemoState, kind: EntityKind, id: number | null | undefined): DemoEntity | undefined {
  if (!id) return undefined;
  return state.entities.find((entry) => entry.kind === kind && entry.id === id);
}

export function mediaAssetOf(row: DemoMediaRow): MediaAsset {
  return { id: row.id, originalName: row.originalName, mimeType: row.mimeType, sizeBytes: row.sizeBytes, sortOrder: row.sortOrder, altText: row.altText };
}

/** Same contract as listOwnerMedia: images of one owner, by sort order. */
export function ownerMedia(state: DemoState, owner: DemoMediaOwner, ownerId: number | null | undefined): MediaAsset[] {
  if (!ownerId) return [];
  return state.media.filter((row) => row.owner === owner && row.ownerId === ownerId)
    .sort((a, b) => a.sortOrder - b.sortOrder || a.id - b.id).map(mediaAssetOf);
}

/** The Question DTO of getQuestionById, with names resolved from the current catalog. */
export function toQuestion(state: DemoState, row: DemoQuestionRow): Question {
  const discipline = entity(state, "discipline", row.disciplineId);
  const topic = entity(state, "topic", row.topicId);
  const subtopic = entity(state, "subtopic", row.subtopicId);
  const baseText = row.baseTextId ? state.baseTexts.find((entry) => entry.id === row.baseTextId) : undefined;
  const catalog = (kind: EntityKind, id: number | null, legacy: string | null) => entity(state, kind, id)?.name ?? legacy;
  const own = state.attempts.filter((attempt) => attempt.questionId === row.id);
  return {
    id: row.id,
    statement: row.statement,
    baseTextId: baseText?.id ?? null,
    baseTextTitle: baseText?.title ?? null,
    baseTextContent: baseText?.content ?? null,
    disciplineId: row.disciplineId,
    disciplineName: discipline?.name ?? "",
    topicId: row.topicId,
    topicName: topic?.name ?? null,
    subtopicId: row.subtopicId,
    subtopic: subtopic?.name ?? row.subtopic,
    classificationMethod: row.classificationMethod,
    classificationConfidence: row.classificationConfidence,
    classificationReviewRequired: row.classificationReviewRequired,
    answerKey: row.answerKey,
    comment: row.comment,
    commentOrigin: row.commentOrigin,
    commentReviewStatus: row.commentReviewStatus,
    difficulty: catalog("difficulty", row.difficultyId, row.difficulty) ?? "Média",
    difficultyId: row.difficultyId,
    board: catalog("board", row.boardId, row.board),
    boardId: row.boardId,
    organization: catalog("organization", row.organizationId, row.organization),
    organizationId: row.organizationId,
    contest: catalog("contest", row.contestId, row.contest),
    contestId: row.contestId,
    role: catalog("role", row.roleId, row.role),
    roleId: row.roleId,
    year: row.year,
    originalNumber: row.originalNumber,
    sourceType: row.sourceType,
    sourceName: row.sourceName,
    notes: row.notes,
    status: row.status,
    transcriptionCorrected: row.transcriptionCorrected,
    createdAt: row.createdAt,
    attemptCount: own.length,
    correctCount: own.filter((attempt) => attempt.isCorrect === 1).length,
    manualReview: state.reviewMarks.includes(row.id),
    options: row.options.map((option) => ({ ...option })),
    images: ownerMedia(state, "question", row.id),
    baseTextImages: ownerMedia(state, "baseText", baseText?.id),
    transcriptionAudits: [...row.audits].sort((a, b) => b.createdAt.localeCompare(a.createdAt) || b.id - a.id).slice(0, 50),
  };
}
