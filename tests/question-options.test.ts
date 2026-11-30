import assert from "node:assert/strict";
import test from "node:test";
import { removeQuestionOption } from "../lib/question-options.ts";

const options = ["A", "B", "C", "D"].map((label, position) => ({ label, position, content: `Texto ${label}` }));
test("remover alternativa anterior preserva o conteúdo correto", () => {
  const result = removeQuestionOption(options, 0, "C");
  assert.equal(result.answerKey, "B");
  assert.equal(result.options.find((option) => option.label === result.answerKey)?.content, "Texto C");
});
test("remover a resposta correta exige um novo gabarito", () => {
  assert.equal(removeQuestionOption(options, 1, "B").answerKey, null);
});
test("remover alternativa preserva anulação ou ausência de gabarito", () => {
  assert.equal(removeQuestionOption(options, 0, "ANULADA").answerKey, "ANULADA");
  assert.equal(removeQuestionOption(options, 0, null).answerKey, null);
  assert.equal(removeQuestionOption(options, 3, "A").answerKey, "A");
});
