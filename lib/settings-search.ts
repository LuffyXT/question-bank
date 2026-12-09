/**
 * Local search for the catalog tabs in Settings.
 * Ignores case and accents (NFD) and requires every typed term to appear in
 * one of the item's fields, in any order.
 */

export type SearchField = string | number | null | undefined;

const FIELD_SEPARATOR = "\u0000";

export function normalizeSearchText(value: string) {
  return value
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLocaleLowerCase("pt-BR")
    .replace(/\s+/g, " ")
    .trim();
}

export function searchTerms(query: string) {
  const normalized = normalizeSearchText(query);
  return normalized ? normalized.split(" ") : [];
}

/** Normalised text of an item; precompute it for large lists (e.g. passage content). */
export function searchHaystack(fields: SearchField[]) {
  return fields
    .filter((field) => field !== null && field !== undefined && field !== "")
    .map((field) => normalizeSearchText(String(field)))
    .join(FIELD_SEPARATOR);
}

export function matchesSearch(haystack: string, terms: string[]) {
  return terms.every((term) => haystack.includes(term));
}

export function filterBySearch<T>(items: readonly T[], query: string, fields: (item: T) => SearchField[]) {
  const terms = searchTerms(query);
  if (!terms.length) return [...items];
  return items.filter((item) => matchesSearch(searchHaystack(fields(item)), terms));
}

/** Like filterBySearch, but already checked items stay in the list (first), even when they do not match. */
export function filterKeepingSelected<T extends { id: number }>(items: readonly T[], query: string, fields: (item: T) => SearchField[], selected: readonly number[]) {
  const found = filterBySearch(items, query, fields);
  const kept = items.filter((item) => selected.includes(item.id) && !found.includes(item));
  return { visible: [...kept, ...found], matches: found.length };
}
