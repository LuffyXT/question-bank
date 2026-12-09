import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import test from "node:test";

import { createDemoState } from "../lib/demo/state.ts";
import { DEMO_MEDIA, demoMediaBytes } from "../lib/demo/media.ts";

// Real exam questions from third parties are copyrighted. Private study material lives only
// in git-ignored *-private/ folders and must never reach the repository or the demo workspace.
const PRIVATE_FOLDER = /[\w.-]+-private\//i;
const THIRD_PARTY = /©|\bcopyright\b|\ball rights reserved\b|\bpast papers?\b/i;

function assertOriginal(text: string, label: string) {
  assert.doesNotMatch(text, PRIVATE_FOLDER, label);
  assert.doesNotMatch(text, THIRD_PARTY, label);
}

test("Modo demo: dataset, figuras e código do demo são originais e não citam material privado", () => {
  for (const file of readdirSync("lib/demo").filter((name) => name.endsWith(".ts"))) {
    assertOriginal(readFileSync(`lib/demo/${file}`, "utf8"), `lib/demo/${file}`);
  }
  // The seeded workspace a visitor receives (questions, passages, catalog, history).
  const state = createDemoState();
  assertOriginal(JSON.stringify(state), "seeded demo state");
  // Every seeded question is original: none claims to come from an official exam.
  assert.ok(state.questions.length > 0);
  for (const question of state.questions) {
    assert.notEqual(question.sourceType, "Oficial", `question ${question.id}`);
  }
  assert.equal(DEMO_MEDIA.length, 4);
  for (const figure of DEMO_MEDIA) {
    // The rendered SVG, its file name and its alt text.
    assertOriginal(new TextDecoder().decode(demoMediaBytes(figure.id)!), figure.originalName);
    assertOriginal(`${figure.originalName} ${figure.altText}`, figure.originalName);
  }
});

test("Modo demo: as pastas privadas ficam fora do Git", () => {
  assert.match(readFileSync(".gitignore", "utf8"), /^\/\*-private\/$/m);
});
