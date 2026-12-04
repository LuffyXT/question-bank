import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import ts from "typescript";

type AuthModule = {
  getCurrentUser: () => Promise<{ userId: string; email: string } | null>;
  readAccessConfig: (env: Record<string, unknown>) => { teamDomain: string; audience: string; allowedEmails: string[] } | null;
  resetAccessKeyCache: () => void;
};

const TEAM = "https://minha-equipe.cloudflareaccess.com";
const AUD = "aud-da-aplicacao";
const enc = (value: unknown) => Buffer.from(typeof value === "string" ? value : JSON.stringify(value)).toString("base64url");

async function fixture({ dev = false, loopbackOnly = true } = {}) {
  const pair = await crypto.subtle.generateKey({ name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" }, true, ["sign", "verify"]) as CryptoKeyPair;
  const other = await crypto.subtle.generateKey({ name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" }, true, ["sign", "verify"]) as CryptoKeyPair;
  const jwk = { ...(await crypto.subtle.exportKey("jwk", pair.publicKey)), kid: "k1" };
  const env: Record<string, unknown> = { CF_ACCESS_TEAM_DOMAIN: "minha-equipe.cloudflareaccess.com", CF_ACCESS_AUD: AUD };
  const requestHeaders = new Headers({ host: "site.exemplo" });
  let fetches = 0;
  let source = ts.transpileModule(readFileSync("app/auth.ts", "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  source = source.replace(/import\.meta/g, dev ? "({ env: { DEV: true } })" : "({})");
  const mod = { exports: {} as AuthModule };
  runInNewContext(source, {
    module: mod, exports: mod.exports, ...(dev ? { __AUTH_DEV_LOOPBACK_ONLY__: loopbackOnly } : {}), crypto: globalThis.crypto, TextEncoder, TextDecoder, atob, AbortSignal, URL, Headers, console: { error: () => {} },
    require: (name: string) => name === "next/headers" ? { headers: async () => requestHeaders } : { env },
    fetch: async (url: string) => { fetches++; assert.equal(url, `${TEAM}/cdn-cgi/access/certs`); return Response.json({ keys: [jwk] }); },
  });
  async function sign(payload: Record<string, unknown>, { key = pair.privateKey, kid = "k1", alg = "RS256" } = {}) {
    const head = enc({ alg, kid, typ: "JWT" }), body = enc(payload);
    const sig = await crypto.subtle.sign("RSASSA-PKCS1-v1_5", key, new TextEncoder().encode(`${head}.${body}`));
    return `${head}.${body}.${Buffer.from(sig).toString("base64url")}`;
  }
  const now = Math.floor(Date.now() / 1000);
  const valid = { iss: TEAM, aud: [AUD], email: "Gustavo@Exemplo.com", sub: "user-1", exp: now + 3600, iat: now };
  return { auth: mod.exports, env, requestHeaders, sign, valid, otherKey: other.privateKey, fetches: () => fetches };
}

async function userFor(f: Awaited<ReturnType<typeof fixture>>, token: string | null) {
  if (token) f.requestHeaders.set("cf-access-jwt-assertion", token); else f.requestHeaders.delete("cf-access-jwt-assertion");
  return f.auth.getCurrentUser();
}

test("Access: token assinado pela equipe, AUD e validade corretos libera o usuário", async () => {
  const f = await fixture();
  const user = await userFor(f, await f.sign(f.valid));
  assert.equal(user?.email, "gustavo@exemplo.com");
  assert.equal(user?.userId, "user-1");
  await userFor(f, await f.sign(f.valid));
  assert.equal(f.fetches(), 1, "chaves públicas ficam em cache");
});

test("Access: rejeita sem token, assinatura errada, AUD/emissor errados, expirado e alg diferente", async () => {
  const f = await fixture();
  assert.equal(await userFor(f, null), null);
  assert.equal(await userFor(f, await f.sign(f.valid, { key: f.otherKey })), null);
  assert.equal(await userFor(f, await f.sign({ ...f.valid, aud: ["outra-app"] })), null);
  assert.equal(await userFor(f, await f.sign({ ...f.valid, iss: "https://outra.cloudflareaccess.com" })), null);
  assert.equal(await userFor(f, await f.sign({ ...f.valid, exp: Math.floor(Date.now() / 1000) - 3600 })), null);
  assert.equal(await userFor(f, await f.sign({ ...f.valid, email: "" })), null);
  assert.equal(await userFor(f, await f.sign(f.valid, { alg: "HS256" })), null);
  assert.equal(await userFor(f, await f.sign(f.valid, { kid: "desconhecida" })), null);
  assert.equal(await userFor(f, "nao.e.jwt"), null);
  const [h, , s] = (await f.sign(f.valid)).split(".");
  assert.equal(await userFor(f, `${h}.${enc({ ...f.valid, email: "intruso@x.com" })}.${s}`), null, "payload adulterado");
});

test("Access: lista de e-mails permitidos e falha fechada sem configuração", async () => {
  const f = await fixture();
  f.env.AUTH_ALLOWED_EMAILS = "outra@exemplo.com";
  assert.equal(await userFor(f, await f.sign(f.valid)), null);
  f.env.AUTH_ALLOWED_EMAILS = " outra@exemplo.com , gustavo@exemplo.com ";
  assert.ok(await userFor(f, await f.sign(f.valid)));
  delete f.env.CF_ACCESS_AUD;
  assert.equal(await userFor(f, await f.sign(f.valid)), null);
  assert.equal(f.auth.readAccessConfig({ CF_ACCESS_TEAM_DOMAIN: "evil.example.com", CF_ACCESS_AUD: AUD }), null);
  assert.equal(f.auth.readAccessConfig({ CF_ACCESS_TEAM_DOMAIN: TEAM, CF_ACCESS_AUD: AUD })?.teamDomain, TEAM);
});

test("Access: usuário de desenvolvimento só existe em dev, em localhost e com AUTH_DEV_EMAIL", async () => {
  const prod = await fixture();
  prod.env.AUTH_DEV_EMAIL = "dev@local"; prod.requestHeaders.set("host", "localhost:5173");
  assert.equal(await userFor(prod, null), null);
  const dev = await fixture({ dev: true });
  dev.requestHeaders.set("host", "localhost:5173");
  assert.equal(await userFor(dev, null), null);
  dev.env.AUTH_DEV_EMAIL = "dev@local";
  assert.equal((await userFor(dev, null))?.email, "dev@local");
  dev.requestHeaders.set("host", "site.exemplo");
  assert.equal(await userFor(dev, null), null);
  const exposed = await fixture({ dev: true, loopbackOnly: false });
  exposed.env.AUTH_DEV_EMAIL = "dev@local"; exposed.requestHeaders.set("host", "localhost:5173");
  assert.equal(await userFor(exposed, null), null, "servidor de dev em 0.0.0.0 não aceita o atalho");
});
