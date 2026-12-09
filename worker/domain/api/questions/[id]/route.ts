import { questionMetadataError, questionOptionsError } from "@/lib/question-validation";
import { CLASSIFICATION_CONFIDENCES, CLASSIFICATION_METHODS, COMMENT_ORIGINS, COMMENT_REVIEW_STATUSES } from "@/lib/canonical-values";
import { NextRequest, NextResponse } from "next/server";
import { parseQuestionYear } from "@/lib/year";
import { getD1 } from "@/db";
import { questionImpact, permanentlyDeleteQuestions } from "@/lib/server/deletion";
import {
  questionHierarchyError,
  getQuestionById,
} from "@/lib/server/questions";
import type { NormalizedOption, QuestionOption } from "@/lib/types";
import { answerKeyRegradeStatements, effectiveAnswerKey } from "@/lib/server/answer-regrade";

export const dynamic = "force-dynamic";

const commentOrigins = new Set<string>(COMMENT_ORIGINS);
const commentStatuses = new Set<string>(COMMENT_REVIEW_STATUSES);
const classificationMethods = new Set<string>(CLASSIFICATION_METHODS);
const classificationConfidences = new Set<string>(CLASSIFICATION_CONFIDENCES);

type RouteContext = { params: Promise<{ id: string }> };

function clean(value: unknown) {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

async function catalogValue(kind: string, rawId: unknown, fallback: unknown) {
  const id = Number(rawId || 0);
  if (!id) return { id:null as number|null, name:clean(fallback) };
  const row = await getD1().prepare("SELECT id,name FROM catalog_entities WHERE id=? AND kind=? LIMIT 1").bind(id,kind).first<{id:number;name:string}>();
  return row ? {id:Number(row.id),name:row.name} : {id:null,name:clean(fallback)};
}

export async function GET(request: NextRequest, context: RouteContext) {
  try {
    const { id: rawId } = await context.params;
    const id = Number(rawId);
    if (request.nextUrl.searchParams.get("impact") === "1") {
      const impact = await questionImpact(id);
      return impact ? NextResponse.json({ impact }) : NextResponse.json({ error: "Questão não encontrada." }, { status: 404 });
    }
    const question = id ? await getQuestionById(id) : null;
    if (!question) {
      return NextResponse.json({ error: "Questão não encontrada." }, { status: 404 });
    }
    return NextResponse.json({ question });
  } catch (error) {
    console.error("question_load_failed", error);
    return NextResponse.json(
      { error: "Não foi possível carregar a questão." },
      { status: 503 },
    );
  }
}

export async function PATCH(request: NextRequest, context: RouteContext) {
  try {
    const { id: rawId } = await context.params;
    const id = Number(rawId);
    const current = id ? await getQuestionById(id) : null;
    if (!current) {
      return NextResponse.json({ error: "Questão não encontrada." }, { status: 404 });
    }

    const body = await request.json() as Record<string, unknown>;
    const validationError = questionMetadataError(body) || questionOptionsError(body.options);
    if (validationError) return NextResponse.json({error:validationError},{status:400});
    const year = parseQuestionYear(body.year);
    if (year === undefined) return NextResponse.json({error:"Informe um ano válido com quatro dígitos (AAAA)."},{status:400});
    const statement = clean(body.statement);
    const disciplineId = Number(body.disciplineId);
    const options = Array.isArray(body.options)
      ? body.options
          .map((option: QuestionOption, position: number) => ({
            label: clean(option.label)?.toUpperCase(),
            content: clean(option.content),
            position,
          }))
          .filter(
            (option: { label?: string | null; content?: string | null }) =>
              option.label && option.content,
          ) as NormalizedOption[]
      : [];
    const annulled = clean(body.status) === "Anulada" || clean(body.answerKey)?.toUpperCase() === "ANULADA";
    const answerKey = annulled ? null : clean(body.answerKey)?.toUpperCase() ?? null;
    const requestedCommentOrigin = clean(body.commentOrigin) ?? "Não informada";
    const requestedCommentStatus = clean(body.commentReviewStatus) ?? "Não revisado";
    const commentOrigin = commentOrigins.has(requestedCommentOrigin)
      ? requestedCommentOrigin
      : "Não informada";
    const commentReviewStatus = commentStatuses.has(requestedCommentStatus)
      ? requestedCommentStatus
      : "Não revisado";
    const requestedClassificationMethod = clean(body.classificationMethod) ?? current.classificationMethod;
    const requestedClassificationConfidence = clean(body.classificationConfidence) ?? current.classificationConfidence;
    const classificationMethod = classificationMethods.has(requestedClassificationMethod)
      ? requestedClassificationMethod
      : current.classificationMethod;
    const classificationConfidence = classificationConfidences.has(requestedClassificationConfidence)
      ? requestedClassificationConfidence
      : current.classificationConfidence;

    if (!statement || !disciplineId || options.length < 2) {
      return NextResponse.json(
        { error: "Informe disciplina, enunciado e pelo menos duas alternativas." },
        { status: 400 },
      );
    }
    if (answerKey && !options.some((option: { label: string }) => option.label === answerKey)) {
      return NextResponse.json(
        { error: "O gabarito deve corresponder a uma das alternativas." },
        { status: 400 },
      );
    }

    if (new Set(options.map((option: {label:string})=>option.label)).size !== options.length) {
      return NextResponse.json({error:"As alternativas devem ter rótulos diferentes."},{status:400});
    }
    const db = getD1();
    const contentChanges = [
      ["statement", current.statement, statement],
      ["base_text", current.baseTextContent || "", clean(body.baseTextContent) || ""],
      ["options", JSON.stringify(current.options?.map((option)=>({label:option.label,content:option.content})) || []), JSON.stringify(options.map((option:{label:string;content:string})=>({label:option.label,content:option.content})))],
    ].filter((entry)=>entry[1]!==entry[2]);
    if (current.sourceType === "Oficial" && contentChanges.length && !body.transcriptionCorrectionConfirmed) {
      return NextResponse.json({
        error:"ALTERAÇÃO DE QUESTÃO OFICIAL",
        confirmationRequired:true,
        message:"Você está alterando o conteúdo original de uma questão oficial. Deseja registrar esta alteração como correção de transcrição?",
      }, {status:409});
    }
    const topicId = Number(body.topicId || 0) || null;
    const subtopicId = Number(body.subtopicId || 0) || null;
    if (clean(body.topicName) && !topicId) return NextResponse.json({error:"Selecione o assunto existente ou use Criar e selecionar."},{status:400});
    if (clean(body.subtopic) && !subtopicId) return NextResponse.json({error:"Selecione o subassunto existente ou use Criar e selecionar."},{status:400});
    const hierarchyError=await questionHierarchyError(disciplineId,topicId,subtopicId,current);
    if (hierarchyError) return NextResponse.json({error:hierarchyError},{status:400});
    const subtopicName = subtopicId
      ? (await getD1().prepare("SELECT name FROM subtopics WHERE id=?").bind(subtopicId).first<{name:string}>())?.name ?? null
      : null;
    const [difficulty,board,organization,contest,role] = await Promise.all([
      catalogValue("difficulty",body.difficultyId,body.difficulty||"Média"), catalogValue("board",body.boardId,body.board),
      catalogValue("organization",body.organizationId,body.organization), catalogValue("contest",body.contestId,body.contest), catalogValue("role",body.roleId,body.role),
    ]);
    let baseTextId = current.baseTextId ?? null;
    let baseInsert: D1PreparedStatement | null = null;
    const copiedBaseKeys:string[]=[];
    const mediaCopies:D1PreparedStatement[]=[];
    const baseTextContent = clean(body.baseTextContent);
    const baseTextTitle = clean(body.baseTextTitle);
    const requestedBaseTextId = Number(body.baseTextId || 0) || null;

    if (requestedBaseTextId && requestedBaseTextId !== baseTextId) {
      const existing = await db.prepare("SELECT id FROM base_texts WHERE id=?").bind(requestedBaseTextId).first<{id:number}>();
      if (!existing) return NextResponse.json({error:"Texto-base não encontrado."},{status:400});
      baseTextId = Number(existing.id);
    } else if (requestedBaseTextId && requestedBaseTextId === baseTextId && !baseTextContent) {
      // Same ID without content: keep the current link. Unlinking needs an empty or null baseTextId.
    } else if (baseTextContent) {
      // Copy on edit: another question may use the same original base text.
      if (baseTextContent !== current.baseTextContent || baseTextTitle !== current.baseTextTitle) {
        baseInsert = db.prepare("INSERT INTO base_texts (title,content) VALUES (?,?)").bind(baseTextTitle,baseTextContent);
      }
    } else {
      baseTextId = null;
    }

    const newStatus = annulled ? "Anulada" : clean(body.status) ?? (answerKey ? "Ativa" : "Sem gabarito");
    const nextKey = effectiveAnswerKey(newStatus, answerKey);
    const answerKeyChanged = effectiveAnswerKey(current.status, current.answerKey) !== nextKey;
    const regrade = answerKeyChanged ? await answerKeyRegradeStatements(id, nextKey) : null;

    const updateQuestion = db
      .prepare(`
        UPDATE questions SET
          statement = ?, base_text_id = ${baseInsert ? "(SELECT MAX(id) FROM base_texts)" : "?"}, discipline_id = ?, topic_id = ?,
          subtopic_id = ?, subtopic = ?, classification_method = ?, classification_confidence = ?,
          classification_review_required = ?, answer_key = ?, comment = ?, comment_origin = ?,
          comment_review_status = ?, difficulty = ?, difficulty_id = ?, board = ?, board_id = ?, organization = ?, organization_id = ?,
          contest = ?, contest_id = ?, role = ?, role_id = ?, year = ?,
          original_number = ?, source_type = ?, source_name = ?, notes = ?,
          status = ?, transcription_corrected = ?, updated_at = CURRENT_TIMESTAMP
        WHERE id = ?
      `)
      .bind(
        statement,
        ...(baseInsert ? [] : [baseTextId]),
        disciplineId,
        topicId,
        subtopicId,
        subtopicName,
        classificationMethod,
        classificationConfidence,
        body.classificationReviewRequired ? 1 : 0,
        answerKey,
        clean(body.comment),
        commentOrigin,
        commentReviewStatus,
        difficulty.name ?? "Média", difficulty.id,
        board.name, board.id, organization.name, organization.id,
        contest.name, contest.id, role.name, role.id,
        year,
        clean(body.originalNumber),
        current.sourceType === "Oficial" && contentChanges.length ? "Oficial" : clean(body.sourceType) ?? "Manual",
        clean(body.sourceName),
        clean(body.notes),
        newStatus,
        body.transcriptionCorrected || (current.sourceType === "Oficial" && contentChanges.length) ? 1 : 0,
        id,
      );

    try {
      if(baseInsert && current.baseTextId && current.baseTextImages?.length){
        const {requestMediaObject}=await import("@/lib/server/r2-media");
        const originals=await db.prepare("SELECT object_key AS objectKey,original_name AS originalName,mime_type AS mimeType,size_bytes AS sizeBytes,sort_order AS sortOrder,alt_text AS altText FROM media_assets WHERE base_text_id=? AND state='active' ORDER BY sort_order,id").bind(current.baseTextId).all<{objectKey:string;originalName:string;mimeType:string;sizeBytes:number;sortOrder:number;altText:string}>();
        for(const original of originals.results??[]){
          const object=await requestMediaObject(original.objectKey,"GET");
          if(!object.ok)throw new Error("Não foi possível copiar imagem do texto-base.");
          const ext=original.objectKey.match(/\.(png|jpg|webp)$/)?.[1];
          if(!ext)throw new Error("Formato armazenado inválido.");
          const key=`base-texts/${current.baseTextId}/${crypto.randomUUID()}.${ext}`;
          const written=await requestMediaObject(key,"PUT",await object.arrayBuffer(),original.mimeType);
          if(!written.ok)throw new Error("Não foi possível copiar imagem do texto-base.");
          copiedBaseKeys.push(key);
          mediaCopies.push(db.prepare("INSERT INTO media_assets (base_text_id,object_key,original_name,mime_type,size_bytes,sort_order,alt_text) VALUES ((SELECT MAX(id) FROM base_texts),?,?,?,?,?,?)").bind(key,original.originalName,original.mimeType,original.sizeBytes,original.sortOrder,original.altText));
        }
      }
      await db.batch([
        ...(baseInsert ? [baseInsert] : []),
        updateQuestion,
        db.prepare("DELETE FROM question_options WHERE question_id = ?").bind(id),
        // One statement for up to 26 options: D1 Free limits queries per invocation.
        db.prepare("INSERT INTO question_options (question_id, label, content, position) SELECT ?, json_extract(value,'$.label'), json_extract(value,'$.content'), json_extract(value,'$.position') FROM json_each(?) ORDER BY key")
          .bind(id, JSON.stringify(options.map((option: { label: string; content: string; position: number }) => ({ label: option.label, content: option.content, position: option.position })))),
        ...(regrade?.statements ?? []),
        ...mediaCopies,
        ...(current.sourceType === "Oficial" && contentChanges.length
          ? contentChanges.map(([field,oldValue,newValue])=>db.prepare("INSERT INTO question_transcription_audits (question_id,field,old_value,new_value) VALUES (?,?,?,?)").bind(id,field,oldValue,newValue))
          : []),
      ]);
    } catch {
      if(copiedBaseKeys.length){
        const {requestMediaObject}=await import("@/lib/server/r2-media");
        for(const key of copiedBaseKeys){try{await requestMediaObject(key,"DELETE");}catch{console.error("base_media_copy_cleanup_failed");}}
      }
      return NextResponse.json({error:"A alteração não foi concluída. Confira o texto-base e as imagens; tente novamente."},{status:500});
    }

    return NextResponse.json({
      question: await getQuestionById(id),
      answerKeyChanged,
      recalculatedAttempts: regrade?.attempts ?? 0,
      recalculatedSimulations: regrade?.simulations ?? 0,
    });
  } catch (error) {
    console.error("question_update_failed", error);
    return NextResponse.json(
      { error: "Não foi possível atualizar a questão." },
      { status: 500 },
    );
  }
}

export async function DELETE(request: NextRequest, context: RouteContext) {
  try {
    const { id: rawId } = await context.params;
    const id = Number(rawId);
    if (!id) {
      return NextResponse.json({ error: "Questão inválida." }, { status: 400 });
    }
    const impact=await questionImpact(id);
    if (!impact) return NextResponse.json({error:"Questão não encontrada."},{status:404});
    if (impact.requiresPermanent && request.nextUrl.searchParams.get("permanent") !== "1") {
      return NextResponse.json(
        { error: "A questão possui histórico. Consulte os relacionamentos antes de confirmar a exclusão permanente.", impact },
        { status: 409 },
      );
    }
    await permanentlyDeleteQuestions([id]);
    const count = (label: string) => impact.dependencies.find((entry) => entry.label === label)?.count ?? 0;
    return NextResponse.json({
      ok: true,
      id,
      deletedAttempts: count("Tentativas"),
      removedFromSimulations: count("Vínculos de simulado"),
      removedImages: count("Imagens"),
      message: `Questão #${id} excluída permanentemente.`,
    });
  } catch (error) {
    console.error("question_delete_failed", error);
    return NextResponse.json(
      { error: "A exclusão não foi concluída. Se havia imagens, alguma remoção pode ter sido realizada; consulte os relacionamentos e tente novamente." },
      { status: 500 },
    );
  }
}
