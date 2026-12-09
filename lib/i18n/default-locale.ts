import type { Locale } from "@/lib/i18n/config";

/**
 * Locale used when no preference is saved (cookie or localStorage).
 * Regression tests older than i18n pin "pt-BR" through the UI loader
 * (tests/helpers/ui-module.ts); the real application always uses English.
 */
export const DEFAULT_LOCALE: Locale = "en";
