import assert from "node:assert/strict";
import test from "node:test";
import { filterBySearch, matchesSearch, normalizeSearchText, searchHaystack, searchTerms } from "../lib/settings-search.ts";

test("Busca local: normaliza acentos (NFD), cedilha, maiúsculas e espaços", () => {
  assert.equal(normalizeSearchText("  Língua   PORTUGUESA  "), "lingua portuguesa");
  assert.equal(normalizeSearchText("Licitação e Órgãos"), "licitacao e orgaos");
  assert.equal(normalizeSearchText("Regência\tVerbal\n"), "regencia verbal");
  assert.equal(normalizeSearchText("   "), "");
});

test("Busca local: termos vazios não filtram nada", () => {
  assert.deepEqual(searchTerms(""), []);
  assert.deepEqual(searchTerms("   "), []);
  const items = [{ name: "A" }, { name: "B" }];
  const result = filterBySearch(items, "  ", (item) => [item.name]);
  assert.deepEqual(result, items);
  assert.notEqual(result, items, "devolve uma cópia, não a lista original");
});

test("Busca local: todos os termos precisam aparecer, em qualquer ordem e campo", () => {
  const haystack = searchHaystack(["Concordância verbal", "Língua Portuguesa → Concordância"]);
  assert.ok(matchesSearch(haystack, searchTerms("verbal LINGUA")));
  assert.ok(matchesSearch(haystack, searchTerms("concordancia")));
  assert.ok(!matchesSearch(haystack, searchTerms("verbal regencia")));
});

test("Busca local: ignora campos nulos e aceita números (IDs)", () => {
  const items = [
    { id: 91, title: "Texto compartilhado", parent: null },
    { id: 92, title: null, parent: undefined },
  ];
  const fields = (item: (typeof items)[number]) => [item.title ?? "Sem título", item.parent, item.id, `#${item.id}`];
  assert.deepEqual(filterBySearch(items, "#92", fields).map((item) => item.id), [92]);
  assert.deepEqual(filterBySearch(items, "sem titulo", fields).map((item) => item.id), [92]);
  assert.deepEqual(filterBySearch(items, "COMPARTILHADO", fields).map((item) => item.id), [91]);
  assert.deepEqual(filterBySearch(items, "null", fields), []);
});

test("Busca local: um termo não casa atravessando a fronteira entre campos", () => {
  const haystack = searchHaystack(["Direito", "Administrativo"]);
  assert.ok(!matchesSearch(haystack, ["direitoadministrativo"]));
  assert.ok(!matchesSearch(haystack, ["direito administrativo"]));
  assert.ok(matchesSearch(haystack, searchTerms("direito administrativo")));
});
