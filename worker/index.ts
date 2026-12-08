import { GET as attemptsGet, POST as attemptsPost, DELETE as attemptsDelete } from "./domain/api/attempts/route";
import { GET as baseTextsGet, PATCH as baseTextsPatch, DELETE as baseTextsDelete } from "./domain/api/base-texts/route";
import { GET as classificationsGet, PATCH as classificationsPatch } from "./domain/api/classifications/route";
import { GET as dashboardGet } from "./domain/api/dashboard/route";
import { POST as candidateEntitiesPost } from "./domain/api/import-candidates/[id]/entities/route";
import { PATCH as candidatePatch } from "./domain/api/import-candidates/[id]/route";
import { GET as importGet, PATCH as importPatch } from "./domain/api/imports/[id]/route";
import { PATCH as importReviewsPatch } from "./domain/api/imports/[id]/reviews/route";
import { GET as importsGet, POST as importsPost } from "./domain/api/imports/route";
import { POST as maintenancePost } from "./domain/api/maintenance/route";
import { GET as mediaGet, PATCH as mediaPatch, DELETE as mediaDelete } from "./domain/api/media/[id]/route";
import { GET as mediaAuditGet } from "./domain/api/media/audit/route";
import { POST as mediaOrderPost } from "./domain/api/media/order/route";
import { GET as mediaListGet, POST as mediaPost } from "./domain/api/media/route";
import { GET as metaGet, POST as metaPost } from "./domain/api/meta/route";
import { GET as questionGet, PATCH as questionPatch, DELETE as questionDelete } from "./domain/api/questions/[id]/route";
import { PATCH as questionsBulkPatch } from "./domain/api/questions/bulk/route";
import { GET as questionsGet, POST as questionsPost } from "./domain/api/questions/route";
import { GET as reviewGet, POST as reviewPost } from "./domain/api/review/route";
import { GET as entitiesGet, POST as entitiesPost, PATCH as entitiesPatch, DELETE as entitiesDelete } from "./domain/api/settings/entities/route";
import { POST as entitiesBulkPost } from "./domain/api/settings/entities/bulk/route";
import { GET as simulationGet, PATCH as simulationPatch, DELETE as simulationDelete } from "./domain/api/simulations/[id]/route";
import { GET as simulationsGet, POST as simulationsPost } from "./domain/api/simulations/route";
import { GET as statisticsGet } from "./domain/api/statistics/route";
import type { NextRequest } from "next/server";
import { LOCALE_HEADER, resolveLocale, type Locale } from "@/lib/i18n/config";
import { DEFAULT_LOCALE } from "@/lib/i18n/default-locale";
import { localizePayload } from "@/lib/i18n/server-messages";

type Context = { params: Promise<{ id: string }> };
type Handler = (request: NextRequest, context: Context) => Promise<Response>;
type Operations = Partial<Record<"GET" | "POST" | "PATCH" | "DELETE", Handler>>;

// The route table is an allowlist of domain operations. A caller cannot submit
// SQL, table names or object keys to an administrative gateway.
const routes: Array<{ path: RegExp; operations: Operations }> = [
  { path: /^\/v1\/attempts$/, operations: { GET: attemptsGet, POST: attemptsPost, DELETE: attemptsDelete } },
  { path: /^\/v1\/base-texts$/, operations: { GET: baseTextsGet, PATCH: baseTextsPatch, DELETE: baseTextsDelete } },
  { path: /^\/v1\/classifications$/, operations: { GET: classificationsGet, PATCH: classificationsPatch } },
  { path: /^\/v1\/dashboard$/, operations: { GET: dashboardGet } },
  { path: /^\/v1\/import-candidates\/([1-9]\d*)\/entities$/, operations: { POST: candidateEntitiesPost } },
  { path: /^\/v1\/import-candidates\/([1-9]\d*)$/, operations: { PATCH: candidatePatch } },
  { path: /^\/v1\/imports\/([1-9]\d*)$/, operations: { GET: importGet, PATCH: importPatch } },
  { path: /^\/v1\/imports\/([1-9]\d*)\/reviews$/, operations: { PATCH: importReviewsPatch } },
  { path: /^\/v1\/imports$/, operations: { GET: importsGet, POST: importsPost } },
  { path: /^\/v1\/maintenance$/, operations: { POST: maintenancePost } },
  { path: /^\/v1\/media\/([1-9]\d*)$/, operations: { GET: mediaGet, PATCH: mediaPatch, DELETE: mediaDelete } },
  { path: /^\/v1\/media\/audit$/, operations: { GET: mediaAuditGet } },
  { path: /^\/v1\/media\/order$/, operations: { POST: mediaOrderPost } },
  { path: /^\/v1\/media$/, operations: { GET: mediaListGet, POST: mediaPost } },
  { path: /^\/v1\/meta$/, operations: { GET: metaGet, POST: metaPost } },
  { path: /^\/v1\/questions\/([1-9]\d*)$/, operations: { GET: questionGet, PATCH: questionPatch, DELETE: questionDelete } },
  { path: /^\/v1\/questions\/bulk$/, operations: { PATCH: questionsBulkPatch } },
  { path: /^\/v1\/questions$/, operations: { GET: questionsGet, POST: questionsPost } },
  { path: /^\/v1\/review$/, operations: { GET: reviewGet, POST: reviewPost } },
  { path: /^\/v1\/settings\/entities$/, operations: { GET: entitiesGet, POST: entitiesPost, PATCH: entitiesPatch, DELETE: entitiesDelete } },
  { path: /^\/v1\/settings\/entities\/bulk$/, operations: { POST: entitiesBulkPost } },
  { path: /^\/v1\/simulations\/([1-9]\d*)$/, operations: { GET: simulationGet, PATCH: simulationPatch, DELETE: simulationDelete } },
  { path: /^\/v1\/simulations$/, operations: { GET: simulationsGet, POST: simulationsPost } },
  { path: /^\/v1\/statistics$/, operations: { GET: statisticsGet } },
];

export interface WorkerEnv {
  DB: D1Database;
  MEDIA: R2Bucket;
  API_SHARED_SECRET: string;
}

function authorized(request: Request, secret: string): boolean {
  const header = request.headers.get("authorization");
  if (!secret || !header?.startsWith("Bearer ")) return false;
  const supplied = header.slice(7);
  // Compare fixed-length digests; the secret itself is never logged or returned.
  if (!supplied || supplied.length > 4096) return false;
  return timingSafeMatch(supplied, secret);
}

/**
 * Idioma da resposta: cabeçalho x-locale enviado pelo proxy do Site (inglês por padrão).
 * As mensagens são escritas em português no código e traduzidas aqui, na saída, só nos
 * campos de mensagem (lib/i18n/server-messages.ts). Valores canônicos não mudam.
 */
function responseLocale(request: Request): Locale {
  return resolveLocale(request.headers.get(LOCALE_HEADER)) ?? DEFAULT_LOCALE;
}

async function localizeResponse(response: Response, locale: Locale): Promise<Response> {
  if (locale !== "en" || !(response.headers.get("content-type") ?? "").includes("application/json")) return response;
  const text = await response.text();
  let body: unknown;
  try { body = JSON.parse(text); } catch { return new Response(text, response); }
  const headers = new Headers(response.headers);
  headers.delete("content-length");
  headers.append("vary", "x-locale");
  return new Response(JSON.stringify(localizePayload(body, locale)), { status: response.status, statusText: response.statusText, headers });
}

function timingSafeMatch(supplied: string, expected: string): boolean {
  const encoder = new TextEncoder();
  const a = encoder.encode(supplied), b = encoder.encode(expected);
  let diff = a.length ^ b.length;
  for (let i = 0; i < Math.max(a.length, b.length); i++) diff |= (a[i] ?? 0) ^ (b[i] ?? 0);
  return diff === 0;
}

const worker = {
  async fetch(request: Request, env: WorkerEnv): Promise<Response> {
    if (!authorized(request, env.API_SHARED_SECRET)) return Response.json({ error: "Unauthorized" }, { status: 401 });
    const url = new URL(request.url);
    const route = routes.find((entry) => entry.path.test(url.pathname));
    const method = request.method as keyof Operations;
    const match = route?.path.exec(url.pathname);
    const handler = route?.operations[method];
    const locale = responseLocale(request);
    if (!match || !handler) return localizeResponse(Response.json({ error: "Operação não encontrada." }, { status: 404 }), locale);

    // Origin is used only to preserve same-origin checks in the media handlers.
    // It does not affect routing, authentication, D1 or R2 access.
    const siteOrigin = request.headers.get("x-banco-site-origin");
    const originalOrigin = siteOrigin && /^https:\/\/[^/]+$/.test(siteOrigin) ? siteOrigin : url.origin;
    const originalUrl = new URL(url.pathname.replace(/^\/v1/, "/api") + url.search, originalOrigin);
    const domainRequest = new Request(originalUrl, request);
    Object.defineProperty(domainRequest, "nextUrl", { value: originalUrl });
    try {
      return await localizeResponse(await handler(domainRequest as NextRequest, { params: Promise.resolve({ id: match[1] ?? "" }) }), locale);
    } catch {
      return localizeResponse(Response.json({ error: "A operação não pôde ser concluída. Tente novamente." }, { status: 503 }), locale);
    }
  },
};

export default worker;
