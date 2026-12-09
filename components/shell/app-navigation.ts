import {
  BarChart3, BrainCircuit, BookCheck, ClipboardList, FileUp, Gauge,
  History, LibraryBig, ListChecks, Tags, PlusCircle, Settings,
} from "lucide-react";
import { DEFAULT_LOCALE } from "@/lib/i18n/default-locale";
import { messagesFor, type Messages } from "@/lib/i18n/messages";
import { EDIT_QUESTION_PATTERN, MOCK_EXAM_PATTERN, routes } from "@/lib/routes";

type NavKey = keyof Messages["nav"];

// Presentation-only inventory. Canonical (English) destinations live in lib/routes.ts;
// the legacy Portuguese paths are redirected by the Site gate.
const inventory = [
  { key: "study", items: [
    { href: routes.dashboard, key: "dashboard", icon: Gauge },
    { href: routes.practice, key: "practice", icon: BookCheck },
    { href: routes.mockExams, key: "mockExams", icon: ClipboardList },
    { href: routes.notebook, key: "notebook", icon: ListChecks },
    { href: routes.review, key: "review", icon: BrainCircuit },
  ]},
  { key: "library", items: [
    { href: routes.bank, key: "bank", icon: LibraryBig },
    { href: routes.import, key: "import", icon: FileUp },
    { href: routes.newQuestion, key: "newQuestion", icon: PlusCircle },
    { href: routes.classify, key: "classify", icon: Tags },
  ]},
  { key: "track", items: [
    { href: routes.history, key: "history", icon: History },
    { href: routes.analytics, key: "analytics", icon: BarChart3 },
    { href: routes.settings, key: "settings", icon: Settings },
  ]},
] as const satisfies ReadonlyArray<{ key: NavKey; items: ReadonlyArray<{ href: string; key: NavKey; icon: unknown }> }>;

/** Groups and items with labels in the given locale. */
export function navigationFor(t: Messages) {
  return inventory.map((group) => ({
    key: group.key,
    label: t.nav[group.key],
    items: group.items.map((item) => ({ href: item.href, key: item.key, label: t.nav[item.key], icon: item.icon })),
  }));
}

/** Labels in the default locale (no provider). The interface uses navigationFor(t) with the active locale. */
export const navigationGroups = navigationFor(messagesFor(DEFAULT_LOCALE));

export function isNavigationActive(href: string, pathname: string) {
  if (href === routes.dashboard) return pathname === "/";
  // /questions/new has its own item; editing a question belongs to the Bank.
  if (href === routes.bank && EDIT_QUESTION_PATTERN.test(pathname)) return true;
  return pathname === href || pathname.startsWith(`${href}/`);
}

export function navigationContext(pathname: string, t: Messages = messagesFor(DEFAULT_LOCALE)) {
  const group = inventory.find((group) => group.items.some((item) => isNavigationActive(item.href, pathname)));
  let detail: string | undefined;
  if (EDIT_QUESTION_PATTERN.test(pathname)) detail = t.nav.editQuestion;
  else if (pathname.replace(/\/$/, "") === routes.mockExamHistory) detail = t.nav.mockExamHistory;
  else if (MOCK_EXAM_PATTERN.test(pathname)) detail = t.nav.mockExams;
  return { section: group ? t.nav[group.key] : t.app.name, detail };
}

/** Page title (browser tab) for the route, in the given locale. */
export function pageTitleFor(pathname: string, t: Messages) {
  const titles = t.titles;
  if (EDIT_QUESTION_PATTERN.test(pathname)) return titles.editQuestion;
  if (pathname.replace(/\/$/, "") === routes.mockExamHistory) return titles.mockExamHistory;
  if (MOCK_EXAM_PATTERN.test(pathname)) return titles.mockExam;
  const map: Record<string, string> = {
    [routes.dashboard]: titles.dashboard, [routes.practice]: titles.practice, [routes.mockExams]: titles.mockExams,
    [routes.notebook]: titles.notebook, [routes.review]: titles.review, [routes.bank]: titles.bank,
    [routes.import]: titles.import, [routes.newQuestion]: titles.newQuestion, [routes.classify]: titles.classify,
    [routes.history]: titles.history, [routes.analytics]: titles.analytics, [routes.settings]: titles.settings,
  };
  return map[pathname.replace(/\/$/, "") || "/"] ?? null;
}
