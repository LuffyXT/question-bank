/**
 * Idiomas da interface. Inglês é o idioma nativo; português (pt-BR) é o segundo idioma.
 * Os valores gravados no D1 e trocados com a API (status, certeza, resultados, mensagens
 * internas) continuam canônicos: só o rótulo exibido muda (lib/i18n/labels.ts e
 * lib/i18n/server-messages.ts).
 */
export const LOCALES = ["en", "pt-BR"] as const;
export type Locale = (typeof LOCALES)[number];

/** Cookie lido no servidor (SSR, <html lang>, metadados, login e proxy da API). */
export const LOCALE_COOKIE = "locale";
/** Chave no localStorage, para sincronizar abas via StorageEvent. */
export const LOCALE_STORAGE_KEY = "banco-locale";
/** Cabeçalho que o proxy envia ao Worker da API com o idioma ativo. */
export const LOCALE_HEADER = "x-locale";
export const LOCALE_COOKIE_MAX_AGE = 60 * 60 * 24 * 365;

export function resolveLocale(value: unknown): Locale | null {
  if (typeof value !== "string") return null;
  const normalized = value.trim().toLowerCase();
  if (normalized === "en" || normalized.startsWith("en-")) return "en";
  if (normalized === "pt-br" || normalized === "pt") return "pt-BR";
  return null;
}

/** Lê o idioma salvo num cabeçalho Cookie (servidor). */
export function localeFromCookieHeader(header: string | null | undefined): Locale | null {
  if (!header) return null;
  for (const part of header.split(";")) {
    const [name, ...rest] = part.trim().split("=");
    if (name === LOCALE_COOKIE) {
      try { return resolveLocale(decodeURIComponent(rest.join("="))); } catch { return null; }
    }
  }
  return null;
}

export function localeCookie(locale: Locale, secure: boolean) {
  return `${LOCALE_COOKIE}=${locale}; Path=/; Max-Age=${LOCALE_COOKIE_MAX_AGE}; SameSite=Lax${secure ? "; Secure" : ""}`;
}

/** Locale do Intl para datas, números e percentuais. */
export function intlLocale(locale: Locale) {
  return locale === "en" ? "en-US" : "pt-BR";
}
