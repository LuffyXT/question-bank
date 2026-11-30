import assert from "node:assert/strict";
import test,{after,afterEach} from "node:test";
import {mkdtempSync,writeFileSync,rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {execFileSync} from "node:child_process";
import {act} from "react";
import {historyRows,manyHistoryRows,worstHistoryRows,worstHistoryDisciplines} from "./fixtures/history.ts";
import {historyEnv,historyDocument as d,mountHistory,closeHistory,el,click,button,key,select} from "./helpers/history-dom.ts";
afterEach(closeHistory);after(()=>historyEnv.cleanup());
const row=(id=601)=>el(`[data-attempt-id="${id}"]`);
const count=()=>d.querySelectorAll(".history-entry").length;
const latest=(requests:Array<{url:string}>)=>new URL(requests[requests.length-1].url,"https://fixture.invalid").searchParams;

test("Histórico: montagem usa só GETs reais, sem gravação ou métricas inventadas",async()=>{
 const api=await mountHistory();assert.deepEqual(api.requests.map(r=>r.url).sort(),["/api/attempts?limit=100&offset=0","/api/meta"]);assert.equal(api.mutations().length,0);assert.equal(count(),3);assert.match(el(".history-count").textContent!,/3 tentativas encontradas/);assert.equal(d.querySelector(".history-pagination"),null);
});
test("Histórico: ordem e identidade são da tentativa, mesmo com questão repetida",async()=>{
 await mountHistory();assert.deepEqual([...d.querySelectorAll(".history-entry")].map(n=>n.getAttribute("data-attempt-id")),["601","600","599"]);assert.equal(d.querySelectorAll('a[href="/questoes/41/editar"]').length,2);
});
test("Histórico: campos registrados são literais, sem reclassificar isCorrect",async()=>{
 const rows=worstHistoryRows();await mountHistory({rows,disciplines:worstHistoryDisciplines});assert.deepEqual([...d.querySelectorAll(".history-result")].map(n=>n.textContent),rows.map(r=>r.result));assert.ok([...d.querySelectorAll(".history-result")].some(n=>n.textContent==="SEM GABARITO"));
});
test("Histórico: datas SQL são UTC e exibidas em horário de Brasília",async()=>{
 await mountHistory();assert.equal(row().querySelector("time")!.textContent,"16/10/2026, 09:30");assert.equal(row(600).querySelector("time")!.textContent,"15/10/2026, 23:15");assert.equal(row().querySelector("time")!.getAttribute("datetime"),historyRows[0].answeredAt);
});
test("Histórico: data ISO com offset conserva o instante e a virada do dia",async()=>{
 await mountHistory({rows:[{...historyRows[0],answeredAt:"2025-12-31T23:30:00-08:00"}]});assert.equal(row().querySelector("time")!.textContent,"01/01/2026, 04:30");
});
test("Histórico: ausência de opção e assunto não é resposta zero nem novo dado",async()=>{
 await mountHistory();assert.equal(row(599).querySelector(".history-outcome dd")!.textContent,"—");assert.match(row(599).querySelector(".history-classification")!.textContent!,/Assunto não informado/);assert.equal(d.querySelector("img"),null);
});
test("Histórico: classificação é identificada como atual; origem usa só DTO real",async()=>{
 const rows=worstHistoryRows();await mountHistory({rows,disciplines:worstHistoryDisciplines});assert.match(el(".history-classification").textContent!,/Classificação atual da questão/);assert.match(row(9899).querySelector(".history-origin")!.textContent!,/Simulado.*18/);assert.match(row(9897).querySelector(".history-origin")!.textContent!,/Revisão recomendada/);
});
test("Histórico: enunciado integral preserva espaços, fórmulas e HTML/Markdown literal",async()=>{
 const rows=worstHistoryRows();const api=await mountHistory({rows,disciplines:worstHistoryDisciplines});const details=el<HTMLDetailsElement>(".history-statement");await click(details.querySelector("summary")!);assert.equal(details.open,true);assert.equal(details.querySelector("p")!.textContent,rows[0].statement);assert.equal(details.querySelector("b,script"),null);assert.equal(api.mutations().length,0);
});
test("Histórico: navegação é âncora nativa para o editor existente",async()=>{
 await mountHistory();for(const entry of d.querySelectorAll(".history-entry")){const id=Number(entry.getAttribute("data-attempt-id")),source=historyRows.find(r=>r.id===id)!;assert.equal(entry.querySelector("a")!.getAttribute("href"),`/questoes/${source.questionId}/editar`);}assert.equal(el('a[href="/questoes/41/editar"]').getAttribute("role"),null);
});
test("Histórico: filtro de disciplina conserva limite, offset e ausência de POST",async()=>{
 const api=await mountHistory();await select("#history-discipline","Língua Portuguesa");assert.equal(latest(api.requests).get("disciplineId"),"1");assert.equal(latest(api.requests).get("limit"),"100");assert.equal(latest(api.requests).get("offset"),"0");assert.equal(count(),2);assert.equal(api.mutations().length,0);
});
test("Histórico: resultados e combinação de filtros mantêm valores exatos",async()=>{
 const api=await mountHistory();await select("#history-result","ERRO");await select("#history-discipline","Direito Administrativo");const p=latest(api.requests);assert.equal(p.get("result"),"ERRO");assert.equal(p.get("disciplineId"),"2");assert.equal(count(),1);
});
test("Histórico: todos os sete valores legados do filtro continuam disponíveis",async()=>{
 await mountHistory();await key(el("#history-result"),"ArrowDown");assert.deepEqual([...d.querySelectorAll("[role=option]")].map(n=>n.textContent),["Todos os resultados","ACERTO","ACERTO SEGURO","ACERTO COM DÚVIDA","ACERTO POR CHUTE","ERRO","BRANCO","SEM GABARITO"]);
});
test("Histórico: limpar filtros em estado inicial não dispara nova consulta",async()=>{
 const api=await mountHistory();const before=api.requests.length;await button("Limpar filtros");assert.equal(api.requests.length,before);
});
test("Histórico: trocar filtro e limpar resetam seleção e página",async()=>{
 const api=await mountHistory({rows:manyHistoryRows()});await click(el("#history-select-10000"));await button("Próxima");await select("#history-result","ERRO");assert.equal(latest(api.requests).get("offset"),"0");assert.equal(d.querySelector(".history-selection-count"),null);await button("Limpar filtros");assert.equal(latest(api.requests).get("result"),null);assert.equal(latest(api.requests).get("offset"),"0");
});
test("Histórico: paginação usa total global do recorte e 100 registros recebidos",async()=>{
 const api=await mountHistory({rows:manyHistoryRows()});assert.equal(count(),100);assert.match(el(".history-count").textContent!,/205 tentativas/);assert.match(el(".history-page-selection").textContent!,/100 registros recebidos/);assert.match(el(".history-pagination").textContent!,/Página 1 de 3/);await button("Próxima");assert.equal(latest(api.requests).get("offset"),"100");await button("Anterior");assert.equal(latest(api.requests).get("offset"),"0");
});
test("Histórico: tamanho de página + 1 conserva o registro da segunda página",async()=>{
 await mountHistory({rows:manyHistoryRows(101)});assert.equal(count(),100);await button("Próxima");assert.equal(count(),1);assert.match(el(".history-page-selection").textContent!,/1 registro recebido/);assert.match(el(".history-pagination").textContent!,/Página 2 de 2/);
});
test("Histórico: seleção atravessa páginas sem selecionar registros invisíveis",async()=>{
 await mountHistory({rows:manyHistoryRows()});await click(el("#history-select-10000"));await button("Próxima");assert.equal(el("#history-select-page").getAttribute("data-state"),"unchecked");await click(el("#history-select-9900"));assert.match(el(".history-selection-count").textContent!,/2 selecionada/);await button("Anterior");assert.equal(el("#history-select-10000").getAttribute("data-state"),"checked");assert.equal(el("#history-select-page").getAttribute("data-state"),"indeterminate");
});
test("Histórico: selecionar página deduplica e desmarcar conserva outra página",async()=>{
 await mountHistory({rows:manyHistoryRows()});await click(el("#history-select-10000"));await button("Próxima");await click(el("#history-select-page"));assert.match(el(".history-selection-count").textContent!,/101 selecionada/);await click(el("#history-select-page"));assert.match(el(".history-selection-count").textContent!,/1 selecionada/);await button("Desmarcar todas");assert.equal(d.querySelector(".history-selection-count"),null);
});
test("Histórico: exclusão individual exige confirmação e mantém impacto descrito",async()=>{
 const api=await mountHistory();await button("Excluir",row());assert.equal(api.mutations().length,0);assert.match(el('[role="alertdialog"]').textContent!,/Caderno de erros[\s\S]*estatísticas[\s\S]*Resultados salvos nos próprios simulados permanecem/);assert.equal(d.activeElement,el('[role="alertdialog"] button'));await button("Cancelar");assert.equal(api.mutations().length,0);assert.equal(d.querySelector('[role="alertdialog"]'),null);assert.equal(count(),3);
});
test("Histórico: DELETE individual mantém payload e só refaz consulta após resposta",async()=>{
 const api=await mountHistory();await button("Excluir",row());await button("Excluir 1");assert.deepEqual(api.mutations()[0].body,{mode:"selected",ids:[601],disciplineId:null,result:null,expectedCount:1});assert.equal(count(),2);assert.equal(d.querySelector('[data-attempt-id="601"]'),null);assert.match(api.notices[0].text,/1 tentativa/);
});
test("Histórico: DELETE selecionadas conserva somente IDs escolhidos",async()=>{
 const api=await mountHistory();await click(el("#history-select-601"));await click(el("#history-select-599"));await button("Excluir selecionadas");await button("Excluir 2");assert.deepEqual(api.mutations()[0].body,{mode:"selected",ids:[601,599],disciplineId:null,result:null,expectedCount:2});assert.equal(count(),1);assert.ok(row(600));
});
test("Histórico: exclusão filtrada envia filtros e expectedCount do recorte inteiro",async()=>{
 const api=await mountHistory();await select("#history-discipline","Língua Portuguesa");await button("Limpar 2 resultado(s) filtrado(s)");await button("Excluir 2");assert.deepEqual(api.mutations()[0].body,{mode:"filtered",disciplineId:1,result:null,expectedCount:2});assert.equal(count(),0);assert.equal(api.rows().length,1);assert.match(el(".history-empty").textContent!,/com estes filtros/);
});
test("Histórico: limpar tudo pré-confere total global apesar do filtro ativo",async()=>{
 const api=await mountHistory();await select("#history-result","ERRO");await button("Limpar todo o histórico");assert.equal(api.requests.at(-1)!.url,"/api/attempts?limit=1");assert.equal(api.mutations().length,0);assert.match(el('[role="alertdialog"]').textContent!,/Excluir 3 tentativa/);await button("Excluir 3");assert.deepEqual(api.mutations()[0].body,{mode:"all",disciplineId:null,result:"ERRO",expectedCount:3});assert.equal(api.rows().length,0);
});
test("Histórico: pré-conferência com erro ou zero não abre confirmação",async()=>{
 for(const options of [{preflightError:true},{preflightTotal:0}]){const api=await mountHistory(options);await button("Limpar todo o histórico");assert.equal(d.querySelector('[role="alertdialog"]'),null);assert.equal(api.mutations().length,0);assert.equal(api.notices.length,1);}
});
test("Histórico: DELETE pendente não remove otimisticamente e bloqueia confirmação/cancelar",async()=>{
 const api=await mountHistory({holdDelete:true});await button("Excluir",row());await button("Excluir 1");assert.equal(count(),3);for(const n of d.querySelectorAll<HTMLButtonElement>('[role="alertdialog"] button'))assert.ok(n.disabled);assert.equal(api.notices.length,0);await api.release("delete");assert.equal(count(),2);assert.equal(d.querySelector('[role="alertdialog"]'),null);
});
test("Histórico: falha DELETE conserva seleção/confirmação e apresenta causa original",async()=>{
 const api=await mountHistory({deleteError:"O Histórico mudou: 2 tentativa(s) correspondem agora à seleção."});await click(el("#history-select-601"));await button("Excluir selecionadas");await button("Excluir 1");assert.equal(count(),3);assert.ok(d.querySelector('[role="alertdialog"]'));assert.equal(el("#history-select-601").getAttribute("data-state"),"checked");assert.match(api.notices[0].text,/O Histórico mudou/);assert.equal(api.loads(),2);
});
test("Histórico: sucesso emite evento existente e limpa seleção sem outro POST",async()=>{
 let events=0;const listener=()=>events++;historyEnv.window.addEventListener("bank-study-changed",listener);try{const api=await mountHistory();await click(el("#history-select-601"));await button("Excluir selecionadas");await button("Excluir 1");assert.equal(events,1);assert.equal(d.querySelector(".history-selection-count"),null);assert.equal(api.mutations().length,1);}finally{historyEnv.window.removeEventListener("bank-study-changed",listener);}
});
test("Histórico: exclusão da última página retorna à última página válida",async()=>{
 const api=await mountHistory({rows:manyHistoryRows()});await button("Próxima");await button("Próxima");assert.equal(count(),5);await click(el("#history-select-page"));await button("Excluir selecionadas");await button("Excluir 5");assert.equal(count(),100);assert.equal(latest(api.requests).get("offset"),"100");assert.match(el(".history-pagination").textContent!,/Página 2 de 2/);
});
test("Histórico: carregamento inicial não apresenta zero como contagem consultada",async()=>{
 const api=await mountHistory({holdLoad:true});assert.match(el('[role="status"]').textContent!,/Carregando tentativas/);assert.equal(d.querySelector(".history-count,.history-empty,.history-management"),null);assert.equal(api.mutations().length,0);await api.release("load");assert.equal(count(),3);
});
test("Histórico: falha de consulta não mostra falso vazio nem contagem válida",async()=>{
 const api=await mountHistory({loadError:"Falha local do Histórico — causa preservada"});assert.match(el('[role="alert"]').textContent!,/causa preservada/);assert.equal(d.querySelector(".history-count,.history-empty,.history-pagination"),null);assert.equal(api.mutations().length,0);
});
test("Histórico: vazio sem filtro mantém CTA real e não mostra exclusão nova",async()=>{
 const api=await mountHistory({rows:[]});assert.match(el(".history-empty").textContent!,/Resolva questões/);assert.equal(el('.history-empty a').getAttribute("href"),"/resolver");assert.equal(d.querySelector(".history-management"),null);assert.equal(api.mutations().length,0);
});
test("Histórico: vazio após filtro orienta limpar sem inventar filtro novo",async()=>{
 await mountHistory();await select("#history-result","SEM GABARITO");assert.match(el(".history-empty").textContent!,/Altere ou limpe os filtros/);assert.equal(d.querySelectorAll('[role="combobox"]').length,2);assert.equal(el('.history-empty a').getAttribute("href"),"/resolver");
});
test("Histórico: um registro usa contagem recebida e total distintos semanticamente",async()=>{
 await mountHistory({rows:[historyRows[0]]});assert.match(el(".history-count").textContent!,/1 tentativa encontrada/);assert.match(el(".history-page-selection").textContent!,/1 registro recebido/);assert.equal(count(),1);
});
test("Histórico: labels, foco e Escape do Select funcionam no DOM simulado",async()=>{
 const api=await mountHistory();for(const label of d.querySelectorAll<HTMLLabelElement>('[data-history] label[for]'))assert.ok(d.getElementById(label.htmlFor));const trigger=el("#history-discipline");trigger.focus();await key(trigger,"ArrowDown");await key(el('[role="listbox"]'),"Escape");assert.equal(d.querySelector('[role="listbox"]'),null);assert.ok(d.activeElement===trigger);assert.equal(api.mutations().length,0);
});
test("Histórico: Escape do diálogo cancela sem DELETE e remove overlay",async()=>{
 const api=await mountHistory();await button("Excluir",row());await key(el('[role="alertdialog"]'),"Escape");assert.equal(d.querySelector('[role="alertdialog"]'),null);assert.equal(d.querySelector('[data-slot="alert-dialog-overlay"]'),null);assert.notEqual(d.body.style.pointerEvents,"none");assert.equal(api.mutations().length,0);
});
test("Histórico: tocar label seleciona quadrado Radix identificado sem excluir",async()=>{
 const api=await mountHistory();await click(el('label[for="history-select-601"]'));assert.equal(el("#history-select-601").getAttribute("data-state"),"checked");assert.equal(el("#history-select-601").getAttribute("role"),"checkbox");assert.equal(api.mutations().length,0);
});
test("Histórico: sidebar, temas e larguras preservam registros, filtros e seleção",async()=>{
 const api=await mountHistory({shell:true});await select("#history-discipline","Língua Portuguesa");await click(el("#history-select-601"));const node=el("#history-select-601");await click(el('[data-slot="sidebar-trigger"]'));await click(el(".shell-theme-toggle"));for(const width of [1440,1024,768,390,320,1440])await act(async()=>{historyEnv.resize(width);});assert.ok(node===el("#history-select-601"));assert.equal(node.getAttribute("data-state"),"checked");assert.match(el("#history-discipline").textContent!,/Língua Portuguesa/);assert.equal(api.mutations().length,0);
});
test("Histórico: diferencial real da base conserva filtro, seleção, payload e datas",async()=>{
 const dir=mkdtempSync(join(tmpdir(),"history-before-")),path=join(dir,"history.tsx");writeFileSync(path,execFileSync("git",["show","68ae3746a147e19cd0e2c2f4632e3e583cad837b:components/history-table.tsx"]));
 try{const observations=[];for(const componentPath of [path,undefined]){const api=await mountHistory({componentPath});await select(componentPath?'[aria-label="Filtrar por disciplina"]':"#history-discipline","Língua Portuguesa");const checks=d.querySelectorAll<HTMLElement>('[role="checkbox"]');await click(checks[1]);await button("Excluir selecionadas");await button("Excluir 1");observations.push({requests:api.requests,notices:[...api.notices],remaining:api.rows().map(r=>r.id)});await closeHistory();}assert.deepEqual(observations[1],observations[0]);}finally{rmSync(dir,{recursive:true,force:true});}
});
