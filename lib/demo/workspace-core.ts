// Tipos e helpers compartilhados pelo roteador do workspace demo
// (lib/demo/workspace.ts) e pelos módulos de escrita e importação.
// Sem alias "@/": o módulo é carregado direto pelo Node nos testes.

import { sqlTimestamp } from "./dataset.ts";
import { entity, nextId, toQuestion, type DemoMediaOwner, type DemoSimulationRow, type DemoState } from "./state.ts";

/** Blob store for images a visitor uploads; only the browser has one. */
export interface DemoBlobStore {
  get(id: number): Promise<Blob | null>;
  put(id: number, blob: Blob): Promise<void>;
  delete(id: number): Promise<void>;
}

export type WorkspaceContext = {
  state: DemoState;
  nowMs: number;
  blobs?: DemoBlobStore;
};

export type WorkspaceResult = {
  status: number;
  body?: unknown;
  /** Binary answer of GET /api/media/:id. */
  binary?: { data: Uint8Array | Blob; mimeType: string };
  /** True when the state was modified and must be saved. */
  changed: boolean;
};

export const ok = (body: unknown, status = 200): WorkspaceResult => ({ status, body, changed: false });
export const done = (body: unknown, status = 200): WorkspaceResult => ({ status, body, changed: true });
export const fail = (error: string, status = 400, extra: Record<string, unknown> = {}): WorkspaceResult => ({ status, body: { error, ...extra }, changed: false });


export function shuffled<T>(items: T[]): T[] {
  const copy = [...items];
  for (let index = copy.length - 1; index > 0; index--) {
    const other = Math.floor(Math.random() * (index + 1));
    [copy[index], copy[other]] = [copy[other], copy[index]];
  }
  return copy;
}


export function simulationSummary(simulation: DemoSimulationRow) {
  return {
    id: simulation.id, title: simulation.title, status: simulation.status, timerMode: simulation.timerMode, timeLimitSeconds: simulation.timeLimitSeconds,
    startedAt: simulation.startedAt, finishedAt: simulation.finishedAt, elapsedSeconds: simulation.elapsedSeconds, currentPosition: simulation.currentPosition,
    totalQuestions: simulation.totalQuestions, correctCount: simulation.correctCount, errorCount: simulation.errorCount, blankCount: simulation.blankCount,
    safeCorrectCount: simulation.safeCorrectCount, doubtCorrectCount: simulation.doubtCorrectCount, guessCorrectCount: simulation.guessCorrectCount,
    grossPercent: simulation.grossPercent, masteryPercent: simulation.masteryPercent,
    answeredCount: simulation.questions.filter((item) => item.answeredAt).length,
  };
}

/** Same as getSimulationDetail: the key, resolution and grading are revealed only when finished (or forced). */
export function simulationDetail(state: DemoState, simulation: DemoSimulationRow, forceReveal = false) {
  const reveal = forceReveal || simulation.status === "Finalizado";
  const questions = [...simulation.questions].sort((a, b) => a.position - b.position).flatMap((item) => {
    const row = state.questions.find((entry) => entry.id === item.questionId);
    if (!row) return [];
    const full = toQuestion(state, row);
    const base = {
      simulationQuestionId: item.simulationQuestionId, position: item.position, selectedOption: item.selectedOption, confidence: item.confidence || "Branco", answeredAt: item.answeredAt,
      id: full.id, statement: full.statement, baseTextId: full.baseTextId, baseTextTitle: full.baseTextTitle, baseTextContent: full.baseTextContent,
      disciplineId: full.disciplineId, disciplineName: full.disciplineName, topicId: full.topicId, topicName: full.topicName, subtopic: full.subtopic,
      classificationMethod: full.classificationMethod, classificationConfidence: full.classificationConfidence, classificationReviewRequired: full.classificationReviewRequired,
      commentOrigin: "Não informada", commentReviewStatus: "Não revisado", difficulty: full.difficulty, board: full.board, organization: full.organization,
      contest: full.contest, role: full.role, year: full.year, originalNumber: full.originalNumber, sourceType: full.sourceType, sourceName: full.sourceName,
      notes: full.notes, status: full.status, transcriptionCorrected: Boolean(full.transcriptionCorrected), createdAt: full.createdAt, options: full.options ?? [],
      images: full.images ?? [], baseTextImages: full.baseTextImages ?? [],
    };
    if (!reveal) return [base];
    return [{ ...base, answerKey: full.answerKey ?? null, comment: full.comment ?? null, commentOrigin: full.commentOrigin || "Não informada",
      commentReviewStatus: full.commentReviewStatus || "Não revisado", result: item.result || null, isCorrect: item.isCorrect === null ? null : Boolean(item.isCorrect) }];
  });
  return { ...simulationSummary(simulation), config: simulation.config, questions };
}


export function pendingClassifications(state: DemoState) {
  return state.questions.filter((question) => question.classificationReviewRequired)
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt) || b.id - a.id).slice(0, 500)
    .map((row) => {
      const question = toQuestion(state, row);
      return {
        id: question.id, statement: question.statement, disciplineId: question.disciplineId, disciplineName: question.disciplineName, topicName: question.topicName ?? null,
        subtopic: question.subtopic ?? null, classificationMethod: question.classificationMethod, classificationConfidence: question.classificationConfidence,
        classificationReviewRequired: true, commentReviewStatus: question.commentReviewStatus, sourceType: question.sourceType,
      };
    });
}

export function mediaOwnerExists(state: DemoState, owner: DemoMediaOwner, id: number): boolean {
  if (!Number.isSafeInteger(id) || id < 1) return false;
  if (owner === "question") return state.questions.some((entry) => entry.id === id);
  if (owner === "baseText") return state.baseTexts.some((entry) => entry.id === id);
  if (owner === "candidate") return state.candidates.some((entry) => entry.id === id);
  return state.importBaseTexts.some((entry) => entry.id === id);
}

export function parseMediaOwner(value: unknown): DemoMediaOwner | null {
  return value === "question" || value === "baseText" || value === "candidate" || value === "importBaseText" ? value : null;
}


/** Input of one write route. */
export type RouteInput = { request: Request; body: Record<string, unknown> | null; params: URLSearchParams; id?: number };

/** Trimmed non-empty string, or null (same helper as the Worker routes). */
export function clean(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

export { entity };

export const now = (ctx: WorkspaceContext) => sqlTimestamp(ctx.nowMs);

export function hierarchyError(state: DemoState, disciplineId: number, topicId: number | null, subtopicId: number | null, previous?: { disciplineId: number; topicId?: number | null; subtopicId?: number | null }) {
  const discipline = entity(state, "discipline", disciplineId);
  if (!discipline || (!discipline.active && previous?.disciplineId !== disciplineId)) return "Selecione uma disciplina ativa.";
  if (subtopicId && !topicId) return "Selecione primeiro um assunto para o subassunto.";
  if (topicId) {
    const topic = entity(state, "topic", topicId);
    if (!topic || topic.parentId !== disciplineId || (!topic.active && previous?.topicId !== topicId)) return "O assunto não pertence à disciplina selecionada ou está inativo.";
  }
  if (subtopicId) {
    const subtopic = entity(state, "subtopic", subtopicId);
    if (!subtopic || subtopic.parentId !== topicId || (!subtopic.active && previous?.subtopicId !== subtopicId)) return "O subassunto não pertence ao assunto selecionado ou está inativo.";
  }
  return null;
}

/** Copies one image to a new owner: built-in figures keep pointing at their SVG, uploads copy the Blob. */
export async function copyMedia(ctx: WorkspaceContext, sourceId: number, owner: DemoState["media"][number]["owner"], ownerId: number) {
  const source = ctx.state.media.find((row) => row.id === sourceId);
  if (!source) return;
  const id = nextId(ctx.state, "media");
  if (!source.builtIn) {
    const blob = await ctx.blobs?.get(source.id);
    if (!blob) throw new Error("media_copy_failed");
    await ctx.blobs!.put(id, blob);
  }
  ctx.state.media.push({ ...source, id, owner, ownerId, sourceId: source.builtIn ? source.sourceId ?? source.id : undefined });
}

export async function removeMedia(ctx: WorkspaceContext, ids: number[]) {
  const set = new Set(ids);
  for (const row of ctx.state.media.filter((entry) => set.has(entry.id))) if (!row.builtIn) await ctx.blobs?.delete(row.id);
  ctx.state.media = ctx.state.media.filter((entry) => !set.has(entry.id));
}
