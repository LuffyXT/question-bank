import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as canonical from "../lib/canonical-values.ts";

// Valores gravados no D1 e trocados com a API: mudar qualquer um exige migração de dados.
test("Valores canônicos: listas exatas, em português e na ordem de exibição", () => {
  assert.deepEqual(canonical.QUESTION_STATUSES, ["Ativa", "Anulada", "Desatualizada", "Sem gabarito", "Em revisão"]);
  assert.deepEqual(canonical.SOURCE_TYPES, ["Oficial", "Material externo", "Manual", "Gerada por IA"]);
  assert.deepEqual(canonical.COMMENT_ORIGINS, ["Material original", "Elaborado pelo professor", "ChatGPT", "Manual", "Não informada"]);
  assert.deepEqual(canonical.COMMENT_REVIEW_STATUSES, ["Revisado", "Não revisado"]);
  assert.deepEqual(canonical.CLASSIFICATION_METHODS, ["Automática", "Confirmada manualmente", "Manual"]);
  assert.deepEqual(canonical.CLASSIFICATION_CONFIDENCES, ["Alta", "Média", "Baixa"]);
  assert.deepEqual(canonical.ANSWER_CONFIDENCES, ["Seguro", "Dúvida", "Chute"]);
  assert.deepEqual(canonical.ATTEMPT_CONFIDENCES, ["Seguro", "Dúvida", "Chute", "Branco"]);
  assert.deepEqual(canonical.SESSION_TYPES, ["Estudo", "Caderno", "Revisão recomendada"]);
  assert.deepEqual(canonical.TIMER_MODES, ["Sem cronômetro", "Crescente", "Tempo limite"]);
  assert.deepEqual(canonical.DUPLICATE_DECISIONS, ["manter", "descartar", "substituir"]);
  assert.deepEqual(canonical.CLOSED_CANDIDATE_STATES, ["Importada", "Descartada", "Removida"]);
  assert.deepEqual(canonical.WEAK_RESULTS, ["ERRO", "ACERTO COM DÚVIDA", "ACERTO POR CHUTE"]);
});

test("Valores canônicos: o módulo não exporta listas fora das fixadas acima", () => {
  const lists = Object.entries(canonical).filter(([, value]) => Array.isArray(value)).map(([name]) => name).sort();
  assert.deepEqual(lists, [
    "ANSWER_CONFIDENCES", "ATTEMPT_CONFIDENCES", "CLASSIFICATION_CONFIDENCES", "CLASSIFICATION_METHODS",
    "CLOSED_CANDIDATE_STATES", "COMMENT_ORIGINS", "COMMENT_REVIEW_STATUSES", "DUPLICATE_DECISIONS",
    "QUESTION_STATUSES", "SESSION_TYPES", "SOURCE_TYPES", "TIMER_MODES", "WEAK_RESULTS",
  ]);
});

test("Valores canônicos: isOneOf exige correspondência exata", () => {
  assert.equal(canonical.isOneOf(canonical.QUESTION_STATUSES, "Em revisão"), true);
  assert.equal(canonical.isOneOf(canonical.QUESTION_STATUSES, "em revisão"), false);
  assert.equal(canonical.isOneOf(canonical.QUESTION_STATUSES, " Ativa"), false);
  assert.equal(canonical.isOneOf(canonical.QUESTION_STATUSES, null), false);
  assert.equal(canonical.isOneOf(canonical.ATTEMPT_CONFIDENCES, "Branco"), true);
  assert.equal(canonical.isOneOf(canonical.ANSWER_CONFIDENCES, "Branco"), false);
});

test("Valores canônicos: o módulo não importa nada (carregado pelo Site, pelo Worker e pelo lib/demo)", () => {
  const source = readFileSync(new URL("../lib/canonical-values.ts", import.meta.url), "utf8");
  assert.doesNotMatch(source, /^\s*import\s/m);
  assert.doesNotMatch(source, /\brequire\(/);
});
