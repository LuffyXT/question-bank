import { NextRequest, NextResponse } from "next/server";
import { getD1 } from "@/db";
import { ClassificationValidationError, classificationStatements, mapPending, pendingClassificationSql, planClassification } from "@/lib/server/classifications";

export const dynamic = "force-dynamic";

async function listPending() {
  const response = await getD1().prepare(pendingClassificationSql).all<Record<string, unknown>>();
  return mapPending(response.results ?? []);
}

export async function GET() {
  try {
    // Read-only, including legacy catalogs. Classification does not backfill names.
    return NextResponse.json({ questions: await listPending() });
  } catch (error) {
    console.error("classifications_load_failed", error);
    return NextResponse.json({ error: "Não foi possível carregar as classificações pendentes." }, { status: 503 });
  }
}

export async function PATCH(request: NextRequest) {
  let phase: "validation" | "batch" | "response" = "validation";
  let updatedIds: number[] = [];
  try {
    let body: Record<string, unknown>;
    try {
      const parsed: unknown = await request.json();
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("Invalid body");
      body = parsed as Record<string, unknown>;
    } catch {
      return NextResponse.json({ error: "Informe um objeto JSON válido.", code: "CLASSIFICATION_VALIDATION", commitState: "not_started" }, { status: 400 });
    }
    const plan = await planClassification(body);
    updatedIds = plan.plans.map((entry) => entry.id);
    phase = "batch";
    // Guards, topic creation, every question, and response SELECT share one batch.
    // No chunk is committed separately, even for the automatic scope beyond 500.
    const results = await getD1().batch<Record<string, unknown>>(classificationStatements(plan));
    phase = "response";
    return NextResponse.json({
      ok: true, updated: updatedIds.length, updatedIds,
      skippedIds: plan.skippedIds, unresolved: plan.unresolved,
      commitState: "committed", atomicity: "request",
      questions: mapPending(results[results.length - 1].results ?? []),
    });
  } catch (error) {
    if (error instanceof ClassificationValidationError)
      return NextResponse.json({ error: error.message, code: "CLASSIFICATION_VALIDATION", commitState: "not_started", issues: error.issues }, { status: error.status });
    const message = error instanceof Error ? error.message : String(error);
    console.error("classification_update_failed", { phase, error });
    if (phase === "response")
      return NextResponse.json({ error: "A classificação foi salva, mas houve falha ao preparar a resposta. Atualize a fila antes de enviar novamente.", code: "CLASSIFICATION_RESPONSE_FAILED", commitState: "committed", updatedIds, updated: updatedIds.length }, { status: 503 });
    // This malformed JSON is the deliberate SQL assertion in this batch only.
    if (phase === "batch" && /D1_ERROR:[\s\S]*malformed JSON/.test(message))
      return NextResponse.json({ error: "A seleção ou o catálogo mudou durante a operação. Nenhuma alteração deste lote foi salva. Atualize a fila e revise os vínculos.", code: "CLASSIFICATION_CONFLICT", commitState: "rolled_back", issues: updatedIds.map((id) => ({ id, reason: "Pré-condição ou integridade final alterada." })) }, { status: 409 });
    if (phase === "batch" && /D1_ERROR:[\s\S]*SQLITE_(?:CONSTRAINT|ERROR|TOOBIG|RANGE|MISMATCH|FULL)/.test(message))
      return NextResponse.json({ error: "A gravação falhou e o lote foi revertido. Revise a classificação antes de tentar novamente.", code: "CLASSIFICATION_SQL_FAILED", commitState: "rolled_back" }, { status: 500 });
    return NextResponse.json({ error: phase === "batch" ? "Não foi possível confirmar o resultado da gravação. Atualize a fila e confira os valores salvos antes de enviar novamente." : "Não foi possível validar a classificação. Nenhuma gravação foi iniciada.", code: phase === "batch" ? "CLASSIFICATION_RESULT_UNKNOWN" : "CLASSIFICATION_UNAVAILABLE", commitState: phase === "batch" ? "unknown" : "not_started" }, { status: 503 });
  }
}
