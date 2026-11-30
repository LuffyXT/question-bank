import assert from "node:assert/strict";
import test from "node:test";
// @ts-expect-error O runner Node usa import .ts; o tsconfig da aplicação não habilita esta extensão.
import { MAX_IMAGE_BYTES, validateImage } from "../lib/media-validation.ts";
// @ts-expect-error O runner Node usa import .ts; o tsconfig da aplicação não habilita esta extensão.
import { compareMediaKeys } from "../lib/media-audit.ts";

const png=new Uint8Array([137,80,78,71,13,10,26,10,0,0]);
const jpeg=new Uint8Array([255,216,255,224,0,0]);
const webp=new Uint8Array([82,73,70,70,0,0,0,0,87,69,66,80]);

test("aceita PNG, JPEG e WEBP com extensão e assinatura coerentes",()=>{
  assert.equal(validateImage("figura.png","image/png",png).extension,"png");
  assert.equal(validateImage("grafico.JPG","image/jpeg",jpeg).extension,"jpg");
  assert.equal(validateImage("grafico.jpeg","image/jpeg",jpeg).extension,"jpg");
  assert.equal(validateImage("figura.webp","image/webp",webp).extension,"webp");
});

test("auditoria identifica objetos órfãos e metadados sem arquivo",()=>{
  const result=compareMediaKeys(["questions/1/a.png","base-texts/2/b.webp"],["questions/1/a.png","questions/3/c.jpg"]);
  assert.deepEqual(result.objectsWithoutMetadata,["questions/3/c.jpg"]);
  assert.deepEqual(result.metadataWithoutObject,["base-texts/2/b.webp"]);
});

test("bloqueia MIME, extensão falsa, arquivo vazio, assinatura errada e excesso de tamanho",()=>{
  assert.match(validateImage("figura.svg","image/svg+xml",png).error||"",/PNG/);
  assert.match(validateImage("figura.jpg","image/png",png).error||"",/extensão/);
  assert.match(validateImage("figura.png","image/png",new Uint8Array()).error||"",/vazia/);
  assert.match(validateImage("figura.png","image/png",jpeg).error||"",/assinatura/);
  assert.match(validateImage("figura.png","image/png",new Uint8Array(MAX_IMAGE_BYTES+1)).error||"",/8 MB/);
});
