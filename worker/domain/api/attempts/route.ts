import { NextRequest, NextResponse } from "next/server";
import { ATTEMPT_CONFIDENCES, SESSION_TYPES } from "@/lib/canonical-values";
import { getD1 } from "@/db";
import { getQuestionById } from "@/lib/server/questions";
import { classifyAttempt } from "@/lib/attempt-result";

export const dynamic = "force-dynamic";

const allowedConfidence = new Set<string>(ATTEMPT_CONFIDENCES);
const allowedSessionTypes = new Set<string>(SESSION_TYPES);

export async function GET(request: NextRequest) {
  try {
    const params = request.nextUrl.searchParams;
    const conditions: string[] = [];
    const bindings: Array<string | number> = [];
    const disciplineId = Number(params.get("disciplineId") || 0);
    const result = params.get("result")?.trim();
    const limit = Math.min(Math.max(Number(params.get("limit") || 100), 1), 250);
    const offset = Math.max(Number(params.get("offset") || 0), 0);
    if (disciplineId) {
      conditions.push("q.discipline_id = ?");
      bindings.push(disciplineId);
    }
    if (result) {
      conditions.push("a.result = ?");
      bindings.push(result);
    }
    const where = conditions.length ? `WHERE ${conditions.join(" AND ")}` : "";
    const db = getD1();
    const [response, count] = await db.batch([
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
        ${where}
        ORDER BY a.answered_at DESC, a.id DESC
        LIMIT ? OFFSET ?
      `).bind(...bindings, limit, offset),
      db.prepare(`
        SELECT COUNT(*) AS total
        FROM attempts a
        JOIN questions q ON q.id = a.question_id
        ${where}
      `).bind(...bindings),
    ]);
    return NextResponse.json({
      attempts: response.results ?? [],
      total: Number((count.results?.[0] as { total?: number } | undefined)?.total || 0),
    });
  } catch (error) {
    console.error("attempts_load_failed", error);
    return NextResponse.json(
      { error: "Não foi possível carregar o histórico." },
      { status: 503 },
    );
  }
}

export async function POST(request: NextRequest) {
  try {
    const body = (await request.json()) as Record<string, unknown>;
    const questionId = Number(body.questionId);
    const selectedOption =
      typeof body.selectedOption === "string" && body.selectedOption.trim()
        ? body.selectedOption.trim().toUpperCase()
        : null;
    const confidence = selectedOption ? String(body.confidence || "Seguro") : "Branco";
    const requestedSessionType = String(body.sessionType || "Estudo");
    const sessionType = allowedSessionTypes.has(requestedSessionType)
      ? requestedSessionType
      : "Estudo";

    if (!questionId || !allowedConfidence.has(confidence)) {
      return NextResponse.json({ error: "Resposta inválida." }, { status: 400 });
    }

    const question = await getQuestionById(questionId);
    if (!question) {
      return NextResponse.json({ error: "Questão não encontrada." }, { status: 404 });
    }

    if (selectedOption && !question.options?.some((option) => option.label === selectedOption)) {
      return NextResponse.json({error:"A alternativa não pertence a esta questão. Atualize a questão antes de responder."},{status:400});
    }
    const { result, isCorrect } = classifyAttempt(selectedOption, question.answerKey, confidence);

    const inserted = await getD1()
      .prepare(`
        INSERT INTO attempts (
          question_id, selected_option, confidence, result, is_correct, session_type
        ) VALUES (?, ?, ?, ?, ?, ?) RETURNING id, answered_at AS answeredAt
      `)
      .bind(questionId, selectedOption, confidence, result, isCorrect, sessionType)
      .first<{ id: number; answeredAt: string }>();

    return NextResponse.json(
      {
        attempt: {
          id: inserted?.id,
          answeredAt: inserted?.answeredAt,
          selectedOption,
          confidence,
          result,
          isCorrect: isCorrect === null ? null : Boolean(isCorrect),
          sessionType,
        },
        answerKey: question.answerKey,
        comment: question.comment,
        commentOrigin: question.commentOrigin,
        commentReviewStatus: question.commentReviewStatus,
      },
      { status: 201 },
    );
  } catch (error) {
    console.error("attempt_create_failed", error);
    return NextResponse.json(
      { error: "Não foi possível registrar esta tentativa." },
      { status: 500 },
    );
  }
}

export async function DELETE(request:NextRequest){
  let phase: "validation" | "batch" | "response" = "validation";
  let affected = 0;
  try{
    const body=await request.json() as {mode?:unknown;ids?:unknown;disciplineId?:unknown;result?:unknown;expectedCount?:unknown};
    const mode=String(body.mode||"");
    const expected=Number(body.expectedCount);
    if(!Number.isSafeInteger(expected)||expected<1)return NextResponse.json({error:"Confirme a quantidade de tentativas."},{status:400});
    let condition:string,bindings:Array<number|string>=[];
    if(mode==="selected"){
      const ids=Array.isArray(body.ids)?[...new Set(body.ids.map(Number))]:[];
      if(!ids.length||ids.length>500||ids.some((id)=>!Number.isSafeInteger(id)||id<1)||expected!==ids.length)return NextResponse.json({error:"Seleção inválida. Atualize o Histórico."},{status:400});
      condition="a.id IN (SELECT value FROM json_each(?))";
      bindings=[JSON.stringify(ids)];
    }else if(mode==="filtered"){
      const disciplineId=body.disciplineId==null?null:Number(body.disciplineId);
      const result=typeof body.result==="string"?body.result.trim():"";
      if(disciplineId!==null&&(!Number.isSafeInteger(disciplineId)||disciplineId<1))return NextResponse.json({error:"Filtro inválido."},{status:400});
      if(!disciplineId&&!result)return NextResponse.json({error:"Nenhum filtro ativo. Use Limpar todo o histórico para excluir todas."},{status:400});
      const filters:string[]=[];
      if(disciplineId){filters.push("q.discipline_id=?");bindings.push(disciplineId);}
      if(result){filters.push("a.result=?");bindings.push(result);}
      condition=`EXISTS (SELECT 1 FROM questions q WHERE q.id=a.question_id AND ${filters.join(" AND ")})`;
    }else if(mode==="all")condition="1=1";
    else return NextResponse.json({error:"Modo de exclusão inválido."},{status:400});
    const db=getD1();
    // Invalid JSON is a deliberate SQL assertion: a failed guard must throw INSIDE
    // the same D1 batch as DELETE, so D1 rolls back that whole unit, not just a reply.
    const assertCount = `SELECT CASE WHEN (SELECT COUNT(*) FROM attempts a WHERE ${condition}) = ?
      THEN 1 ELSE json_extract('HISTORY_DELETE_CONFLICT', '$') END AS history_delete_guard`;
    phase = "batch";
    const results = await db.batch([
      db.prepare(assertCount).bind(...bindings, expected),
      db.prepare(`DELETE FROM attempts AS a WHERE ${condition}`).bind(...bindings),
      db.prepare(`SELECT CASE WHEN changes() = ? THEN 1
        ELSE json_extract('HISTORY_DELETE_CONFLICT', '$') END AS history_delete_guard`).bind(expected),
    ]);
    phase = "response";
    affected = Number(results[1].meta.changes || 0);
    return NextResponse.json({ok:true,affected,message:`${affected} tentativa(s) removida(s).`});
  }catch(error){
    console.error("attempts_delete_failed",error);
    const message = error instanceof Error ? error.message : String(error);
    if (phase === "response") return NextResponse.json({error:`A exclusão de ${affected} tentativa(s) foi gravada, mas houve falha ao preparar a resposta. Atualize o Histórico antes de enviar novamente.`},{status:500});
    if (phase === "batch" && /D1_ERROR:[\s\S]*malformed JSON/.test(message))
      return NextResponse.json({error:"O Histórico mudou e não corresponde à confirmação. Nenhuma tentativa foi excluída por esta solicitação. Atualize a página e confirme novamente."},{status:409});
    // Only an SQL failure reported by D1 proves rollback. A lost response can
    // happen after commit and must never be described as an undone deletion.
    if (phase === "batch" && /D1_ERROR:[\s\S]*SQLITE_(?:CONSTRAINT|ERROR|TOOBIG|RANGE|MISMATCH|FULL)/.test(message))
      return NextResponse.json({error:"A exclusão falhou e foi revertida. Atualize o Histórico antes de confirmar novamente."},{status:500});
    return NextResponse.json({error:phase === "batch" ? "Não foi possível confirmar o resultado da exclusão. Atualize o Histórico e confira os registros antes de enviar novamente." : "Não foi possível validar a exclusão. Nenhuma tentativa foi excluída por esta solicitação."},{status:500});
  }
}
