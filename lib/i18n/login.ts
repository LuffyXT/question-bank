import type { Locale } from "./config.ts";
import type { Widen } from "./widen.ts";

// Textos da tela de login e das respostas de /auth/* (site/auth.ts). Sem alias "@/":
// site/auth.ts é carregado direto pelo Node nos testes.
const en = {
  title: "Sign in",
  appName: "Question Bank",
  intro: "Sign in with your Google account to continue.",
  google: "Sign in with Google",
  demo: "Try Demo",
  demoHint: "Explore sample CS, Math and Physics questions without an account. Your changes stay in this browser.",
  localAccount: "Sign in with a local test account",
  localOnly: "Available on localhost only.",
  switchLanguage: "Português",
  switchLanguageLabel: "Ver esta página em português",
  errors: {
    negado: "This Google account does not have access to this question bank.",
    falhou: "We couldn't complete Google sign-in. Please try again.",
    expirou: "The sign-in request expired or is invalid. Please try again.",
    cancelado: "Google sign-in was canceled.",
    config: "Sign-in is not configured in this environment yet.",
    saiu: "You signed out of your account.",
  },
  sessionExpired: "Your session expired. Please sign in again.",
  methodNotAllowed: "Method not allowed.",
  originNotAllowed: "Origin not allowed.",
  notFound: "Not found.",
  httpsRequired: "HTTPS is required.",
};

const ptBR: Widen<typeof en> = {
  title: "Entrar",
  appName: "Banco de Questões",
  intro: "Entre com a sua conta Google para continuar.",
  google: "Entrar com Google",
  demo: "Explorar modo demo",
  demoHint: "Veja questões de exemplo de Computação, Matemática e Física sem conta. Suas alterações ficam neste navegador.",
  localAccount: "Entrar com conta local de teste",
  localOnly: "Disponível só em localhost.",
  switchLanguage: "English",
  switchLanguageLabel: "View this page in English",
  errors: {
    negado: "Esta conta Google não tem acesso a este banco de questões.",
    falhou: "Não foi possível concluir o login com o Google. Tente novamente.",
    expirou: "O pedido de login expirou ou é inválido. Tente novamente.",
    cancelado: "O login com o Google foi cancelado.",
    config: "O login ainda não está configurado neste ambiente.",
    saiu: "Você saiu da sua conta.",
  },
  sessionExpired: "Sessão expirada. Entre novamente.",
  methodNotAllowed: "Método não permitido.",
  originNotAllowed: "Origem não permitida.",
  notFound: "Não encontrado.",
  httpsRequired: "HTTPS obrigatório.",
};

export type LoginMessages = typeof en;
export const loginMessages: Record<Locale, LoginMessages> = { en, "pt-BR": ptBR };
