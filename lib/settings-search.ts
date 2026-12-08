/**
 * Busca local das abas de Configurações → Organização do banco.
 * Ignora maiúsculas/minúsculas e acentos (NFD) e exige que todos os termos
 * digitados apareçam em algum dos campos do item, em qualquer ordem.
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

/** Texto normalizado de um item; pré-calcule para listas grandes (ex.: conteúdo de textos-base). */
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

/** Como filterBySearch, mas os itens já marcados continuam na lista (primeiro), mesmo fora da busca. */
export function filterKeepingSelected<T extends { id: number }>(items: readonly T[], query: string, fields: (item: T) => SearchField[], selected: readonly number[]) {
  const found = filterBySearch(items, query, fields);
  const kept = items.filter((item) => selected.includes(item.id) && !found.includes(item));
  return { visible: [...kept, ...found], matches: found.length };
}
