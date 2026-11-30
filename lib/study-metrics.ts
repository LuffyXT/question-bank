export const MASTERY_WEIGHTS = {
  safeCorrect: 1,
  doubtCorrect: 0.6,
  guessCorrect: 0.25,
  error: 0,
  blank: 0,
} as const;

export const REVIEW_PRIORITY_CONFIG = {
  errorWeight: 12,
  doubtWeight: 7,
  guessWeight: 6,
  manualMarkWeight: 18,
  recentBadWeight: 14,
  maxHistoryEvents: 5,
  maxStalenessWeight: 24,
  stalenessPerDay: 1.5,
  noSafeCorrectWeight: 12,
  maxSafeStalenessWeight: 12,
  safeStalenessPerDay: 0.5,
  lowTopicMasteryWeight: 25,
  attemptVolumeWeight: 0.5,
  maxAttemptsForVolume: 10,
  safeStreakReduction: 18,
  highThreshold: 70,
  mediumThreshold: 40,
} as const;

export const REVIEW_STATUSES = {
  reviewing: "Em revisão",
  improving: "Melhorando",
  mastered: "Dominada",
} as const;

export type AttemptForMetrics = {
  isCorrect: boolean | number | null;
  confidence: string;
  result?: string | null;
};

export type AggregateMetrics = {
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

export function isSafeCorrect(attempt: AttemptForMetrics) {
  return Boolean(attempt.isCorrect) && attempt.confidence === "Seguro";
}

export function masteryWeight(attempt: AttemptForMetrics) {
  if (!attempt.isCorrect) return 0;
  if (attempt.confidence === "Dúvida") return MASTERY_WEIGHTS.doubtCorrect;
  if (attempt.confidence === "Chute") return MASTERY_WEIGHTS.guessCorrect;
  return MASTERY_WEIGHTS.safeCorrect;
}

export function calculateMetrics(attempts: AttemptForMetrics[]): AggregateMetrics {
  const metrics: AggregateMetrics = {
    considered: attempts.length,
    correct: 0,
    errors: 0,
    blanks: 0,
    safeCorrect: 0,
    doubtCorrect: 0,
    guessCorrect: 0,
    doubts: 0,
    guesses: 0,
    grossPercent: 0,
    masteryPercent: 0,
  };
  let masteryTotal = 0;

  for (const attempt of attempts) {
    if (attempt.confidence === "Dúvida") metrics.doubts += 1;
    if (attempt.confidence === "Chute") metrics.guesses += 1;
    if (attempt.result === "BRANCO" || attempt.confidence === "Branco") {
      metrics.blanks += 1;
    }
    if (attempt.isCorrect) {
      metrics.correct += 1;
      if (attempt.confidence === "Dúvida") metrics.doubtCorrect += 1;
      else if (attempt.confidence === "Chute") metrics.guessCorrect += 1;
      else metrics.safeCorrect += 1;
    } else if (attempt.result !== "BRANCO" && attempt.confidence !== "Branco") {
      metrics.errors += 1;
    }
    masteryTotal += masteryWeight(attempt);
  }

  metrics.grossPercent = metrics.considered
    ? Math.round((metrics.correct / metrics.considered) * 100)
    : 0;
  metrics.masteryPercent = metrics.considered
    ? Math.round((masteryTotal / metrics.considered) * 100)
    : 0;
  return metrics;
}

export type PriorityInput = {
  errors: number;
  doubts: number;
  guesses: number;
  daysSinceLastAttempt: number | null;
  daysSinceLastSafeCorrect: number | null;
  attempts: number;
  topicMasteryPercent: number;
  manualMarked: boolean;
  secureStreak: number;
  lastResult?: string | null;
};

export type PriorityLevel = "Alta" | "Média" | "Baixa" | "Dominada";

export function calculateReviewPriority(input: PriorityInput) {
  const config = REVIEW_PRIORITY_CONFIG;
  const cap = (value: number) => Math.min(Math.max(value, 0), config.maxHistoryEvents);
  let score = 0;
  score += cap(input.errors) * config.errorWeight;
  score += cap(input.doubts) * config.doubtWeight;
  score += cap(input.guesses) * config.guessWeight;
  score += input.manualMarked ? config.manualMarkWeight : 0;
  score += ["ERRO", "ACERTO COM DÚVIDA", "ACERTO POR CHUTE"].includes(input.lastResult || "")
    ? config.recentBadWeight
    : 0;
  score += Math.min(
    Math.max(input.daysSinceLastAttempt ?? 0, 0) * config.stalenessPerDay,
    config.maxStalenessWeight,
  );
  score += input.daysSinceLastSafeCorrect === null
    ? config.noSafeCorrectWeight
    : Math.min(
        Math.max(input.daysSinceLastSafeCorrect, 0) * config.safeStalenessPerDay,
        config.maxSafeStalenessWeight,
      );
  score +=
    (1 - Math.min(Math.max(input.topicMasteryPercent, 0), 100) / 100) *
    config.lowTopicMasteryWeight;
  score +=
    Math.min(Math.max(input.attempts, 0), config.maxAttemptsForVolume) *
    config.attemptVolumeWeight;
  score -= Math.min(input.secureStreak, 3) * config.safeStreakReduction;
  score = Math.max(0, Math.round(score));

  let level: PriorityLevel;
  if (input.secureStreak >= 2 && score < config.mediumThreshold) level = "Dominada";
  else if (score >= config.highThreshold) level = "Alta";
  else if (score >= config.mediumThreshold) level = "Média";
  else level = "Baixa";

  return { score, level };
}

export function reviewStatus(secureStreak: number) {
  if (secureStreak >= 2) return REVIEW_STATUSES.mastered;
  if (secureStreak >= 1) return REVIEW_STATUSES.improving;
  return REVIEW_STATUSES.reviewing;
}

export function daysSince(value: string | null | undefined, now = new Date()) {
  if (!value) return null;
  const normalized = value.includes("T") ? value : `${value.replace(" ", "T")}Z`;
  const date = new Date(normalized);
  if (Number.isNaN(date.getTime())) return null;
  return Math.max(0, Math.floor((now.getTime() - date.getTime()) / 86_400_000));
}

export const MASTERY_SQL = `CASE
  WHEN a.is_correct = 1 AND a.confidence = 'Dúvida' THEN 0.60
  WHEN a.is_correct = 1 AND a.confidence = 'Chute' THEN 0.25
  WHEN a.is_correct = 1 THEN 1.00
  ELSE 0.00
END`;
