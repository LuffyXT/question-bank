import assert from "node:assert/strict";
import test from "node:test";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { loadUi } from "./helpers/ui-module.ts";

const root = resolve(import.meta.dirname, "..");
const { localizeMessage, localizePayload, hasServerTranslation } = loadUi<typeof import("../lib/i18n/server-messages.ts")>("lib/i18n/server-messages.ts");

// Código cujas mensagens chegam ao usuário pela API (ou pelo cliente, no caso dos lotes).
const SOURCES = ["worker/index.ts", "worker/domain", "worker/r2-native.ts", "lib/server", "lib/question-validation.ts", "lib/media-validation.ts", "lib/import-parser.ts", "lib/import-batch.ts", "lib/client-meta.ts", "lib/client-file-extract.ts"];
// Linhas que produzem mensagens: campos de erro/mensagem, rótulos de impacto, avisos e exceções.
const MESSAGE_LINE = /\b(error|message|reason)\s*:|relation\(|warnings\.push\(|Error\(|questionConsequence|throw /;
// Valores canônicos e dados gravados (não são mensagens): ficam iguais em qualquer idioma.
const NOT_MESSAGES = new Set([
  "Unauthorized", "Invalid body", "Em revisão", "Gabarito não identificado", "Bearer ${secret}",
]);

function files(path: string): string[] {
  const full = resolve(root, path);
  if (!statSync(full).isDirectory()) return [full];
  return readdirSync(full, { withFileTypes: true }).flatMap((entry) => entry.isDirectory() ? files(relative(root, join(full, entry.name))) : /\.tsx?$/.test(entry.name) ? [join(full, entry.name)] : []);
}

// Placeholders de exemplo para conferir as mensagens interpoladas.
function sample(template: string) {
  return template
    .replace(/Ficarão sem \$\{label\}/, "Ficarão sem banca")
    .replace(/^\$\{label\} inválido/, "Status da questão inválido")
    .replace(/^\$\{context\}:/, "Questão 3:")
    .replace(/“\$\{[^}]+\}”/g, "“Cadastro X”")
    .replace(/\$\{[^}]+\}/g, "3");
}

test("i18n servidor: toda mensagem em português da API tem tradução para inglês", () => {
  const missing: string[] = [];
  for (const file of SOURCES.flatMap(files)) {
    const lines = readFileSync(file, "utf8").split(/\r?\n/);
    lines.forEach((line, index) => {
      if (!MESSAGE_LINE.test(line)) return;
      for (const match of line.matchAll(/"((?:[^"\\]|\\.)*)"|`((?:[^`\\]|\\.)*)`/g)) {
        const value = match[1] ?? match[2];
        if (!/^[A-ZÀ-Ú$]/.test(value) || !/[a-zà-ú]{3}/.test(value) || !/\s|\.$/.test(value)) continue;
        if (/^(SELECT|INSERT|UPDATE|DELETE|WITH|EXISTS|NOT EXISTS|CASE)\b/.test(value) || NOT_MESSAGES.has(value)) continue;
        if (/^[\x20-\x7E]*$/.test(value) && !/\b(não|de|do|da|em|para|com)\b/.test(value)) continue; // já em inglês
        if (!hasServerTranslation(sample(value))) missing.push(`${relative(root, file)}:${index + 1} ${value}`);
      }
    });
  }
  assert.deepEqual(missing, [], `Mensagens sem tradução em lib/i18n/server-messages.ts:\n${missing.join("\n")}`);
});

test("i18n servidor: traduz mensagens, templates e impacto só em inglês e só em campos de mensagem", () => {
  assert.equal(localizeMessage("Questão não encontrada.", "en"), "Question not found.");
  assert.equal(localizeMessage("Questão não encontrada.", "pt-BR"), "Questão não encontrada.");
  assert.equal(localizeMessage("Questão #42 excluída permanentemente.", "en"), "Question #42 permanently deleted.");
  assert.equal(localizeMessage("Cadastro excluído; 1 questão(ões) desvinculada(s), nenhuma apagada.", "en"), "Entry deleted; 1 question unlinked, none deleted.");
  assert.equal(localizeMessage("Ficarão sem órgão. Nenhuma questão será apagada.", "en"), "They will no longer have an institution. No question will be deleted.");
  assert.equal(localizeMessage("Mensagem desconhecida.", "en"), "Mensagem desconhecida.");

  const payload = {
    error: "Simulado não encontrado.",
    impact: { name: "Questões", dependencies: [{ label: "Tentativas", count: 2, consequence: "Serão excluídas." }] },
    question: { status: "Anulada", difficulty: "Média", statement: "Questão não encontrada.", options: [{ label: "A", content: "Imagens" }] },
    warnings: ["Gabarito não identificado.", "texto livre"],
  };
  assert.deepEqual(localizePayload(payload, "en"), {
    error: "Mock exam not found.",
    impact: { name: "Questões", dependencies: [{ label: "Attempts", count: 2, consequence: "They will be deleted." }] },
    question: { status: "Anulada", difficulty: "Média", statement: "Questão não encontrada.", options: [{ label: "A", content: "Imagens" }] },
    warnings: ["Answer key not identified.", "texto livre"],
  });
  assert.equal(localizePayload({ impact: { name: "Simulado #7" } }, "en").impact.name, "Mock exam #7");
  assert.deepEqual(localizePayload(payload, "pt-BR"), payload);
});
