export type Discipline = {
  id: number;
  name: string;
  slug: string;
  normalizedName?: string;
  active?: boolean;
  sortOrder?: number;
};

export type Topic = {
  id: number;
  disciplineId: number;
  name: string;
  normalizedName?: string;
  active?: boolean;
  sortOrder?: number;
};

export type ManagedEntity = {
  id: number;
  kind: string;
  name: string;
  normalizedName: string;
  active: boolean;
  sortOrder: number;
  parentId?: number | null;
  parentName?: string | null;
  relatedCount: number;
};

export type MetaCatalog = {
  years: number[];
  disciplines: Discipline[];
  topics: Topic[];
  subtopics: ManagedEntity[];
  boards: ManagedEntity[];
  organizations: ManagedEntity[];
  contests: ManagedEntity[];
  roles: ManagedEntity[];
  difficulties: ManagedEntity[];
};

/** An answer option after trimming, with empty labels or contents dropped. */
export type NormalizedOption = { label: string; content: string; position: number };

export type QuestionOption = {
  id?: number;
  label: string;
  content: string;
  position: number;
};

export type MediaAsset = {
  id: number;
  originalName: string;
  mimeType: string;
  sizeBytes: number;
  sortOrder: number;
  altText: string;
};

export type Question = {
  id: number;
  statement: string;
  baseTextId?: number | null;
  baseTextTitle?: string | null;
  baseTextContent?: string | null;
  disciplineId: number;
  disciplineName: string;
  topicId?: number | null;
  topicName?: string | null;
  subtopicId?: number | null;
  subtopic?: string | null;
  classificationMethod: string;
  classificationConfidence: string;
  classificationReviewRequired: boolean;
  answerKey?: string | null;
  comment?: string | null;
  commentOrigin: string;
  commentReviewStatus: string;
  difficulty: string;
  difficultyId?: number | null;
  board?: string | null;
  boardId?: number | null;
  organization?: string | null;
  organizationId?: number | null;
  contest?: string | null;
  contestId?: number | null;
  role?: string | null;
  roleId?: number | null;
  year?: number | null;
  originalNumber?: string | null;
  sourceType: string;
  sourceName?: string | null;
  notes?: string | null;
  status: string;
  transcriptionCorrected?: boolean;
  createdAt: string;
  attemptCount?: number;
  correctCount?: number;
  manualReview?: boolean;
  options?: QuestionOption[];
  images?: MediaAsset[];
  baseTextImages?: MediaAsset[];
  transcriptionAudits?: Array<{ id:number; field:string; oldValue:string|null; newValue:string|null; createdAt:string }>;
};

export type Attempt = {
  id: number;
  questionId: number;
  selectedOption?: string | null;
  confidence: string;
  result: string;
  isCorrect?: boolean | null;
  answeredAt: string;
  sessionType?: string;
  simulationId?: number | null;
  statement?: string;
  disciplineName?: string;
  topicName?: string | null;
};

export type DashboardData = {
  questionCount: number;
  answeredToday: number;
  correctToday: number;
  wrongToday: number;
  overallAttempts: number;
  grossAccuracy: number;
  masteryRate: number;
  needsReview: number;
  recentAttempts: Attempt[];
  today?: StudyMetricSummary;
  strongestTopic?: TopicPerformance | null;
  reviewTopic?: TopicPerformance | null;
};

export type StudyMetricSummary = {
  considered: number;
  correct: number;
  errors: number;
  blanks: number;
  safeCorrect: number;
  doubtCorrect: number;
  guessCorrect: number;
  doubts: number;
  guesses: number;
  grossPercent: number;
  masteryPercent: number;
};

export type TopicPerformance = StudyMetricSummary & {
  disciplineId: number;
  disciplineName: string;
  topicId?: number | null;
  topicName: string;
  subtopic?: string | null;
  lastAttemptAt?: string | null;
  reviewScore?: number;
};

export type StatisticsData = {
  period: string;
  from?: string | null;
  to?: string | null;
  summary: StudyMetricSummary;
  byDiscipline: TopicPerformance[];
  byTopic: TopicPerformance[];
  bySubtopic: TopicPerformance[];
  timeline: Array<{
    date: string;
    considered: number;
    grossPercent: number;
    masteryPercent: number;
  }>;
  strongestTopic?: TopicPerformance | null;
  reviewTopic?: TopicPerformance | null;
};

export type ReviewItem = {
  id: number;
  disciplineId: number;
  disciplineName: string;
  topicId?: number | null;
  topicName?: string | null;
  subtopic?: string | null;
  subtopicId?: number | null;
  board?: string | null;
  year?: number | null;
  contest?: string | null;
  sourceType: string;
  status: string;
  lastAttemptAt?: string | null;
  lastResult?: string | null;
  attemptCount: number;
  errorCount: number;
  doubtCount: number;
  guessCount: number;
  lastReviewedAt?: string | null;
  lastSafeCorrectAt?: string | null;
  manualMarked: boolean;
  secureStreak: number;
  reviewStatus: "Em revisão" | "Melhorando" | "Dominada";
  priorityScore: number;
  priorityLevel: "Alta" | "Média" | "Baixa" | "Dominada";
  topicMasteryPercent: number;
};

export type SimulationSummary = {
  id: number;
  title?: string | null;
  status: string;
  timerMode: string;
  timeLimitSeconds?: number | null;
  startedAt: string;
  finishedAt?: string | null;
  elapsedSeconds: number;
  currentPosition: number;
  totalQuestions: number;
  correctCount: number;
  errorCount: number;
  blankCount: number;
  safeCorrectCount: number;
  doubtCorrectCount: number;
  guessCorrectCount: number;
  grossPercent: number;
  masteryPercent: number;
  answeredCount?: number;
};

export type SimulationQuestion = Question & {
  simulationQuestionId: number;
  position: number;
  selectedOption?: string | null;
  confidence: string;
  result?: string | null;
  isCorrect?: boolean | null;
  answeredAt?: string | null;
};

export type SimulationDetail = SimulationSummary & {
  config: Record<string, unknown>;
  questions: SimulationQuestion[];
};

export type ImportSummary = {
  id: number;
  parentImportId?: number | null;
  originalName: string;
  fileType: string;
  sourceKind: string;
  size: number;
  contentHash?: string | null;
  status: string;
  detectedQuestionCount: number;
  notes?: string | null;
  errorMessage?: string | null;
  importedAt: string;
  updatedAt: string;
  progressProcessed?: number;
  progressTotal?: number;
  isFinalized?: boolean;
  visualReviewRequired?: boolean;
  lastActivityAt?: string | null;
  finalizedAt?: string | null;
  pendingCount?: number;
  reviewCount?: number;
  confirmedCount?: number;
};

export type ImportBaseText = {
  id: number;
  importId: number;
  title?: string | null;
  content: string;
  questionRange?: string | null;
  confirmedBaseTextId?: number | null;
  images?: MediaAsset[];
};

export type ImportCandidate = {
  id: number;
  importId: number;
  baseTextCandidateId?: number | null;
  detectedNumber?: string | null;
  rawText?: string | null;
  statement: string;
  answerKey?: string | null;
  comment?: string | null;
  commentOrigin: string;
  commentReviewStatus: string;
  disciplineId?: number | null;
  disciplineName?: string | null;
  topicId?: number | null;
  topicName?: string | null;
  subtopicId?: number | null;
  subtopic?: string | null;
  classificationMethod: string;
  classificationConfidence: string;
  classificationReviewRequired: boolean;
  board?: string | null;
  boardId?: number | null;
  organization?: string | null;
  organizationId?: number | null;
  contest?: string | null;
  contestId?: number | null;
  role?: string | null;
  roleId?: number | null;
  difficulty?: string | null;
  difficultyId?: number | null;
  status?: string;
  year?: number | null;
  confidence: number;
  warnings: string[];
  metadata?: Record<string, string | null>;
  conflicts?: Array<{ field: string; values: string[] }>;
  missingEntities?: Array<{ kind: string; value: string; normalized: string }>;
  visualReviewRequired?: boolean;
  duplicateQuestionIds: number[];
  duplicateDecision?: string | null;
  sourceType: string;
  reviewState: string;
  transcriptionCorrected: boolean;
  confirmedQuestionId?: number | null;
  options: QuestionOption[];
  images?: MediaAsset[];
};

export type ImportDetail = ImportSummary & {
  extractedText?: string | null;
  normalizedText?: string | null;
  baseTexts: ImportBaseText[];
  candidates: ImportCandidate[];
};
