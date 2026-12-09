"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { LOCALE_STORAGE_KEY, localeCookie, resolveLocale, type Locale } from "@/lib/i18n/config";
import { DEFAULT_LOCALE } from "@/lib/i18n/default-locale";
import { formatDate, formatDateTime, formatNumber, formatPercent } from "@/lib/i18n/format";
import { messagesFor, type Messages } from "@/lib/i18n/messages";

export type I18nValue = {
  locale: Locale;
  t: Messages;
  /** Switches the locale immediately; returns false if the browser refused to store the preference. */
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

// Outside the provider (e.g. tests that mount a single component) the default locale applies, with no switching.
const I18nContext = createContext<I18nValue>(valueFor(DEFAULT_LOCALE, () => false));

function readStoredLocale(): Locale | null {
  try { return resolveLocale(window.localStorage.getItem(LOCALE_STORAGE_KEY)); } catch { return null; }
}

function writeLocaleCookie(locale: Locale) {
  try { document.cookie = localeCookie(locale, window.location.protocol === "https:"); } catch { /* cookie blocked: the in-memory choice still applies */ }
}

/**
 * Interface locale. The server already renders in the cookie's locale (no flash of another
 * language); localStorage keeps tabs in sync through StorageEvent. Mounting stores nothing.
 */
export function I18nProvider({ initialLocale, children }: { initialLocale?: Locale; children: React.ReactNode }) {
  const [locale, setLocaleState] = useState<Locale>(initialLocale ?? DEFAULT_LOCALE);

  useEffect(() => {
    // Preference saved only in localStorage (cookie cleared): adopt it and write the cookie again.
    // Read after hydration (the server cannot see localStorage), hence the setState here.
    const stored = readStoredLocale();
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (stored && stored !== locale) { setLocaleState(stored); writeLocaleCookie(stored); }
    // On mount only: afterwards the source is the user's choice and the StorageEvent.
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
