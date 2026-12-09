import assert from "node:assert/strict";
import test from "node:test";
import { splitStudyText } from "../lib/study-text.ts";
import { DEMO_QUESTION_SEEDS } from "../lib/demo/dataset.ts";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { loadUi } from "./helpers/ui-module.ts";

test("Texto de estudo: blocos indentados viram código com indentação comum removida", () => {
  const segments = splitStudyText("Considere:\n\n    function f(x):\n        return x\n\nQual é o resultado?");
  assert.deepEqual(segments, [
    { kind: "text", text: "Considere:" },
    { kind: "code", code: "function f(x):\n    return x" },
    { kind: "text", text: "Qual é o resultado?" },
  ]);
});

test("Texto de estudo: blocos cercados guardam a linguagem e preservam linhas em branco internas", () => {
  const segments = splitStudyText("Antes\n```python\nvalores = [2, 4]\n\ntotal = sum(valores)\n```\nDepois");
  assert.deepEqual(segments, [
    { kind: "text", text: "Antes" },
    { kind: "code", code: "valores = [2, 4]\n\ntotal = sum(valores)", lang: "python" },
    { kind: "text", text: "Depois" },
  ]);
});

test("Texto de estudo: prosa comum, cerca sem fechamento e recuo sem linha em branco continuam texto", () => {
  assert.deepEqual(splitStudyText("Linha 1\nLinha 2"), [{ kind: "text", text: "Linha 1\nLinha 2" }]);
  assert.deepEqual(splitStudyText("Início\n```\nsem fim"), [{ kind: "text", text: "Início\n```\nsem fim" }]);
  assert.deepEqual(splitStudyText("Item:\n    continuação"), [{ kind: "text", text: "Item:\n    continuação" }]);
  assert.deepEqual(splitStudyText(""), []);
  assert.deepEqual(splitStudyText(null), []);
  assert.deepEqual(splitStudyText("a\r\n\r\n    b\r\n"), [{ kind: "text", text: "a" }, { kind: "code", code: "b" }]);
});

test("Texto de estudo: a questão #102 do demo mostra a busca binária como bloco de código", () => {
  const statement = DEMO_QUESTION_SEEDS.find((question) => question.id === 102)!.statement;
  const code = splitStudyText(statement).filter((segment) => segment.kind === "code");
  assert.equal(code.length, 1);
  assert.match(code[0].kind === "code" ? code[0].code : "", /^function search\(A, n, x\):\n {4}lo ← 0[\s\S]*\n {4}return lo$/);
});

test("Texto de estudo: renderiza <pre><code> só com nós de texto, sem interpretar HTML", () => {
  const { StudyText } = loadUi<typeof import("../components/shared/study-text.tsx")>("components/shared/study-text.tsx");
  const plain = renderToStaticMarkup(createElement(StudyText, { className: "study-prose", text: "<b>texto</b>" }));
  assert.equal(plain, '<p class="study-prose">&lt;b&gt;texto&lt;/b&gt;</p>');
  const html = renderToStaticMarkup(createElement(StudyText, { className: "study-prose study-statement", text: "Veja:\n\n    if a < b: <script>alert(1)</script>\n\nFim" }));
  assert.match(html, /^<div class="study-prose study-statement" data-study-text="">/);
  assert.match(html, /<pre class="study-code" tabindex="0"><code>if a &lt; b: &lt;script&gt;alert\(1\)&lt;\/script&gt;<\/code><\/pre>/);
  assert.doesNotMatch(html, /<script>/);
});
