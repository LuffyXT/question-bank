import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import ts from "typescript";

type Recorded = { url: string; authorization: string | null; origin: string | null; browserAuthorization: string | null; body: string };

function fixture() {
  const env = {
    BANCO_QUESTOES_API_URL: "https://banco-questoes-db-api.gustavoabreudias86.workers.dev",
    BANCO_QUESTOES_API_SECRET: "secret-only-on-server",
  };
  let user = true, workerStatus = 200;
  const calls: Recorded[] = [];
  const source = ts.transpileModule(readFileSync("lib/server/banco-api.ts", "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const fixtureModule = { exports: {} as { proxyDomainRequest: (request: Request) => Promise<Response> } };
  runInNewContext(source, {
    module: fixtureModule, exports: fixtureModule.exports, URL, Headers, Request, Response, AbortSignal, crypto:globalThis.crypto, console:{error:()=>{}},
    require: (name: string) => name === "cloudflare:workers" ? { env } : { getChatGPTUser: async () => user ? { userId: "owner" } : null },
    fetch: async (url: URL, init: RequestInit) => {
      const headers = new Headers(init.headers);
      calls.push({ url: url.href, authorization: headers.get("authorization"), origin: headers.get("x-banco-site-origin"), browserAuthorization: headers.get("x-browser-authorization"), body: init.body ? new TextDecoder().decode(init.body as ArrayBuffer) : "" });
      return Response.json(workerStatus === 401 ? {error:"Unauthorized"} : {ok:true}, {status:workerStatus});
    },
  });
  return { request: fixtureModule.exports.proxyDomainRequest, calls, env, unauthorized: () => {user = false;}, failWorker: () => {workerStatus = 401;} };
}

test("adapter encaminha operação autenticada pelo backend sem repassar credenciais do navegador", async () => {
  const f = fixture();
  const response = await f.request(new Request("https://site.qa/api/questions?page=2", {
    method:"POST", headers:{"content-type":"application/json",origin:"https://site.qa",authorization:"Bearer browser-token","x-browser-authorization":"browser-token"},
    body:JSON.stringify({statement:"QA"}),
  }));
  assert.equal(response.status, 200);
  const payload = await response.text();
  assert.deepEqual(JSON.parse(payload), {ok:true});
  assert.equal(f.calls.length, 1);
  assert.equal(f.calls[0].url, "https://banco-questoes-db-api.gustavoabreudias86.workers.dev/v1/questions?page=2");
  assert.equal(f.calls[0].authorization, "Bearer secret-only-on-server");
  assert.equal(f.calls[0].origin, "https://site.qa");
  assert.equal(f.calls[0].browserAuthorization, null);
  assert.equal(f.calls[0].body, JSON.stringify({statement:"QA"}));
  assert.doesNotMatch(payload, /secret-only-on-server/);
});

test("adapter bloqueia visitantes, destinos não previstos e falha fechada do Worker", async () => {
  const guest = fixture(); guest.unauthorized();
  assert.equal((await guest.request(new Request("https://site.qa/api/meta"))).status, 401);
  assert.equal(guest.calls.length, 0);

  const misconfigured = fixture();
  misconfigured.env.BANCO_QUESTOES_API_URL = "https://example.invalid";
  assert.equal((await misconfigured.request(new Request("https://site.qa/api/meta"))).status, 503);
  assert.equal(misconfigured.calls.length, 0);

  const failed = fixture(); failed.failWorker();
  const response = await failed.request(new Request("https://site.qa/api/meta"));
  assert.equal(response.status, 502);
  assert.equal(failed.calls.length, 1);
  assert.doesNotMatch(await response.text(), /secret-only-on-server/);
});

test("adapter aceita Worker em loopback somente quando o próprio pedido chega por loopback", async () => {
  const local = fixture();
  local.env.BANCO_QUESTOES_API_URL = "http://127.0.0.1:8787/";
  assert.equal((await local.request(new Request("http://localhost:5173/api/meta"))).status, 200);
  assert.equal(local.calls[0].url, "http://127.0.0.1:8787/v1/meta");

  const hosted = fixture();
  hosted.env.BANCO_QUESTOES_API_URL = "http://127.0.0.1:8787/";
  assert.equal((await hosted.request(new Request("https://site.qa/api/meta"))).status, 503);
  assert.equal(hosted.calls.length, 0);

  const plainProduction = fixture();
  plainProduction.env.BANCO_QUESTOES_API_URL = "http://banco-questoes-db-api.gustavoabreudias86.workers.dev/";
  assert.equal((await plainProduction.request(new Request("http://localhost:5173/api/meta"))).status, 503);
  assert.equal(plainProduction.calls.length, 0);
});
