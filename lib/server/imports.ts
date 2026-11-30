import { getD1 } from "@/db";
import type { MediaAsset } from "@/lib/types";
import type {
  ImportBaseText,
  ImportCandidate,
  ImportDetail,
  ImportSummary,
  QuestionOption,
} from "@/lib/types";

type ImportRow = {
  id: number;
  parent_import_id: number | null;
  original_name: string;
  file_type: string;
  source_kind: string;
  size: number;
  content_hash: string | null;
  status: string;
  detected_question_count: number;
  notes: string | null;
  error_message: string | null;
  extracted_text?: string | null;
  normalized_text?: string | null;
  imported_at: string;
  updated_at: string;
  progress_processed?: number;
  progress_total?: number;
  is_finalized?: number;
  visual_review_required?: number;
  last_activity_at?: string | null;
  finalized_at?: string | null;
  pending_count?: number;
  review_count?: number;
  confirmed_count?: number;
};

function safeJsonArray<T>(value: string | null | undefined): T[] {
  try {
    const parsed = JSON.parse(value || "[]");
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function mapSummary(row: ImportRow): ImportSummary {
  return {
    id: Number(row.id),
    parentImportId: row.parent_import_id,
    originalName: row.original_name,
    fileType: row.file_type,
    sourceKind: row.source_kind,
    size: Number(row.size),
    contentHash: row.content_hash,
    status: row.status,
    detectedQuestionCount: Number(row.detected_question_count),
    notes: row.notes,
    errorMessage: row.error_message,
    importedAt: row.imported_at,
    updatedAt: row.updated_at,
    progressProcessed: Number(row.progress_processed ?? 0),
    progressTotal: Number(row.progress_total ?? 0),
    isFinalized: Boolean(row.is_finalized),
    visualReviewRequired: Boolean(row.visual_review_required),
    lastActivityAt: row.last_activity_at || row.updated_at,
    finalizedAt: row.finalized_at,
    pendingCount: Number(row.pending_count ?? 0),
    reviewCount: Number(row.review_count ?? 0),
    confirmedCount: Number(row.confirmed_count ?? 0),
  };
}

export async function listImports() {
  const response = await getD1()
    .prepare(`
      SELECT i.*,
        (SELECT COUNT(*) FROM import_candidates c WHERE c.import_id = i.id AND c.review_state = 'Pendente') AS pending_count,
        (SELECT COUNT(*) FROM import_candidates c WHERE c.import_id = i.id AND c.review_state = 'Revisada') AS review_count,
        (SELECT COUNT(*) FROM import_candidates c WHERE c.import_id = i.id AND c.review_state = 'Importada') AS confirmed_count
      FROM imports i
      ORDER BY i.imported_at DESC, i.id DESC
      LIMIT 100
    `)
    .all<ImportRow>();
  return (response.results ?? []).map(mapSummary);
}

export async function getImportById(id: number): Promise<ImportDetail | null> {
  const db = getD1();
  const row = await db
    .prepare(`
      SELECT i.*,
        (SELECT COUNT(*) FROM import_candidates c WHERE c.import_id = i.id AND c.review_state = 'Pendente') AS pending_count,
        (SELECT COUNT(*) FROM import_candidates c WHERE c.import_id = i.id AND c.review_state = 'Revisada') AS review_count,
        (SELECT COUNT(*) FROM import_candidates c WHERE c.import_id = i.id AND c.review_state = 'Importada') AS confirmed_count
      FROM imports i WHERE i.id = ? LIMIT 1
    `)
    .bind(id)
    .first<ImportRow>();
  if (!row) return null;

  const [baseTextResponse, candidateResponse] = await db.batch([
    db
      .prepare(`
        SELECT b.id, b.import_id AS importId,
          CASE WHEN bt.id IS NOT NULL THEN bt.title ELSE b.title END AS title,
          b.content, b.question_range AS questionRange,
          b.confirmed_base_text_id AS confirmedBaseTextId
        FROM import_base_texts b
        LEFT JOIN base_texts bt ON bt.id=b.confirmed_base_text_id
        WHERE b.import_id = ? ORDER BY b.id
      `)
      .bind(id),
    db
      .prepare(`
        SELECT c.*, d.name AS discipline_name
        FROM import_candidates c
        LEFT JOIN disciplines d ON d.id = c.discipline_id
        WHERE c.import_id = ? ORDER BY CAST(c.detected_number AS INTEGER), c.id
      `)
      .bind(id),
  ]);

  const candidateRows = (candidateResponse.results ?? []) as Array<Record<string, unknown>>;
  const candidateIds = candidateRows.map((candidate) => Number(candidate.id));
  const optionResponse = candidateIds.length
    ? await db
        .prepare(`
          SELECT o.id, o.candidate_id, o.label, o.content, o.position
          FROM import_candidate_options o JOIN import_candidates c ON c.id=o.candidate_id
          WHERE c.import_id = ?
          ORDER BY candidate_id, position
        `)
        .bind(id)
        .all<Record<string, unknown>>()
    : { results: [] };
  const optionsByCandidate = new Map<number, QuestionOption[]>();
  const mediaRows = await db.prepare(`SELECT m.id,m.candidate_id AS candidateId,m.import_base_text_id AS importBaseTextId,m.question_id AS questionId,m.base_text_id AS baseTextId,m.original_name AS originalName,m.mime_type AS mimeType,m.size_bytes AS sizeBytes,m.sort_order AS sortOrder,m.alt_text AS altText FROM media_assets m WHERE m.state='active' AND (m.candidate_id IN (SELECT id FROM import_candidates WHERE import_id=?) OR m.import_base_text_id IN (SELECT id FROM import_base_texts WHERE import_id=?) OR m.question_id IN (SELECT confirmed_question_id FROM import_candidates WHERE import_id=?) OR m.base_text_id IN (SELECT confirmed_base_text_id FROM import_base_texts WHERE import_id=?)) ORDER BY m.sort_order,m.id`).bind(id,id,id,id).all<MediaAsset & {candidateId:number|null;importBaseTextId:number|null;questionId:number|null;baseTextId:number|null}>();
  const media = mediaRows.results??[];
  for (const option of optionResponse.results ?? []) {
    const candidateId = Number(option.candidate_id);
    const collection = optionsByCandidate.get(candidateId) ?? [];
    collection.push({
      id: Number(option.id),
      label: String(option.label),
      content: String(option.content),
      position: Number(option.position),
    });
    optionsByCandidate.set(candidateId, collection);
  }

  const candidates: ImportCandidate[] = candidateRows.map((candidate) => ({
    id: Number(candidate.id),
    importId: Number(candidate.import_id),
    baseTextCandidateId: candidate.base_text_candidate_id
      ? Number(candidate.base_text_candidate_id)
      : null,
    detectedNumber: candidate.detected_number as string | null,
    rawText: candidate.raw_text as string | null,
    statement: String(candidate.statement),
    answerKey: candidate.answer_key as string | null,
    comment: candidate.comment as string | null,
    commentOrigin: String(candidate.comment_origin || "Não informada"),
    commentReviewStatus: String(candidate.comment_review_status || "Não revisado"),
    disciplineId: candidate.discipline_id ? Number(candidate.discipline_id) : null,
    disciplineName: candidate.discipline_name as string | null,
    topicName: candidate.topic_name as string | null,
    topicId: candidate.topic_id ? Number(candidate.topic_id) : null,
    subtopic: candidate.subtopic as string | null,
    subtopicId: candidate.subtopic_id ? Number(candidate.subtopic_id) : null,
    classificationMethod: String(candidate.classification_method || "Automática"),
    classificationConfidence: String(candidate.classification_confidence || "Baixa"),
    classificationReviewRequired: Boolean(candidate.classification_review_required),
    board: candidate.board as string | null,
    boardId: candidate.board_id ? Number(candidate.board_id) : null,
    organization: candidate.organization as string | null,
    organizationId: candidate.organization_id ? Number(candidate.organization_id) : null,
    contest: candidate.contest as string | null,
    contestId: candidate.contest_id ? Number(candidate.contest_id) : null,
    role: candidate.role as string | null,
    roleId: candidate.role_id ? Number(candidate.role_id) : null,
    difficulty: candidate.difficulty as string | null,
    difficultyId: candidate.difficulty_id ? Number(candidate.difficulty_id) : null,
    status: String(candidate.status || "Ativa"),
    year: candidate.year ? Number(candidate.year) : null,
    confidence: Number(candidate.confidence),
    warnings: safeJsonArray<string>(candidate.warnings as string),
    metadata: (() => { try { return JSON.parse(String(candidate.metadata_json || "{}")); } catch { return {}; } })(),
    conflicts: safeJsonArray<{field:string;values:string[]}>(candidate.conflicts_json as string),
    missingEntities: safeJsonArray<{kind:string;value:string;normalized:string}>(candidate.missing_entities_json as string),
    visualReviewRequired: Boolean(candidate.visual_review_required),
    duplicateQuestionIds: safeJsonArray<number>(candidate.duplicate_question_ids as string).map(Number),
    duplicateDecision: candidate.duplicate_decision as string | null,
    sourceType: String(candidate.source_type),
    reviewState: String(candidate.review_state),
    transcriptionCorrected: Boolean(candidate.transcription_corrected),
    confirmedQuestionId: candidate.confirmed_question_id
      ? Number(candidate.confirmed_question_id)
      : null,
    options: optionsByCandidate.get(Number(candidate.id)) ?? [],
    images:media.filter((image)=>image.candidateId===Number(candidate.id) || (candidate.confirmed_question_id != null && image.questionId===Number(candidate.confirmed_question_id))),
  }));

  return {
    ...mapSummary(row),
    extractedText: row.extracted_text,
    normalizedText: row.normalized_text,
    baseTexts: ((baseTextResponse.results ?? []) as unknown as ImportBaseText[]).map((base)=>({...base,images:media.filter((image)=>image.importBaseTextId===base.id || (base.confirmedBaseTextId != null && image.baseTextId===base.confirmedBaseTextId))})),
    candidates,
  };
}

export async function refreshImportStatus(importId: number) {
  const db = getD1();
  const counts = await db
    .prepare(`
      SELECT
        COUNT(*) AS total,
        SUM(CASE WHEN review_state = 'Importada' THEN 1 ELSE 0 END) AS imported,
        SUM(CASE WHEN review_state IN ('Descartada', 'Removida') THEN 1 ELSE 0 END) AS discarded,
        SUM(CASE WHEN review_state = 'Pendente' THEN 1 ELSE 0 END) AS pending
      FROM import_candidates WHERE import_id = ?
    `)
    .bind(importId)
    .first<{ total: number; imported: number; discarded: number; pending: number }>();
  const total = Number(counts?.total ?? 0);
  const done = Number(counts?.imported ?? 0) + Number(counts?.discarded ?? 0);
  const status = total > 0 && done === total ? "Importado" : Number(counts?.pending ?? 0) > 0 ? "Revisão necessária" : "Pronto para importar";
  await db
    .prepare("UPDATE imports SET status = ?, is_finalized = ?, finalized_at = CASE WHEN ? = 1 THEN CURRENT_TIMESTAMP ELSE finalized_at END, updated_at = CURRENT_TIMESTAMP, last_activity_at=CURRENT_TIMESTAMP WHERE id = ?")
    .bind(status, status === "Importado" ? 1 : 0, status === "Importado" ? 1 : 0, importId)
    .run();
  return status;
}
