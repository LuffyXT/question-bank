import { getD1 } from "@/db";
import { attachQuestionImages } from "@/lib/server/media";
import type {
  QuestionOption,
  SimulationDetail,
  SimulationQuestion,
  SimulationSummary,
} from "@/lib/types";

type SimulationRow = Record<string, unknown>;

function number(value: unknown) {
  return Number(value ?? 0);
}

function nullableNumber(value: unknown) {
  return value === null || value === undefined ? null : Number(value);
}

export function mapSimulationSummary(row: SimulationRow): SimulationSummary {
  return {
    id: number(row.id),
    title: row.title ? String(row.title) : null,
    status: String(row.status),
    timerMode: String(row.timer_mode),
    timeLimitSeconds: nullableNumber(row.time_limit_seconds),
    startedAt: String(row.started_at),
    finishedAt: row.finished_at ? String(row.finished_at) : null,
    elapsedSeconds: number(row.elapsed_seconds),
    currentPosition: number(row.current_position),
    totalQuestions: number(row.total_questions),
    correctCount: number(row.correct_count),
    errorCount: number(row.error_count),
    blankCount: number(row.blank_count),
    safeCorrectCount: number(row.safe_correct_count),
    doubtCorrectCount: number(row.doubt_correct_count),
    guessCorrectCount: number(row.guess_correct_count),
    grossPercent: number(row.gross_percent),
    masteryPercent: number(row.mastery_percent),
    answeredCount: number(row.answered_count),
  };
}

export async function listSimulations(limit = 50, offset = 0) {
  const response = await getD1()
    .prepare(`
      SELECT s.*,
        (SELECT COUNT(*) FROM simulation_questions sq
          WHERE sq.simulation_id = s.id AND sq.answered_at IS NOT NULL) AS answered_count
      FROM simulations s
      ORDER BY s.created_at DESC, s.id DESC
      LIMIT ? OFFSET ?
    `)
    .bind(Math.min(Math.max(limit, 1), 100), Math.max(0, offset))
    .all<SimulationRow>();
  return (response.results ?? []).map(mapSimulationSummary);
}

export async function getSimulationDetail(id: number, forceReveal = false) {
  const db = getD1();
  const simulation = await db
    .prepare(`
      SELECT s.*,
        (SELECT COUNT(*) FROM simulation_questions sq
          WHERE sq.simulation_id = s.id AND sq.answered_at IS NOT NULL) AS answered_count
      FROM simulations s WHERE s.id = ? LIMIT 1
    `)
    .bind(id)
    .first<SimulationRow>();
  if (!simulation) return null;

  const [questionResult, optionResult] = await db.batch([
    db.prepare(`
      SELECT
        sq.id AS simulation_question_id, sq.position, sq.selected_option,
        sq.confidence, sq.result, sq.is_correct, sq.answered_at,
        q.id, q.statement, q.base_text_id, bt.title AS base_text_title,
        bt.content AS base_text_content, q.discipline_id,
        d.name AS discipline_name, q.topic_id, t.name AS topic_name,
        q.subtopic, q.classification_method, q.classification_confidence,
        q.classification_review_required, q.answer_key,
        COALESCE(q.comment, q.explanation) AS comment,
        q.comment_origin, q.comment_review_status, q.difficulty,
        q.board, q.organization, q.contest, q.role, q.year,
        q.original_number, q.source_type, q.source_name, q.notes,
        q.status, q.transcription_corrected, q.created_at
      FROM simulation_questions sq
      JOIN questions q ON q.id = sq.question_id
      JOIN disciplines d ON d.id = q.discipline_id
      LEFT JOIN topics t ON t.id = q.topic_id
      LEFT JOIN base_texts bt ON bt.id = q.base_text_id
      WHERE sq.simulation_id = ?
      ORDER BY sq.position
    `).bind(id),
    db.prepare(`
      SELECT sq.question_id, qo.id, qo.label, qo.content, qo.position
      FROM simulation_questions sq
      JOIN question_options qo ON qo.question_id = sq.question_id
      WHERE sq.simulation_id = ?
      ORDER BY sq.position, qo.position
    `).bind(id),
  ]);

  const options = new Map<number, QuestionOption[]>();
  for (const option of optionResult.results ?? []) {
    const row = option as Record<string, unknown>;
    const questionId = number(row.question_id);
    const current = options.get(questionId) ?? [];
    current.push({
      id: number(row.id),
      label: String(row.label),
      content: String(row.content),
      position: number(row.position),
    });
    options.set(questionId, current);
  }

  const reveal = forceReveal || String(simulation.status) === "Finalizado";
  const questions = (questionResult.results ?? []).map((value) => {
    const row = value as Record<string, unknown>;
    const question: SimulationQuestion = {
      simulationQuestionId: number(row.simulation_question_id),
      position: number(row.position),
      selectedOption: row.selected_option ? String(row.selected_option) : null,
      confidence: String(row.confidence || "Branco"),
      answeredAt: row.answered_at ? String(row.answered_at) : null,
      id: number(row.id),
      statement: String(row.statement),
      baseTextId: nullableNumber(row.base_text_id),
      baseTextTitle: row.base_text_title ? String(row.base_text_title) : null,
      baseTextContent: row.base_text_content ? String(row.base_text_content) : null,
      disciplineId: number(row.discipline_id),
      disciplineName: String(row.discipline_name),
      topicId: nullableNumber(row.topic_id),
      topicName: row.topic_name ? String(row.topic_name) : null,
      subtopic: row.subtopic ? String(row.subtopic) : null,
      classificationMethod: String(row.classification_method),
      classificationConfidence: String(row.classification_confidence),
      classificationReviewRequired: Boolean(row.classification_review_required),
      commentOrigin: "Não informada",
      commentReviewStatus: "Não revisado",
      difficulty: String(row.difficulty),
      board: row.board ? String(row.board) : null,
      organization: row.organization ? String(row.organization) : null,
      contest: row.contest ? String(row.contest) : null,
      role: row.role ? String(row.role) : null,
      year: nullableNumber(row.year),
      originalNumber: row.original_number ? String(row.original_number) : null,
      sourceType: String(row.source_type),
      sourceName: row.source_name ? String(row.source_name) : null,
      notes: row.notes ? String(row.notes) : null,
      status: String(row.status),
      transcriptionCorrected: Boolean(row.transcription_corrected),
      createdAt: String(row.created_at),
      options: options.get(number(row.id)) ?? [],
    };
    if (reveal) {
      question.answerKey = row.answer_key ? String(row.answer_key) : null;
      question.comment = row.comment ? String(row.comment) : null;
      question.commentOrigin = String(row.comment_origin || "Não informada");
      question.commentReviewStatus = String(row.comment_review_status || "Não revisado");
      question.result = row.result ? String(row.result) : null;
      question.isCorrect = row.is_correct === null ? null : Boolean(row.is_correct);
    }
    return question;
  });

  let config: Record<string, unknown> = {};
  try {
    config = JSON.parse(String(simulation.config_json || "{}"));
  } catch {
    config = {};
  }

  const detail: SimulationDetail = {
    ...mapSimulationSummary(simulation),
    config,
    questions:await attachQuestionImages(questions),
  };
  return detail;
}
