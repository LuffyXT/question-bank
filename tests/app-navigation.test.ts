import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync, existsSync } from "node:fs";
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createUiLoader } from "./helpers/ui-module.ts";
import { compiledDesignCss, contrast, themeTokens } from "./helpers/design-theme.ts";

const expected = ["/", "/practice", "/mock-exams", "/notebook", "/review", "/bank", "/import", "/questions/new", "/classify", "/history", "/analytics", "/settings"];
let pathname = "/practice";
const load = createUiLoader({
  "next/navigation": { usePathname: () => pathname },
  "next-themes": { useTheme: () => ({ theme: "light", setTheme: () => {} }) },
  "@/hooks/use-webmcp-tools": { useWebMcpTools: () => {} },
});
const { navigationGroups, isNavigationActive, navigationContext } = load<typeof import("../components/shell/app-navigation.ts")>("components/shell/app-navigation.ts");
const { AppShell } = load<typeof import("../components/shell/app-shell.tsx")>("components/shell/app-shell.tsx");

test("navegação mantém exatamente os 12 destinos e três grupos da Etapa 1", () => {
  assert.deepEqual(navigationGroups.flatMap((group) => group.items.map((item) => item.href)), expected);
  assert.deepEqual(navigationGroups.map((group) => group.label), ["Estudar", "Acervo", "Acompanhar"]);
  for (const href of expected) assert.ok(existsSync(href === "/" ? "app/page.tsx" : `app${href}/page.tsx`), href);
});

test("rota ativa usa limites de segmento e inclui edição/histórico/execução existentes", () => {
  for (const href of expected) assert.equal(isNavigationActive(href, href), true, href);
  assert.equal(isNavigationActive("/", "/practice"), false);
  assert.equal(isNavigationActive("/mock-exams", "/mock-exams/history"), true);
  assert.equal(isNavigationActive("/mock-exams", "/mock-exams/123"), true);
  assert.equal(isNavigationActive("/bank", "/questions/123/edit"), true);
  assert.equal(isNavigationActive("/mock-exams", "/mock-exams-extra"), false);
  assert.equal(isNavigationActive("/bank", "/bancox"), false);
  assert.equal(isNavigationActive("/bank", "/questions/123"), false);
});

test("topbar deriva contexto real da rota, sem inventar métricas ou estado do simulado", () => {
  assert.deepEqual(navigationContext("/practice"), { section: "Estudar", detail: undefined });
  assert.deepEqual(navigationContext("/import"), { section: "Acervo", detail: undefined });
  assert.deepEqual(navigationContext("/questions/7/edit"), { section: "Acervo", detail: "Editar questão" });
  assert.deepEqual(navigationContext("/mock-exams/7"), { section: "Estudar", detail: "Simulados" });
  assert.deepEqual(navigationContext("/mock-exams/history"), { section: "Estudar", detail: "Histórico de simulados" });
  assert.deepEqual(navigationContext("/history"), { section: "Acompanhar", detail: undefined });
});

test("SSR usa links nativos, um único trigger e destino acessível para o skip link", () => {
  const html = renderToStaticMarkup(h(AppShell, null, h("input", { name: "draft", defaultValue: "Rascunho" })));
  const nav = html.match(/<nav aria-label="Navegação principal">([\s\S]*?)<\/nav>/)?.[1] ?? "";
  assert.deepEqual([...nav.matchAll(/href="([^"]+)"/g)].map((match) => match[1]), expected);
  assert.equal([...html.matchAll(/data-slot="sidebar-trigger"/g)].length, 1);
  assert.equal([...html.matchAll(/data-slot="sidebar-rail"/g)].length, 0);
  assert.match(html, /href="#conteudo"/);
  assert.match(html, /id="conteudo" tabindex="-1"/);
  assert.match(html, /aria-label="Recolher navegação"/);
  assert.match(html, /aria-expanded="true"/);
  const controlled = html.match(/aria-controls="([^"]+)"/)?.[1];
  assert.ok(controlled && html.includes(`id="${controlled}"`));
  assert.match(nav, /href="\/practice"[^>]*aria-label="Resolver questões"[^>]*aria-current="page"/);
});

test("todas as rotas renderizam só um item ativo, inclusive as subpáginas", () => {
  for (const route of [...expected, "/questions/9/edit", "/mock-exams/9", "/mock-exams/history"]) {
    pathname = route;
    const html = renderToStaticMarkup(h(AppShell, null, "Conteúdo"));
    assert.equal([...html.matchAll(/aria-current="page"/g)].length, 1, route);
  }
  pathname = "/practice";
});

test("navegação não instala listeners globais nem handlers de clique em links", () => {
  const shell = readFileSync("components/shell/app-shell.tsx", "utf8");
  const sidebar = readFileSync("components/ui/sidebar.tsx", "utf8");
  assert.doesNotMatch(shell, /router\.|next\/link|addEventListener|onClick=/);
  assert.doesNotMatch(sidebar, /window\.addEventListener|document\.addEventListener|SIDEBAR_KEYBOARD_SHORTCUT/);
  assert.doesNotMatch(shell, /<SidebarRail|key=\{pathname\}|Preparação para concursos públicos/);
  assert.match(sidebar, /<Sheet open=\{openMobile\} onOpenChange=\{setOpenMobile\}/);
  assert.doesNotMatch(sidebar, /forceMount/);
});

const cssResult = compiledDesignCss();
test("CSS compilado preserva 216/68px, estados instantâneos e rolagem da sidebar recolhida", async () => {
  const tokens = themeTokens(false);
  assert.equal(tokens["navigation-width"], "13.5rem");
  assert.equal(tokens["navigation-width-collapsed"], "4.25rem");
  const source = readFileSync("components/ui/sidebar.tsx", "utf8");
  const content = source.slice(source.indexOf("function SidebarContent"), source.indexOf("function SidebarGroup("));
  assert.match(content, /overflow-y-auto/);
  assert.doesNotMatch(content, /collapsible=icon.*overflow-hidden/);
  const css = (await cssResult).css;
  assert.match(css, /\[data-collapsible="icon"\] :is\(\.shell-brand-name, \.shell-nav-label, \.shell-theme-label\)/);
  assert.match(css, /\.shell-nav-tooltip[^}]*animation: none/);
  assert.doesNotMatch(source.slice(source.indexOf("function Sidebar("), source.indexOf("function SidebarRail")), /transition-\[width\]|duration-200/);
});

test("labels longos podem quebrar linha; mobile tem safe areas e menu limitado ao viewport", async () => {
  const css = (await cssResult).css;
  assert.match(css, /\.shell-nav-label[^}]*white-space: normal;[^}]*overflow-wrap: anywhere/);
  assert.match(css, /\.shell-mobile-panel[^}]*max-width: calc\(100vw - 1rem\)/);
  assert.match(css, /\.shell-mobile-panel \.shell-sidebar-header[^}]*safe-area-inset-top/);
  assert.match(css, /\.shell-sidebar-footer[^}]*safe-area-inset-bottom/);
  assert.match(css, /\.shell-mobile-panel \[data-slot="sidebar-menu-button"\][^}]*min-height: var\(--control-touch-height\)/);
  assert.match(readFileSync("app/layout.tsx", "utf8"), /viewportFit: "cover"/);
});

for (const dark of [false, true]) {
  test(`contraste de marca/grupos/links/ativo e foco da navegação ${dark ? "escuro" : "claro"}`, () => {
    const t = themeTokens(dark);
    for (const [fg, bg, ratio] of [
      ["sidebar-foreground", "sidebar", 4.5], ["sidebar-muted", "sidebar", 4.5],
      ["sidebar-accent-foreground", "sidebar-accent", 4.5], ["sidebar-primary", "sidebar", 3],
      ["sidebar-ring", "sidebar", 3], ["sidebar-ring", "sidebar-accent", 3],
      ["muted-foreground", "background", 4.5],
    ] as const) assert.ok(contrast(t[fg], t[bg]) >= ratio, `${fg}/${bg}`);
  });
}
