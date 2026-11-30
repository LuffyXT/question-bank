import { getD1 } from "@/db";
import {
  calculateReviewPriority,
  daysSince,
  MASTERY_SQL,
  reviewStatus,
} from "@/lib/study-metrics";
import type { ReviewItem } from "@/lib/types";

type ReviewFilters = {
  disciplineId?: number;
  topicId?: number;
  subtopic?: string | null;
  board?: string | null;
  contest?: string | null;
  sourceType?: string | null;
  from?: string | null;
  to?: string | null;
  reason?: string | null;
  status?: string | null;
  limit?: number;
  offset?: number;
};

type ReviewRow = {
  id: number;
  discipline_id: number;
  discipline_name: string;
  topic_id: number | null;
  topic_name: string | null;
  subtopic: string | null;
  board: string | null;
  year: number | null;
  contest: string | null;
  source_type: string;
  question_status: string;
  last_attempt_at: string | null;
  last_result: string | null;
  attempt_count: number;
  error_count: number;
  doubt_count: number;
  guess_count: number;
  last_reviewed_at: string | null;
  last_safe_correct_at: string | null;
  manual_marked: number;
  secure_streak: number;
  topic_mastery_percent: number | null;
};

function clean(value: string | null | undefined) {
  return value?.trim() || null;
}

export async function getReviewItems(filters: ReviewFilters = {}) {
  const conditions = [
    "(s.error_count > 0 OR s.doubt_count > 0 OR s.guess_count > 0 OR s.manual_marked = 1)",
  ];
  const bindings: Array<string | number> = [];
  if (filters.disciplineId) {
    conditions.push("s.discipline_id = ?");
    bindings.push(filters.disciplineId);
  }
  if (filters.topicId) {
    conditions.push("s.topic_id = ?");
    bindings.push(filters.topicId);
  }
  const subtopic = clean(filters.subtopic);
  if (subtopic) {
    conditions.push("s.subtopic = ?");
    bindings.push(subtopic);
  }
  const board = clean(filters.board);
  if (board) {
    conditions.push("s.board = ?");
    bindings.push(board);
  }
  const contest = clean(filters.contest);
  if (contest) {
    conditions.push("s.contest = ?");
    bindings.push(contest);
  }
  const sourceType = clean(filters.sourceType);
  if (sourceType) {
    conditions.push("s.source_type = ?");
    bindings.push(sourceType);
  }
  const from = clean(filters.from);
  if (from) {
    conditions.push("date(s.last_attempt_at) >= date(?)");
    bindings.push(from);
  }
  const to = clean(filters.to);
  if (to) {
    conditions.push("date(s.last_attempt_at) <= date(?)");
    bindings.push(to);
  }
  const reason = clean(filters.reason);
  if (reason === "Erro") conditions.push("s.error_count > 0");
  if (reason === "Dúvida") conditions.push("s.doubt_count > 0");
  if (reason === "Chute") conditions.push("s.guess_count > 0");
  if (reason === "Manual") conditions.push("s.manual_marked = 1");

  const rows = await getD1()
    .prepare(`
      WITH stats AS (
        SELECT
          q.id, q.discipline_id, d.name AS discipline_name,
          q.topic_id, t.name AS topic_name, q.subtopic, q.board, q.year,
          q.contest, q.source_type, q.status AS question_status,
          COUNT(a.id) AS attempt_count,
          SUM(CASE WHEN a.result = 'ERRO' THEN 1 ELSE 0 END) AS error_count,
          SUM(CASE WHEN a.result = 'ACERTO COM DÚVIDA' THEN 1 ELSE 0 END) AS doubt_count,
          SUM(CASE WHEN a.result = 'ACERTO POR CHUTE' THEN 1 ELSE 0 END) AS guess_count,
          MAX(a.answered_at) AS last_attempt_at,
          MAX(CASE WHEN a.is_correct = 1 AND a.confidence = 'Seguro' THEN a.answered_at END) AS last_safe_correct_at,
          MAX(CASE WHEN a.session_type IN ('Caderno', 'Revisão recomendada') THEN a.answered_at END) AS last_reviewed_at,
          MAX(CASE WHEN a.result IN ('ERRO', 'ACERTO COM DÚVIDA', 'ACERTO POR CHUTE') THEN a.id END) AS last_bad_id,
          CASE WHEN m.id IS NULL THEN 0 ELSE 1 END AS manual_marked,
          (
            SELECT la.result FROM attempts la
            WHERE la.question_id = q.id
            ORDER BY la.id DESC LIMIT 1
          ) AS last_result
        FROM questions q
        JOIN disciplines d ON d.id = q.discipline_id
        LEFT JOIN topics t ON t.id = q.topic_id
        LEFT JOIN attempts a ON a.question_id = q.id
        LEFT JOIN question_review_marks m ON m.question_id = q.id
        GROUP BY q.id
      ),
      topic_stats AS (
        SELECT q.topic_id,
          ROUND(AVG(${MASTERY_SQL}) * 100) AS topic_mastery_percent
        FROM attempts a
        JOIN questions q ON q.id = a.question_id
        WHERE a.is_correct IS NOT NULL
          AND q.status != 'Anulada'
          AND q.answer_key IS NOT NULL
        GROUP BY q.topic_id
      )
      SELECT s.*,
        COALESCE(ts.topic_mastery_percent, 0) AS topic_mastery_percent,
        CASE
          WHEN (
            SELECT COUNT(*) FROM (
              SELECT ax.is_correct, ax.confidence FROM attempts ax
              WHERE ax.question_id = s.id AND ax.id > COALESCE(s.last_bad_id, 0)
              ORDER BY ax.id DESC LIMIT 2
            ) recent_two
            WHERE recent_two.is_correct = 1 AND recent_two.confidence = 'Seguro'
          ) = 2 THEN 2
          WHEN EXISTS (
            SELECT 1 FROM attempts ax
            WHERE ax.question_id = s.id
              AND ax.id > COALESCE(s.last_bad_id, 0)
              AND ax.is_correct = 1 AND ax.confidence = 'Seguro'
          ) THEN 1
          ELSE 0
        END AS secure_streak
      FROM stats s
      LEFT JOIN topic_stats ts ON ts.topic_id = s.topic_id
      WHERE ${conditions.join(" AND ")}
      ORDER BY s.last_attempt_at DESC, s.id ASC
      LIMIT 5000
    `)
    .bind(...bindings)
    .all<ReviewRow>();

  const dayRotation = Math.floor(Date.now() / 86_400_000);
  const mapped = (rows.results ?? []).map((row): ReviewItem => {
    const secureStreak = Number(row.secure_streak || 0);
    const priority = calculateReviewPriority({
      errors: Number(row.error_count || 0),
      doubts: Number(row.doubt_count || 0),
      guesses: Number(row.guess_count || 0),
      daysSinceLastAttempt: daysSince(row.last_attempt_at),
      daysSinceLastSafeCorrect: daysSince(row.last_safe_correct_at),
      attempts: Number(row.attempt_count || 0),
      topicMasteryPercent: Number(row.topic_mastery_percent || 0),
      manualMarked: Boolean(row.manual_marked),
      secureStreak,
      lastResult: row.last_result,
    });
    return {
      id: Number(row.id),
      disciplineId: Number(row.discipline_id),
      disciplineName: row.discipline_name,
      topicId: row.topic_id === null ? null : Number(row.topic_id),
      topicName: row.topic_name,
      subtopic: row.subtopic,
      board: row.board,
      year: row.year === null ? null : Number(row.year),
      contest: row.contest,
      sourceType: row.source_type,
      status: row.question_status,
      lastAttemptAt: row.last_attempt_at,
      lastResult: row.last_result,
      attemptCount: Number(row.attempt_count || 0),
      errorCount: Number(row.error_count || 0),
      doubtCount: Number(row.doubt_count || 0),
      guessCount: Number(row.guess_count || 0),
      lastReviewedAt: row.last_reviewed_at,
      lastSafeCorrectAt: row.last_safe_correct_at,
      manualMarked: Boolean(row.manual_marked),
      secureStreak,
      reviewStatus: reviewStatus(secureStreak),
      priorityScore: priority.score,
      priorityLevel: priority.level,
      topicMasteryPercent: Number(row.topic_mastery_percent || 0),
    };
  });

  const status = clean(filters.status);
  const filtered = status
    ? mapped.filter((item) => item.reviewStatus === status)
    : mapped;
  filtered.sort((a, b) => {
    if (b.priorityScore !== a.priorityScore) return b.priorityScore - a.priorityScore;
    const aRotation = (a.id * 37 + dayRotation) % 97;
    const bRotation = (b.id * 37 + dayRotation) % 97;
    return aRotation - bRotation;
  });

  const offset = Math.max(filters.offset || 0, 0);
  const limit = Math.min(Math.max(filters.limit || 100, 1), 250);
  return {
    items: filtered.slice(offset, offset + limit),
    total: filtered.length,
  };
}
