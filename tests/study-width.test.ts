import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { defaultReadingPreferences, readingCssVars } from "../lib/reading-preferences.ts";

const css=readFileSync("app/globals.css","utf8");

test("Resolver e Simulados limitam texto-base, enunciado e alternativas a ~70 caracteres por linha",()=>{
  assert.match(css,/\.question-reading :is\(\.study-prose, \.answer-content\)\s*\{\s*max-width:\s*70ch;\s*\}/);
  assert.doesNotMatch(css,/\[data-solver-session\]\.study-page\s*\{[^}]*max-width:\s*100%/);
  for(const path of ["components/practice/question-solver.tsx","components/mock-exams/simulation-runner.tsx"]){
    const source=readFileSync(path,"utf8");
    assert.match(source,/className="question-reading|className="study-page question-reading"/,path);
    assert.match(source,/<StudyText className="study-prose" text=\{question\.baseTextContent\} \/>/,path);
    assert.match(source,/<StudyText className="study-prose study-statement" text=\{question\.statement\} \/>/,path);
    assert.doesNotMatch(source,/study-prose font-medium/,path);
    assert.match(source,/answer-option \$\{/,path);
    assert.doesNotMatch(source,/(?:max-w-|w-\[|maxWidth:).*(?:question\.statement|question\.baseTextContent)/,path);
  }
});

test("alternativas mantêm a coluna de texto flexível, sem altura fixa, inclusive a 20 px",()=>{
  const option=css.match(/\.answer-option\s*\{([^}]*)\}/)?.[1]??"";
  assert.match(option,/grid-template-columns:\s*auto 1\.75rem minmax\(0,1fr\)/);
  assert.doesNotMatch(option,/(?:max-)?height:/);
  assert.match(css,/\.answer-content\s*\{[^}]*min-width:\s*0/);
  assert.match(css,/\.question-reading :is\(\.study-prose, \.answer-content\)\s*\{[^}]*font-size:\s*var\(--question-font-size\);[^}]*line-height:\s*var\(--question-line-height\)/);
  assert.equal(readingCssVars({...defaultReadingPreferences,size:3})["--question-font-size"],"20px");
  assert.match(css,/@media \(max-width: 767px\)[\s\S]*?\[data-slot="card-header"\], \[data-slot="card-content"\], \[data-slot="card-footer"\]\s*\{\s*padding-inline:\s*1rem/);
});
