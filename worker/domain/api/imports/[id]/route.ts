import { NextRequest, NextResponse } from "next/server";
import { CLOSED_CANDIDATE_STATES, isOneOf } from "@/lib/canonical-values";
import { getD1 } from "@/db";
import { ensureDefaultDisciplines } from "@/db/defaults";
import { parseStandaloneAnswerKey } from "@/lib/import-parser";
import { getImportById, refreshImportStatus } from "@/lib/server/imports";
import { IMPORT_BATCH_SIZE } from "@/lib/import-batch";
import { removeImportMedia } from "@/lib/server/media";
import { questionHierarchyError } from "@/lib/server/questions";
import { parseQuestionYear } from "@/lib/year";

export const dynamic = "force-dynamic";
type RouteContext = { params: Promise<{ id: string }> };

class ImportReviewError extends Error {}

function clean(value: unknown) {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

async function confirmCandidate(candidateId: number) {
  const db = getD1();
  const candidate = await db
    .prepare(`
      SELECT c.*, i.original_name
      FROM import_candidates c
      JOIN imports i ON i.id = c.import_id
      WHERE c.id = ? LIMIT 1
    `)
    .bind(candidateId)
    .first<Record<string, unknown>>();
  if (!candidate) throw new ImportReviewError("Candidato não encontrado.");
  if (isOneOf(CLOSED_CANDIDATE_STATES, String(candidate.review_state))) {
    return { id: candidateId, state: String(candidate.review_state) };
  }
  if (candidate.review_state !== "Revisada") throw new ImportReviewError("Salve a revisão da questão antes de confirmá-la.");
  if (parseQuestionYear(candidate.year) === undefined) throw new ImportReviewError("Ano inválido; informe quatro dígitos (AAAA).");
  if (JSON.parse(String(candidate.missing_entities_json || "[]")).length) throw new ImportReviewError("Resolva as entidades pendentes antes de confirmar.");
  const statement = clean(candidate.statement);
  const optionResponse = await db
    .prepare(`
      SELECT label, content, position FROM import_candidate_options
      WHERE candidate_id = ? ORDER BY position
    `)
    .bind(candidateId)
    .all<{ label: string; content: string; position: number }>();
  const options = optionResponse.results ?? [];
  if (!statement || options.length < 2) {
    throw new ImportReviewError(`Questão ${candidate.detected_number || candidateId}: revise o enunciado e as alternativas.`);
  }

  let duplicates = (() => {
    try {
      const parsed = JSON.parse(String(candidate.duplicate_question_ids || "[]"));
      return Array.isArray(parsed) ? parsed.map(Number).filter(Boolean) : [];
    } catch {
      return [];
    }
  })();
  // Another candidate/import may have been confirmed since this staging was opened.
  const liveDuplicates = await db.prepare("SELECT id FROM questions WHERE statement=? ORDER BY id").bind(statement).all<{id:number}>();
  const newlyFound = (liveDuplicates.results ?? []).map((row)=>Number(row.id)).filter((id)=>!duplicates.includes(id));
  if (newlyFound.length) {
    duplicates = [...new Set([...duplicates, ...newlyFound])];
    await db.prepare("UPDATE import_candidates SET duplicate_question_ids=?,duplicate_decision=NULL,review_state='Pendente',updated_at=CURRENT_TIMESTAMP WHERE id=?")
      .bind(JSON.stringify(duplicates),candidateId).run();
    throw new ImportReviewError(`Questão ${candidate.detected_number || candidateId}: uma duplicata foi gravada desde a análise. Revise a decisão antes de confirmar.`);
  }
  const decision = clean(candidate.duplicate_decision);
  if (duplicates.length && !decision) {
    throw new ImportReviewError(`Questão ${candidate.detected_number || candidateId}: escolha como tratar a possível duplicata.`);
  }
  if (decision === "descartar") {
    await db
      .prepare("UPDATE import_candidates SET review_state = 'Descartada', updated_at = CURRENT_TIMESTAMP WHERE id = ?")
      .bind(candidateId)
      .run();
    return { id: candidateId, state: "Descartada" };
  }

  const disciplineId = Number(candidate.discipline_id || 0);
  if (!disciplineId) {
    throw new ImportReviewError(`Questão ${candidate.detected_number || candidateId}: escolha uma disciplina.`);
  }
  const topicId = Number(candidate.topic_id || 0) || null;
  if (clean(candidate.topic_name) && !topicId) {
    throw new ImportReviewError("Vincule o assunto existente ou use Criar e vincular antes da finalização.");
  }
  if (clean(candidate.subtopic) && !Number(candidate.subtopic_id || 0)) {
    throw new ImportReviewError("Vincule o subassunto existente ou use Criar e vincular antes da finalização.");
  }
  const hierarchyError=await questionHierarchyError(disciplineId,topicId,Number(candidate.subtopic_id||0)||null);
  if(hierarchyError)throw new ImportReviewError(hierarchyError);

  const writes: D1PreparedStatement[] = [];
  const baseCandidateId = Number(candidate.base_text_candidate_id || 0) || null;
  if (baseCandidateId) {
    writes.push(db.prepare(`INSERT INTO base_texts (title,content)
      SELECT title,content FROM import_base_texts WHERE id=? AND confirmed_base_text_id IS NULL
      AND EXISTS (SELECT 1 FROM import_candidates WHERE id=? AND review_state='Revisada')`).bind(baseCandidateId,candidateId));
    writes.push(db.prepare(`UPDATE import_base_texts SET confirmed_base_text_id=(SELECT MAX(id) FROM base_texts)
      WHERE id=? AND confirmed_base_text_id IS NULL
      AND EXISTS (SELECT 1 FROM import_candidates WHERE id=? AND review_state='Revisada')`).bind(baseCandidateId,candidateId));
  }

  const answerKeyRaw = clean(candidate.answer_key)?.toUpperCase() ?? null;
  const status = answerKeyRaw === "ANULADA" ? "Anulada" : clean(candidate.status) || (answerKeyRaw ? "Ativa" : "Sem gabarito");
  const answerKey = status === "Anulada" ? null : answerKeyRaw;
  const notes = candidate.transcription_corrected
    ? "Correção de transcrição realizada."
    : null;
  const values = [
    statement,
    baseCandidateId,
    disciplineId,
    topicId,
    Number(candidate.subtopic_id || 0) || null,
    clean(candidate.subtopic),
    clean(candidate.classification_method) || "Confirmada manualmente",
    clean(candidate.classification_confidence) || "Baixa",
    candidate.classification_review_required ? 1 : 0,
    answerKey,
    clean(candidate.comment),
    clean(candidate.comment_origin) || "Não informada",
    clean(candidate.comment_review_status) || "Não revisado",
    clean(candidate.difficulty) || "Média",
    Number(candidate.difficulty_id || 0) || null,
    clean(candidate.board),
    Number(candidate.board_id || 0) || null,
    clean(candidate.organization),
    Number(candidate.organization_id || 0) || null,
    clean(candidate.contest),
    Number(candidate.contest_id || 0) || null,
    clean(candidate.role),
    Number(candidate.role_id || 0) || null,
    Number(candidate.year) || null,
    clean(candidate.detected_number),
    clean(candidate.source_type) || "Material externo",
    clean(candidate.original_name),
    notes,
    status,
    candidate.transcription_corrected ? 1 : 0,
  ] as const;

  let questionId: number | null = null;
  if (decision === "substituir") {
    if (duplicates.length !== 1) throw new ImportReviewError("Há mais de uma possível duplicata. Escolha Manter ambas, Descartar a nova ou edite a questão desejada pelo Banco.");
    questionId = Number(duplicates[0]);
    const existing = await db
      .prepare("SELECT id,source_type,(SELECT COUNT(*) FROM attempts WHERE question_id=questions.id)+(SELECT COUNT(*) FROM simulation_questions WHERE question_id=questions.id) AS historical_use FROM questions WHERE id = ? LIMIT 1")
      .bind(questionId)
      .first<{ id: number; source_type:string; historical_use:number }>();
    if (!existing) throw new ImportReviewError("A questão indicada para substituição não existe mais.");
    if (existing.historical_use || existing.source_type === "Oficial") throw new ImportReviewError("A questão existente é oficial ou possui histórico. Escolha Manter ambas ou edite-a pelo Banco de questões.");
    writes.push(db
      .prepare(`
        UPDATE questions SET
          statement = ?, base_text_id = (SELECT confirmed_base_text_id FROM import_base_texts WHERE id=?), discipline_id = ?, topic_id = ?,
          subtopic_id = ?, subtopic = ?, classification_method = ?, classification_confidence = ?,
          classification_review_required = ?, answer_key = ?, comment = ?, comment_origin = ?,
          comment_review_status = ?, difficulty = ?, difficulty_id = ?, board = ?, board_id = ?, organization = ?, organization_id = ?, contest = ?, contest_id = ?,
          role = ?, role_id = ?, year = ?, original_number = ?, source_type = ?, source_name = ?,
          notes = ?, status = ?, transcription_corrected = ?, updated_at = CURRENT_TIMESTAMP
        WHERE id = ? AND EXISTS (SELECT 1 FROM import_candidates WHERE id=? AND review_state='Revisada')
      `)
      .bind(...values, questionId, candidateId));
    writes.push(db.prepare("DELETE FROM question_options WHERE question_id = ? AND EXISTS (SELECT 1 FROM import_candidates WHERE id=? AND review_state='Revisada')").bind(questionId,candidateId));
  } else {
    writes.push(db
      .prepare(`
        INSERT INTO questions (
          statement, base_text_id, discipline_id, topic_id, subtopic_id, subtopic,
          classification_method, classification_confidence,
          classification_review_required, answer_key, comment, comment_origin, comment_review_status,
          difficulty, difficulty_id, board, board_id, organization, organization_id, contest, contest_id, role, role_id, year, original_number,
          source_type, source_name, notes, status, transcription_corrected
        ) SELECT ?, (SELECT confirmed_base_text_id FROM import_base_texts WHERE id=?), ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?
        WHERE EXISTS (SELECT 1 FROM import_candidates WHERE id=? AND review_state='Revisada')
      `).bind(...values, candidateId));
  }
  writes.push(db.prepare(`UPDATE import_candidates SET confirmed_question_id=${questionId ? "?" : "(SELECT MAX(id) FROM questions)"}
    WHERE id=? AND review_state='Revisada'`).bind(...(questionId ? [questionId,candidateId] : [candidateId])));
  if (baseCandidateId) writes.push(db.prepare(`UPDATE media_assets SET base_text_id=(SELECT confirmed_base_text_id FROM import_base_texts WHERE id=?),import_base_text_id=NULL,updated_at=CURRENT_TIMESTAMP WHERE import_base_text_id=? AND (SELECT confirmed_base_text_id FROM import_base_texts WHERE id=?) IS NOT NULL`).bind(baseCandidateId,baseCandidateId,baseCandidateId));
  writes.push(db.prepare(`UPDATE media_assets SET question_id=(SELECT confirmed_question_id FROM import_candidates WHERE id=?),candidate_id=NULL,updated_at=CURRENT_TIMESTAMP WHERE candidate_id=? AND (SELECT confirmed_question_id FROM import_candidates WHERE id=?) IS NOT NULL`).bind(candidateId,candidateId,candidateId));
  writes.push(db.prepare(`INSERT INTO question_options (question_id,label,content,position)
    SELECT c.confirmed_question_id,o.label,o.content,o.position FROM import_candidates c
    JOIN import_candidate_options o ON o.candidate_id=c.id WHERE c.id=? AND c.review_state='Revisada'`).bind(candidateId));
  writes.push(db.prepare(`UPDATE import_candidates SET review_state='Importada',updated_at=CURRENT_TIMESTAMP
    WHERE id=? AND review_state='Revisada'`).bind(candidateId));
  await db.batch(writes);
  const saved = await db.prepare("SELECT confirmed_question_id FROM import_candidates WHERE id=?").bind(candidateId).first<{confirmed_question_id:number}>();
  return { id: candidateId, state: "Importada", questionId:saved?.confirmed_question_id };
}

export async function GET(_: NextRequest, context: RouteContext) {
  try {
    const { id: rawId } = await context.params;
    const detail = await getImportById(Number(rawId));
    if (!detail) return NextResponse.json({ error: "Importação não encontrada." }, { status: 404 });
    return NextResponse.json({ import: detail });
  } catch (error) {
    console.error("import_load_failed", error);
    return NextResponse.json({ error: "Não foi possível carregar a revisão." }, { status: 503 });
  }
}

export async function PATCH(request: NextRequest, context: RouteContext) {
  try {
    await ensureDefaultDisciplines();
    const { id: rawId } = await context.params;
    const importId = Number(rawId);
    const current = await getImportById(importId);
    if (!current) return NextResponse.json({ error: "Importação não encontrada." }, { status: 404 });
    const body = (await request.json()) as {
      action?: unknown;
      text?: unknown;
      candidateIds?: unknown;
    };
    const action = String(body.action || "");
    const db = getD1();

    if (action === "cancel") {
      const confirmed = current.candidates.filter((candidate) => candidate.reviewState === "Importada").length;
      if (!confirmed) {
        await removeImportMedia(importId);
        await db.prepare("DELETE FROM imports WHERE id = ?").bind(importId).run();
        return NextResponse.json({ import: null, removed: true });
      }
      await removeImportMedia(importId);
      await db.batch([
        db.prepare("DELETE FROM import_candidates WHERE import_id = ? AND review_state <> 'Importada'").bind(importId),
        db.prepare("DELETE FROM import_base_texts WHERE import_id = ? AND confirmed_base_text_id IS NULL").bind(importId),
        db.prepare("UPDATE imports SET status='Efetivada', is_finalized=1, finalized_at=CURRENT_TIMESTAMP, updated_at=CURRENT_TIMESTAMP, last_activity_at=CURRENT_TIMESTAMP WHERE id=?").bind(importId),
      ]);
      return NextResponse.json({ import: await getImportById(importId), removed: false });
    }

    if (action === "apply-answer-key") {
      const text = clean(body.text);
      if (!text) return NextResponse.json({ error: "Cole o gabarito antes de relacionar." }, { status: 400 });
      const answers = parseStandaloneAnswerKey(text);
      if (!answers.size) return NextResponse.json({ error: "Nenhuma resposta reconhecida no gabarito." }, { status: 400 });
      const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
      const hash = [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
      const keyWrites:D1PreparedStatement[] = [db
        .prepare(`
          INSERT INTO imports (
            parent_import_id, original_name, file_type, source_kind, size,
            content_hash, status, detected_question_count, extracted_text, normalized_text
          ) VALUES (?, ?, 'text/plain', 'Gabarito', ?, ?, 'Importado', ?, ?, ?)
        `)
        .bind(
          importId,
          `Gabarito — ${current.originalName}`,
          new TextEncoder().encode(text).length,
          hash,
          answers.size,
          text,
          text,
        )];
      let matched = 0;
      for (const [number, answer] of answers) {
        const candidate = current.candidates.find(
          (entry) => Number(entry.detectedNumber) === number && entry.reviewState !== "Importada",
        );
        if (!candidate || !["Pendente","Revisada"].includes(candidate.reviewState)) continue;
        if (answer !== "ANULADA" && !candidate.options.some((option)=>option.label===answer)) continue;
        matched += 1;
        const warnings = candidate.warnings.filter((warning) => !warning.includes("Gabarito não identificado"));
        keyWrites.push(db
          .prepare(`
            UPDATE import_candidates SET answer_key = ?, warnings = ?,
              status = CASE WHEN ? = 'ANULADA' THEN 'Anulada' ELSE status END, review_state='Pendente',
              updated_at = CURRENT_TIMESTAMP WHERE id = ?
          `)
          .bind(answer, JSON.stringify(warnings), answer, candidate.id));
      }
      await db.batch(keyWrites);
      await refreshImportStatus(importId);
      return NextResponse.json({ import: await getImportById(importId), matched });
    }

    if (action === "confirm") {
      if (current.status === "Cancelada") {
        return NextResponse.json({ error: "Esta importação foi cancelada." }, { status: 409 });
      }
      const requested = Array.isArray(body.candidateIds)
        ? body.candidateIds.map(Number).filter(Boolean)
        : [];
      const ids = [...new Set(requested)];
      if (ids.length > IMPORT_BATCH_SIZE) return NextResponse.json({error:`Confirme no máximo ${IMPORT_BATCH_SIZE} candidatas por requisição.`},{status:400});
      if (!ids.length || ids.some((id)=>!current.candidates.some((candidate)=>candidate.id===id))) {
        return NextResponse.json({ error: "Selecione questões desta importação para confirmar. Nenhuma foi alterada." }, { status: 400 });
      }
      const results: Array<{id:number;state?:string;questionId?:number;reason?:string}> = [];
      for (const candidateId of ids) {
        const candidate=current.candidates.find((row)=>row.id===candidateId);
        if(candidate?.reviewState==="Importada" || candidate?.reviewState==="Descartada"){
          results.push({id:candidateId,state:candidate.reviewState,questionId:candidate.confirmedQuestionId??undefined});
          continue;
        }
        if(candidate?.reviewState!=="Revisada"){
          results.push({id:candidateId,reason:"Salve a revisão e resolva as pendências antes de confirmar."});
          continue;
        }
        try { results.push(await confirmCandidate(candidateId)); }
        catch (error) {
          console.error("import_candidate_confirm_failed",{requestId:request.headers?.get("x-banco-request-id")||"unknown",candidateId,error});
          const reason = error instanceof ImportReviewError ? error.message : "Falha ao gravar a próxima questão.";
          results.push({id:candidateId,reason});
        }
      }
      await refreshImportStatus(importId);
      const imported=results.filter((item)=>item.state==="Importada"||item.state==="Descartada").length;
      const failed=results.filter((item)=>item.reason);
      return NextResponse.json({ import: await getImportById(importId), results,
        ...(failed.length&&!imported?{error:`${imported} de ${ids.length} selecionadas processadas. ${failed[0].reason}`}:{}),
      },{status:failed.length&&!imported?409:200});
    }

    return NextResponse.json({ error: "Ação de importação inválida." }, { status: 400 });
  } catch (error) {
    console.error("import_update_failed", error);
    return NextResponse.json(
      { error: error instanceof ImportReviewError ? error.message : "Não foi possível atualizar a importação. Reabra a revisão para conferir o estado salvo antes de tentar novamente." },
      { status: 500 },
    );
  }
}
