import assert from "node:assert/strict";
import test from "node:test";
import { classifyAttempt } from "../lib/attempt-result.ts";

test("classifica todos os resultados exibidos após a resposta", () => {
  assert.deepEqual(classifyAttempt("B", "B", "Seguro"), { result: "ACERTO", isCorrect: 1 });
  assert.deepEqual(classifyAttempt("A", "B", "Seguro"), { result: "ERRO", isCorrect: 0 });
  assert.deepEqual(classifyAttempt("B", "B", "Dúvida"), { result: "ACERTO COM DÚVIDA", isCorrect: 1 });
  assert.deepEqual(classifyAttempt("B", "B", "Chute"), { result: "ACERTO POR CHUTE", isCorrect: 1 });
  assert.deepEqual(classifyAttempt(null, "B", "Branco"), { result: "BRANCO", isCorrect: 0 });
  assert.deepEqual(classifyAttempt(null, null, "Branco"), { result: "SEM GABARITO", isCorrect: null });
  assert.deepEqual(classifyAttempt("A", "ANULADA", "Seguro"), { result: "SEM GABARITO", isCorrect: null });
});
