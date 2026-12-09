import { searchTerms } from "@/lib/settings-search";

/**
 * Server-side question search (Bank and Practice), with the same rule as the local search
 * (lib/settings-search.ts): ignores case and accents and requires every term, in any order.
 * "#123" searches only the ID; a number without "#" searches the ID or the number in the text.
 *
 * D1's SQLite neither strips accents nor folds case outside ASCII, so the searched text goes
 * through lower() and a replacement of the Portuguese accented letters.
 * The queries need the aliases q (questions), t (topics) and bt (base_texts).
 */

const ACCENTED: Array<[string, string]> = [
  ..."àáâãäå".split("").map((c) => [c, "a"] as [string, string]), ..."ÀÁÂÃÄÅ".split("").map((c) => [c, "a"] as [string, string]),
  ..."èéêë".split("").map((c) => [c, "e"] as [string, string]), ..."ÈÉÊË".split("").map((c) => [c, "e"] as [string, string]),
  ..."ìíîï".split("").map((c) => [c, "i"] as [string, string]), ..."ÌÍÎÏ".split("").map((c) => [c, "i"] as [string, string]),
  ..."òóôõö".split("").map((c) => [c, "o"] as [string, string]), ..."ÒÓÔÕÖ".split("").map((c) => [c, "o"] as [string, string]),
  ..."ùúûü".split("").map((c) => [c, "u"] as [string, string]), ..."ÙÚÛÜ".split("").map((c) => [c, "u"] as [string, string]),
  ["ç", "c"], ["Ç", "c"], ["ñ", "n"], ["Ñ", "n"], ["ý", "y"], ["ÿ", "y"], ["Ý", "y"],
];

/** SQL expression that normalises `expression` like normalizeSearchText (lowercase, no accents). */
export function normalizedSql(expression: string) {
  return ACCENTED.reduce((sql, [from, to]) => `replace(${sql},'${from}','${to}')`, `lower(${expression})`);
}

const SEARCHED_TEXT = normalizedSql([
  "q.statement", "bt.title", "bt.content", "q.board", "q.role", "t.name", "COALESCE(q.comment, q.explanation)",
].map((column) => `COALESCE(${column},'')`).join(" || ' ' || "));

/** Term cap: each term becomes a condition, and D1 accepts at most 100 parameters per query. */
export const MAX_SEARCH_TERMS = 8;

const likeEscaped = (term: string) => term.replace(/[\\%_]/g, (char) => `\\${char}`);

export function questionSearchCondition(query: string | null | undefined): { sql: string; bindings: Array<string | number> } | null {
  const terms = searchTerms(query ?? "").slice(0, MAX_SEARCH_TERMS);
  if (!terms.length) return null;
  const parts: string[] = [];
  const bindings: Array<string | number> = [];
  for (const term of terms) {
    const id = /^#(\d+)$/.exec(term)?.[1];
    if (id) { parts.push("q.id = ?"); bindings.push(Number(id)); continue; }
    if (/^\d+$/.test(term)) { parts.push(`(q.id = ? OR ${SEARCHED_TEXT} LIKE ? ESCAPE '\\')`); bindings.push(Number(term), `%${term}%`); continue; }
    parts.push(`${SEARCHED_TEXT} LIKE ? ESCAPE '\\'`);
    bindings.push(`%${likeEscaped(term)}%`);
  }
  return { sql: `(${parts.join(" AND ")})`, bindings };
}
