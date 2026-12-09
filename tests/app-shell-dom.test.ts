import assert from "node:assert/strict";
import test, { after, afterEach } from "node:test";
import { createRequire } from "node:module";
import { act, createContext, createElement as h, useContext, useEffect, useState, type ReactNode } from "react";
import type { Root } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { installShellDom } from "./helpers/shell-dom.ts";
import { createUiLoader } from "./helpers/ui-module.ts";

const env = installShellDom();
const require = createRequire(import.meta.url);
// Load DOM-sensitive Radix/ReactDOM modules only after installing the test DOM.
const { createRoot, hydrateRoot } = require("react-dom/client") as typeof import("react-dom/client");
const ThemeContext = createContext<{ theme: string; setTheme: (theme: string) => void }>({ theme: "light", setTheme: () => {} });
const load = createUiLoader({
  "next/navigation": { usePathname: () => "/practice" },
  "next-themes": { useTheme: () => useContext(ThemeContext) },
  "@/hooks/use-webmcp-tools": { useWebMcpTools: () => {} },
});
const { AppShell } = load<typeof import("../components/shell/app-shell.tsx")>("components/shell/app-shell.tsx");
const { ReadingSettings, useReadingPreferences } = load<typeof import("../components/shared/reading-settings.tsx")>("components/shared/reading-settings.tsx");
const { readingPreferencesStore, readingStorageKey } = load<typeof import("../lib/reading-preferences.ts")>("lib/reading-preferences.ts");
const document = env.document;
type ValueControl = HTMLElement & { value: string };
let root: Root | undefined;
let mounts = 0;
let unmounts = 0;

function TestTheme({ children }: { children?: ReactNode }) {
  const [theme, setTheme] = useState("light");
  return h(ThemeContext.Provider, { value: { theme, setTheme } }, children);
}
function StudyProbe() {
  const [draft, setDraft] = useState("");
  const [discipline, setDiscipline] = useState("portugues");
  const [answers, setAnswers] = useState(0);
  const [ticks, setTicks] = useState(0);
  const reading = useReadingPreferences();
  useEffect(() => {
    mounts++;
    const timer = setInterval(() => setTicks((v) => v + 1), 1000);
    return () => { unmounts++; clearInterval(timer); };
  }, []);
  return h("section", { "aria-label": "Estado de estudo de teste" },
    h("label", null, "Rascunho", h("input", { name: "draft", value: draft, onChange: (event) => setDraft(event.currentTarget.value) })),
    h("label", null, "Disciplina", h("select", { name: "discipline", value: discipline, onChange: (event) => setDiscipline((event.currentTarget as ValueControl).value) },
      h("option", { value: "portugues" }, "Língua Portuguesa"), h("option", { value: "matematica" }, "Matemática"))),
    h("button", { type: "button", onClick: () => setAnswers((v) => v + 1), "data-testid": "answer" }, "Responder da amostra"),
    h("output", { "data-testid": "answers" }, answers), h("time", { "data-testid": "clock" }, ticks),
    h("output", { "data-testid": "reading" }, JSON.stringify(reading)), h(ReadingSettings));
}
const pause = (ms = 5) => new Promise((resolve) => setTimeout(resolve, ms));
const element = <T extends Element = HTMLElement>(selector: string): T => {
  const found = document.querySelector<T>(selector);
  assert.ok(found, `Não encontrado: ${selector}`);
  return found;
};
async function mount(width = 1440, hydrate = false) {
  mounts = 0; unmounts = 0;
  env.resize(width);
  document.documentElement.className = "light";
  readingPreferencesStore.reset();
  const container = element("#test-root");
  const tree = h(TestTheme, null, h(AppShell, null, h(StudyProbe)));
  const errors: unknown[] = [];
  let ssrField: Element | null = null;
  if (hydrate) {
    container.innerHTML = renderToString(tree);
    ssrField = container.querySelector('input[name="draft"]');
    await act(async () => { root = hydrateRoot(container, tree, { onRecoverableError: (error) => errors.push(error) }); await pause(); });
  } else {
    root = createRoot(container);
    await act(async () => { root!.render(tree); await pause(); });
  }
  return { errors, ssrField };
}
async function click(selector: string) {
  await act(async () => { element<HTMLButtonElement>(selector).click(); await pause(); });
}
async function key(target: Element, key: string, options: KeyboardEventInit = {}) {
  const event = new env.window.KeyboardEvent("keydown", { key, bubbles: true, cancelable: true, ...options });
  await act(async () => { target.dispatchEvent(event); await pause(); });
  return event;
}
async function resize(width: number) {
  await act(async () => { env.resize(width); await pause(); });
}
afterEach(async () => {
  if (root) await act(async () => { root!.unmount(); root = undefined; await pause(); });
  assert.equal(document.querySelector('[data-slot="sheet-overlay"]'), null);
  assert.equal(document.body.style.pointerEvents, "");
  assert.equal(document.body.hasAttribute("data-scroll-locked"), false);
});
after(() => env.cleanup());

test("DOM simulado: hidratação desktop/mobile mantém o conteúdo SSR e controles interativos", async () => {
  for (const width of [1440, 390]) {
    const { errors, ssrField } = await mount(width, true);
    assert.deepEqual(errors, []);
    assert.equal(element('input[name="draft"]') === ssrField, true);
    await click('[data-slot="sidebar-trigger"]');
    if (width < 768) {
      assert.equal(document.querySelectorAll('[role="dialog"]').length, 1);
      await click('[data-slot="sheet-close"]');
    } else assert.equal(element('[data-slot="sidebar"]').getAttribute("data-state"), "collapsed");
    assert.equal(mounts, 1); assert.equal(unmounts, 0);
    await act(async () => { root!.unmount(); root = undefined; await pause(); });
  }
});

test("DOM simulado: recolher/expandir altera só a navegação, com nomes e aria corretos", async () => {
  await mount();
  const trigger = element<HTMLButtonElement>('[data-slot="sidebar-trigger"]');
  const content = element("#conteudo");
  const field = element('input[name="draft"]');
  assert.equal(trigger.getAttribute("aria-label"), "Recolher navegação");
  await click('[data-slot="sidebar-trigger"]');
  assert.equal(element('[data-slot="sidebar"]').getAttribute("data-state"), "collapsed");
  assert.equal(trigger.getAttribute("aria-expanded"), "false");
  assert.equal(trigger.getAttribute("aria-label"), "Expandir navegação");
  for (const link of document.querySelectorAll("nav a")) assert.ok(link.getAttribute("aria-label") && link.getAttribute("title"));
  await click('[data-slot="sidebar-trigger"]');
  assert.equal(trigger.getAttribute("aria-expanded"), "true");
  assert.equal(element("#conteudo"), content);
  assert.equal(element('input[name="draft"]'), field);
  assert.equal(mounts, 1); assert.equal(unmounts, 0);
});

test("DOM simulado: formulários, filtros, respostas e relógio permanecem ao mudar sidebar e viewport", async () => {
  await mount();
  const field = element<HTMLInputElement>('input[name="draft"]');
  await act(async () => {
    Object.getOwnPropertyDescriptor(env.window.HTMLInputElement.prototype, "value")!.set!.call(field, "Rascunho — ação 中文");
    field.dispatchEvent(new env.window.Event("input", { bubbles: true }));
    const select = element<ValueControl>('select[name="discipline"]');
    select.value = "matematica"; select.dispatchEvent(new env.window.Event("change", { bubbles: true }));
  });
  await click('[data-testid="answer"]');
  await act(async () => { await pause(1020); });
  const before = Number(element('[data-testid="clock"]').textContent);
  assert.ok(before >= 1, "O relógio da sentinela deve estar em execução");
  await click('[data-slot="sidebar-trigger"]');
  for (const width of [1024, 768, 390, 320, 1440]) await resize(width);
  await act(async () => { await pause(25); });
  assert.equal(field.value, "Rascunho — ação 中文");
  assert.equal(element<ValueControl>('select[name="discipline"]').value, "matematica");
  assert.equal(element('[data-testid="answers"]').textContent, "1");
  assert.ok(Number(element('[data-testid="clock"]').textContent) >= before);
  assert.equal(element('input[name="draft"]'), field);
  assert.equal(mounts, 1); assert.equal(unmounts, 0);
});

test("DOM simulado: Tab/Enter e Ctrl/Cmd+B não são interceptados pelo AppShell", async () => {
  await mount();
  await click('[data-slot="sidebar-trigger"]');
  const link = element<HTMLAnchorElement>('nav a[href="/practice"]');
  await act(async () => { link.focus(); await pause(); });
  assert.equal(document.activeElement, link);
  assert.match(element('[role="tooltip"]').textContent ?? "", /Resolver questões/);
  for (const value of ["Tab", "Enter", "ArrowDown"]) assert.equal((await key(link, value)).defaultPrevented, false);
  const field = element<HTMLInputElement>('input[name="draft"]');
  await act(async () => { field.focus(); await pause(); });
  for (const modifier of [{ ctrlKey: true }, { metaKey: true }]) assert.equal((await key(field, "b", modifier)).defaultPrevented, false);
  assert.equal(element('[data-slot="sidebar"]').getAttribute("data-state"), "collapsed");
});

test("DOM simulado: mobile abre com 12 destinos, foco ativo e Escape devolve foco ao trigger", async () => {
  await mount(390);
  const trigger = element<HTMLButtonElement>('[data-slot="sidebar-trigger"]');
  await act(async () => { trigger.focus(); await pause(); });
  assert.equal(trigger.getAttribute("aria-label"), "Abrir navegação");
  assert.equal(document.querySelector('[role="dialog"]'), null);
  await click('[data-slot="sidebar-trigger"]');
  assert.equal(trigger.getAttribute("aria-expanded"), "true");
  assert.equal(element('[role="dialog"]').id, trigger.getAttribute("aria-controls"));
  assert.equal(document.querySelectorAll("nav a").length, 12);
  assert.equal(document.querySelector('[role="tooltip"]'), null);
  assert.equal(document.activeElement, element('nav a[aria-current="page"]'));
  assert.equal(document.querySelectorAll('[data-slot="sheet-overlay"]').length, 1);
  await key(document.activeElement!, "Escape");
  assert.equal(document.querySelector('[role="dialog"]'), null);
  assert.equal(document.querySelector('[data-slot="sheet-overlay"]'), null);
  assert.equal(document.activeElement, trigger);
  assert.equal(trigger.getAttribute("aria-expanded"), "false");
});

test("DOM simulado: botão Fechar remove o portal, restaura scroll/pointer events e permite reabrir", async () => {
  await mount(320);
  await click('[data-slot="sidebar-trigger"]');
  assert.equal(document.body.style.pointerEvents, "none");
  assert.equal(document.body.hasAttribute("data-scroll-locked"), true);
  await click('[data-slot="sheet-close"]');
  assert.equal(document.querySelector('[data-mobile="true"]'), null);
  assert.equal(document.body.style.pointerEvents, "");
  assert.equal(document.body.hasAttribute("data-scroll-locked"), false);
  await click('[data-slot="sidebar-trigger"]');
  assert.ok(document.querySelector('[role="dialog"]'));
  await click('[data-slot="sheet-close"]');
});

test("DOM simulado: clique externo fecha o drawer e restaura foco/scroll sem handler global próprio", async () => {
  await mount(390);
  const trigger = element<HTMLButtonElement>('[data-slot="sidebar-trigger"]');
  await click('[data-slot="sidebar-trigger"]');
  // DismissableLayer deliberately registers outside pointerdown on the next task
  // so the opening gesture cannot immediately dismiss the new dialog.
  await act(async () => { await pause(); });
  act(() => {
    const event = new env.window.MouseEvent("pointerdown", { bubbles: true, cancelable: true, button: 0 });
    Object.defineProperty(event, "pointerType", { value: "mouse" });
    const overlay = element<HTMLElement>('[data-slot="sheet-overlay"]');
    overlay.dispatchEvent(event);
    // This Radix version defers a left-button outside interaction until click.
    overlay.click();
  });
  await act(async () => { await pause(); });
  assert.equal(document.querySelectorAll('[role="dialog"]').length, 0);
  assert.equal(document.querySelectorAll('[data-slot="sheet-overlay"]').length, 0);
  assert.equal(document.activeElement, trigger);
  assert.equal(document.body.style.pointerEvents, "");
  assert.equal(document.body.hasAttribute("data-scroll-locked"), false);
});

test("DOM simulado: bloqueio de cookie não impede recolher e expandir", async () => {
  await mount();
  const original = Object.getOwnPropertyDescriptor(document, "cookie");
  Object.defineProperty(document, "cookie", { configurable: true, get() { throw new Error("Cookies bloqueados"); }, set() { throw new Error("Cookies bloqueados"); } });
  try {
    await click('[data-slot="sidebar-trigger"]');
    assert.equal(element('[data-slot="sidebar"]').getAttribute("data-state"), "collapsed");
    await click('[data-slot="sidebar-trigger"]');
    assert.equal(element('[data-slot="sidebar"]').getAttribute("data-state"), "expanded");
  } finally {
    if (original) Object.defineProperty(document, "cookie", original);
    else Reflect.deleteProperty(document, "cookie");
  }
});

test("DOM simulado: foco fica no drawer nas bordas Tab/Shift+Tab pelo FocusScope Radix", async () => {
  await mount(390);
  await click('[data-slot="sidebar-trigger"]');
  const first = element<HTMLAnchorElement>('.shell-mobile-panel .shell-brand');
  const last = element<HTMLButtonElement>('[data-slot="sheet-close"]');
  await act(async () => { last.focus(); await pause(); });
  assert.equal((await key(last, "Tab")).defaultPrevented, true);
  assert.equal(document.activeElement, first);
  assert.equal((await key(first, "Tab", { shiftKey: true })).defaultPrevented, true);
  assert.equal(document.activeElement, last);
});

test("DOM simulado: redimensionar fecha drawer e não deixa overlay ao voltar para mobile", async () => {
  await mount(390);
  const field = element('input[name="draft"]');
  await click('[data-slot="sidebar-trigger"]');
  await resize(768);
  assert.equal(document.querySelector('[role="dialog"]'), null);
  assert.equal(document.querySelector('[data-slot="sheet-overlay"]'), null);
  assert.equal(document.body.style.pointerEvents, "");
  await resize(390);
  assert.equal(document.querySelector('[role="dialog"]'), null);
  assert.equal(element('[data-slot="sidebar-trigger"]').getAttribute("aria-expanded"), "false");
  assert.equal(element('input[name="draft"]'), field);
  assert.equal(mounts, 1); assert.equal(unmounts, 0);
});

test("DOM simulado: tema e Ajustes de leitura preservam preferências sem remontar estudo", async () => {
  await mount();
  await click('[aria-label="Ajustes de leitura"]');
  await click('[aria-label="Aumentar tamanho do texto"]');
  await click('[aria-label="Aumentar tamanho do texto"]');
  const serif = [...document.querySelectorAll<HTMLButtonElement>("button")].find((button) => button.textContent === "Serifada")!;
  await act(async () => { serif.click(); await pause(); });
  const wide = [...document.querySelectorAll<HTMLButtonElement>("button")].find((button) => button.textContent === "Amplo")!;
  await act(async () => { wide.click(); await pause(); });
  await key(wide, "Escape");
  const stored = env.window.localStorage.getItem(readingStorageKey);
  assert.deepEqual(JSON.parse(stored!), { size: 3, font: "serif", spacing: "wide" });
  await click('[data-slot="sidebar-trigger"]');
  await click('.shell-theme-toggle');
  assert.equal(document.documentElement.className, "dark");
  assert.equal(element('.shell-theme-toggle').getAttribute("aria-label"), "Usar tema claro");
  await click('.shell-theme-toggle');
  assert.equal(document.documentElement.className, "light");
  assert.equal(env.window.localStorage.getItem(readingStorageKey), stored);
  assert.equal(element('[data-testid="reading"]').textContent, stored);
  assert.equal(mounts, 1); assert.equal(unmounts, 0);
});
