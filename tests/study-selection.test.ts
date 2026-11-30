import assert from "node:assert/strict";
import test from "node:test";
import { balancedCounts, selectedIds } from "../lib/study-selection.ts";

test("seleção mantém IDs únicos e rejeita valores inválidos",()=>{
  assert.deepEqual(selectedIds(["1,2", "2", "3"]),[1,2,3]);
  assert.deepEqual(selectedIds([""]),[]);
  for (const value of ["0","-1","1x","1;2","9007199254740992"]) assert.equal(selectedIds([value]),null);
});

test("distribuição automática completa a falta somente entre as disciplinas escolhidas",()=>{
  assert.deepEqual(balancedCounts([1,8],6),[1,5]);
  assert.deepEqual(balancedCounts([5,5,5],9),[3,3,3]);
  assert.equal(balancedCounts([1,1],3),null);
  assert.equal(balancedCounts([10],101),null);
});
