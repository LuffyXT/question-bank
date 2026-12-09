import assert from "node:assert/strict";
import test from "node:test";
import { readdirSync, readFileSync } from "node:fs";

const source=(path:string)=>readFileSync(path,"utf8");

test("tabelas preservam largura mínima e permitem rolagem no espaço estreito",()=>{
  const css=source("app/globals.css");
  assert.doesNotMatch(css,/body\s*\{[^}]*overflow-wrap:\s*anywhere/);
  assert.match(css,/\.responsive-table\s*\{[^}]*min-width:\s*var\(--table-min-width/);
  assert.match(css,/\.responsive-table th\s*\{[^}]*white-space:\s*nowrap/);
  assert.match(css,/@media \(max-width: 767px\)[\s\S]*?\.responsive-table, \.responsive-table tbody\s*\{[^}]*min-width:\s*0/);
  for(const path of ["bank/question-bank","history/history-table","notebook/error-notebook","analytics/statistics-dashboard","mock-exams/simulation-history"]){
    const component=source(`components/${path}.tsx`);
    if(path==="history/history-table"){assert.match(component,/data-history/);assert.match(component,/history-entry/);assert.match(source("components/history/history.css"),/grid-template-columns: minmax\(0,1fr\)/);}else{assert.match(component,/<Table className="responsive-table \[--table-min-width:/,path);assert.match(component,/overflow-x-auto/,path);}
  }
  // Os textos vivem nos catálogos de i18n; o componente referencia as chaves.
  const catalog=readdirSync("lib/i18n/sections").map((file)=>source(`lib/i18n/sections/${file}`)).join("\n");
  for(const path of ["bank/question-bank","history/history-table"]){
    const component=source(`components/${path}.tsx`);
    if(path==="history/history-table"){assert.ok(component.includes("H.classification"));assert.ok(component.includes("H.selectAttempt("));assert.ok(component.includes("H.deleteAttempt("));for(const text of ["Classificação atual da questão","Selecionar tentativa","Excluir tentativa"])assert.ok(catalog.includes(text),text);}else{assert.ok(component.includes('min-w-36">{B.colSubject}'),path);assert.ok(component.includes("B.colSelect"),path);assert.ok(component.includes("data-label={B.colActions}"),path);assert.ok(catalog.includes('colActions: "Ações"'));}
  }
});

test("marcadores de alternativas e badges compactos não se dividem",()=>{
  const css=source("app/globals.css");
  assert.doesNotMatch(css,/\[data-slot="badge"\]\s*\{[^}]*white-space:\s*normal/);
  assert.match(css,/\.answer-option\s*\{[^}]*grid-template-columns:\s*auto 1\.75rem minmax\(0,1fr\)/);
  assert.match(css,/\.answer-marker\s*\{[^}]*white-space:\s*nowrap/);
  assert.match(css,/\.read-only-option\s*\{[^}]*grid-template-columns:\s*1\.75rem minmax\(0,1fr\)/);
  const badge=source("components/ui/badge.tsx");
  assert.match(badge,/shrink-0[^"\n]*whitespace-nowrap/);
  for(const path of ["bank/question-bank","import/question-importer"])
    assert.match(source(`components/${path}.tsx`),/className="read-only-option/,path);
  for(const path of ["practice/question-solver","mock-exams/simulation-runner"])
    assert.match(source(`components/${path}.tsx`),/className="answer-marker/,path);
});
