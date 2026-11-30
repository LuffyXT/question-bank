import { NextResponse } from "next/server";
import { getD1 } from "@/db";
import { ensureDefaultDisciplines } from "@/db/defaults";
import { getStatistics } from "@/lib/server/statistics";
import { MASTERY_SQL } from "@/lib/study-metrics";

export const dynamic = "force-dynamic";

type Summary = {
  question_count: number;
  answered_today: number;
  correct_today: number;
  wrong_today: number;
  blank_today: number;
  safe_today: number;
  doubt_today: number;
  guess_today: number;
  gross_today: number;
  mastery_today: number;
  needs_review: number;
};

export async function GET() {
  try {
    await ensureDefaultDisciplines();
    const db = getD1();
    const [allStatistics, batch] = await Promise.all([
      getStatistics({ period: "all" }),
      db.batch([
        db.prepare(`
          SELECT
            (SELECT COUNT(*) FROM questions WHERE status != 'Anulada') AS question_count,
            COUNT(a.id) AS answered_today,
            SUM(CASE WHEN a.is_correct = 1 THEN 1 ELSE 0 END) AS correct_today,
            SUM(CASE WHEN a.is_correct = 0 AND a.confidence != 'Branco' THEN 1 ELSE 0 END) AS wrong_today,
            SUM(CASE WHEN a.confidence = 'Branco' OR a.result = 'BRANCO' THEN 1 ELSE 0 END) AS blank_today,
            SUM(CASE WHEN a.is_correct = 1 AND a.confidence = 'Seguro' THEN 1 ELSE 0 END) AS safe_today,
            SUM(CASE WHEN a.confidence = 'Dúvida' THEN 1 ELSE 0 END) AS doubt_today,
            SUM(CASE WHEN a.confidence = 'Chute' THEN 1 ELSE 0 END) AS guess_today,
            ROUND(100.0 * SUM(CASE WHEN a.is_correct = 1 THEN 1 ELSE 0 END) / NULLIF(COUNT(a.id), 0)) AS gross_today,
            ROUND(100.0 * AVG(${MASTERY_SQL})) AS mastery_today,
            (
              SELECT COUNT(*) FROM questions rq
              WHERE EXISTS (
                SELECT 1 FROM attempts ra WHERE ra.question_id = rq.id
                AND ra.result IN ('ERRO', 'ACERTO COM DÚVIDA', 'ACERTO POR CHUTE')
              ) OR EXISTS (
                SELECT 1 FROM question_review_marks rm WHERE rm.question_id = rq.id
              )
            ) AS needs_review
          FROM attempts a
          JOIN questions q ON q.id = a.question_id
          WHERE q.status != 'Anulada' AND q.answer_key IS NOT NULL
            AND a.is_correct IS NOT NULL
            AND date(a.answered_at, '-3 hours') = date('now', '-3 hours')
        `),
        db.prepare(`
          SELECT
            a.id, a.question_id AS questionId, a.selected_option AS selectedOption,
            a.confidence, a.result, a.is_correct AS isCorrect,
            a.session_type AS sessionType, a.simulation_id AS simulationId,
            a.answered_at AS answeredAt, q.statement,
            d.name AS disciplineName, t.name AS topicName
          FROM attempts a
          JOIN questions q ON q.id = a.question_id
          JOIN disciplines d ON d.id = q.discipline_id
          LEFT JOIN topics t ON t.id = q.topic_id
          ORDER BY a.answered_at DESC, a.id DESC
          LIMIT 5
        `),
      ]),
    ]);
    const summary = (batch[0].results?.[0] ?? null) as Summary | null;
    const today = {
      considered: Number(summary?.answered_today ?? 0),
      correct: Number(summary?.correct_today ?? 0),
      errors: Number(summary?.wrong_today ?? 0),
      blanks: Number(summary?.blank_today ?? 0),
      safeCorrect: Number(summary?.safe_today ?? 0),
      doubtCorrect: 0,
      guessCorrect: 0,
      doubts: Number(summary?.doubt_today ?? 0),
      guesses: Number(summary?.guess_today ?? 0),
      grossPercent: Number(summary?.gross_today ?? 0),
      masteryPercent: Number(summary?.mastery_today ?? 0),
    };

    return NextResponse.json({
      questionCount: Number(summary?.question_count ?? 0),
      answeredToday: today.considered,
      correctToday: today.correct,
      wrongToday: today.errors,
      overallAttempts: allStatistics.summary.considered,
      grossAccuracy: allStatistics.summary.grossPercent,
      masteryRate: allStatistics.summary.masteryPercent,
      needsReview: Number(summary?.needs_review ?? 0),
      recentAttempts: batch[1].results ?? [],
      today,
      strongestTopic: allStatistics.strongestTopic,
      reviewTopic: allStatistics.reviewTopic,
    });
  } catch (error) {
    console.error("dashboard_load_failed", error);
    return NextResponse.json(
      { error: "Não foi possível carregar seu resumo de estudo." },
      { status: 503 },
    );
  }
}
