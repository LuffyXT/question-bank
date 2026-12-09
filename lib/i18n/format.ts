import { intlLocale, type Locale } from "@/lib/i18n/config";

/** Regional formatting: en-US in English, pt-BR in Portuguese. Invalid dates become "—". */
export function formatDate(locale: Locale, value: string | number | Date | null | undefined, options: Intl.DateTimeFormatOptions = { dateStyle: "medium" }) {
  if (value === null || value === undefined || value === "") return "—";
  const date = value instanceof Date ? value : new Date(typeof value === "string" && /^\d{4}-\d{2}-\d{2} \d/.test(value) ? `${value.replace(" ", "T")}Z` : value);
  return Number.isNaN(date.getTime()) ? "—" : new Intl.DateTimeFormat(intlLocale(locale), options).format(date);
}

export function formatDateTime(locale: Locale, value: string | number | Date | null | undefined) {
  return formatDate(locale, value, { dateStyle: "short", timeStyle: "short" });
}

export function formatNumber(locale: Locale, value: number, options: Intl.NumberFormatOptions = {}) {
  return new Intl.NumberFormat(intlLocale(locale), options).format(value);
}

/** Takes a percentage already in 0–100 (as the API returns it) and formats it for the locale without rounding the value. */
export function formatPercent(locale: Locale, value: number | null | undefined, digits = 6) {
  if (value === null || value === undefined || Number.isNaN(Number(value))) return "—";
  return new Intl.NumberFormat(intlLocale(locale), { style: "percent", minimumFractionDigits: 0, maximumFractionDigits: digits }).format(Number(value) / 100);
}
