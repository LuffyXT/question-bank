import { NextRequest, NextResponse } from "next/server";
import { getD1 } from "@/db";
import { getReviewItems } from "@/lib/server/review";

export const dynamic = "force-dynamic";

function clean(value: string | null) {
  return value?.trim() || null;
}

export async function GET(request: NextRequest) {
  try {
    const params = request.nextUrl.searchParams;
    const result = await getReviewItems({
      disciplineId: Number(params.get("disciplineId") || 0) || undefined,
      topicId: Number(params.get("topicId") || 0) || undefined,
      subtopic: clean(params.get("subtopic")),
      board: clean(params.get("board")),
      contest: clean(params.get("contest")),
      sourceType: clean(params.get("sourceType")),
      from: clean(params.get("from")),
      to: clean(params.get("to")),
      reason: clean(params.get("reason")),
      status: clean(params.get("status")),
      limit: Number(params.get("limit") || 100),
      offset: Number(params.get("offset") || 0),
    });
    return NextResponse.json(result);
  } catch (error) {
    console.error("review_load_failed", error);
    return NextResponse.json(
      { error: "Não foi possível carregar o caderno de erros." },
      { status: 503 },
    );
  }
}

export async function POST(request: NextRequest) {
  try {
    const body = (await request.json()) as Record<string, unknown>;
    const questionId = Number(body.questionId);
    if (!questionId) {
      return NextResponse.json({ error: "Questão inválida." }, { status: 400 });
    }
    const db = getD1();
    const question = await db
      .prepare("SELECT id FROM questions WHERE id = ? LIMIT 1")
      .bind(questionId)
      .first();
    if (!question) {
      return NextResponse.json({ error: "Questão não encontrada." }, { status: 404 });
    }

    if (body.marked === false) {
      await db
        .prepare("DELETE FROM question_review_marks WHERE question_id = ?")
        .bind(questionId)
        .run();
      return NextResponse.json({ questionId, marked: false });
    }

    await db
      .prepare(`
        INSERT INTO question_review_marks (question_id)
        VALUES (?)
        ON CONFLICT(question_id) DO UPDATE SET updated_at = CURRENT_TIMESTAMP
      `)
      .bind(questionId)
      .run();
    return NextResponse.json({ questionId, marked: true }, { status: 201 });
  } catch (error) {
    console.error("review_mark_failed", error);
    return NextResponse.json(
      { error: "Não foi possível alterar a marcação de revisão." },
      { status: 500 },
    );
  }
}
