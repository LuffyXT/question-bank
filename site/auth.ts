import { localeCookie, localeFromCookieHeader, resolveLocale, type Locale } from "../lib/i18n/config.ts";
import { DEFAULT_LOCALE } from "../lib/i18n/default-locale.ts";
import { loginMessages } from "../lib/i18n/login.ts";
import { canonicalPathFor, legacyRedirectTarget } from "../lib/routes.ts";
// Google OAuth 2.0 (Authorization Code + PKCE) and signed session cookies for
// the Site Worker. Pure Web Crypto: no Cloudflare or Next imports, so the
// module runs unchanged in the Worker and in node:test.

export type AuthEnv = {
  GOOGLE_CLIENT_ID?: string;
  GOOGLE_CLIENT_SECRET?: string;
  SESSION_SECRET?: string;
  ALLOWED_GOOGLE_EMAIL?: string;
  /** "1" only in the local .dev.vars; never set in production. */
  LOCAL_MOCK_AUTH?: string;
};

export type AuthDeps = {
  /** Injected in tests; defaults to the global fetch. */
  fetch?: typeof fetch;
  now?: () => number;
};

export const USER_EMAIL_HEADER = "x-banco-user-email";
/** "owner" or "demo", set by the gate from the verified session (never from the client). */
export const USER_ROLE_HEADER = "x-banco-user-role";
export const SESSION_MAX_AGE_SECONDS = 180 * 24 * 60 * 60;
/** Demo (visitor) sessions are short: 2 hours. */
export const DEMO_SESSION_MAX_AGE_SECONDS = 2 * 60 * 60;
export const LOCAL_DEV_EMAIL = "local@localhost";
/** Identity of every demo session; never an allowed owner e-mail (.invalid is reserved). */
export const DEMO_SESSION_EMAIL = "demo@demo.invalid";

export type SessionRole = "owner" | "demo";
export type SessionIdentity = { email: string; role: SessionRole };

const OAUTH_MAX_AGE_SECONDS = 10 * 60;
const GOOGLE_AUTHORIZE_URL = "https://accounts.google.com/o/oauth2/v2/auth";
const GOOGLE_TOKEN_URL = "https://oauth2.googleapis.com/token";
const GOOGLE_ISSUERS = new Set(["https://accounts.google.com", "accounts.google.com"]);
const LOOPBACK_HOSTS = new Set(["127.0.0.1", "localhost", "[::1]"]);
const IDENTITY_HEADER_PREFIXES = ["x-banco-user-", "oai-authenticated-"];

const encoder = new TextEncoder();
const decoder = new TextDecoder();

// ---------------------------------------------------------------- encoding

function base64url(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromBase64url(value: string): Uint8Array | null {
  if (!/^[A-Za-z0-9_-]*$/.test(value)) return null;
  try {
    const binary = atob(value.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - (value.length % 4)) % 4));
    return Uint8Array.from(binary, (char) => char.charCodeAt(0));
  } catch {
    return null;
  }
}

function randomToken(bytes = 32): string {
  return base64url(crypto.getRandomValues(new Uint8Array(bytes)));
}

function timingSafeEqual(a: string, b: string): boolean {
  const left = encoder.encode(a), right = encoder.encode(b);
  let diff = left.length ^ right.length;
  for (let i = 0; i < Math.max(left.length, right.length); i++) diff |= (left[i] ?? 0) ^ (right[i] ?? 0);
  return diff === 0;
}

async function hmac(secret: string, message: string): Promise<string> {
  const key = await crypto.subtle.importKey("raw", encoder.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return base64url(new Uint8Array(await crypto.subtle.sign("HMAC", key, encoder.encode(message))));
}

async function sha256(value: string): Promise<string> {
  return base64url(new Uint8Array(await crypto.subtle.digest("SHA-256", encoder.encode(value))));
}

// ------------------------------------------------------------ signed tokens

/** Signs `payload` for one purpose ("session" or "oauth"); tokens never cross purposes. */
export async function signToken(purpose: string, payload: Record<string, unknown>, secret: string): Promise<string> {
  const body = base64url(encoder.encode(JSON.stringify(payload)));
  return `${body}.${await hmac(secret, `${purpose}.${body}`)}`;
}

/** Returns the payload when the signature is valid and `exp` (seconds) is in the future. */
export async function verifyToken(purpose: string, token: string, secret: string, nowMs: number): Promise<Record<string, unknown> | null> {
  const [body, signature, extra] = token.split(".");
  if (!body || !signature || extra !== undefined || token.length > 4096) return null;
  if (!timingSafeEqual(signature, await hmac(secret, `${purpose}.${body}`))) return null;
  const bytes = fromBase64url(body);
  if (!bytes) return null;
  let payload: unknown;
  try { payload = JSON.parse(decoder.decode(bytes)); } catch { return null; }
  if (!payload || typeof payload !== "object") return null;
  const exp = (payload as { exp?: unknown }).exp;
  if (typeof exp !== "number" || exp * 1000 <= nowMs) return null;
  return payload as Record<string, unknown>;
}

// ------------------------------------------------------------------ helpers

export function normalizeEmail(value: unknown): string {
  return typeof value === "string" ? value.trim().toLowerCase() : "";
}

function isLoopback(url: URL): boolean {
  return LOOPBACK_HOSTS.has(url.hostname);
}

/** The local mock login works only over http on loopback with LOCAL_MOCK_AUTH=1. */
export function mockAuthAllowed(url: URL, env: AuthEnv): boolean {
  return env.LOCAL_MOCK_AUTH === "1" && url.protocol === "http:" && isLoopback(url);
}

/** https everywhere; plain http is accepted only on loopback (local development). */
function transportAllowed(url: URL): boolean {
  return url.protocol === "https:" || (url.protocol === "http:" && isLoopback(url));
}

function cookieNames(url: URL) {
  const secure = url.protocol === "https:";
  return {
    secure,
    session: secure ? "__Host-banco_session" : "banco_session",
    oauth: secure ? "__Host-banco_oauth" : "banco_oauth",
  };
}

function serializeCookie(name: string, value: string, maxAge: number, secure: boolean): string {
  return `${name}=${value}; Path=/; Max-Age=${maxAge}; HttpOnly; SameSite=Lax${secure ? "; Secure" : ""}`;
}

function readCookie(request: Request, name: string): string | null {
  for (const part of (request.headers.get("cookie") ?? "").split(";")) {
    const index = part.indexOf("=");
    if (index > 0 && part.slice(0, index).trim() === name) return part.slice(index + 1).trim();
  }
  return null;
}

/**
 * Same-origin relative path only; anything else (or an /auth/ path) becomes "/".
 * Legacy Portuguese page paths (e.g. /resolver) are mapped to their English
 * canonical path, keeping the query string and hash.
 */
export function safeReturnTo(value: string | null | undefined): string {
  if (!value || !value.startsWith("/") || value.startsWith("//") || value.includes("\\")) return "/";
  let url: URL;
  try { url = new URL(value, "https://app.local"); } catch { return "/"; }
  if (url.origin !== "https://app.local" || url.pathname.startsWith("/auth/")) return "/";
  return `${canonicalPathFor(url.pathname) ?? url.pathname}${url.search}${url.hash}`;
}

function sessionSecret(env: AuthEnv): string | null {
  return env.SESSION_SECRET && env.SESSION_SECRET.length >= 32 ? env.SESSION_SECRET : null;
}

function redirect(location: string, cookies: string[] = [], status = 302): Response {
  const headers = new Headers({ location, "cache-control": "private, no-store" });
  for (const cookie of cookies) headers.append("set-cookie", cookie);
  return new Response(null, { status, headers });
}

// ------------------------------------------------------------------ session

export async function createSessionCookie(url: URL, env: AuthEnv, email: string, nowMs: number): Promise<string> {
  const secret = sessionSecret(env);
  if (!secret) throw new Error("SESSION_SECRET ausente ou curto demais.");
  const iat = Math.floor(nowMs / 1000);
  const token = await signToken("session", { v: 1, role: "owner", email: normalizeEmail(email), iat, exp: iat + SESSION_MAX_AGE_SECONDS }, secret);
  const names = cookieNames(url);
  return serializeCookie(names.session, token, SESSION_MAX_AGE_SECONDS, names.secure);
}

/** Same signing key and cookie as the owner session, with role "demo" and a 2-hour lifetime. */
export async function createDemoSessionCookie(url: URL, env: AuthEnv, nowMs: number): Promise<string> {
  const secret = sessionSecret(env);
  if (!secret) throw new Error("SESSION_SECRET ausente ou curto demais.");
  const iat = Math.floor(nowMs / 1000);
  const token = await signToken("session", { v: 1, role: "demo", email: DEMO_SESSION_EMAIL, iat, exp: iat + DEMO_SESSION_MAX_AGE_SECONDS }, secret);
  const names = cookieNames(url);
  return serializeCookie(names.session, token, DEMO_SESSION_MAX_AGE_SECONDS, names.secure);
}

/**
 * Returns the verified session (e-mail and role), or null.
 * Owner: the e-mail must still match ALLOWED_GOOGLE_EMAIL now, so changing that
 * variable revokes old sessions. Tokens issued before roles existed carry no
 * role and are owner tokens. Demo: role "demo", the fixed demo identity and a
 * lifetime of at most 2 hours. Rotating SESSION_SECRET revokes every session.
 */
export async function sessionIdentity(request: Request, env: AuthEnv, nowMs: number): Promise<SessionIdentity | null> {
  const url = new URL(request.url);
  const secret = sessionSecret(env);
  if (!secret || !transportAllowed(url)) return null;
  const token = readCookie(request, cookieNames(url).session);
  if (!token) return null;
  const payload = await verifyToken("session", token, secret, nowMs);
  if (!payload) return null;
  const email = normalizeEmail(payload.email);
  if (payload.role === "demo") {
    const iat = payload.iat, exp = payload.exp as number;
    const shortLived = typeof iat === "number" && exp - iat <= DEMO_SESSION_MAX_AGE_SECONDS && iat * 1000 <= nowMs + 60_000;
    return shortLived && email === DEMO_SESSION_EMAIL ? { email, role: "demo" } : null;
  }
  if (payload.role !== undefined && payload.role !== "owner") return null;
  if (!email) return null;
  const allowed = normalizeEmail(env.ALLOWED_GOOGLE_EMAIL);
  if (allowed && email === allowed) return { email, role: "owner" };
  if (email === LOCAL_DEV_EMAIL && mockAuthAllowed(url, env)) return { email, role: "owner" };
  return null;
}

/** The signed-in e-mail (owner or demo), or null. */
export async function sessionEmail(request: Request, env: AuthEnv, nowMs: number): Promise<string | null> {
  return (await sessionIdentity(request, env, nowMs))?.email ?? null;
}

// -------------------------------------------------------------- id_token

type GoogleClaims = { iss?: unknown; aud?: unknown; exp?: unknown; email?: unknown; email_verified?: unknown };

function decodeIdToken(idToken: unknown): GoogleClaims | null {
  if (typeof idToken !== "string") return null;
  const parts = idToken.split(".");
  if (parts.length !== 3) return null;
  const bytes = fromBase64url(parts[1]);
  if (!bytes) return null;
  try {
    const claims = JSON.parse(decoder.decode(bytes));
    return claims && typeof claims === "object" ? claims as GoogleClaims : null;
  } catch {
    return null;
  }
}

/**
 * The id_token comes straight from Google's token endpoint over TLS in exchange
 * for our client secret, so its signature need not be re-verified (Google's
 * OpenID Connect guide). The claims are still checked strictly.
 */
export function authorizedEmailFromClaims(claims: GoogleClaims | null, env: AuthEnv, nowMs: number): string | null {
  if (!claims) return null;
  if (typeof claims.iss !== "string" || !GOOGLE_ISSUERS.has(claims.iss)) return null;
  if (!env.GOOGLE_CLIENT_ID || claims.aud !== env.GOOGLE_CLIENT_ID) return null;
  if (typeof claims.exp !== "number" || claims.exp * 1000 <= nowMs) return null;
  if (claims.email_verified !== true) return null;
  const email = normalizeEmail(claims.email);
  const allowed = normalizeEmail(env.ALLOWED_GOOGLE_EMAIL);
  return email && allowed && email === allowed ? email : null;
}

// ------------------------------------------------------------------ routes

function oauthConfigured(env: AuthEnv): boolean {
  return Boolean(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET && sessionSecret(env) && normalizeEmail(env.ALLOWED_GOOGLE_EMAIL));
}

function loginPath(returnTo: string, error?: string): string {
  const params = new URLSearchParams();
  if (returnTo !== "/") params.set("return_to", returnTo);
  if (error) params.set("erro", error);
  const query = params.toString();
  return `/auth/login${query ? `?${query}` : ""}`;
}

/** Locale saved in the cookie (English by default), for the login page and the /auth/* responses. */
export function requestLocale(request: Request): Locale {
  return localeFromCookieHeader(request.headers.get("cookie")) ?? DEFAULT_LOCALE;
}

export type LoginTheme = "light" | "dark";

/** Theme chosen in the app (cookie "theme", written by ThemeProvider); null lets prefers-color-scheme decide. */
export function requestTheme(request: Request): LoginTheme | null {
  const value = readCookie(request, "theme");
  return value === "light" || value === "dark" ? value : null;
}

async function startGoogle(url: URL, env: AuthEnv, nowMs: number, locale: Locale = DEFAULT_LOCALE): Promise<Response> {
  if (!oauthConfigured(env)) return loginPage(url, env, "config", 503, [], locale);
  const returnTo = safeReturnTo(url.searchParams.get("return_to"));
  const state = randomToken();
  const verifier = randomToken(48);
  const exp = Math.floor(nowMs / 1000) + OAUTH_MAX_AGE_SECONDS;
  const token = await signToken("oauth", { state, verifier, returnTo, exp }, sessionSecret(env)!);
  const names = cookieNames(url);
  const authorize = new URL(GOOGLE_AUTHORIZE_URL);
  authorize.search = new URLSearchParams({
    client_id: env.GOOGLE_CLIENT_ID!,
    redirect_uri: `${url.origin}/auth/google/callback`,
    response_type: "code",
    scope: "openid email",
    state,
    code_challenge: await sha256(verifier),
    code_challenge_method: "S256",
    prompt: "select_account",
  }).toString();
  return redirect(authorize.toString(), [serializeCookie(names.oauth, token, OAUTH_MAX_AGE_SECONDS, names.secure)]);
}

async function finishGoogle(request: Request, url: URL, env: AuthEnv, deps: Required<AuthDeps>): Promise<Response> {
  const names = cookieNames(url);
  const clearOauth = serializeCookie(names.oauth, "", 0, names.secure);
  if (!oauthConfigured(env)) return loginPage(url, env, "config", 503, [clearOauth], requestLocale(request), requestTheme(request));

  const nowMs = deps.now();
  const stored = readCookie(request, names.oauth);
  const pending = stored ? await verifyToken("oauth", stored, sessionSecret(env)!, nowMs) : null;
  const state = url.searchParams.get("state");
  if (!pending || typeof pending.state !== "string" || typeof pending.verifier !== "string" || !state || !timingSafeEqual(state, pending.state)) {
    return redirect(loginPath("/", "expirou"), [clearOauth]);
  }
  const returnTo = safeReturnTo(typeof pending.returnTo === "string" ? pending.returnTo : "/");
  const code = url.searchParams.get("code");
  if (url.searchParams.get("error") || !code) return redirect(loginPath(returnTo, "cancelado"), [clearOauth]);

  let claims: GoogleClaims | null = null;
  try {
    const response = await deps.fetch(GOOGLE_TOKEN_URL, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded", accept: "application/json" },
      body: new URLSearchParams({
        code,
        client_id: env.GOOGLE_CLIENT_ID!,
        client_secret: env.GOOGLE_CLIENT_SECRET!,
        redirect_uri: `${url.origin}/auth/google/callback`,
        grant_type: "authorization_code",
        code_verifier: pending.verifier,
      }).toString(),
    });
    if (response.ok) claims = decodeIdToken(((await response.json()) as { id_token?: unknown }).id_token);
    else {
      // Google's OAuth error code (e.g. invalid_client, invalid_grant) is safe to log; never log the body's other fields.
      const googleError = await response.json().then((body) => (body as { error?: unknown })?.error, () => undefined);
      console.error("google_token_exchange_failed", { status: response.status, googleError: typeof googleError === "string" ? googleError.slice(0, 64) : null });
    }
  } catch (error) {
    console.error("google_token_exchange_failed", { error: error instanceof Error ? `${error.name}: ${error.message.slice(0, 120)}` : "unknown" });
    return redirect(loginPath(returnTo, "falhou"), [clearOauth]);
  }
  if (!claims) return redirect(loginPath(returnTo, "falhou"), [clearOauth]);

  const email = authorizedEmailFromClaims(claims, env, nowMs);
  if (!email) return redirect(loginPath(returnTo, "negado"), [clearOauth]);
  return redirect(returnTo, [clearOauth, await createSessionCookie(url, env, email, nowMs)]);
}

function sameOrigin(request: Request, url: URL): boolean {
  const origin = request.headers.get("origin");
  if (origin) return origin === url.origin;
  return request.headers.get("sec-fetch-site") === "same-origin";
}

async function logout(request: Request, url: URL): Promise<Response> {
  const text = loginMessages[requestLocale(request)];
  if (request.method !== "POST") return new Response(text.methodNotAllowed, { status: 405, headers: { allow: "POST" } });
  if (!sameOrigin(request, url)) return new Response(text.originNotAllowed, { status: 403 });
  const names = cookieNames(url);
  return redirect("/auth/login?saiu=1", [serializeCookie(names.session, "", 0, names.secure)], 303);
}

/** POST /auth/demo (same origin only): starts a 2-hour read-only demo session. */
async function startDemo(request: Request, url: URL, env: AuthEnv, nowMs: number): Promise<Response> {
  const locale = requestLocale(request);
  const text = loginMessages[locale];
  if (request.method !== "POST") return new Response(text.methodNotAllowed, { status: 405, headers: { allow: "POST" } });
  if (!sameOrigin(request, url)) return new Response(text.originNotAllowed, { status: 403 });
  if (!sessionSecret(env)) return loginPage(url, env, "config", 503, [], locale, requestTheme(request));
  return redirect("/", [await createDemoSessionCookie(url, env, nowMs)], 303);
}

async function devLogin(url: URL, env: AuthEnv, nowMs: number, locale: Locale = DEFAULT_LOCALE): Promise<Response> {
  if (!mockAuthAllowed(url, env) || !sessionSecret(env)) return new Response(loginMessages[locale].notFound, { status: 404 });
  return redirect(safeReturnTo(url.searchParams.get("return_to")), [await createSessionCookie(url, env, LOCAL_DEV_EMAIL, nowMs)]);
}

/** Handles every /auth/* route. Returns null for any other path. */
export async function handleAuthRoute(request: Request, env: AuthEnv, deps: AuthDeps = {}): Promise<Response | null> {
  const url = new URL(request.url);
  if (!url.pathname.startsWith("/auth/")) return null;
  // Never store the global fetch as an object method: workerd throws
  // "TypeError: Illegal invocation" when fetch runs with a foreign `this`.
  const resolved = { fetch: deps.fetch ?? ((input: RequestInfo | URL, init?: RequestInit) => fetch(input, init)), now: deps.now ?? Date.now };
  const locale = requestLocale(request);
  const text = loginMessages[locale];
  if (!transportAllowed(url)) return new Response(text.httpsRequired, { status: 400 });
  const isGet = request.method === "GET" || request.method === "HEAD";
  switch (url.pathname) {
    case "/auth/login": {
      if (!isGet) break;
      // Only an owner session skips the login page; a demo visitor may still sign in with Google.
      if ((await sessionIdentity(request, env, resolved.now()))?.role === "owner") return redirect(safeReturnTo(url.searchParams.get("return_to")));
      // ?lang=en|pt-BR switches the login locale and saves the preference (same cookie as the app).
      const chosen = resolveLocale(url.searchParams.get("lang"));
      const pageLocale = chosen ?? locale;
      return loginPage(url, env, url.searchParams.get("erro") ?? (url.searchParams.has("saiu") ? "saiu" : undefined), 200, chosen ? [localeCookie(chosen, url.protocol === "https:")] : [], pageLocale, requestTheme(request));
    }
    case "/auth/google/start":
      return isGet ? startGoogle(url, env, resolved.now(), locale) : new Response(text.methodNotAllowed, { status: 405, headers: { allow: "GET" } });
    case "/auth/google/callback":
      return isGet ? finishGoogle(request, url, env, resolved) : new Response(text.methodNotAllowed, { status: 405, headers: { allow: "GET" } });
    case "/auth/logout":
      return logout(request, url);
    case "/auth/demo":
      return startDemo(request, url, env, resolved.now());
    case "/auth/dev-login":
      return isGet ? devLogin(url, env, resolved.now(), locale) : new Response(text.notFound, { status: 404 });
  }
  return new Response(text.notFound, { status: 404 });
}

/** Removes identity headers a browser might send, so only the gate can set them. */
export function stripIdentityHeaders(headers: Headers): Headers {
  const clean = new Headers(headers);
  for (const name of [...clean.keys()]) {
    if (IDENTITY_HEADER_PREFIXES.some((prefix) => name.toLowerCase().startsWith(prefix))) clean.delete(name);
  }
  return clean;
}

/**
 * Gate for every non-/auth request: injects the verified e-mail for the app, or
 * answers 401 (API and non-GET) / redirects to the login page (pages).
 */
export async function gateRequest(request: Request, env: AuthEnv, next: (request: Request) => Promise<Response> | Response, deps: AuthDeps = {}): Promise<Response> {
  const authResponse = await handleAuthRoute(request, env, deps);
  if (authResponse) return authResponse;

  const url = new URL(request.url);
  // Legacy Portuguese page routes move permanently to the English ones before
  // the session check, so saved links keep working (then hit the login if needed).
  if (request.method === "GET" || request.method === "HEAD") {
    const legacy = legacyRedirectTarget(url);
    if (legacy) return redirect(legacy, [], 308);
  }
  const identity = await sessionIdentity(request, env, (deps.now ?? Date.now)());
  if (!identity) {
    if (url.pathname.startsWith("/api/") || (request.method !== "GET" && request.method !== "HEAD")) {
      return Response.json({ error: loginMessages[requestLocale(request)].sessionExpired }, { status: 401, headers: { "cache-control": "private, no-store" } });
    }
    return redirect(loginPath(safeReturnTo(`${url.pathname}${url.search}`)));
  }
  const headers = stripIdentityHeaders(request.headers);
  headers.set(USER_EMAIL_HEADER, identity.email);
  headers.set(USER_ROLE_HEADER, identity.role);
  return next(new Request(request, { headers }));
}

// -------------------------------------------------------------- login page


function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]!);
}

export function loginPage(url: URL, env: AuthEnv, error?: string, status = 200, cookies: string[] = [], locale: Locale = DEFAULT_LOCALE, theme: LoginTheme | null = null): Response {
  const text = loginMessages[locale];
  const returnTo = safeReturnTo(url.searchParams.get("return_to"));
  const query = returnTo === "/" ? "" : `?return_to=${encodeURIComponent(returnTo)}`;
  const message = error && Object.hasOwn(text.errors, error) ? text.errors[error as keyof typeof text.errors] : undefined;
  const other: Locale = locale === "en" ? "pt-BR" : "en";
  const switchParams = new URLSearchParams({ lang: other });
  if (returnTo !== "/") switchParams.set("return_to", returnTo);
  const isNotice = error === "saiu";
  const devLink = mockAuthAllowed(url, env)
    ? `<a class="secondary" href="/auth/dev-login${query}">${escapeHtml(text.localAccount)}</a><p class="hint">${escapeHtml(text.localOnly)}</p>`
    : "";
  const html = `<!DOCTYPE html>
<html lang="${locale}"${theme ? ` data-theme="${theme}"` : ""}>
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="robots" content="noindex">
<title>${escapeHtml(text.title)} · ${escapeHtml(text.appName)}</title>
<link rel="icon" href="/favicon.svg">
<style>
/* Same values and self-hosted fonts as app/globals.css (Paper, Carbon & Slate). */
@font-face{font-family:"Source Serif 4";font-style:normal;font-weight:400 600;font-display:swap;src:url("/fonts/source-serif-4-latin.woff2") format("woff2");unicode-range:U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD}
@font-face{font-family:"Source Serif 4";font-style:italic;font-weight:400 600;font-display:swap;src:url("/fonts/source-serif-4-italic-latin.woff2") format("woff2");unicode-range:U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD}
@font-face{font-family:"Source Sans 3";font-style:normal;font-weight:400 600;font-display:swap;src:url("/fonts/source-sans-3-latin.woff2") format("woff2");unicode-range:U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD}
:root{color-scheme:light;--bg:#f7f6f2;--card:#ffffff;--text:#191a18;--muted:#5c5c56;--brand:#1c1e1c;--brand-text:#fafaf7;--accent:#2b455c;--line:#e2dfd7;--control:#7d7a71;--error-bg:#fcf0f0;--error:#a13232;--notice-bg:#ebeff2}
:root[data-theme="dark"]{color-scheme:dark;--bg:#111211;--card:#181a18;--text:#f0efea;--muted:#a0a098;--brand:#ecebe4;--brand-text:#151614;--accent:#88a8c4;--line:#2b2d29;--control:#7a7b73;--error-bg:#2b1717;--error:#e58080;--notice-bg:#1a232b}
@media (prefers-color-scheme:dark){:root:not([data-theme]){color-scheme:dark;--bg:#111211;--card:#181a18;--text:#f0efea;--muted:#a0a098;--brand:#ecebe4;--brand-text:#151614;--accent:#88a8c4;--line:#2b2d29;--control:#7a7b73;--error-bg:#2b1717;--error:#e58080;--notice-bg:#1a232b}}
*{box-sizing:border-box}body{margin:0;min-height:100vh;display:grid;place-items:center;padding:24px;background:var(--bg);color:var(--text);font:16px/1.5 "Source Sans 3",system-ui,-apple-system,"Segoe UI",sans-serif}
main{width:100%;max-width:380px;background:var(--card);border:1px solid var(--line);border-radius:12px;padding:32px 28px}
.mark{font:italic 600 28px/1 "Source Serif 4",Georgia,serif;color:var(--accent)}h1{font:600 26px/1.2 "Source Serif 4",Georgia,serif;margin:12px 0 4px;text-wrap:balance}p{margin:0 0 20px;color:var(--muted)}
a{display:flex;align-items:center;justify-content:center;min-height:44px;border-radius:8px;font-weight:600;text-decoration:none;padding:0 16px}
a.primary{background:var(--brand);color:var(--brand-text)}a.secondary{margin-top:12px;border:1px solid var(--control);color:var(--text)}
form.demo{margin:12px 0 0}button.secondary{display:flex;align-items:center;justify-content:center;width:100%;min-height:44px;border-radius:8px;font:inherit;font-weight:600;padding:0 16px;cursor:pointer;background:transparent;border:1px solid var(--control);color:var(--text)}
a.secondary:hover,button.secondary:hover{border-color:var(--control)}
a:focus-visible,button:focus-visible{outline:2px solid var(--accent);outline-offset:3px}.alert{border-radius:8px;padding:10px 12px;margin-bottom:20px;font-size:15px}
.alert.error{background:var(--error-bg);color:var(--error)}.alert.notice{background:var(--notice-bg);color:var(--text)}.hint{margin:6px 0 0;font-size:13px;text-align:center}
a.language{margin:16px auto 0;min-height:44px;width:max-content;font-weight:500;font-size:14px;color:var(--muted);text-decoration:underline;text-underline-offset:3px}
</style>
</head>
<body>
<main>
<div class="mark" aria-hidden="true">bq</div>
<h1>${escapeHtml(text.appName)}</h1>
<p>${escapeHtml(text.intro)}</p>
${message ? `<div class="alert ${isNotice ? "notice" : "error"}" role="${isNotice ? "status" : "alert"}">${escapeHtml(message)}</div>` : ""}
<a class="primary" href="/auth/google/start${query}">${escapeHtml(text.google)}</a>
<form method="post" action="/auth/demo" class="demo"><button type="submit" class="secondary">${escapeHtml(text.demo)}</button></form>
<p class="hint">${escapeHtml(text.demoHint)}</p>
${devLink}
<a class="language" href="/auth/login?${escapeHtml(switchParams.toString())}" lang="${other}" hreflang="${other}" aria-label="${escapeHtml(text.switchLanguageLabel)}">${escapeHtml(text.switchLanguage)}</a>
</main>
</body>
</html>`;
  const headers = new Headers({ "content-type": "text/html; charset=utf-8", "cache-control": "private, no-store", "x-frame-options": "DENY", "referrer-policy": "same-origin" });
  for (const cookie of cookies) headers.append("set-cookie", cookie);
  return new Response(html, { status, headers });
}
