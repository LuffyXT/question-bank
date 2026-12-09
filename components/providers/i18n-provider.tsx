"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { LOCALE_STORAGE_KEY, localeCookie, resolveLocale, type Locale } from "@/lib/i18n/config";
import { DEFAULT_LOCALE } from "@/lib/i18n/default-locale";
import { formatDate, formatDateTime, formatNumber, formatPercent } from "@/lib/i18n/format";
import { messagesFor, type Messages } from "@/lib/i18n/messages";

export type I18nValue = {
  locale: Locale;
  t: Messages;
  /** Troca o idioma na hora; devolve false se o navegador recusou gravar a preferência. */
  setLocale: (locale: Locale) => boolean;
  formatDate: (value: string | number | Date | null | undefined, options?: Intl.DateTimeFormatOptions) => string;
  formatDateTime: (value: string | number | Date | null | undefined) => string;
  formatNumber: (value: number, options?: Intl.NumberFormatOptions) => string;
  formatPercent: (value: number | null | undefined, digits?: number) => string;
};

function valueFor(locale: Locale, setLocale: (locale: Locale) => boolean): I18nValue {
  return {
    locale,
    t: messagesFor(locale),
    setLocale,
    formatDate: (value, options) => formatDate(locale, value, options),
    formatDateTime: (value) => formatDateTime(locale, value),
    formatNumber: (value, options) => formatNumber(locale, value, options),
    formatPercent: (value, digits) => formatPercent(locale, value, digits),
  };
}

// Fora do provider (ex.: testes que montam um componente isolado) vale o idioma padrão, sem troca.
const I18nContext = createContext<I18nValue>(valueFor(DEFAULT_LOCALE, () => false));

function readStoredLocale(): Locale | null {
  try { return resolveLocale(window.localStorage.getItem(LOCALE_STORAGE_KEY)); } catch { return null; }
}

function writeLocaleCookie(locale: Locale) {
  try { document.cookie = localeCookie(locale, window.location.protocol === "https:"); } catch { /* cookie bloqueado: vale a sessão */ }
}

/**
 * Idioma da interface. O servidor já renderiza no idioma do cookie (sem "flash" de outro
 * idioma); o localStorage sincroniza abas via StorageEvent. Montar não grava preferência.
 */
export function I18nProvider({ initialLocale, children }: { initialLocale?: Locale; children: React.ReactNode }) {
  const [locale, setLocaleState] = useState<Locale>(initialLocale ?? DEFAULT_LOCALE);

  useEffect(() => {
    // Preferência salva só no localStorage (cookie apagado): adota e regrava o cookie.
    // Lido depois da hidratação (o servidor não vê o localStorage), por isso o setState aqui.
    const stored = readStoredLocale();
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (stored && stored !== locale) { setLocaleState(stored); writeLocaleCookie(stored); }
    // Só na montagem: depois, a fonte é a escolha do usuário e o StorageEvent.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      if (event.key !== LOCALE_STORAGE_KEY) return;
      const next = resolveLocale(event.newValue);
      if (next) setLocaleState(next);
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  useEffect(() => { document.documentElement.lang = locale; }, [locale]);

  const setLocale = useCallback((next: Locale) => {
    setLocaleState(next);
    writeLocaleCookie(next);
    try { window.localStorage.setItem(LOCALE_STORAGE_KEY, next); return true; } catch { return false; }
  }, []);

  const value = useMemo(() => valueFor(locale, setLocale), [locale, setLocale]);
  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n() {
  return useContext(I18nContext);
}
