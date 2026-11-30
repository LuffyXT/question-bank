import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";

const source=(path:string)=>readFileSync(path,"utf8");

test("tabelas preservam largura mínima e permitem rolagem no espaço estreito",()=>{
  const css=source("app/globals.css");
  assert.doesNotMatch(css,/body\s*\{[^}]*overflow-wrap:\s*anywhere/);
  assert.match(css,/\.responsive-table\s*\{[^}]*min-width:\s*var\(--table-min-width/);
  assert.match(css,/\.responsive-table th\s*\{[^}]*white-space:\s*nowrap/);
  assert.match(css,/@media \(max-width: 767px\)[\s\S]*?\.responsive-table, \.responsive-table tbody\s*\{[^}]*min-width:\s*0/);
  for(const path of ["question-bank","history-table","error-notebook","statistics-dashboard","simulation-history"]){
    const component=source(`components/${path}.tsx`);
    if(path==="history-table"){assert.match(component,/data-history/);assert.match(component,/history-entry/);assert.match(source("components/history.css"),/grid-template-columns: minmax\(0,1fr\)/);}else{assert.match(component,/<Table className="responsive-table \[--table-min-width:/,path);assert.match(component,/overflow-x-auto/,path);}
  }
  for(const path of ["question-bank","history-table"]){
    const component=source(`components/${path}.tsx`);
    if(path==="history-table"){assert.match(component,/Classificação atual da questão/);assert.match(component,/Selecionar tentativa/);assert.match(component,/Excluir tentativa/);}else{assert.match(component,/min-w-36">Disciplina/,path);assert.match(component,/Selecionar/,path);assert.match(component,/data-label="Ações"/,path);}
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
  for(const path of ["question-bank","question-importer"])
    assert.match(source(`components/${path}.tsx`),/className="read-only-option/,path);
  for(const path of ["question-solver","simulation-runner"])
    assert.match(source(`components/${path}.tsx`),/className="answer-marker/,path);
});
