import assert from "node:assert/strict";
import test, { after } from "node:test";
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { act } from "react";
import { createUiLoader } from "./helpers/ui-module.ts";
import { closeSettings, el, mountSettings, settingsDocument as d, settingsEnv } from "./helpers/settings-dom.ts";

after(async () => { await closeSettings(); settingsEnv.cleanup(); });

// Carregador com o padrão real da aplicação (sem o "pt-BR" fixado para os testes legados).
const native = createUiLoader({ "./globals.css": {} }, { locale: "native" });
const { catalogs } = native<typeof import("../lib/i18n/messages.ts")>("lib/i18n/messages.ts");
const { enumLabel, topicLabel, difficultyLabel } = native<typeof import("../lib/i18n/labels.ts")>("lib/i18n/labels.ts");
const { DEFAULT_LOCALE } = native<typeof import("../lib/i18n/default-locale.ts")>("lib/i18n/default-locale.ts");
const config = native<typeof import("../lib/i18n/config.ts")>("lib/i18n/config.ts");
const text = () => d.body.textContent ?? "";

// Argumentos de exemplo para chamar as mensagens com parâmetros.
const SAMPLE_ARGS = [3, 2, 1, true];

function walk(en: unknown, pt: unknown, path: string, problems: string[]) {
  if (typeof en === "string") {
    if (typeof pt !== "string") problems.push(`${path}: pt-BR não é texto`);
    else if (!en.trim() || !pt.trim()) problems.push(`${path}: texto vazio`);
    return;
  }
  if (typeof en === "function") {
    if (typeof pt !== "function") { problems.push(`${path}: pt-BR não é função`); return; }
    const args = SAMPLE_ARGS.slice(0, en.length).map((value, index) => (index === 0 ? value : String(value)));
    for (const [locale, fn] of [["en", en], ["pt-BR", pt]] as const) {
      let out: unknown;
      try { out = (fn as (...values: unknown[]) => unknown)(...args); } catch { out = (fn as (...values: unknown[]) => unknown)(...SAMPLE_ARGS.slice(0, en.length)); }
      if (typeof out !== "string" || !out.trim()) problems.push(`${path} (${locale}): função devolveu texto vazio`);
    }
    return;
  }
  if (en && typeof en === "object") {
    if (!pt || typeof pt !== "object") { problems.push(`${path}: pt-BR ausente`); return; }
    const enKeys = Object.keys(en).sort(), ptKeys = Object.keys(pt).sort();
    for (const key of enKeys) if (!ptKeys.includes(key)) problems.push(`${path}.${key}: falta em pt-BR`);
    for (const key of ptKeys) if (!enKeys.includes(key)) problems.push(`${path}.${key}: sobra em pt-BR (não existe em en)`);
    for (const key of enKeys) if (ptKeys.includes(key)) walk((en as Record<string, unknown>)[key], (pt as Record<string, unknown>)[key], `${path}.${key}`, problems);
  }
}

test("i18n: en e pt-BR têm exatamente as mesmas chaves, sem textos vazios", () => {
  const problems: string[] = [];
  walk(catalogs.en, catalogs["pt-BR"], "messages", problems);
  assert.deepEqual(problems, []);
  // Os catálogos são de fato diferentes (pt-BR não é cópia do inglês).
  assert.equal(catalogs.en.nav.bank, "Question Bank");
  assert.notEqual(catalogs["pt-BR"].nav.bank, catalogs.en.nav.bank);
});

test("i18n: inglês é o idioma nativo quando não há preferência salva", async () => {
  assert.equal(DEFAULT_LOCALE, "en");
  // Fora de um provider (sem preferência), o hook entrega inglês.
  const { useI18n } = native<typeof import("../components/providers/i18n-provider.tsx")>("components/providers/i18n-provider.tsx");
  function Probe() { const { locale, t } = useI18n(); return h("p", { "data-locale": locale }, t.nav.practice); }
  assert.equal(renderToStaticMarkup(h(Probe)), '<p data-locale="en">Practice</p>');

  // SSR: sem cookie, <html lang="en"> e metadados em inglês; com cookie, pt-BR.
  let cookie: string | undefined;
  const layoutLoader = createUiLoader({
    "./globals.css": {},
    "next/headers": { cookies: async () => ({ get: (name: string) => (name === "locale" && cookie ? { value: cookie } : undefined) }) },
    "@/components/shell/app-shell": { AppShell: ({ children }: { children: React.ReactNode }) => h("main", null, children) },
    "@/components/ui/sonner": { Toaster: () => null },
    "@/components/providers/theme-provider": { ThemeProvider: ({ children }: { children: React.ReactNode }) => children },
    "@/lib/server/session-user": { isDemoSession: async () => false },
  }, { locale: "native" });
  const layout = layoutLoader<typeof import("../app/layout.tsx")>("app/layout.tsx");
  const layoutI18n = layoutLoader<typeof import("../components/providers/i18n-provider.tsx")>("components/providers/i18n-provider.tsx");
  function LayoutProbe() { const { locale, t } = layoutI18n.useI18n(); return h("p", { "data-locale": locale }, t.nav.practice); }
  const render = async () => renderToStaticMarkup(await layout.default({ children: h(LayoutProbe) }));
  assert.match(await render(), /^<html lang="en"><head><\/head><body class="antialiased"><main><p data-locale="en">Practice<\/p>/);
  assert.deepEqual((await layout.generateMetadata()).title, { default: "Question Bank", template: "%s · Question Bank" });
  cookie = "pt-BR";
  assert.match(await render(), /^<html lang="pt-BR">.*<p data-locale="pt-BR">Resolver questões<\/p>/);
  assert.deepEqual((await layout.generateMetadata()).title, { default: "Banco de Questões", template: "%s · Banco de Questões" });
  cookie = "fr";
  assert.match(await render(), /^<html lang="en">/);
});

test("i18n: cookie e cabeçalho aceitam só os idiomas suportados", () => {
  assert.equal(config.resolveLocale("en-US"), "en");
  assert.equal(config.resolveLocale("pt-br"), "pt-BR");
  assert.equal(config.resolveLocale("fr"), null);
  assert.equal(config.localeFromCookieHeader("theme=dark; locale=pt-BR"), "pt-BR");
  assert.equal(config.localeFromCookieHeader("locale=%E0%A4%A"), null);
  assert.equal(config.localeCookie("en", true), "locale=en; Path=/; Max-Age=31536000; SameSite=Lax; Secure");
  assert.equal(config.localeCookie("pt-BR", false), "locale=pt-BR; Path=/; Max-Age=31536000; SameSite=Lax");
});

test("i18n: rótulos de valores canônicos traduzem só a exibição", () => {
  const en = catalogs.en, pt = catalogs["pt-BR"];
  const cases: Array<[Parameters<typeof enumLabel>[1], string, string]> = [
    ["questionStatus", "Ativa", "Active"], ["questionStatus", "Anulada", "Annulled"], ["questionStatus", "Em revisão", "Under Review"],
    ["questionStatus", "Desatualizada", "Outdated"], ["questionStatus", "Sem gabarito", "No Answer Key"],
    ["confidence", "Seguro", "Confident"], ["confidence", "Dúvida", "Unsure"], ["confidence", "Chute", "Guess"], ["confidence", "Branco", "Blank"],
    ["result", "ACERTO", "Correct"], ["result", "ERRO", "Incorrect"], ["result", "BRANCO", "Blank"], ["result", "SEM GABARITO", "No Answer Key"],
  ];
  for (const [group, value, label] of cases) {
    assert.equal(enumLabel(en, group, value), label, `${group}:${value}`);
    assert.equal(enumLabel(pt, group, value), value, `pt-BR ${group}:${value}`);
  }
  // Valor desconhecido (ex.: dado antigo) aparece como veio; nomes do usuário não são traduzidos.
  assert.equal(enumLabel(en, "questionStatus", "Valor antigo"), "Valor antigo");
  assert.equal(enumLabel(en, "questionStatus", null), "");
  assert.equal(topicLabel(en, "Assunto não informado"), en.catalog.unknownTopic);
  assert.equal(topicLabel(en, "Crase"), "Crase");
  assert.equal(difficultyLabel(en, "Média"), en.enums.level["Média"]);
  assert.equal(difficultyLabel(en, "Muito difícil"), "Muito difícil");
});

const languageButton = (name: string) => {
  const node = [...el("[data-settings-language]").querySelectorAll<HTMLButtonElement>("button")].find((button) => button.textContent?.trim() === name);
  assert.ok(node, name);
  return node;
};
const sidebarButton = (short: string) => {
  const node = [...el(".shell-language").querySelectorAll<HTMLButtonElement>("button")].find((button) => button.textContent?.trim() === short);
  assert.ok(node, short);
  return node;
};
const press = async (node: HTMLElement) => { await act(async () => { node.click(); await new Promise((resolve) => setTimeout(resolve, 25)); }); };
const clearCookie = () => { d.cookie = "locale=; Path=/; Max-Age=0"; };

test("i18n: Settings → Appearance troca o idioma na hora, grava cookie e localStorage", async () => {
  clearCookie();
  const h = await mountSettings({ locale: "en", shell: true });
  assert.match(text(), /Appearance/);
  assert.match(text(), /Organize your bank|Bank organization/);
  assert.equal(languageButton("English").getAttribute("aria-pressed"), "true");
  await press(languageButton("Português"));
  assert.match(text(), /Aparência/);
  assert.doesNotMatch(text(), /Appearance/);
  assert.equal(d.documentElement.lang, "pt-BR");
  assert.match(d.cookie, /(^|; )locale=pt-BR/);
  assert.deepEqual(h.writes.filter((write) => write.key === "banco-locale"), [{ key: "banco-locale", value: "pt-BR", operation: "set" }]);
  assert.equal(languageButton("Português").getAttribute("aria-pressed"), "true");
  // Nenhuma requisição de dados é feita só por trocar o idioma.
  assert.deepEqual(h.mutations(), []);
  await press(languageButton("English"));
  assert.match(text(), /Appearance/);
  assert.equal(d.documentElement.lang, "en");
});

test("i18n: alternador EN / PT da sidebar troca o idioma de toda a tela", async () => {
  clearCookie();
  await mountSettings({ locale: "en", shell: true });
  assert.equal(sidebarButton("EN").getAttribute("aria-pressed"), "true");
  assert.equal(sidebarButton("PT").getAttribute("aria-label"), "Switch language to Português");
  assert.ok(d.querySelector('a[href="/practice"]')?.textContent?.includes("Practice"));
  await press(sidebarButton("PT"));
  assert.equal(sidebarButton("PT").getAttribute("aria-pressed"), "true");
  assert.ok(d.querySelector('a[href="/practice"]')?.textContent?.includes("Resolver questões"));
  assert.match(text(), /Aparência/);
  assert.equal(languageButton("Português").getAttribute("aria-pressed"), "true");
  assert.match(d.cookie, /(^|; )locale=pt-BR/);
});

test("i18n: localStorage bloqueado troca o idioma só na sessão e avisa", async () => {
  clearCookie();
  const h = await mountSettings({ locale: "en", shell: true, storageWriteError: true });
  await press(languageButton("Português"));
  assert.match(text(), /Aparência/);
  assert.deepEqual(h.notices.filter((notice) => notice.kind === "warning"), [{ kind: "warning", text: catalogs.en.language.notSaved }]);
  // Leitura bloqueada na montagem também não quebra a tela.
  await mountSettings({ locale: "en", shell: true, storageReadError: true });
  assert.match(text(), /Appearance/);
});

test("i18n: preferência de outra aba chega pelo StorageEvent; preferência salva é adotada ao montar", async () => {
  clearCookie();
  await mountSettings({ locale: "en", shell: true });
  await act(async () => {
    settingsEnv.window.dispatchEvent(new settingsEnv.window.StorageEvent("storage", { key: "banco-locale", newValue: "pt-BR" }));
    await new Promise((resolve) => setTimeout(resolve, 25));
  });
  assert.match(text(), /Aparência/);
  // Chave alheia ou valor inválido são ignorados.
  await act(async () => {
    settingsEnv.window.dispatchEvent(new settingsEnv.window.StorageEvent("storage", { key: "theme", newValue: "en" }));
    settingsEnv.window.dispatchEvent(new settingsEnv.window.StorageEvent("storage", { key: "banco-locale", newValue: "fr" }));
    await new Promise((resolve) => setTimeout(resolve, 25));
  });
  assert.match(text(), /Aparência/);

  // Cookie apagado, mas localStorage com pt-BR: a tela adota pt-BR e regrava o cookie.
  clearCookie();
  settingsEnv.window.localStorage.setItem("banco-locale", "pt-BR");
  await mountSettings({ locale: "en", shell: true, keepStorage: true });
  assert.match(text(), /Aparência/);
  assert.match(d.cookie, /(^|; )locale=pt-BR/);
  settingsEnv.window.localStorage.clear();
});
