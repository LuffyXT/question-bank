"use client";

import { Languages } from "lucide-react";
import { toast } from "sonner";
import { useI18n } from "@/components/providers/i18n-provider";
import type { Locale } from "@/lib/i18n/config";

const OPTIONS: Array<{ locale: Locale; short: string }> = [{ locale: "en", short: "EN" }, { locale: "pt-BR", short: "PT" }];

/** Low-key EN / PT switch in the sidebar. The change is immediate, without reloading the page. */
export function LanguageToggle() {
  const { locale, setLocale, t } = useI18n();
  const names: Record<Locale, string> = { en: t.language.english, "pt-BR": t.language.portuguese };
  return <div className="shell-language" role="group" aria-label={t.language.label}>
    <Languages className="size-4 shrink-0" aria-hidden="true" />
    <span className="shell-language-options">
      {OPTIONS.map((option) => {
        const active = option.locale === locale;
        return <button key={option.locale} type="button" className="shell-language-option control-focus" aria-pressed={active}
          aria-label={active ? t.language.current(names[option.locale]) : t.language.switchTo(names[option.locale])}
          title={names[option.locale]} lang={option.locale}
          onClick={() => { if (!active && !setLocale(option.locale)) toast.warning(t.language.notSaved); }}>
          {option.short}
        </button>;
      })}
    </span>
  </div>;
}
