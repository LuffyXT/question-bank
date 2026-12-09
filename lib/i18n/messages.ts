import type { Locale } from "@/lib/i18n/config";
import { en } from "@/lib/i18n/en";
import { ptBR } from "@/lib/i18n/pt-BR";
import type { Widen } from "@/lib/i18n/widen";

/** Shape of the catalog, derived from English (the primary source of the types). */

export type Messages = Widen<typeof en>;

export const catalogs: Record<Locale, Messages> = { en, "pt-BR": ptBR };

export function messagesFor(locale: Locale): Messages {
  return catalogs[locale];
}
