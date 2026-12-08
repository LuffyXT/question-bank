// Camada /api/* do Modo Demo no servidor. É a segunda linha de defesa: no
// navegador, lib/demo/client.ts intercepta /api/* e roda o workspace local
// (lib/demo/workspace.ts) sobre o IndexedDB do visitante, então em uso normal
// nenhuma requisição demo chega aqui. Quando chega (JavaScript ainda não
// carregado, fetch direto, curl com o cookie demo), o servidor responde as
// leituras com o acervo inicial recém-criado em memória e recusa as escritas
// com 403 DEMO_READ_ONLY, porque o servidor não guarda o estado de ninguém.
// A única exceção é POST /api/attempts, corrigida sem gravar nada.
// Nunca chama o API Worker, o D1 ou o R2.
// Sem alias "@/": o módulo é carregado direto pelo Node nos testes.

import type { Locale } from "../i18n/config.ts";
import { localizePayload } from "../i18n/server-messages.ts";
import { demoMediaResponse } from "./media.ts";
import { createDemoState } from "./state.ts";
import { runWorkspace, type WorkspaceResult } from "./workspace.ts";

export { createDemoState } from "./state.ts";
export { demoDashboard, demoMeta, demoReviewItems, demoStatistics, demoView } from "./workspace.ts";

type Messages = { readOnly: string; notFound: string; imageNotFound: string };

export const DEMO_MESSAGES: Record<Locale, Messages> = {
  en: {
    readOnly: "Demo changes are saved only in your browser. Reload the page and try again.",
    notFound: "Not found.",
    imageNotFound: "Image not found.",
  },
  "pt-BR": {
    readOnly: "As alterações da demo ficam salvas apenas no seu navegador. Recarregue a página e tente novamente.",
    notFound: "Não encontrado.",
    imageNotFound: "Imagem não encontrada.",
  },
};

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), {
  status,
  headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
});

/** Turns a workspace result into a Response, translating server messages for the active locale. */
export function workspaceResponse(result: WorkspaceResult, locale: Locale): Response {
  if (result.binary) {
    return new Response(result.binary.data as BodyInit, {
      status: result.status,
      headers: {
        "content-type": result.binary.mimeType,
        "cache-control": "private, no-store",
        "x-content-type-options": "nosniff",
        "content-security-policy": "default-src 'none'; style-src 'unsafe-inline'; sandbox",
      },
    });
  }
  return json(localizePayload(result.body ?? null, locale), result.status);
}

/**
 * Answers one /api/* request of a demo session on the server. Pure: no network,
 * no D1, no R2, nothing kept between requests.
 */
export async function handleDemoRequest(request: Request, locale: Locale, nowMs: number = Date.now()): Promise<Response> {
  const text = DEMO_MESSAGES[locale] ?? DEMO_MESSAGES.en;
  const url = new URL(request.url);
  const path = url.pathname.replace(/\/+$/, "");
  const method = request.method.toUpperCase();
  if (!path.startsWith("/api/")) return json({ error: text.notFound }, 404);
  const read = method === "GET" || method === "HEAD";
  const refused = () => json({ error: text.readOnly, code: "DEMO_READ_ONLY" }, 403);

  if (!read && !(method === "POST" && path === "/api/attempts")) return refused();
  // Impact previews only exist to confirm a deletion, which only the browser workspace can do.
  if (read && url.searchParams.get("impact") === "1") return refused();

  const mediaMatch = /^\/api\/media\/(\d+)$/.exec(path);
  if (read && mediaMatch) return demoMediaResponse(Number(mediaMatch[1])) ?? json({ error: text.imageNotFound }, 404);

  // A fresh initial workspace per request: the attempt is graded and then thrown away.
  const result = await runWorkspace({ state: createDemoState(nowMs), nowMs }, request);
  if (method === "POST" && result.status === 201 && result.body && typeof result.body === "object") {
    return json({ ...localizePayload(result.body as Record<string, unknown>, locale), persisted: false }, 201);
  }
  return workspaceResponse(result, locale);
}
