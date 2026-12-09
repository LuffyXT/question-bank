"use client";

import { Search, X } from "lucide-react";
import { useI18n } from "@/components/providers/i18n-provider";
import { Input } from "@/components/ui/input";

/**
 * Campo de busca local compacto (seletores e filtros): ícone, botão de limpar e Esc para limpar.
 * Esc só é consumido quando há texto, para não fechar diálogos ou menus sem necessidade.
 */
export function FilterSearchInput({ id, label, value, onChange, placeholder, className = "" }: {
  id?: string; label: string; value: string; onChange: (value: string) => void; placeholder?: string; className?: string;
}) {
  const { t } = useI18n();
  return <div className={`relative min-w-0 ${className}`} data-filter-search="">
    <Search aria-hidden="true" className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
    <Input id={id} type="search" aria-label={t.search.label(label)} value={value} placeholder={placeholder ?? t.search.label(label)} autoComplete="off" spellCheck={false}
      className="h-9 w-full pr-9 pl-8 text-sm [&::-webkit-search-cancel-button]:hidden"
      onChange={(event) => onChange(event.target.value)}
      onKeyDown={(event) => { if (event.key === "Escape" && value) { event.preventDefault(); event.stopPropagation(); onChange(""); } }} />
    {value ? <button type="button" aria-label={t.search.clear(label)} onClick={() => onChange("")}
      className="absolute top-1/2 right-1 inline-flex size-7 -translate-y-1/2 items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none">
      <X aria-hidden="true" className="size-4" />
    </button> : null}
  </div>;
}

/**
 * Para onEscapeKeyDown de diálogos Radix: o diálogo escuta Esc antes do campo, então, com texto na
 * busca, Esc só limpa a busca e o diálogo continua aberto.
 */
export function keepEscapeForSearch(event: KeyboardEvent) {
  const target = event.target as HTMLInputElement | null;
  if (target?.tagName === "INPUT" && target.type === "search" && target.value) event.preventDefault();
}
