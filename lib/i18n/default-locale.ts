import type { Locale } from "@/lib/i18n/config";

/**
 * Idioma usado quando não há preferência salva (cookie ou localStorage).
 * Os testes de regressão anteriores ao i18n fixam "pt-BR" pelo carregador de UI
 * (tests/helpers/ui-module.ts); a aplicação real usa sempre inglês.
 */
export const DEFAULT_LOCALE: Locale = "en";
