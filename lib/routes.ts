// Rotas canônicas da interface (em inglês) e redirecionamento das rotas
// legadas em português. Módulo puro: usado pelo gate do Site (site/auth.ts),
// pela navegação e pelos componentes. Não altera /api/* nem /auth/*.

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

/** Rota de edição de questão (`/questions/<id>/edit`). */
export const EDIT_QUESTION_PATTERN = /^\/questions\/[^/]+\/edit\/?$/;
/** Execução/revisão de um simulado (`/mock-exams/<id>`), exceto o histórico. */
export const MOCK_EXAM_PATTERN = /^\/mock-exams\/(?!history\/?$)[^/]+\/?$/;

type LegacyRule = { pattern: RegExp; target: (match: RegExpMatchArray) => string };

// A ordem importa: /simulados/historico vem antes de /simulados/[id].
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

/** Caminho canônico para uma rota legada em português, ou null se não for legada. */
export function canonicalPathFor(pathname: string): string | null {
  for (const rule of LEGACY_RULES) {
    const match = pathname.match(rule.pattern);
    if (match) return rule.target(match);
  }
  return null;
}

/**
 * Destino do redirecionamento de uma URL legada (caminho canônico + querystring
 * + hash originais), ou null quando a URL já é canônica.
 */
export function legacyRedirectTarget(url: URL): string | null {
  const canonical = canonicalPathFor(url.pathname);
  return canonical === null ? null : `${canonical}${url.search}${url.hash}`;
}
