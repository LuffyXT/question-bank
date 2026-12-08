import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  createReadingPreferencesStore,
  defaultReadingPreferences,
  parseReadingPreferences,
  readingCssVars,
  readingStorageKey,
} from "../lib/reading-preferences.ts";

function fakeStorage() {
  const values = new Map<string, string>();
  return {
    values,
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => { values.set(key, value); },
    removeItem: (key: string) => { values.delete(key); },
  };
}

test("size decreases, resets to 16 px and increases within a 14–20 px range", () => {
  const store = createReadingPreferencesStore(() => fakeStorage());
  store.update({ size: 0 });
  assert.equal(readingCssVars(store.getSnapshot())["--question-font-size"], "14px");
  store.update({ size: 1 });
  assert.equal(readingCssVars(store.getSnapshot())["--question-font-size"], "16px");
  store.update({ size: 2 });
  assert.equal(readingCssVars(store.getSnapshot())["--question-font-size"], "18px");
  store.update({ size: 3 });
  assert.equal(readingCssVars(store.getSnapshot())["--question-font-size"], "20px");
  assert.equal(parseReadingPreferences('{"size":99,"font":"unknown","spacing":"unknown"}').size, 1);
});

test("font and line spacing change only reading variables", () => {
  const store = createReadingPreferencesStore(() => fakeStorage());
  store.update({ font: "serif", spacing: "wide" });
  const style = readingCssVars(store.getSnapshot());
  assert.equal(style["--question-font-family"], "var(--font-editorial)");
  assert.equal(style["--question-line-height"], "1.8");
  store.update({ font: "comfortable", spacing: "compact" });
  assert.equal(readingCssVars(store.getSnapshot())["--question-font-family"], "var(--font-sans)");
  assert.equal(readingCssVars(store.getSnapshot())["--question-line-height"], "1.45");
});

test("preference survives route remount and is shared in either direction", () => {
  const storage = fakeStorage();
  const resolver = createReadingPreferencesStore(() => storage);
  resolver.update({ size: 0, font: "serif", spacing: "wide" });
  const simulado = createReadingPreferencesStore(() => storage);
  assert.deepEqual(simulado.getSnapshot(), resolver.getSnapshot());
  simulado.update({ size: 2, font: "comfortable" });
  const resolverAgain = createReadingPreferencesStore(() => storage);
  assert.deepEqual(resolverAgain.getSnapshot(), simulado.getSnapshot());
  assert.ok(storage.values.has(readingStorageKey));
  resolverAgain.reset();
  assert.deepEqual(resolverAgain.getSnapshot(), defaultReadingPreferences);
  assert.equal(storage.getItem(readingStorageKey), null);
  assert.deepEqual(createReadingPreferencesStore(() => storage).getSnapshot(), defaultReadingPreferences);
});

test("subscriptions notify without changing unrelated reading settings", () => {
  const storage = fakeStorage();
  const store = createReadingPreferencesStore(() => storage);
  let notifications = 0;
  const unsubscribe = store.subscribe(() => { notifications++; });
  store.update({ font: "serif" });
  assert.equal(store.getSnapshot().spacing, "comfortable");
  assert.equal(notifications, 1);
  unsubscribe();
  store.reset();
  assert.equal(notifications, 1);
});

test("reading typography is scoped to question content, preserving controls and code", () => {
  const css = readFileSync(new URL("../app/globals.css", import.meta.url), "utf8");
  assert.match(css, /\.question-reading :is\(\.study-prose, \.answer-content\)\s*\{[^}]*font-family: var\(--question-font-family\)/);
  assert.doesNotMatch(css, /\.question-reading\s*\{[^}]*font-size:/);
  assert.doesNotMatch(css, /\.question-reading\s+(?:pre|code)\s*\{/);
});
