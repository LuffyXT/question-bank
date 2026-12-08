import assert from "node:assert/strict";
import test from "node:test";
import { existsSync } from "node:fs";
import { canonicalPathFor, legacyRedirectTarget, routes } from "../lib/routes.ts";
import { gateRequest, handleAuthRoute, signToken, type AuthEnv } from "../site/auth.ts";

const SITE = "https://banco-questoes.example.workers.dev";
const NOW = Date.UTC(2026, 11, 8, 12, 0, 0);
const env: AuthEnv = {
  GOOGLE_CLIENT_ID: "client-123.apps.googleusercontent.com",
  GOOGLE_CLIENT_SECRET: "google-secret",
  SESSION_SECRET: "s".repeat(48),
  ALLOWED_GOOGLE_EMAIL: "dono@example.com",
};
const deps = { now: () => NOW };

// Rota legada (pt-BR) → rota canônica (en).
const mapping: ReadonlyArray<readonly [string, string]> = [
  ["/resolver", "/practice"],
  ["/simulados", "/mock-exams"],
  ["/simulados/historico", "/mock-exams/history"],
  ["/simulados/42", "/mock-exams/42"],
  ["/caderno", "/notebook"],
  ["/revisao", "/review"],
  ["/banco", "/bank"],
  ["/importar", "/import"],
  ["/nova", "/questions/new"],
  ["/questoes/7/editar", "/questions/7/edit"],
  ["/classificar", "/classify"],
  ["/historico", "/history"],
  ["/estatisticas", "/analytics"],
  ["/configuracoes", "/settings"],
];

async function signedInCookie(): Promise<string> {
  const iat = Math.floor(NOW / 1000);
  const token = await signToken("session", { v: 1, email: "dono@example.com", iat, exp: iat + 3600 }, env.SESSION_SECRET!);
  return `__Host-banco_session=${token}`;
}

test("Rotas: cada rota legada aponta para a canônica em inglês (com e sem barra final)", () => {
  for (const [legacy, canonical] of mapping) {
    assert.equal(canonicalPathFor(legacy), canonical, legacy);
    assert.equal(canonicalPathFor(`${legacy}/`), canonical, `${legacy}/`);
  }
});

test("Rotas: canônicas, API, auth e caminhos parecidos não são redirecionados", () => {
  for (const path of ["/", ...mapping.map(([, canonical]) => canonical), "/api/questions", "/api/simulations/3", "/auth/login",
    "/bancox", "/simulados-extra", "/questoes/7", "/questoes/7/editar/x", "/simulados/1/2", "/resolver/extra"]) {
    assert.equal(canonicalPathFor(path), null, path);
  }
});

test("Rotas: toda rota canônica tem página em app/ e nenhuma pasta legada sobrou", () => {
  for (const [legacy, canonical] of mapping) {
    const page = canonical.replace(/\/(42|7)(?=\/|$)/, "/[id]");
    assert.ok(existsSync(`app${page}/page.tsx`), page);
    assert.equal(existsSync(`app${legacy.replace(/\/(42|7)(?=\/|$)/, "/[id]")}/page.tsx`), false, legacy);
  }
  assert.equal(routes.mockExam(5), "/mock-exams/5");
  assert.equal(routes.editQuestion(9), "/questions/9/edit");
});

test("Rotas: redirecionamento preserva querystring e hash", () => {
  assert.equal(legacyRedirectTarget(new URL(`${SITE}/resolver?quantity=20&review=1`)), "/practice?quantity=20&review=1");
  assert.equal(legacyRedirectTarget(new URL(`${SITE}/banco?page=2#lista`)), "/bank?page=2#lista");
  assert.equal(legacyRedirectTarget(new URL(`${SITE}/practice?quantity=20`)), null);
});

test("Gate: rota legada redireciona (308) antes da sessão; depois o login recebe a rota nova", async () => {
  const seen: Request[] = [];
  const next = (request: Request) => { seen.push(request); return new Response("ok"); };
  for (const [legacy, canonical] of mapping) {
    const response = await gateRequest(new Request(`${SITE}${legacy}?a=1`), env, next, deps);
    assert.equal(response.status, 308, legacy);
    assert.equal(response.headers.get("location"), `${canonical}?a=1`, legacy);
  }
  const head = await gateRequest(new Request(`${SITE}/caderno`, { method: "HEAD" }), env, next, deps);
  assert.equal(head.status, 308);
  // Sem sessão, a rota nova leva ao login com return_to já canônico.
  const login = await gateRequest(new Request(`${SITE}/practice?a=1`), env, next, deps);
  assert.equal(login.status, 302);
  assert.equal(login.headers.get("location"), "/auth/login?return_to=%2Fpractice%3Fa%3D1");
  // Com sessão, a rota legada também só redireciona; a canônica chega ao app.
  const cookie = await signedInCookie();
  const legacySigned = await gateRequest(new Request(`${SITE}/simulados/historico`, { headers: { cookie } }), env, next, deps);
  assert.equal(legacySigned.headers.get("location"), "/mock-exams/history");
  const ok = await gateRequest(new Request(`${SITE}/mock-exams/history`, { headers: { cookie } }), env, next, deps);
  assert.equal(ok.status, 200);
  assert.equal(seen.length, 1);
  // Métodos que não são GET/HEAD não são redirecionados (seguem a regra do gate).
  const post = await gateRequest(new Request(`${SITE}/resolver`, { method: "POST" }), env, next, deps);
  assert.equal(post.status, 401);
});

test("Login: return_to com rota legada vira a rota canônica (links de login salvos)", async () => {
  const cookie = await signedInCookie();
  const signed = await handleAuthRoute(new Request(`${SITE}/auth/login?return_to=${encodeURIComponent("/resolver?quantity=20")}`, { headers: { cookie } }), env, deps);
  assert.equal(signed!.status, 302);
  assert.equal(signed!.headers.get("location"), "/practice?quantity=20");
  const page = await handleAuthRoute(new Request(`${SITE}/auth/login?return_to=/caderno`), env, deps);
  assert.match(await page!.text(), /href="\/auth\/google\/start\?return_to=%2Fnotebook"/);
});
