/** An optional, four-digit year stored directly on a question. */
export function parseQuestionYear(value: unknown): number | null | undefined {
  if (value === null || value === undefined || value === "") return null;
  if (typeof value !== "string" && typeof value !== "number") return undefined;
  const raw = String(value).trim();
  if (!raw) return null;
  return /^[0-9]{4}$/.test(raw) && Number(raw) >= 1000 ? Number(raw) : undefined;
}
