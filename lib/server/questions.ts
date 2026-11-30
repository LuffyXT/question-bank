import { getD1 } from "@/db";
import type { Question, QuestionOption } from "@/lib/types";
import { attachQuestionImages } from "@/lib/server/media";

type QuestionRow = {
  id: number;
  statement: string;
  base_text_id: number | null;
  base_text_title: string | null;
  base_text_content: string | null;
  discipline_id: number;
  discipline_name: string;
  topic_id: number | null;
  topic_name: string | null;
  subtopic_id: number | null;
  subtopic: string | null;
  classification_method: string;
  classification_confidence: string;
  classification_review_required: number;
  answer_key: string | null;
  comment: string | null;
  comment_origin: string;
  comment_review_status: string;
  difficulty: string;
  difficulty_id: number | null;
  board: string | null;
  board_id: number | null;
  organization: string | null;
  organization_id: number | null;
  contest: string | null;
  contest_id: number | null;
  role: string | null;
  role_id: number | null;
  year: number | null;
  original_number: string | null;
  source_type: string;
  source_name: string | null;
  notes: string | null;
  status: string;
  transcription_corrected: number;
  created_at: string;
  attempt_count?: number;
  correct_count?: number;
  manual_review?: number;
};

export const questionSelect = `
  SELECT
    q.id, q.statement, q.base_text_id, bt.title AS base_text_title,
    bt.content AS base_text_content, q.discipline_id, d.name AS discipline_name,
    q.topic_id, t.name AS topic_name, q.subtopic_id, q.subtopic, q.classification_method,
    q.classification_confidence, q.classification_review_required, q.answer_key,
    COALESCE(q.comment, q.explanation) AS comment,
    q.comment_origin, q.comment_review_status,
    q.difficulty, q.difficulty_id, q.board, q.board_id, q.organization, q.organization_id, q.contest, q.contest_id,
    q.role, q.role_id, q.year, q.original_number, q.source_type, q.source_name,
    q.notes, q.status, q.transcription_corrected, q.created_at,
    (SELECT COUNT(*) FROM attempts a WHERE a.question_id = q.id) AS attempt_count,
    (SELECT COUNT(*) FROM attempts a WHERE a.question_id = q.id AND a.is_correct = 1) AS correct_count,
    EXISTS(SELECT 1 FROM question_review_marks m WHERE m.question_id = q.id) AS manual_review
  FROM questions q
  JOIN disciplines d ON d.id = q.discipline_id
  LEFT JOIN topics t ON t.id = q.topic_id
  LEFT JOIN base_texts bt ON bt.id = q.base_text_id
`;

export function mapQuestion(row: QuestionRow): Question {
  return {
    id: Number(row.id),
    statement: row.statement,
    baseTextId: row.base_text_id,
    baseTextTitle: row.base_text_title,
    baseTextContent: row.base_text_content,
    disciplineId: Number(row.discipline_id),
    disciplineName: row.discipline_name,
    topicId: row.topic_id,
    topicName: row.topic_name,
    subtopicId: row.subtopic_id,
    subtopic: row.subtopic,
    classificationMethod: row.classification_method,
    classificationConfidence: row.classification_confidence,
    classificationReviewRequired: Boolean(row.classification_review_required),
    answerKey: row.answer_key,
    comment: row.comment,
    commentOrigin: row.comment_origin,
    commentReviewStatus: row.comment_review_status,
    difficulty: row.difficulty,
    difficultyId: row.difficulty_id,
    board: row.board,
    boardId: row.board_id,
    organization: row.organization,
    organizationId: row.organization_id,
    contest: row.contest,
    contestId: row.contest_id,
    role: row.role,
    roleId: row.role_id,
    year: row.year,
    originalNumber: row.original_number,
    sourceType: row.source_type,
    sourceName: row.source_name,
    notes: row.notes,
    status: row.status,
    transcriptionCorrected: Boolean(row.transcription_corrected),
    createdAt: row.created_at,
    attemptCount: Number(row.attempt_count ?? 0),
    correctCount: Number(row.correct_count ?? 0),
    manualReview: Boolean(row.manual_review),
  };
}

export async function getQuestionById(id: number) {
  const db = getD1();
  const row = await db
    .prepare(`${questionSelect} WHERE q.id = ? LIMIT 1`)
    .bind(id)
    .first<QuestionRow>();

  if (!row) return null;

  const [options,audits] = await db.batch([
    db.prepare("SELECT id, label, content, position FROM question_options WHERE question_id = ? ORDER BY position").bind(id),
    db.prepare("SELECT id,field,old_value AS oldValue,new_value AS newValue,created_at AS createdAt FROM question_transcription_audits WHERE question_id=? ORDER BY created_at DESC,id DESC LIMIT 50").bind(id),
  ]);

  const [question]=await attachQuestionImages([{ ...mapQuestion(row), options: (options.results ?? []) as QuestionOption[], transcriptionAudits: (audits.results ?? []) as Question["transcriptionAudits"] }]);
  return question;
}

export async function findOrCreateTopic(
  disciplineId: number,
  topicName?: string | null,
) {
  const name = topicName?.trim();
  if (!name) return null;

  const db = getD1();
  const existing = await db
    .prepare("SELECT id FROM topics WHERE discipline_id = ? AND normalized_name = ? LIMIT 1")
    .bind(disciplineId, name.normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().replace(/\s+/g," ").toLocaleLowerCase("pt-BR"))
    .first<{ id: number }>();

  if (existing) return Number(existing.id);

  const inserted = await db
    .prepare(
      "INSERT INTO topics (discipline_id, name, normalized_name, updated_at) VALUES (?, ?, ?, CURRENT_TIMESTAMP) RETURNING id",
    )
    .bind(disciplineId, name, name.normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().replace(/\s+/g," ").toLocaleLowerCase("pt-BR"))
    .first<{ id: number }>();

  return inserted ? Number(inserted.id) : null;
}

export async function questionHierarchyError(disciplineId:number, topicId:number|null, subtopicId:number|null, previous?:{disciplineId:number;topicId?:number|null;subtopicId?:number|null}) {
  const db=getD1();
  const discipline=await db.prepare("SELECT id,active FROM disciplines WHERE id=?").bind(disciplineId).first<{id:number;active:number}>();
  if (!discipline || (!discipline.active && previous?.disciplineId!==disciplineId)) return "Selecione uma disciplina ativa.";
  if (subtopicId && !topicId) return "Selecione primeiro um assunto para o subassunto.";
  if (topicId) {
    const topic=await db.prepare("SELECT discipline_id AS disciplineId,active FROM topics WHERE id=?").bind(topicId).first<{disciplineId:number;active:number}>();
    if (!topic || Number(topic.disciplineId)!==disciplineId || (!topic.active && previous?.topicId!==topicId)) return "O assunto não pertence à disciplina selecionada ou está inativo.";
  }
  if (subtopicId) {
    const subtopic=await db.prepare("SELECT topic_id AS topicId,active FROM subtopics WHERE id=?").bind(subtopicId).first<{topicId:number;active:number}>();
    if (!subtopic || Number(subtopic.topicId)!==topicId || (!subtopic.active && previous?.subtopicId!==subtopicId)) return "O subassunto não pertence ao assunto selecionado ou está inativo.";
  }
  return null;
}

export async function createBaseText(title?: string, content?: string) {
  const cleanContent = content?.trim();
  if (!cleanContent) return null;

  const inserted = await getD1()
    .prepare(
      "INSERT INTO base_texts (title, content) VALUES (?, ?) RETURNING id",
    )
    .bind(title?.trim() || null, cleanContent)
    .first<{ id: number }>();

  return inserted ? Number(inserted.id) : null;
}
