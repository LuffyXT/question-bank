import { env } from "cloudflare:workers";
import { getChatGPTUser } from "@/app/chatgpt-auth";

// This module is imported only by Next API handlers, never by client components.
const WORKER_HOST = "banco-questoes-db-api.gustavoabreudias86.workers.dev";
const LOOPBACK_HOSTS = new Set(["127.0.0.1", "localhost", "[::1]"]);
const RESPONSE_HEADERS = ["content-type", "content-length", "cache-control", "etag", "x-content-type-options", "content-disposition"];

function targetUrl(request: Request) {
  const configured = env.BANCO_QUESTOES_API_URL;
  const secret = env.BANCO_QUESTOES_API_SECRET;
  if (!configured || !secret) throw new Error("API não configurada.");
  const base = new URL(configured);
  const source = new URL(request.url);
  // Local development only: a loopback Worker over http is accepted solely when
  // the incoming request itself arrived on loopback. A hosted Site never does.
  const localWorker = LOOPBACK_HOSTS.has(source.hostname) && LOOPBACK_HOSTS.has(base.hostname) && base.protocol === "http:";
  const productionWorker = base.protocol === "https:" && base.hostname === WORKER_HOST && !base.port;
  if (!(localWorker || productionWorker) || base.pathname !== "/" || base.search || base.hash || base.username || base.password) {
    throw new Error("Destino da API inválido.");
  }
  if (!source.pathname.startsWith("/api/")) throw new Error("Rota inválida.");
  return { url: new URL(`/v1/${source.pathname.slice(5)}${source.search}`, base), secret, origin: source.origin };
}

export async function proxyDomainRequest(request: Request): Promise<Response> {
  if (!await getChatGPTUser()) return Response.json({ error: "Acesso não autorizado." }, { status: 401 });
  const requestId = crypto.randomUUID();
  const started = Date.now();
  try {
    const { url, secret, origin } = targetUrl(request);
    const headers = new Headers({ authorization: `Bearer ${secret}`, "x-banco-site-origin": origin, "x-banco-request-id": requestId });
    for (const name of ["content-type", "origin", "sec-fetch-site"]) {
      const value = request.headers.get(name);
      if (value) headers.set(name, value);
    }
    const upstream = await fetch(url, {
      method: request.method,
      headers,
      ...(request.method === "GET" || request.method === "HEAD" ? {} : { body: await request.arrayBuffer() }),
      signal: AbortSignal.timeout(60_000),
    });
    if (upstream.status === 401) {
      console.error("banco_api_proxy",{requestId,path:url.pathname,category:"upstream_auth",elapsedMs:Date.now()-started});
      return Response.json({error:"A autenticação entre Site e Worker falhou.",code:"UPSTREAM_AUTH",requestId},{status:502});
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
      error:category==="timeout"?"O Worker demorou além do limite para responder. Confira o estado salvo antes de tentar novamente.":"A comunicação entre Site e Worker falhou. Confira o estado salvo antes de tentar novamente.",
      code:category==="timeout"?"UPSTREAM_TIMEOUT":"UPSTREAM_TRANSPORT",requestId,
    },{status:category==="timeout"?504:503});
  }
}
