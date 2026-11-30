import assert from "node:assert/strict";
import test from "node:test";
// @ts-expect-error O runner Node usa import .ts; o tsconfig da aplicação não habilita esta extensão.
import { docxStructuralOwner, extractFile } from "../lib/client-file-extract.ts";

test("somente delimitadores estruturais explícitos permitem associação de figura DOCX",()=>{
  assert.deepEqual(docxStructuralOwner("# QUESTÃO 25"),{kind:"question",number:"25"});
  assert.deepEqual(docxStructuralOwner("# QUESTAO 130"),{kind:"question",number:"130"});
  assert.deepEqual(docxStructuralOwner("# TEXTO-BASE 4"),{kind:"baseText",number:"4"});
  assert.deepEqual(docxStructuralOwner("# TEXTO BASE 1"),{kind:"baseText",number:"1"});
  assert.equal(docxStructuralOwner("A) Observe a figura ao lado"),null);
  assert.equal(docxStructuralOwner("questão 1"),null);
  assert.equal(docxStructuralOwner("# TEXTO-BASE"),null);
});

test("TXT rejeita bytes fora de UTF-8 antes de substituir caracteres",async()=>{
  await assert.rejects(()=>extractFile(new File([new Uint8Array([0x51,0xe7,0xe3,0x6f])],'latin1.txt',{type:'text/plain'})),/Salve o TXT em UTF-8/);
});
