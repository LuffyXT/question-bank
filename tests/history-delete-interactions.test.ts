import assert from "node:assert/strict";
import test,{after,afterEach} from "node:test";
import {historyEnv,historyDocument as d,mountHistory,closeHistory,el,button,select} from "./helpers/history-dom.ts";
afterEach(closeHistory);after(()=>historyEnv.cleanup());

test("Histórico 13B.1: filtro alterado após confirmação não troca o escopo enviado",async()=>{
 const api=await mountHistory();await select("#history-discipline","Língua Portuguesa");await button("Limpar 2 resultado(s) filtrado(s)");
 await select("#history-discipline","Direito Administrativo");assert.ok(d.querySelector('[role="alertdialog"]'));assert.equal(api.mutations().length,0);
 await button("Excluir 2");assert.deepEqual(api.mutations()[0].body,{mode:"filtered",disciplineId:1,result:null,expectedCount:2});assert.equal(api.rows().length,1);assert.equal(api.rows()[0].disciplineName,"Direito Administrativo");
});
test("Histórico 13B.1: resultado alterado após confirmação mantém resultado original",async()=>{
 const api=await mountHistory();await select("#history-result","ERRO");await button("Limpar 1 resultado(s) filtrado(s)");await select("#history-result","BRANCO");await button("Excluir 1");assert.deepEqual(api.mutations()[0].body,{mode:"filtered",disciplineId:null,result:"ERRO",expectedCount:1});assert.equal(api.rows().some(r=>r.result==="ERRO"),false);assert.equal(api.rows().length,2);
});
test("Histórico 13B.1: conflito não apaga e nova confirmação é deliberada, sem retry",async()=>{
 const api=await mountHistory({deleteError:"O Histórico mudou e não corresponde à confirmação. Nenhuma tentativa foi excluída por esta solicitação."});await button("Excluir",el('[data-attempt-id="601"]'));await button("Excluir 1");assert.equal(api.rows().length,3);assert.equal(api.mutations().length,1);assert.equal(api.notices[0].kind,"error");assert.match(api.notices[0].text,/Nenhuma tentativa/);await button("Cancelar");assert.equal(api.mutations().length,1);assert.equal(d.querySelector('[role="alertdialog"]'),null);
});
test("Histórico 13B.1: resposta perdida após commit não anuncia sucesso nem repete DELETE",async()=>{
 const api=await mountHistory();const fetchMock=globalThis.fetch;
 globalThis.fetch=async(input,init)=>{const response=await fetchMock(input,init);if(init?.method==="DELETE")throw new Error("Resultado da exclusão desconhecido; confira os registros salvos.");return response;};
 await button("Excluir",el('[data-attempt-id="601"]'));await button("Excluir 1");assert.equal(api.rows().length,2);assert.equal(api.mutations().length,1);assert.equal(api.notices.length,1);assert.equal(api.notices[0].kind,"error");assert.match(api.notices[0].text,/desconhecido/);assert.ok(d.querySelector('[role="alertdialog"]'));assert.equal(api.loads(),2);
});
test("Histórico 13B.1: erro de resposta com commit conhecido informa gravação sem sucesso falso",async()=>{
 const api=await mountHistory();const fetchMock=globalThis.fetch;
 globalThis.fetch=async(input,init)=>{const response=await fetchMock(input,init);return init?.method==="DELETE"?Response.json({error:"A exclusão de 1 tentativa(s) foi gravada, mas houve falha ao preparar a resposta. Atualize o Histórico antes de enviar novamente."},{status:500}):response;};
 await button("Excluir",el('[data-attempt-id="601"]'));await button("Excluir 1");assert.equal(api.rows().length,2);assert.equal(api.mutations().length,1);assert.equal(api.notices[0].kind,"error");assert.match(api.notices[0].text,/foi gravada/);assert.doesNotMatch(api.notices[0].text,/revertida|Nenhuma tentativa/);
});
