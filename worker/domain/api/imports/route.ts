import { NextRequest, NextResponse } from "next/server";
import { ensureDefaultDisciplines } from "@/db/defaults";
import { getD1 } from "@/db";
import { parseImportText, normalizeComparableText, ImportFormatError } from "@/lib/import-parser";
import { getImportById, listImports } from "@/lib/server/imports";
import { normalizeEntityName } from "@/lib/entities";
import { MAX_IMPORT_DOCUMENTS, MAX_STAGED_QUESTIONS } from "@/lib/import-batch";

export const dynamic = "force-dynamic";

type ImportInput = {
  name?: string;
  type?: string;
  size?: number;
  hash?: string;
  text?: string;
  notes?: string;
  hasVisual?: boolean;
};

function tokenSimilarity(left: string, right: string) {
  const leftTokens = new Set(left.split(" ").filter(Boolean));
  const rightTokens = new Set(right.split(" ").filter(Boolean));
  if (leftTokens.size < 5 || rightTokens.size < 5) return 0;
  let intersection = 0;
  for (const token of leftTokens) if (rightTokens.has(token)) intersection += 1;
  return intersection / (leftTokens.size + rightTokens.size - intersection);
}

async function contentHash(text: string) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

export async function GET() {
  try {
    return NextResponse.json({ imports: await listImports() });
  } catch (error) {
    console.error("imports_load_failed", error);
    return NextResponse.json(
      { error: "Não foi possível carregar as importações." },
      { status: 503 },
    );
  }
}

export async function POST(request: NextRequest) {
  try {
    await ensureDefaultDisciplines();
    const body = (await request.json()) as { items?: unknown };
    const items = Array.isArray(body.items) ? (body.items as ImportInput[]) : [];
    if (items.length > MAX_IMPORT_DOCUMENTS) return NextResponse.json({error:"Envie no máximo 10 documentos por vez. Nenhum documento deste lote foi processado."},{status:400});
    if (!items.length) {
      return NextResponse.json(
        { error: "Envie pelo menos um arquivo ou um texto para importar." },
        { status: 400 },
      );
    }
    // Validate the complete batch before writing staging records.
    const parsedItems = items.map((item) => parseImportText(typeof item.text === "string" ? item.text : ""));
    const stagedQuestions = parsedItems.reduce((total, parsed) => total + parsed.candidates.length, 0);
    if (stagedQuestions > MAX_STAGED_QUESTIONS) {
      return NextResponse.json({ error: `Este lote tem ${stagedQuestions} questões; envie no máximo ${MAX_STAGED_QUESTIONS} por vez. Divida o arquivo e importe as partes separadamente. Nenhum documento deste lote foi processado.` }, { status: 400 });
    }

    const db = getD1();
    const [disciplineResponse, topicResponse, subtopicResponse, catalogResponse, questionResponse] = await db.batch([
      db.prepare("SELECT id, name, normalized_name FROM disciplines ORDER BY name"),
      db.prepare("SELECT id, discipline_id, name, normalized_name FROM topics ORDER BY name"),
      db.prepare("SELECT id, topic_id, name, normalized_name FROM subtopics ORDER BY name"),
      db.prepare("SELECT id, kind, name, normalized_name FROM catalog_entities ORDER BY kind, name"),
      db.prepare("SELECT id, statement, original_number, board, year, role FROM questions LIMIT 10000"),
    ]);
    const disciplines = (disciplineResponse.results ?? []) as Array<{ id: number; name: string; normalized_name:string }>;
    const topics = (topicResponse.results ?? []) as Array<{id:number;discipline_id:number;name:string;normalized_name:string}>;
    const subtopics = (subtopicResponse.results ?? []) as Array<{id:number;topic_id:number;name:string;normalized_name:string}>;
    const catalogs = (catalogResponse.results ?? []) as Array<{id:number;kind:string;name:string;normalized_name:string}>;
    const questions = (questionResponse.results ?? []) as Array<{
      id: number;
      statement: string;
      original_number: string | null;
      board: string | null;
      year: number | null;
      role: string | null;
    }>;
    const normalizedQuestions = questions.map((question) => ({
      ...question,
      normalized: normalizeComparableText(question.statement),
    }));
    const createdIds: number[] = [];

    for (const [itemIndex, item] of items.entries()) {
      const text = typeof item.text === "string" ? item.text.trim() : "";
      const name = item.name?.trim() || `Texto colado ${itemIndex + 1}`;
      const type = item.type?.trim() || "text/plain";
      const hash = item.hash?.trim() || (text ? await contentHash(text) : null);
      const importRow = [
        name,
        type,
        item.name ? "Arquivo" : "Texto colado",
        Number(item.size) || new TextEncoder().encode(text).length,
        hash,
        item.notes?.trim() || null,
        text || null,
        item.hasVisual ? 1 : 0,
      ];
      const insertImport = (status: string, normalizedText: string | null, detected: number, errorMessage: string | null) => db
        .prepare(`
          INSERT INTO imports (
            original_name, file_type, source_kind, size, content_hash,
            status, notes, extracted_text, visual_review_required,
            normalized_text, detected_question_count, error_message,
            progress_processed, progress_total, last_activity_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
        `)
        .bind(importRow[0], importRow[1], importRow[2], importRow[3], importRow[4], status, importRow[5], importRow[6], importRow[7], normalizedText, detected, errorMessage, detected, detected);

      if (!text) {
        const [, created] = await db.batch<{ id: number }>([
          insertImport("Revisão necessária", null, 0, "Nenhum texto pôde ser extraído. O documento pode estar escaneado e precisa de OCR/revisão manual."),
          db.prepare("SELECT MAX(id) AS id FROM imports"),
        ]);
        createdIds.push(Number(created.results?.[0]?.id));
        continue;
      }

      const parsed = parsedItems[itemIndex];
      let requiresReview = parsed.warnings.length > 0;
      // The whole document is one D1 batch, which D1 runs as a single transaction: either every row
      // below is written or none is. Inside it, the new import is the newest row of imports, and each
      // candidate is the newest row of its import when its options are written, so MAX(id) finds both.
      // (last_insert_rowid() cannot be used: it changes with every inserted row, options included.)
      const importId = "(SELECT MAX(id) FROM imports)";
      const statements: D1PreparedStatement[] = [];
      const baseKeys = parsed.baseTexts.map((baseText) => baseText.key);
      for (const baseText of parsed.baseTexts) {
        statements.push(db
          .prepare(`INSERT INTO import_base_texts (import_id, title, content, question_range) VALUES (${importId}, ?, ?, ?)`)
          .bind(baseText.title, baseText.content, baseText.questionRange));
      }
      let optionCount = 0;
      for (const candidate of parsed.candidates) {
        const normalized = normalizeComparableText(candidate.statement);
        const duplicates = normalizedQuestions
          .filter((question) => {
            if (question.normalized === normalized) return true;
            const metadataMatch =
              candidate.detectedNumber && candidate.board && candidate.year &&
              question.original_number === candidate.detectedNumber &&
              (!candidate.board || question.board === candidate.board) &&
              (!candidate.year || Number(question.year) === candidate.year) &&
              (!candidate.role || question.role === candidate.role);
            return metadataMatch || tokenSimilarity(normalized, question.normalized) >= 0.92;
          })
          .map((question) => Number(question.id))
          .slice(0, 10);
        const warnings = [...candidate.warnings];
        if (duplicates.length) warnings.push("Possível duplicata encontrada no banco.");
        if (candidate.classificationReviewRequired) {
          warnings.push("Classificação automática requer revisão.");
        }
        if (warnings.length) requiresReview = true;
        const missingEntities: Array<{kind:string;value:string;normalized:string}> = [];
        const discipline = candidate.suggestedDiscipline ? disciplines.find((entry) => entry.normalized_name === normalizeEntityName(candidate.suggestedDiscipline!)) : undefined;
        if (candidate.explicitDiscipline && !discipline) missingEntities.push({kind:"discipline",value:candidate.explicitDiscipline,normalized:normalizeEntityName(candidate.explicitDiscipline)});
        const topic = candidate.suggestedTopic && discipline ? topics.find((entry)=>entry.discipline_id===discipline.id&&entry.normalized_name===normalizeEntityName(candidate.suggestedTopic!)) : undefined;
        if (candidate.explicitTopic && !topic) missingEntities.push({kind:"topic",value:candidate.explicitTopic,normalized:normalizeEntityName(candidate.explicitTopic)});
        const subtopic = candidate.suggestedSubtopic && topic ? subtopics.find((entry)=>entry.topic_id===topic.id&&entry.normalized_name===normalizeEntityName(candidate.suggestedSubtopic!)) : undefined;
        if (candidate.explicitSubtopic && !subtopic) missingEntities.push({kind:"subtopic",value:candidate.explicitSubtopic,normalized:normalizeEntityName(candidate.explicitSubtopic)});
        const catalog = (kind:string,value:string|null) => value ? catalogs.find((entry)=>entry.kind===kind&&entry.normalized_name===normalizeEntityName(value)) : undefined;
        const board = catalog("board",candidate.board); const organization=catalog("organization",candidate.organization);
        const contest=catalog("contest",candidate.contest); const role=catalog("role",candidate.role); const difficulty=catalog("difficulty",candidate.difficulty);
        for (const [kind,value,found] of [["board",candidate.board,board],["organization",candidate.organization,organization],["contest",candidate.contest,contest],["role",candidate.role,role],["difficulty",candidate.difficulty,difficulty]] as const) {
          if (value&&!found) missingEntities.push({kind,value,normalized:normalizeEntityName(value)});
        }
        if (missingEntities.length) { warnings.push("Há entidades explícitas ainda não cadastradas. Use Criar e vincular."); requiresReview=true; }
        if (candidate.conflicts.length) requiresReview=true;
        const baseIndex = candidate.baseTextKey ? baseKeys.indexOf(candidate.baseTextKey) : -1;
        statements.push(db
          .prepare(`
            INSERT INTO import_candidates (
              import_id, base_text_candidate_id, detected_number, raw_text,
              statement, answer_key, comment, comment_origin,
              comment_review_status, discipline_id, topic_name, topic_id, subtopic, subtopic_id,
              classification_method, classification_confidence,
              classification_review_required, board, board_id, organization, organization_id, contest, contest_id,
              role, role_id, difficulty, difficulty_id, status, year, confidence, warnings,
              metadata_json, conflicts_json, missing_entities_json, visual_review_required,
              duplicate_question_ids, source_type, review_state
            ) VALUES (
              ${importId},
              CASE WHEN ? < 0 THEN NULL ELSE (SELECT id FROM import_base_texts WHERE import_id = ${importId} ORDER BY id LIMIT 1 OFFSET ?) END,
              ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Pendente'
            )
          `)
          .bind(
            baseIndex,
            Math.max(baseIndex, 0),
            candidate.detectedNumber,
            candidate.rawText,
            candidate.statement,
            candidate.answerKey,
            candidate.comment,
            candidate.commentOrigin,
            candidate.commentReviewStatus,
            discipline?.id ?? null,
            candidate.suggestedTopic,
            topic?.id ?? null,
            candidate.suggestedSubtopic,
            subtopic?.id ?? null,
            candidate.classificationMethod,
            candidate.classificationConfidence,
            candidate.classificationReviewRequired ? 1 : 0,
            candidate.board,
            board?.id ?? null,
            candidate.organization,
            organization?.id ?? null,
            candidate.contest,
            contest?.id ?? null,
            candidate.role,
            role?.id ?? null,
            candidate.difficulty,
            difficulty?.id ?? null,
            candidate.status || (candidate.answerKey ? "Ativa" : "Sem gabarito"),
            candidate.year,
            candidate.confidence,
            JSON.stringify(warnings),
            JSON.stringify(candidate.metadata),
            JSON.stringify(candidate.conflicts),
            JSON.stringify(missingEntities),
            item.hasVisual ? 1 : 0,
            JSON.stringify(duplicates),
            candidate.sourceType || "Material externo",
          ));
        if (candidate.options.length) {
          optionCount += candidate.options.length;
          statements.push(db
            .prepare(`
              INSERT INTO import_candidate_options (candidate_id, label, content, position)
              SELECT (SELECT MAX(id) FROM import_candidates WHERE import_id = ${importId}),
                json_extract(value, '$.label'), json_extract(value, '$.content'), json_extract(value, '$.position')
              FROM json_each(?) ORDER BY key
            `)
            .bind(JSON.stringify(candidate.options.map(({ label, content, position }) => ({ label, content, position })))));
        }
      }
      const status = !parsed.candidates.length || requiresReview ? "Revisão necessária" : "Pronto para importar";

      try {
        const results = await db.batch<Record<string, unknown>>([
          insertImport(status, parsed.normalizedText, parsed.candidates.length, parsed.candidates.length ? null : parsed.warnings.join(" ")),
          ...statements,
          db.prepare(`
            SELECT ${importId} AS id,
              (SELECT COUNT(*) FROM import_base_texts WHERE import_id = ${importId}) AS baseTexts,
              (SELECT COUNT(*) FROM import_candidates WHERE import_id = ${importId}) AS candidates,
              (SELECT COUNT(*) FROM import_candidate_options o JOIN import_candidates c ON c.id = o.candidate_id WHERE c.import_id = ${importId}) AS options
          `),
        ]);
        const written = results.at(-1)?.results?.[0] ?? {};
        const createdId = Number(written.id);
        createdIds.push(createdId);
        if (Number(written.baseTexts) !== parsed.baseTexts.length || Number(written.candidates) !== parsed.candidates.length || Number(written.options) !== optionCount) {
          // Integrity check of the batch above: never leave a partial staging behind.
          console.error("import_staging_mismatch", { importId: createdId, written, expected: { baseTexts: parsed.baseTexts.length, candidates: parsed.candidates.length, options: optionCount } });
          await db.batch([
            db.prepare("DELETE FROM import_candidates WHERE import_id = ?").bind(createdId),
            db.prepare("DELETE FROM import_base_texts WHERE import_id = ?").bind(createdId),
            db.prepare("UPDATE imports SET status = 'Falhou', error_message = ?, detected_question_count = 0, progress_processed = 0, progress_total = 0, updated_at = CURRENT_TIMESTAMP WHERE id = ?")
              .bind("Falha ao analisar o conteúdo. O arquivo e o texto extraído foram preservados.", createdId),
          ]);
        }
      } catch (error) {
        // The batch rolled back as a whole; keep the file and its text as a failed import.
        console.error("import_parse_failed", error);
        const [, created] = await db.batch<{ id: number }>([
          insertImport("Falhou", null, 0, "Falha ao analisar o conteúdo. O arquivo e o texto extraído foram preservados."),
          db.prepare("SELECT MAX(id) AS id FROM imports"),
        ]);
        createdIds.push(Number(created.results?.[0]?.id));
      }
    }

    const imports = (
      await Promise.all(createdIds.map((id) => getImportById(id)))
    ).filter(Boolean);
    return NextResponse.json({ imports }, { status: 201 });
  } catch (error) {
    if (error instanceof ImportFormatError) return NextResponse.json({error:error.message},{status:400});
    console.error("imports_create_failed", error);
    return NextResponse.json(
      { error: "Não foi possível preparar a importação. Nenhuma questão foi adicionada ao banco definitivo." },
      { status: 500 },
    );
  }
}
