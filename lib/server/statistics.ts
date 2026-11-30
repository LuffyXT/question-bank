import { getD1 } from "@/db";
import { daysSince, MASTERY_SQL } from "@/lib/study-metrics";
import type {
  StatisticsData,
  StudyMetricSummary,
  TopicPerformance,
} from "@/lib/types";

type StatisticsFilters = {
  period?: string | null;
  from?: string | null;
  to?: string | null;
  sourceType?: string | null;
};

const aggregateColumns = `
  COUNT(a.id) AS considered,
  SUM(CASE WHEN a.is_correct = 1 THEN 1 ELSE 0 END) AS correct,
  SUM(CASE WHEN a.is_correct = 0 AND a.confidence != 'Branco' THEN 1 ELSE 0 END) AS errors,
  SUM(CASE WHEN a.confidence = 'Branco' OR a.result = 'BRANCO' THEN 1 ELSE 0 END) AS blanks,
  SUM(CASE WHEN a.is_correct = 1 AND a.confidence = 'Seguro' THEN 1 ELSE 0 END) AS safe_correct,
  SUM(CASE WHEN a.is_correct = 1 AND a.confidence = 'Dúvida' THEN 1 ELSE 0 END) AS doubt_correct,
  SUM(CASE WHEN a.is_correct = 1 AND a.confidence = 'Chute' THEN 1 ELSE 0 END) AS guess_correct,
  SUM(CASE WHEN a.confidence = 'Dúvida' THEN 1 ELSE 0 END) AS doubts,
  SUM(CASE WHEN a.confidence = 'Chute' THEN 1 ELSE 0 END) AS guesses,
  ROUND(100.0 * SUM(CASE WHEN a.is_correct = 1 THEN 1 ELSE 0 END) / NULLIF(COUNT(a.id), 0)) AS gross_percent,
  ROUND(100.0 * AVG(${MASTERY_SQL})) AS mastery_percent,
  MAX(a.answered_at) AS last_attempt_at
`;

function number(value: unknown) {
  return Number(value ?? 0);
}

function mapSummary(row?: Record<string, unknown> | null): StudyMetricSummary {
  return {
    considered: number(row?.considered),
    correct: number(row?.correct),
    errors: number(row?.errors),
    blanks: number(row?.blanks),
    safeCorrect: number(row?.safe_correct),
    doubtCorrect: number(row?.doubt_correct),
    guessCorrect: number(row?.guess_correct),
    doubts: number(row?.doubts),
    guesses: number(row?.guesses),
    grossPercent: number(row?.gross_percent),
    masteryPercent: number(row?.mastery_percent),
  };
}

function mapPerformance(row: Record<string, unknown>): TopicPerformance {
  return {
    ...mapSummary(row),
    disciplineId: number(row.discipline_id),
    disciplineName: String(row.discipline_name || "Não informada"),
    topicId: row.topic_id === null || row.topic_id === undefined ? null : number(row.topic_id),
    topicName: String(row.topic_name || "Assunto não informado"),
    subtopic: row.subtopic ? String(row.subtopic) : null,
    lastAttemptAt: row.last_attempt_at ? String(row.last_attempt_at) : null,
  };
}

function filterSql(filters: StatisticsFilters) {
  const conditions = [
    "q.status != 'Anulada'",
    "q.answer_key IS NOT NULL",
    "a.is_correct IS NOT NULL",
  ];
  const bindings: string[] = [];
  const period = filters.period || "all";
  if (period === "today") {
    conditions.push("date(a.answered_at, '-3 hours') = date('now', '-3 hours')");
  } else if (period === "7d") {
    conditions.push("date(a.answered_at, '-3 hours') >= date('now', '-3 hours', '-6 days')");
  } else if (period === "30d") {
    conditions.push("date(a.answered_at, '-3 hours') >= date('now', '-3 hours', '-29 days')");
  } else if (period === "custom") {
    if (filters.from) {
      conditions.push("date(a.answered_at, '-3 hours') >= date(?)");
      bindings.push(filters.from);
    }
    if (filters.to) {
      conditions.push("date(a.answered_at, '-3 hours') <= date(?)");
      bindings.push(filters.to);
    }
  }
  if (filters.sourceType && filters.sourceType !== "Todas") {
    conditions.push("q.source_type = ?");
    bindings.push(filters.sourceType);
  }
  return { where: conditions.join(" AND "), bindings, period };
}

export async function getStatistics(filters: StatisticsFilters = {}): Promise<StatisticsData> {
  const db = getD1();
  const { where, bindings, period } = filterSql(filters);
  const baseFrom = `
    FROM attempts a
    JOIN questions q ON q.id = a.question_id
    JOIN disciplines d ON d.id = q.discipline_id
    LEFT JOIN topics t ON t.id = q.topic_id
    WHERE ${where}
  `;
  const [summaryResult, disciplineResult, topicResult, subtopicResult, timelineResult] = await db.batch([
    db.prepare(`SELECT ${aggregateColumns} ${baseFrom}`).bind(...bindings),
    db.prepare(`
      SELECT q.discipline_id, d.name AS discipline_name,
        NULL AS topic_id, 'Todos os assuntos' AS topic_name, NULL AS subtopic,
        ${aggregateColumns}
      ${baseFrom}
      GROUP BY q.discipline_id, d.name
      ORDER BY d.name
    `).bind(...bindings),
    db.prepare(`
      SELECT q.discipline_id, d.name AS discipline_name,
        q.topic_id, COALESCE(t.name, 'Assunto não informado') AS topic_name,
        NULL AS subtopic, ${aggregateColumns}
      ${baseFrom}
      GROUP BY q.discipline_id, d.name, q.topic_id, t.name
      ORDER BY d.name, mastery_percent DESC, considered DESC
    `).bind(...bindings),
    db.prepare(`
      SELECT q.discipline_id, d.name AS discipline_name,
        q.topic_id, COALESCE(t.name, 'Assunto não informado') AS topic_name,
        COALESCE(q.subtopic, 'Subassunto não informado') AS subtopic,
        ${aggregateColumns}
      ${baseFrom}
      GROUP BY q.discipline_id, d.name, q.topic_id, t.name, q.subtopic
      ORDER BY d.name, topic_name, mastery_percent DESC
    `).bind(...bindings),
    db.prepare(`
      SELECT date(a.answered_at, '-3 hours') AS study_date,
        COUNT(a.id) AS considered,
        ROUND(100.0 * SUM(CASE WHEN a.is_correct = 1 THEN 1 ELSE 0 END) / NULLIF(COUNT(a.id), 0)) AS gross_percent,
        ROUND(100.0 * AVG(${MASTERY_SQL})) AS mastery_percent
      ${baseFrom}
      GROUP BY date(a.answered_at, '-3 hours')
      ORDER BY study_date
    `).bind(...bindings),
  ]);

  const byDiscipline = (disciplineResult.results ?? []).map((row) =>
    mapPerformance(row as Record<string, unknown>),
  );
  const byTopic = (topicResult.results ?? []).map((row) =>
    mapPerformance(row as Record<string, unknown>),
  );
  const bySubtopic = (subtopicResult.results ?? []).map((row) =>
    mapPerformance(row as Record<string, unknown>),
  );

  const strongestTopic =
    [...byTopic]
      .filter((item) => item.considered >= 5)
      .sort((a, b) => b.masteryPercent - a.masteryPercent || b.considered - a.considered)[0] ?? null;

  const reviewTopic =
    [...byTopic]
      .filter((item) => item.considered > 0)
      .map((item) => ({
        ...item,
        reviewScore: Math.round(
          (100 - item.masteryPercent) +
            item.errors * 4 +
            item.doubts * 2 +
            item.guesses * 2 +
            Math.min(daysSince(item.lastAttemptAt) ?? 0, 30),
        ),
      }))
      .sort((a, b) => (b.reviewScore || 0) - (a.reviewScore || 0) || b.considered - a.considered)[0] ??
    null;

  return {
    period,
    from: filters.from || null,
    to: filters.to || null,
    summary: mapSummary((summaryResult.results?.[0] as Record<string, unknown> | undefined) ?? null),
    byDiscipline,
    byTopic,
    bySubtopic,
    timeline: (timelineResult.results ?? []).map((row) => {
      const value = row as Record<string, unknown>;
      return {
        date: String(value.study_date),
        considered: number(value.considered),
        grossPercent: number(value.gross_percent),
        masteryPercent: number(value.mastery_percent),
      };
    }),
    strongestTopic,
    reviewTopic,
  };
}
