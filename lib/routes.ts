// Canonical interface routes (in English) and redirects from the legacy
// Portuguese routes. Pure module: used by the Site gate (site/auth.ts), the
// navigation and the components. It does not touch /api/* or /auth/*.

export const routes = {
  dashboard: "/",
  practice: "/practice",
  mockExams: "/mock-exams",
  mockExamHistory: "/mock-exams/history",
  mockExam: (id: number | string) => `/mock-exams/${id}`,
  notebook: "/notebook",
  review: "/review",
  bank: "/bank",
  import: "/import",
  newQuestion: "/questions/new",
  editQuestion: (id: number | string) => `/questions/${id}/edit`,
  classify: "/classify",
  history: "/history",
  analytics: "/analytics",
  settings: "/settings",
} as const;

/** Question edit route (`/questions/<id>/edit`). */
export const EDIT_QUESTION_PATTERN = /^\/questions\/[^/]+\/edit\/?$/;
/** Taking or reviewing a mock exam (`/mock-exams/<id>`), except the history page. */
export const MOCK_EXAM_PATTERN = /^\/mock-exams\/(?!history\/?$)[^/]+\/?$/;

type LegacyRule = { pattern: RegExp; target: (match: RegExpMatchArray) => string };

// Order matters: /simulados/historico comes before /simulados/[id].
const LEGACY_RULES: readonly LegacyRule[] = [
  { pattern: /^\/resolver\/?$/, target: () => routes.practice },
  { pattern: /^\/simulados\/?$/, target: () => routes.mockExams },
  { pattern: /^\/simulados\/historico\/?$/, target: () => routes.mockExamHistory },
  { pattern: /^\/simulados\/([^/]+)\/?$/, target: (m) => `/mock-exams/${m[1]}` },
  { pattern: /^\/caderno\/?$/, target: () => routes.notebook },
  { pattern: /^\/revisao\/?$/, target: () => routes.review },
  { pattern: /^\/banco\/?$/, target: () => routes.bank },
  { pattern: /^\/importar\/?$/, target: () => routes.import },
  { pattern: /^\/nova\/?$/, target: () => routes.newQuestion },
  { pattern: /^\/questoes\/([^/]+)\/editar\/?$/, target: (m) => `/questions/${m[1]}/edit` },
  { pattern: /^\/classificar\/?$/, target: () => routes.classify },
  { pattern: /^\/historico\/?$/, target: () => routes.history },
  { pattern: /^\/estatisticas\/?$/, target: () => routes.analytics },
  { pattern: /^\/configuracoes\/?$/, target: () => routes.settings },
];

/** Canonical path for a legacy Portuguese route, or null if it is not legacy. */
export function canonicalPathFor(pathname: string): string | null {
  for (const rule of LEGACY_RULES) {
    const match = pathname.match(rule.pattern);
    if (match) return rule.target(match);
  }
  return null;
}

/**
 * Redirect target of a legacy URL (canonical path plus the original query string
 * and hash), or null when the URL is already canonical.
 */
export function legacyRedirectTarget(url: URL): string | null {
  const canonical = canonicalPathFor(url.pathname);
  return canonical === null ? null : `${canonical}${url.search}${url.hash}`;
}
