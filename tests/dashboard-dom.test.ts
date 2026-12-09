import assert from "node:assert/strict";
import test, { after, afterEach } from "node:test";
import { createRequire } from "node:module";
import { act, createElement as h } from "react";
import type { Root } from "react-dom/client";
import { installShellDom } from "./helpers/shell-dom.ts";
import { createUiLoader } from "./helpers/ui-module.ts";
import { dashboardFixture, dashboardScenarios } from "./fixtures/dashboard.ts";

const env = installShellDom();
const require = createRequire(import.meta.url);
const { createRoot } = require("react-dom/client") as typeof import("react-dom/client");
const load = createUiLoader({
  "next/navigation": { usePathname: () => "/" },
  "next-themes": { useTheme: () => ({ theme: "light", setTheme: () => {} }) },
  "@/hooks/use-webmcp-tools": { useWebMcpTools: () => {} },
});
const { Dashboard } = load<typeof import("../components/dashboard/dashboard.tsx")>("components/dashboard/dashboard.tsx");
const { AppShell } = load<typeof import("../components/shell/app-shell.tsx")>("components/shell/app-shell.tsx");
const originalFetch = globalThis.fetch;
let root: Root | undefined;
const doc = env.document;
const pause = () => new Promise(resolve => setTimeout(resolve, 10));
afterEach(async () => {
  if (root) await act(async () => { root!.unmount(); root = undefined; await pause(); });
  globalThis.fetch = originalFetch;
});
after(() => env.cleanup());
async function mount(shell = false) {
  root = createRoot(doc.querySelector("#test-root")!);
  await act(async () => { root!.render(shell ? h(AppShell, null, h(Dashboard)) : h(Dashboard)); await pause(); });
}

test("Dashboard real: carrega uma única vez via GET no-store e usa os valores da API", async () => {
  const requests: Array<{ url: string; init?: RequestInit }> = [];
  let complete: (value: Response) => void = () => {};
  globalThis.fetch = ((url: string, init?: RequestInit) => {
    requests.push({ url, init }); return new Promise(resolve => { complete = resolve; });
  }) as typeof fetch;
  await mount();
  assert.ok(doc.querySelector('[aria-busy="true"]'));
  assert.equal(doc.querySelectorAll(".dashboard-metric-value").length, 0);
  await act(async () => { complete(Response.json(dashboardFixture)); await pause(); });
  assert.deepEqual(requests, [{ url: "/api/dashboard", init: { cache: "no-store" } }]);
  assert.deepEqual([...doc.querySelectorAll(".dashboard-metric-value")].map(x => x.textContent), ["12", "75%", "68%", "261"]);
  assert.equal(doc.querySelector('[aria-busy="true"]'), null);
});

test("Dashboard real: falha HTTP mostra mensagem da API sem métricas ou dados de exemplo", async () => {
  globalThis.fetch = (async () => Response.json({ error: "Resumo temporariamente indisponível." }, { status: 503 })) as typeof fetch;
  await mount();
  assert.match(doc.querySelector('[role="alert"]')?.textContent ?? "", /Resumo temporariamente indisponível/);
  assert.equal(doc.querySelectorAll(".dashboard-metric-value").length, 0);
  assert.equal(doc.querySelectorAll(".dashboard-activity-list li").length, 0);
});

test("Dashboard real: falha de rede sem mensagem usa fallback e não fica em loading", async () => {
  globalThis.fetch = (async () => { throw new Error(""); }) as typeof fetch;
  await mount();
  assert.match(doc.querySelector('[role="alert"]')?.textContent ?? "", /Não foi possível carregar o painel/);
  assert.equal(doc.querySelector('[aria-busy="true"]'), null);
});

test("Dashboard real: todos os cenários do contrato passam pelo mesmo componente", async () => {
  for (const scenario of Object.values(dashboardScenarios).filter(x => x.data)) {
    globalThis.fetch = (async () => Response.json(scenario.data)) as typeof fetch;
    await mount();
    assert.equal(doc.querySelector('[role="alert"]'), null, scenario.label);
    assert.equal(doc.querySelectorAll(".dashboard-metric-value").length, 4, scenario.label);
    assert.equal(doc.querySelectorAll(".dashboard-activity-list li").length, scenario.data!.recentAttempts.length, scenario.label);
    await act(async () => { root!.unmount(); root = undefined; await pause(); });
  }
});

test("Dashboard com AppShell real mantém instância, dados e requisição ao recolher e redimensionar", async () => {
  let requests = 0;
  globalThis.fetch = (async () => { requests++; return Response.json(dashboardFixture); }) as typeof fetch;
  await mount(true);
  const dashboard = doc.querySelector(".dashboard");
  const activity = doc.querySelector(".dashboard-activity-list");
  await act(async () => { (doc.querySelector('[data-slot="sidebar-trigger"]') as HTMLElement).click(); await pause(); });
  assert.equal(doc.querySelector('[data-slot="sidebar"]')?.getAttribute("data-state"), "collapsed");
  for (const width of [1024, 768, 390, 320, 1440]) await act(async () => { env.resize(width); await pause(); });
  assert.equal(doc.querySelector(".dashboard"), dashboard);
  assert.equal(doc.querySelector(".dashboard-activity-list"), activity);
  assert.equal(requests, 1);
  assert.deepEqual([...doc.querySelectorAll(".dashboard-metric-value")].map(x => x.textContent), ["12", "75%", "68%", "261"]);
  assert.equal(doc.querySelectorAll('nav[aria-label="Navegação principal"] a').length, 12);
});
