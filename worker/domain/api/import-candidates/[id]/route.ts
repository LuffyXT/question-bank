import { questionMetadataError, questionOptionsError } from "@/lib/question-validation";
import { CLASSIFICATION_CONFIDENCES, CLOSED_CANDIDATE_STATES, COMMENT_ORIGINS, COMMENT_REVIEW_STATUSES, DUPLICATE_DECISIONS, QUESTION_STATUSES, SOURCE_TYPES, isOneOf } from "@/lib/canonical-values";
import { NextRequest, NextResponse } from "next/server";
import { getD1 } from "@/db";
import { refreshImportStatus } from "@/lib/server/imports";
import { parseQuestionYear } from "@/lib/year";
import { resolveImportEntities } from "@/lib/server/import-entities";
import type { NormalizedOption } from "@/lib/types";

export const dynamic = "force-dynamic";
type RouteContext = { params: Promise<{ id: string }> };
const commentOrigins = new Set<string>(COMMENT_ORIGINS);
const commentStatuses = new Set<string>(COMMENT_REVIEW_STATUSES);

function clean(value: unknown) {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

export async function PATCH(request: NextRequest, context: RouteContext, config: {refreshStatus?:boolean} = {}) {
  try {
    const { id: rawId } = await context.params;
    const id = Number(rawId);
    const db = getD1();
    const current = await db
      .prepare(`
        SELECT c.*, i.status AS import_status
        FROM import_candidates c
        JOIN imports i ON i.id = c.import_id
        WHERE c.id = ? LIMIT 1
      `)
      .bind(id)
      .first<Record<string, unknown>>();
    if (!current) return NextResponse.json({ error: "Candidato não encontrado." }, { status: 404 });
    if (current.import_status === "Cancelada") {
      return NextResponse.json({ error: "Esta importação foi cancelada." }, { status: 409 });
    }
    if (isOneOf(CLOSED_CANDIDATE_STATES, String(current.review_state))) {
      return NextResponse.json({ error: "Esta candidata já foi importada, removida ou descartada e não pode ser revisada." }, { status: 409 });
    }

    const body = (await request.json()) as Record<string, unknown>;
    if (body.action === "remove") {
      await db
        .prepare("UPDATE import_candidates SET review_state = 'Removida', updated_at = CURRENT_TIMESTAMP WHERE id = ?")
        .bind(id)
        .run();
      if(config.refreshStatus !== false) await refreshImportStatus(Number(current.import_id));
      return NextResponse.json({ ok: true, state: "Removida" });
    }
    const validationError = questionMetadataError(body) || questionOptionsError(body.options);
    if (validationError) return NextResponse.json({error:validationError},{status:400});
    const year = parseQuestionYear(body.year);
    if (year === undefined) return NextResponse.json({error:"Informe um ano válido com quatro dígitos (AAAA)."},{status:400});

    const statement = clean(body.statement);
    const options = Array.isArray(body.options)
      ? body.options
          .map((option: Record<string, unknown>, position: number) => ({
            label: clean(option.label)?.toUpperCase(),
            content: clean(option.content),
            position,
          }))
          .filter((option: { label?: string | null; content?: string | null }) => option.label && option.content) as NormalizedOption[]
      : [];
    if (!statement || options.length < 2) {
      return NextResponse.json(
        { error: "Informe o enunciado e pelo menos duas alternativas." },
        { status: 400 },
      );
    }
    if (new Set(options.map((option: {label:string}) => option.label)).size !== options.length) {
      return NextResponse.json({error:"As alternativas devem ter rótulos diferentes."},{status:400});
    }
    const answerKey = clean(body.status) === "Anulada" ? "ANULADA" : clean(body.answerKey)?.toUpperCase() ?? null;
    if (
      answerKey &&
      answerKey !== "ANULADA" &&
      !options.some((option: { label: string }) => option.label === answerKey)
    ) {
      return NextResponse.json({ error: "O gabarito não corresponde a uma alternativa." }, { status: 400 });
    }
    const baseTextCandidateId = Number(body.baseTextCandidateId || 0) || null;
    if (baseTextCandidateId) {
      const validBase = await db
        .prepare("SELECT id FROM import_base_texts WHERE id = ? AND import_id = ? LIMIT 1")
        .bind(baseTextCandidateId, Number(current.import_id))
        .first<{ id: number }>();
      if (!validBase) return NextResponse.json({ error: "Texto-base inválido." }, { status: 400 });
    }
    const duplicateDecision = clean(body.duplicateDecision);
    if (duplicateDecision && !isOneOf(DUPLICATE_DECISIONS, duplicateDecision)) {
      return NextResponse.json({ error: "Decisão de duplicata inválida." }, { status: 400 });
    }
    const sourceType = clean(body.sourceType) || "Material externo";
    if (!isOneOf(SOURCE_TYPES, sourceType)) {
      return NextResponse.json({ error: "Origem da questão inválida." }, { status: 400 });
    }
    const commentOrigin = clean(body.commentOrigin) || "Não informada";
    if (!commentOrigins.has(commentOrigin)) {
      return NextResponse.json({ error: "Origem do comentário inválida." }, { status: 400 });
    }
    const commentReviewStatus = clean(body.commentReviewStatus) || "Não revisado";
    if (!commentStatuses.has(commentReviewStatus)) {
      return NextResponse.json({ error: "Status do comentário inválido." }, { status: 400 });
    }
    const disciplineId = Number(body.disciplineId || 0);
    if (!disciplineId && body.action !== "review") {
      return NextResponse.json({ error: "Escolha uma disciplina antes de concluir a revisão." }, { status: 400 });
    }
    const classificationConfidence = clean(body.classificationConfidence) || "Baixa";
    if (!isOneOf(CLASSIFICATION_CONFIDENCES, classificationConfidence)) {
      return NextResponse.json({ error: "Confiança da classificação inválida." }, { status: 400 });
    }
    let duplicateIds: number[] = [];
    try {
      const parsed = JSON.parse(String(current.duplicate_question_ids || "[]"));
      duplicateIds = Array.isArray(parsed) ? parsed.map(Number).filter(Boolean) : [];
    } catch {
      duplicateIds = [];
    }
    const warnings: string[] = [];
    let confidence = 100;
    if (options.length < 2) {
      warnings.push(`Apenas ${options.length} alternativa(s) detectada(s).`);
      confidence -= 25;
    }
    if (!answerKey) {
      warnings.push("Gabarito não identificado.");
      confidence -= 15;
    }
    if (duplicateIds.length) {
      warnings.push("Possível duplicata encontrada no banco.");
      confidence -= 10;
    }
    const resolved = await resolveImportEntities(body, current);
    if (resolved.error) return NextResponse.json({error:resolved.error},{status:400});
    const missingEntities = resolved.missing;
    if (missingEntities.length && body.action !== "review") return NextResponse.json({error:"Crie e vincule as entidades ausentes antes de concluir a revisão."},{status:409});
    const reviewState = missingEntities.length || !disciplineId ? "Pendente" : "Revisada";
    if (missingEntities.length) warnings.push("Há entidades explícitas ainda não cadastradas. Use Criar e vincular.");
    if (!disciplineId) warnings.push("Escolha uma disciplina antes de concluir a revisão.");
    const finalStatus = answerKey === "ANULADA" ? "Anulada" : clean(body.status) || String(current.status || "Ativa");

    if (!isOneOf(QUESTION_STATUSES, finalStatus)) {
      return NextResponse.json({error:"Escolha um status válido para a questão."},{status:400});
    }
    const updateCandidate = db
      .prepare(`
        UPDATE import_candidates SET
          base_text_candidate_id = ?, detected_number = ?, statement = ?, answer_key = ?,
          comment = ?, comment_origin = ?, comment_review_status = ?, discipline_id = ?,
          topic_name = ?, topic_id = ?, subtopic = ?, subtopic_id = ?, classification_method = 'Confirmada manualmente',
          classification_confidence = ?, classification_review_required = 0,
          board = ?, board_id = ?, organization = ?, organization_id = ?,
          contest = ?, contest_id = ?, role = ?, role_id = ?, difficulty = ?, difficulty_id = ?, status = ?, year = ?, confidence = ?, warnings = ?,
          conflicts_json = '[]',
          duplicate_decision = ?, source_type = ?, review_state = ?, missing_entities_json = ?,
          transcription_corrected = ?, updated_at = CURRENT_TIMESTAMP
        WHERE id = ?
      `)
      .bind(
        baseTextCandidateId,
        clean(body.detectedNumber),
        statement,
        answerKey,
        clean(body.comment),
        commentOrigin,
        commentReviewStatus,
        disciplineId || null,
        resolved.values.topicName,
        resolved.values.topicId,
        resolved.values.subtopic,
        resolved.values.subtopicId,
        classificationConfidence,
        resolved.values.board,
        resolved.values.boardId,
        resolved.values.organization,
        resolved.values.organizationId,
        resolved.values.contest,
        resolved.values.contestId,
        resolved.values.role,
        resolved.values.roleId,
        resolved.values.difficulty,
        resolved.values.difficultyId,
        finalStatus,
        year,
        confidence,
        JSON.stringify(warnings),
        duplicateDecision,
        sourceType,
        reviewState,
        JSON.stringify(missingEntities),
        body.transcriptionCorrected ? 1 : 0,
        id,
      );
    await db.batch([
      updateCandidate,
      db.prepare("DELETE FROM import_candidate_options WHERE candidate_id = ?").bind(id),
      ...options.map((option: { label: string; content: string; position: number }) =>
        db
          .prepare("INSERT INTO import_candidate_options (candidate_id, label, content, position) VALUES (?, ?, ?, ?)")
          .bind(id, option.label, option.content, option.position),
      ),
    ]);
    if(config.refreshStatus !== false) await refreshImportStatus(Number(current.import_id));
    return NextResponse.json({ ok: true, state: reviewState, missingEntities });
  } catch (error) {
    console.error("import_candidate_update_failed", error);
    return NextResponse.json(
      { error: "Não foi possível salvar a revisão desta questão." },
      { status: 500 },
    );
  }
}
