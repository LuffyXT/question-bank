import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import ts from "typescript";
import * as i18nConfig from "../lib/i18n/config.ts";
import * as demoHandler from "../lib/demo/handler.ts";

type Recorded = { via: "binding" | "fetch"; url: string; authorization: string | null; origin: string | null; browserAuthorization: string | null; body: string };
type Env = { BANCO_QUESTOES_API_SECRET?: string; BANCO_QUESTOES_API_URL?: string; API?: { fetch: (url: URL, init: RequestInit) => Promise<Response> } };

// Production default: Service Binding env.API, no BANCO_QUESTOES_API_URL.
function fixture() {
  let user = true, workerStatus = 200;
  let role: string | undefined = "owner";
  const calls: Recorded[] = [];
  const record = (via: Recorded["via"]) => async (url: URL, init: RequestInit) => {
    const headers = new Headers(init.headers);
    calls.push({ via, url: url.href, authorization: headers.get("authorization"), origin: headers.get("x-banco-site-origin"), browserAuthorization: headers.get("x-browser-authorization"), body: init.body ? new TextDecoder().decode(init.body as ArrayBuffer) : "" });
    return Response.json(workerStatus === 401 ? {error:"Unauthorized"} : {ok:true}, {status:workerStatus});
  };
  const env: Env = { BANCO_QUESTOES_API_SECRET: "secret-only-on-server", API: { fetch: record("binding") } };
  const source = ts.transpileModule(readFileSync("lib/server/banco-api.ts", "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const fixtureModule = { exports: {} as { proxyDomainRequest: (request: Request) => Promise<Response> } };
  runInNewContext(source, {
    module: fixtureModule, exports: fixtureModule.exports, URL, Headers, Request, Response, AbortSignal, crypto:globalThis.crypto, console:{error:()=>{}},
    require: (name: string) => name === "cloudflare:workers" ? { env } : name === "@/lib/i18n/config" ? i18nConfig : name === "@/lib/i18n/default-locale" ? { DEFAULT_LOCALE: "pt-BR" } : name === "@/lib/demo/handler" ? demoHandler : { getSessionUser: async () => user ? { email: "owner@example.com", role } : null },
    fetch: record("fetch"),
  });
  return { request: fixtureModule.exports.proxyDomainRequest, calls, env, unauthorized: () => {user = false;}, failWorker: () => {workerStatus = 401;}, asRole: (value: string | undefined) => {role = value;} };
}

test("adapter encaminha pelo Service Binding sem repassar credenciais do navegador", async () => {
  const f = fixture();
  const response = await f.request(new Request("https://banco-questoes.example.workers.dev/api/questions?page=2", {
    method:"POST", headers:{"content-type":"application/json",origin:"https://banco-questoes.example.workers.dev",authorization:"Bearer browser-token","x-browser-authorization":"browser-token"},
    body:JSON.stringify({statement:"QA"}),
  }));
  assert.equal(response.status, 200);
  const payload = await response.text();
  assert.deepEqual(JSON.parse(payload), {ok:true});
  assert.equal(f.calls.length, 1);
  assert.equal(f.calls[0].via, "binding");
  assert.equal(f.calls[0].url, "https://banco-questoes-api.internal/v1/questions?page=2");
  assert.equal(f.calls[0].authorization, "Bearer secret-only-on-server");
  assert.equal(f.calls[0].origin, "https://banco-questoes.example.workers.dev");
  assert.equal(f.calls[0].browserAuthorization, null);
  assert.equal(f.calls[0].body, JSON.stringify({statement:"QA"}));
  assert.doesNotMatch(payload, /secret-only-on-server/);
});

test("adapter bloqueia visitantes, configuração ausente e falha fechada do Worker", async () => {
  const guest = fixture(); guest.unauthorized();
  assert.equal((await guest.request(new Request("https://site.qa/api/meta"))).status, 401);
  assert.equal(guest.calls.length, 0);

  const noBinding = fixture(); delete noBinding.env.API;
  assert.equal((await noBinding.request(new Request("https://site.qa/api/meta"))).status, 503);
  assert.equal(noBinding.calls.length, 0);

  const noSecret = fixture(); delete noSecret.env.BANCO_QUESTOES_API_SECRET;
  assert.equal((await noSecret.request(new Request("https://site.qa/api/meta"))).status, 503);
  assert.equal(noSecret.calls.length, 0);

  const failed = fixture(); failed.failWorker();
  const response = await failed.request(new Request("https://site.qa/api/meta"));
  assert.equal(response.status, 502);
  assert.equal(failed.calls.length, 1);
  assert.doesNotMatch(await response.text(), /secret-only-on-server/);
});

test("adapter usa Worker HTTP em loopback somente quando o próprio pedido chega por loopback", async () => {
  const local = fixture();
  local.env.BANCO_QUESTOES_API_URL = "http://127.0.0.1:8787/";
  assert.equal((await local.request(new Request("http://localhost:5173/api/meta"))).status, 200);
  assert.equal(local.calls[0].via, "fetch");
  assert.equal(local.calls[0].url, "http://127.0.0.1:8787/v1/meta");

  // A hosted Site with the variable set fails closed instead of calling loopback or the binding.
  const hosted = fixture();
  hosted.env.BANCO_QUESTOES_API_URL = "http://127.0.0.1:8787/";
  assert.equal((await hosted.request(new Request("https://site.qa/api/meta"))).status, 503);
  assert.equal(hosted.calls.length, 0);

  for (const target of ["https://example.invalid/", "http://banco-questoes-api-v2.example.workers.dev/", "http://127.0.0.1:8787/v1/"]) {
    const misconfigured = fixture();
    misconfigured.env.BANCO_QUESTOES_API_URL = target;
    assert.equal((await misconfigured.request(new Request("http://localhost:5173/api/meta"))).status, 503, target);
    assert.equal(misconfigured.calls.length, 0, target);
  }
});

test("adapter: sessão demo nunca chega ao API Worker (zero chamadas) e responde pela camada demo", async () => {
  const demo = fixture(); demo.asRole("demo");
  // Even a fully configured Site (binding, secret and a loopback URL) must not be used.
  demo.env.BANCO_QUESTOES_API_URL = "http://127.0.0.1:8787/";
  const reads = ["/api/meta", "/api/dashboard", "/api/questions?page=1&pageSize=25", "/api/questions/115", "/api/statistics", "/api/review?limit=100",
    "/api/attempts?limit=5", "/api/simulations", "/api/simulations/1", "/api/base-texts?summary=1", "/api/classifications", "/api/imports",
    "/api/settings/entities", "/api/media?owner=question&id=115", "/api/media/9003"];
  for (const path of reads) {
    const response = await demo.request(new Request(`http://localhost:5173${path}`, { headers: { cookie: "locale=en" } }));
    assert.equal(response.status, 200, path);
  }
  const image = await demo.request(new Request("https://site.qa/api/media/9003"));
  assert.equal(image.headers.get("content-type"), "image/svg+xml");
  const answer = await demo.request(new Request("https://site.qa/api/attempts", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ questionId: 115, selectedOption: "C", confidence: "Seguro" }) }));
  assert.equal(answer.status, 201);
  for (const [method, path] of [["POST", "/api/questions"], ["PATCH", "/api/questions/101"], ["DELETE", "/api/media/9001"], ["POST", "/api/media"], ["PATCH", "/api/base-texts"], ["POST", "/api/settings/entities"]]) {
    const refused = await demo.request(new Request(`https://site.qa${path}`, { method, headers: { "content-type": "application/json", cookie: "locale=en" }, body: "{}" }));
    assert.equal(refused.status, 403, `${method} ${path}`);
    assert.equal((await refused.json() as { error: string }).error, "Demo mode is read-only. Changes are not saved.");
  }
  assert.equal(demo.calls.length, 0);
});

test("adapter: papel ausente ou inesperado falha fechado para a camada demo", async () => {
  for (const role of [undefined, "", "admin", "Owner"]) {
    const f = fixture(); f.asRole(role);
    const response = await f.request(new Request("https://site.qa/api/questions", { method: "POST", headers: { "content-type": "application/json" }, body: "{}" }));
    assert.equal(response.status, 403, String(role));
    assert.equal(f.calls.length, 0, String(role));
  }
  const owner = fixture();
  assert.equal((await owner.request(new Request("https://site.qa/api/meta"))).status, 200);
  assert.equal(owner.calls.length, 1, "owner still reaches the API Worker");
});
