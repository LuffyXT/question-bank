import { NextRequest, NextResponse } from "next/server";
import { ANSWER_CONFIDENCES } from "@/lib/canonical-values";
import { getD1 } from "@/db";
import { classifyAttempt } from "@/lib/attempt-result";
import { getSimulationDetail } from "@/lib/server/simulations";
import { calculateMetrics } from "@/lib/study-metrics";
import { permanentlyDeleteSimulation, simulationImpact } from "@/lib/server/deletion";

export const dynamic = "force-dynamic";
type RouteContext = { params: Promise<{ id: string }> };

export async function GET(request: NextRequest, context: RouteContext) {
  try {
    const { id: rawId } = await context.params;
    const id = Number(rawId);
    if (request.nextUrl.searchParams.get("impact") === "1") {
      const impact = await simulationImpact(id);
      return impact ? NextResponse.json({ impact }) : NextResponse.json({ error: "Simulado não encontrado." }, { status: 404 });
    }
    const simulation = id ? await getSimulationDetail(id) : null;
    if (!simulation) {
      return NextResponse.json({ error: "Simulado não encontrado." }, { status: 404 });
    }
    return NextResponse.json({ simulation });
  } catch (error) {
    console.error("simulation_load_failed", error);
    return NextResponse.json(
      { error: "Não foi possível carregar o simulado." },
      { status: 503 },
    );
  }
}

export async function DELETE(request: NextRequest, context: RouteContext) {
  const id = Number((await context.params).id);
  if (!Number.isSafeInteger(id) || id < 1 || request.nextUrl.searchParams.get("permanent") !== "1") {
    return NextResponse.json({ error: "Confirme a exclusão permanente do simulado." }, { status: 400 });
  }
  try {
    if (!await permanentlyDeleteSimulation(id)) {
      return NextResponse.json({ error: "Simulado não encontrado." }, { status: 404 });
    }
    return NextResponse.json({ deleted: true });
  } catch (error) {
    console.error("simulation_delete_failed", error);
    return NextResponse.json({ error: "Não foi possível excluir o simulado. Nenhum dado foi removido; tente novamente." }, { status: 500 });
  }
}

export async function PATCH(request: NextRequest, context: RouteContext) {
  try {
    const { id: rawId } = await context.params;
    const id = Number(rawId);
    const body = (await request.json()) as Record<string, unknown>;
    const db = getD1();
    const current = id ? await getSimulationDetail(id, true) : null;
    if (!current) {
      return NextResponse.json({ error: "Simulado não encontrado." }, { status: 404 });
    }

    if (body.action === "answer") {
      if (current.status === "Finalizado") {
        return NextResponse.json({ error: "Este simulado já foi finalizado." }, { status: 409 });
      }
      const simulationQuestionId = Number(body.simulationQuestionId);
      const item = current.questions.find(
        (question) => question.simulationQuestionId === simulationQuestionId,
      );
      if (!item) {
        return NextResponse.json({ error: "Questão não pertence ao simulado." }, { status: 400 });
      }
      const selectedOption = typeof body.selectedOption === "string" && body.selectedOption.trim()
        ? body.selectedOption.trim().toUpperCase()
        : null;
      if (selectedOption && !item.options?.some((option) => option.label === selectedOption)) {
        return NextResponse.json({ error: "Alternativa inválida." }, { status: 400 });
      }
      const allowedConfidence = new Set<string>(ANSWER_CONFIDENCES);
      const confidence = selectedOption && allowedConfidence.has(String(body.confidence))
        ? String(body.confidence)
        : "Branco";
      const position = Math.min(
        Math.max(Number(body.position ?? item.position), 0),
        current.totalQuestions - 1,
      );
      await db.batch([
        db.prepare(`
          UPDATE simulation_questions
          SET selected_option = ?, confidence = ?, answered_at = CURRENT_TIMESTAMP
          WHERE id = ? AND simulation_id = ?
        `).bind(selectedOption, confidence, simulationQuestionId, id),
        db.prepare(`
          UPDATE simulations SET current_position = ?, updated_at = CURRENT_TIMESTAMP
          WHERE id = ?
        `).bind(position, id),
      ]);
      return NextResponse.json({
        answer: { simulationQuestionId, selectedOption, confidence, answered: true },
      });
    }

    if (body.action === "position") {
      if (current.status === "Finalizado") {
        return NextResponse.json({ ok: true });
      }
      const position = Math.min(
        Math.max(Number(body.position) || 0, 0),
        Math.max(current.totalQuestions - 1, 0),
      );
      await db
        .prepare("UPDATE simulations SET current_position = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?")
        .bind(position, id)
        .run();
      return NextResponse.json({ position });
    }

    if (body.action === "finish") {
      if (current.status === "Finalizado") {
        return NextResponse.json({ simulation: await getSimulationDetail(id) });
      }
      const evaluated = current.questions.map((question) => {
        const classification = question.status === "Anulada"
          ? { result: "SEM GABARITO" as const, isCorrect: null }
          : classifyAttempt(
              question.selectedOption || null,
              question.answerKey,
              question.selectedOption ? question.confidence : "Branco",
            );
        return { question, ...classification };
      });
      const metrics = calculateMetrics(
        evaluated
          .filter((item) => item.isCorrect !== null)
          .map((item) => ({
            isCorrect: item.isCorrect,
            confidence: item.question.selectedOption ? item.question.confidence : "Branco",
            result: item.result,
          })),
      );
      const elapsed = await db
        .prepare(`
          SELECT MAX(0, CAST(strftime('%s', 'now') - strftime('%s', started_at) AS INTEGER)) AS seconds
          FROM simulations WHERE id = ?
        `)
        .bind(id)
        .first<{ seconds: number }>();

      const grades = evaluated.map((item) =>
          db.prepare(`
            UPDATE simulation_questions SET result = ?, is_correct = ?
            WHERE id = ? AND simulation_id = ?
          `).bind(item.result, item.isCorrect, item.question.simulationQuestionId, id),
        );
      const history = evaluated.map((item) =>
          db.prepare(`
            INSERT OR IGNORE INTO attempts (
              question_id, selected_option, confidence, result, is_correct,
              session_type, simulation_id, answered_at
            ) VALUES (?, ?, ?, ?, ?, 'Simulado', ?, CURRENT_TIMESTAMP)
          `).bind(
            item.question.id,
            item.question.selectedOption || null,
            item.question.selectedOption ? item.question.confidence : "Branco",
            item.result,
            item.isCorrect,
            id,
          ),
        );
      const complete = db
        .prepare(`
          UPDATE simulations SET
            status = 'Finalizado', finished_at = CURRENT_TIMESTAMP,
            elapsed_seconds = ?, correct_count = ?, error_count = ?, blank_count = ?,
            safe_correct_count = ?, doubt_correct_count = ?, guess_correct_count = ?,
            gross_percent = ?, mastery_percent = ?, updated_at = CURRENT_TIMESTAMP
          WHERE id = ?
        `)
        .bind(
          Number(elapsed?.seconds || 0),
          metrics.correct,
          metrics.errors,
          metrics.blanks,
          metrics.safeCorrect,
          metrics.doubtCorrect,
          metrics.guessCorrect,
          metrics.grossPercent,
          metrics.masteryPercent,
          id,
        );
      await db.batch([...grades, ...history, complete]);
      return NextResponse.json({ simulation: await getSimulationDetail(id) });
    }

    return NextResponse.json({ error: "Ação de simulado inválida." }, { status: 400 });
  } catch (error) {
    console.error("simulation_update_failed", error);
    return NextResponse.json(
      { error: "Não foi possível atualizar o simulado." },
      { status: 500 },
    );
  }
}
