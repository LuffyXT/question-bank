// Attempt history filter shared by Practice (GET /api/questions?history=) and the demo workspace.
// "unanswered" keeps questions with no row in attempts; "answered" keeps questions with at least one.
// No imports: the Site, the API Worker, lib/demo and Node tests all load this file directly.

export const ATTEMPT_HISTORIES = ["all", "unanswered", "answered"] as const;

export type AttemptHistory = (typeof ATTEMPT_HISTORIES)[number];

/** A missing or empty value means "all"; an unknown value returns null (the caller answers 400). */
export function parseAttemptHistory(value: string | null | undefined): AttemptHistory | null {
  const trimmed = (value ?? "").trim();
  if (!trimmed) return "all";
  return (ATTEMPT_HISTORIES as readonly string[]).includes(trimmed) ? (trimmed as AttemptHistory) : null;
}
