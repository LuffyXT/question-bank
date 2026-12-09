/**
 * Interface locales. English is the native language; Portuguese (pt-BR) is the second one.
 * Values stored in D1 and exchanged with the API (statuses, confidence, results, internal
 * messages) stay canonical: only the displayed label changes (lib/i18n/labels.ts and
 * lib/i18n/server-messages.ts).
 */
export const LOCALES = ["en", "pt-BR"] as const;
export type Locale = (typeof LOCALES)[number];

/** Cookie read on the server (SSR, <html lang>, metadata, login and the API proxy). */
export const LOCALE_COOKIE = "locale";
/** localStorage key, used to keep tabs in sync through StorageEvent. */
export const LOCALE_STORAGE_KEY = "banco-locale";
/** Header the proxy sends to the API Worker with the active locale. */
export const LOCALE_HEADER = "x-locale";
export const LOCALE_COOKIE_MAX_AGE = 60 * 60 * 24 * 365;

export function resolveLocale(value: unknown): Locale | null {
  if (typeof value !== "string") return null;
  const normalized = value.trim().toLowerCase();
  if (normalized === "en" || normalized.startsWith("en-")) return "en";
  if (normalized === "pt-br" || normalized === "pt") return "pt-BR";
  return null;
}

/** Reads the saved locale from a Cookie header (server). */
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

/** Intl locale for dates, numbers and percentages. */
export function intlLocale(locale: Locale) {
  return locale === "en" ? "en-US" : "pt-BR";
}
