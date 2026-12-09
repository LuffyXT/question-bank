import { questionMetadataError, questionOptionsError } from "@/lib/question-validation";
import { CLASSIFICATION_CONFIDENCES, CLASSIFICATION_METHODS, COMMENT_ORIGINS, COMMENT_REVIEW_STATUSES } from "@/lib/canonical-values";
import { NextRequest, NextResponse } from "next/server";
import { attachQuestionImages } from "@/lib/server/media";
import { ensureDefaultDisciplines } from "@/db/defaults";
import { getD1 } from "@/db";
import {
  questionHierarchyError,
  getQuestionById,
  mapQuestion,
  questionSelect,
} from "@/lib/server/questions";
import type { NormalizedOption, QuestionOption } from "@/lib/types";
import { balancedCounts, selectedIds } from "@/lib/study-selection";
import { parseQuestionYear } from "@/lib/year";
import { questionSearchCondition } from "@/lib/server/question-search";
import { parseAttemptHistory } from "@/lib/attempt-history";

// Same aliases as questionSelect: the search uses q, t (topic) and bt (passage).
const QUESTION_FROM = "FROM questions q JOIN disciplines d ON d.id=q.discipline_id LEFT JOIN topics t ON t.id=q.topic_id LEFT JOIN base_texts bt ON bt.id=q.base_text_id";

export const dynamic = "force-dynamic";

const commentOrigins = new Set<string>(COMMENT_ORIGINS);
const commentStatuses = new Set<string>(COMMENT_REVIEW_STATUSES);
const classificationMethods = new Set<string>(CLASSIFICATION_METHODS);
const classificationConfidences = new Set<string>(CLASSIFICATION_CONFIDENCES);

function clean(value: unknown) {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

async function catalogValue(kind: string, rawId: unknown, fallback: unknown) {
  const id = Number(rawId || 0);
  if (!id) return { id: null, name: clean(fallback) };
  const row = await getD1().prepare("SELECT id,name FROM catalog_entities WHERE id=? AND kind=? LIMIT 1").bind(id,kind).first<{id:number;name:string}>();
  return row ? { id:Number(row.id), name:row.name } : { id:null, name:clean(fallback) };
}

export async function GET(request: NextRequest) {
  try {
    await ensureDefaultDisciplines();
    const params = request.nextUrl.searchParams;
    const db = getD1();
    const conditions: string[] = [];
    const bindings: Array<string | number> = [];
    const history = parseAttemptHistory(params.get("history"));
    if (!history) return NextResponse.json({ error: "Filtro de histórico inválido." }, { status: 400 });
    const search = questionSearchCondition(params.get("q"));
    const disciplineId = Number(params.get("disciplineId") || 0);
    const topicId = Number(params.get("topicId") || 0);
    const subtopicId = Number(params.get("subtopicId") || 0);
    const multi = ["disciplineIds", "topicIds", "subtopicIds"].some((key) => params.has(key));
    const idsFor = (key: string) => selectedIds(params.getAll(key));
    const disciplineIds = multi ? idsFor("disciplineIds") : [];
    const topicIds = multi ? idsFor("topicIds") : [];
    const subtopicIds = multi ? idsFor("subtopicIds") : [];
    const boardIds=idsFor("boardIds"), organizationIds=idsFor("organizationIds"), contestIds=idsFor("contestIds"), roleIds=idsFor("roleIds"), difficultyIds=idsFor("difficultyIds"), years=idsFor("years");
    if(!boardIds||!organizationIds||!contestIds||!roleIds||!difficultyIds||!years||years.some((year)=>year<1000||year>9999))return NextResponse.json({error:"Filtros de catálogo inválidos."},{status:400});
    const catalogFilters=[["board","board_id",boardIds],["organization","organization_id",organizationIds],["contest","contest_id",contestIds],["role","role_id",roleIds],["difficulty","difficulty_id",difficultyIds]] as const;
    // One query per catalog kind (not per ID): up to 100 IDs in each of the five filters would not fit
    // D1's per-invocation query limit.
    for(const [kind,,ids] of catalogFilters){
      if(ids.length && Number((await db.prepare("SELECT COUNT(*) AS n FROM catalog_entities WHERE kind=? AND active=1 AND id IN (SELECT value FROM json_each(?))").bind(kind,JSON.stringify(ids)).first<{n:number}>())?.n)!==ids.length)
        return NextResponse.json({error:"Um filtro de catálogo está inativo ou não existe."},{status:400});
    }
    if (!disciplineIds || !topicIds || !subtopicIds || (multi && (disciplineId || topicId || subtopicId)))
      return NextResponse.json({error:"Filtros de disciplinas inválidos."},{status:400});
    if (multi) {
      for (const id of disciplineIds) {
        if (!await db.prepare("SELECT id FROM disciplines WHERE id=? AND active=1").bind(id).first())
          return NextResponse.json({error:"Uma disciplina selecionada está inativa ou não existe."},{status:400});
      }
      for (const id of topicIds) {
        const parent = await db.prepare("SELECT discipline_id AS disciplineId FROM topics WHERE id=? AND active=1").bind(id).first<{disciplineId:number}>();
        if (!parent || (disciplineIds.length && !disciplineIds.includes(Number(parent.disciplineId))))
          return NextResponse.json({error:"Um assunto não pertence às disciplinas selecionadas."},{status:400});
      }
      for (const id of subtopicIds) {
        const parent = await db.prepare("SELECT s.topic_id AS topicId,t.discipline_id AS disciplineId FROM subtopics s JOIN topics t ON t.id=s.topic_id WHERE s.id=? AND s.active=1 AND t.active=1").bind(id).first<{topicId:number;disciplineId:number}>();
        if (!parent || (disciplineIds.length && !disciplineIds.includes(Number(parent.disciplineId))) || (topicIds.length && !topicIds.includes(Number(parent.topicId))))
          return NextResponse.json({error:"Um subassunto não pertence aos filtros selecionados."},{status:400});
      }
    }
    const status = clean(params.get("status"));
    const sourceType = clean(params.get("sourceType"));
    const commentFilter = clean(params.get("comment"));
    const random = params.get("random") === "1";
    const review = params.get("review") === "1";
    const includedIds = (params.get("ids") || "")
      .split(",")
      .map((value) => Number(value))
      .filter((value) => Number.isInteger(value) && value > 0)
      .slice(0, 250);
    const excludedIds = (params.get("exclude") || "")
      .split(",")
      .map((value) => Number(value))
      .filter((value) => Number.isInteger(value) && value > 0)
      .slice(0, 100);
    const pageSize = Math.min(Math.max(Number(params.get("pageSize") || params.get("limit") || 25), 1), 100);
    const page = Math.max(Number(params.get("page") || 1), 1);

    if (search) {
      // Statement, passage (title and content), exam board, role, topic, comment or #ID.
      conditions.push(search.sql);
      bindings.push(...search.bindings);
    }
    if (disciplineId) {
      conditions.push("q.discipline_id = ?");
      bindings.push(disciplineId);
    }
    if (multi) {
      // An empty discipline list explicitly means all active disciplines.
      conditions.push("d.active = 1");
      // Every ID list is one JSON parameter: D1 accepts at most 100 parameters per query, and these
      // lists, the session queue (ids) and the seen questions (exclude) share one statement.
      if (disciplineIds.length) { conditions.push("q.discipline_id IN (SELECT value FROM json_each(?))"); bindings.push(JSON.stringify(disciplineIds)); }
      if (topicIds.length) { conditions.push("q.topic_id IN (SELECT value FROM json_each(?))"); bindings.push(JSON.stringify(topicIds)); }
      if (subtopicIds.length) { conditions.push("q.subtopic_id IN (SELECT value FROM json_each(?))"); bindings.push(JSON.stringify(subtopicIds)); }
    }
    if (topicId) { conditions.push("q.topic_id = ?"); bindings.push(topicId); }
    if (subtopicId) { conditions.push("q.subtopic_id = ?"); bindings.push(subtopicId); }
    // JSON list (one parameter per filter): D1 accepts at most 100 parameters per query.
    for(const [column,ids] of [...catalogFilters.map(([,column,ids])=>[column,ids] as const),["year",years] as const]){
      if(ids.length){conditions.push(`q.${column} IN (SELECT value FROM json_each(?))`);bindings.push(JSON.stringify(ids));}
    }
    if (status) {
      conditions.push("q.status = ?");
      bindings.push(status);
    }
    if (sourceType) {
      conditions.push("q.source_type = ?");
      bindings.push(sourceType);
    }
    if (commentFilter === "with") {
      conditions.push("length(trim(COALESCE(q.comment, q.explanation, ''))) > 0");
    } else if (commentFilter === "without") {
      conditions.push("length(trim(COALESCE(q.comment, q.explanation, ''))) = 0");
    }
    if (random) {
      conditions.push("q.status = 'Ativa'");
      conditions.push("q.answer_key IS NOT NULL");
    }
    if (review) {
      conditions.push(`(EXISTS (
        SELECT 1 FROM attempts ra
        WHERE ra.question_id = q.id
          AND ra.result IN ('ERRO', 'ACERTO COM DÚVIDA', 'ACERTO POR CHUTE')
      ) OR EXISTS (
        SELECT 1 FROM question_review_marks rm WHERE rm.question_id = q.id
      ))`);
    }
    if (history === "unanswered") conditions.push("NOT EXISTS (SELECT 1 FROM attempts ha WHERE ha.question_id = q.id)");
    if (history === "answered") conditions.push("EXISTS (SELECT 1 FROM attempts ha WHERE ha.question_id = q.id)");
    if (includedIds.length) {
      conditions.push("q.id IN (SELECT value FROM json_each(?))");
      bindings.push(JSON.stringify(includedIds));
    }
    if (excludedIds.length) {
      conditions.push("q.id NOT IN (SELECT value FROM json_each(?))");
      bindings.push(JSON.stringify(excludedIds));
    }

    const where = conditions.length ? ` WHERE ${conditions.join(" AND ")}` : "";
    if (params.get("count") === "1") {
      const counted = await db.prepare(`SELECT COUNT(*) AS total ${QUESTION_FROM}${where}`).bind(...bindings).first<{total:number}>();
      return NextResponse.json({total:Number(counted?.total||0)});
    }
    if (params.get("session") === "1") {
      if (!multi || !random || includedIds.length || excludedIds.length) return NextResponse.json({error:"Sessão inválida."},{status:400});
      const requested = Number(params.get("quantity"));
      const rows = await db.prepare(`SELECT q.discipline_id AS disciplineId,COUNT(*) AS available ${QUESTION_FROM}${where} GROUP BY q.discipline_id ORDER BY q.discipline_id`).bind(...bindings).all<{disciplineId:number;available:number}>();
      const capacities = rows.results??[];
      const distribution = balancedCounts(capacities.map((row)=>Number(row.available)),requested);
      if (!distribution) return NextResponse.json({error:"Há menos questões disponíveis que a quantidade solicitada.",available:capacities.reduce((n,row)=>n+Number(row.available),0)},{status:409});
      const buckets: number[][] = [];
      for (let i=0;i<capacities.length;i++) {
        if (!distribution[i]) { buckets.push([]); continue; }
        const sampled = await db.prepare(`SELECT q.id ${QUESTION_FROM}${where} AND q.discipline_id=? ORDER BY RANDOM() LIMIT ?`).bind(...bindings,Number(capacities[i].disciplineId),distribution[i]).all<{id:number}>();
        buckets.push((sampled.results??[]).map((row)=>Number(row.id)));
      }
      const ids:number[]=[];
      for (let index=0;index<requested && ids.length<requested;index++) for(const bucket of buckets) if(bucket[index]) ids.push(bucket[index]);
      if (ids.length !== requested) return NextResponse.json({error:"A disponibilidade mudou. Consulte novamente antes de iniciar."},{status:409});
      return NextResponse.json({ids,distribution:capacities.map((row,index)=>({disciplineId:Number(row.disciplineId),quantity:distribution[index]}))});
    }
    const batchSize = random && params.get("batch") === "1" ? Math.min(pageSize,10) : 1;
    const order = random && includedIds.length
      ? ` ORDER BY CASE q.id ${includedIds.map((id, position) => `WHEN ${id} THEN ${position}`).join(" ")} ELSE ${includedIds.length} END`
      : random
        ? " ORDER BY RANDOM()"
        : " ORDER BY q.created_at DESC, q.id DESC";
    const query = `${questionSelect}${where}${order} LIMIT ?${random ? "" : " OFFSET ?"}`;
    const response = await db
      .prepare(query)
      .bind(...bindings, random ? batchSize : pageSize, ...(random ? [] : [(page-1)*pageSize]))
      .all<Parameters<typeof mapQuestion>[0]>();
    const questions = await attachQuestionImages((response.results ?? []).map(mapQuestion));

    if (random) {
      if (params.get("batch") === "1") {
        const ids = questions.map((entry)=>entry.id);
        const options = ids.length ? await db.prepare(`SELECT question_id AS questionId,id,label,content,position FROM question_options WHERE question_id IN (${ids.map(()=>"?").join(",")}) ORDER BY question_id,position`).bind(...ids).all<{questionId:number;id:number;label:string;content:string;position:number}>() : {results:[]};
        return NextResponse.json({questions:questions.map((entry)=>({
          ...entry,answerKey:undefined,comment:undefined,commentOrigin:undefined,commentReviewStatus:undefined,
          options:(options.results??[]).filter((option)=>Number(option.questionId)===entry.id).map(({id,label,content,position})=>({id,label,content,position})),
        }))});
      }
      const question = questions[0]
        ? await getQuestionById(questions[0].id)
        : null;
      if (!question) return NextResponse.json({ question: null });
      const safeQuestion: Record<string, unknown> = { ...question };
      delete safeQuestion.answerKey;
      delete safeQuestion.comment;
      delete safeQuestion.commentOrigin;
      delete safeQuestion.commentReviewStatus;
      return NextResponse.json({ question: safeQuestion });
    }

    const totalRow = await db.prepare(`SELECT COUNT(*) AS total ${QUESTION_FROM}${where}`).bind(...bindings).first<{total:number}>();
    return NextResponse.json({ questions, total:Number(totalRow?.total||0), page, pageSize });
  } catch (error) {
    console.error("questions_load_failed", error);
    return NextResponse.json(
      { error: "Não foi possível carregar o banco de questões." },
      { status: 503 },
    );
  }
}

export async function POST(request: NextRequest) {
  try {
    await ensureDefaultDisciplines();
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
    const requestedClassificationMethod = clean(body.classificationMethod) ?? "Manual";
    const requestedClassificationConfidence = clean(body.classificationConfidence) ?? "Alta";
    const classificationMethod = classificationMethods.has(requestedClassificationMethod)
      ? requestedClassificationMethod
      : "Manual";
    const classificationConfidence = classificationConfidences.has(requestedClassificationConfidence)
      ? requestedClassificationConfidence
      : "Alta";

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
    const topicId = Number(body.topicId || 0) || null;
    const subtopicId = Number(body.subtopicId || 0) || null;
    if (clean(body.topicName) && !topicId) return NextResponse.json({error:"Selecione o assunto existente ou use Criar e selecionar."},{status:400});
    if (clean(body.subtopic) && !subtopicId) return NextResponse.json({error:"Selecione o subassunto existente ou use Criar e selecionar."},{status:400});
    const hierarchyError=await questionHierarchyError(disciplineId,topicId,subtopicId);
    if (hierarchyError) return NextResponse.json({error:hierarchyError},{status:400});
    const [difficulty, board, organization, contest, role] = await Promise.all([
      catalogValue("difficulty", body.difficultyId, body.difficulty || "Média"),
      catalogValue("board", body.boardId, body.board),
      catalogValue("organization", body.organizationId, body.organization),
      catalogValue("contest", body.contestId, body.contest),
      catalogValue("role", body.roleId, body.role),
    ]);
    const requestedBaseTextId = Number(body.baseTextId || 0);
    const existingBase = requestedBaseTextId ? await getD1().prepare("SELECT id FROM base_texts WHERE id=?").bind(requestedBaseTextId).first<{id:number}>() : null;
    const baseTextId = existingBase ? Number(existingBase.id) : null;
    const db = getD1();
    const baseContent = clean(body.baseTextContent);
    const baseInsert = !existingBase && baseContent ? db.prepare("INSERT INTO base_texts (title,content) VALUES (?,?)").bind(clean(body.baseTextTitle),baseContent) : null;
    const insertQuestion = db
      .prepare(`
        INSERT INTO questions (
          statement, base_text_id, discipline_id, topic_id, subtopic_id, subtopic,
          classification_method, classification_confidence,
          classification_review_required, answer_key, comment, comment_origin, comment_review_status,
          difficulty, difficulty_id, board, board_id, organization, organization_id,
          contest, contest_id, role, role_id, year, original_number, source_type, source_name,
          notes, status, transcription_corrected
        ) VALUES (?, ${baseInsert ? "(SELECT MAX(id) FROM base_texts)" : "?"}, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        RETURNING id
      `)
      .bind(
        statement,
        ...(baseInsert ? [] : [baseTextId]),
        disciplineId,
        topicId,
        subtopicId,
        clean(body.subtopic),
        classificationMethod,
        classificationConfidence,
        body.classificationReviewRequired ? 1 : 0,
        answerKey,
        clean(body.comment),
        commentOrigin,
        commentReviewStatus,
        difficulty.name ?? "Média",
        difficulty.id,
        board.name,
        board.id,
        organization.name,
        organization.id,
        contest.name,
        contest.id,
        role.name,
        role.id,
        year,
        clean(body.originalNumber),
        clean(body.sourceType) ?? "Manual",
        clean(body.sourceName),
        clean(body.notes),
        annulled ? "Anulada" : clean(body.status) ?? (answerKey ? "Ativa" : "Sem gabarito"),
        body.transcriptionCorrected ? 1 : 0,
      )
      ;
    // The batch owns SQLite's write lock. The new AUTOINCREMENT id is MAX(id)
    // until this batch completes; option inserts cannot change it.
    const results = await db.batch([
      ...(baseInsert ? [baseInsert] : []),
      insertQuestion,
      ...options.map((option: {label:string;content:string;position:number}) =>
        db.prepare("INSERT INTO question_options (question_id,label,content,position) VALUES ((SELECT MAX(id) FROM questions),?,?,?)")
          .bind(option.label,option.content,option.position)),
    ]);
    const inserted = results[baseInsert ? 1 : 0];
    const questionId = Number((inserted.results?.[0] as {id:number} | undefined)?.id);
    const question = await getQuestionById(questionId);
    return NextResponse.json({ question }, { status: 201 });
  } catch (error) {
    console.error("question_create_failed", error);
    return NextResponse.json(
      { error: "Não foi possível salvar a questão. Seus dados foram preservados na tela." },
      { status: 500 },
    );
  }
}
