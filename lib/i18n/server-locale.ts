import { cookies } from "next/headers";
import { LOCALE_COOKIE, resolveLocale, type Locale } from "@/lib/i18n/config";
import { DEFAULT_LOCALE } from "@/lib/i18n/default-locale";

/** Idioma da requisição atual no servidor (SSR e metadados): cookie salvo ou inglês. */
export async function serverLocale(): Promise<Locale> {
  try {
    return resolveLocale((await cookies()).get(LOCALE_COOKIE)?.value) ?? DEFAULT_LOCALE;
  } catch {
    return DEFAULT_LOCALE;
  }
}
