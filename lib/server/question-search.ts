import { searchTerms } from "@/lib/settings-search";

/**
 * Busca de questões no servidor (Banco e Resolver), com a mesma regra da busca local
 * (lib/settings-search.ts): ignora maiúsculas e acentos e exige todos os termos, em qualquer ordem.
 * "#123" procura só o ID; um número sem "#" procura o ID ou o número no texto.
 *
 * O SQLite do D1 não remove acentos nem converte maiúsculas fora do ASCII, então o texto
 * pesquisado passa por lower() e por uma troca das letras acentuadas do português.
 * As consultas precisam dos aliases q (questions), t (topics) e bt (base_texts).
 */

const ACCENTED: Array<[string, string]> = [
  ..."àáâãäå".split("").map((c) => [c, "a"] as [string, string]), ..."ÀÁÂÃÄÅ".split("").map((c) => [c, "a"] as [string, string]),
  ..."èéêë".split("").map((c) => [c, "e"] as [string, string]), ..."ÈÉÊË".split("").map((c) => [c, "e"] as [string, string]),
  ..."ìíîï".split("").map((c) => [c, "i"] as [string, string]), ..."ÌÍÎÏ".split("").map((c) => [c, "i"] as [string, string]),
  ..."òóôõö".split("").map((c) => [c, "o"] as [string, string]), ..."ÒÓÔÕÖ".split("").map((c) => [c, "o"] as [string, string]),
  ..."ùúûü".split("").map((c) => [c, "u"] as [string, string]), ..."ÙÚÛÜ".split("").map((c) => [c, "u"] as [string, string]),
  ["ç", "c"], ["Ç", "c"], ["ñ", "n"], ["Ñ", "n"], ["ý", "y"], ["ÿ", "y"], ["Ý", "y"],
];

/** Expressão SQL que normaliza `expression` como normalizeSearchText (minúsculas, sem acentos). */
export function normalizedSql(expression: string) {
  return ACCENTED.reduce((sql, [from, to]) => `replace(${sql},'${from}','${to}')`, `lower(${expression})`);
}

const SEARCHED_TEXT = normalizedSql([
  "q.statement", "bt.title", "bt.content", "q.board", "q.role", "t.name", "COALESCE(q.comment, q.explanation)",
].map((column) => `COALESCE(${column},'')`).join(" || ' ' || "));

/** Limite de termos: cada um vira uma condição, e o D1 aceita no máximo 100 parâmetros por consulta. */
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
