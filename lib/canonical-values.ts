// Canonical values stored in D1 and exchanged with the API. They stay in Portuguese: the
// interface translates only the displayed label (lib/i18n/labels.ts), and changing a value
// here means migrating stored data, not editing copy. tests/canonical-values.test.ts pins
// every list.
// No imports: the Site, the API Worker, lib/demo and Node tests all load this file directly.

export const QUESTION_STATUSES = ["Ativa", "Anulada", "Desatualizada", "Sem gabarito", "Em revisão"] as const;

export const SOURCE_TYPES = ["Oficial", "Material externo", "Manual", "Gerada por IA"] as const;

export const COMMENT_ORIGINS = ["Material original", "Elaborado pelo professor", "ChatGPT", "Manual", "Não informada"] as const;

export const COMMENT_REVIEW_STATUSES = ["Revisado", "Não revisado"] as const;

export const CLASSIFICATION_METHODS = ["Automática", "Confirmada manualmente", "Manual"] as const;

export const CLASSIFICATION_CONFIDENCES = ["Alta", "Média", "Baixa"] as const;

/** Confidence the student picks for an answer. */
export const ANSWER_CONFIDENCES = ["Seguro", "Dúvida", "Chute"] as const;

/** Confidence stored on an attempt: an answer confidence, or "Branco" for a blank mock exam answer. */
export const ATTEMPT_CONFIDENCES = [...ANSWER_CONFIDENCES, "Branco"] as const;

export const SESSION_TYPES = ["Estudo", "Caderno", "Revisão recomendada"] as const;

export const TIMER_MODES = ["Sem cronômetro", "Crescente", "Tempo limite"] as const;

/** What to do with an import candidate that duplicates an existing question. */
export const DUPLICATE_DECISIONS = ["manter", "descartar", "substituir"] as const;

/** Import candidate states that can no longer be reviewed or edited. */
export const CLOSED_CANDIDATE_STATES = ["Importada", "Descartada", "Removida"] as const;

/** Attempt results that put a question back in review: a wrong answer, or a right one that was unsure or guessed. */
export const WEAK_RESULTS = ["ERRO", "ACERTO COM DÚVIDA", "ACERTO POR CHUTE"] as const;

/** True when `value` is one of the canonical values in `list` (exact match, no trimming). */
export function isOneOf<T extends string>(list: readonly T[], value: unknown): value is T {
  return (list as readonly unknown[]).includes(value);
}
