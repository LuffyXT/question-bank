import { env } from "cloudflare:workers";
import { getSessionUser } from "@/lib/server/session-user";
import { LOCALE_HEADER, localeFromCookieHeader, type Locale } from "@/lib/i18n/config";
import { DEFAULT_LOCALE } from "@/lib/i18n/default-locale";
import { handleDemoRequest } from "@/lib/demo/handler";

// The proxy's own messages, in the cookie's locale (English by default).
const PROXY_MESSAGES: Record<Locale, { unauthorized: string; upstreamAuth: string; timeout: string; transport: string }> = {
  en: {
    unauthorized: "Unauthorized access.",
    upstreamAuth: "Authentication between the Site and the API Worker failed.",
    timeout: "The API Worker took too long to respond. Check the saved state before trying again.",
    transport: "Communication between the Site and the API Worker failed. Check the saved state before trying again.",
  },
  "pt-BR": {
    unauthorized: "Acesso não autorizado.",
    upstreamAuth: "A autenticação entre Site e Worker falhou.",
    timeout: "O Worker demorou além do limite para responder. Confira o estado salvo antes de tentar novamente.",
    transport: "A comunicação entre Site e Worker falhou. Confira o estado salvo antes de tentar novamente.",
  },
};

// This module is imported only by Next API handlers, never by client components.
// Production: the API Worker has no public URL and is reached through the
// Service Binding env.API. Local development: BANCO_QUESTOES_API_URL may name
// a loopback http Worker, accepted only when the request itself is on loopback.
const SERVICE_BINDING_ORIGIN = "https://banco-questoes-api.internal";
const LOOPBACK_HOSTS = new Set(["127.0.0.1", "localhost", "[::1]"]);
const RESPONSE_HEADERS = ["content-type", "content-length", "cache-control", "etag", "x-content-type-options", "content-disposition"];

type Upstream = { url: URL; secret: string; origin: string; send: (url: URL, init: RequestInit) => Promise<Response> };

function upstreamFor(request: Request): Upstream {
  const secret = env.BANCO_QUESTOES_API_SECRET;
  if (!secret) throw new Error("API não configurada.");
  const source = new URL(request.url);
  if (!source.pathname.startsWith("/api/")) throw new Error("Rota inválida.");
  const path = `/v1/${source.pathname.slice(5)}${source.search}`;

  const configured = env.BANCO_QUESTOES_API_URL;
  if (configured) {
    const base = new URL(configured);
    const localWorker = LOOPBACK_HOSTS.has(source.hostname) && LOOPBACK_HOSTS.has(base.hostname) && base.protocol === "http:";
    if (!localWorker || base.pathname !== "/" || base.search || base.hash || base.username || base.password) {
      throw new Error("Destino da API inválido.");
    }
    return { url: new URL(path, base), secret, origin: source.origin, send: (url, init) => fetch(url, init) };
  }

  const api = env.API;
  if (!api) throw new Error("Service Binding da API ausente.");
  return { url: new URL(path, SERVICE_BINDING_ORIGIN), secret, origin: source.origin, send: (url, init) => api.fetch(url, init) };
}

export async function proxyDomainRequest(request: Request): Promise<Response> {
  const locale = localeFromCookieHeader(request.headers.get("cookie")) ?? DEFAULT_LOCALE;
  const text = PROXY_MESSAGES[locale];
  const user = await getSessionUser();
  if (!user) return Response.json({ error: text.unauthorized }, { status: 401 });
  // SECURITY: only an explicit owner session may reach the API Worker (D1/R2).
  // Demo sessions, or any unexpected role, are answered in memory by lib/demo
  // and never touch the Service Binding, the loopback URL or the API secret.
  if (user.role !== "owner") return handleDemoRequest(request, locale);
  const requestId = crypto.randomUUID();
  const started = Date.now();
  try {
    const { url, secret, origin, send } = upstreamFor(request);
    const headers = new Headers({ authorization: `Bearer ${secret}`, "x-banco-site-origin": origin, "x-banco-request-id": requestId, [LOCALE_HEADER]: locale });
    for (const name of ["content-type", "origin", "sec-fetch-site"]) {
      const value = request.headers.get(name);
      if (value) headers.set(name, value);
    }
    const upstream = await send(url, {
      method: request.method,
      headers,
      ...(request.method === "GET" || request.method === "HEAD" ? {} : { body: await request.arrayBuffer() }),
      signal: AbortSignal.timeout(60_000),
    });
    if (upstream.status === 401) {
      console.error("banco_api_proxy",{requestId,path:url.pathname,category:"upstream_auth",elapsedMs:Date.now()-started});
      return Response.json({error:text.upstreamAuth,code:"UPSTREAM_AUTH",requestId},{status:502});
    }
    if (upstream.status >= 500) console.error("banco_api_proxy",{requestId,path:url.pathname,category:"upstream_error",status:upstream.status,elapsedMs:Date.now()-started});
    const safeHeaders = new Headers();
    for (const name of RESPONSE_HEADERS) {
      const value = upstream.headers.get(name);
      if (value) safeHeaders.set(name, value);
    }
    safeHeaders.set("x-banco-request-id", requestId);
    if (!safeHeaders.has("cache-control")) safeHeaders.set("cache-control", "private, no-store");
    return new Response(upstream.body, { status: upstream.status, headers: safeHeaders });
  } catch (reason) {
    const category = reason instanceof Error && (reason.name === "TimeoutError" || reason.name === "AbortError") ? "timeout" : "transport_or_configuration";
    console.error("banco_api_proxy",{requestId,path:new URL(request.url).pathname,category,elapsedMs:Date.now()-started,errorName:reason instanceof Error?reason.name:"unknown"});
    return Response.json({
      error:category==="timeout"?text.timeout:text.transport,
      code:category==="timeout"?"UPSTREAM_TIMEOUT":"UPSTREAM_TRANSPORT",requestId,
    },{status:category==="timeout"?504:503});
  }
}
