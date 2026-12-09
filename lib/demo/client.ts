// Workspace demo no navegador. Em uma sessão demo, components/demo/demo-runtime.tsx
// instala installDemoInterceptor: todo fetch para /api/* da própria origem é
// respondido aqui, pelo mesmo lib/demo/workspace.ts que o servidor usa, sobre
// o estado salvo no IndexedDB deste navegador (lib/demo/storage.ts). Cada
// navegador/perfil tem o seu próprio workspace; nada é enviado ao servidor.
// Sessões owner nunca renderizam o DemoRuntime, então nunca chegam aqui.
// Sem alias "@/": o módulo é carregado direto pelo Node nos testes.

import { localeFromCookieHeader, type Locale } from "../i18n/config.ts";
import { DEFAULT_LOCALE } from "../i18n/default-locale.ts";
import { workspaceResponse } from "./handler.ts";
import { createDemoState, DEMO_STATE_VERSION, isDemoState, type DemoState } from "./state.ts";
import type { DemoStorage } from "./storage.ts";
import { runWorkspace } from "./workspace.ts";

export type DemoClient = {
  /** Answers one /api/* request from the local workspace. */
  handle(request: Request): Promise<Response>;
  /** Deletes the local workspace and seeds a clean one. */
  reset(): Promise<void>;
};

export type DemoClientOptions = {
  storage: DemoStorage;
  now?: () => number;
  locale?: () => Locale;
};

const browserLocale = (): Locale =>
  (typeof document !== "undefined" ? localeFromCookieHeader(document.cookie) : null) ?? DEFAULT_LOCALE;

export function createDemoClient({ storage, now = Date.now, locale = browserLocale }: DemoClientOptions): DemoClient {
  // One request at a time per tab: a write never interleaves with another read-modify-write.
  let queue: Promise<unknown> = Promise.resolve();
  const serial = <T>(task: () => Promise<T>): Promise<T> => {
    const next = queue.then(task, task);
    queue = next.catch(() => undefined);
    return next;
  };

  const seed = async () => {
    await storage.clear();
    const state = createDemoState(now());
    await storage.saveState(state);
    return state;
  };

  // The state is read again for every request, so a change made in another tab is seen at once.
  const load = async (): Promise<DemoState> => {
    const saved = await storage.loadState();
    return isDemoState(saved) && saved.version === DEMO_STATE_VERSION ? saved : seed();
  };

  return {
    handle: (request) => serial(async () => {
      const state = await load();
      const nowMs = now();
      const result = await runWorkspace({ state, nowMs, blobs: storage.blobs }, request);
      if (result.changed) await storage.saveState(state);
      return workspaceResponse(result, locale());
    }),
    reset: () => serial(async () => { await seed(); }),
  };
}

type FetchHost = { fetch: typeof fetch; location: { href: string; origin: string } };

/** True only for requests to this origin's /api/*; data:, blob: and other origins pass through. */
export function isLocalApiRequest(input: RequestInfo | URL, host: FetchHost["location"]): boolean {
  const raw = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
  let url: URL;
  try { url = new URL(raw, host.href); } catch { return false; }
  return url.origin === host.origin && (url.pathname === "/api" || url.pathname.startsWith("/api/"));
}

/** Patches host.fetch so /api/* is answered by the local workspace. Returns the uninstall function. */
export function installDemoInterceptor(client: DemoClient, host: FetchHost = globalThis as unknown as FetchHost): () => void {
  const original = host.fetch;
  const patched: typeof fetch = (input, init) => {
    if (!isLocalApiRequest(input, host.location)) return original.call(host, input, init);
    const request = input instanceof Request ? new Request(input, init) : new Request(new URL(String(input), host.location.href), init);
    return client.handle(request);
  };
  host.fetch = patched;
  return () => { if (host.fetch === patched) host.fetch = original; };
}
