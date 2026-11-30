import assert from "node:assert/strict";
import test from "node:test";
import {
  importSelectionState,
  preserveConferenceSelection,
  selectableCandidateIds,
} from "../lib/import-selection.ts";

const currentImport = [
  { id: 11, reviewState: "Revisada" },
  { id: 12, reviewState: "Pendente" },
  { id: 13, reviewState: "Revisada" },
  { id: 14, reviewState: "Importada" },
];

test("selecionar todas abrange apenas as aplicáveis da importação atual", () => {
  assert.deepEqual(selectableCandidateIds(currentImport), [11, 13]);
});

test("contador e estado intermediário refletem seleção parcial", () => {
  const state = importSelectionState(currentImport, [11]);
  assert.equal(state.selectedCount, 1);
  assert.equal(state.total, 2);
  assert.equal(state.allSelected, false);
  assert.equal(state.someSelected, true);
});

test("ignora IDs pertencentes a outra importação", () => {
  const state = importSelectionState(currentImport, [11, 13, 999]);
  assert.equal(state.selectedCount, 2);
  assert.equal(state.total, 2);
  assert.equal(state.allSelected, true);
});

test("revisão inclui pendentes sem misturar a seleção definitiva", () => {
  const preparation = importSelectionState(currentImport, [11, 12, 999], "review");
  assert.deepEqual(preparation.applicableIds, [11, 12, 13]);
  assert.equal(preparation.selectedCount, 2);
  assert.equal(preparation.someSelected, true);
  const final = importSelectionState(currentImport, [11, 12, 999], "conference");
  assert.deepEqual(final.applicableIds, [11, 13]);
  assert.equal(final.selectedCount, 1);
});

test("atualizar preserva desmarcações e seleciona somente novas revisadas", async () => {
  const { reconcileImportSelection } = await import("../lib/import-selection.ts");
  const previous = [{id:1,reviewState:"Revisada"},{id:2,reviewState:"Revisada"},{id:3,reviewState:"Pendente"}];
  assert.deepEqual(reconcileImportSelection(previous, previous, [1]), [1]);
  assert.deepEqual(reconcileImportSelection(previous, previous.map((item)=>({...item,reviewState:"Revisada"})), [1]), [1,3]);
  assert.deepEqual(reconcileImportSelection(previous, [{id:1,reviewState:"Importada"},{id:2,reviewState:"Revisada"}], [1]), []);
});

test("voltar da conferência preserva excluídas e invalida a candidata editada", () => {
  const next = [{id: 1, reviewState: "Revisada"}, {id: 2, reviewState: "Revisada"}, {id: 3, reviewState: "Pendente"}];
  assert.deepEqual(preserveConferenceSelection(next, [1]), [1]);
  assert.deepEqual(preserveConferenceSelection(next, [1, 3]), [1]);
  assert.deepEqual(preserveConferenceSelection(next, []), []);
});

test("criar e vincular atualiza vínculo sem apagar edição de outro campo", async () => {
  const { mergeCandidateDraft } = await import("../lib/import-selection.ts");
  const previous = {disciplineId:null as number|null,statement:"Original",board:null as string|null};
  const draft = {...previous,statement:"Correção ainda não salva"};
  assert.deepEqual(mergeCandidateDraft(draft, previous, {...previous,disciplineId:12}), {...draft,disciplineId:12});
});

test("atualizar imagem ou entidade preserva ano digitado ainda não salvo", async()=>{
  const {mergeCandidateYearText}=await import('../lib/import-selection.ts');
  assert.equal(mergeCandidateYearText('2038',2026,2026),'2038');
  assert.equal(mergeCandidateYearText('20x8',2026,2026),'20x8');
  assert.equal(mergeCandidateYearText('2038',2026,2038),'2038');
  assert.equal(mergeCandidateYearText('2038',2026,null),'');
});
