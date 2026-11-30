import { NextRequest, NextResponse } from "next/server";
import { ensureDefaultDisciplines } from "@/db/defaults";
import { getD1 } from "@/db";
import { parseImportText, normalizeComparableText, ImportFormatError } from "@/lib/import-parser";
import { getImportById, listImports } from "@/lib/server/imports";
import { normalizeEntityName } from "@/lib/entities";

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
    if (items.length > 10) return NextResponse.json({error:"Envie no máximo 10 documentos por vez. Nenhum documento deste lote foi processado."},{status:400});
    if (!items.length) {
      return NextResponse.json(
        { error: "Envie pelo menos um arquivo ou um texto para importar." },
        { status: 400 },
      );
    }
    // Validate the complete batch before writing staging records.
    const parsedItems = items.map((item) => parseImportText(typeof item.text === "string" ? item.text : ""));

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
      const inserted = await db
        .prepare(`
          INSERT INTO imports (
            original_name, file_type, source_kind, size, content_hash,
            status, notes, extracted_text, visual_review_required,
            progress_processed, progress_total, last_activity_at
          ) VALUES (?, ?, ?, ?, ?, 'Processando', ?, ?, ?, 0, 0, CURRENT_TIMESTAMP)
          RETURNING id
        `)
        .bind(
          name,
          type,
          item.name ? "Arquivo" : "Texto colado",
          Number(item.size) || new TextEncoder().encode(text).length,
          hash,
          item.notes?.trim() || null,
          text || null,
          item.hasVisual ? 1 : 0,
        )
        .first<{ id: number }>();
      if (!inserted) continue;
      const importId = Number(inserted.id);
      createdIds.push(importId);

      if (!text) {
        await db
          .prepare(`
            UPDATE imports SET status = 'Revisão necessária',
              error_message = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?
          `)
          .bind(
            "Nenhum texto pôde ser extraído. O documento pode estar escaneado e precisa de OCR/revisão manual.",
            importId,
          )
          .run();
        continue;
      }

      try {
        const parsed = parsedItems[itemIndex];
        await db.prepare("UPDATE imports SET progress_total=?, last_activity_at=CURRENT_TIMESTAMP WHERE id=?").bind(parsed.candidates.length, importId).run();
        const baseIds = new Map<string, number>();
        for (const baseText of parsed.baseTexts) {
          const baseInserted = await db
            .prepare(`
              INSERT INTO import_base_texts (import_id, title, content, question_range)
              VALUES (?, ?, ?, ?) RETURNING id
            `)
            .bind(importId, baseText.title, baseText.content, baseText.questionRange)
            .first<{ id: number }>();
          if (baseInserted) baseIds.set(baseText.key, Number(baseInserted.id));
        }

        let requiresReview = parsed.warnings.length > 0;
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
          const candidateInserted = await db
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
              ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Pendente')
              RETURNING id
            `)
            .bind(
              importId,
              candidate.baseTextKey ? baseIds.get(candidate.baseTextKey) ?? null : null,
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
            )
            .first<{ id: number }>();
          if (candidateInserted && candidate.options.length) {
            await db.batch(
              candidate.options.map((option) =>
                db
                  .prepare(`
                    INSERT INTO import_candidate_options (candidate_id, label, content, position)
                    VALUES (?, ?, ?, ?)
                  `)
                  .bind(candidateInserted.id, option.label, option.content, option.position),
              ),
            );
          }
          await db.prepare("UPDATE imports SET progress_processed=progress_processed+1,last_activity_at=CURRENT_TIMESTAMP WHERE id=?").bind(importId).run();
        }

        const status = !parsed.candidates.length
          ? "Revisão necessária"
          : requiresReview
            ? "Revisão necessária"
            : "Pronto para importar";
        await db
          .prepare(`
            UPDATE imports SET normalized_text = ?, status = ?,
              detected_question_count = ?, error_message = ?, updated_at = CURRENT_TIMESTAMP,
              last_activity_at=CURRENT_TIMESTAMP
            WHERE id = ?
          `)
          .bind(
            parsed.normalizedText,
            status,
            parsed.candidates.length,
            parsed.candidates.length ? null : parsed.warnings.join(" "),
            importId,
          )
          .run();
      } catch (error) {
        console.error("import_parse_failed", error);
        await db
          .prepare(`
            UPDATE imports SET status = 'Falhou', error_message = ?, updated_at = CURRENT_TIMESTAMP
            WHERE id = ?
          `)
          .bind("Falha ao analisar o conteúdo. O arquivo e o texto extraído foram preservados.", importId)
          .run();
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
