import assert from "node:assert/strict";
import test from "node:test";
import {readFileSync} from "node:fs";
import {postcss,themeTokens,contrast} from "./helpers/design-theme.ts";
const source=readFileSync("components/history/history-table.tsx","utf8"),css=readFileSync("components/history/history.css","utf8");
test("Histórico: DTO, ordenação e paginação são os existentes, sem nova métrica",()=>{
 const backend=readFileSync("worker/domain/api/attempts/route.ts","utf8");assert.match(backend,/ORDER BY a.answered_at DESC, a.id DESC/);assert.match(backend,/a.session_type AS sessionType, a.simulation_id AS simulationId/);assert.match(source,/limit: "100", offset: String\(page \* 100\)/);assert.doesNotMatch(source,/getTime\(|Date.now\(|isCorrect\s*\?|fetch\([^\n]*(?:statistics|dashboard)/);assert.match(source+readFileSync('lib/i18n/sections/history.ts','utf8'),/Classificação atual da questão/);
});
test("Histórico: CSS estritamente local usa tokens e largura efetiva sem clipping global",async()=>{
 const result=await postcss([]).process(css,{from:"components/history/history.css"});assert.ok(result.css);const global=readFileSync("app/globals.css","utf8");for(const[,name]of css.matchAll(/var\(--([\w-]+)\)/g))assert.ok(global.includes(`--${name}:`),name);
 assert.doesNotMatch(css,/#[a-f\d]{3,8}\b|transition-all|overflow-x:\s*hidden|position:\s*(?:fixed|sticky)|\[data-history\] button\s*\{/);assert.match(css,/@container history/);assert.match(css,/white-space: pre-wrap/);assert.match(css,/overflow-wrap: anywhere/);assert.match(css,/prefers-reduced-motion/);
 function walk(node:typeof result.root){if(node.type==="rule")assert.ok(node.selector?.includes("[data-history]")||node.selector?.includes("[data-history-select]")||node.selector?.includes("[data-history-dialog]"),node.selector);for(const child of node.nodes??[])walk(child as typeof result.root);}walk(result.root);
});
test("Histórico: checkbox 16px/24px é separado do alvo de toque e botões de ação",()=>{
 assert.match(css,/\[data-slot=checkbox\] \{ width: 1rem; height: 1rem; min-width: 1rem; min-height: 1rem/);assert.match(css,/@media \(max-width: 767px\)[\s\S]*width: 1.5rem; height: 1.5rem/);assert.match(css,/history-checkbox-target[^}]*min-height: var\(--control-touch-height\)/);assert.match(css,/\[data-slot=button\]/);
});
for(const dark of [false,true])test(`Histórico: contraste de leitura, resultado e foco no tema ${dark?"escuro":"claro"}`,()=>{
 const t=themeTokens(dark);for(const[a,b,min]of [["foreground","background",4.5],["muted-foreground","background",4.5],["primary","background",4.5],["success","background",4.5],["warning","background",4.5],["error","background",4.5],["error","error-bg",4.5],["ring","background",3]]as const)assert.ok(contrast(t[a],t[b])>=min,`${a}/${b}`);
});
