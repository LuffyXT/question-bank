import {
  BarChart3, BrainCircuit, BookCheck, ClipboardList, FileUp, Gauge,
  History, LibraryBig, ListChecks, Tags, PlusCircle, Settings,
} from "lucide-react";
import { DEFAULT_LOCALE } from "@/lib/i18n/default-locale";
import { messagesFor, type Messages } from "@/lib/i18n/messages";

type NavKey = keyof Messages["nav"];

// Presentation-only inventory. Keep native destinations stable.
const inventory = [
  { key: "study", items: [
    { href: "/", key: "dashboard", icon: Gauge },
    { href: "/resolver", key: "practice", icon: BookCheck },
    { href: "/simulados", key: "mockExams", icon: ClipboardList },
    { href: "/caderno", key: "notebook", icon: ListChecks },
    { href: "/revisao", key: "review", icon: BrainCircuit },
  ]},
  { key: "library", items: [
    { href: "/banco", key: "bank", icon: LibraryBig },
    { href: "/importar", key: "import", icon: FileUp },
    { href: "/nova", key: "newQuestion", icon: PlusCircle },
    { href: "/classificar", key: "classify", icon: Tags },
  ]},
  { key: "track", items: [
    { href: "/historico", key: "history", icon: History },
    { href: "/estatisticas", key: "analytics", icon: BarChart3 },
    { href: "/configuracoes", key: "settings", icon: Settings },
  ]},
] as const satisfies ReadonlyArray<{ key: NavKey; items: ReadonlyArray<{ href: string; key: NavKey; icon: unknown }> }>;

/** Grupos e itens com os rótulos do idioma informado. */
export function navigationFor(t: Messages) {
  return inventory.map((group) => ({
    key: group.key,
    label: t.nav[group.key],
    items: group.items.map((item) => ({ href: item.href, key: item.key, label: t.nav[item.key], icon: item.icon })),
  }));
}

/** Rótulos no idioma padrão (sem provider). A interface usa navigationFor(t) com o idioma ativo. */
export const navigationGroups = navigationFor(messagesFor(DEFAULT_LOCALE));

export function isNavigationActive(href: string, pathname: string) {
  if (href === "/") return pathname === "/";
  if (href === "/banco" && /^\/questoes\/[^/]+\/editar\/?$/.test(pathname)) return true;
  return pathname === href || pathname.startsWith(`${href}/`);
}

export function navigationContext(pathname: string, t: Messages = messagesFor(DEFAULT_LOCALE)) {
  const group = inventory.find((group) => group.items.some((item) => isNavigationActive(item.href, pathname)));
  let detail: string | undefined;
  if (/^\/questoes\/[^/]+\/editar\/?$/.test(pathname)) detail = t.nav.editQuestion;
  else if (pathname === "/simulados/historico") detail = t.nav.mockExamHistory;
  else if (/^\/simulados\/[^/]+\/?$/.test(pathname)) detail = t.nav.mockExams;
  return { section: group ? t.nav[group.key] : t.app.name, detail };
}

/** Título da página (aba do navegador) para a rota, no idioma informado. */
export function pageTitleFor(pathname: string, t: Messages) {
  const titles = t.titles;
  if (/^\/questoes\/[^/]+\/editar\/?$/.test(pathname)) return titles.editQuestion;
  if (pathname === "/simulados/historico") return titles.mockExamHistory;
  if (/^\/simulados\/[^/]+\/?$/.test(pathname)) return titles.mockExam;
  const map: Record<string, string> = {
    "/": titles.dashboard, "/resolver": titles.practice, "/simulados": titles.mockExams, "/caderno": titles.notebook,
    "/revisao": titles.review, "/banco": titles.bank, "/importar": titles.import, "/nova": titles.newQuestion,
    "/classificar": titles.classify, "/historico": titles.history, "/estatisticas": titles.analytics, "/configuracoes": titles.settings,
  };
  return map[pathname.replace(/\/$/, "") || "/"] ?? null;
}
