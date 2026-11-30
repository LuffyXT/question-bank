import type { DashboardData, TopicPerformance } from "../../lib/types";

// Deterministic review data only. Never imported by the live page or API.
const today = { considered: 12, correct: 9, errors: 2, blanks: 1, safeCorrect: 7, doubtCorrect: 2, guessCorrect: 0, doubts: 3, guesses: 1, grossPercent: 75, masteryPercent: 68 };
const strong: TopicPerformance = { ...today, disciplineId: 1, disciplineName: "Língua Portuguesa", topicId: 4, topicName: "Concordância verbal", considered: 20, correct: 18, errors: 2, blanks: 0, safeCorrect: 16, doubtCorrect: 2, doubts: 4, guesses: 0, grossPercent: 90, masteryPercent: 86 };
const review: TopicPerformance = { ...strong, topicId: 5, topicName: "Regência verbal", considered: 10, correct: 4, errors: 5, blanks: 1, safeCorrect: 3, doubtCorrect: 1, doubts: 3, guesses: 1, grossPercent: 40, masteryPercent: 36 };
export const dashboardFixture: DashboardData = {
  questionCount: 261, answeredToday: 12, correctToday: 9, wrongToday: 2,
  overallAttempts: 240, grossAccuracy: 79, masteryRate: 64, needsReview: 18,
  today, strongestTopic: strong, reviewTopic: review,
  recentAttempts: [
    { id: 57, questionId: 10, statement: "Assinale a alternativa em que a concordância verbal está de acordo com a norma-padrão.", disciplineName: "Língua Portuguesa", topicName: "Concordância verbal", selectedOption: "B", confidence: "Seguro", result: "ACERTO SEGURO", isCorrect: true, answeredAt: "2026-10-16T10:03:00Z" },
    { id: 56, questionId: 12, statement: "Considere as regras de regência e identifique a construção correta.", disciplineName: "Língua Portuguesa", topicName: "Regência verbal", selectedOption: "D", confidence: "Dúvida", result: "ACERTO COM DÚVIDA", isCorrect: true, answeredAt: "2026-10-16T10:02:00Z" },
    { id: 55, questionId: 15, statement: "Em relação às garantias fundamentais, assinale a alternativa correta.", disciplineName: "Direito Constitucional", topicName: "Direitos e garantias fundamentais", selectedOption: "A", confidence: "Chute", result: "ACERTO POR CHUTE", isCorrect: true, answeredAt: "2026-10-16T10:01:00Z" },
    { id: 54, questionId: 19, statement: "Identifique a propriedade lógica equivalente à proposição apresentada.", disciplineName: "Raciocínio Lógico", topicName: null, selectedOption: "C", confidence: "Seguro", result: "ERRO", isCorrect: false, answeredAt: "2026-10-16T10:00:00Z" },
    { id: 53, questionId: 21, statement: "Leia o enunciado e analise as condições do problema.", disciplineName: "Matemática", topicName: "Probabilidade", selectedOption: null, confidence: "Branco", result: "BRANCO", isCorrect: false, answeredAt: "2026-10-16T09:59:00Z" },
  ],
};
const zero = { considered: 0, correct: 0, errors: 0, blanks: 0, safeCorrect: 0, doubtCorrect: 0, guessCorrect: 0, doubts: 0, guesses: 0, grossPercent: 0, masteryPercent: 0 };
export const emptyDashboard: DashboardData = { questionCount: 0, answeredToday: 0, correctToday: 0, wrongToday: 0, overallAttempts: 0, grossAccuracy: 0, masteryRate: 0, needsReview: 0, today: zero, recentAttempts: [], strongestTopic: null, reviewTopic: null };
export const longStatement = "Considere a atuação da Administração Pública na prestação de serviços essenciais, à luz dos princípios constitucionais e das disposições legais aplicáveis. ".repeat(7) + "Indique a alternativa que respeita a exigência de fundamentação e a proteção dos direitos dos administrados. FINAL DO ENUNCIADO.";
const longDiscipline = "Direito Administrativo e Constitucional aplicado à Administração Pública Municipal";
const longTopic = "Responsabilidade civil do Estado, controle dos atos administrativos e garantias dos administrados";
export const worstDashboard: DashboardData = {
  ...dashboardFixture, questionCount: 1234567, overallAttempts: 9876543, needsReview: 1048576,
  answeredToday: 1234567, correctToday: 1000000, wrongToday: 200000,
  today: { ...today, considered: 1234567, correct: 1000000, errors: 200000, blanks: 34567, safeCorrect: 700000, doubtCorrect: 250000, guessCorrect: 50000, doubts: 300000, guesses: 100000, grossPercent: 81, masteryPercent: 70 },
  strongestTopic: { ...strong, topicName: longTopic, disciplineName: longDiscipline, considered: 1234567 },
  reviewTopic: { ...review, topicName: longTopic, disciplineName: longDiscipline },
  recentAttempts: dashboardFixture.recentAttempts.map((attempt, i) => ({ ...attempt,
    statement: i === 0 ? longStatement : i === 1 ? "LeiComplementarMunicipalDeOrganizaçãoAdministrativaConsolidada2026" : attempt.statement,
    disciplineName: longDiscipline, topicName: longTopic,
  })),
};
export const dashboardScenarios: Record<string, { label: string; data: DashboardData | null; error?: string }> = {
  normal: { label: "Contrato representativo", data: dashboardFixture },
  worst: { label: "Valores e textos longos", data: worstDashboard },
  empty: { label: "Dados vazios", data: emptyDashboard },
  noToday: { label: "Sem tentativas hoje", data: { ...dashboardFixture, answeredToday: 0, correctToday: 0, wrongToday: 0, today: zero } },
  noActivity: { label: "Sem atividade recente", data: { ...dashboardFixture, recentAttempts: [] } },
  noTopics: { label: "Sem assuntos", data: { ...dashboardFixture, strongestTopic: null, reviewTopic: null } },
  noReview: { label: "Sem questões na revisão", data: { ...dashboardFixture, needsReview: 0 } },
  optional: { label: "Sem detalhamento opcional de hoje", data: { ...dashboardFixture, today: undefined } },
  loading: { label: "Carregamento", data: null },
  error: { label: "Erro da API", data: null, error: "Não foi possível carregar seu resumo de estudo." },
};
