import { sql } from "drizzle-orm";
import {
  check,
  index,
  integer,
  sqliteTable,
  text,
  uniqueIndex,
} from "drizzle-orm/sqlite-core";

export const disciplines = sqliteTable(
  "disciplines",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    name: text("name").notNull(),
    slug: text("slug").notNull(),
    normalizedName: text("normalized_name").notNull().default(""),
    active: integer("active", { mode: "boolean" }).notNull().default(true),
    sortOrder: integer("sort_order").notNull().default(0),
    createdAt: text("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
    updatedAt: text("updated_at").notNull().default(""),
  },
  (table) => [uniqueIndex("idx_disciplines_slug").on(table.slug)],
);

export const topics = sqliteTable(
  "topics",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    disciplineId: integer("discipline_id")
      .notNull()
      .references(() => disciplines.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    normalizedName: text("normalized_name").notNull().default(""),
    active: integer("active", { mode: "boolean" }).notNull().default(true),
    sortOrder: integer("sort_order").notNull().default(0),
    createdAt: text("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
    updatedAt: text("updated_at").notNull().default(""),
  },
  (table) => [
    uniqueIndex("idx_topics_discipline_name").on(
      table.disciplineId,
      table.name,
    ),
  ],
);

export const subtopics = sqliteTable(
  "subtopics",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    topicId: integer("topic_id")
      .notNull()
      .references(() => topics.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    normalizedName: text("normalized_name").notNull(),
    active: integer("active", { mode: "boolean" }).notNull().default(true),
    sortOrder: integer("sort_order").notNull().default(0),
    createdAt: text("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
    updatedAt: text("updated_at").notNull().default(sql`CURRENT_TIMESTAMP`),
  },
  (table) => [
    uniqueIndex("idx_subtopics_topic_normalized").on(table.topicId, table.normalizedName),
    index("idx_subtopics_active_order").on(table.active, table.sortOrder),
  ],
);

export const catalogEntities = sqliteTable(
  "catalog_entities",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    kind: text("kind").notNull(),
    name: text("name").notNull(),
    normalizedName: text("normalized_name").notNull(),
    active: integer("active", { mode: "boolean" }).notNull().default(true),
    sortOrder: integer("sort_order").notNull().default(0),
    createdAt: text("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
    updatedAt: text("updated_at").notNull().default(sql`CURRENT_TIMESTAMP`),
  },
  (table) => [
    uniqueIndex("idx_catalog_kind_normalized").on(table.kind, table.normalizedName),
    index("idx_catalog_kind_active_order").on(table.kind, table.active, table.sortOrder),
  ],
);

export const baseTexts = sqliteTable("base_texts", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  title: text("title"),
  content: text("content").notNull(),
  createdAt: text("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
});

export const questions = sqliteTable(
  "questions",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    statement: text("statement").notNull(),
    baseTextId: integer("base_text_id").references(() => baseTexts.id, {
      onDelete: "set null",
    }),
    disciplineId: integer("discipline_id")
      .notNull()
      .references(() => disciplines.id, { onDelete: "restrict" }),
    topicId: integer("topic_id").references(() => topics.id, {
      onDelete: "set null",
    }),
    subtopicId: integer("subtopic_id").references(() => subtopics.id, {
      onDelete: "set null",
    }),
    subtopic: text("subtopic"),
    classificationMethod: text("classification_method")
      .notNull()
      .default("Manual"),
    classificationConfidence: text("classification_confidence")
      .notNull()
      .default("Alta"),
    classificationReviewRequired: integer("classification_review_required", {
      mode: "boolean",
    })
      .notNull()
      .default(false),
    answerKey: text("answer_key"),
    explanation: text("explanation"),
    comment: text("comment"),
    commentOrigin: text("comment_origin").notNull().default("Não informada"),
    commentReviewStatus: text("comment_review_status")
      .notNull()
      .default("Não revisado"),
    difficulty: text("difficulty").notNull().default("Média"),
    difficultyId: integer("difficulty_id").references(() => catalogEntities.id, { onDelete: "set null" }),
    board: text("board"),
    boardId: integer("board_id").references(() => catalogEntities.id, { onDelete: "set null" }),
    organization: text("organization"),
    organizationId: integer("organization_id").references(() => catalogEntities.id, { onDelete: "set null" }),
    contest: text("contest"),
    contestId: integer("contest_id").references(() => catalogEntities.id, { onDelete: "set null" }),
    role: text("role"),
    roleId: integer("role_id").references(() => catalogEntities.id, { onDelete: "set null" }),
    year: integer("year"),
    originalNumber: text("original_number"),
    sourceType: text("source_type").notNull().default("Manual"),
    sourceName: text("source_name"),
    notes: text("notes"),
    status: text("status").notNull().default("Ativa"),
    transcriptionCorrected: integer("transcription_corrected", {
      mode: "boolean",
    })
      .notNull()
      .default(false),
    createdAt: text("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
    updatedAt: text("updated_at").notNull().default(sql`CURRENT_TIMESTAMP`),
  },
  (table) => [
    index("idx_questions_discipline_status").on(
      table.disciplineId,
      table.status,
    ),
    index("idx_questions_topic").on(table.topicId),
    index("idx_questions_source_type").on(table.sourceType),
    index("idx_questions_classification_review").on(
      table.classificationReviewRequired,
      table.classificationMethod,
    ),
  ],
);

export const questionOptions = sqliteTable(
  "question_options",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    questionId: integer("question_id")
      .notNull()
      .references(() => questions.id, { onDelete: "cascade" }),
    label: text("label").notNull(),
    content: text("content").notNull(),
    position: integer("position").notNull(),
  },
  (table) => [
    uniqueIndex("idx_question_options_label").on(
      table.questionId,
      table.label,
    ),
  ],
);

export const simulations = sqliteTable(
  "simulations",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    title: text("title"),
    status: text("status").notNull().default("Em andamento"),
    configJson: text("config_json").notNull().default("{}"),
    timerMode: text("timer_mode").notNull().default("Sem cronômetro"),
    timeLimitSeconds: integer("time_limit_seconds"),
    startedAt: text("started_at").notNull().default(sql`CURRENT_TIMESTAMP`),
    finishedAt: text("finished_at"),
    elapsedSeconds: integer("elapsed_seconds").notNull().default(0),
    currentPosition: integer("current_position").notNull().default(0),
    totalQuestions: integer("total_questions").notNull().default(0),
    correctCount: integer("correct_count").notNull().default(0),
    errorCount: integer("error_count").notNull().default(0),
    blankCount: integer("blank_count").notNull().default(0),
    safeCorrectCount: integer("safe_correct_count").notNull().default(0),
    doubtCorrectCount: integer("doubt_correct_count").notNull().default(0),
    guessCorrectCount: integer("guess_correct_count").notNull().default(0),
    grossPercent: integer("gross_percent").notNull().default(0),
    masteryPercent: integer("mastery_percent").notNull().default(0),
    createdAt: text("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
    updatedAt: text("updated_at").notNull().default(sql`CURRENT_TIMESTAMP`),
  },
  (table) => [
    index("idx_simulations_status_created").on(table.status, table.createdAt),
  ],
);

export const attempts = sqliteTable(
  "attempts",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    questionId: integer("question_id")
      .notNull()
      .references(() => questions.id, { onDelete: "cascade" }),
    selectedOption: text("selected_option"),
    confidence: text("confidence").notNull(),
    result: text("result").notNull(),
    isCorrect: integer("is_correct", { mode: "boolean" }),
    sessionType: text("session_type").notNull().default("Estudo"),
    simulationId: integer("simulation_id").references(() => simulations.id, {
      onDelete: "set null",
    }),
    answeredAt: text("answered_at")
      .notNull()
      .default(sql`CURRENT_TIMESTAMP`),
  },
  (table) => [
    index("idx_attempts_question_answered").on(
      table.questionId,
      table.answeredAt,
    ),
    index("idx_attempts_answered_at").on(table.answeredAt),
    index("idx_attempts_session_type").on(table.sessionType),
    index("idx_attempts_simulation_id").on(table.simulationId),
    uniqueIndex("idx_attempts_simulation_question").on(
      table.simulationId,
      table.questionId,
    ),
  ],
);

export const questionReviewMarks = sqliteTable(
  "question_review_marks",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    questionId: integer("question_id")
      .notNull()
      .references(() => questions.id, { onDelete: "cascade" }),
    markedAt: text("marked_at").notNull().default(sql`CURRENT_TIMESTAMP`),
    updatedAt: text("updated_at").notNull().default(sql`CURRENT_TIMESTAMP`),
  },
  (table) => [
    uniqueIndex("idx_question_review_marks_question").on(table.questionId),
  ],
);

export const simulationQuestions = sqliteTable(
  "simulation_questions",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    simulationId: integer("simulation_id")
      .notNull()
      .references(() => simulations.id, { onDelete: "cascade" }),
    questionId: integer("question_id")
      .notNull()
      .references(() => questions.id, { onDelete: "restrict" }),
    position: integer("position").notNull(),
    selectedOption: text("selected_option"),
    confidence: text("confidence").notNull().default("Branco"),
    result: text("result"),
    isCorrect: integer("is_correct", { mode: "boolean" }),
    answeredAt: text("answered_at"),
  },
  (table) => [
    uniqueIndex("idx_simulation_questions_position").on(
      table.simulationId,
      table.position,
    ),
    uniqueIndex("idx_simulation_questions_question").on(
      table.simulationId,
      table.questionId,
    ),
    index("idx_simulation_questions_question_id").on(table.questionId),
  ],
);

export const imports = sqliteTable(
  "imports",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    parentImportId: integer("parent_import_id"),
    originalName: text("original_name").notNull(),
    fileType: text("file_type").notNull(),
    sourceKind: text("source_kind").notNull().default("Arquivo"),
    size: integer("size").notNull().default(0),
    contentHash: text("content_hash"),
    status: text("status").notNull().default("Aguardando"),
    detectedQuestionCount: integer("detected_question_count").notNull().default(0),
    notes: text("notes"),
    errorMessage: text("error_message"),
    extractedText: text("extracted_text"),
    normalizedText: text("normalized_text"),
    progressProcessed: integer("progress_processed").notNull().default(0),
    progressTotal: integer("progress_total").notNull().default(0),
    isFinalized: integer("is_finalized", { mode: "boolean" }).notNull().default(false),
    visualReviewRequired: integer("visual_review_required", { mode: "boolean" }).notNull().default(false),
    lastActivityAt: text("last_activity_at").notNull().default(""),
    finalizedAt: text("finalized_at"),
    importedAt: text("imported_at").notNull().default(sql`CURRENT_TIMESTAMP`),
    updatedAt: text("updated_at").notNull().default(sql`CURRENT_TIMESTAMP`),
  },
  (table) => [
    index("idx_imports_status_date").on(table.status, table.importedAt),
    index("idx_imports_hash").on(table.contentHash),
  ],
);

export const importBaseTexts = sqliteTable(
  "import_base_texts",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    importId: integer("import_id")
      .notNull()
      .references(() => imports.id, { onDelete: "cascade" }),
    title: text("title"),
    content: text("content").notNull(),
    questionRange: text("question_range"),
    confirmedBaseTextId: integer("confirmed_base_text_id").references(
      () => baseTexts.id,
      { onDelete: "set null" },
    ),
  },
  (table) => [index("idx_import_base_texts_import").on(table.importId)],
);

export const importCandidates = sqliteTable(
  "import_candidates",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    importId: integer("import_id")
      .notNull()
      .references(() => imports.id, { onDelete: "cascade" }),
    baseTextCandidateId: integer("base_text_candidate_id").references(
      () => importBaseTexts.id,
      { onDelete: "set null" },
    ),
    detectedNumber: text("detected_number"),
    rawText: text("raw_text"),
    statement: text("statement").notNull(),
    answerKey: text("answer_key"),
    comment: text("comment"),
    commentOrigin: text("comment_origin").notNull().default("Não informada"),
    commentReviewStatus: text("comment_review_status")
      .notNull()
      .default("Não revisado"),
    disciplineId: integer("discipline_id").references(() => disciplines.id, {
      onDelete: "set null",
    }),
    topicName: text("topic_name"),
    topicId: integer("topic_id").references(() => topics.id, { onDelete: "set null" }),
    subtopic: text("subtopic"),
    subtopicId: integer("subtopic_id").references(() => subtopics.id, { onDelete: "set null" }),
    classificationMethod: text("classification_method")
      .notNull()
      .default("Automática"),
    classificationConfidence: text("classification_confidence")
      .notNull()
      .default("Baixa"),
    classificationReviewRequired: integer("classification_review_required", {
      mode: "boolean",
    })
      .notNull()
      .default(true),
    board: text("board"),
    boardId: integer("board_id").references(() => catalogEntities.id, { onDelete: "set null" }),
    organization: text("organization"),
    organizationId: integer("organization_id").references(() => catalogEntities.id, { onDelete: "set null" }),
    contest: text("contest"),
    contestId: integer("contest_id").references(() => catalogEntities.id, { onDelete: "set null" }),
    role: text("role"),
    roleId: integer("role_id").references(() => catalogEntities.id, { onDelete: "set null" }),
    difficulty: text("difficulty"),
    difficultyId: integer("difficulty_id").references(() => catalogEntities.id, { onDelete: "set null" }),
    status: text("status").notNull().default("Ativa"),
    year: integer("year"),
    confidence: integer("confidence").notNull().default(0),
    warnings: text("warnings").notNull().default("[]"),
    metadataJson: text("metadata_json").notNull().default("{}"),
    conflictsJson: text("conflicts_json").notNull().default("[]"),
    missingEntitiesJson: text("missing_entities_json").notNull().default("[]"),
    visualReviewRequired: integer("visual_review_required", { mode: "boolean" }).notNull().default(false),
    duplicateQuestionIds: text("duplicate_question_ids").notNull().default("[]"),
    duplicateDecision: text("duplicate_decision"),
    sourceType: text("source_type").notNull().default("Material externo"),
    reviewState: text("review_state").notNull().default("Pendente"),
    transcriptionCorrected: integer("transcription_corrected", {
      mode: "boolean",
    })
      .notNull()
      .default(false),
    confirmedQuestionId: integer("confirmed_question_id").references(
      () => questions.id,
      { onDelete: "set null" },
    ),
    createdAt: text("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
    updatedAt: text("updated_at").notNull().default(sql`CURRENT_TIMESTAMP`),
  },
  (table) => [
    index("idx_import_candidates_import_review").on(
      table.importId,
      table.reviewState,
    ),
    index("idx_import_candidates_confirmed").on(table.confirmedQuestionId),
  ],
);

export const questionTranscriptionAudits = sqliteTable(
  "question_transcription_audits",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    questionId: integer("question_id")
      .notNull()
      .references(() => questions.id, { onDelete: "cascade" }),
    field: text("field").notNull(),
    oldValue: text("old_value"),
    newValue: text("new_value"),
    createdAt: text("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
  },
  (table) => [index("idx_transcription_audits_question").on(table.questionId, table.createdAt)],
);

export const technicalLogs = sqliteTable(
  "technical_logs",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    category: text("category").notNull(),
    message: text("message").notNull(),
    metadata: text("metadata"),
    createdAt: text("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
  },
  (table) => [index("idx_technical_logs_created").on(table.createdAt)],
);

export const importCandidateOptions = sqliteTable(
  "import_candidate_options",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    candidateId: integer("candidate_id")
      .notNull()
      .references(() => importCandidates.id, { onDelete: "cascade" }),
    label: text("label").notNull(),
    content: text("content").notNull(),
    position: integer("position").notNull(),
  },
  (table) => [
    uniqueIndex("idx_import_candidate_options_label").on(
      table.candidateId,
      table.label,
    ),
  ],
);

export const mediaAssets = sqliteTable(
  "media_assets",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    questionId: integer("question_id").references(() => questions.id, { onDelete: "restrict" }),
    baseTextId: integer("base_text_id").references(() => baseTexts.id, { onDelete: "restrict" }),
    candidateId: integer("candidate_id").references(() => importCandidates.id, { onDelete: "restrict" }),
    importBaseTextId: integer("import_base_text_id").references(() => importBaseTexts.id, { onDelete: "restrict" }),
    objectKey: text("object_key").notNull().unique(),
    originalName: text("original_name").notNull(),
    mimeType: text("mime_type").notNull(),
    sizeBytes: integer("size_bytes").notNull(),
    sortOrder: integer("sort_order").notNull().default(0),
    altText: text("alt_text").notNull().default(""),
    state: text("state").notNull().default("active"),
    createdAt: text("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
    updatedAt: text("updated_at").notNull().default(sql`CURRENT_TIMESTAMP`),
  },
  (table) => [
    index("idx_media_question_order").on(table.questionId, table.sortOrder),
    index("idx_media_base_order").on(table.baseTextId, table.sortOrder),
    index("idx_media_candidate_order").on(table.candidateId, table.sortOrder),
    index("idx_media_import_base_order").on(table.importBaseTextId, table.sortOrder),
    // Exatamente um responsável: uma questão, texto-base, candidata ou texto-base temporário.
    check("media_one_owner", sql`(
      (CASE WHEN ${table.questionId} IS NOT NULL THEN 1 ELSE 0 END) +
      (CASE WHEN ${table.baseTextId} IS NOT NULL THEN 1 ELSE 0 END) +
      (CASE WHEN ${table.candidateId} IS NOT NULL THEN 1 ELSE 0 END) +
      (CASE WHEN ${table.importBaseTextId} IS NOT NULL THEN 1 ELSE 0 END) = 1
    )`),
  ],
);
