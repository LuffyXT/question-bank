import { getD1 } from "@/db";
import { classifyAttempt } from "@/lib/attempt-result";
import { calculateMetrics } from "@/lib/study-metrics";

/** Answer key that actually grades attempts: an annulled question (or key "ANULADA") has none. */
export function effectiveAnswerKey(status: string | null | undefined, answerKey: string | null | undefined) {
  if (status === "Anulada") return null;
  const key = answerKey?.trim().toUpperCase() || null;
  return key === "ANULADA" ? null : key;
}

export type AnswerKeyChange = { questionId: number; answerKey: string | null };

// Exact SQL mirror of classifyAttempt (lib/attempt-result.ts). K is each question's new effective
// answer key (uppercase or NULL), read from the list of changes. Running inside the UPDATE itself
// avoids missing attempts saved between the read and the batch.
const K = "json_extract(c.value,'$.answerKey')";
const RESULT_SQL = `CASE WHEN ${K} IS NULL THEN 'SEM GABARITO'
  WHEN selected_option IS NULL OR selected_option='' THEN 'BRANCO'
  WHEN selected_option<>${K} THEN 'ERRO'
  WHEN confidence='Dúvida' THEN 'ACERTO COM DÚVIDA'
  WHEN confidence='Chute' THEN 'ACERTO POR CHUTE'
  ELSE 'ACERTO' END`;
const CORRECT_SQL = `CASE WHEN ${K} IS NULL THEN NULL
  WHEN selected_option IS NULL OR selected_option='' THEN 0
  WHEN selected_option<>${K} THEN 0 ELSE 1 END`;
const changedQuestion = (table: string) => `${table}.question_id=json_extract(c.value,'$.questionId')`;

type SimulationRow = { id: number; simulationId: number; questionId: number; selectedOption: string | null; confidence: string; result: string | null; isCorrect: number | null };

/**
 * Statements that regrade the history of questions whose effective answer key changed, deleting
 * nothing: every attempt (practice and mock exam), the answers of finished mock exams and those
 * mock exams' totals. Mock exams in progress are graded when finished, with the key in force then.
 * Uses a fixed number of queries whatever the list size (D1 per-invocation limit).
 * The statements must go into the same db.batch as the question changes.
 */
export async function answerKeyRegradeForChanges(changes: AnswerKeyChange[]) {
  if (!changes.length) return { statements: [] as D1PreparedStatement[], attempts: 0, simulations: 0 };
  const db = getD1();
  const changesJson = JSON.stringify(changes);
  const idsJson = JSON.stringify(changes.map((change) => change.questionId));
  const keyByQuestion = new Map(changes.map((change) => [change.questionId, change.answerKey]));
  const attempts = await db.prepare("SELECT COUNT(*) AS n FROM attempts WHERE question_id IN (SELECT value FROM json_each(?))").bind(idsJson).first<{ n: number }>();
  const finished = await db.prepare(`
    SELECT sq.id, sq.simulation_id AS simulationId, sq.question_id AS questionId, sq.selected_option AS selectedOption,
      sq.confidence, sq.result, sq.is_correct AS isCorrect
    FROM simulation_questions sq JOIN simulations s ON s.id=sq.simulation_id
    WHERE s.status='Finalizado' AND sq.simulation_id IN (SELECT simulation_id FROM simulation_questions WHERE question_id IN (SELECT value FROM json_each(?)))
    ORDER BY sq.simulation_id, sq.position`).bind(idsJson).all<SimulationRow>();
  const bySimulation = new Map<number, SimulationRow[]>();
  for (const row of finished.results ?? []) bySimulation.set(row.simulationId, [...(bySimulation.get(row.simulationId) ?? []), row]);

  // Same rule as PATCH /simulations/:id (finish): a blank answer counts with confidence "Branco".
  const totals = [...bySimulation].map(([id, rows]) => {
    const graded = rows.map((row) => {
      const confidence = row.selectedOption ? row.confidence : "Branco";
      return keyByQuestion.has(row.questionId)
        ? { confidence, ...classifyAttempt(row.selectedOption || null, keyByQuestion.get(row.questionId), confidence) }
        : { confidence, result: row.result, isCorrect: row.isCorrect };
    });
    const metrics = calculateMetrics(graded.filter((row) => row.isCorrect !== null));
    return { id, correct: metrics.correct, errors: metrics.errors, blanks: metrics.blanks, safe: metrics.safeCorrect, doubt: metrics.doubtCorrect, guess: metrics.guessCorrect, gross: metrics.grossPercent, mastery: metrics.masteryPercent };
  });

  const statements: D1PreparedStatement[] = [
    db.prepare(`UPDATE attempts SET result=${RESULT_SQL}, is_correct=${CORRECT_SQL} FROM json_each(?) AS c WHERE ${changedQuestion("attempts")}`).bind(changesJson),
  ];
  if (totals.length) {
    statements.push(
      db.prepare(`UPDATE simulation_questions SET result=${RESULT_SQL}, is_correct=${CORRECT_SQL} FROM json_each(?) AS c
        WHERE ${changedQuestion("simulation_questions")} AND simulation_questions.simulation_id IN (SELECT id FROM simulations WHERE status='Finalizado')`).bind(changesJson),
      // A single statement for every affected mock exam.
      db.prepare(`UPDATE simulations SET
          correct_count=json_extract(t.value,'$.correct'), error_count=json_extract(t.value,'$.errors'), blank_count=json_extract(t.value,'$.blanks'),
          safe_correct_count=json_extract(t.value,'$.safe'), doubt_correct_count=json_extract(t.value,'$.doubt'), guess_correct_count=json_extract(t.value,'$.guess'),
          gross_percent=json_extract(t.value,'$.gross'), mastery_percent=json_extract(t.value,'$.mastery'), updated_at=CURRENT_TIMESTAMP
        FROM json_each(?) AS t WHERE simulations.id=json_extract(t.value,'$.id') AND simulations.status='Finalizado'`).bind(JSON.stringify(totals)),
    );
  }
  return { statements, attempts: Number(attempts?.n ?? 0), simulations: totals.length };
}

/** Shortcut for a single question (individual edit). */
export function answerKeyRegradeStatements(questionId: number, answerKey: string | null) {
  return answerKeyRegradeForChanges([{ questionId, answerKey }]);
}
