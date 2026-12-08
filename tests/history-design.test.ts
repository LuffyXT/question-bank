import assert from "node:assert/strict";
import test from "node:test";
import {readFileSync} from "node:fs";
import {execFileSync} from "node:child_process";
import {createHash} from "node:crypto";
import ts from "typescript";
import {assertHistoryOutsideDeletion,assertAttemptsOutsideDeletion,assertWorkerHistoryTestAddition} from "./helpers/history-delete-contract.ts";
import {settingsContract} from "./helpers/settings-contract.ts";
import {postcss,themeTokens,contrast} from "./helpers/design-theme.ts";
const snapshot=JSON.parse(readFileSync("tests/fixtures/history-engine.json","utf8"));
const source=readFileSync("components/history-table.tsx","utf8"),css=readFileSync("components/history.css","utf8");
const hash=(s:string)=>createHash("sha256").update(s).digest("hex");
function contracts(text:string,name="HistoryTable"){const sf=ts.createSourceFile("history.tsx",text,ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX),functions:Record<string,string>={},handlers:string[]=[];
 function walk(n:ts.Node){if(ts.isFunctionDeclaration(n)&&n.name?.text===name)functions[name]=hash(n.body!.statements.filter(s=>!ts.isReturnStatement(s)).map(s=>s.getText(sf)).join("\n"));if(ts.isFunctionDeclaration(n)&&n.name?.text==="formatDate")functions.formatDate=hash(n.getText(sf));if(ts.isJsxAttribute(n)&&/^on[A-Z]/.test(n.name.getText(sf))&&n.initializer&&ts.isJsxExpression(n.initializer)&&n.initializer.expression)handlers.push(n.initializer.expression.getText(sf));ts.forEachChild(n,walk);}walk(sf);return {functions,handlers:handlers.sort()};}
test("Histórico: estados/effects fora da exclusão, datas e 14 callbacks preservados literalmente",()=>{
 const {base,...expected}=snapshot;assert.equal(base,"68ae3746a147e19cd0e2c2f4632e3e583cad837b");assert.equal(expected.handlers.length,14);assert.deepEqual(contracts(execFileSync("git",["show",`${base}:components/history-table.tsx`],{encoding:"utf8"})),expected);assertHistoryOutsideDeletion(source,execFileSync("git",["show","8f25940640a3fab61ac0517cc9931fe93e385e4d:components/history-table.tsx"],{encoding:"utf8"}));assert.deepEqual(contracts(source).handlers,expected.handlers);assert.equal(contracts(source).functions.formatDate,expected.functions.formatDate);
});
test("Histórico: Worker 9C, contratos, páginas e fundação P3 permanecem intactos",()=>{
 for(const path of ["lib/server/classifications.ts","worker/domain/api/classifications/route.ts","tests/classification-integrity.test.ts","tests/worker-integration.test.ts","worker/domain/api/attempts/route.ts","app/api/attempts/route.ts","app/historico/page.tsx","lib/attempt-result.ts","lib/types.ts","lib/client-meta.ts","components/app-shell.tsx","components/dashboard.tsx","components/question-solver.tsx","components/simulation-builder.tsx","components/simulation-runner.tsx","components/simulation-history.tsx","components/question-bank.tsx","components/question-form.tsx","components/question-importer.tsx","components/classification-review.tsx","components/statistics-dashboard.tsx","components/settings-panel.tsx","components/reading-settings.tsx","lib/reading-preferences.ts","app/globals.css"]){
  const current=readFileSync(path,"utf8"),previous=execFileSync("git",["show",`${snapshot.base}:${path}`],{encoding:"utf8"});
  // Etapa 11 authorizes the statistics presentation; its engine and callbacks stay exact.
  if(path==="worker/domain/api/attempts/route.ts")assertAttemptsOutsideDeletion(current,previous);else if(path==="tests/worker-integration.test.ts")assertWorkerHistoryTestAddition(current,previous);else if(path==="components/statistics-dashboard.tsx")assert.deepEqual(contracts(current,"StatisticsDashboard"),contracts(previous,"StatisticsDashboard"),path);else if(path==="components/settings-panel.tsx")assert.deepEqual(settingsContract(current),settingsContract(previous),path);else assert.equal(current,previous,path);
 }
});
test("Histórico: DTO, ordenação e paginação são os existentes, sem nova métrica",()=>{
 const backend=readFileSync("worker/domain/api/attempts/route.ts","utf8");assert.match(backend,/ORDER BY a.answered_at DESC, a.id DESC/);assert.match(backend,/a.session_type AS sessionType, a.simulation_id AS simulationId/);assert.match(source,/limit: "100", offset: String\(page \* 100\)/);assert.doesNotMatch(source,/getTime\(|Date.now\(|isCorrect\s*\?|fetch\([^\n]*(?:statistics|dashboard)/);assert.match(source+readFileSync('lib/i18n/sections/history.ts','utf8'),/Classificação atual da questão/);
});
test("Histórico: CSS estritamente local usa tokens e largura efetiva sem clipping global",async()=>{
 const result=await postcss([]).process(css,{from:"components/history.css"});assert.ok(result.css);const global=readFileSync("app/globals.css","utf8");for(const[,name]of css.matchAll(/var\(--([\w-]+)\)/g))assert.ok(global.includes(`--${name}:`),name);
 assert.doesNotMatch(css,/#[a-f\d]{3,8}\b|transition-all|overflow-x:\s*hidden|position:\s*(?:fixed|sticky)|\[data-history\] button\s*\{/);assert.match(css,/@container history/);assert.match(css,/white-space: pre-wrap/);assert.match(css,/overflow-wrap: anywhere/);assert.match(css,/prefers-reduced-motion/);
 function walk(node:typeof result.root){if(node.type==="rule")assert.ok(node.selector?.includes("[data-history]")||node.selector?.includes("[data-history-select]")||node.selector?.includes("[data-history-dialog]"),node.selector);for(const child of node.nodes??[])walk(child as typeof result.root);}walk(result.root);
});
test("Histórico: checkbox 16px/24px é separado do alvo de toque e botões de ação",()=>{
 assert.match(css,/\[data-slot=checkbox\] \{ width: 1rem; height: 1rem; min-width: 1rem; min-height: 1rem/);assert.match(css,/@media \(max-width: 767px\)[\s\S]*width: 1.5rem; height: 1.5rem/);assert.match(css,/history-checkbox-target[^}]*min-height: var\(--control-touch-height\)/);assert.match(css,/\[data-slot=button\]/);
});
for(const dark of [false,true])test(`Histórico: contraste de leitura, resultado e foco no tema ${dark?"escuro":"claro"}`,()=>{
 const t=themeTokens(dark);for(const[a,b,min]of [["foreground","background",4.5],["muted-foreground","background",4.5],["primary","background",4.5],["success","background",4.5],["warning","background",4.5],["error","background",4.5],["error","error-bg",4.5],["ring","background",3]]as const)assert.ok(contrast(t[a],t[b])>=min,`${a}/${b}`);
});
